import type { Candle, DerivativesData } from '../types/market';
import type { ComputedIndicators } from '../indicators';
import type { RegimeAnalysisResult } from '../analysis/regime';

export type StrategySetup = {
	strategyName: string;
	direction: 'LONG' | 'SHORT';
	entry: number;
	stopLoss: number;
	takeProfit: number;
	riskReward: number;
	confidence: number; // 0 - 100
	reasons: string[];
	risks: string[];
};

export interface Strategy {
	name: string;
	detect(
		candles: Candle[],
		indicators: ComputedIndicators,
		regime: RegimeAnalysisResult,
		derivatives?: DerivativesData | null
	): StrategySetup | null;
}
