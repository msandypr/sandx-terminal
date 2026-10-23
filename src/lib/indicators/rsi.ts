/**
 * Relative Strength Index (RSI) using Wilder's Smoothing
 */
export function calculateRSI(closes: number[], period: number = 14): (number | null)[] {
	if (closes.length <= period) {
		return closes.map(() => null);
	}

	const result: (number | null)[] = new Array(closes.length).fill(null);
	const gains: number[] = [];
	const losses: number[] = [];

	for (let i = 1; i < closes.length; i++) {
		const change = closes[i] - closes[i - 1];
		gains.push(change > 0 ? change : 0);
		losses.push(change < 0 ? -change : 0);
	}

	let avgGain = gains.slice(0, period).reduce((a, b) => a + b, 0) / period;
	let avgLoss = losses.slice(0, period).reduce((a, b) => a + b, 0) / period;

	result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

	for (let i = period + 1; i < closes.length; i++) {
		const currentGain = gains[i - 1];
		const currentLoss = losses[i - 1];

		avgGain = (avgGain * (period - 1) + currentGain) / period;
		avgLoss = (avgLoss * (period - 1) + currentLoss) / period;

		if (avgLoss === 0) {
			result[i] = 100;
		} else {
			const rs = avgGain / avgLoss;
			result[i] = 100 - 100 / (1 + rs);
		}
	}

	return result;
}
