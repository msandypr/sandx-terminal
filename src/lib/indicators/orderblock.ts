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
 * - Bullish OB: Last down (bearish) candle before a strong upward displacement
 * - Bearish OB: Last up (bullish) candle before a strong downward displacement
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
		const avgBody = (Math.abs(next1.close - next1.open) + Math.abs(next2.close - next2.open)) / 2;

		// 1. Bullish Order Block (Demand): Bearish candle followed by strong bullish expansion
		const isBearishCandle = c.close < c.open;
		const isStrongUpDisplacement =
			next1.close > next1.open && next2.close > next2.open && next1.close > c.high;

		if (isBearishCandle && isStrongUpDisplacement && avgBody > cBody * 0.8) {
			const top = c.high;
			const bottom = c.low;
			const midpoint = roundPrice((top + bottom) / 2, top);

			// Check if mitigated (price traded below the OB low)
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

		// 2. Bearish Order Block (Supply): Bullish candle followed by strong downward expansion
		const isBullishCandle = c.close > c.open;
		const isStrongDownDisplacement =
			next1.close < next1.open && next2.close < next2.open && next1.close < c.low;

		if (isBullishCandle && isStrongDownDisplacement && avgBody > cBody * 0.8) {
			const top = c.high;
			const bottom = c.low;
			const midpoint = roundPrice((top + bottom) / 2, top);

			// Check if mitigated (price traded above the OB high)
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
