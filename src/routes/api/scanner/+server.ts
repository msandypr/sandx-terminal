import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { fetchAndCacheKlines } from '$lib/server/exchange';
import { generateSignal } from '$lib/signal/generator';
import { computeIndicators } from '$lib/indicators';
import { detectMarketRegime } from '$lib/analysis/regime';
import { parseExchange, parseTimeframe, type ExchangeId } from '$lib/types/market';

type NormalizedTicker = {
	symbol: string;
	baseCoin: string;
	lastPrice: number;
	priceChangePercent24h: number;
	turnover24h: number;
	volume24h: number;
	openInterest: number;
	openInterestValue: number;
	fundingRate: number;
	high24h: number;
	low24h: number;
};

type ScannerPayload = {
	total: number;
	summary: {
		activeLongs: number;
		activeShorts: number;
		neutralCount: number;
		avgScore: number;
	};
	coins: {
		symbol: string;
		baseCoin: string;
		price: number;
		priceChangePercent24h: number;
		turnover24h: number;
		volume24h: number;
		fundingRate: number;
		openInterest: number;
		rsi: number | null;
		structure: {
			bias: 'BULLISH' | 'BEARISH' | 'RANGING';
			label: string;
		};
		regime: string;
		signal: {
			direction: string;
			score: number;
			probability: number;
			expectancy: number;
			riskReward: number;
			entry: number;
			stopLoss: number;
			takeProfit: number;
			strategy: string;
		};
	}[];
};

const scannerCache: Record<string, { timestamp: number; data: ScannerPayload }> = {};
const CACHE_TTL_MS = 25 * 1000;

async function fetchSortedTickers(
	exchange: ExchangeId,
	limit: number
): Promise<NormalizedTicker[]> {
	if (exchange === 'bybit_perp') {
		const res = await fetch('https://api.bybit.com/v5/market/tickers?category=linear');
		if (!res.ok) throw new Error(`Bybit tickers error ${res.status}`);
		const json = await res.json();
		if (json.retCode !== 0 || !Array.isArray(json.result?.list)) {
			throw new Error(`Failed to fetch tickers: ${json.retMsg}`);
		}
		return (json.result.list as Record<string, string | undefined>[])
			.filter((t) => t.symbol && t.symbol.endsWith('USDT') && parseFloat(t.lastPrice || '0') > 0)
			.map((t) => {
				const symbol = t.symbol as string;
				return {
					symbol,
					baseCoin: symbol.replace('USDT', ''),
					lastPrice: parseFloat(t.lastPrice || '0'),
					priceChangePercent24h: parseFloat(t.price24hPcnt || '0') * 100,
					turnover24h: parseFloat(t.turnover24h || '0'),
					volume24h: parseFloat(t.volume24h || '0'),
					openInterest: parseFloat(t.openInterest || '0'),
					openInterestValue: parseFloat(t.openInterestValue || '0'),
					fundingRate: parseFloat(t.fundingRate || '0'),
					high24h: parseFloat(t.highPrice24h || '0'),
					low24h: parseFloat(t.lowPrice24h || '0')
				};
			})
			.sort((a, b) => b.turnover24h - a.turnover24h)
			.slice(0, limit);
	}

	const url =
		exchange === 'binance_spot'
			? 'https://api.binance.com/api/v3/ticker/24hr'
			: 'https://fapi.binance.com/fapi/v1/ticker/24hr';
	const res = await fetch(url);
	if (!res.ok) throw new Error(`Binance tickers error ${res.status}`);
	const list = (await res.json()) as Record<string, string | undefined>[];
	if (!Array.isArray(list)) return [];

	return list
		.filter((t) => t.symbol && t.symbol.endsWith('USDT') && parseFloat(t.lastPrice || '0') > 0)
		.map((t) => {
			const symbol = t.symbol as string;
			return {
				symbol,
				baseCoin: symbol.replace('USDT', ''),
				lastPrice: parseFloat(t.lastPrice || '0'),
				priceChangePercent24h: parseFloat(t.priceChangePercent || '0'),
				turnover24h: parseFloat(t.quoteVolume || '0'),
				volume24h: parseFloat(t.volume || '0'),
				openInterest: 0,
				openInterestValue: 0,
				fundingRate: 0,
				high24h: parseFloat(t.highPrice || '0'),
				low24h: parseFloat(t.lowPrice || '0')
			};
		})
		.sort((a, b) => b.turnover24h - a.turnover24h)
		.slice(0, limit);
}

export const GET: RequestHandler = async ({ url }) => {
	const requestedTf = parseTimeframe(url.searchParams.get('timeframe'), '1h');
	if (!requestedTf) {
		return json({ success: false, error: 'Invalid timeframe parameter' }, { status: 400 });
	}

	const exchange = parseExchange(url.searchParams.get('exchange'), 'binance_perp');
	if (!exchange) {
		return json({ success: false, error: 'Invalid exchange parameter' }, { status: 400 });
	}

	const rawLimit = parseInt(url.searchParams.get('limit') || '30', 10);
	const limit = Math.min(Math.max(Number.isNaN(rawLimit) ? 30 : rawLimit, 10), 50);
	const now = Date.now();

	const cacheKey = `${exchange}_${requestedTf}_${limit}`;
	if (scannerCache[cacheKey] && now - scannerCache[cacheKey].timestamp < CACHE_TTL_MS) {
		return json({
			success: true,
			cached: true,
			exchange,
			timeframe: requestedTf,
			updatedAt: scannerCache[cacheKey].timestamp,
			...scannerCache[cacheKey].data
		});
	}

	try {
		const sortedTickers = await fetchSortedTickers(exchange, limit);
		const BATCH_SIZE = 6;
		const results: ScannerPayload['coins'] = [];

		for (let i = 0; i < sortedTickers.length; i += BATCH_SIZE) {
			const batch = sortedTickers.slice(i, i + BATCH_SIZE);
			const batchResults = await Promise.all(
				batch.map(async (ticker) => {
					try {
						const candles = await fetchAndCacheKlines(ticker.symbol, requestedTf, 150, exchange);
						if (!candles || candles.length < 30) return null;

						const indicators = computeIndicators(candles);
						const regime = detectMarketRegime(candles, indicators);

						const signal = generateSignal({
							symbol: ticker.symbol,
							timeframe: requestedTf,
							candles,
							derivatives: {
								symbol: ticker.symbol,
								openInterest: ticker.openInterest,
								openInterestValue: ticker.openInterestValue,
								fundingRate: ticker.fundingRate,
								nextFundingTime: 0,
								markPrice: ticker.lastPrice,
								indexPrice: ticker.lastPrice,
								priceChange24h: 0,
								priceChangePercent24h: ticker.priceChangePercent24h,
								high24h: ticker.high24h,
								low24h: ticker.low24h,
								volume24h: ticker.volume24h
							}
						});

						return {
							symbol: ticker.symbol,
							baseCoin: ticker.baseCoin,
							price: ticker.lastPrice,
							priceChangePercent24h: Number(ticker.priceChangePercent24h.toFixed(2)),
							turnover24h: ticker.turnover24h,
							volume24h: ticker.volume24h,
							fundingRate: ticker.fundingRate,
							openInterest: ticker.openInterest,
							rsi: indicators.latest.rsi ? Number(indicators.latest.rsi.toFixed(1)) : null,
							structure: {
								bias: indicators.structure.bias,
								label: indicators.structure.structureLabel
							},
							regime: regime.regime,
							signal: {
								direction: signal.direction,
								score: signal.score,
								probability: signal.probability,
								expectancy: signal.expectancy,
								riskReward: signal.riskReward,
								entry: signal.entry,
								stopLoss: signal.stopLoss,
								takeProfit: signal.takeProfit,
								strategy: signal.strategy
							}
						};
					} catch (e) {
						console.warn(`[Scanner error for ${ticker.symbol}]:`, e);
						return null;
					}
				})
			);

			for (const r of batchResults) {
				if (r) results.push(r);
			}
		}

		const activeLongs = results.filter((r) => r.signal.direction === 'LONG').length;
		const activeShorts = results.filter((r) => r.signal.direction === 'SHORT').length;
		const neutralCount = results.filter(
			(r) => r.signal.direction === 'WAIT' || r.signal.direction === 'NO_TRADE'
		).length;
		const avgScore =
			results.length > 0
				? Math.round(results.reduce((acc, r) => acc + r.signal.score, 0) / results.length)
				: 0;

		const payload: ScannerPayload = {
			total: results.length,
			summary: {
				activeLongs,
				activeShorts,
				neutralCount,
				avgScore
			},
			coins: results
		};

		scannerCache[cacheKey] = {
			timestamp: now,
			data: payload
		};

		return json({
			success: true,
			cached: false,
			exchange,
			timeframe: requestedTf,
			updatedAt: now,
			...payload
		});
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Failed to scan markets';
		console.error('[Scanner API Error]:', err);
		return json({ success: false, error: message }, { status: 500 });
	}
};
