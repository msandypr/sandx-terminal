import type { Candle, TechnicalIndicators } from '../types/market';
import { calculateEMA } from './ema';
import { calculateRSI } from './rsi';
import { calculateMACD } from './macd';
import { calculateATR } from './atr';
import { calculateVolumeSMA, calculateRVol } from './volume';
import { analyzeMarketStructure, type MarketStructureResult } from './structure';

export type ComputedIndicators = {
	ema20Series: (number | null)[];
	ema50Series: (number | null)[];
	ema200Series: (number | null)[];
	rsiSeries: (number | null)[];
	macdSeries: {
		macd: (number | null)[];
		signal: (number | null)[];
		histogram: (number | null)[];
	};
	atrSeries: (number | null)[];
	rvolSeries: (number | null)[];
	structure: MarketStructureResult;
	latest: TechnicalIndicators;
};

export function computeIndicators(candles: Candle[]): ComputedIndicators {
	const closes = candles.map((c) => c.close);
	const highs = candles.map((c) => c.high);
	const lows = candles.map((c) => c.low);
	const volumes = candles.map((c) => c.volume);
	const lastIdx = candles.length - 1;

	const ema20 = calculateEMA(closes, 20);
	const ema50 = calculateEMA(closes, 50);
	const ema200 = calculateEMA(closes, 200);
	const rsi = calculateRSI(closes, 14);
	const macd = calculateMACD(closes, 12, 26, 9);
	const atr = calculateATR(highs, lows, closes, 14);
	const volSma = calculateVolumeSMA(volumes, 20);
	const rvol = calculateRVol(volumes, 20);
	const structure = analyzeMarketStructure(candles);

	const latest: TechnicalIndicators = {
		ema20: lastIdx >= 0 ? ema20[lastIdx] : null,
		ema50: lastIdx >= 0 ? ema50[lastIdx] : null,
		ema200: lastIdx >= 0 ? ema200[lastIdx] : null,
		rsi: lastIdx >= 0 ? rsi[lastIdx] : null,
		macd:
			lastIdx >= 0 &&
			macd.macd[lastIdx] !== null &&
			macd.signal[lastIdx] !== null &&
			macd.histogram[lastIdx] !== null
				? {
						macd: macd.macd[lastIdx] as number,
						signal: macd.signal[lastIdx] as number,
						histogram: macd.histogram[lastIdx] as number
					}
				: null,
		atr: lastIdx >= 0 ? atr[lastIdx] : null,
		volumeSma20: lastIdx >= 0 ? volSma[lastIdx] : null,
		rvol: lastIdx >= 0 ? rvol[lastIdx] : null
	};

	return {
		ema20Series: ema20,
		ema50Series: ema50,
		ema200Series: ema200,
		rsiSeries: rsi,
		macdSeries: macd,
		atrSeries: atr,
		rvolSeries: rvol,
		structure,
		latest
	};
}

export * from './ema';
export * from './rsi';
export * from './macd';
export * from './atr';
export * from './volume';
export * from './structure';
export * from './divergence';
export * from './liquidity';
export * from './fvg';
export * from './orderblock';
