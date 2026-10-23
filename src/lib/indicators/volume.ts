/**
 * Volume analysis: Volume SMA and Relative Volume (RVol)
 */
export function calculateVolumeSMA(volumes: number[], period: number = 20): (number | null)[] {
	const len = volumes.length;
	const result: (number | null)[] = new Array(len).fill(null);

	if (len < period) return result;

	let sum = 0;
	for (let i = 0; i < period; i++) {
		sum += volumes[i];
	}
	result[period - 1] = sum / period;

	for (let i = period; i < len; i++) {
		sum = sum - volumes[i - period] + volumes[i];
		result[i] = sum / period;
	}

	return result;
}

export function calculateRVol(volumes: number[], period: number = 20): (number | null)[] {
	const sma = calculateVolumeSMA(volumes, period);
	return volumes.map((v, i) => {
		const s = sma[i];
		if (s === null || s === 0) return null;
		return Number((v / s).toFixed(2));
	});
}
