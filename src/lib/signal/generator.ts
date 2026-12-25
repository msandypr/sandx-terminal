import type {
	Candle,
	DerivativesData,
	InstitutionalAlpha,
	KeyPriceLevels,
	Timeframe
} from '../types/market';
import type { Signal, SignalDirection } from '../types/signal';
import {
	computeIndicators,
	detectRsiDivergence,
	detectLiquiditySweep,
	findOrderBlocks,
	getNearestUnmitigatedFvg
} from '../indicators';
import { computeIctBias } from '../analysis/ict';
import { deriveLevelsFromCandles } from '../analysis/levels';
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
	levels?: KeyPriceLevels | null;
	btcBias?: 'BULLISH' | 'BEARISH' | 'NEUTRAL' | null;
	liveCandleOpen?: boolean;
	hasDerivatives?: boolean;
};

/**
 * Generate comprehensive Signal for a symbol and timeframe with institutional alpha.
 * When liveCandleOpen is true, indicators and triggers run on closed candles to prevent
 * repainting and partial-volume false WAIT signals.
 */
export function generateSignal(options: SignalGenerationOptions): Signal {
	const {
		symbol,
		timeframe,
		candles,
		derivatives,
		htfCandles,
		oiHistory = [],
		levels: providedLevels = null,
		btcBias = null,
		liveCandleOpen = false,
		hasDerivatives
	} = options;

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

	const livePrice = candles[candles.length - 1].close;
	const analysisCandles = liveCandleOpen && candles.length >= 32 ? candles.slice(0, -1) : candles;

	const indicators = computeIndicators(analysisCandles);
	const regime = detectMarketRegime(analysisCandles, indicators);
	const levels = providedLevels ?? deriveLevelsFromCandles(analysisCandles);

	const divergence = detectRsiDivergence(
		analysisCandles,
		indicators.rsiSeries,
		indicators.structure.swingHighs,
		indicators.structure.swingLows
	);

	const liquiditySweep = detectLiquiditySweep(
		analysisCandles,
		indicators.structure.swingHighs,
		indicators.structure.swingLows,
		levels
	);

	const nearestFvg = getNearestUnmitigatedFvg(analysisCandles);
	const orderBlocks = findOrderBlocks(analysisCandles, 120);
	const ictBias = computeIctBias(analysisCandles, indicators.structure, levels);
	const session = detectTradingSession(analysisCandles[analysisCandles.length - 1].timestamp);
	const deltaOi = calculateDeltaOi(oiHistory, analysisCandles);

	const institutional: InstitutionalAlpha = {
		deltaOi,
		divergence,
		liquiditySweep,
		nearestFvg,
		session
	};

	let htfBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
	if (htfCandles && htfCandles.length >= 30) {
		const htfIndicators = computeIndicators(htfCandles);
		const htfRegime = detectMarketRegime(htfCandles, htfIndicators);
		if (htfRegime.regime === 'TRENDING_BULL') htfBias = 'BULLISH';
		else if (htfRegime.regime === 'TRENDING_BEAR') htfBias = 'BEARISH';
	}

	const setup = evaluateStrategies(analysisCandles, indicators, regime, derivatives, {
		levels,
		ictBias,
		orderBlocks,
		liquiditySweep,
		nearestFvg,
		divergence
	});

	if (!setup) {
		const defaultDirection =
			regime.regime === 'TRENDING_BULL'
				? 'LONG'
				: regime.regime === 'TRENDING_BEAR'
					? 'SHORT'
					: 'LONG';
		const scoreBreakdown = calculateSignalScore(
			defaultDirection,
			analysisCandles,
			indicators,
			regime,
			derivatives,
			htfBias,
			institutional,
			ictBias,
			orderBlocks,
			hasDerivatives
		);

		const waitReasons = [
			`Regime: ${regime.description}`,
			`Struktur: ${indicators.structure.structureLabel}`,
			'Menunggu konfirmasi pullback, breakout, atau sweep likuiditas pada candle tutup'
		];

		if (deltaOi.type === 'LONG_BUILDUP') {
			waitReasons.push(`Delta OI menunjukkan Long Buildup (+${deltaOi.deltaOiPercent}% OI)`);
		} else if (deltaOi.type === 'SHORT_BUILDUP') {
			waitReasons.push(`Delta OI menunjukkan Short Buildup (+${deltaOi.deltaOiPercent}% OI)`);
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
			entry: livePrice,
			stopLoss: 0,
			takeProfit: 0,
			riskReward: 0,
			strategy: 'Scanning for setup',
			regime: regime.regime,
			institutional,
			reasons: waitReasons,
			risks: ['Belum ada trigger candle probabilitas tinggi pada bar terakhir'],
			createdAt: Date.now()
		};
	}

	const isSweepReversal =
		setup.strategyName === 'Liquidity Sweep Reversal' ||
		setup.strategyName === 'Liquidity Sweep Rejection';

	// Allow SFP reversal setups to counter-trade an overextended HTF when aligned with a real sweep.
	const htfConflict =
		!isSweepReversal &&
		((setup.direction === 'LONG' && htfBias === 'BEARISH') ||
			(setup.direction === 'SHORT' && htfBias === 'BULLISH'));

	const rawScoreBreakdown = calculateSignalScore(
		setup.direction,
		analysisCandles,
		indicators,
		regime,
		derivatives,
		htfBias,
		institutional,
		ictBias,
		orderBlocks,
		hasDerivatives
	);

	let adjustedTotal = rawScoreBreakdown.total;
	const reasons = [...setup.reasons];
	const risks = [...setup.risks];
	let hardBlockReason: string | null = null;
	let waitGateReason: string | null = null;

	// BTC Market Beta Gate for altcoins
	if (btcBias && btcBias !== 'NEUTRAL') {
		const btcConflicts =
			(setup.direction === 'LONG' && btcBias === 'BEARISH') ||
			(setup.direction === 'SHORT' && btcBias === 'BULLISH');
		if (btcConflicts) {
			if ((indicators.latest.rvol ?? 0) < 1.8) {
				adjustedTotal = Math.max(0, adjustedTotal - 8);
				risks.push(`Berlawanan arah dengan tren BTC (${btcBias}), skor dikurangi 8 poin`);
			} else {
				risks.push(`Berlawanan dengan tren BTC (${btcBias}), tapi didukung volume relatif tinggi`);
			}
		} else {
			reasons.push(`Selaras dengan bias BTC (${btcBias})`);
		}
	}

	const scoreBreakdown = { ...rawScoreBreakdown, total: adjustedTotal };
	const riskEval = evaluateRiskAndNoTrade(setup, scoreBreakdown, htfConflict);

	let direction: SignalDirection = setup.direction;

	const slDistPct =
		setup.entry > 0 ? (Math.abs(setup.entry - setup.stopLoss) / setup.entry) * 100 : 0;
	if (slDistPct < 0.35) {
		hardBlockReason = `Stop Loss terlalu rapat (${slDistPct.toFixed(2)}%), rawan tersapu noise wick`;
	}

	// Guard against chasing or acting on an already invalidated closed-candle setup in live mode.
	if (liveCandleOpen) {
		const atr = indicators.latest.atr ?? setup.entry * 0.01;
		if (setup.direction === 'LONG' && livePrice <= setup.stopLoss) {
			hardBlockReason ??= 'Harga live sudah menembus Stop Loss setup candle sebelumnya';
		} else if (setup.direction === 'SHORT' && livePrice >= setup.stopLoss) {
			hardBlockReason ??= 'Harga live sudah menembus Stop Loss setup candle sebelumnya';
		} else if (Math.abs(livePrice - setup.entry) > atr * 1.1) {
			waitGateReason ??= `Harga live sudah menjauh dari entry (>$${formatPrice(atr * 1.1)}), tunggu retest`;
		}
	}

	if (indicators.latest.rvol !== null && indicators.latest.rvol < 0.7) {
		waitGateReason ??= `Volume candle tutup sepi (RVol ${indicators.latest.rvol}x < 0.7x), tunggu partisipasi pasar`;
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

	if (setup.direction === 'LONG') {
		if (deltaOi.type === 'LONG_BUILDUP') {
			reasons.push(`Delta OI mengonfirmasi Long Buildup (+${deltaOi.deltaOiPercent}% OI)`);
		} else if (deltaOi.type === 'SHORT_COVERING') {
			risks.push(
				`Kenaikan didorong Short Covering (${deltaOi.deltaOiPercent}% OI), rawan penolakan cepat`
			);
			waitGateReason ??= 'Kenaikan didorong Short Covering (bukan uang baru)';
		}

		if (divergence.type === 'HIDDEN_BULLISH') {
			reasons.push('Hidden Bullish Divergence aktif (konfluensi kelanjutan tren)');
		} else if (divergence.type === 'REGULAR_BEARISH') {
			risks.push('Regular Bearish Divergence terdeteksi (momentum melemah)');
			waitGateReason ??= 'Ada Regular Bearish Divergence berlawanan';
		}

		if (liquiditySweep.type === 'BULLISH_SFP') {
			reasons.push(
				`Bullish SFP: likuiditas disapu dan direclaim di $${formatPrice(liquiditySweep.sweepLevel)}`
			);
		} else if (liquiditySweep.type === 'BEARISH_SFP') {
			risks.push(
				`Bearish SFP di atas harga: penolakan wick di $${formatPrice(liquiditySweep.sweepLevel)}`
			);
			hardBlockReason ??= 'Terdeteksi Bearish SFP (sweep atas gagal)';
		}
	} else if (setup.direction === 'SHORT') {
		if (deltaOi.type === 'SHORT_BUILDUP') {
			reasons.push(`Delta OI mengonfirmasi Short Buildup (+${deltaOi.deltaOiPercent}% OI)`);
		} else if (deltaOi.type === 'LONG_LIQUIDATION') {
			risks.push(
				`Penurunan didorong Long Liquidation (${deltaOi.deltaOiPercent}% OI), rawan pantulan`
			);
			waitGateReason ??= 'Penurunan didorong Long Liquidation (rawan pantulan)';
		}

		if (divergence.type === 'HIDDEN_BEARISH') {
			reasons.push('Hidden Bearish Divergence aktif (konfluensi kelanjutan turun)');
		} else if (divergence.type === 'REGULAR_BULLISH') {
			risks.push('Regular Bullish Divergence terdeteksi (tekanan jual melemah)');
			waitGateReason ??= 'Ada Regular Bullish Divergence berlawanan';
		}

		if (liquiditySweep.type === 'BEARISH_SFP') {
			reasons.push(
				`Bearish SFP: high disapu dan ditolak di $${formatPrice(liquiditySweep.sweepLevel)}`
			);
		} else if (liquiditySweep.type === 'BULLISH_SFP') {
			risks.push(
				`Bullish SFP di bawah harga: wick reclaim di $${formatPrice(liquiditySweep.sweepLevel)}`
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
		reasons.unshift('Setup terbentuk namun skor kualitas di bawah ambang ideal (70)');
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
