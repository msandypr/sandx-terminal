import type { Candle, DerivativesData } from '../types/market';
import type { ComputedIndicators } from '../indicators';
import type { RegimeAnalysisResult } from '../analysis/regime';
import type { Strategy, StrategySetup } from './types';
import { TrendContinuationStrategy } from './trend-continuation';
import { BreakoutStrategy } from './breakout';

export const activeStrategies: Strategy[] = [
	TrendContinuationStrategy,
	BreakoutStrategy
];

/**
 * Run all active strategies and pick the setup with the highest confidence
 */
export function evaluateStrategies(
	candles: Candle[],
	indicators: ComputedIndicators,
	regime: RegimeAnalysisResult,
	derivatives?: DerivativesData | null
): StrategySetup | null {
	const setups: StrategySetup[] = [];

	for (const strategy of activeStrategies) {
		const setup = strategy.detect(candles, indicators, regime, derivatives);
		if (setup) {
			setups.push(setup);
		}
	}

	if (setups.length === 0) return null;

	// Pick setup with highest confidence
	setups.sort((a, b) => b.confidence - a.confidence);
	return setups[0];
}

export * from './types';
export * from './trend-continuation';
export * from './breakout';
