export const VALID_EXCHANGES = [
	'binance_spot',
	'bybit_spot',
	'bingx_spot',
	'bingx_perp',
	'bybit_perp',
	'binance_perp'
] as const;

export const DEFAULT_EXCHANGE: ExchangeId = 'binance_spot';

export const GOLD_SYMBOLS = ['PAXGUSDT', 'XAUTUSDT', 'XAUUSDT'] as const;

export type GoldSymbol = (typeof GOLD_SYMBOLS)[number];

export function isGoldSymbol(symbol: string): boolean {
	return (GOLD_SYMBOLS as readonly string[]).includes(symbol.toUpperCase());
}

export type ExchangeId = (typeof VALID_EXCHANGES)[number];

export const EXCHANGE_META: Record<
	ExchangeId,
	{ label: string; badge: string; hasDerivatives: boolean }
> = {
	binance_spot: { label: 'Binance · Spot', badge: 'BINANCE', hasDerivatives: false },
	bybit_spot: { label: 'Bybit · Spot', badge: 'BYBIT', hasDerivatives: false },
	bingx_spot: { label: 'BingX · Spot', badge: 'BINGX', hasDerivatives: false },
	bingx_perp: { label: 'BingX · Perp', badge: 'BINGX PERP', hasDerivatives: true },
	bybit_perp: { label: 'Bybit · Perp', badge: 'BYBIT PERP', hasDerivatives: true },
	binance_perp: { label: 'Binance · Perp', badge: 'BINANCE PERP', hasDerivatives: true }
};

export function toBingxSymbol(symbol: string): string {
	const up = symbol.toUpperCase();
	if (up.includes('-')) return up;
	if (up.endsWith('USDT') && up.length > 4) return `${up.slice(0, -4)}-USDT`;
	return up;
}

export function parseExchange(
	value: string | null | undefined,
	fallback?: ExchangeId
): ExchangeId | null {
	if (!value) return fallback ?? null;
	return (VALID_EXCHANGES as readonly string[]).includes(value) ? (value as ExchangeId) : null;
}

export const VALID_TIMEFRAMES = [
	'1m',
	'3m',
	'5m',
	'15m',
	'30m',
	'1h',
	'4h',
	'12h',
	'1d',
	'3d',
	'1w'
] as const;

export const MTF_TIMEFRAMES = ['15m', '1h', '4h', '1d'] as const;

export type Timeframe = (typeof VALID_TIMEFRAMES)[number];

export const TIMEFRAME_LABELS: Record<Timeframe, string> = {
	'1m': '1m',
	'3m': '3m',
	'5m': '5m',
	'15m': '15m',
	'30m': '30m',
	'1h': '1h',
	'4h': '4h',
	'12h': '12h',
	'1d': '1D',
	'3d': '3D',
	'1w': '1W'
};

export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
	'1m': 60,
	'3m': 180,
	'5m': 300,
	'15m': 900,
	'30m': 1800,
	'1h': 3600,
	'4h': 14400,
	'12h': 43200,
	'1d': 86400,
	'3d': 259200,
	'1w': 604800
};

export function parseTimeframe(
	value: string | null | undefined,
	fallback?: Timeframe
): Timeframe | null {
	if (!value) return fallback ?? null;
	return (VALID_TIMEFRAMES as readonly string[]).includes(value) ? (value as Timeframe) : null;
}

export function isValidSymbol(symbol: string): boolean {
	return /^[A-Z0-9]{2,20}$/.test(symbol);
}

const BYBIT_INTERVAL_MAP: Record<Timeframe, string> = {
	'1m': '1',
	'3m': '3',
	'5m': '5',
	'15m': '15',
	'30m': '30',
	'1h': '60',
	'4h': '240',
	'12h': '720',
	'1d': 'D',
	'3d': 'D',
	'1w': 'W'
};

export function mapTimeframeToBybit(tf: Timeframe): string {
	return BYBIT_INTERVAL_MAP[tf] ?? '60';
}

export function mapTimeframeToBinance(tf: Timeframe): string {
	return tf;
}

export function mapTimeframeToBingx(tf: Timeframe): string {
	return tf;
}

export function mapTimeframeToBybitOi(tf: Timeframe): string {
	if (tf === '1m' || tf === '3m' || tf === '5m') return '5min';
	if (tf === '15m' || tf === '30m') return '15min';
	if (tf === '1h') return '1h';
	if (tf === '4h' || tf === '12h') return '4h';
	return '1d';
}

export function mapTimeframeToBinanceOi(tf: Timeframe): string {
	if (tf === '1m' || tf === '3m' || tf === '5m') return '5m';
	if (tf === '15m' || tf === '30m') return '15m';
	if (tf === '1h') return '1h';
	if (tf === '4h' || tf === '12h') return '4h';
	return '1d';
}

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

export type KeyPriceLevels = {
	pdh: number | null;
	pdl: number | null;
	do: number | null;
	pwh: number | null;
	pwl: number | null;
	wo: number | null;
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
	'LONG_BUILDUP' | 'SHORT_COVERING' | 'SHORT_BUILDUP' | 'LONG_LIQUIDATION' | 'NEUTRAL';

export type DeltaOiAnalysis = {
	type: DeltaOiType;
	label: string;
	description: string;
	deltaOi: number;
	deltaOiPercent: number;
	deltaPricePercent: number;
};

export type DivergenceType =
	'REGULAR_BULLISH' | 'REGULAR_BEARISH' | 'HIDDEN_BULLISH' | 'HIDDEN_BEARISH' | 'NONE';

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
	midpoint: number;
	startTime?: number;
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
	'TRENDING_BULL' | 'TRENDING_BEAR' | 'RANGING' | 'HIGH_VOLATILITY' | 'LOW_VOLATILITY' | 'UNKNOWN';

export type TimeframeAnalysis = {
	timeframe: Timeframe;
	regime: MarketRegimeType;
	bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
	score: number;
	indicators: TechnicalIndicators;
};
