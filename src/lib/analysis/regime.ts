import type { Candle, MarketRegimeType } from '../types/market';
import type { ComputedIndicators } from '../indicators';

export type RegimeAnalysisResult = {
	regime: MarketRegimeType;
	description: string;
	trendStrength: number; // 0 - 100
	atrPercent: number;
	atrRatio: number; // Current ATR vs recent rolling baseline (>1 = expanding, <1 = contracting)
	efficiencyRatio: number; // Kaufman ER 0..1 (higher = cleaner directional move)
};

function computeEfficiencyRatio(candles: Candle[], period: number = 14): number {
	const len = candles.length;
	if (len <= period) return 0.5;
	const netChange = Math.abs(candles[len - 1].close - candles[len - 1 - period].close);
	let path = 0;
	for (let i = len - period; i < len; i++) {
		path += Math.abs(candles[i].close - candles[i - 1].close);
	}
	return path > 0 ? netChange / path : 0;
}

function computeAtrRatio(atrSeries: (number | null)[], latestAtr: number | null): number {
	if (!latestAtr || latestAtr <= 0) return 1;
	const window = atrSeries.slice(-60, -1).filter((v): v is number => v !== null && v > 0);
	if (window.length < 10) return 1;
	const avg = window.reduce((acc, v) => acc + v, 0) / window.length;
	return avg > 0 ? latestAtr / avg : 1;
}

export function detectMarketRegime(
	candles: Candle[],
	indicators: ComputedIndicators
): RegimeAnalysisResult {
	if (candles.length < 50) {
		return {
			regime: 'UNKNOWN',
			description: 'Not enough data points',
			trendStrength: 0,
			atrPercent: 0,
			atrRatio: 1,
			efficiencyRatio: 0.5
		};
	}

	const len = candles.length;
	const currentPrice = candles[len - 1].close;
	const { ema20, ema50, ema200, rsi, atr } = indicators.latest;
	const structure = indicators.structure;

	const atrPercent = atr && currentPrice > 0 ? (atr / currentPrice) * 100 : 0;
	const atrRatio = computeAtrRatio(indicators.atrSeries, atr);
	const efficiencyRatio = computeEfficiencyRatio(candles, 14);

	const ema20Prev = len >= 6 ? indicators.ema20Series[len - 6] : null;
	const ema20SlopeUp = ema20 !== null && ema20Prev !== null && ema20 > ema20Prev;
	const ema20SlopeDown = ema20 !== null && ema20Prev !== null && ema20 < ema20Prev;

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

	// Relative volatility regime adapts cleanly across 15m/1h/4h/1d and BTC/Alt/Gold.
	const isExtremeVol = atrPercent > 4.5 || (atrRatio > 1.85 && atrPercent > 1.5);
	if (isExtremeVol) {
		return {
			regime: 'HIGH_VOLATILITY',
			description: `High volatility expansion (ATR ${atrPercent.toFixed(2)}%, ${atrRatio.toFixed(2)}x avg)`,
			trendStrength: 55,
			atrPercent,
			atrRatio,
			efficiencyRatio
		};
	}

	if (hasEmaStackBull && structure.bias === 'BULLISH' && (rsi ?? 50) >= 48) {
		const erBonus = Math.round(efficiencyRatio * 18);
		const strength = Math.min(100, Math.round(52 + ((rsi ?? 50) - 50) * 1.2 + erBonus));
		return {
			regime: 'TRENDING_BULL',
			description: 'Strong Bullish Alignment (EMA Stack + HH/HL Structure)',
			trendStrength: strength,
			atrPercent,
			atrRatio,
			efficiencyRatio
		};
	}

	if (hasEmaStackBear && structure.bias === 'BEARISH' && (rsi ?? 50) <= 52) {
		const erBonus = Math.round(efficiencyRatio * 18);
		const strength = Math.min(100, Math.round(52 + (50 - (rsi ?? 50)) * 1.2 + erBonus));
		return {
			regime: 'TRENDING_BEAR',
			description: 'Strong Bearish Alignment (EMA Stack + LH/LL Structure)',
			trendStrength: strength,
			atrPercent,
			atrRatio,
			efficiencyRatio
		};
	}

	// Filter choppy sideways noise using efficiency ratio + EMA20 slope.
	if (
		ema20 !== null &&
		ema50 !== null &&
		currentPrice > ema50 &&
		(rsi ?? 50) > 52 &&
		ema20SlopeUp &&
		efficiencyRatio >= 0.25
	) {
		return {
			regime: 'TRENDING_BULL',
			description: 'Moderate Bullish Trend (Price above EMA50)',
			trendStrength: Math.min(78, Math.round(58 + efficiencyRatio * 25)),
			atrPercent,
			atrRatio,
			efficiencyRatio
		};
	}

	if (
		ema20 !== null &&
		ema50 !== null &&
		currentPrice < ema50 &&
		(rsi ?? 50) < 48 &&
		ema20SlopeDown &&
		efficiencyRatio >= 0.25
	) {
		return {
			regime: 'TRENDING_BEAR',
			description: 'Moderate Bearish Trend (Price below EMA50)',
			trendStrength: Math.min(78, Math.round(58 + efficiencyRatio * 25)),
			atrPercent,
			atrRatio,
			efficiencyRatio
		};
	}

	if (atrRatio < 0.62) {
		return {
			regime: 'LOW_VOLATILITY',
			description: `Volatility compression (${atrRatio.toFixed(2)}x avg ATR)`,
			trendStrength: 20,
			atrPercent,
			atrRatio,
			efficiencyRatio
		};
	}

	return {
		regime: 'RANGING',
		description:
			efficiencyRatio < 0.25
				? 'Choppy / Sideways consolidation'
				: 'Sideways / Consolidation inside range',
		trendStrength: 35,
		atrPercent,
		atrRatio,
		efficiencyRatio
	};
}
