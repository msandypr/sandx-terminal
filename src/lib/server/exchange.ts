import { and, desc, eq, like } from 'drizzle-orm';
import type { BybitOiPoint } from '../analysis/oi';
import {
	DEFAULT_EXCHANGE,
	VALID_EXCHANGES,
	isValidSymbol,
	mapTimeframeToBinance,
	mapTimeframeToBinanceOi,
	mapTimeframeToBingx,
	mapTimeframeToBybit,
	mapTimeframeToBybitOi,
	toBingxSymbol,
	type Candle,
	type DerivativesData,
	type ExchangeId,
	type KeyPriceLevels,
	type Timeframe
} from '../types/market';
import { getDb } from './db';
import { candles as candlesTable } from './db/schema';

const BINANCE_SPOT_BASES = ['https://api.binance.com', 'https://data-api.binance.vision'];
const BINANCE_FAPI_BASE = 'https://fapi.binance.com';
const BYBIT_API_BASE = 'https://api.bybit.com';
const BINGX_API_BASE = 'https://open-api.bingx.com';

function assertSymbol(symbol: string): string {
	const normalized = symbol.toUpperCase();
	if (!isValidSymbol(normalized)) {
		throw new Error(`Invalid symbol: ${symbol}`);
	}
	return normalized;
}

export function getFallbackExchanges(primary: ExchangeId): ExchangeId[] {
	return [primary, ...VALID_EXCHANGES.filter((ex) => ex !== primary)];
}

type BinanceKlineRow = [
	number,
	string,
	string,
	string,
	string,
	string,
	number,
	string,
	...unknown[]
];

async function fetchJsonWithTimeout(url: string, timeoutMs = 6000) {
	const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
	if (!res.ok) throw new Error(`API error ${res.status}: ${res.statusText}`);
	return res.json();
}

async function fetchBinanceSpotJson(pathWithQuery: string) {
	let lastErr: unknown = null;
	for (const base of BINANCE_SPOT_BASES) {
		try {
			return await fetchJsonWithTimeout(`${base}${pathWithQuery}`);
		} catch (err) {
			lastErr = err;
		}
	}
	throw lastErr ?? new Error('Binance Spot API unreachable');
}

async function fetchRemoteKlines(
	symbol: string,
	timeframe: Timeframe,
	limit: number,
	exchange: ExchangeId,
	endTime?: number
): Promise<Candle[]> {
	if (exchange === 'bybit_perp' || exchange === 'bybit_spot') {
		const category = exchange === 'bybit_spot' ? 'spot' : 'linear';
		const interval = mapTimeframeToBybit(timeframe);
		const endParam = endTime ? `&end=${endTime - 1}` : '';
		const url = `${BYBIT_API_BASE}/v5/market/kline?category=${category}&symbol=${symbol}&interval=${interval}&limit=${limit}${endParam}`;
		const data = await fetchJsonWithTimeout(url);
		if (data.retCode !== 0) throw new Error(`Bybit error: ${data.retMsg}`);

		const rawList: string[][] = data.result?.list || [];
		return rawList
			.map((k) => ({
				symbol,
				timeframe,
				timestamp: parseInt(k[0], 10),
				open: parseFloat(k[1]),
				high: parseFloat(k[2]),
				low: parseFloat(k[3]),
				close: parseFloat(k[4]),
				volume: parseFloat(k[5]),
				quoteVolume: parseFloat(k[6])
			}))
			.reverse();
	}

	if (exchange === 'bingx_spot') {
		const interval = mapTimeframeToBingx(timeframe);
		const bxSym = toBingxSymbol(symbol);
		const endParam = endTime ? `&endTime=${endTime - 1}` : '';
		const url = `${BINGX_API_BASE}/openApi/spot/v1/market/kline?symbol=${bxSym}&interval=${interval}&limit=${Math.min(limit, 500)}${endParam}`;
		const data = await fetchJsonWithTimeout(url);
		if (data.code !== 0 || !Array.isArray(data.data)) {
			throw new Error(`BingX Spot error: ${data.msg || data.code}`);
		}
		return (data.data as (number | string)[][])
			.map((k) => ({
				symbol,
				timeframe,
				timestamp: Number(k[0]),
				open: parseFloat(String(k[1])),
				high: parseFloat(String(k[2])),
				low: parseFloat(String(k[3])),
				close: parseFloat(String(k[4])),
				volume: parseFloat(String(k[5])),
				quoteVolume: parseFloat(String(k[7] ?? 0))
			}))
			.sort((a, b) => a.timestamp - b.timestamp);
	}

	if (exchange === 'bingx_perp') {
		const interval = mapTimeframeToBingx(timeframe);
		const bxSym = toBingxSymbol(symbol);
		const endParam = endTime ? `&endTime=${endTime - 1}` : '';
		const url = `${BINGX_API_BASE}/openApi/swap/v3/quote/klines?symbol=${bxSym}&interval=${interval}&limit=${Math.min(limit, 500)}${endParam}`;
		const data = await fetchJsonWithTimeout(url);
		if (data.code !== 0 || !Array.isArray(data.data)) {
			throw new Error(`BingX Perp error: ${data.msg || data.code}`);
		}
		return (
			data.data as {
				open: string;
				high: string;
				low: string;
				close: string;
				volume: string;
				time: number;
			}[]
		)
			.map((k) => ({
				symbol,
				timeframe,
				timestamp: Number(k.time),
				open: parseFloat(k.open),
				high: parseFloat(k.high),
				low: parseFloat(k.low),
				close: parseFloat(k.close),
				volume: parseFloat(k.volume),
				quoteVolume: 0
			}))
			.sort((a, b) => a.timestamp - b.timestamp);
	}

	const interval = mapTimeframeToBinance(timeframe);
	const endParam = endTime ? `&endTime=${endTime - 1}` : '';

	const rawList =
		exchange === 'binance_spot'
			? ((await fetchBinanceSpotJson(
					`/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}${endParam}`
				)) as BinanceKlineRow[])
			: ((await fetchJsonWithTimeout(
					`${BINANCE_FAPI_BASE}/fapi/v1/klines?symbol=${symbol}&interval=${interval}&limit=${limit}${endParam}`
				)) as BinanceKlineRow[]);

	if (!Array.isArray(rawList)) {
		throw new Error('Unexpected Binance klines response');
	}

	return rawList.map((k) => ({
		symbol,
		timeframe,
		timestamp: Number(k[0]),
		open: parseFloat(k[1]),
		high: parseFloat(k[2]),
		low: parseFloat(k[3]),
		close: parseFloat(k[4]),
		volume: parseFloat(k[5]),
		quoteVolume: parseFloat(k[7])
	}));
}

/**
 * Resolve the first reachable exchange for a symbol, falling back cleanly when primary is blocked.
 */
export async function resolveWorkingExchange(
	symbol: string,
	timeframe: Timeframe,
	preferred: ExchangeId = DEFAULT_EXCHANGE
): Promise<ExchangeId> {
	for (const ex of getFallbackExchanges(preferred)) {
		try {
			const probe = await fetchRemoteKlines(assertSymbol(symbol), timeframe, 2, ex);
			if (probe.length > 0) return ex;
		} catch {
			// Try next exchange in priority order.
		}
	}
	return preferred;
}

/**
 * Fetch klines from the selected exchange and cache them in SQLite per exchange.
 */
export async function fetchAndCacheKlines(
	symbol: string = 'BTCUSDT',
	timeframe: Timeframe = '1h',
	limit: number = 500,
	exchange: ExchangeId = DEFAULT_EXCHANGE,
	endTime?: number
): Promise<Candle[]> {
	const safeSymbol = assertSymbol(symbol);

	try {
		const candles = await fetchRemoteKlines(safeSymbol, timeframe, limit, exchange, endTime);

		try {
			const db = getDb();
			db.transaction((tx) => {
				for (const c of candles) {
					const id = `${exchange}_${safeSymbol}_${timeframe}_${c.timestamp}`;
					tx.insert(candlesTable)
						.values({
							id,
							symbol: safeSymbol,
							timeframe,
							timestamp: c.timestamp,
							open: c.open,
							high: c.high,
							low: c.low,
							close: c.close,
							volume: c.volume,
							quoteVolume: c.quoteVolume ?? 0
						})
						.onConflictDoUpdate({
							target: candlesTable.id,
							set: {
								open: c.open,
								high: c.high,
								low: c.low,
								close: c.close,
								volume: c.volume,
								quoteVolume: c.quoteVolume ?? 0
							}
						})
						.run();
				}
			});
		} catch (dbErr) {
			console.warn('[DB Cache Warning]', dbErr);
		}

		return candles;
	} catch (err) {
		console.warn(
			`[${exchange} Fetch Failed] Trying SQLite cache for ${safeSymbol} ${timeframe}:`,
			err
		);

		try {
			const cached = getDb()
				.select()
				.from(candlesTable)
				.where(
					and(
						eq(candlesTable.symbol, safeSymbol),
						eq(candlesTable.timeframe, timeframe),
						like(candlesTable.id, `${exchange}_%`)
					)
				)
				.orderBy(desc(candlesTable.timestamp))
				.limit(limit)
				.all();

			if (cached.length > 0) {
				return cached.reverse().map((c) => ({
					symbol: c.symbol,
					timeframe: c.timeframe as Timeframe,
					timestamp: c.timestamp,
					open: c.open,
					high: c.high,
					low: c.low,
					close: c.close,
					volume: c.volume,
					quoteVolume: c.quoteVolume
				}));
			}
		} catch (cacheErr) {
			console.warn('[SQLite Fallback Failed]', cacheErr);
		}

		throw err;
	}
}

export async function fetchDerivatives(
	symbol: string = 'BTCUSDT',
	exchange: ExchangeId = DEFAULT_EXCHANGE
): Promise<DerivativesData | null> {
	try {
		const safeSymbol = assertSymbol(symbol);

		if (exchange === 'bybit_perp' || exchange === 'bybit_spot') {
			const category = exchange === 'bybit_spot' ? 'spot' : 'linear';
			const json = await fetchJsonWithTimeout(
				`${BYBIT_API_BASE}/v5/market/tickers?category=${category}&symbol=${safeSymbol}`
			);
			if (json.retCode !== 0 || !json.result?.list?.length) {
				throw new Error(`Bybit ticker error: ${json.retMsg}`);
			}

			const item = json.result.list[0];
			const lastPrice = parseFloat(item.lastPrice || '0');
			const prevPrice24h = parseFloat(item.prevPrice24h || item.lastPrice || '0');
			return {
				symbol: safeSymbol,
				openInterest: exchange === 'bybit_spot' ? 0 : parseFloat(item.openInterest || '0'),
				openInterestValue:
					exchange === 'bybit_spot' ? 0 : parseFloat(item.openInterestValue || '0'),
				fundingRate: exchange === 'bybit_spot' ? 0 : parseFloat(item.fundingRate || '0'),
				nextFundingTime: exchange === 'bybit_spot' ? 0 : parseInt(item.nextFundingTime || '0', 10),
				markPrice: parseFloat(item.markPrice || item.lastPrice || '0'),
				indexPrice: parseFloat(item.indexPrice || item.lastPrice || '0'),
				priceChange24h: lastPrice - prevPrice24h,
				priceChangePercent24h: parseFloat(item.price24hPcnt || '0') * 100,
				high24h: parseFloat(item.highPrice24h || '0'),
				low24h: parseFloat(item.lowPrice24h || '0'),
				volume24h: parseFloat(item.volume24h || '0')
			};
		}

		if (exchange === 'bingx_spot') {
			const bxSym = toBingxSymbol(safeSymbol);
			const json = await fetchJsonWithTimeout(
				`${BINGX_API_BASE}/openApi/spot/v1/ticker/24hr?symbol=${bxSym}`
			);
			const item = Array.isArray(json.data) ? json.data[0] : json.data;
			if (!item) throw new Error('BingX Spot ticker missing');
			const lastPrice = parseFloat(item.lastPrice || '0');
			const openPrice = parseFloat(item.openPrice || item.lastPrice || '0');
			const pctRaw = String(item.priceChangePercent || '0').replace('%', '');
			return {
				symbol: safeSymbol,
				openInterest: 0,
				openInterestValue: 0,
				fundingRate: 0,
				nextFundingTime: 0,
				markPrice: lastPrice,
				indexPrice: lastPrice,
				priceChange24h: lastPrice - openPrice,
				priceChangePercent24h: parseFloat(pctRaw) || 0,
				high24h: parseFloat(item.highPrice || '0'),
				low24h: parseFloat(item.lowPrice || '0'),
				volume24h: parseFloat(item.volume || '0')
			};
		}

		if (exchange === 'bingx_perp') {
			const bxSym = toBingxSymbol(safeSymbol);
			const [tickerJson, premiumJson, oiJson] = await Promise.all([
				fetchJsonWithTimeout(`${BINGX_API_BASE}/openApi/swap/v2/quote/ticker?symbol=${bxSym}`),
				fetchJsonWithTimeout(
					`${BINGX_API_BASE}/openApi/swap/v2/quote/premiumIndex?symbol=${bxSym}`
				).catch(() => null),
				fetchJsonWithTimeout(
					`${BINGX_API_BASE}/openApi/swap/v2/quote/openInterest?symbol=${bxSym}`
				).catch(() => null)
			]);
			const item = tickerJson.data;
			if (!item) throw new Error('BingX Perp ticker missing');
			const prem = premiumJson?.data;
			const oiData = oiJson?.data;
			const lastPrice = parseFloat(item.lastPrice || '0');
			const markPrice = prem ? parseFloat(prem.markPrice || lastPrice) : lastPrice;
			const openInterest = oiData ? parseFloat(oiData.openInterest || '0') : 0;
			return {
				symbol: safeSymbol,
				openInterest,
				openInterestValue: openInterest, // BingX swap openInterest is reported in quote USDT notional.
				fundingRate: prem ? parseFloat(prem.lastFundingRate || '0') : 0,
				nextFundingTime: prem ? Number(prem.nextFundingTime || 0) : 0,
				markPrice,
				indexPrice: prem ? parseFloat(prem.indexPrice || lastPrice) : lastPrice,
				priceChange24h: parseFloat(item.priceChange || '0'),
				priceChangePercent24h: parseFloat(item.priceChangePercent || '0'),
				high24h: parseFloat(item.highPrice || '0'),
				low24h: parseFloat(item.lowPrice || '0'),
				volume24h: parseFloat(item.volume || '0')
			};
		}

		if (exchange === 'binance_spot') {
			const t = await fetchBinanceSpotJson(`/api/v3/ticker/24hr?symbol=${safeSymbol}`);
			const lastPrice = parseFloat(t.lastPrice || '0');
			return {
				symbol: safeSymbol,
				openInterest: 0,
				openInterestValue: 0,
				fundingRate: 0,
				nextFundingTime: 0,
				markPrice: lastPrice,
				indexPrice: lastPrice,
				priceChange24h: parseFloat(t.priceChange || '0'),
				priceChangePercent24h: parseFloat(t.priceChangePercent || '0'),
				high24h: parseFloat(t.highPrice || '0'),
				low24h: parseFloat(t.lowPrice || '0'),
				volume24h: parseFloat(t.volume || '0')
			};
		}

		const [tickerRes, premiumRes, oiRes] = await Promise.all([
			fetch(`${BINANCE_FAPI_BASE}/fapi/v1/ticker/24hr?symbol=${safeSymbol}`, {
				signal: AbortSignal.timeout(5000)
			}),
			fetch(`${BINANCE_FAPI_BASE}/fapi/v1/premiumIndex?symbol=${safeSymbol}`, {
				signal: AbortSignal.timeout(5000)
			}),
			fetch(`${BINANCE_FAPI_BASE}/fapi/v1/openInterest?symbol=${safeSymbol}`, {
				signal: AbortSignal.timeout(5000)
			})
		]);

		if (!tickerRes.ok) throw new Error(`Binance Perp ticker error ${tickerRes.status}`);
		const t = await tickerRes.json();
		const p = premiumRes.ok ? await premiumRes.json() : null;
		const oi = oiRes.ok ? await oiRes.json() : null;

		const lastPrice = parseFloat(t.lastPrice || '0');
		const openInterest = oi ? parseFloat(oi.openInterest || '0') : 0;
		const markPrice = p ? parseFloat(p.markPrice || t.lastPrice || '0') : lastPrice;

		return {
			symbol: safeSymbol,
			openInterest,
			openInterestValue: openInterest * markPrice,
			fundingRate: p ? parseFloat(p.lastFundingRate || '0') : 0,
			nextFundingTime: p ? Number(p.nextFundingTime || 0) : 0,
			markPrice,
			indexPrice: p ? parseFloat(p.indexPrice || t.lastPrice || '0') : lastPrice,
			priceChange24h: parseFloat(t.priceChange || '0'),
			priceChangePercent24h: parseFloat(t.priceChangePercent || '0'),
			high24h: parseFloat(t.highPrice || '0'),
			low24h: parseFloat(t.lowPrice || '0'),
			volume24h: parseFloat(t.volume || '0')
		};
	} catch (err) {
		console.warn(`[${exchange} Derivatives Fetch Failed]:`, err);
		return null;
	}
}

export async function fetchOpenInterestHistory(
	symbol: string = 'BTCUSDT',
	timeframe: Timeframe = '1h',
	limit: number = 30,
	exchange: ExchangeId = DEFAULT_EXCHANGE
): Promise<BybitOiPoint[]> {
	try {
		if (exchange === 'binance_spot' || exchange === 'bybit_spot' || exchange === 'bingx_spot') {
			return [];
		}
		if (exchange === 'bingx_perp') return [];
		const safeSymbol = assertSymbol(symbol);

		if (exchange === 'bybit_perp') {
			const interval = mapTimeframeToBybitOi(timeframe);
			const data = await fetchJsonWithTimeout(
				`${BYBIT_API_BASE}/v5/market/open-interest?category=linear&symbol=${safeSymbol}&intervalTime=${interval}&limit=${limit}`
			);
			if (data.retCode !== 0 || !data.result?.list) return [];

			const rawList: { openInterest: string; timestamp: string }[] = data.result.list;
			return rawList.map((item) => ({
				openInterest: parseFloat(item.openInterest),
				timestamp: parseInt(item.timestamp, 10)
			}));
		}

		const period = mapTimeframeToBinanceOi(timeframe);
		const rawList = (await fetchJsonWithTimeout(
			`${BINANCE_FAPI_BASE}/futures/data/openInterestHist?symbol=${safeSymbol}&period=${period}&limit=${limit}`
		)) as { sumOpenInterest: string; timestamp: number }[];
		if (!Array.isArray(rawList)) return [];

		// Reverse Binance oldest-first array so index 0 is latest, matching calculateDeltaOi.
		return rawList
			.map((item) => ({
				openInterest: parseFloat(item.sumOpenInterest),
				timestamp: Number(item.timestamp)
			}))
			.reverse();
	} catch (err) {
		console.warn(`[${exchange} OI History Fetch Failed]:`, err);
		return [];
	}
}

/**
 * Compute Previous Day High/Low (PDH/PDL) and Previous Week High/Low (PWH/PWL).
 */
export async function fetchKeyPriceLevels(
	symbol: string,
	exchange: ExchangeId,
	dailyCandles?: Candle[]
): Promise<KeyPriceLevels> {
	try {
		const [dCandles, wCandles] = await Promise.all([
			dailyCandles && dailyCandles.length >= 2
				? Promise.resolve(dailyCandles)
				: fetchAndCacheKlines(symbol, '1d', 5, exchange),
			fetchAndCacheKlines(symbol, '1w', 3, exchange)
		]);

		const prevDay = dCandles.length >= 2 ? dCandles[dCandles.length - 2] : null;
		const currDay = dCandles.length >= 1 ? dCandles[dCandles.length - 1] : null;
		const prevWeek = wCandles.length >= 2 ? wCandles[wCandles.length - 2] : null;
		const currWeek = wCandles.length >= 1 ? wCandles[wCandles.length - 1] : null;

		return {
			pdh: prevDay ? prevDay.high : null,
			pdl: prevDay ? prevDay.low : null,
			do: currDay ? currDay.open : null,
			pwh: prevWeek ? prevWeek.high : null,
			pwl: prevWeek ? prevWeek.low : null,
			wo: currWeek ? currWeek.open : null
		};
	} catch {
		return { pdh: null, pdl: null, do: null, pwh: null, pwl: null, wo: null };
	}
}
