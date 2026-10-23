import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { fetchAndCacheBybitKlines } from '$lib/server/bybit';
import { generateSignal } from '$lib/signal/generator';
import { computeIndicators } from '$lib/indicators';
import { detectMarketRegime } from '$lib/analysis/regime';
import type { Timeframe } from '$lib/types/market';

type ScannerCacheEntry = {
	timestamp: number;
	data: any;
};

// In-memory cache by timeframe: { '1h': { timestamp, data }, ... }
const scannerCache: Record<string, ScannerCacheEntry> = {};
const CACHE_TTL_MS = 25 * 1000; // 25 seconds cache

export const GET: RequestHandler = async ({ url }) => {
	const requestedTf = (url.searchParams.get('timeframe') as Timeframe) || '1h';
	const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '30', 10), 10), 50);
	const now = Date.now();

	const cacheKey = `${requestedTf}_${limit}`;
	if (scannerCache[cacheKey] && now - scannerCache[cacheKey].timestamp < CACHE_TTL_MS) {
		return json({
			success: true,
			cached: true,
			timeframe: requestedTf,
			updatedAt: scannerCache[cacheKey].timestamp,
			...scannerCache[cacheKey].data
		});
	}

	try {
		// 1. Fetch all linear tickers from Bybit
		const tickersRes = await fetch('https://api.bybit.com/v5/market/tickers?category=linear');
		if (!tickersRes.ok) {
			throw new Error(`Bybit tickers error ${tickersRes.status}`);
		}

		const tickersJson = await tickersRes.json();
		if (tickersJson.retCode !== 0 || !Array.isArray(tickersJson.result?.list)) {
			throw new Error(`Failed to fetch tickers: ${tickersJson.retMsg}`);
		}

		// 2. Filter USDT pairs and sort by 24h turnover (liquidity)
		const sortedTickers = tickersJson.result.list
			.filter((t: any) => t.symbol && t.symbol.endsWith('USDT'))
			.map((t: any) => ({
				symbol: t.symbol,
				baseCoin: t.symbol.replace('USDT', ''),
				lastPrice: parseFloat(t.lastPrice || '0'),
				priceChangePercent24h: parseFloat(t.price24hPcnt || '0') * 100,
				turnover24h: parseFloat(t.turnover24h || '0'),
				volume24h: parseFloat(t.volume24h || '0'),
				openInterest: parseFloat(t.openInterest || '0'),
				openInterestValue: parseFloat(t.openInterestValue || '0'),
				fundingRate: parseFloat(t.fundingRate || '0'),
				high24h: parseFloat(t.highPrice24h || '0'),
				low24h: parseFloat(t.lowPrice24h || '0')
			}))
			.sort((a: any, b: any) => b.turnover24h - a.turnover24h)
			.slice(0, limit);

		// 3. Concurrently fetch klines and compute signals in batches of 6
		const BATCH_SIZE = 6;
		const results: any[] = [];

		for (let i = 0; i < sortedTickers.length; i += BATCH_SIZE) {
			const batch = sortedTickers.slice(i, i + BATCH_SIZE);
			const batchResults = await Promise.all(
				batch.map(async (ticker: any) => {
					try {
						// 150 candles is sufficient for EMA 50, RSI 14, MACD, Structure
						const candles = await fetchAndCacheBybitKlines(ticker.symbol, requestedTf, 150);
						if (!candles || candles.length < 30) {
							return null;
						}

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

		// Summary statistics
		const activeLongs = results.filter((r) => r.signal.direction === 'LONG').length;
		const activeShorts = results.filter((r) => r.signal.direction === 'SHORT').length;
		const neutralCount = results.filter((r) => r.signal.direction === 'WAIT' || r.signal.direction === 'NO_TRADE').length;
		const avgScore = results.length > 0 ? Math.round(results.reduce((acc, r) => acc + r.signal.score, 0) / results.length) : 0;

		const payload = {
			total: results.length,
			summary: {
				activeLongs,
				activeShorts,
				neutralCount,
				avgScore
			},
			coins: results
		};

		// Cache result
		scannerCache[cacheKey] = {
			timestamp: now,
			data: payload
		};

		return json({
			success: true,
			cached: false,
			timeframe: requestedTf,
			updatedAt: now,
			...payload
		});
	} catch (err: any) {
		console.error('[Scanner API Error]:', err);
		return json({ success: false, error: err?.message || 'Failed to scan markets' }, { status: 500 });
	}
};
