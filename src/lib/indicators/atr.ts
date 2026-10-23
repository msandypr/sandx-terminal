/**
 * Average True Range (ATR) with Wilder's smoothing
 */
export function calculateATR(
	highs: number[],
	lows: number[],
	closes: number[],
	period: number = 14
): (number | null)[] {
	const len = closes.length;
	if (len < period + 1) {
		return new Array(len).fill(null);
	}

	const tr: number[] = [highs[0] - lows[0]];

	for (let i = 1; i < len; i++) {
		const hl = highs[i] - lows[i];
		const hc = Math.abs(highs[i] - closes[i - 1]);
		const lc = Math.abs(lows[i] - closes[i - 1]);
		tr.push(Math.max(hl, hc, lc));
	}

	const result: (number | null)[] = new Array(len).fill(null);

	let firstATR = 0;
	for (let i = 0; i < period; i++) {
		firstATR += tr[i];
	}
	firstATR /= period;
	result[period - 1] = firstATR;

	let prevATR = firstATR;
	for (let i = period; i < len; i++) {
		prevATR = (prevATR * (period - 1) + tr[i]) / period;
		result[i] = prevATR;
	}

	return result;
}
