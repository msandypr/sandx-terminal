import type { Candle, DerivativesData } from '../types/market';
import type { ComputedIndicators } from '../indicators';
import type { RegimeAnalysisResult } from '../analysis/regime';
import type { Strategy, StrategyContext, StrategySetup } from './types';
import { computeAdaptiveTarget } from './targets';
import { formatPrice, roundPrice } from '../utils';

/**
 * Liquidity Sweep Reversal / SMC Reclaim Strategy.
 * Captures high-value reversals after stop-runs (SFP on swings, PDH/PDL, or PWH/PWL)
 * aligned with ICT Discount/Premium zones, unmitigated Order Blocks, or FVGs.
 */
export const LiquiditySweepReversalStrategy: Strategy = {
	name: 'Liquidity Sweep Reversal',
	detect(
		candles: Candle[],
		indicators: ComputedIndicators,
		regime: RegimeAnalysisResult,
		_derivatives?: DerivativesData | null,
		context?: StrategyContext
	): StrategySetup | null {
		if (candles.length < 40 || !context?.liquiditySweep?.detected) return null;

		const lastCandle = candles[candles.length - 1];
		const currentPrice = lastCandle.close;
		const range = lastCandle.high - lastCandle.low;
		const lowerWick = Math.min(lastCandle.open, lastCandle.close) - lastCandle.low;
		const upperWick = lastCandle.high - Math.max(lastCandle.open, lastCandle.close);
		const { rsi, atr, rvol } = indicators.latest;
		if (!atr || atr <= 0 || range <= 0) return null;

		const currentRsi = rsi ?? 50;
		const sweep = context.liquiditySweep;
		const ict = context.ictBias;
		const orderBlocks = context.orderBlocks ?? [];
		const nearestFvg = context.nearestFvg ?? null;
		const div = context.divergence ?? null;

		const recentLow = Math.min(...candles.slice(-3).map((c) => c.low));
		const recentHigh = Math.max(...candles.slice(-3).map((c) => c.high));

		// Bullish SFP / Sell-side liquidity reclaim
		if (sweep.type === 'BULLISH_SFP') {
			const hasConfirm = lastCandle.close > lastCandle.open || lowerWick >= range * 0.45;
			const nearBullZone =
				ict?.zone === 'DISCOUNT' ||
				ict?.zone === 'EQ' ||
				(nearestFvg?.type === 'BULLISH' &&
					!nearestFvg.isMitigated &&
					Math.abs(currentPrice - nearestFvg.midpoint) <= 1.5 * atr) ||
				orderBlocks.some(
					(b) =>
						b.type === 'BULLISH' &&
						!b.isMitigated &&
						Math.abs(currentPrice - b.midpoint) <= 1.5 * atr
				);

			if (hasConfirm && nearBullZone && currentRsi <= 62) {
				const rawSl = Math.min(recentLow - 0.35 * atr, currentPrice * 0.9965);
				const riskDistance = currentPrice - rawSl;
				if (riskDistance <= 0) return null;

				const target = computeAdaptiveTarget({
					direction: 'LONG',
					entry: currentPrice,
					riskDistance,
					atr,
					structure: indicators.structure,
					levels: context.levels,
					orderBlocks,
					defaultR: 2.0,
					minR: 1.5,
					maxR: 2.6
				});

				const reasons = [
					sweep.label,
					`Zona reaksi selaras (${ict?.zone ?? 'OB/FVG'})`,
					'Close reclaim kembali di atas level likuiditas'
				];
				if (div?.type === 'REGULAR_BULLISH' || div?.type === 'HIDDEN_BULLISH') {
					reasons.push(div.label);
				}
				if (target.targetLabel) reasons.push(`Target adaptif: ${target.targetLabel}`);
				reasons.push('Disarankan TP1 parsial / breakeven saat mencapai 1.0R');

				const risks: string[] = [];
				if (target.wallWarning) risks.push(target.wallWarning);
				if (regime.regime === 'TRENDING_BEAR') {
					risks.push('Counter-trend terhadap tren turun saat ini, kurangi ukuran posisi');
				}

				const confidence = Math.min(
					92,
					Math.round(
						62 +
							(ict?.zone === 'DISCOUNT' ? 12 : 6) +
							(div?.type === 'REGULAR_BULLISH' || div?.type === 'HIDDEN_BULLISH' ? 10 : 0) +
							(rvol && rvol >= 1.2 ? 8 : 2)
					)
				);

				return {
					strategyName: 'Liquidity Sweep Reversal',
					direction: 'LONG',
					entry: currentPrice,
					stopLoss: roundPrice(rawSl, currentPrice),
					takeProfit: target.takeProfit,
					riskReward: target.riskReward,
					confidence,
					reasons,
					risks
				};
			}
		}

		// Bearish SFP / Buy-side liquidity rejection
		if (sweep.type === 'BEARISH_SFP') {
			const hasConfirm = lastCandle.close < lastCandle.open || upperWick >= range * 0.45;
			const nearBearZone =
				ict?.zone === 'PREMIUM' ||
				ict?.zone === 'EQ' ||
				(nearestFvg?.type === 'BEARISH' &&
					!nearestFvg.isMitigated &&
					Math.abs(currentPrice - nearestFvg.midpoint) <= 1.5 * atr) ||
				orderBlocks.some(
					(b) =>
						b.type === 'BEARISH' &&
						!b.isMitigated &&
						Math.abs(currentPrice - b.midpoint) <= 1.5 * atr
				);

			if (hasConfirm && nearBearZone && currentRsi >= 38) {
				const rawSl = Math.max(recentHigh + 0.35 * atr, currentPrice * 1.0035);
				const riskDistance = rawSl - currentPrice;
				if (riskDistance <= 0) return null;

				const target = computeAdaptiveTarget({
					direction: 'SHORT',
					entry: currentPrice,
					riskDistance,
					atr,
					structure: indicators.structure,
					levels: context.levels,
					orderBlocks,
					defaultR: 2.0,
					minR: 1.5,
					maxR: 2.6
				});

				const reasons = [
					sweep.label,
					`Zona reaksi selaras (${ict?.zone ?? 'OB/FVG'})`,
					`Close rejection kembali di bawah $${formatPrice(sweep.sweepLevel ?? currentPrice)}`
				];
				if (div?.type === 'REGULAR_BEARISH' || div?.type === 'HIDDEN_BEARISH') {
					reasons.push(div.label);
				}
				if (target.targetLabel) reasons.push(`Target adaptif: ${target.targetLabel}`);
				reasons.push('Disarankan TP1 parsial / breakeven saat mencapai 1.0R');

				const risks: string[] = [];
				if (target.wallWarning) risks.push(target.wallWarning);
				if (regime.regime === 'TRENDING_BULL') {
					risks.push('Counter-trend terhadap tren naik saat ini, kurangi ukuran posisi');
				}

				const confidence = Math.min(
					92,
					Math.round(
						62 +
							(ict?.zone === 'PREMIUM' ? 12 : 6) +
							(div?.type === 'REGULAR_BEARISH' || div?.type === 'HIDDEN_BEARISH' ? 10 : 0) +
							(rvol && rvol >= 1.2 ? 8 : 2)
					)
				);

				return {
					strategyName: 'Liquidity Sweep Rejection',
					direction: 'SHORT',
					entry: currentPrice,
					stopLoss: roundPrice(rawSl, currentPrice),
					takeProfit: target.takeProfit,
					riskReward: target.riskReward,
					confidence,
					reasons,
					risks
				};
			}
		}

		return null;
	}
};
