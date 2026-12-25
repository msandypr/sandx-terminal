import type { Candle, DerivativesData } from '../types/market';
import type { ComputedIndicators } from '../indicators';
import type { RegimeAnalysisResult } from '../analysis/regime';
import type { Strategy, StrategyContext, StrategySetup } from './types';
import { TrendContinuationStrategy } from './trend-continuation';
import { BreakoutStrategy } from './breakout';
import { LiquiditySweepReversalStrategy } from './liquidity-sweep';

export const activeStrategies: Strategy[] = [
	TrendContinuationStrategy,
	BreakoutStrategy,
	LiquiditySweepReversalStrategy
];

/**
 * Run all active strategies and pick the setup with the highest confidence.
 */
export function evaluateStrategies(
	candles: Candle[],
	indicators: ComputedIndicators,
	regime: RegimeAnalysisResult,
	derivatives?: DerivativesData | null,
	context?: StrategyContext
): StrategySetup | null {
	const setups: StrategySetup[] = [];

	for (const strategy of activeStrategies) {
		const setup = strategy.detect(candles, indicators, regime, derivatives, context);
		if (setup) {
			setups.push(setup);
		}
	}

	if (setups.length === 0) return null;

	setups.sort((a, b) => b.confidence - a.confidence);
	return setups[0];
}

export * from './types';
export * from './targets';
export * from './trend-continuation';
export * from './breakout';
export * from './liquidity-sweep';
