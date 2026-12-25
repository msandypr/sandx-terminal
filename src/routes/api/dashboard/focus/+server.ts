import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	fetchAndCacheKlines,
	fetchKeyPriceLevels,
	resolveWorkingExchange
} from '$lib/server/exchange';
import { generateSignal } from '$lib/signal/generator';
import { computeIndicators, findOrderBlocks } from '$lib/indicators';
import { detectMarketRegime } from '$lib/analysis/regime';
import { deriveLevelsFromCandles } from '$lib/analysis/levels';
import { resampleHtfCandles } from '$lib/analysis/htf';
import {
	DEFAULT_EXCHANGE,
	EXCHANGE_META,
	TIMEFRAME_SECONDS,
	type ExchangeId,
	type Timeframe
} from '$lib/types/market';

export type BtcDailyBias = {
	direction: 'NAIK' | 'TURUN' | 'NETRAL';
	confidence: number;
	summary: string;
	currentPrice: number;
	sellZoneLow: number;
	sellZoneHigh: number;
	invalidationLevel: number;
	invalidationRule: string;
	buyZoneLow: number;
	buyZoneHigh: number;
	floorPrice: number;
	rangePercent: number; // 0 (floor) .. 100 (sell zone high)
	updatedAt: number;
};

export type TopSetupPick = {
	symbol: string;
	baseCoin: string;
	timeframe: Timeframe;
	exchange: ExchangeId;
	isActionable: boolean;
	direction: 'LONG' | 'SHORT' | 'WAIT' | 'NO_TRADE';
	score: number;
	probability: number;
	expectancy: number;
	riskReward: number;
	entry: number;
	stopLoss: number;
	takeProfit: number;
	strategy: string;
	reasons: string[];
	risks: string[];
	candidatesScanned: number;
	updatedAt: number;
};

type FocusPayload = {
	exchange: ExchangeId;
	btcBias: BtcDailyBias | null;
	topSetup: TopSetupPick | null;
	updatedAt: number;
};

const CACHE_TTL_MS = 60 * 1000;
let cache: FocusPayload | null = null;

const FOCUS_UNIVERSE = [
	'BTCUSDT',
	'ETHUSDT',
	'SOLUSDT',
	'BNBUSDT',
	'XRPUSDT',
	'DOGEUSDT',
	'ADAUSDT',
	'SUIUSDT',
	'AVAXUSDT',
	'LINKUSDT',
	'NEARUSDT',
	'UNIUSDT'
];

async function computeBtcDailyBias(exchange: ExchangeId): Promise<BtcDailyBias | null> {
	const [dCandlesRaw, h4CandlesRaw] = await Promise.all([
		fetchAndCacheKlines('BTCUSDT', '1d', 250, exchange).catch(() => []),
		fetchAndCacheKlines('BTCUSDT', '4h', 250, exchange).catch(() => [])
	]);

	if (dCandlesRaw.length < 50) return null;

	const now = Date.now();
	const currentPrice = dCandlesRaw[dCandlesRaw.length - 1].close;
	const dClosed =
		dCandlesRaw[dCandlesRaw.length - 1].timestamp + TIMEFRAME_SECONDS['1d'] * 1000 > now
			? dCandlesRaw.slice(0, -1)
			: dCandlesRaw;
	const h4Closed =
		h4CandlesRaw.length >= 50 &&
		h4CandlesRaw[h4CandlesRaw.length - 1].timestamp + TIMEFRAME_SECONDS['4h'] * 1000 > now
			? h4CandlesRaw.slice(0, -1)
			: h4CandlesRaw;

	const ind = computeIndicators(dClosed);
	const reg = detectMarketRegime(dClosed, ind);
	const h4Ind = h4Closed.length >= 50 ? computeIndicators(h4Closed) : null;
	const h4Reg = h4Ind ? detectMarketRegime(h4Closed, h4Ind) : null;
	const levels = await fetchKeyPriceLevels('BTCUSDT', exchange, dCandlesRaw);
	const obs = findOrderBlocks(dClosed, 90);

	const { ema20, ema50, ema200, rsi, atr } = ind.latest;
	const safeAtr = atr && atr > 0 ? atr : currentPrice * 0.03;

	// Compute real directional bias score (-100 bearish .. +100 bullish).
	let score = 0;
	if (ema20 && currentPrice > ema20) score += 18;
	else if (ema20 && currentPrice < ema20) score -= 18;

	if (ema50 && currentPrice > ema50) score += 20;
	else if (ema50 && currentPrice < ema50) score -= 20;

	if (ema200 && currentPrice > ema200) score += 20;
	else if (ema200 && currentPrice < ema200) score -= 20;

	if (ind.structure.bias === 'BULLISH') score += 18;
	else if (ind.structure.bias === 'BEARISH') score -= 18;

	if (h4Reg?.regime === 'TRENDING_BULL') score += 14;
	else if (h4Reg?.regime === 'TRENDING_BEAR') score -= 14;

	if (rsi !== null) {
		if (rsi > 55) score += 10;
		else if (rsi < 45) score -= 10;
	}

	const direction: BtcDailyBias['direction'] =
		score >= 22 ? 'NAIK' : score <= -22 ? 'TURUN' : 'NETRAL';
	const confidence = Math.min(85, Math.max(45, Math.round(45 + (Math.abs(score) / 100) * 40)));

	// Major floor = lowest swing low in last 45 daily candles or PWL.
	const recent45 = dClosed.slice(-45);
	const min45 = Math.min(...recent45.map((c) => c.low));
	const max45 = Math.max(...recent45.map((c) => c.high));

	// Sell zone: nearest unmitigated Bearish OB above price, else resistance / PWH / recent high band.
	const bearOb = obs
		.filter((b) => b.type === 'BEARISH' && !b.isMitigated && b.bottom >= currentPrice * 0.99)
		.sort((a, b) => a.bottom - b.bottom)[0];

	let sellZoneLow: number;
	let sellZoneHigh: number;
	if (bearOb) {
		sellZoneLow = bearOb.bottom;
		sellZoneHigh = bearOb.top;
	} else {
		const resBase =
			ind.structure.nearestResistance ??
			levels.pwh ??
			levels.pdh ??
			Math.max(max45, currentPrice + safeAtr * 1.6);
		sellZoneLow = Math.max(currentPrice * 1.01, resBase - safeAtr * 0.25);
		sellZoneHigh = Math.max(sellZoneLow + safeAtr * 0.3, resBase + safeAtr * 0.25);
	}

	// Buy zone: nearest unmitigated Bullish OB below price, else support / PDL / recent low band.
	const bullOb = obs
		.filter((b) => b.type === 'BULLISH' && !b.isMitigated && b.top <= currentPrice * 1.01)
		.sort((a, b) => b.top - a.top)[0];

	let buyZoneLow: number;
	let buyZoneHigh: number;
	if (bullOb) {
		buyZoneLow = bullOb.bottom;
		buyZoneHigh = bullOb.top;
	} else {
		const supBase =
			ind.structure.nearestSupport ??
			levels.pwl ??
			levels.pdl ??
			Math.min(min45, currentPrice - safeAtr * 1.6);
		buyZoneHigh = Math.min(currentPrice * 0.99, supBase + safeAtr * 0.25);
		buyZoneLow = Math.min(buyZoneHigh - safeAtr * 0.3, supBase - safeAtr * 0.25);
	}

	const floorPrice = Math.min(min45, buyZoneLow * 0.97);

	// Scenario invalidation level: daily EMA20/50 or nearest key swing separating bias.
	const invalidationLevel =
		direction === 'TURUN'
			? Math.max(currentPrice * 1.01, ema20 ?? ind.structure.nearestResistance ?? sellZoneLow)
			: direction === 'NAIK'
				? Math.min(currentPrice * 0.99, ema20 ?? ind.structure.nearestSupport ?? buyZoneHigh)
				: (ema50 ?? (sellZoneLow + buyZoneHigh) / 2);

	const invalidationRule =
		direction === 'TURUN' ? 'di atas' : direction === 'NAIK' ? 'di bawah' : 'di luar';

	const summary =
		direction === 'TURUN'
			? 'Jangan long dulu. Short di area jual atau tunggu konfirmasi.'
			: direction === 'NAIK'
				? 'Bias naik. Cari peluang long di area beli saat pullback.'
				: `Pasar masih ${reg.regime === 'LOW_VOLATILITY' ? 'sepi' : 'sideways'}. Tunggu breakout atau sweep area kunci.`;

	const span = sellZoneHigh - floorPrice;
	const rangePercent =
		span > 0
			? Math.min(100, Math.max(0, Math.round(((currentPrice - floorPrice) / span) * 100)))
			: 50;

	return {
		direction,
		confidence,
		summary,
		currentPrice,
		sellZoneLow,
		sellZoneHigh,
		invalidationLevel,
		invalidationRule,
		buyZoneLow,
		buyZoneHigh,
		floorPrice,
		rangePercent,
		updatedAt: now
	};
}

async function computeTopSetup(
	exchange: ExchangeId,
	btcBias: BtcDailyBias | null
): Promise<TopSetupPick | null> {
	const hasDerivatives = EXCHANGE_META[exchange].hasDerivatives;
	const btcGateBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' | null = btcBias
		? btcBias.direction === 'NAIK'
			? 'BULLISH'
			: btcBias.direction === 'TURUN'
				? 'BEARISH'
				: 'NEUTRAL'
		: null;

	const tf: Timeframe = '1h';
	const tfMs = TIMEFRAME_SECONDS[tf] * 1000;
	const now = Date.now();

	const results: TopSetupPick[] = [];
	const BATCH = 4;

	for (let i = 0; i < FOCUS_UNIVERSE.length; i += BATCH) {
		const slice = FOCUS_UNIVERSE.slice(i, i + BATCH);
		const batchOut = await Promise.all(
			slice.map(async (symbol) => {
				try {
					const candles = await fetchAndCacheKlines(symbol, tf, 250, exchange);
					if (candles.length < 50) return null;
					const liveCandleOpen = candles[candles.length - 1].timestamp + tfMs > now;
					const closed = liveCandleOpen && candles.length >= 52 ? candles.slice(0, -1) : candles;
					const htfCandles = resampleHtfCandles(closed, 4);
					const levels = deriveLevelsFromCandles(closed);

					const sig = generateSignal({
						symbol,
						timeframe: tf,
						candles,
						htfCandles: htfCandles.length >= 30 ? htfCandles : null,
						levels,
						btcBias: symbol === 'BTCUSDT' ? null : btcGateBias,
						liveCandleOpen,
						hasDerivatives
					});

					return {
						symbol,
						baseCoin: symbol.replace('USDT', ''),
						timeframe: tf,
						exchange,
						isActionable:
							(sig.direction === 'LONG' || sig.direction === 'SHORT') &&
							sig.score >= 70 &&
							sig.expectancy > 0 &&
							sig.riskReward >= 1.5,
						direction: sig.direction,
						score: sig.score,
						probability: sig.probability,
						expectancy: sig.expectancy,
						riskReward: sig.riskReward,
						entry: sig.entry,
						stopLoss: sig.stopLoss,
						takeProfit: sig.takeProfit,
						strategy: sig.strategy,
						reasons: sig.reasons.slice(0, 3),
						risks: sig.risks.slice(0, 2),
						candidatesScanned: FOCUS_UNIVERSE.length,
						updatedAt: now
					} satisfies TopSetupPick;
				} catch {
					return null;
				}
			})
		);

		for (const item of batchOut) {
			if (item) results.push(item);
		}
	}

	if (results.length === 0) return null;

	// Prefer actionable LONG/SHORT setups with highest score + expectancy; otherwise show highest-scoring WAIT candidate honestly.
	results.sort((a, b) => {
		if (a.isActionable !== b.isActionable) return a.isActionable ? -1 : 1;
		const rankA = a.score + a.expectancy * 12;
		const rankB = b.score + b.expectancy * 12;
		return rankB - rankA;
	});

	return results[0];
}

export const GET: RequestHandler = async () => {
	const now = Date.now();
	if (cache && now - cache.updatedAt < CACHE_TTL_MS) {
		return json({ success: true, cached: true, ...cache });
	}

	try {
		const exchange = await resolveWorkingExchange('BTCUSDT', '1d', DEFAULT_EXCHANGE);
		const btcBias = await computeBtcDailyBias(exchange);
		const topSetup = await computeTopSetup(exchange, btcBias);

		cache = {
			exchange,
			btcBias,
			topSetup,
			updatedAt: now
		};

		return json({ success: true, cached: false, ...cache });
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Failed to load focus data';
		return json({ success: false, btcBias: null, topSetup: null, error: message }, { status: 500 });
	}
};
