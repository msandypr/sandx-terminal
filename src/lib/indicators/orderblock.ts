import type { Candle } from '../types/market';
import { formatPrice, roundPrice } from '../utils';

export type OrderBlockZone = {
	type: 'BULLISH' | 'BEARISH';
	top: number;
	bottom: number;
	midpoint: number;
	candleIndex: number;
	timestamp: number;
	isMitigated: boolean;
	label: string;
};

/**
 * Detect institutional Order Blocks (OB)
 * - Bullish OB: Last down (bearish) candle before a strong upward displacement (2-bar or 1-bar marubozu)
 * - Bearish OB: Last up (bullish) candle before a strong downward displacement (2-bar or 1-bar marubozu)
 */
export function findOrderBlocks(candles: Candle[], lookback: number = 50): OrderBlockZone[] {
	const len = candles.length;
	if (len < 5) return [];

	const orderBlocks: OrderBlockZone[] = [];
	const startIdx = Math.max(1, len - lookback);

	for (let i = startIdx; i < len - 2; i++) {
		const c = candles[i];
		const next1 = candles[i + 1];
		const next2 = candles[i + 2];

		const cBody = Math.abs(c.close - c.open);
		const next1Body = Math.abs(next1.close - next1.open);
		const next1Range = next1.high - next1.low;
		const avgBody = (next1Body + Math.abs(next2.close - next2.open)) / 2;

		const isBearishCandle = c.close < c.open;
		const isTwoBarUp =
			next1.close > next1.open &&
			next2.close > next2.open &&
			next1.close > c.high &&
			avgBody > cBody * 0.8;
		const isMarubozuUp =
			next1.close > next1.open &&
			next1.close > c.high &&
			next1Range > 0 &&
			next1Body >= next1Range * 0.65 &&
			next1Body > cBody * 1.3;

		if (isBearishCandle && (isTwoBarUp || isMarubozuUp)) {
			const top = c.high;
			const bottom = c.low;
			const midpoint = roundPrice((top + bottom) / 2, top);

			let isMitigated = false;
			for (let j = i + 3; j < len; j++) {
				if (candles[j].low < bottom) {
					isMitigated = true;
					break;
				}
			}

			orderBlocks.push({
				type: 'BULLISH',
				top,
				bottom,
				midpoint,
				candleIndex: i,
				timestamp: c.timestamp,
				isMitigated,
				label: `Bullish OB ($${formatPrice(bottom)} - $${formatPrice(top)})`
			});
		}

		const isBullishCandle = c.close > c.open;
		const isTwoBarDown =
			next1.close < next1.open &&
			next2.close < next2.open &&
			next1.close < c.low &&
			avgBody > cBody * 0.8;
		const isMarubozuDown =
			next1.close < next1.open &&
			next1.close < c.low &&
			next1Range > 0 &&
			next1Body >= next1Range * 0.65 &&
			next1Body > cBody * 1.3;

		if (isBullishCandle && (isTwoBarDown || isMarubozuDown)) {
			const top = c.high;
			const bottom = c.low;
			const midpoint = roundPrice((top + bottom) / 2, top);

			let isMitigated = false;
			for (let j = i + 3; j < len; j++) {
				if (candles[j].high > top) {
					isMitigated = true;
					break;
				}
			}

			orderBlocks.push({
				type: 'BEARISH',
				top,
				bottom,
				midpoint,
				candleIndex: i,
				timestamp: c.timestamp,
				isMitigated,
				label: `Bearish OB ($${formatPrice(bottom)} - $${formatPrice(top)})`
			});
		}
	}

	return orderBlocks;
}

/**
 * Get nearest active (unmitigated) Order Blocks to current price
 */
export function getNearestOrderBlocks(candles: Candle[]): {
	demandOb: OrderBlockZone | null;
	supplyOb: OrderBlockZone | null;
} {
	if (candles.length < 5) return { demandOb: null, supplyOb: null };
	const currentPrice = candles[candles.length - 1].close;
	const blocks = findOrderBlocks(candles);

	const unmitigatedDemand = blocks
		.filter((b) => b.type === 'BULLISH' && !b.isMitigated && b.top <= currentPrice * 1.01)
		.sort((a, b) => b.top - a.top);

	const unmitigatedSupply = blocks
		.filter((b) => b.type === 'BEARISH' && !b.isMitigated && b.bottom >= currentPrice * 0.99)
		.sort((a, b) => a.bottom - b.bottom);

	return {
		demandOb: unmitigatedDemand[0] || null,
		supplyOb: unmitigatedSupply[0] || null
	};
}
