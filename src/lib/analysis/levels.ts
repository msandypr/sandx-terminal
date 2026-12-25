import type { Candle, KeyPriceLevels } from '../types/market';

function utcDayKey(ts: number): number {
	return Math.floor(ts / 86_400_000);
}

function utcWeekKey(ts: number): number {
	// Shift so Monday 00:00 UTC starts week 0 (Unix epoch 1970-01-01 was Thursday = +3 days).
	return Math.floor((ts + 3 * 86_400_000) / (7 * 86_400_000));
}

/**
 * Derive Previous Day High/Low, Daily Open, Previous Week High/Low, and Weekly Open
 * purely from historical candles (zero lookahead bias).
 */
export function deriveLevelsFromCandles(candles: Candle[]): KeyPriceLevels {
	if (candles.length < 2) {
		return { pdh: null, pdl: null, do: null, pwh: null, pwl: null, wo: null };
	}

	const lastTs = candles[candles.length - 1].timestamp;
	const currDay = utcDayKey(lastTs);
	const prevDay = currDay - 1;
	const currWeek = utcWeekKey(lastTs);
	const prevWeek = currWeek - 1;

	let pdh = -Infinity;
	let pdl = Infinity;
	let dayOpen: number | null = null;
	let hasPrevDay = false;

	let pwh = -Infinity;
	let pwl = Infinity;
	let weekOpen: number | null = null;
	let hasPrevWeek = false;

	for (const c of candles) {
		const d = utcDayKey(c.timestamp);
		if (d === prevDay) {
			hasPrevDay = true;
			if (c.high > pdh) pdh = c.high;
			if (c.low < pdl) pdl = c.low;
		} else if (d === currDay && dayOpen === null) {
			dayOpen = c.open;
		}

		const w = utcWeekKey(c.timestamp);
		if (w === prevWeek) {
			hasPrevWeek = true;
			if (c.high > pwh) pwh = c.high;
			if (c.low < pwl) pwl = c.low;
		} else if (w === currWeek && weekOpen === null) {
			weekOpen = c.open;
		}
	}

	return {
		pdh: hasPrevDay ? pdh : null,
		pdl: hasPrevDay ? pdl : null,
		do: dayOpen,
		pwh: hasPrevWeek ? pwh : null,
		pwl: hasPrevWeek ? pwl : null,
		wo: weekOpen
	};
}
