import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { and, desc, eq, gte } from 'drizzle-orm';
import { getDb } from '$lib/server/db';
import { signals as signalsTable } from '$lib/server/db/schema';
import {
	fetchAndCacheKlines,
	fetchDerivatives,
	fetchKeyPriceLevels,
	fetchOpenInterestHistory,
	resolveWorkingExchange
} from '$lib/server/exchange';
import { generateSignal } from '$lib/signal/generator';
import { computeIndicators } from '$lib/indicators';
import { detectMarketRegime } from '$lib/analysis/regime';
import {
	DEFAULT_EXCHANGE,
	EXCHANGE_META,
	isGoldSymbol,
	isValidSymbol,
	MTF_TIMEFRAMES,
	parseExchange,
	parseTimeframe,
	TIMEFRAME_SECONDS,
	type Candle,
	type TimeframeAnalysis
} from '$lib/types/market';

export const GET: RequestHandler = async ({ params, url }) => {
	const symbol = (params.symbol || 'BTCUSDT').toUpperCase();
	if (!isValidSymbol(symbol)) {
		return json({ success: false, error: 'Invalid symbol parameter' }, { status: 400 });
	}

	const requestedTf = parseTimeframe(url.searchParams.get('timeframe'), '1h');
	if (!requestedTf) {
		return json({ success: false, error: 'Invalid timeframe parameter' }, { status: 400 });
	}

	const requestedExchange = parseExchange(url.searchParams.get('exchange'), DEFAULT_EXCHANGE);
	if (!requestedExchange) {
		return json({ success: false, error: 'Invalid exchange parameter' }, { status: 400 });
	}

	try {
		const exchange = await resolveWorkingExchange(symbol, requestedTf, requestedExchange);
		const fallbackFrom = exchange !== requestedExchange ? requestedExchange : null;
		const needsActiveFetch = !(MTF_TIMEFRAMES as readonly string[]).includes(requestedTf);

		const [c15m, c1h, c4h, c1d, activeExtra, derivatives, oiHistory] = await Promise.all([
			fetchAndCacheKlines(symbol, '15m', 500, exchange),
			fetchAndCacheKlines(symbol, '1h', 500, exchange),
			fetchAndCacheKlines(symbol, '4h', 500, exchange),
			fetchAndCacheKlines(symbol, '1d', 500, exchange),
			needsActiveFetch
				? fetchAndCacheKlines(symbol, requestedTf, 500, exchange)
				: Promise.resolve(null),
			fetchDerivatives(symbol, exchange),
			fetchOpenInterestHistory(symbol, requestedTf, 30, exchange)
		]);

		const mtfMap: Record<(typeof MTF_TIMEFRAMES)[number], Candle[]> = {
			'15m': c15m,
			'1h': c1h,
			'4h': c4h,
			'1d': c1d
		};

		const mtfAnalysis: TimeframeAnalysis[] = MTF_TIMEFRAMES.map((tf) => {
			const tfCandles = mtfMap[tf];
			const indicators = computeIndicators(tfCandles);
			const regime = detectMarketRegime(tfCandles, indicators);

			let bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
			if (regime.regime === 'TRENDING_BULL') bias = 'BULLISH';
			else if (regime.regime === 'TRENDING_BEAR') bias = 'BEARISH';

			return {
				timeframe: tf,
				regime: regime.regime,
				bias,
				score: regime.trendStrength,
				indicators: indicators.latest
			};
		});

		const activeCandles =
			activeExtra ?? mtfMap[requestedTf as (typeof MTF_TIMEFRAMES)[number]] ?? c1h;
		const htfCandles =
			requestedTf === '1m' || requestedTf === '3m' || requestedTf === '5m' || requestedTf === '15m'
				? c1h
				: requestedTf === '30m' || requestedTf === '1h'
					? c4h
					: c1d;

		const needsBtcContext = symbol !== 'BTCUSDT' && !isGoldSymbol(symbol);
		const [levels, btcCandles] = await Promise.all([
			fetchKeyPriceLevels(symbol, exchange, c1d),
			needsBtcContext
				? fetchAndCacheKlines('BTCUSDT', '4h', 250, exchange).catch(() => [])
				: Promise.resolve([])
		]);

		let btcBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' | null = null;
		if (needsBtcContext && btcCandles.length >= 50) {
			const btcClosed =
				btcCandles[btcCandles.length - 1].timestamp + TIMEFRAME_SECONDS['4h'] * 1000 > Date.now()
					? btcCandles.slice(0, -1)
					: btcCandles;
			if (btcClosed.length >= 50) {
				const btcInd = computeIndicators(btcClosed);
				const btcReg = detectMarketRegime(btcClosed, btcInd);
				if (btcReg.regime === 'TRENDING_BULL') btcBias = 'BULLISH';
				else if (btcReg.regime === 'TRENDING_BEAR') btcBias = 'BEARISH';
				else btcBias = 'NEUTRAL';
			}
		}

		const tfMs = (TIMEFRAME_SECONDS[requestedTf] ?? 3600) * 1000;
		const lastActiveTs =
			activeCandles.length > 0 ? activeCandles[activeCandles.length - 1].timestamp : 0;
		const liveCandleOpen = lastActiveTs + tfMs > Date.now();

		const signal = generateSignal({
			symbol,
			timeframe: requestedTf,
			candles: activeCandles,
			derivatives,
			htfCandles,
			oiHistory,
			levels,
			btcBias,
			liveCandleOpen,
			hasDerivatives: EXCHANGE_META[exchange].hasDerivatives
		});

		// Persist actionable signals (LONG/SHORT) once per candle bucket to track real history.
		if (signal.direction === 'LONG' || signal.direction === 'SHORT') {
			try {
				const db = getDb();
				const bucketMs = (TIMEFRAME_SECONDS[requestedTf] ?? 3600) * 1000;
				const since = Date.now() - bucketMs;
				const existing = db
					.select({ id: signalsTable.id })
					.from(signalsTable)
					.where(
						and(
							eq(signalsTable.symbol, symbol),
							eq(signalsTable.timeframe, requestedTf),
							eq(signalsTable.direction, signal.direction),
							gte(signalsTable.createdAt, since)
						)
					)
					.orderBy(desc(signalsTable.createdAt))
					.limit(1)
					.all();

				if (existing.length === 0) {
					db.insert(signalsTable)
						.values({
							id: signal.id,
							symbol,
							timeframe: requestedTf,
							direction: signal.direction,
							score: signal.score,
							probability: signal.probability,
							expectedValue: signal.expectancy,
							entry: signal.entry,
							stopLoss: signal.stopLoss,
							takeProfit: signal.takeProfit,
							riskReward: signal.riskReward,
							strategy: signal.strategy,
							reasons: JSON.stringify(signal.reasons),
							risks: JSON.stringify(signal.risks),
							createdAt: signal.createdAt
						})
						.run();
				}
			} catch (logErr) {
				console.warn('[Signal Log Warning]', logErr);
			}
		}

		return json({
			success: true,
			exchange,
			fallbackFrom,
			symbol,
			timeframe: requestedTf,
			candles: activeCandles,
			derivatives,
			levels,
			signal,
			mtfAnalysis
		});
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Failed to fetch market data';
		console.error(`[API /api/market/${symbol} Error]:`, err);
		return json({ success: false, error: message }, { status: 500 });
	}
};
