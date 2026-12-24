import { describe, it, expect } from 'vitest';
import { calculateEMA } from './ema';
import { calculateRSI } from './rsi';
import { calculateMACD } from './macd';
import { calculateATR } from './atr';
import { calculateRVol } from './volume';
import {
	calculateExpectedValue,
	estimateProbability,
	evaluateRiskAndNoTrade
} from '../signal/risk';
import { detectRsiDivergence } from './divergence';
import { detectLiquiditySweep } from './liquidity';
import { findFairValueGaps } from './fvg';
import type { SwingPoint } from './structure';
import { detectTradingSession, getWorldMarketStatus } from '../analysis/session';
import { computeIctBias } from '../analysis/ict';
import { calculateDeltaOi } from '../analysis/oi';
import { analyzeMarketStructure } from './structure';
import { generateSignal } from '../signal/generator';
import { isValidSymbol, parseExchange, parseTimeframe, type Candle } from '../types/market';

function makeCandles(count: number, step: number = 1): Candle[] {
	return Array.from({ length: count }, (_, i) => {
		const base = 100 + i * step;
		return {
			symbol: 'BTCUSDT',
			timeframe: '1h',
			timestamp: Date.UTC(2026, 0, 5, 13) + i * 3600000,
			open: base - 0.5,
			high: base + 1.5,
			low: base - 1.5,
			close: base,
			volume: 1000
		};
	});
}

describe('Technical Indicators Engine', () => {
	it('calculates Exponential Moving Average (EMA) correctly', () => {
		const closes = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
		const ema5 = calculateEMA(closes, 5);

		expect(ema5[0]).toBeNull();
		expect(ema5[3]).toBeNull();
		expect(ema5[4]).toBe(12);
		expect(ema5[5]).toBeGreaterThan(12);
	});

	it('calculates RSI within 0 to 100 range', () => {
		const closes = Array.from({ length: 30 }, (_, i) => 100 + i * 2);
		const rsi = calculateRSI(closes, 14);

		expect(rsi[13]).toBeNull();
		const latestRsi = rsi[rsi.length - 1];
		expect(latestRsi).not.toBeNull();
		expect(latestRsi!).toBeGreaterThan(70);
		expect(latestRsi!).toBeLessThanOrEqual(100);
	});

	it('calculates MACD series correctly', () => {
		const closes = Array.from({ length: 50 }, (_, i) => 100 + Math.sin(i) * 10);
		const macd = calculateMACD(closes, 12, 26, 9);

		expect(macd.macd.length).toBe(closes.length);
		expect(macd.signal.length).toBe(closes.length);
		expect(macd.histogram.length).toBe(closes.length);

		const lastIdx = closes.length - 1;
		expect(macd.macd[lastIdx]).not.toBeNull();
		expect(macd.signal[lastIdx]).not.toBeNull();
		expect(macd.histogram[lastIdx]).not.toBeNull();
	});

	it('calculates ATR correctly', () => {
		const highs = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26];
		const lows = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];
		const closes = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];

		const atr = calculateATR(highs, lows, closes, 14);
		expect(atr[13]).not.toBeNull();
		expect(atr[14]).toBeGreaterThan(0);
	});

	it('calculates Volume SMA and Relative Volume (RVol)', () => {
		const volumes = [
			100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100,
			100, 250
		];
		const rvol = calculateRVol(volumes, 20);

		expect(rvol[18]).toBeNull();
		expect(rvol[19]).toBe(1);
		expect(rvol[20]).toBe(2.33);
	});
});

describe('Institutional Alpha Engines', () => {
	it('detects Hidden Bullish Divergence (Price Higher Low, RSI Lower Low)', () => {
		const candles = makeCandles(30, 0);
		const rsiSeries = Array.from({ length: 30 }, () => 50);
		rsiSeries[5] = 48;
		rsiSeries[20] = 42;

		const swingHighs: SwingPoint[] = [];
		const swingLows: SwingPoint[] = [
			{ type: 'LOW', price: 90, index: 5, timestamp: 5000 },
			{ type: 'LOW', price: 94, index: 20, timestamp: 20000 }
		];

		const div = detectRsiDivergence(candles, rsiSeries, swingHighs, swingLows);
		expect(div.type).toBe('HIDDEN_BULLISH');
		expect(div.label).toContain('Hidden Bullish');
	});

	it('detects Bullish SFP / Liquidity Sweep of Swing Low', () => {
		const candles = makeCandles(20, 0);
		const swingLows: SwingPoint[] = [{ type: 'LOW', price: 92, index: 5, timestamp: 5000 }];

		candles[18] = {
			symbol: 'BTCUSDT',
			timeframe: '1h',
			timestamp: candles[18].timestamp,
			open: 94,
			high: 96,
			low: 89,
			close: 95,
			volume: 5000
		};

		const sfp = detectLiquiditySweep(candles, [], swingLows);
		expect(sfp.detected).toBe(true);
		expect(sfp.type).toBe('BULLISH_SFP');
	});

	it('detects Fair Value Gaps (FVG) and 50% midpoint', () => {
		const candles: Candle[] = [
			{
				symbol: 'BTCUSDT',
				timeframe: '1h',
				timestamp: 0,
				open: 100,
				high: 102,
				low: 98,
				close: 101,
				volume: 100
			},
			{
				symbol: 'BTCUSDT',
				timeframe: '1h',
				timestamp: 3600000,
				open: 101,
				high: 115,
				low: 101,
				close: 114,
				volume: 500
			},
			{
				symbol: 'BTCUSDT',
				timeframe: '1h',
				timestamp: 7200000,
				open: 114,
				high: 118,
				low: 106,
				close: 117,
				volume: 200
			}
		];

		const fvgs = findFairValueGaps(candles);
		expect(fvgs.length).toBeGreaterThanOrEqual(1);
		expect(fvgs[0].type).toBe('BULLISH');
		expect(fvgs[0].bottom).toBe(102);
		expect(fvgs[0].top).toBe(106);
		expect(fvgs[0].midpoint).toBe(104);
		expect(fvgs[0].startTime).toBe(0);
	});

	it('identifies Delta OI Matrix quadrants accurately', () => {
		const dummyCandles: Candle[] = [
			{
				symbol: 'BTCUSDT',
				timeframe: '1h',
				timestamp: 0,
				open: 50000,
				high: 50500,
				low: 49800,
				close: 50000,
				volume: 100
			},
			{
				symbol: 'BTCUSDT',
				timeframe: '1h',
				timestamp: 3600000,
				open: 50000,
				high: 51200,
				low: 49900,
				close: 51000,
				volume: 200
			}
		];

		const oiUp = [
			{ openInterest: 11000, timestamp: 3600000 },
			{ openInterest: 10000, timestamp: 0 }
		];
		expect(calculateDeltaOi(oiUp, dummyCandles).type).toBe('LONG_BUILDUP');

		const oiDown = [
			{ openInterest: 9000, timestamp: 3600000 },
			{ openInterest: 10000, timestamp: 0 }
		];
		expect(calculateDeltaOi(oiDown, dummyCandles).type).toBe('SHORT_COVERING');
	});

	it('detects trading session deterministically from candle timestamp', () => {
		const nyKillzoneMonday = Date.UTC(2026, 0, 5, 14, 0, 0);
		const sunday = Date.UTC(2026, 0, 4, 14, 0, 0);

		expect(detectTradingSession(nyKillzoneMonday).session).toBe('NY_KILLZONE');
		expect(detectTradingSession(nyKillzoneMonday).isHighVolumeWindow).toBe(true);
		expect(detectTradingSession(sunday).isHighVolumeWindow).toBe(false);
	});
});

describe('Risk Engine, Signal Generation & Input Validation', () => {
	it('calculates Expected Value accurately based on PRD formula', () => {
		expect(calculateExpectedValue(62, 2.0)).toBe(0.86);
	});

	it('estimates win probability within realistic bounds', () => {
		const prob = estimateProbability(80, 85);
		expect(prob).toBeGreaterThan(65);
		expect(prob).toBeLessThan(85);
	});

	it('rejects setups with HTF conflict or insufficient Risk/Reward', () => {
		const validSetup = {
			strategyName: 'Trend Continuation Pullback',
			direction: 'LONG' as const,
			entry: 100,
			stopLoss: 95,
			takeProfit: 110,
			riskReward: 2.0,
			confidence: 80,
			reasons: [],
			risks: []
		};
		const breakdown = {
			trend: 80,
			structure: 80,
			momentum: 80,
			volume: 80,
			derivatives: 80,
			volatility: 80,
			consensus: 80,
			total: 80
		};

		expect(evaluateRiskAndNoTrade(validSetup, breakdown, false).isValid).toBe(true);
		expect(evaluateRiskAndNoTrade(validSetup, breakdown, true).isValid).toBe(false);
		expect(
			evaluateRiskAndNoTrade({ ...validSetup, riskReward: 1.2 }, breakdown, false).isValid
		).toBe(false);
	});

	it('generates signal using candle timestamp for session and includes consensus breakdown', () => {
		const candles = makeCandles(60, 0.4);
		const signal = generateSignal({
			symbol: 'BTCUSDT',
			timeframe: '1h',
			candles
		});

		expect(signal.scoreBreakdown.consensus).toBeGreaterThanOrEqual(0);
		expect(signal.institutional?.session.utcHour).toBe(
			new Date(candles[candles.length - 1].timestamp).getUTCHours()
		);
	});

	it('validates symbols, exchanges, and timeframes strictly', () => {
		expect(isValidSymbol('BTCUSDT')).toBe(true);
		expect(isValidSymbol('BTCUSDT&category=spot')).toBe(false);
		expect(parseTimeframe('1m')).toBe('1m');
		expect(parseTimeframe('15m')).toBe('15m');
		expect(parseTimeframe('2m')).toBeNull();
		expect(parseTimeframe(null, '1h')).toBe('1h');
		expect(parseExchange('binance_perp')).toBe('binance_perp');
		expect(parseExchange('binance_spot')).toBe('binance_spot');
		expect(parseExchange('kraken')).toBeNull();
	});

	it('computes world market session status for weekdays and weekends', () => {
		const londonOpen = Date.UTC(2026, 0, 5, 10, 30, 0);
		const londonStatus = getWorldMarketStatus(londonOpen);
		expect(londonStatus.markets.find((m) => m.name === 'London')?.isOpen).toBe(true);
		expect(londonStatus.statusLabel).toContain('London tutup');

		const sunday = Date.UTC(2026, 0, 4, 10, 30, 0);
		expect(getWorldMarketStatus(sunday).statusLabel).toContain('Akhir pekan');
	});

	it('computes ICT dealing range (Premium / EQ / Discount) and bias', () => {
		const candles = makeCandles(40, 1);
		const structure = analyzeMarketStructure(candles);
		const ict = computeIctBias(candles, structure, {
			pdh: 150,
			pdl: 95,
			do: 110,
			pwh: 160,
			pwl: 90,
			wo: 105
		});

		expect(ict).not.toBeNull();
		expect(ict!.eqLevel).toBeGreaterThan(ict!.rangeLow);
		expect(ict!.eqLevel).toBeLessThan(ict!.rangeHigh);
		expect(ict!.zone).toBe('PREMIUM');
	});
});
