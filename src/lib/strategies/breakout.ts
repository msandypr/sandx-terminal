import type { Candle, DerivativesData } from '../types/market';
import type { ComputedIndicators } from '../indicators';
import type { RegimeAnalysisResult } from '../analysis/regime';
import type { Strategy, StrategySetup } from './types';
import { roundPrice, formatPrice } from '../utils';

export const BreakoutStrategy: Strategy = {
	name: 'Volatility Expansion Breakout',
	detect(
		candles: Candle[],
		indicators: ComputedIndicators,
		regime: RegimeAnalysisResult,
		derivatives?: DerivativesData | null
	): StrategySetup | null {
		if (candles.length < 50) return null;

		const currentPrice = candles[candles.length - 1].close;
		const prevPrice = candles[candles.length - 2].close;
		const { rsi, atr, rvol } = indicators.latest;
		const structure = indicators.structure;

		if (!atr) return null;

		const reasons: string[] = [];
		const risks: string[] = [];
		const currentRsi = rsi ?? 50;

		// Bullish Breakout
		if (structure.nearestResistance) {
			const res = structure.nearestResistance;
			const isBreaking = currentPrice > res && prevPrice <= res * 1.002;
			const hasVolume = rvol && rvol >= 1.25;

			if (isBreaking && currentRsi >= 55 && currentRsi <= 78) {
				reasons.push(`Clean breakout above key resistance ($${formatPrice(res)})`);
				if (hasVolume) reasons.push(`Confirmed by high relative volume (${rvol}x)`);
				reasons.push(`Momentum expansion (RSI ${currentRsi.toFixed(1)})`);

				if (derivatives && derivatives.priceChangePercent24h > 0) {
					reasons.push(
						`24h Price momentum positive (+${derivatives.priceChangePercent24h.toFixed(2)}%)`
					);
				}

				const stopLoss = Math.max(res - 0.8 * atr, currentPrice - 1.5 * atr);
				const riskDistance = currentPrice - stopLoss;
				if (riskDistance <= 0) return null;

				const takeProfit = currentPrice + riskDistance * 2.0;

				return {
					strategyName: 'Key Level Breakout',
					direction: 'LONG',
					entry: currentPrice,
					stopLoss: roundPrice(stopLoss, currentPrice),
					takeProfit: roundPrice(takeProfit, currentPrice),
					riskReward: 2.0,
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
			const hasVolume = rvol && rvol >= 1.25;

			if (isBreakingDown && currentRsi <= 45 && currentRsi >= 22) {
				reasons.push(`Decisive breakdown below key support ($${formatPrice(sup)})`);
				if (hasVolume) reasons.push(`Confirmed by elevated selling volume (${rvol}x)`);
				reasons.push(`Bearish momentum breakdown (RSI ${currentRsi.toFixed(1)})`);

				const stopLoss = Math.min(sup + 0.8 * atr, currentPrice + 1.5 * atr);
				const riskDistance = stopLoss - currentPrice;
				if (riskDistance <= 0) return null;

				const takeProfit = currentPrice - riskDistance * 2.0;

				return {
					strategyName: 'Key Level Breakdown',
					direction: 'SHORT',
					entry: currentPrice,
					stopLoss: roundPrice(stopLoss, currentPrice),
					takeProfit: roundPrice(takeProfit, currentPrice),
					riskReward: 2.0,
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
