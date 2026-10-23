import { describe, it, expect } from 'vitest';
import { calculateEMA } from './ema';
import { calculateRSI } from './rsi';
import { calculateMACD } from './macd';
import { calculateATR } from './atr';
import { calculateVolumeSMA, calculateRVol } from './volume';
import { calculateExpectedValue, estimateProbability } from '../signal/risk';
import { detectRsiDivergence } from './divergence';
import { detectLiquiditySweep } from './liquidity';
import { findFairValueGaps, getNearestUnmitigatedFvg } from './fvg';
import { detectTradingSession } from '../analysis/session';
import { calculateDeltaOi } from '../server/bybit';
import type { Candle } from '../types/market';

describe('Technical Indicators Engine', () => {
	it('calculates Exponential Moving Average (EMA) correctly', () => {
		const closes = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
		const ema5 = calculateEMA(closes, 5);

		expect(ema5[0]).toBeNull();
		expect(ema5[3]).toBeNull();
		// Initial SMA is (10+11+12+13+14)/5 = 12
		expect(ema5[4]).toBe(12);
		expect(ema5[5]).toBeGreaterThan(12);
	});

	it('calculates RSI within 0 to 100 range', () => {
		const closes = Array.from({ length: 30 }, (_, i) => 100 + i * 2); // Monotonically rising
		const rsi = calculateRSI(closes, 14);

		expect(rsi[13]).toBeNull();
		const latestRsi = rsi[rsi.length - 1];
		expect(latestRsi).not.toBeNull();
		expect(latestRsi!).toBeGreaterThan(70); // Consistently rising should have high RSI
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
		const volumes = [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 250];
		const rvol = calculateRVol(volumes, 20);

		expect(rvol[18]).toBeNull();
		expect(rvol[19]).toBe(1); // 100 / 100 = 1.0
		expect(rvol[20]).toBe(2.33); // 250 / 107.5
	});
});

describe('Institutional Alpha Engines', () => {
	it('detects Hidden Bullish Divergence (Price Higher Low, RSI Lower Low)', () => {
		const candles: Candle[] = Array.from({ length: 30 }, (_, i) => ({
			symbol: 'BTCUSDT',
			timeframe: '1h',
			timestamp: i * 3600000,
			open: 100,
			high: 110,
			low: 95,
			close: 105,
			volume: 1000
		}));

		const rsiSeries = Array.from({ length: 30 }, () => 50);
		// Swing low at index 5: price 90, rsi 48
		// Swing low at index 20: price 94 (Higher Low), rsi 42 (Lower Low)
		rsiSeries[5] = 48;
		rsiSeries[20] = 42;

		const swingHighs: any[] = [];
		const swingLows: any[] = [
			{ type: 'LOW', price: 90, index: 5, timestamp: 5000 },
			{ type: 'LOW', price: 94, index: 20, timestamp: 20000 }
		];

		const div = detectRsiDivergence(candles, rsiSeries, swingHighs, swingLows);
		expect(div.type).toBe('HIDDEN_BULLISH');
		expect(div.label).toContain('Hidden Bullish');
	});

	it('detects Bullish SFP / Liquidity Sweep of Swing Low', () => {
		const candles: Candle[] = Array.from({ length: 20 }, (_, i) => ({
			symbol: 'BTCUSDT',
			timeframe: '1h',
			timestamp: i * 3600000,
			open: 100,
			high: 105,
			low: 95,
			close: 100,
			volume: 1000
		}));

		// Target swing low at 92 (index 5)
		const swingLows: any[] = [
			{ type: 'LOW', price: 92, index: 5, timestamp: 5000 }
		];

		// Recent candle (index 18) pierced 92 (low 89) but closed at 95 (above 92 with long lower wick)
		candles[18] = {
			symbol: 'BTCUSDT',
			timeframe: '1h',
			timestamp: 18 * 3600000,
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
			{ symbol: 'BTCUSDT', timeframe: '1h', timestamp: 0, open: 100, high: 102, low: 98, close: 101, volume: 100 },
			{ symbol: 'BTCUSDT', timeframe: '1h', timestamp: 3600000, open: 101, high: 115, low: 101, close: 114, volume: 500 }, // Displacement
			{ symbol: 'BTCUSDT', timeframe: '1h', timestamp: 7200000, open: 114, high: 118, low: 106, close: 117, volume: 200 }
		];

		// Candle 0 High is 102, Candle 2 Low is 106 -> Bullish gap between 102 and 106!
		const fvgs = findFairValueGaps(candles);
		expect(fvgs.length).toBeGreaterThanOrEqual(1);
		expect(fvgs[0].type).toBe('BULLISH');
		expect(fvgs[0].bottom).toBe(102);
		expect(fvgs[0].top).toBe(106);
		expect(fvgs[0].midpoint).toBe(104);
	});

	it('identifies Delta OI Matrix quadrants accurately', () => {
		const dummyCandles: Candle[] = [
			{ symbol: 'BTCUSDT', timeframe: '1h', timestamp: 0, open: 50000, high: 50500, low: 49800, close: 50000, volume: 100 },
			{ symbol: 'BTCUSDT', timeframe: '1h', timestamp: 3600000, open: 50000, high: 51200, low: 49900, close: 51000, volume: 200 } // Price UP
		];

		// OI UP: Long Buildup
		const oiUp = [
			{ openInterest: 11000, timestamp: 3600000 },
			{ openInterest: 10000, timestamp: 0 }
		];
		const result1 = calculateDeltaOi(oiUp, dummyCandles);
		expect(result1.type).toBe('LONG_BUILDUP');

		// OI DOWN: Short Covering
		const oiDown = [
			{ openInterest: 9000, timestamp: 3600000 },
			{ openInterest: 10000, timestamp: 0 }
		];
		const result2 = calculateDeltaOi(oiDown, dummyCandles);
		expect(result2.type).toBe('SHORT_COVERING');
	});
});

describe('Risk Engine & Expected Value (PRD Section 19)', () => {
	it('calculates Expected Value accurately based on PRD formula', () => {
		const ev = calculateExpectedValue(62, 2.0);
		expect(ev).toBe(0.86);
	});

	it('estimates win probability within realistic bounds', () => {
		const prob = estimateProbability(80, 85);
		expect(prob).toBeGreaterThan(65);
		expect(prob).toBeLessThan(85);
	});
});
