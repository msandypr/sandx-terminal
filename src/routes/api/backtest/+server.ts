import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { runBacktest } from '$lib/server/backtest';
import { DEFAULT_EXCHANGE, isValidSymbol, parseExchange, parseTimeframe } from '$lib/types/market';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = (url.searchParams.get('symbol') || 'BTCUSDT').toUpperCase();
	if (!isValidSymbol(symbol)) {
		return json({ success: false, error: 'Invalid symbol parameter' }, { status: 400 });
	}

	const timeframe = parseTimeframe(url.searchParams.get('timeframe'), '1h');
	if (!timeframe) {
		return json({ success: false, error: 'Invalid timeframe parameter' }, { status: 400 });
	}

	const exchange = parseExchange(url.searchParams.get('exchange'), DEFAULT_EXCHANGE);
	if (!exchange) {
		return json({ success: false, error: 'Invalid exchange parameter' }, { status: 400 });
	}

	const rawCandles = parseInt(url.searchParams.get('candles') || '500', 10);
	const rawScore = parseInt(url.searchParams.get('minScore') || '70', 10);
	const rawRr = parseFloat(url.searchParams.get('minRr') || '1.5');
	const rawMaxHold = parseInt(url.searchParams.get('maxHold') || '36', 10);
	const rawFee = parseFloat(url.searchParams.get('feePct') || '0.08');

	const candleCount = Math.min(Math.max(Number.isNaN(rawCandles) ? 500 : rawCandles, 100), 1000);
	const minScore = Math.min(Math.max(Number.isNaN(rawScore) ? 70 : rawScore, 50), 95);
	const minRiskReward = Math.min(Math.max(Number.isNaN(rawRr) ? 1.5 : rawRr, 1.0), 4.0);
	const maxHoldingBars = Math.min(Math.max(Number.isNaN(rawMaxHold) ? 36 : rawMaxHold, 6), 120);
	const feeRatePercent = Math.min(Math.max(Number.isNaN(rawFee) ? 0.08 : rawFee, 0), 0.5);

	try {
		const result = await runBacktest({
			symbol,
			timeframe,
			exchange,
			candleCount,
			minScore,
			minRiskReward,
			maxHoldingBars,
			feeRatePercent
		});

		return json({
			success: true,
			data: result
		});
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Failed to execute backtest simulation';
		console.error('[Backtest API Error]:', err);
		return json({ success: false, error: message }, { status: 500 });
	}
};
