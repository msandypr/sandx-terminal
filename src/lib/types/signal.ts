import type { InstitutionalAlpha, MarketRegimeType, Timeframe } from './market';

export type SignalDirection = 'LONG' | 'SHORT' | 'WAIT' | 'NO_TRADE';

export type SignalScoreBreakdown = {
	trend: number; // 0 - 100
	structure: number; // 0 - 100
	momentum: number; // 0 - 100
	volume: number; // 0 - 100
	derivatives: number; // 0 - 100
	volatility: number; // 0 - 100
	consensus: number; // 0 - 100
	total: number; // 0 - 100
};

export type Signal = {
	id: string;
	symbol: string;
	timeframe: Timeframe;
	direction: SignalDirection;
	score: number;
	scoreBreakdown: SignalScoreBreakdown;
	probability: number; // 0 - 100%
	expectancy: number; // EV in R, e.g. +0.85R
	entry: number;
	stopLoss: number;
	takeProfit: number;
	riskReward: number;
	strategy: string;
	regime: MarketRegimeType;
	institutional?: InstitutionalAlpha;
	reasons: string[];
	risks: string[];
	createdAt: number;
};
