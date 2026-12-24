import type { Candle } from '../types/market';

export type SwingPoint = {
	type: 'HIGH' | 'LOW';
	price: number;
	index: number;
	timestamp: number;
};

export type StructureEvent = {
	type: 'BOS' | 'CHOCH' | 'NONE';
	direction: 'BULLISH' | 'BEARISH';
	brokenPrice: number;
	label: string;
	description: string;
};

export type MarketStructureResult = {
	bias: 'BULLISH' | 'BEARISH' | 'RANGING';
	swingHighs: SwingPoint[];
	swingLows: SwingPoint[];
	nearestSupport: number | null;
	nearestResistance: number | null;
	structureLabel: string; // e.g. "HH + HL (Bullish Structure)"
	event: StructureEvent | null;
};

/**
 * Detect swing points and market structure (Higher Highs, Lower Lows, BOS, CHoCH)
 */
export function analyzeMarketStructure(
	candles: Candle[],
	lookback: number = 2
): MarketStructureResult {
	const len = candles.length;
	const swingHighs: SwingPoint[] = [];
	const swingLows: SwingPoint[] = [];

	if (len < lookback * 2 + 1) {
		return {
			bias: 'RANGING',
			swingHighs: [],
			swingLows: [],
			nearestSupport: null,
			nearestResistance: null,
			structureLabel: 'Insufficient Data',
			event: null
		};
	}

	for (let i = lookback; i < len - lookback; i++) {
		const currentHigh = candles[i].high;
		const currentLow = candles[i].low;

		let isSwingHigh = true;
		let isSwingLow = true;

		for (let j = 1; j <= lookback; j++) {
			if (candles[i - j].high >= currentHigh || candles[i + j].high > currentHigh) {
				isSwingHigh = false;
			}
			if (candles[i - j].low <= currentLow || candles[i + j].low < currentLow) {
				isSwingLow = false;
			}
		}

		if (isSwingHigh) {
			swingHighs.push({
				type: 'HIGH',
				price: currentHigh,
				index: i,
				timestamp: candles[i].timestamp
			});
		}
		if (isSwingLow) {
			swingLows.push({
				type: 'LOW',
				price: currentLow,
				index: i,
				timestamp: candles[i].timestamp
			});
		}
	}

	const currentPrice = candles[len - 1].close;

	// Calculate nearest support (swing low below current price) and resistance (swing high above current price)
	let nearestSupport: number | null = null;
	let nearestResistance: number | null = null;

	for (let i = swingLows.length - 1; i >= 0; i--) {
		if (swingLows[i].price < currentPrice) {
			nearestSupport = swingLows[i].price;
			break;
		}
	}

	for (let i = swingHighs.length - 1; i >= 0; i--) {
		if (swingHighs[i].price > currentPrice) {
			nearestResistance = swingHighs[i].price;
			break;
		}
	}

	let bias: 'BULLISH' | 'BEARISH' | 'RANGING' = 'RANGING';
	let structureLabel = 'Ranging / Equilibrium';
	let event: StructureEvent | null = null;

	// Structure bias & BOS / CHoCH evaluation based on last 2 swing highs and last 2 swing lows
	if (swingHighs.length >= 2 && swingLows.length >= 2) {
		const lastHigh = swingHighs[swingHighs.length - 1].price;
		const prevHigh = swingHighs[swingHighs.length - 2].price;
		const lastLow = swingLows[swingLows.length - 1].price;
		const prevLow = swingLows[swingLows.length - 2].price;

		const higherHigh = lastHigh > prevHigh;
		const higherLow = lastLow > prevLow;
		const lowerHigh = lastHigh < prevHigh;
		const lowerLow = lastLow < prevLow;

		const isPrevUptrend = higherHigh && higherLow;
		const isPrevDowntrend = lowerHigh && lowerLow;

		if (isPrevUptrend) {
			bias = 'BULLISH';
			structureLabel = 'HH + HL (Bullish Structure)';
		} else if (isPrevDowntrend) {
			bias = 'BEARISH';
			structureLabel = 'LH + LL (Bearish Structure)';
		} else if (higherLow && !higherHigh) {
			bias = 'BULLISH';
			structureLabel = 'HL (Bullish Consolidation)';
		} else if (lowerHigh && !lowerLow) {
			bias = 'BEARISH';
			structureLabel = 'LH (Bearish Pressure)';
		}

		// Detect Break of Structure (BOS) or Change of Character (CHoCH)
		if (currentPrice > lastHigh) {
			if (isPrevUptrend || bias === 'BULLISH') {
				event = {
					type: 'BOS',
					direction: 'BULLISH',
					brokenPrice: lastHigh,
					label: 'BOS Bullish',
					description: `Break of Structure: Price broke above Swing High $${lastHigh.toFixed(2)}, confirming bullish continuation.`
				};
			} else {
				event = {
					type: 'CHOCH',
					direction: 'BULLISH',
					brokenPrice: lastHigh,
					label: 'CHoCH Bullish',
					description: `Change of Character: Price broke above Lower High $${lastHigh.toFixed(2)}, signaling potential reversal to bullish.`
				};
			}
		} else if (currentPrice < lastLow) {
			if (isPrevDowntrend || bias === 'BEARISH') {
				event = {
					type: 'BOS',
					direction: 'BEARISH',
					brokenPrice: lastLow,
					label: 'BOS Bearish',
					description: `Break of Structure: Price broke below Swing Low $${lastLow.toFixed(2)}, confirming bearish continuation.`
				};
			} else {
				event = {
					type: 'CHOCH',
					direction: 'BEARISH',
					brokenPrice: lastLow,
					label: 'CHoCH Bearish',
					description: `Change of Character: Price broke below Higher Low $${lastLow.toFixed(2)}, signaling potential reversal to bearish.`
				};
			}
		}
	}

	return {
		bias,
		swingHighs,
		swingLows,
		nearestSupport,
		nearestResistance,
		structureLabel,
		event
	};
}
