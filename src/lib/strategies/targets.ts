import type { KeyPriceLevels } from '../types/market';
import type { MarketStructureResult, OrderBlockZone } from '../indicators';
import { formatPrice, roundPrice } from '../utils';

export type AdaptiveTargetResult = {
	takeProfit: number;
	riskReward: number;
	targetLabel: string | null;
	wallWarning: string | null;
	closestWallR: number | null;
};

/**
 * Compute structure-aware Take Profit by inspecting opposing liquidity levels
 * (PDH/PDL, PWH/PWL, swing highs/lows, and unmitigated opposing Order Blocks).
 */
export function computeAdaptiveTarget(options: {
	direction: 'LONG' | 'SHORT';
	entry: number;
	riskDistance: number;
	atr: number;
	structure: MarketStructureResult;
	levels?: KeyPriceLevels | null;
	orderBlocks?: OrderBlockZone[];
	defaultR?: number;
	minR?: number;
	maxR?: number;
}): AdaptiveTargetResult {
	const {
		direction,
		entry,
		riskDistance,
		atr,
		structure,
		levels,
		orderBlocks = [],
		defaultR = 2.0,
		minR = 1.4,
		maxR = 2.8
	} = options;

	if (riskDistance <= 0) {
		return {
			takeProfit: roundPrice(entry, entry),
			riskReward: defaultR,
			targetLabel: null,
			wallWarning: null,
			closestWallR: null
		};
	}

	const buffer = Math.min(atr * 0.05, riskDistance * 0.08);
	const candidates: { price: number; label: string; r: number }[] = [];

	const addCandidate = (rawPrice: number | null | undefined, label: string) => {
		if (!rawPrice || rawPrice <= 0) return;
		const dist = direction === 'LONG' ? rawPrice - entry : entry - rawPrice;
		if (dist <= 0) return;
		const r = dist / riskDistance;
		candidates.push({
			price: direction === 'LONG' ? rawPrice - buffer : rawPrice + buffer,
			label,
			r
		});
	};

	if (direction === 'LONG') {
		addCandidate(structure.nearestResistance, 'Resistance');
		addCandidate(levels?.pdh, 'PDH');
		addCandidate(levels?.pwh, 'PWH');
		for (const ob of orderBlocks) {
			if (!ob.isMitigated && ob.type === 'BEARISH' && ob.bottom > entry) {
				addCandidate(ob.bottom, 'Bearish OB');
			}
		}
	} else {
		addCandidate(structure.nearestSupport, 'Support');
		addCandidate(levels?.pdl, 'PDL');
		addCandidate(levels?.pwl, 'PWL');
		for (const ob of orderBlocks) {
			if (!ob.isMitigated && ob.type === 'BULLISH' && ob.top < entry) {
				addCandidate(ob.top, 'Bullish OB');
			}
		}
	}

	candidates.sort((a, b) => a.r - b.r);

	const blockingWall = candidates.find((c) => c.r >= 0.7 && c.r < minR) ?? null;
	const wallWarning = blockingWall
		? `Tembok ${blockingWall.label} terdekat di $${formatPrice(blockingWall.price)} (${blockingWall.r.toFixed(2)}R)`
		: null;

	const realisticTarget = candidates.find((c) => c.r >= minR && c.r <= maxR) ?? null;
	if (realisticTarget) {
		const finalR = Number(realisticTarget.r.toFixed(2));
		return {
			takeProfit: roundPrice(realisticTarget.price, entry),
			riskReward: finalR,
			targetLabel: `${realisticTarget.label} (${finalR}R)`,
			wallWarning,
			closestWallR: blockingWall ? Number(blockingWall.r.toFixed(2)) : null
		};
	}

	const fallbackPrice =
		direction === 'LONG' ? entry + riskDistance * defaultR : entry - riskDistance * defaultR;
	return {
		takeProfit: roundPrice(fallbackPrice, entry),
		riskReward: defaultR,
		targetLabel: null,
		wallWarning,
		closestWallR: blockingWall ? Number(blockingWall.r.toFixed(2)) : null
	};
}
