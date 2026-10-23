import { fetchAndCacheBybitKlines } from './bybit';
import { generateSignal } from '../signal/generator';
import type { Timeframe, Candle } from '../types/market';

export type BacktestParams = {
	symbol: string;
	timeframe: Timeframe;
	candleCount?: number;
	minScore?: number;
	minRiskReward?: number;
	maxHoldingBars?: number;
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
	pnlPercent: number;
	tradeNum: number;
};

export type BacktestResult = {
	symbol: string;
	timeframe: Timeframe;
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
		maxDrawdownPercent: number;
		expectancyR: number;
		avgHoldingBars: number;
	};
	equityCurve: EquityPoint[];
	trades: BacktestTrade[];
};

export async function runBacktest(params: BacktestParams): Promise<BacktestResult> {
	const {
		symbol = 'BTCUSDT',
		timeframe = '1h',
		candleCount = 500,
		minScore = 70,
		minRiskReward = 1.5,
		maxHoldingBars = 36
	} = params;

	// 1. Fetch historical candles
	const candles = await fetchAndCacheBybitKlines(symbol, timeframe, candleCount);
	if (!candles || candles.length < 60) {
		throw new Error(`Insufficient historical candles for ${symbol} ${timeframe} (got ${candles?.length || 0})`);
	}

	const trades: BacktestTrade[] = [];
	const equityCurve: EquityPoint[] = [];

	let currentEquityR = 0;
	let currentPnlPercent = 0;
	let peakEquityR = 0;
	let maxDrawdownR = 0;

	// Initial equity point
	equityCurve.push({
		timestamp: candles[0].timestamp,
		equityR: 0,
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

	// Walk forward starting from index 50 (ensuring sufficient warm-up data for indicators)
	for (let i = 50; i < candles.length; i++) {
		const currentCandle = candles[i];

		// Check if active position is open
		if (activeTrade) {
			const holdingBars = i - activeTrade.entryIndex;
			let isClosed = false;
			let status: 'WIN' | 'LOSS' | 'TIMEOUT' = 'TIMEOUT';
			let exitPrice = currentCandle.close;
			let rMultiple = 0;
			let pnlPercent = 0;

			if (activeTrade.direction === 'LONG') {
				// Stop Loss hit
				if (currentCandle.low <= activeTrade.stopLoss) {
					isClosed = true;
					status = 'LOSS';
					exitPrice = activeTrade.stopLoss;
					rMultiple = -1.0;
					pnlPercent = ((activeTrade.stopLoss - activeTrade.entryPrice) / activeTrade.entryPrice) * 100;
				}
				// Take Profit hit
				else if (currentCandle.high >= activeTrade.takeProfit) {
					isClosed = true;
					status = 'WIN';
					exitPrice = activeTrade.takeProfit;
					rMultiple = activeTrade.riskReward;
					pnlPercent = ((activeTrade.takeProfit - activeTrade.entryPrice) / activeTrade.entryPrice) * 100;
				}
				// Max holding timeout
				else if (holdingBars >= maxHoldingBars) {
					isClosed = true;
					exitPrice = currentCandle.close;
					const riskDist = activeTrade.entryPrice - activeTrade.stopLoss;
					rMultiple = riskDist > 0 ? (exitPrice - activeTrade.entryPrice) / riskDist : 0;
					status = rMultiple > 0 ? 'WIN' : 'LOSS';
					pnlPercent = ((exitPrice - activeTrade.entryPrice) / activeTrade.entryPrice) * 100;
				}
			} else {
				// SHORT
				// Stop Loss hit
				if (currentCandle.high >= activeTrade.stopLoss) {
					isClosed = true;
					status = 'LOSS';
					exitPrice = activeTrade.stopLoss;
					rMultiple = -1.0;
					pnlPercent = ((activeTrade.entryPrice - activeTrade.stopLoss) / activeTrade.entryPrice) * 100;
				}
				// Take Profit hit
				else if (currentCandle.low <= activeTrade.takeProfit) {
					isClosed = true;
					status = 'WIN';
					exitPrice = activeTrade.takeProfit;
					rMultiple = activeTrade.riskReward;
					pnlPercent = ((activeTrade.entryPrice - activeTrade.takeProfit) / activeTrade.entryPrice) * 100;
				}
				// Max holding timeout
				else if (holdingBars >= maxHoldingBars) {
					isClosed = true;
					exitPrice = currentCandle.close;
					const riskDist = activeTrade.stopLoss - activeTrade.entryPrice;
					rMultiple = riskDist > 0 ? (activeTrade.entryPrice - exitPrice) / riskDist : 0;
					status = rMultiple > 0 ? 'WIN' : 'LOSS';
					pnlPercent = ((activeTrade.entryPrice - exitPrice) / activeTrade.entryPrice) * 100;
				}
			}

			if (isClosed) {
				currentEquityR += rMultiple;
				currentPnlPercent += pnlPercent;

				// Track Drawdown
				if (currentEquityR > peakEquityR) {
					peakEquityR = currentEquityR;
				}
				const dd = peakEquityR - currentEquityR;
				if (dd > maxDrawdownR) {
					maxDrawdownR = dd;
				}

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
					status,
					score: activeTrade.score,
					strategy: activeTrade.strategy
				};

				trades.push(completedTrade);

				equityCurve.push({
					timestamp: currentCandle.timestamp,
					equityR: Number(currentEquityR.toFixed(2)),
					pnlPercent: Number(currentPnlPercent.toFixed(2)),
					tradeNum: completedTrade.tradeNum
				});

				activeTrade = null;
			}
		}

		// Look for new setup if flat (not in position)
		if (!activeTrade) {
			const historicalSlice = candles.slice(0, i + 1);
			const signal = generateSignal({
				symbol,
				timeframe,
				candles: historicalSlice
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

	// Calculate summary metrics
	const totalTrades = trades.length;
	const wins = trades.filter((t) => t.status === 'WIN').length;
	const losses = trades.filter((t) => t.status === 'LOSS').length;
	const timeouts = trades.filter((t) => t.status === 'TIMEOUT').length;
	const winRate = totalTrades > 0 ? Number(((wins / totalTrades) * 100).toFixed(1)) : 0;

	const grossWins = trades.filter((t) => t.rMultiple > 0).reduce((acc, t) => acc + t.rMultiple, 0);
	const grossLosses = Math.abs(trades.filter((t) => t.rMultiple < 0).reduce((acc, t) => acc + t.rMultiple, 0));
	const profitFactor = grossLosses > 0 ? Number((grossWins / grossLosses).toFixed(2)) : grossWins > 0 ? 99.9 : 0;

	const totalR = Number(currentEquityR.toFixed(2));
	const expectancyR = totalTrades > 0 ? Number((totalR / totalTrades).toFixed(2)) : 0;
	const avgHoldingBars = totalTrades > 0 ? Math.round(trades.reduce((acc, t) => acc + t.holdingBars, 0) / totalTrades) : 0;

	return {
		symbol,
		timeframe,
		period: {
			start: candles[0].timestamp,
			end: candles[candles.length - 1].timestamp,
			totalCandles: candles.length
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
			maxDrawdownPercent: Number(((maxDrawdownR / (peakEquityR || 1)) * 100).toFixed(1)),
			expectancyR,
			avgHoldingBars
		},
		equityCurve,
		trades: trades.reverse() // Newest trades first for UI table display
	};
}
