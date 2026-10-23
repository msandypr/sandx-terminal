import { db } from './db';
import { candles as candlesTable, signals as signalsTable } from './db/schema';
import { eq, and, desc } from 'drizzle-orm';
import {
	mapTimeframeToBybit,
	mapTimeframeToBybitOi,
	type Candle,
	type DeltaOiAnalysis,
	type DerivativesData,
	type Timeframe
} from '../types/market';
import type { Signal } from '../types/signal';

const BYBIT_API_BASE = 'https://api.bybit.com';

/**
 * Fetch historical klines from Bybit V5 linear futures API and save to SQLite
 */
export async function fetchAndCacheBybitKlines(
	symbol: string = 'BTCUSDT',
	timeframe: Timeframe = '1h',
	limit: number = 500
): Promise<Candle[]> {
	const interval = mapTimeframeToBybit(timeframe);
	const url = `${BYBIT_API_BASE}/v5/market/kline?category=linear&symbol=${symbol}&interval=${interval}&limit=${limit}`;

	try {
		const res = await fetch(url);
		if (!res.ok) {
			throw new Error(`Bybit API error ${res.status}: ${res.statusText}`);
		}

		const data = await res.json();
		if (data.retCode !== 0) {
			throw new Error(`Bybit error: ${data.retMsg}`);
		}

		const rawList: string[][] = data.result?.list || [];

		// Bybit returns descending order (newest first) -> reverse to ascending (chronological)
		const candles: Candle[] = rawList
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

		// Persist to local SQLite
		try {
			for (const c of candles) {
				const id = `${symbol}_${timeframe}_${c.timestamp}`;
				db.insert(candlesTable)
					.values({
						id,
						symbol,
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
		} catch (dbErr) {
			console.warn('[DB Cache Warning - Bybit]', dbErr);
		}

		return candles;
	} catch (err) {
		console.warn(`[Bybit Fetch Failed] Fallback to SQLite cache for ${symbol} ${timeframe}:`, err);

		// Fallback to SQLite cache
		const cached = db
			.select()
			.from(candlesTable)
			.where(and(eq(candlesTable.symbol, symbol), eq(candlesTable.timeframe, timeframe)))
			.orderBy(desc(candlesTable.timestamp))
			.limit(limit)
			.all();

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
}

/**
 * Fetch Derivatives Context from Bybit V5 Linear Tickers endpoint
 */
export async function fetchBybitDerivatives(symbol: string = 'BTCUSDT'): Promise<DerivativesData | null> {
	try {
		const res = await fetch(`${BYBIT_API_BASE}/v5/market/tickers?category=linear&symbol=${symbol}`);
		if (!res.ok) {
			throw new Error(`Bybit tickers error ${res.status}`);
		}

		const json = await res.json();
		if (json.retCode !== 0 || !json.result?.list?.length) {
			throw new Error(`Bybit ticker error: ${json.retMsg}`);
		}

		const item = json.result.list[0];
		const lastPrice = parseFloat(item.lastPrice || '0');
		const prevPrice24h = parseFloat(item.prevPrice24h || item.lastPrice || '0');
		const priceChange24h = lastPrice - prevPrice24h;
		const priceChangePercent24h = parseFloat(item.price24hPcnt || '0') * 100;

		return {
			symbol,
			openInterest: parseFloat(item.openInterest || '0'),
			openInterestValue: parseFloat(item.openInterestValue || '0'),
			fundingRate: parseFloat(item.fundingRate || '0'),
			nextFundingTime: parseInt(item.nextFundingTime || '0', 10),
			markPrice: parseFloat(item.markPrice || item.lastPrice || '0'),
			indexPrice: parseFloat(item.indexPrice || item.lastPrice || '0'),
			priceChange24h,
			priceChangePercent24h,
			high24h: parseFloat(item.highPrice24h || '0'),
			low24h: parseFloat(item.lowPrice24h || '0'),
			volume24h: parseFloat(item.volume24h || '0')
		};
	} catch (err) {
		console.warn('[Bybit Derivatives Fetch Failed]:', err);
		return null;
	}
}

export type BybitOiPoint = {
	openInterest: number;
	timestamp: number;
};

/**
 * Fetch historical Open Interest series from Bybit V5
 */
export async function fetchBybitOpenInterestHistory(
	symbol: string = 'BTCUSDT',
	timeframe: Timeframe = '1h',
	limit: number = 30
): Promise<BybitOiPoint[]> {
	const interval = mapTimeframeToBybitOi(timeframe);
	const url = `${BYBIT_API_BASE}/v5/market/open-interest?category=linear&symbol=${symbol}&intervalTime=${interval}&limit=${limit}`;

	try {
		const res = await fetch(url);
		if (!res.ok) {
			throw new Error(`Bybit OI API error: ${res.status}`);
		}

		const data = await res.json();
		if (data.retCode !== 0 || !data.result?.list) {
			return [];
		}

		const rawList: { openInterest: string; timestamp: string }[] = data.result.list;
		return rawList.map((item) => ({
			openInterest: parseFloat(item.openInterest),
			timestamp: parseInt(item.timestamp, 10)
		}));
	} catch (err) {
		console.warn('[Bybit OI History Fetch Failed]:', err);
		return [];
	}
}

/**
 * Calculate Delta Open Interest (OI) vs Price Matrix
 */
export function calculateDeltaOi(
	oiHistory: BybitOiPoint[],
	candles: Candle[]
): DeltaOiAnalysis {
	if (oiHistory.length < 2 || candles.length < 2) {
		return {
			type: 'NEUTRAL',
			label: 'Neutral OI',
			description: 'Insufficient Open Interest history to calculate delta.',
			deltaOi: 0,
			deltaOiPercent: 0,
			deltaPricePercent: 0
		};
	}

	// Bybit returns newest first in OI history: list[0] is latest, list[1] is previous
	const latestOi = oiHistory[0].openInterest;
	const prevOi = oiHistory[1].openInterest;

	const deltaOi = latestOi - prevOi;
	const deltaOiPercent = prevOi > 0 ? Number(((deltaOi / prevOi) * 100).toFixed(2)) : 0;

	// Compare with price delta on the last 2 candles
	const currentCandle = candles[candles.length - 1];
	const prevCandle = candles[candles.length - 2];
	const deltaPrice = currentCandle.close - prevCandle.close;
	const deltaPricePercent = prevCandle.close > 0 ? Number(((deltaPrice / prevCandle.close) * 100).toFixed(2)) : 0;

	const isPriceUp = deltaPricePercent >= 0;
	const isOiUp = deltaOiPercent >= 0;

	if (isPriceUp && isOiUp) {
		return {
			type: 'LONG_BUILDUP',
			label: 'Long Buildup',
			description: `Price +${deltaPricePercent}% with OI +${deltaOiPercent}%. Institutional aggressive buyers opening new longs. Trend continuation confirmation.`,
			deltaOi: Math.round(deltaOi),
			deltaOiPercent,
			deltaPricePercent
		};
	} else if (isPriceUp && !isOiUp) {
		return {
			type: 'SHORT_COVERING',
			label: 'Short Covering / Squeeze',
			description: `Price +${deltaPricePercent}% but OI ${deltaOiPercent}%. Upward move driven by short sellers closing positions, not new capital. Fragile rally prone to sudden rejection.`,
			deltaOi: Math.round(deltaOi),
			deltaOiPercent,
			deltaPricePercent
		};
	} else if (!isPriceUp && isOiUp) {
		return {
			type: 'SHORT_BUILDUP',
			label: 'Short Buildup',
			description: `Price ${deltaPricePercent}% with OI +${deltaOiPercent}%. Aggressive sellers heavily opening short positions. Downward trend expansion.`,
			deltaOi: Math.round(deltaOi),
			deltaOiPercent,
			deltaPricePercent
		};
	} else {
		return {
			type: 'LONG_LIQUIDATION',
			label: 'Long Liquidation Flush',
			description: `Price ${deltaPricePercent}% and OI ${deltaOiPercent}%. Longs being stopped out / liquidated in a flush. Potential capitulation / absorption bounce bottom.`,
			deltaOi: Math.round(deltaOi),
			deltaOiPercent,
			deltaPricePercent
		};
	}
}

/**
 * Save generated trading signal into SQLite signals table
 */
export function saveSignalToDb(signal: Signal) {
	try {
		db.insert(signalsTable)
			.values({
				id: signal.id,
				symbol: signal.symbol,
				timeframe: signal.timeframe,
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
	} catch (err) {
		console.warn('[Save Signal Failed]:', err);
	}
}
