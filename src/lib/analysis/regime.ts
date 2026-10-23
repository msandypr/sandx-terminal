import type { Candle, MarketRegimeType } from '../types/market';
import type { ComputedIndicators } from '../indicators';

export type RegimeAnalysisResult = {
	regime: MarketRegimeType;
	description: string;
	trendStrength: number; // 0 - 100
	atrPercent: number;
};

export function detectMarketRegime(
	candles: Candle[],
	indicators: ComputedIndicators
): RegimeAnalysisResult {
	if (candles.length < 50) {
		return {
			regime: 'UNKNOWN',
			description: 'Not enough data points',
			trendStrength: 0,
			atrPercent: 0
		};
	}

	const currentPrice = candles[candles.length - 1].close;
	const { ema20, ema50, ema200, rsi, atr } = indicators.latest;
	const structure = indicators.structure;

	const atrPercent = atr && currentPrice > 0 ? (atr / currentPrice) * 100 : 0;

	// Check EMA alignment
	const hasEmaStackBull =
		ema20 !== null &&
		ema50 !== null &&
		ema200 !== null &&
		currentPrice > ema20 &&
		ema20 > ema50 &&
		ema50 > ema200;

	const hasEmaStackBear =
		ema20 !== null &&
		ema50 !== null &&
		ema200 !== null &&
		currentPrice < ema20 &&
		ema20 < ema50 &&
		ema50 < ema200;

	// Check Volatility
	if (atrPercent > 3.0) {
		return {
			regime: 'HIGH_VOLATILITY',
			description: `Extreme volatility (ATR ${atrPercent.toFixed(2)}%)`,
			trendStrength: 60,
			atrPercent
		};
	}

	if (hasEmaStackBull && structure.bias === 'BULLISH' && (rsi ?? 50) >= 48) {
		const strength = Math.min(
			100,
			Math.round(50 + ((rsi ?? 50) - 50) * 1.5 + (structure.bias === 'BULLISH' ? 20 : 0))
		);
		return {
			regime: 'TRENDING_BULL',
			description: 'Strong Bullish Alignment (EMA Stack + HH/HL Structure)',
			trendStrength: strength,
			atrPercent
		};
	}

	if (hasEmaStackBear && structure.bias === 'BEARISH' && (rsi ?? 50) <= 52) {
		const strength = Math.min(
			100,
			Math.round(50 + (50 - (rsi ?? 50)) * 1.5 + (structure.bias === 'BEARISH' ? 20 : 0))
		);
		return {
			regime: 'TRENDING_BEAR',
			description: 'Strong Bearish Alignment (EMA Stack + LH/LL Structure)',
			trendStrength: strength,
			atrPercent
		};
	}

	// Mild bull / bear
	if (ema20 !== null && ema50 !== null && currentPrice > ema50 && (rsi ?? 50) > 52) {
		return {
			regime: 'TRENDING_BULL',
			description: 'Moderate Bullish Trend (Price above EMA50)',
			trendStrength: 65,
			atrPercent
		};
	}

	if (ema20 !== null && ema50 !== null && currentPrice < ema50 && (rsi ?? 50) < 48) {
		return {
			regime: 'TRENDING_BEAR',
			description: 'Moderate Bearish Trend (Price below EMA50)',
			trendStrength: 65,
			atrPercent
		};
	}

	if (atrPercent < 0.5) {
		return {
			regime: 'LOW_VOLATILITY',
			description: `Low volatility compression (ATR ${atrPercent.toFixed(2)}%)`,
			trendStrength: 20,
			atrPercent
		};
	}

	return {
		regime: 'RANGING',
		description: 'Sideways / Consolidation inside range',
		trendStrength: 35,
		atrPercent
	};
}
