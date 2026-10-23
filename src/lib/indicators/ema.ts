/**
 * Exponential Moving Average (EMA)
 */
export function calculateEMA(values: number[], period: number): (number | null)[] {
	if (values.length < period) {
		return values.map(() => null);
	}

	const result: (number | null)[] = new Array(values.length).fill(null);
	const multiplier = 2 / (period + 1);

	// First EMA is SMA
	let sum = 0;
	for (let i = 0; i < period; i++) {
		sum += values[i];
	}
	let prevEMA = sum / period;
	result[period - 1] = prevEMA;

	for (let i = period; i < values.length; i++) {
		prevEMA = (values[i] - prevEMA) * multiplier + prevEMA;
		result[i] = prevEMA;
	}

	return result;
}
