import { calculateEMA } from './ema';

export type MACDResult = {
	macd: (number | null)[];
	signal: (number | null)[];
	histogram: (number | null)[];
};

/**
 * Moving Average Convergence Divergence (MACD)
 */
export function calculateMACD(
	closes: number[],
	fastPeriod: number = 12,
	slowPeriod: number = 26,
	signalPeriod: number = 9
): MACDResult {
	const len = closes.length;
	const fastEMA = calculateEMA(closes, fastPeriod);
	const slowEMA = calculateEMA(closes, slowPeriod);

	const macdLine: (number | null)[] = new Array(len).fill(null);
	const validMacdValues: number[] = [];
	const validMacdIndices: number[] = [];

	for (let i = 0; i < len; i++) {
		const fast = fastEMA[i];
		const slow = slowEMA[i];
		if (fast !== null && slow !== null) {
			const diff = fast - slow;
			macdLine[i] = diff;
			validMacdValues.push(diff);
			validMacdIndices.push(i);
		}
	}

	const signalValues = calculateEMA(validMacdValues, signalPeriod);
	const signalLine: (number | null)[] = new Array(len).fill(null);
	const histogram: (number | null)[] = new Array(len).fill(null);

	for (let j = 0; j < validMacdIndices.length; j++) {
		const origIndex = validMacdIndices[j];
		const sig = signalValues[j];
		signalLine[origIndex] = sig;

		const macdVal = macdLine[origIndex];
		if (macdVal !== null && sig !== null) {
			histogram[origIndex] = macdVal - sig;
		}
	}

	return {
		macd: macdLine,
		signal: signalLine,
		histogram
	};
}
