import { and, desc, eq, like } from 'drizzle-orm';
import type { BybitOiPoint } from '../analysis/oi';
import {
	isValidSymbol,
	mapTimeframeToBinance,
	mapTimeframeToBinanceOi,
	mapTimeframeToBybit,
	mapTimeframeToBybitOi,
	type Candle,
	type DerivativesData,
	type ExchangeId,
	type KeyPriceLevels,
	type Timeframe
} from '../types/market';
import { getDb } from './db';
import { candles as candlesTable } from './db/schema';

const BINANCE_SPOT_BASE = 'https://api.binance.com';
const BINANCE_FAPI_BASE = 'https://fapi.binance.com';
const BYBIT_API_BASE = 'https://api.bybit.com';

function assertSymbol(symbol: string): string {
	const normalized = symbol.toUpperCase();
	if (!isValidSymbol(normalized)) {
		throw new Error(`Invalid symbol: ${symbol}`);
	}
	return normalized;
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

async function fetchRemoteKlines(
	symbol: string,
	timeframe: Timeframe,
	limit: number,
	exchange: ExchangeId,
	endTime?: number
): Promise<Candle[]> {
	if (exchange === 'bybit_perp') {
		const interval = mapTimeframeToBybit(timeframe);
		const endParam = endTime ? `&end=${endTime - 1}` : '';
		const url = `${BYBIT_API_BASE}/v5/market/kline?category=linear&symbol=${symbol}&interval=${interval}&limit=${limit}${endParam}`;
		const res = await fetch(url);
		if (!res.ok) throw new Error(`Bybit API error ${res.status}: ${res.statusText}`);

		const data = await res.json();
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

	const base = exchange === 'binance_spot' ? BINANCE_SPOT_BASE : BINANCE_FAPI_BASE;
	const path = exchange === 'binance_spot' ? '/api/v3/klines' : '/fapi/v1/klines';
	const interval = mapTimeframeToBinance(timeframe);
	const endParam = endTime ? `&endTime=${endTime - 1}` : '';
	const url = `${base}${path}?symbol=${symbol}&interval=${interval}&limit=${limit}${endParam}`;

	const res = await fetch(url);
	if (!res.ok) throw new Error(`Binance API error ${res.status}: ${res.statusText}`);

	const rawList = (await res.json()) as BinanceKlineRow[];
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
 * Fetch klines from the selected exchange and cache them in SQLite per exchange.
 */
export async function fetchAndCacheKlines(
	symbol: string = 'BTCUSDT',
	timeframe: Timeframe = '1h',
	limit: number = 500,
	exchange: ExchangeId = 'binance_perp',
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
	exchange: ExchangeId = 'binance_perp'
): Promise<DerivativesData | null> {
	try {
		const safeSymbol = assertSymbol(symbol);

		if (exchange === 'bybit_perp') {
			const res = await fetch(
				`${BYBIT_API_BASE}/v5/market/tickers?category=linear&symbol=${safeSymbol}`
			);
			if (!res.ok) throw new Error(`Bybit tickers error ${res.status}`);

			const json = await res.json();
			if (json.retCode !== 0 || !json.result?.list?.length) {
				throw new Error(`Bybit ticker error: ${json.retMsg}`);
			}

			const item = json.result.list[0];
			const lastPrice = parseFloat(item.lastPrice || '0');
			const prevPrice24h = parseFloat(item.prevPrice24h || item.lastPrice || '0');
			return {
				symbol: safeSymbol,
				openInterest: parseFloat(item.openInterest || '0'),
				openInterestValue: parseFloat(item.openInterestValue || '0'),
				fundingRate: parseFloat(item.fundingRate || '0'),
				nextFundingTime: parseInt(item.nextFundingTime || '0', 10),
				markPrice: parseFloat(item.markPrice || item.lastPrice || '0'),
				indexPrice: parseFloat(item.indexPrice || item.lastPrice || '0'),
				priceChange24h: lastPrice - prevPrice24h,
				priceChangePercent24h: parseFloat(item.price24hPcnt || '0') * 100,
				high24h: parseFloat(item.highPrice24h || '0'),
				low24h: parseFloat(item.lowPrice24h || '0'),
				volume24h: parseFloat(item.volume24h || '0')
			};
		}

		if (exchange === 'binance_spot') {
			const res = await fetch(`${BINANCE_SPOT_BASE}/api/v3/ticker/24hr?symbol=${safeSymbol}`);
			if (!res.ok) throw new Error(`Binance Spot ticker error ${res.status}`);
			const t = await res.json();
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
			fetch(`${BINANCE_FAPI_BASE}/fapi/v1/ticker/24hr?symbol=${safeSymbol}`),
			fetch(`${BINANCE_FAPI_BASE}/fapi/v1/premiumIndex?symbol=${safeSymbol}`),
			fetch(`${BINANCE_FAPI_BASE}/fapi/v1/openInterest?symbol=${safeSymbol}`)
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
	exchange: ExchangeId = 'binance_perp'
): Promise<BybitOiPoint[]> {
	try {
		if (exchange === 'binance_spot') return [];
		const safeSymbol = assertSymbol(symbol);

		if (exchange === 'bybit_perp') {
			const interval = mapTimeframeToBybitOi(timeframe);
			const url = `${BYBIT_API_BASE}/v5/market/open-interest?category=linear&symbol=${safeSymbol}&intervalTime=${interval}&limit=${limit}`;
			const res = await fetch(url);
			if (!res.ok) throw new Error(`Bybit OI API error: ${res.status}`);

			const data = await res.json();
			if (data.retCode !== 0 || !data.result?.list) return [];

			const rawList: { openInterest: string; timestamp: string }[] = data.result.list;
			return rawList.map((item) => ({
				openInterest: parseFloat(item.openInterest),
				timestamp: parseInt(item.timestamp, 10)
			}));
		}

		const period = mapTimeframeToBinanceOi(timeframe);
		const url = `${BINANCE_FAPI_BASE}/futures/data/openInterestHist?symbol=${safeSymbol}&period=${period}&limit=${limit}`;
		const res = await fetch(url);
		if (!res.ok) throw new Error(`Binance OI API error: ${res.status}`);

		const rawList = (await res.json()) as { sumOpenInterest: string; timestamp: number }[];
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
