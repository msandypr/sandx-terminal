import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { fetchAndCacheKlines, getFallbackExchanges } from '$lib/server/exchange';
import { generateSignal } from '$lib/signal/generator';
import { computeIndicators } from '$lib/indicators';
import { detectMarketRegime } from '$lib/analysis/regime';
import { computeIctBias } from '$lib/analysis/ict';
import { deriveLevelsFromCandles } from '$lib/analysis/levels';
import { resampleHtfCandles } from '$lib/analysis/htf';
import {
	DEFAULT_EXCHANGE,
	EXCHANGE_META,
	isGoldSymbol,
	parseExchange,
	parseTimeframe,
	TIMEFRAME_SECONDS,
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
	hasDerivatives: boolean;
	summary: {
		activeLongs: number;
		activeShorts: number;
		waitCount: number;
		noTradeCount: number;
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
		rvol: number | null;
		ictZone: 'PREMIUM' | 'EQ' | 'DISCOUNT' | null;
		sfpType: string;
		divergenceType: string;
		structure: {
			bias: 'BULLISH' | 'BEARISH' | 'RANGING';
			label: string;
		};
		regime: string;
		signal: {
			direction: 'LONG' | 'SHORT' | 'WAIT' | 'NO_TRADE';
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
const SCAN_CANDLE_COUNT = 250; // Ensures EMA 200 and 4x resampled HTF candles are valid.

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
		const [tickerRes, premRes] = await Promise.all([
			fetch(url, { signal: AbortSignal.timeout(6000) }),
			exchange === 'bingx_perp'
				? fetch('https://open-api.bingx.com/openApi/swap/v2/quote/premiumIndex', {
						signal: AbortSignal.timeout(5000)
					}).catch(() => null)
				: Promise.resolve(null)
		]);
		if (!tickerRes.ok) throw new Error(`BingX tickers error ${tickerRes.status}`);
		const json = await tickerRes.json();
		const list = (json.data || []) as Record<string, string | number | undefined>[];
		if (!Array.isArray(list)) return [];

		const fundingMap = new Map<string, number>();
		if (premRes?.ok) {
			const premJson = (await premRes.json().catch(() => null)) as {
				data?: { symbol?: string; lastFundingRate?: string }[];
			} | null;
			const premList = Array.isArray(premJson?.data) ? premJson.data : [];
			for (const p of premList) {
				if (p.symbol && p.lastFundingRate !== undefined) {
					fundingMap.set(String(p.symbol).replace('-', ''), parseFloat(p.lastFundingRate) || 0);
				}
			}
		}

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
					fundingRate: fundingMap.get(symbol) ?? 0,
					high24h: parseFloat(String(t.highPrice || '0')),
					low24h: parseFloat(String(t.lowPrice || '0'))
				};
			})
			.sort((a, b) => b.turnover24h - a.turnover24h)
			.slice(0, limit);
	}

	let list: Record<string, string | undefined>[];
	const fundingMap = new Map<string, number>();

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
		const [res, premRes] = await Promise.all([
			fetch('https://fapi.binance.com/fapi/v1/ticker/24hr', {
				signal: AbortSignal.timeout(6000)
			}),
			fetch('https://fapi.binance.com/fapi/v1/premiumIndex', {
				signal: AbortSignal.timeout(5000)
			}).catch(() => null)
		]);
		if (!res.ok) throw new Error(`Binance Perp tickers error ${res.status}`);
		list = (await res.json()) as Record<string, string | undefined>[];
		if (premRes?.ok) {
			const premList = (await premRes.json().catch(() => [])) as {
				symbol?: string;
				lastFundingRate?: string;
			}[];
			if (Array.isArray(premList)) {
				for (const p of premList) {
					if (p.symbol && p.lastFundingRate !== undefined) {
						fundingMap.set(p.symbol, parseFloat(p.lastFundingRate) || 0);
					}
				}
			}
		}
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
				fundingRate: fundingMap.get(symbol) ?? 0,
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
	const hasDerivatives = EXCHANGE_META[exchange].hasDerivatives;

	try {
		const BATCH_SIZE = 6;
		const results: ScannerPayload['coins'] = [];
		const tfMs = (TIMEFRAME_SECONDS[requestedTf] ?? 3600) * 1000;

		// Pre-fetch BTC 4h bias once per scan for altcoin Market Beta filtering.
		let btcBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' | null = null;
		const btcCandles = await fetchAndCacheKlines('BTCUSDT', '4h', 250, exchange).catch(() => []);
		if (btcCandles.length >= 50) {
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

		for (let i = 0; i < sortedTickers.length; i += BATCH_SIZE) {
			const batch = sortedTickers.slice(i, i + BATCH_SIZE);
			const batchResults = await Promise.all(
				batch.map(async (ticker) => {
					try {
						const candles = await fetchAndCacheKlines(
							ticker.symbol,
							requestedTf,
							SCAN_CANDLE_COUNT,
							exchange
						);
						if (!candles || candles.length < 30) return null;

						const liveCandleOpen = candles[candles.length - 1].timestamp + tfMs > Date.now();
						const closedCandles =
							liveCandleOpen && candles.length >= 32 ? candles.slice(0, -1) : candles;

						const indicators = computeIndicators(closedCandles);
						const regime = detectMarketRegime(closedCandles, indicators);
						const levels = deriveLevelsFromCandles(closedCandles);
						const ict = computeIctBias(closedCandles, indicators.structure, levels);
						const htfCandles = resampleHtfCandles(closedCandles, 4);
						const useBtcBias = ticker.symbol !== 'BTCUSDT' && !isGoldSymbol(ticker.symbol);

						const signal = generateSignal({
							symbol: ticker.symbol,
							timeframe: requestedTf,
							candles,
							htfCandles: htfCandles.length >= 30 ? htfCandles : null,
							levels,
							btcBias: useBtcBias ? btcBias : null,
							liveCandleOpen,
							hasDerivatives,
							derivatives: hasDerivatives
								? {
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
								: null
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
							rvol: indicators.latest.rvol ? Number(indicators.latest.rvol.toFixed(2)) : null,
							ictZone: ict?.zone ?? null,
							sfpType: signal.institutional?.liquiditySweep.type ?? 'NONE',
							divergenceType: signal.institutional?.divergence.type ?? 'NONE',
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
		const waitCount = results.filter((r) => r.signal.direction === 'WAIT').length;
		const noTradeCount = results.filter((r) => r.signal.direction === 'NO_TRADE').length;
		const avgScore =
			results.length > 0
				? Math.round(results.reduce((acc, r) => acc + r.signal.score, 0) / results.length)
				: 0;

		const payload: ScannerPayload = {
			total: results.length,
			hasDerivatives,
			summary: {
				activeLongs,
				activeShorts,
				waitCount,
				noTradeCount,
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
