import type { Candle, LiquiditySweepAnalysis } from '../types/market';
import type { SwingPoint } from './structure';
import { formatPrice } from '../utils';

/**
 * Detect Liquidity Sweeps / Swing Failure Patterns (SFP)
 * An SFP occurs when price pierces a previous key swing high/low (triggering stop orders / liquidations),
 * but fails to hold and aggressively closes back inside the previous range.
 * This is one of the highest win-rate institutional setups in crypto perpetuals.
 */
export function detectLiquiditySweep(
	candles: Candle[],
	swingHighs: SwingPoint[],
	swingLows: SwingPoint[]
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
	// Look at the last 3 candles for an active sweep
	const recentCandles = candles.slice(-3);

	// Check Bearish SFP (Sweep of Swing High)
	if (swingHighs.length > 0) {
		const targetHigh = swingHighs[swingHighs.length - 1];

		// Ensure the swing high is not part of the recent 3 candles
		if (targetHigh.index < len - 3) {
			for (const c of recentCandles) {
				const isWickSweep = c.high > targetHigh.price && c.close < targetHigh.price;
				const isSignificantWick = (c.high - Math.max(c.open, c.close)) > (c.high - c.low) * 0.35;

				if (isWickSweep && isSignificantWick) {
					return {
						detected: true,
						type: 'BEARISH_SFP',
						sweepLevel: targetHigh.price,
						label: `Bearish SFP ($${formatPrice(targetHigh.price)})`,
						description: `Price swept buy-stops above key swing high ($${formatPrice(targetHigh.price)}) with upper wick rejection. High probability fakeout / reversal.`
					};
				}
			}
		}
	}

	// Check Bullish SFP (Sweep of Swing Low)
	if (swingLows.length > 0) {
		const targetLow = swingLows[swingLows.length - 1];

		if (targetLow.index < len - 3) {
			for (const c of recentCandles) {
				const isWickSweep = c.low < targetLow.price && c.close > targetLow.price;
				const isSignificantWick = (Math.min(c.open, c.close) - c.low) > (c.high - c.low) * 0.35;

				if (isWickSweep && isSignificantWick) {
					return {
						detected: true,
						type: 'BULLISH_SFP',
						sweepLevel: targetLow.price,
						label: `Bullish SFP ($${formatPrice(targetLow.price)})`,
						description: `Price swept sell-stops below key swing low ($${formatPrice(targetLow.price)}) with lower wick absorption. Liquidation flush / reversal pattern.`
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
