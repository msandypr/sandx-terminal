import type { Candle, DerivativesData, InstitutionalAlpha, Timeframe } from '../types/market';
import type { Signal, SignalDirection } from '../types/signal';
import {
	computeIndicators,
	detectRsiDivergence,
	detectLiquiditySweep,
	findOrderBlocks,
	getNearestUnmitigatedFvg
} from '../indicators';
import { computeIctBias } from '../analysis/ict';
import { detectMarketRegime } from '../analysis/regime';
import { detectTradingSession } from '../analysis/session';
import { calculateDeltaOi, type BybitOiPoint } from '../analysis/oi';
import { evaluateStrategies } from '../strategies';
import { calculateSignalScore } from './scorer';
import { evaluateRiskAndNoTrade } from './risk';
import { formatPrice } from '../utils';

export type SignalGenerationOptions = {
	symbol: string;
	timeframe: Timeframe;
	candles: Candle[];
	derivatives?: DerivativesData | null;
	htfCandles?: Candle[] | null;
	oiHistory?: BybitOiPoint[];
};

/**
 * Generate comprehensive Signal for a symbol and timeframe with institutional alpha
 */
export function generateSignal(options: SignalGenerationOptions): Signal {
	const { symbol, timeframe, candles, derivatives, htfCandles, oiHistory = [] } = options;

	if (candles.length < 30) {
		return {
			id: crypto.randomUUID(),
			symbol,
			timeframe,
			direction: 'NO_TRADE',
			score: 0,
			scoreBreakdown: {
				trend: 0,
				structure: 0,
				momentum: 0,
				volume: 0,
				derivatives: 0,
				volatility: 0,
				consensus: 0,
				total: 0
			},
			probability: 0,
			expectancy: 0,
			entry: 0,
			stopLoss: 0,
			takeProfit: 0,
			riskReward: 0,
			strategy: 'Insufficient Data',
			regime: 'UNKNOWN',
			reasons: ['Need at least 30 candles for analysis'],
			risks: ['Insufficient historical data'],
			createdAt: Date.now()
		};
	}

	const indicators = computeIndicators(candles);
	const regime = detectMarketRegime(candles, indicators);

	// Compute Institutional Alpha Analytics
	const divergence = detectRsiDivergence(
		candles,
		indicators.rsiSeries,
		indicators.structure.swingHighs,
		indicators.structure.swingLows
	);

	const liquiditySweep = detectLiquiditySweep(
		candles,
		indicators.structure.swingHighs,
		indicators.structure.swingLows
	);

	const nearestFvg = getNearestUnmitigatedFvg(candles);
	const orderBlocks = findOrderBlocks(candles, 120);
	const ictBias = computeIctBias(candles, indicators.structure, null);
	const session = detectTradingSession(candles[candles.length - 1].timestamp);
	const deltaOi = calculateDeltaOi(oiHistory, candles);

	const institutional: InstitutionalAlpha = {
		deltaOi,
		divergence,
		liquiditySweep,
		nearestFvg,
		session
	};

	// Determine HTF bias if provided
	let htfBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
	if (htfCandles && htfCandles.length >= 30) {
		const htfIndicators = computeIndicators(htfCandles);
		const htfRegime = detectMarketRegime(htfCandles, htfIndicators);
		if (htfRegime.regime === 'TRENDING_BULL') htfBias = 'BULLISH';
		else if (htfRegime.regime === 'TRENDING_BEAR') htfBias = 'BEARISH';
	}

	const setup = evaluateStrategies(candles, indicators, regime, derivatives);

	// If no setup detected, check overall regime bias for WAIT signal
	if (!setup) {
		const defaultDirection =
			regime.regime === 'TRENDING_BULL'
				? 'LONG'
				: regime.regime === 'TRENDING_BEAR'
					? 'SHORT'
					: 'LONG';
		const scoreBreakdown = calculateSignalScore(
			defaultDirection,
			candles,
			indicators,
			regime,
			derivatives,
			htfBias,
			institutional,
			ictBias,
			orderBlocks
		);

		const currentPrice = candles[candles.length - 1].close;
		const waitReasons = [
			`Regime is ${regime.description}`,
			`Structure is ${indicators.structure.structureLabel}`,
			'Waiting for optimal pullback or breakout confirmation'
		];

		if (deltaOi.type === 'LONG_BUILDUP') {
			waitReasons.push(`Delta OI indicates Long Buildup (+${deltaOi.deltaOiPercent}% OI)`);
		} else if (deltaOi.type === 'SHORT_BUILDUP') {
			waitReasons.push(`Delta OI indicates Short Buildup (+${deltaOi.deltaOiPercent}% OI)`);
		}

		if (divergence.type !== 'NONE') {
			waitReasons.push(divergence.label);
		}

		return {
			id: crypto.randomUUID(),
			symbol,
			timeframe,
			direction: 'WAIT',
			score: scoreBreakdown.total,
			scoreBreakdown,
			probability: 50,
			expectancy: 0,
			entry: currentPrice,
			stopLoss: 0,
			takeProfit: 0,
			riskReward: 0,
			strategy: 'Scanning for setup',
			regime: regime.regime,
			institutional,
			reasons: waitReasons,
			risks: ['No high-probability trigger candle at current level'],
			createdAt: Date.now()
		};
	}

	// Check HTF conflict
	const htfConflict =
		(setup.direction === 'LONG' && htfBias === 'BEARISH') ||
		(setup.direction === 'SHORT' && htfBias === 'BULLISH');

	const scoreBreakdown = calculateSignalScore(
		setup.direction,
		candles,
		indicators,
		regime,
		derivatives,
		htfBias,
		institutional,
		ictBias,
		orderBlocks
	);

	const riskEval = evaluateRiskAndNoTrade(setup, scoreBreakdown, htfConflict);

	let direction: SignalDirection = setup.direction;
	const reasons = [...setup.reasons];
	const risks = [...setup.risks];
	let hardBlockReason: string | null = null;
	let waitGateReason: string | null = null;

	const slDistPct =
		setup.entry > 0 ? (Math.abs(setup.entry - setup.stopLoss) / setup.entry) * 100 : 0;
	if (slDistPct < 0.35) {
		hardBlockReason = `Stop Loss terlalu rapat (${slDistPct.toFixed(2)}%), rawan tersapu noise wick`;
	}

	if (indicators.latest.rvol !== null && indicators.latest.rvol < 0.7) {
		waitGateReason = `Volume sepi (RVol ${indicators.latest.rvol}x < 0.7x), tunggu partisipasi pasar`;
	}

	if (ictBias) {
		if (setup.direction === 'LONG' && ictBias.zone === 'DISCOUNT') {
			reasons.push('ICT: Entry berada di zona Discount (bawah EQ 50%)');
		} else if (setup.direction === 'LONG' && ictBias.zone === 'PREMIUM') {
			risks.push('ICT: Entry di zona Premium (atas EQ 50%), rawan pullback');
		} else if (setup.direction === 'SHORT' && ictBias.zone === 'PREMIUM') {
			reasons.push('ICT: Entry berada di zona Premium (atas EQ 50%)');
		} else if (setup.direction === 'SHORT' && ictBias.zone === 'DISCOUNT') {
			risks.push('ICT: Entry di zona Discount (bawah EQ 50%), rawan pantulan');
		}
	}

	// Add institutional confluence reasons & enforce counter-signal gates.
	if (setup.direction === 'LONG') {
		if (deltaOi.type === 'LONG_BUILDUP') {
			reasons.push(`Delta OI confirms Long Buildup (+${deltaOi.deltaOiPercent}% OI)`);
		} else if (deltaOi.type === 'SHORT_COVERING') {
			risks.push(
				`Pump driven by Short Covering/Squeeze (${deltaOi.deltaOiPercent}% OI), vulnerable to sharp rejection`
			);
			waitGateReason ??= 'Kenaikan didorong Short Covering (bukan uang baru)';
		}

		if (divergence.type === 'HIDDEN_BULLISH') {
			reasons.push(`Hidden Bullish Divergence active (strong trend continuation confluence)`);
		} else if (divergence.type === 'REGULAR_BEARISH') {
			risks.push(`Regular Bearish Divergence present (momentum exhaustion warning)`);
			waitGateReason ??= 'Ada Regular Bearish Divergence berlawanan';
		}

		if (liquiditySweep.type === 'BULLISH_SFP') {
			reasons.push(
				`Bullish SFP detected: Liquidity swept and reclaimed at $${formatPrice(liquiditySweep.sweepLevel)}`
			);
		} else if (liquiditySweep.type === 'BEARISH_SFP') {
			risks.push(
				`Bearish SFP overhead: Upper wick rejection at $${formatPrice(liquiditySweep.sweepLevel)}`
			);
			hardBlockReason ??= 'Terdeteksi Bearish SFP (sweep atas gagal)';
		}
	} else if (setup.direction === 'SHORT') {
		if (deltaOi.type === 'SHORT_BUILDUP') {
			reasons.push(`Delta OI confirms Short Buildup (+${deltaOi.deltaOiPercent}% OI)`);
		} else if (deltaOi.type === 'LONG_LIQUIDATION') {
			risks.push(
				`Drop driven by Long Liquidation flush (${deltaOi.deltaOiPercent}% OI), watch for absorption bounce`
			);
			waitGateReason ??= 'Penurunan didorong Long Liquidation (rawan pantulan)';
		}

		if (divergence.type === 'HIDDEN_BEARISH') {
			reasons.push(`Hidden Bearish Divergence active (strong trend continuation confluence)`);
		} else if (divergence.type === 'REGULAR_BULLISH') {
			risks.push(`Regular Bullish Divergence present (downward momentum loss)`);
			waitGateReason ??= 'Ada Regular Bullish Divergence berlawanan';
		}

		if (liquiditySweep.type === 'BEARISH_SFP') {
			reasons.push(
				`Bearish SFP detected: High swept and rejected at $${formatPrice(liquiditySweep.sweepLevel)}`
			);
		} else if (liquiditySweep.type === 'BULLISH_SFP') {
			risks.push(
				`Bullish SFP below: Lower wick reclaimed at $${formatPrice(liquiditySweep.sweepLevel)}`
			);
			hardBlockReason ??= 'Terdeteksi Bullish SFP (sweep bawah ditolak)';
		}
	}

	if (!riskEval.isValid) {
		direction = 'NO_TRADE';
		risks.unshift(`Filter rejected: ${riskEval.rejectionReason}`);
	} else if (hardBlockReason) {
		direction = 'NO_TRADE';
		risks.unshift(`Filter rejected: ${hardBlockReason}`);
	} else if (waitGateReason) {
		direction = 'WAIT';
		risks.unshift(waitGateReason);
	} else if (scoreBreakdown.total < 70) {
		direction = 'WAIT';
		reasons.unshift('Setup forming but Quality Score below ideal threshold (70)');
	}

	return {
		id: crypto.randomUUID(),
		symbol,
		timeframe,
		direction,
		score: scoreBreakdown.total,
		scoreBreakdown,
		probability: riskEval.probability,
		expectancy: riskEval.expectedValue,
		entry: setup.entry,
		stopLoss: setup.stopLoss,
		takeProfit: setup.takeProfit,
		riskReward: setup.riskReward,
		strategy: setup.strategyName,
		regime: regime.regime,
		institutional,
		reasons,
		risks,
		createdAt: Date.now()
	};
}
