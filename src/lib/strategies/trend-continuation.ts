import type { Candle, DerivativesData } from '../types/market';
import type { ComputedIndicators } from '../indicators';
import type { RegimeAnalysisResult } from '../analysis/regime';
import type { Strategy, StrategyContext, StrategySetup } from './types';
import { computeAdaptiveTarget } from './targets';
import { roundPrice } from '../utils';

export const TrendContinuationStrategy: Strategy = {
	name: 'Trend Continuation Pullback',
	detect(
		candles: Candle[],
		indicators: ComputedIndicators,
		regime: RegimeAnalysisResult,
		derivatives?: DerivativesData | null,
		context?: StrategyContext
	): StrategySetup | null {
		if (candles.length < 50) return null;

		const lastCandle = candles[candles.length - 1];
		const currentPrice = lastCandle.close;
		const body = Math.abs(lastCandle.close - lastCandle.open);
		const range = lastCandle.high - lastCandle.low;
		const lowerWick = Math.min(lastCandle.open, lastCandle.close) - lastCandle.low;
		const upperWick = lastCandle.high - Math.max(lastCandle.open, lastCandle.close);
		const hasBullishConfirm =
			(lastCandle.close > lastCandle.open && range > 0 && body >= range * 0.35) ||
			lowerWick >= body * 0.8;
		const hasBearishConfirm =
			(lastCandle.close < lastCandle.open && range > 0 && body >= range * 0.35) ||
			upperWick >= body * 0.8;
		const { ema20, ema50, rsi, atr, rvol } = indicators.latest;
		const structure = indicators.structure;

		if (!ema20 || !ema50 || !atr) return null;
		if (rvol !== null && rvol < 0.85) return null;

		const currentRsi = rsi ?? 50;
		const reasons: string[] = [];
		const risks: string[] = [];

		// Bullish Trend Pullback: strictly obey anti-chop regime filter (no ranging bypass).
		if (regime.regime === 'TRENDING_BULL' && structure.bias !== 'BEARISH') {
			const distToEma20 = Math.abs(currentPrice - ema20);
			const distToEma50 = Math.abs(currentPrice - ema50);
			const isNearEma = distToEma20 <= 1.2 * atr || distToEma50 <= 1.2 * atr;

			if (isNearEma && hasBullishConfirm && currentRsi >= 44 && currentRsi <= 66) {
				reasons.push('Harga berada di zona pullback sehat dekat EMA 20/50');
				reasons.push(`Regime: ${regime.description}`);
				reasons.push(`Struktur: ${structure.structureLabel}`);
				reasons.push(`RSI ${currentRsi.toFixed(1)} mendukung kelanjutan momentum`);

				if (rvol && rvol > 1.2) {
					reasons.push(`Relative Volume tinggi (${rvol}x)`);
				}

				if (derivatives) {
					if (derivatives.fundingRate > 0.0003) {
						risks.push(
							`Funding tinggi (${(derivatives.fundingRate * 100).toFixed(4)}%), posisi Long padat`
						);
					} else if (derivatives.fundingRate < 0) {
						reasons.push(
							`Funding negatif (${(derivatives.fundingRate * 100).toFixed(4)}%), mendukung short squeeze`
						);
					}
				}

				const refLow = structure.nearestSupport ?? Math.min(ema50, currentPrice - 1.5 * atr);
				const stopLoss = Math.min(refLow, currentPrice - 1.2 * atr, currentPrice * 0.9965);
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

				if (target.targetLabel) reasons.push(`Target adaptif: ${target.targetLabel}`);
				if (target.wallWarning) risks.push(target.wallWarning);

				return {
					strategyName: 'Trend Continuation Pullback',
					direction: 'LONG',
					entry: currentPrice,
					stopLoss: roundPrice(stopLoss, currentPrice),
					takeProfit: target.takeProfit,
					riskReward: target.riskReward,
					confidence: Math.min(
						95,
						Math.round(
							regime.trendStrength * 0.5 +
								(currentRsi >= 48 && currentRsi <= 60 ? 30 : 20) +
								(rvol && rvol > 1 ? 15 : 5) -
								(target.wallWarning ? 10 : 0)
						)
					),
					reasons,
					risks
				};
			}
		}

		// Bearish Trend Retest: strictly obey anti-chop regime filter (no ranging bypass).
		if (regime.regime === 'TRENDING_BEAR' && structure.bias !== 'BULLISH') {
			const distToEma20 = Math.abs(currentPrice - ema20);
			const distToEma50 = Math.abs(currentPrice - ema50);
			const isNearEma = distToEma20 <= 1.2 * atr || distToEma50 <= 1.2 * atr;

			if (isNearEma && hasBearishConfirm && currentRsi >= 34 && currentRsi <= 56) {
				reasons.push('Harga retest resistance dinamis di EMA 20/50');
				reasons.push(`Regime: ${regime.description}`);
				reasons.push(`Struktur: ${structure.structureLabel}`);
				reasons.push(`RSI ${currentRsi.toFixed(1)} mengonfirmasi tekanan turun`);

				if (rvol && rvol > 1.2) {
					reasons.push(`Relative Volume tinggi (${rvol}x) saat distribusi`);
				}

				if (derivatives) {
					if (derivatives.fundingRate < -0.0002) {
						risks.push(`Funding Short padat (${(derivatives.fundingRate * 100).toFixed(4)}%)`);
					} else if (derivatives.fundingRate > 0.0001) {
						reasons.push(
							`Funding positif (${(derivatives.fundingRate * 100).toFixed(4)}%), rawan tekanan turun`
						);
					}
				}

				const refHigh = structure.nearestResistance ?? Math.max(ema50, currentPrice + 1.5 * atr);
				const stopLoss = Math.max(refHigh, currentPrice + 1.2 * atr, currentPrice * 1.0035);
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

				if (target.targetLabel) reasons.push(`Target adaptif: ${target.targetLabel}`);
				if (target.wallWarning) risks.push(target.wallWarning);

				return {
					strategyName: 'Trend Continuation Retest',
					direction: 'SHORT',
					entry: currentPrice,
					stopLoss: roundPrice(stopLoss, currentPrice),
					takeProfit: target.takeProfit,
					riskReward: target.riskReward,
					confidence: Math.min(
						95,
						Math.round(
							regime.trendStrength * 0.5 +
								(currentRsi >= 40 && currentRsi <= 52 ? 30 : 20) +
								(rvol && rvol > 1 ? 15 : 5) -
								(target.wallWarning ? 10 : 0)
						)
					),
					reasons,
					risks
				};
			}
		}

		return null;
	}
};
