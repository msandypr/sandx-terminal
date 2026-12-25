import { fetchAndCacheKlines, resolveWorkingExchange } from './exchange';
import { generateSignal } from '../signal/generator';
import { resampleHtfCandles } from '../analysis/htf';
import { deriveLevelsFromCandles } from '../analysis/levels';
import { DEFAULT_EXCHANGE, EXCHANGE_META, type ExchangeId, type Timeframe } from '../types/market';

const WARMUP_BARS = 220; // Ensures EMA 200 and 4x HTF (30+ bars) are valid from the first tested candle.
const LOSS_COOLDOWN_BARS = 3;

export type BacktestParams = {
	symbol: string;
	timeframe: Timeframe;
	exchange?: ExchangeId;
	candleCount?: number;
	minScore?: number;
	minRiskReward?: number;
	maxHoldingBars?: number;
	feeRatePercent?: number; // Round-trip fee + slippage in percent (e.g. 0.08 = 0.08%)
};

export type BacktestTrade = {
	id: string;
	tradeNum: number;
	entryTime: number;
	exitTime: number;
	direction: 'LONG' | 'SHORT';
	entryPrice: number;
	exitPrice: number;
	stopLoss: number;
	takeProfit: number;
	riskReward: number;
	rMultiple: number;
	pnlPercent: number;
	holdingBars: number;
	status: 'WIN' | 'LOSS' | 'TIMEOUT';
	score: number;
	strategy: string;
};

export type EquityPoint = {
	timestamp: number;
	equityR: number;
	drawdownR: number;
	pnlPercent: number;
	tradeNum: number;
	status?: 'WIN' | 'LOSS' | 'TIMEOUT';
};

export type BreakdownStats = {
	label: string;
	trades: number;
	wins: number;
	winRate: number;
	totalR: number;
};

export type BacktestResult = {
	symbol: string;
	timeframe: Timeframe;
	exchange: ExchangeId;
	fallbackFrom: ExchangeId | null;
	feeRatePercent: number;
	maxHoldingBars: number;
	minRiskReward: number;
	warmupBars: number;
	period: {
		start: number;
		end: number;
		totalCandles: number;
	};
	summary: {
		totalTrades: number;
		wins: number;
		losses: number;
		timeouts: number;
		winRate: number;
		profitFactor: number;
		totalR: number;
		maxDrawdownR: number;
		expectancyR: number;
		avgWinR: number;
		avgLossR: number;
		maxConsecutiveLosses: number;
		avgHoldingBars: number;
		buyHoldReturnPercent: number;
	};
	byDirection: BreakdownStats[];
	byStrategy: BreakdownStats[];
	equityCurve: EquityPoint[];
	trades: BacktestTrade[];
};

function summarizeGroup(label: string, group: BacktestTrade[]): BreakdownStats {
	const wins = group.filter((t) => t.rMultiple > 0).length;
	const totalR = Number(group.reduce((acc, t) => acc + t.rMultiple, 0).toFixed(2));
	return {
		label,
		trades: group.length,
		wins,
		winRate: group.length > 0 ? Number(((wins / group.length) * 100).toFixed(1)) : 0,
		totalR
	};
}

export async function runBacktest(params: BacktestParams): Promise<BacktestResult> {
	const {
		symbol = 'BTCUSDT',
		timeframe = '1h',
		exchange: requestedExchange = DEFAULT_EXCHANGE,
		candleCount = 500,
		minScore = 70,
		minRiskReward = 1.5,
		maxHoldingBars = 36,
		feeRatePercent = 0.08
	} = params;

	const exchange = await resolveWorkingExchange(symbol, timeframe, requestedExchange);
	const fallbackFrom = exchange !== requestedExchange ? requestedExchange : null;
	const feeRate = Math.max(0, feeRatePercent) / 100;

	// Fetch test window plus warm-up history when supported by the exchange limit (1000 max per call).
	const fetchLimit = Math.min(1000, candleCount + WARMUP_BARS);
	let allCandles = await fetchAndCacheKlines(symbol, timeframe, fetchLimit, exchange);

	if (allCandles.length < candleCount + WARMUP_BARS && allCandles.length > 0) {
		const extraNeeded = candleCount + WARMUP_BARS - allCandles.length;
		const older = await fetchAndCacheKlines(
			symbol,
			timeframe,
			Math.min(500, extraNeeded),
			exchange,
			allCandles[0].timestamp
		).catch(() => []);
		if (older.length > 0) {
			const seen = new Set(allCandles.map((c) => c.timestamp));
			const dedupOlder = older.filter((c) => !seen.has(c.timestamp));
			allCandles = [...dedupOlder, ...allCandles].sort((a, b) => a.timestamp - b.timestamp);
		}
	}

	if (!allCandles || allCandles.length < 60) {
		throw new Error(
			`Insufficient historical candles for ${symbol} ${timeframe} (got ${allCandles?.length || 0})`
		);
	}

	const startIndex = Math.max(50, allCandles.length - candleCount);
	const testedCandles = allCandles.slice(startIndex);
	const warmupUsed = startIndex;

	const trades: BacktestTrade[] = [];
	const equityCurve: EquityPoint[] = [];

	let currentEquityR = 0;
	let currentPnlPercent = 0;
	let peakEquityR = 0;
	let maxDrawdownR = 0;
	let cooldownUntilIndex = -1;
	let currentLossStreak = 0;
	let maxConsecutiveLosses = 0;

	equityCurve.push({
		timestamp: testedCandles[0].timestamp,
		equityR: 0,
		drawdownR: 0,
		pnlPercent: 0,
		tradeNum: 0
	});

	let activeTrade: {
		id: string;
		tradeNum: number;
		entryIndex: number;
		entryTime: number;
		direction: 'LONG' | 'SHORT';
		entryPrice: number;
		stopLoss: number;
		takeProfit: number;
		riskReward: number;
		score: number;
		strategy: string;
	} | null = null;

	for (let i = startIndex; i < allCandles.length; i++) {
		const currentCandle = allCandles[i];

		if (activeTrade) {
			const holdingBars = i - activeTrade.entryIndex;
			let isClosed = false;
			let exitReason: 'WIN' | 'LOSS' | 'TIMEOUT' = 'TIMEOUT';
			let exitPrice = currentCandle.close;
			let rMultiple = 0;
			let pnlPercent = 0;

			if (activeTrade.direction === 'LONG') {
				if (currentCandle.low <= activeTrade.stopLoss) {
					isClosed = true;
					exitReason = 'LOSS';
					exitPrice = activeTrade.stopLoss;
					rMultiple = -1.0;
					pnlPercent =
						((activeTrade.stopLoss - activeTrade.entryPrice) / activeTrade.entryPrice) * 100;
				} else if (currentCandle.high >= activeTrade.takeProfit) {
					isClosed = true;
					exitReason = 'WIN';
					exitPrice = activeTrade.takeProfit;
					rMultiple = activeTrade.riskReward;
					pnlPercent =
						((activeTrade.takeProfit - activeTrade.entryPrice) / activeTrade.entryPrice) * 100;
				} else if (holdingBars >= maxHoldingBars) {
					isClosed = true;
					exitReason = 'TIMEOUT';
					exitPrice = currentCandle.close;
					const riskDist = activeTrade.entryPrice - activeTrade.stopLoss;
					rMultiple = riskDist > 0 ? (exitPrice - activeTrade.entryPrice) / riskDist : 0;
					pnlPercent = ((exitPrice - activeTrade.entryPrice) / activeTrade.entryPrice) * 100;
				}
			} else {
				if (currentCandle.high >= activeTrade.stopLoss) {
					isClosed = true;
					exitReason = 'LOSS';
					exitPrice = activeTrade.stopLoss;
					rMultiple = -1.0;
					pnlPercent =
						((activeTrade.entryPrice - activeTrade.stopLoss) / activeTrade.entryPrice) * 100;
				} else if (currentCandle.low <= activeTrade.takeProfit) {
					isClosed = true;
					exitReason = 'WIN';
					exitPrice = activeTrade.takeProfit;
					rMultiple = activeTrade.riskReward;
					pnlPercent =
						((activeTrade.entryPrice - activeTrade.takeProfit) / activeTrade.entryPrice) * 100;
				} else if (holdingBars >= maxHoldingBars) {
					isClosed = true;
					exitReason = 'TIMEOUT';
					exitPrice = currentCandle.close;
					const riskDist = activeTrade.stopLoss - activeTrade.entryPrice;
					rMultiple = riskDist > 0 ? (activeTrade.entryPrice - exitPrice) / riskDist : 0;
					pnlPercent = ((activeTrade.entryPrice - exitPrice) / activeTrade.entryPrice) * 100;
				}
			}

			if (isClosed) {
				const riskDist = Math.abs(activeTrade.entryPrice - activeTrade.stopLoss);
				const riskPct = activeTrade.entryPrice > 0 ? riskDist / activeTrade.entryPrice : 0.01;
				const feeR = riskPct > 0 ? feeRate / riskPct : 0;
				rMultiple -= feeR;
				pnlPercent -= feeRate * 100;

				if (rMultiple < 0) {
					cooldownUntilIndex = i + LOSS_COOLDOWN_BARS;
					currentLossStreak += 1;
					if (currentLossStreak > maxConsecutiveLosses) maxConsecutiveLosses = currentLossStreak;
				} else {
					currentLossStreak = 0;
				}

				currentEquityR += rMultiple;
				currentPnlPercent += pnlPercent;

				if (currentEquityR > peakEquityR) peakEquityR = currentEquityR;
				const dd = peakEquityR - currentEquityR;
				if (dd > maxDrawdownR) maxDrawdownR = dd;

				const completedTrade: BacktestTrade = {
					id: activeTrade.id,
					tradeNum: activeTrade.tradeNum,
					entryTime: activeTrade.entryTime,
					exitTime: currentCandle.timestamp,
					direction: activeTrade.direction,
					entryPrice: Number(activeTrade.entryPrice.toFixed(4)),
					exitPrice: Number(exitPrice.toFixed(4)),
					stopLoss: Number(activeTrade.stopLoss.toFixed(4)),
					takeProfit: Number(activeTrade.takeProfit.toFixed(4)),
					riskReward: activeTrade.riskReward,
					rMultiple: Number(rMultiple.toFixed(2)),
					pnlPercent: Number(pnlPercent.toFixed(2)),
					holdingBars,
					status: exitReason,
					score: activeTrade.score,
					strategy: activeTrade.strategy
				};

				trades.push(completedTrade);

				equityCurve.push({
					timestamp: currentCandle.timestamp,
					equityR: Number(currentEquityR.toFixed(2)),
					drawdownR: Number((-dd).toFixed(2)),
					pnlPercent: Number(currentPnlPercent.toFixed(2)),
					tradeNum: completedTrade.tradeNum,
					status: exitReason
				});

				activeTrade = null;
			}
		}

		if (!activeTrade && i >= cooldownUntilIndex) {
			// Window last 320 bars for speed while preserving full EMA 200 and 4x HTF context.
			const sliceStart = Math.max(0, i + 1 - 320);
			const historicalSlice = allCandles.slice(sliceStart, i + 1);
			const htfCandles = resampleHtfCandles(historicalSlice, 4);
			const levels = deriveLevelsFromCandles(historicalSlice);
			const signal = generateSignal({
				symbol,
				timeframe,
				candles: historicalSlice,
				htfCandles: htfCandles.length >= 30 ? htfCandles : null,
				levels,
				liveCandleOpen: false,
				hasDerivatives: EXCHANGE_META[exchange].hasDerivatives
			});

			if (
				(signal.direction === 'LONG' || signal.direction === 'SHORT') &&
				signal.score >= minScore &&
				signal.riskReward >= minRiskReward &&
				signal.entry > 0 &&
				signal.stopLoss > 0 &&
				signal.takeProfit > 0
			) {
				activeTrade = {
					id: crypto.randomUUID(),
					tradeNum: trades.length + 1,
					entryIndex: i,
					entryTime: currentCandle.timestamp,
					direction: signal.direction,
					entryPrice: currentCandle.close,
					stopLoss: signal.stopLoss,
					takeProfit: signal.takeProfit,
					riskReward: signal.riskReward,
					score: signal.score,
					strategy: signal.strategy
				};
			}
		}
	}

	const totalTrades = trades.length;
	const positiveTrades = trades.filter((t) => t.rMultiple > 0);
	const negativeTrades = trades.filter((t) => t.rMultiple < 0);
	const wins = trades.filter((t) => t.status === 'WIN').length;
	const losses = trades.filter((t) => t.status === 'LOSS').length;
	const timeouts = trades.filter((t) => t.status === 'TIMEOUT').length;
	const winRate =
		totalTrades > 0 ? Number(((positiveTrades.length / totalTrades) * 100).toFixed(1)) : 0;

	const grossWins = positiveTrades.reduce((acc, t) => acc + t.rMultiple, 0);
	const grossLosses = Math.abs(negativeTrades.reduce((acc, t) => acc + t.rMultiple, 0));
	const profitFactor =
		grossLosses > 0 ? Number((grossWins / grossLosses).toFixed(2)) : grossWins > 0 ? 99.9 : 0;

	const avgWinR =
		positiveTrades.length > 0 ? Number((grossWins / positiveTrades.length).toFixed(2)) : 0;
	const avgLossR =
		negativeTrades.length > 0 ? Number((-grossLosses / negativeTrades.length).toFixed(2)) : 0;

	const totalR = Number(currentEquityR.toFixed(2));
	const expectancyR = totalTrades > 0 ? Number((totalR / totalTrades).toFixed(2)) : 0;
	const avgHoldingBars =
		totalTrades > 0
			? Math.round(trades.reduce((acc, t) => acc + t.holdingBars, 0) / totalTrades)
			: 0;

	const firstClose = testedCandles[0].close;
	const lastClose = testedCandles[testedCandles.length - 1].close;
	const buyHoldReturnPercent =
		firstClose > 0 ? Number((((lastClose - firstClose) / firstClose) * 100).toFixed(2)) : 0;

	const byDirection: BreakdownStats[] = [
		summarizeGroup(
			'LONG',
			trades.filter((t) => t.direction === 'LONG')
		),
		summarizeGroup(
			'SHORT',
			trades.filter((t) => t.direction === 'SHORT')
		)
	];

	const strategyNames = Array.from(new Set(trades.map((t) => t.strategy)));
	const byStrategy: BreakdownStats[] = strategyNames.map((name) =>
		summarizeGroup(
			name,
			trades.filter((t) => t.strategy === name)
		)
	);

	return {
		symbol,
		timeframe,
		exchange,
		fallbackFrom,
		feeRatePercent,
		maxHoldingBars,
		minRiskReward,
		warmupBars: warmupUsed,
		period: {
			start: testedCandles[0].timestamp,
			end: testedCandles[testedCandles.length - 1].timestamp,
			totalCandles: testedCandles.length
		},
		summary: {
			totalTrades,
			wins,
			losses,
			timeouts,
			winRate,
			profitFactor,
			totalR,
			maxDrawdownR: Number(maxDrawdownR.toFixed(2)),
			expectancyR,
			avgWinR,
			avgLossR,
			maxConsecutiveLosses,
			avgHoldingBars,
			buyHoldReturnPercent
		},
		byDirection,
		byStrategy,
		equityCurve,
		trades: trades.reverse()
	};
}
