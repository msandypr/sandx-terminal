import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { fetchAndCacheKlines, getFallbackExchanges } from '$lib/server/exchange';
import { generateSignal } from '$lib/signal/generator';
import { computeIndicators } from '$lib/indicators';
import { detectMarketRegime } from '$lib/analysis/regime';
import {
	DEFAULT_EXCHANGE,
	parseExchange,
	parseTimeframe,
	type ExchangeId
} from '$lib/types/market';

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
	if (exchange === 'bybit_perp' || exchange === 'bybit_spot') {
		const category = exchange === 'bybit_spot' ? 'spot' : 'linear';
		const res = await fetch(`https://api.bybit.com/v5/market/tickers?category=${category}`, {
			signal: AbortSignal.timeout(6000)
		});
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
					openInterest: exchange === 'bybit_spot' ? 0 : parseFloat(t.openInterest || '0'),
					openInterestValue: exchange === 'bybit_spot' ? 0 : parseFloat(t.openInterestValue || '0'),
					fundingRate: exchange === 'bybit_spot' ? 0 : parseFloat(t.fundingRate || '0'),
					high24h: parseFloat(t.highPrice24h || '0'),
					low24h: parseFloat(t.lowPrice24h || '0')
				};
			})
			.sort((a, b) => b.turnover24h - a.turnover24h)
			.slice(0, limit);
	}

	if (exchange === 'bingx_spot' || exchange === 'bingx_perp') {
		const url =
			exchange === 'bingx_spot'
				? 'https://open-api.bingx.com/openApi/spot/v1/ticker/24hr'
				: 'https://open-api.bingx.com/openApi/swap/v2/quote/ticker';
		const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
		if (!res.ok) throw new Error(`BingX tickers error ${res.status}`);
		const json = await res.json();
		const list = (json.data || []) as Record<string, string | number | undefined>[];
		if (!Array.isArray(list)) return [];
		return list
			.filter(
				(t) =>
					t.symbol &&
					String(t.symbol).endsWith('-USDT') &&
					parseFloat(String(t.lastPrice || '0')) > 0
			)
			.map((t) => {
				const symbol = String(t.symbol).replace('-', '');
				const pctRaw = String(t.priceChangePercent || '0').replace('%', '');
				return {
					symbol,
					baseCoin: symbol.replace('USDT', ''),
					lastPrice: parseFloat(String(t.lastPrice || '0')),
					priceChangePercent24h: parseFloat(pctRaw) || 0,
					turnover24h: parseFloat(String(t.quoteVolume ?? t.volume ?? '0')),
					volume24h: parseFloat(String(t.volume || '0')),
					openInterest: 0,
					openInterestValue: 0,
					fundingRate: 0,
					high24h: parseFloat(String(t.highPrice || '0')),
					low24h: parseFloat(String(t.lowPrice || '0'))
				};
			})
			.sort((a, b) => b.turnover24h - a.turnover24h)
			.slice(0, limit);
	}

	let list: Record<string, string | undefined>[];
	if (exchange === 'binance_spot') {
		try {
			const res = await fetch('https://api.binance.com/api/v3/ticker/24hr', {
				signal: AbortSignal.timeout(6000)
			});
			if (!res.ok) throw new Error(`Binance Spot error ${res.status}`);
			list = (await res.json()) as Record<string, string | undefined>[];
		} catch {
			const res = await fetch('https://data-api.binance.vision/api/v3/ticker/24hr', {
				signal: AbortSignal.timeout(6000)
			});
			if (!res.ok) throw new Error(`Binance Vision error ${res.status}`);
			list = (await res.json()) as Record<string, string | undefined>[];
		}
	} else {
		const res = await fetch('https://fapi.binance.com/fapi/v1/ticker/24hr', {
			signal: AbortSignal.timeout(6000)
		});
		if (!res.ok) throw new Error(`Binance Perp tickers error ${res.status}`);
		list = (await res.json()) as Record<string, string | undefined>[];
	}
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

	const requestedExchange = parseExchange(url.searchParams.get('exchange'), DEFAULT_EXCHANGE);
	if (!requestedExchange) {
		return json({ success: false, error: 'Invalid exchange parameter' }, { status: 400 });
	}

	const rawLimit = parseInt(url.searchParams.get('limit') || '30', 10);
	const limit = Math.min(Math.max(Number.isNaN(rawLimit) ? 30 : rawLimit, 10), 50);
	const now = Date.now();

	let exchange: ExchangeId = requestedExchange;
	let sortedTickers: NormalizedTicker[] = [];
	let lastErr: unknown = null;

	for (const candidate of getFallbackExchanges(requestedExchange)) {
		const cKey = `${candidate}_${requestedTf}_${limit}`;
		if (scannerCache[cKey] && now - scannerCache[cKey].timestamp < CACHE_TTL_MS) {
			return json({
				success: true,
				cached: true,
				exchange: candidate,
				fallbackFrom: candidate !== requestedExchange ? requestedExchange : null,
				timeframe: requestedTf,
				updatedAt: scannerCache[cKey].timestamp,
				...scannerCache[cKey].data
			});
		}
		try {
			sortedTickers = await fetchSortedTickers(candidate, limit);
			if (sortedTickers.length > 0) {
				exchange = candidate;
				break;
			}
		} catch (err) {
			lastErr = err;
		}
	}

	if (sortedTickers.length === 0) {
		const message = lastErr instanceof Error ? lastErr.message : 'Failed to scan markets';
		return json({ success: false, error: message }, { status: 500 });
	}

	const cacheKey = `${exchange}_${requestedTf}_${limit}`;

	try {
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
			fallbackFrom: exchange !== requestedExchange ? requestedExchange : null,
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
