import type { Candle, FvgZone } from '../types/market';
import { roundPrice } from '../utils';

/**
 * Detect Fair Value Gaps (FVG) / Market Imbalances
 * A Fair Value Gap is a 3-candle pattern where rapid price displacement leaves an inefficiently priced gap:
 * - Bullish FVG: High of Candle 1 < Low of Candle 3
 * - Bearish FVG: Low of Candle 1 > High of Candle 3
 * The midpoint is known as Consequent Encroachment (CE / 50% level).
 */
export function findFairValueGaps(candles: Candle[]): FvgZone[] {
	const len = candles.length;
	if (len < 3) return [];

	const fvgZones: FvgZone[] = [];

	// Look back over the last 50 candles
	const startIdx = Math.max(2, len - 50);

	for (let i = startIdx; i < len; i++) {
		const c1 = candles[i - 2];
		const c3 = candles[i];

		// Bullish FVG: Candle 1 High < Candle 3 Low
		if (c1.high < c3.low) {
			const bottom = c1.high;
			const top = c3.low;
			const midpoint = roundPrice((top + bottom) / 2, top);

			// Check if mitigated by any subsequent candle
			let isMitigated = false;
			for (let j = i + 1; j < len; j++) {
				if (candles[j].low <= bottom) {
					isMitigated = true;
					break;
				}
			}

			fvgZones.push({
				type: 'BULLISH',
				top,
				bottom,
				midpoint,
				startTime: c1.timestamp,
				isMitigated
			});
		}

		// Bearish FVG: Candle 1 Low > Candle 3 High
		if (c1.low > c3.high) {
			const top = c1.low;
			const bottom = c3.high;
			const midpoint = roundPrice((top + bottom) / 2, top);

			let isMitigated = false;
			for (let j = i + 1; j < len; j++) {
				if (candles[j].high >= top) {
					isMitigated = true;
					break;
				}
			}

			fvgZones.push({
				type: 'BEARISH',
				top,
				bottom,
				midpoint,
				startTime: c1.timestamp,
				isMitigated
			});
		}
	}

	return fvgZones;
}

/**
 * Get the nearest active, unmitigated FVG relative to current price.
 * Prefers fresh FVGs whose 50% midpoint (CE) has not been heavily retested.
 */
export function getNearestUnmitigatedFvg(candles: Candle[]): FvgZone | null {
	if (candles.length === 0) return null;
	const currentPrice = candles[candles.length - 1].close;
	const allFvgs = findFairValueGaps(candles);

	const unmitigated = allFvgs.filter((f) => !f.isMitigated);
	if (unmitigated.length === 0) return null;

	const isFresh = (fvg: FvgZone): boolean => {
		const startTime = fvg.startTime;
		if (startTime === undefined) return true;
		const startIdx = candles.findIndex((c) => c.timestamp > startTime);
		if (startIdx < 0) return true;
		let midTouches = 0;
		for (let i = startIdx + 2; i < candles.length; i++) {
			if (fvg.type === 'BULLISH' && candles[i].low <= fvg.midpoint) midTouches += 1;
			if (fvg.type === 'BEARISH' && candles[i].high >= fvg.midpoint) midTouches += 1;
			if (midTouches >= 2) return false;
		}
		return true;
	};

	const fresh = unmitigated.filter(isFresh);
	const pool = fresh.length > 0 ? fresh : unmitigated;

	pool.sort((a, b) => {
		const distA = Math.min(Math.abs(currentPrice - a.top), Math.abs(currentPrice - a.bottom));
		const distB = Math.min(Math.abs(currentPrice - b.top), Math.abs(currentPrice - b.bottom));
		return distA - distB;
	});

	return pool[0];
}
