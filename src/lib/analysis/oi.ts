import type { Candle, DeltaOiAnalysis } from '../types/market';

export type BybitOiPoint = {
	openInterest: number;
	timestamp: number;
};

/**
 * Classify Open Interest vs Price change into one of four institutional flow quadrants.
 */
export function calculateDeltaOi(oiHistory: BybitOiPoint[], candles: Candle[]): DeltaOiAnalysis {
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

	// Bybit returns OI history newest-first: list[0] is latest, list[1] is previous.
	const latestOi = oiHistory[0].openInterest;
	const prevOi = oiHistory[1].openInterest;

	const deltaOi = latestOi - prevOi;
	const deltaOiPercent = prevOi > 0 ? Number(((deltaOi / prevOi) * 100).toFixed(2)) : 0;

	const currentCandle = candles[candles.length - 1];
	const prevCandle = candles[candles.length - 2];
	const deltaPrice = currentCandle.close - prevCandle.close;
	const deltaPricePercent =
		prevCandle.close > 0 ? Number(((deltaPrice / prevCandle.close) * 100).toFixed(2)) : 0;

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
	}

	if (isPriceUp && !isOiUp) {
		return {
			type: 'SHORT_COVERING',
			label: 'Short Covering / Squeeze',
			description: `Price +${deltaPricePercent}% but OI ${deltaOiPercent}%. Upward move driven by short sellers closing positions, not new capital. Fragile rally prone to sudden rejection.`,
			deltaOi: Math.round(deltaOi),
			deltaOiPercent,
			deltaPricePercent
		};
	}

	if (!isPriceUp && isOiUp) {
		return {
			type: 'SHORT_BUILDUP',
			label: 'Short Buildup',
			description: `Price ${deltaPricePercent}% with OI +${deltaOiPercent}%. Aggressive sellers heavily opening short positions. Downward trend expansion.`,
			deltaOi: Math.round(deltaOi),
			deltaOiPercent,
			deltaPricePercent
		};
	}

	return {
		type: 'LONG_LIQUIDATION',
		label: 'Long Liquidation Flush',
		description: `Price ${deltaPricePercent}% and OI ${deltaOiPercent}%. Longs being stopped out / liquidated in a flush. Potential capitulation / absorption bounce bottom.`,
		deltaOi: Math.round(deltaOi),
		deltaOiPercent,
		deltaPricePercent
	};
}
