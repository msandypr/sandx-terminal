import type { Candle, KeyPriceLevels } from '../types/market';
import type { MarketStructureResult } from '../indicators/structure';

export type IctBiasSummary = {
	bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
	zone: 'PREMIUM' | 'DISCOUNT' | 'EQ';
	rangeHigh: number;
	rangeLow: number;
	eqLevel: number;
	bsl: number | null;
	ssl: number | null;
	structureTag: string;
	drawOnLiquidity: string;
};

/**
 * Derive ICT dealing range (Premium / EQ / Discount), directional bias, and liquidity draw.
 */
export function computeIctBias(
	candles: Candle[],
	structure: MarketStructureResult | null,
	levels?: KeyPriceLevels | null
): IctBiasSummary | null {
	if (candles.length < 20) return null;

	const slice = candles.slice(-60);
	let rangeHigh = -Infinity;
	let rangeLow = Infinity;
	for (const c of slice) {
		if (c.high > rangeHigh) rangeHigh = c.high;
		if (c.low < rangeLow) rangeLow = c.low;
	}

	const currentPrice = candles[candles.length - 1].close;
	const eqLevel = (rangeHigh + rangeLow) / 2;
	const span = rangeHigh - rangeLow;
	const pct = span > 0 ? (currentPrice - rangeLow) / span : 0.5;

	let zone: IctBiasSummary['zone'] = 'EQ';
	if (pct > 0.53) zone = 'PREMIUM';
	else if (pct < 0.47) zone = 'DISCOUNT';

	const bsl = structure?.nearestResistance ?? levels?.pdh ?? levels?.pwh ?? rangeHigh;
	const ssl = structure?.nearestSupport ?? levels?.pdl ?? levels?.pwl ?? rangeLow;

	let bias: IctBiasSummary['bias'] = 'NEUTRAL';
	if (structure?.event?.direction === 'BULLISH' || structure?.bias === 'BULLISH') {
		bias = 'BULLISH';
	} else if (structure?.event?.direction === 'BEARISH' || structure?.bias === 'BEARISH') {
		bias = 'BEARISH';
	} else if (levels?.do !== null && levels?.do !== undefined) {
		if (currentPrice > levels.do && zone === 'DISCOUNT') bias = 'BULLISH';
		else if (currentPrice < levels.do && zone === 'PREMIUM') bias = 'BEARISH';
	}

	const structureTag = structure?.event?.label ?? structure?.bias ?? 'RANGE';
	const drawOnLiquidity =
		bias === 'BULLISH'
			? bsl !== null
				? `BSL`
				: 'RANGE HIGH'
			: bias === 'BEARISH'
				? ssl !== null
					? `SSL`
					: 'RANGE LOW'
				: 'EQ 50%';

	return {
		bias,
		zone,
		rangeHigh,
		rangeLow,
		eqLevel,
		bsl,
		ssl,
		structureTag,
		drawOnLiquidity
	};
}
