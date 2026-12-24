import type { StrategySetup } from '../strategies/types';
import type { SignalScoreBreakdown } from '../types/signal';

export type RiskEvaluation = {
	isValid: boolean;
	rejectionReason: string | null;
	probability: number; // 0 - 100%
	expectedValue: number; // in R
};

/**
 * Calculate Expected Value (EV) in R units
 * EV = (P(win) * Reward) - (P(loss) * Risk)
 */
export function calculateExpectedValue(
	probabilityPercent: number,
	riskRewardRatio: number
): number {
	const pWin = probabilityPercent / 100;
	const pLoss = 1 - pWin;
	const ev = pWin * riskRewardRatio - pLoss * 1.0;
	return Number(ev.toFixed(2));
}

/**
 * Estimate Win Probability based on Quality Score & Strategy Confidence
 */
export function estimateProbability(score: number, confidence: number): number {
	// Baseline model: blend Quality Score (40%) and Strategy Confidence (60%)
	// Calibrated between 40% and 82% realistic win probability
	const raw = score * 0.4 + confidence * 0.6;
	const mapped = 40 + (raw / 100) * 40; // 40% to 80%
	return Number(mapped.toFixed(1));
}

/**
 * Validate setup against No-Trade filters (PRD section 31)
 */
export function evaluateRiskAndNoTrade(
	setup: StrategySetup | null,
	scoreBreakdown: SignalScoreBreakdown | null,
	htfConflict: boolean = false
): RiskEvaluation {
	if (!setup || !scoreBreakdown) {
		return {
			isValid: false,
			rejectionReason: 'No setup detected',
			probability: 0,
			expectedValue: 0
		};
	}

	const probability = estimateProbability(scoreBreakdown.total, setup.confidence);
	const expectedValue = calculateExpectedValue(probability, setup.riskReward);

	// Filter 1: EV <= 0
	if (expectedValue <= 0) {
		return {
			isValid: false,
			rejectionReason: `Negative Expected Value (${expectedValue}R)`,
			probability,
			expectedValue
		};
	}

	// Filter 2: Probability too low (< 52%)
	if (probability < 52) {
		return {
			isValid: false,
			rejectionReason: `Low statistical probability (${probability}%)`,
			probability,
			expectedValue
		};
	}

	// Filter 3: Score too low (< 60)
	if (scoreBreakdown.total < 60) {
		return {
			isValid: false,
			rejectionReason: `Quality score below minimum threshold (${scoreBreakdown.total}/100)`,
			probability,
			expectedValue
		};
	}

	// Filter 4: R:R too low (< 1:1.4)
	if (setup.riskReward < 1.4) {
		return {
			isValid: false,
			rejectionReason: `Risk / Reward too low (1:${setup.riskReward})`,
			probability,
			expectedValue
		};
	}

	// Filter 5: HTF Conflict
	if (htfConflict) {
		return {
			isValid: false,
			rejectionReason: 'Higher Timeframe trend in direct conflict',
			probability,
			expectedValue
		};
	}

	return {
		isValid: true,
		rejectionReason: null,
		probability,
		expectedValue
	};
}
