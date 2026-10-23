export type Candle = {
	symbol: string;
	timeframe: string;
	timestamp: number;
	open: number;
	high: number;
	low: number;
	close: number;
	volume: number;
	quoteVolume?: number;
};

export type DerivativesData = {
	symbol: string;
	openInterest: number;
	openInterestValue: number;
	fundingRate: number;
	nextFundingTime: number;
	markPrice: number;
	indexPrice: number;
	priceChange24h: number;
	priceChangePercent24h: number;
	high24h: number;
	low24h: number;
	volume24h: number;
};

export type DeltaOiType =
	| 'LONG_BUILDUP'
	| 'SHORT_COVERING'
	| 'SHORT_BUILDUP'
	| 'LONG_LIQUIDATION'
	| 'NEUTRAL';

export type DeltaOiAnalysis = {
	type: DeltaOiType;
	label: string;
	description: string;
	deltaOi: number;
	deltaOiPercent: number;
	deltaPricePercent: number;
};

export type DivergenceType =
	| 'REGULAR_BULLISH'
	| 'REGULAR_BEARISH'
	| 'HIDDEN_BULLISH'
	| 'HIDDEN_BEARISH'
	| 'NONE';

export type DivergenceAnalysis = {
	type: DivergenceType;
	label: string;
	description: string;
	priceLevel: number;
	rsiLevel: number;
};

export type LiquiditySweepType = 'BULLISH_SFP' | 'BEARISH_SFP' | 'NONE';

export type LiquiditySweepAnalysis = {
	detected: boolean;
	type: LiquiditySweepType;
	sweepLevel: number | null;
	label: string;
	description: string;
};

export type FvgZone = {
	type: 'BULLISH' | 'BEARISH';
	top: number;
	bottom: number;
	midpoint: number; // Consequent Encroachment (50%)
	isMitigated: boolean;
};

export type SessionType = 'ASIA' | 'LONDON_KILLZONE' | 'NY_KILLZONE' | 'OFF_HOURS';

export type SessionAnalysis = {
	session: SessionType;
	label: string;
	isHighVolumeWindow: boolean;
	utcHour: number;
};

export type InstitutionalAlpha = {
	deltaOi: DeltaOiAnalysis;
	divergence: DivergenceAnalysis;
	liquiditySweep: LiquiditySweepAnalysis;
	nearestFvg: FvgZone | null;
	session: SessionAnalysis;
};

export type TechnicalIndicators = {
	ema20: number | null;
	ema50: number | null;
	ema200: number | null;
	rsi: number | null;
	macd: {
		macd: number;
		signal: number;
		histogram: number;
	} | null;
	atr: number | null;
	volumeSma20: number | null;
	rvol: number | null;
};

export type MarketRegimeType =
	| 'TRENDING_BULL'
	| 'TRENDING_BEAR'
	| 'RANGING'
	| 'HIGH_VOLATILITY'
	| 'LOW_VOLATILITY'
	| 'UNKNOWN';

export type Timeframe = '15m' | '1h' | '4h' | '1d';

export function mapTimeframeToBybit(tf: Timeframe): string {
	switch (tf) {
		case '15m':
			return '15';
		case '1h':
			return '60';
		case '4h':
			return '240';
		case '1d':
			return 'D';
		default:
			return '60';
	}
}

export function mapTimeframeToBybitOi(tf: Timeframe): string {
	switch (tf) {
		case '15m':
			return '15min';
		case '1h':
			return '1h';
		case '4h':
			return '4h';
		case '1d':
			return '1d';
		default:
			return '1h';
	}
}

export type TimeframeAnalysis = {
	timeframe: Timeframe;
	regime: MarketRegimeType;
	bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
	score: number;
	indicators: TechnicalIndicators;
	candles: Candle[];
};
