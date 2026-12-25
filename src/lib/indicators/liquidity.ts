import type { Candle, KeyPriceLevels, LiquiditySweepAnalysis } from '../types/market';
import type { SwingPoint } from './structure';
import { formatPrice } from '../utils';

type SweepTarget = {
	price: number;
	label: string;
};

/**
 * Detect Liquidity Sweeps / Swing Failure Patterns (SFP)
 * Checks the last 2 swing highs/lows and key Daily/Weekly levels (PDH/PDL/PWH/PWL)
 * for stop-runs that aggressively close back inside the prior range.
 */
export function detectLiquiditySweep(
	candles: Candle[],
	swingHighs: SwingPoint[],
	swingLows: SwingPoint[],
	levels?: KeyPriceLevels | null
): LiquiditySweepAnalysis {
	if (candles.length < 15) {
		return {
			detected: false,
			type: 'NONE',
			sweepLevel: null,
			label: 'Clean Liquidity',
			description: 'No liquidity sweep detected'
		};
	}

	const len = candles.length;
	const recentCandles = candles.slice(-3);

	const highTargets: SweepTarget[] = [];
	const lowTargets: SweepTarget[] = [];

	// Check last 2 swing highs/lows formed before the recent 3-bar sweep window.
	for (const sh of swingHighs.slice(-2).reverse()) {
		if (sh.index < len - 3) {
			highTargets.push({ price: sh.price, label: 'swing high' });
		}
	}
	for (const sl of swingLows.slice(-2).reverse()) {
		if (sl.index < len - 3) {
			lowTargets.push({ price: sl.price, label: 'swing low' });
		}
	}

	// Include major institutional liquidity pools (PDH/PWH & PDL/PWL).
	if (levels?.pdh) highTargets.push({ price: levels.pdh, label: 'PDH' });
	if (levels?.pwh) highTargets.push({ price: levels.pwh, label: 'PWH' });
	if (levels?.pdl) lowTargets.push({ price: levels.pdl, label: 'PDL' });
	if (levels?.pwl) lowTargets.push({ price: levels.pwl, label: 'PWL' });

	for (const c of [...recentCandles].reverse()) {
		const range = c.high - c.low;
		if (range <= 0) continue;

		const upperWick = c.high - Math.max(c.open, c.close);
		const lowerWick = Math.min(c.open, c.close) - c.low;

		if (upperWick > range * 0.35) {
			for (const target of highTargets) {
				if (c.high > target.price && c.close < target.price) {
					return {
						detected: true,
						type: 'BEARISH_SFP',
						sweepLevel: target.price,
						label: `Bearish SFP ($${formatPrice(target.price)})`,
						description: `Price swept buy-stops above ${target.label} ($${formatPrice(target.price)}) with upper wick rejection.`
					};
				}
			}
		}

		if (lowerWick > range * 0.35) {
			for (const target of lowTargets) {
				if (c.low < target.price && c.close > target.price) {
					return {
						detected: true,
						type: 'BULLISH_SFP',
						sweepLevel: target.price,
						label: `Bullish SFP ($${formatPrice(target.price)})`,
						description: `Price swept sell-stops below ${target.label} ($${formatPrice(target.price)}) with lower wick absorption.`
					};
				}
			}
		}
	}

	return {
		detected: false,
		type: 'NONE',
		sweepLevel: null,
		label: 'Clean Range',
		description: 'No recent liquidity sweeps or fakeout patterns detected.'
	};
}
