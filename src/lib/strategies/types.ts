import type {
	Candle,
	DerivativesData,
	DivergenceAnalysis,
	FvgZone,
	KeyPriceLevels,
	LiquiditySweepAnalysis
} from '../types/market';
import type { ComputedIndicators, OrderBlockZone } from '../indicators';
import type { RegimeAnalysisResult } from '../analysis/regime';
import type { IctBiasSummary } from '../analysis/ict';

export type StrategyContext = {
	levels?: KeyPriceLevels | null;
	ictBias?: IctBiasSummary | null;
	orderBlocks?: OrderBlockZone[];
	liquiditySweep?: LiquiditySweepAnalysis | null;
	nearestFvg?: FvgZone | null;
	divergence?: DivergenceAnalysis | null;
};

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
		derivatives?: DerivativesData | null,
		context?: StrategyContext
	): StrategySetup | null;
}
