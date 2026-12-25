import type { Candle, DerivativesData, InstitutionalAlpha } from '../types/market';
import type { ComputedIndicators, OrderBlockZone } from '../indicators';
import type { RegimeAnalysisResult } from '../analysis/regime';
import type { IctBiasSummary } from '../analysis/ict';
import type { SignalScoreBreakdown } from '../types/signal';

/**
 * Score market conditions according to PRD section 16 weights:
 * Trend (20%), Structure (20%), Momentum (15%), Volume (15%),
 * Derivatives (10%), Volatility (10%), Consensus (10%)
 * Plus ICT dealing range, Order Block / FVG proximity, Delta OI, Divergence, SFP, and Killzones.
 */
export function calculateSignalScore(
	direction: 'LONG' | 'SHORT',
	candles: Candle[],
	indicators: ComputedIndicators,
	regime: RegimeAnalysisResult,
	derivatives?: DerivativesData | null,
	htfBias?: 'BULLISH' | 'BEARISH' | 'NEUTRAL',
	institutional?: InstitutionalAlpha | null,
	ictBias?: IctBiasSummary | null,
	orderBlocks?: OrderBlockZone[],
	hasDerivatives?: boolean
): SignalScoreBreakdown {
	const currentPrice = candles[candles.length - 1].close;
	const { ema20, ema50, ema200, rsi, atr, rvol } = indicators.latest;
	const structure = indicators.structure;
	const proximityUnit = atr && atr > 0 ? atr : currentPrice * 0.01;

	// 1. Trend Score (20 pts max)
	let trendScore = 0;
	if (direction === 'LONG') {
		if (ema20 && currentPrice > ema20) trendScore += 30;
		if (ema50 && currentPrice > ema50) trendScore += 30;
		if (ema200 && currentPrice > ema200) trendScore += 40;
	} else {
		if (ema20 && currentPrice < ema20) trendScore += 30;
		if (ema50 && currentPrice < ema50) trendScore += 30;
		if (ema200 && currentPrice < ema200) trendScore += 40;
	}

	// 2. Structure Score (20 pts max)
	let structureScore: number;
	if (direction === 'LONG') {
		if (structure.bias === 'BULLISH') structureScore = 90;
		else if (structure.bias === 'RANGING') structureScore = 50;
		else structureScore = 15;

		// Institutional SFP & FVG bonus
		if (institutional?.liquiditySweep.type === 'BULLISH_SFP') {
			structureScore = 100; // Perfect low-sweep reversal/absorption
		} else if (institutional?.liquiditySweep.type === 'BEARISH_SFP') {
			structureScore = Math.min(structureScore, 25); // Resistance rejected with fakeout
		}

		// Only award FVG bonus when price is actually near the unmitigated zone.
		if (
			institutional?.nearestFvg?.type === 'BULLISH' &&
			!institutional.nearestFvg.isMitigated &&
			Math.abs(currentPrice - institutional.nearestFvg.midpoint) <= 1.2 * proximityUnit
		) {
			structureScore = Math.min(100, structureScore + 10);
		}
	} else {
		if (structure.bias === 'BEARISH') structureScore = 90;
		else if (structure.bias === 'RANGING') structureScore = 50;
		else structureScore = 15;

		if (institutional?.liquiditySweep.type === 'BEARISH_SFP') {
			structureScore = 100; // Perfect high-sweep rejection
		} else if (institutional?.liquiditySweep.type === 'BULLISH_SFP') {
			structureScore = Math.min(structureScore, 25);
		}

		if (
			institutional?.nearestFvg?.type === 'BEARISH' &&
			!institutional.nearestFvg.isMitigated &&
			Math.abs(currentPrice - institutional.nearestFvg.midpoint) <= 1.2 * proximityUnit
		) {
			structureScore = Math.min(100, structureScore + 10);
		}
	}

	// ICT Dealing Range (Premium/Discount) & nearby Order Block alignment.
	if (ictBias) {
		if (direction === 'LONG') {
			if (ictBias.zone === 'DISCOUNT') structureScore += 8;
			else if (ictBias.zone === 'PREMIUM') structureScore -= 10;
		} else {
			if (ictBias.zone === 'PREMIUM') structureScore += 8;
			else if (ictBias.zone === 'DISCOUNT') structureScore -= 10;
		}
	}

	if (orderBlocks && orderBlocks.length > 0) {
		const unmit = orderBlocks.filter((b) => !b.isMitigated);
		const nearAligned = unmit.some(
			(b) =>
				b.type === (direction === 'LONG' ? 'BULLISH' : 'BEARISH') &&
				Math.abs(currentPrice - b.midpoint) <= 1.2 * proximityUnit
		);
		const nearOpposingAhead = unmit.some((b) => {
			if (direction === 'LONG') {
				return (
					b.type === 'BEARISH' &&
					b.bottom >= currentPrice &&
					b.bottom - currentPrice <= 0.8 * proximityUnit
				);
			}
			return (
				b.type === 'BULLISH' && b.top <= currentPrice && currentPrice - b.top <= 0.8 * proximityUnit
			);
		});
		if (nearAligned) structureScore += 6;
		if (nearOpposingAhead) structureScore -= 10;
	}

	structureScore = Math.min(100, Math.max(0, structureScore));

	// 3. Momentum Score (15 pts max)
	let momentumScore: number;
	const currentRsi = rsi ?? 50;
	if (direction === 'LONG') {
		if (currentRsi >= 50 && currentRsi <= 68) momentumScore = 95;
		else if (currentRsi > 68 && currentRsi <= 78) momentumScore = 70;
		else if (currentRsi > 78)
			momentumScore = 30; // Overbought
		else if (currentRsi >= 40 && currentRsi < 50)
			momentumScore = 65; // Pullback
		else momentumScore = 20;

		// Divergence Confluence
		if (institutional?.divergence.type === 'HIDDEN_BULLISH') {
			momentumScore = 100; // Strongest continuation trigger
		} else if (institutional?.divergence.type === 'REGULAR_BULLISH') {
			momentumScore = Math.max(momentumScore, 85);
		} else if (institutional?.divergence.type === 'REGULAR_BEARISH') {
			momentumScore = Math.min(momentumScore, 35); // Reversal warning
		}
	} else {
		if (currentRsi >= 32 && currentRsi <= 50) momentumScore = 95;
		else if (currentRsi >= 22 && currentRsi < 32) momentumScore = 70;
		else if (currentRsi < 22)
			momentumScore = 30; // Oversold
		else if (currentRsi > 50 && currentRsi <= 60) momentumScore = 65;
		else momentumScore = 20;

		// Divergence Confluence
		if (institutional?.divergence.type === 'HIDDEN_BEARISH') {
			momentumScore = 100;
		} else if (institutional?.divergence.type === 'REGULAR_BEARISH') {
			momentumScore = Math.max(momentumScore, 85);
		} else if (institutional?.divergence.type === 'REGULAR_BULLISH') {
			momentumScore = Math.min(momentumScore, 35);
		}
	}

	// 4. Volume & Session Score (15 pts max)
	let volumeScore = 50;
	if (rvol !== null) {
		if (rvol >= 1.5) volumeScore = 100;
		else if (rvol >= 1.1) volumeScore = 80;
		else if (rvol >= 0.8) volumeScore = 60;
		else volumeScore = 35; // Anemic volume
	}

	if (institutional?.session.isHighVolumeWindow) {
		volumeScore = Math.min(100, volumeScore + 10);
	}

	// 5. Derivatives & Delta OI Score (10 pts max)
	let derivativesScore = 50;
	if (derivatives) {
		if (direction === 'LONG') {
			if (derivatives.fundingRate < 0)
				derivativesScore = 90; // Short squeeze potential
			else if (derivatives.fundingRate <= 0.0001) derivativesScore = 80;
			else if (derivatives.fundingRate > 0.0003) derivativesScore = 35; // Crowded
		} else {
			if (derivatives.fundingRate > 0.0002)
				derivativesScore = 90; // Long squeeze potential
			else if (derivatives.fundingRate >= 0) derivativesScore = 80;
			else if (derivatives.fundingRate < -0.0002) derivativesScore = 35;
		}
	}

	// Delta OI Confluence
	if (institutional?.deltaOi) {
		const oiType = institutional.deltaOi.type;
		if (direction === 'LONG') {
			if (oiType === 'LONG_BUILDUP') derivativesScore = Math.max(derivativesScore, 95);
			else if (oiType === 'SHORT_COVERING')
				derivativesScore = Math.min(derivativesScore, 50); // Fragile
			else if (oiType === 'SHORT_BUILDUP') derivativesScore = Math.min(derivativesScore, 30);
		} else {
			if (oiType === 'SHORT_BUILDUP') derivativesScore = Math.max(derivativesScore, 95);
			else if (oiType === 'LONG_LIQUIDATION') derivativesScore = Math.min(derivativesScore, 55);
			else if (oiType === 'LONG_BUILDUP') derivativesScore = Math.min(derivativesScore, 30);
		}
	}

	// 6. Volatility Score (10 pts max)
	let volatilityScore: number;
	if (regime.regime === 'HIGH_VOLATILITY') volatilityScore = 35;
	else if (regime.regime === 'LOW_VOLATILITY') volatilityScore = 55;
	else volatilityScore = 85;

	// 7. HTF Consensus Alignment (10 pts max)
	let htfScore = 50;
	if (htfBias) {
		if (
			(direction === 'LONG' && htfBias === 'BULLISH') ||
			(direction === 'SHORT' && htfBias === 'BEARISH')
		) {
			htfScore = 100;
		} else if (htfBias === 'NEUTRAL') {
			htfScore = 60;
		} else {
			htfScore = 10;
		}
	}

	const useDerivativesWeight = Boolean(derivatives && hasDerivatives !== false);
	const rawTotal = useDerivativesWeight
		? trendScore * 0.2 +
			structureScore * 0.2 +
			momentumScore * 0.15 +
			volumeScore * 0.15 +
			derivativesScore * 0.1 +
			volatilityScore * 0.1 +
			htfScore * 0.1
		: trendScore * 0.22 +
			structureScore * 0.24 +
			momentumScore * 0.16 +
			volumeScore * 0.16 +
			volatilityScore * 0.1 +
			htfScore * 0.12;
	const total = Math.round(rawTotal);

	return {
		trend: trendScore,
		structure: structureScore,
		momentum: momentumScore,
		volume: volumeScore,
		derivatives: derivativesScore,
		volatility: volatilityScore,
		consensus: htfScore,
		total: Math.min(100, Math.max(0, total))
	};
}
