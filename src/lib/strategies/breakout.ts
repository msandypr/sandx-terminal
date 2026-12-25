import type { Candle, DerivativesData } from '../types/market';
import type { ComputedIndicators } from '../indicators';
import type { RegimeAnalysisResult } from '../analysis/regime';
import type { Strategy, StrategyContext, StrategySetup } from './types';
import { computeAdaptiveTarget } from './targets';
import { roundPrice, formatPrice } from '../utils';

export const BreakoutStrategy: Strategy = {
	name: 'Volatility Expansion Breakout',
	detect(
		candles: Candle[],
		indicators: ComputedIndicators,
		_regime: RegimeAnalysisResult,
		derivatives?: DerivativesData | null,
		context?: StrategyContext
	): StrategySetup | null {
		if (candles.length < 50) return null;

		const lastCandle = candles[candles.length - 1];
		const currentPrice = lastCandle.close;
		const prevPrice = candles[candles.length - 2].close;
		const { rsi, atr, rvol } = indicators.latest;
		const structure = indicators.structure;

		if (!atr) return null;

		const reasons: string[] = [];
		const risks: string[] = [];
		const currentRsi = rsi ?? 50;

		// Bullish Breakout: require volume confirmation, bullish body, and clear room to next wall.
		if (structure.nearestResistance) {
			const res = structure.nearestResistance;
			const isBreaking = currentPrice > res && prevPrice <= res * 1.002;
			const hasVolume = rvol !== null && rvol >= 1.25;
			const isBullBody = lastCandle.close > lastCandle.open;

			if (isBreaking && hasVolume && isBullBody && currentRsi >= 55 && currentRsi <= 76) {
				const stopLoss = Math.max(res - 0.8 * atr, currentPrice - 1.5 * atr);
				const riskDistance = currentPrice - stopLoss;
				if (riskDistance <= 0) return null;

				const target = computeAdaptiveTarget({
					direction: 'LONG',
					entry: currentPrice,
					riskDistance,
					atr,
					structure,
					levels: context?.levels,
					orderBlocks: context?.orderBlocks,
					defaultR: 2.0,
					minR: 1.5,
					maxR: 2.6
				});

				// Avoid entering directly into an immediate opposing liquidity wall unless volume is explosive.
				if (target.closestWallR !== null && target.closestWallR < 1.2 && (rvol ?? 0) < 1.8) {
					return null;
				}

				reasons.push(`Breakout di atas resistance kunci ($${formatPrice(res)})`);
				reasons.push(`Didukung lonjakan volume (${rvol}x)`);
				reasons.push(`Ekspansi momentum (RSI ${currentRsi.toFixed(1)})`);
				if (target.targetLabel) reasons.push(`Target adaptif: ${target.targetLabel}`);
				if (derivatives && derivatives.priceChangePercent24h > 0) {
					reasons.push(`Momentum 24j positif (+${derivatives.priceChangePercent24h.toFixed(2)}%)`);
				}
				if (target.wallWarning) risks.push(target.wallWarning);

				return {
					strategyName: 'Key Level Breakout',
					direction: 'LONG',
					entry: currentPrice,
					stopLoss: roundPrice(stopLoss, currentPrice),
					takeProfit: target.takeProfit,
					riskReward: target.riskReward,
					confidence: Math.min(
						92,
						Math.round(55 + (hasVolume ? 20 : 5) + (currentRsi > 60 ? 15 : 10))
					),
					reasons,
					risks
				};
			}
		}

		// Bearish Breakdown
		if (structure.nearestSupport) {
			const sup = structure.nearestSupport;
			const isBreakingDown = currentPrice < sup && prevPrice >= sup * 0.998;
			const hasVolume = rvol !== null && rvol >= 1.25;
			const isBearBody = lastCandle.close < lastCandle.open;

			if (isBreakingDown && hasVolume && isBearBody && currentRsi <= 45 && currentRsi >= 24) {
				const stopLoss = Math.min(sup + 0.8 * atr, currentPrice + 1.5 * atr);
				const riskDistance = stopLoss - currentPrice;
				if (riskDistance <= 0) return null;

				const target = computeAdaptiveTarget({
					direction: 'SHORT',
					entry: currentPrice,
					riskDistance,
					atr,
					structure,
					levels: context?.levels,
					orderBlocks: context?.orderBlocks,
					defaultR: 2.0,
					minR: 1.5,
					maxR: 2.6
				});

				if (target.closestWallR !== null && target.closestWallR < 1.2 && (rvol ?? 0) < 1.8) {
					return null;
				}

				reasons.push(`Breakdown di bawah support kunci ($${formatPrice(sup)})`);
				reasons.push(`Didukung volume jual (${rvol}x)`);
				reasons.push(`Momentum turun kuat (RSI ${currentRsi.toFixed(1)})`);
				if (target.targetLabel) reasons.push(`Target adaptif: ${target.targetLabel}`);
				if (target.wallWarning) risks.push(target.wallWarning);

				return {
					strategyName: 'Key Level Breakdown',
					direction: 'SHORT',
					entry: currentPrice,
					stopLoss: roundPrice(stopLoss, currentPrice),
					takeProfit: target.takeProfit,
					riskReward: target.riskReward,
					confidence: Math.min(
						92,
						Math.round(55 + (hasVolume ? 20 : 5) + (currentRsi < 40 ? 15 : 10))
					),
					reasons,
					risks
				};
			}
		}

		return null;
	}
};
