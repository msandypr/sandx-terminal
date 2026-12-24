import type { Candle, DerivativesData } from '../types/market';
import type { ComputedIndicators } from '../indicators';
import type { RegimeAnalysisResult } from '../analysis/regime';
import type { Strategy, StrategySetup } from './types';
import { roundPrice, formatPrice } from '../utils';

export const TrendContinuationStrategy: Strategy = {
	name: 'Trend Continuation Pullback',
	detect(
		candles: Candle[],
		indicators: ComputedIndicators,
		regime: RegimeAnalysisResult,
		derivatives?: DerivativesData | null
	): StrategySetup | null {
		if (candles.length < 50) return null;

		const lastCandle = candles[candles.length - 1];
		const currentPrice = lastCandle.close;
		const body = Math.abs(lastCandle.close - lastCandle.open);
		const lowerWick = Math.min(lastCandle.open, lastCandle.close) - lastCandle.low;
		const upperWick = lastCandle.high - Math.max(lastCandle.open, lastCandle.close);
		const hasBullishConfirm = lastCandle.close > lastCandle.open || lowerWick >= body * 0.6;
		const hasBearishConfirm = lastCandle.close < lastCandle.open || upperWick >= body * 0.6;
		const { ema20, ema50, rsi, atr, rvol } = indicators.latest;
		const structure = indicators.structure;

		if (!ema20 || !ema50 || !atr) return null;

		const currentRsi = rsi ?? 50;
		const reasons: string[] = [];
		const risks: string[] = [];

		// Check Bullish Setup
		if (
			regime.regime === 'TRENDING_BULL' ||
			(ema20 > ema50 && currentPrice > ema50 && structure.bias === 'BULLISH')
		) {
			// Check if price is within healthy pullback distance of EMA20 or EMA50 (within 2 * ATR)
			const distToEma20 = Math.abs(currentPrice - ema20);
			const distToEma50 = Math.abs(currentPrice - ema50);
			const isNearEma = distToEma20 <= 1.5 * atr || distToEma50 <= 1.5 * atr;

			if (isNearEma && hasBullishConfirm && currentRsi >= 40 && currentRsi <= 68) {
				reasons.push('Price in healthy pullback zone near EMA 20/50');
				reasons.push(`Trend regime is ${regime.description}`);
				reasons.push(`Structure shows ${structure.structureLabel}`);
				reasons.push(`RSI at ${currentRsi.toFixed(1)} indicates reset momentum`);

				if (rvol && rvol > 1.2) {
					reasons.push(`Relative Volume elevated (${rvol}x) indicating active interest`);
				}

				// Derivatives confirmation
				if (derivatives) {
					if (derivatives.fundingRate > 0.0003) {
						risks.push(
							`Elevated funding rate (${(derivatives.fundingRate * 100).toFixed(4)}%) - Longs paying fees`
						);
					} else if (derivatives.fundingRate < 0) {
						reasons.push(
							`Negative funding (${(derivatives.fundingRate * 100).toFixed(4)}%) - Potential short squeeze support`
						);
					}
				}

				// Calculate SL: Recent swing low or (EMA50 - 1.2 * ATR), with a 0.35% noise floor.
				const refLow = structure.nearestSupport ?? Math.min(ema50, currentPrice - 1.5 * atr);
				const stopLoss = Math.min(refLow, currentPrice - 1.2 * atr, currentPrice * 0.9965);
				const riskDistance = currentPrice - stopLoss;

				if (riskDistance <= 0) return null;

				// TP target: 2R
				const takeProfit = currentPrice + riskDistance * 2.0;
				const riskReward = 2.0;

				if (
					structure.nearestResistance &&
					structure.nearestResistance < currentPrice + riskDistance * 1.0
				) {
					risks.push(`Resistance level nearby at $${formatPrice(structure.nearestResistance)}`);
				}

				return {
					strategyName: 'Trend Continuation Pullback',
					direction: 'LONG',
					entry: currentPrice,
					stopLoss: roundPrice(stopLoss, currentPrice),
					takeProfit: roundPrice(takeProfit, currentPrice),
					riskReward,
					confidence: Math.min(
						95,
						Math.round(
							regime.trendStrength * 0.5 +
								(currentRsi >= 48 && currentRsi <= 60 ? 30 : 20) +
								(rvol && rvol > 1 ? 15 : 5)
						)
					),
					reasons,
					risks
				};
			}
		}

		// Check Bearish Setup
		if (
			regime.regime === 'TRENDING_BEAR' ||
			(ema20 < ema50 && currentPrice < ema50 && structure.bias === 'BEARISH')
		) {
			const distToEma20 = Math.abs(currentPrice - ema20);
			const distToEma50 = Math.abs(currentPrice - ema50);
			const isNearEma = distToEma20 <= 1.5 * atr || distToEma50 <= 1.5 * atr;

			if (isNearEma && hasBearishConfirm && currentRsi >= 32 && currentRsi <= 60) {
				reasons.push('Price retesting dynamic resistance at EMA 20/50');
				reasons.push(`Trend regime is ${regime.description}`);
				reasons.push(`Structure shows ${structure.structureLabel}`);
				reasons.push(`RSI at ${currentRsi.toFixed(1)} confirms bearish momentum`);

				if (rvol && rvol > 1.2) {
					reasons.push(`Relative Volume elevated (${rvol}x) on distribution`);
				}

				if (derivatives) {
					if (derivatives.fundingRate < -0.0002) {
						risks.push(`Crowded shorts funding (${(derivatives.fundingRate * 100).toFixed(4)}%)`);
					} else if (derivatives.fundingRate > 0.0001) {
						reasons.push(
							`Positive funding (${(derivatives.fundingRate * 100).toFixed(4)}%) encourages downward pressure`
						);
					}
				}

				const refHigh = structure.nearestResistance ?? Math.max(ema50, currentPrice + 1.5 * atr);
				const stopLoss = Math.max(refHigh, currentPrice + 1.2 * atr, currentPrice * 1.0035);
				const riskDistance = stopLoss - currentPrice;

				if (riskDistance <= 0) return null;

				const takeProfit = currentPrice - riskDistance * 2.0;
				const riskReward = 2.0;

				if (
					structure.nearestSupport &&
					structure.nearestSupport > currentPrice - riskDistance * 1.0
				) {
					risks.push(`Support level nearby at $${formatPrice(structure.nearestSupport)}`);
				}

				return {
					strategyName: 'Trend Continuation Retest',
					direction: 'SHORT',
					entry: currentPrice,
					stopLoss: roundPrice(stopLoss, currentPrice),
					takeProfit: roundPrice(takeProfit, currentPrice),
					riskReward,
					confidence: Math.min(
						95,
						Math.round(
							regime.trendStrength * 0.5 +
								(currentRsi >= 40 && currentRsi <= 52 ? 30 : 20) +
								(rvol && rvol > 1 ? 15 : 5)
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
