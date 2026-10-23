import type { Candle, DivergenceAnalysis } from '../types/market';
import type { SwingPoint } from './structure';
import { formatPrice } from '../utils';

/**
 * Detect Regular and Hidden RSI Divergences
 * - Regular Bullish: Price Lower Low, RSI Higher Low (Reversal)
 * - Regular Bearish: Price Higher High, RSI Lower High (Reversal)
 * - Hidden Bullish: Price Higher Low, RSI Lower Low (Strong Trend Continuation)
 * - Hidden Bearish: Price Lower High, RSI Higher High (Strong Trend Continuation)
 */
export function detectRsiDivergence(
	candles: Candle[],
	rsiSeries: (number | null)[],
	swingHighs: SwingPoint[],
	swingLows: SwingPoint[]
): DivergenceAnalysis {
	if (candles.length < 20 || rsiSeries.length < 20) {
		return {
			type: 'NONE',
			label: 'No Divergence',
			description: 'Not enough data to calculate divergence',
			priceLevel: candles[candles.length - 1]?.close ?? 0,
			rsiLevel: 50
		};
	}

	const currentPrice = candles[candles.length - 1].close;
	const currentRsi = rsiSeries[rsiSeries.length - 1] ?? 50;

	// Check Bullish Divergences (on Swing Lows)
	if (swingLows.length >= 2) {
		const lastLow = swingLows[swingLows.length - 1];
		const prevLow = swingLows[swingLows.length - 2];

		const lastRsi = rsiSeries[lastLow.index];
		const prevRsi = rsiSeries[prevLow.index];

		if (lastRsi !== null && prevRsi !== null) {
			// Only consider if the last swing low is relatively recent (within last 25 candles)
			const isRecent = candles.length - 1 - lastLow.index <= 25;

			if (isRecent) {
				// Regular Bullish: Price Lower Low, RSI Higher Low
				if (lastLow.price < prevLow.price && lastRsi > prevRsi + 1.5) {
					return {
						type: 'REGULAR_BULLISH',
						label: 'Regular Bullish Divergence',
						description: `Price made Lower Low ($${formatPrice(lastLow.price)}) while RSI made Higher Low (${lastRsi.toFixed(1)} vs ${prevRsi.toFixed(1)}). Potential upward reversal.`,
						priceLevel: lastLow.price,
						rsiLevel: lastRsi
					};
				}

				// Hidden Bullish: Price Higher Low, RSI Lower Low
				if (lastLow.price > prevLow.price && lastRsi < prevRsi - 1.5) {
					return {
						type: 'HIDDEN_BULLISH',
						label: 'Hidden Bullish Divergence',
						description: `Price maintained Higher Low ($${formatPrice(lastLow.price)}) despite RSI dropping to Lower Low (${lastRsi.toFixed(1)} vs ${prevRsi.toFixed(1)}). Strong trend continuation signal.`,
						priceLevel: lastLow.price,
						rsiLevel: lastRsi
					};
				}
			}
		}
	}

	// Check Bearish Divergence (using swing highs)
	if (swingHighs.length >= 2) {
		const lastHigh = swingHighs[swingHighs.length - 1];
		const prevHigh = swingHighs[swingHighs.length - 2];

		const lastRsi = rsiSeries[lastHigh.index];
		const prevRsi = rsiSeries[prevHigh.index];

		if (lastRsi !== null && prevRsi !== null && lastRsi !== undefined && prevRsi !== undefined) {
			const isRecent = candles.length - 1 - lastHigh.index <= 25;

			if (isRecent) {
				// Regular Bearish: Price Higher High, RSI Lower High
				if (lastHigh.price > prevHigh.price && lastRsi < prevRsi - 1.5) {
					return {
						type: 'REGULAR_BEARISH',
						label: 'Regular Bearish Divergence',
						description: `Price pushed Higher High ($${formatPrice(lastHigh.price)}) while RSI lost momentum (${lastRsi.toFixed(1)} vs ${prevRsi.toFixed(1)}). Exhaustion / reversal warning.`,
						priceLevel: lastHigh.price,
						rsiLevel: lastRsi
					};
				}

				// Hidden Bearish: Price Lower High, RSI Higher High
				if (lastHigh.price < prevHigh.price && lastRsi > prevRsi + 1.5) {
					return {
						type: 'HIDDEN_BEARISH',
						label: 'Hidden Bearish Divergence',
						description: `Price formed Lower High ($${formatPrice(lastHigh.price)}) while RSI reached Higher High (${lastRsi.toFixed(1)} vs ${prevRsi.toFixed(1)}). Strong bearish continuation.`,
						priceLevel: lastHigh.price,
						rsiLevel: lastRsi
					};
				}
			}
		}
	}

	return {
		type: 'NONE',
		label: 'Clean Momentum',
		description: 'No significant momentum divergence detected between price swings and RSI.',
		priceLevel: currentPrice,
		rsiLevel: currentRsi
	};
}
