import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { runBacktest } from '$lib/server/backtest';
import type { Timeframe } from '$lib/types/market';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = (url.searchParams.get('symbol') || 'BTCUSDT').toUpperCase();
	const timeframe = (url.searchParams.get('timeframe') as Timeframe) || '1h';
	const candleCount = Math.min(Math.max(parseInt(url.searchParams.get('candles') || '500', 10), 100), 1000);
	const minScore = Math.min(Math.max(parseInt(url.searchParams.get('minScore') || '70', 10), 50), 95);
	const minRiskReward = Math.max(parseFloat(url.searchParams.get('minRr') || '1.5'), 1.0);

	try {
		const result = await runBacktest({
			symbol,
			timeframe,
			candleCount,
			minScore,
			minRiskReward
		});

		return json({
			success: true,
			data: result
		});
	} catch (err: any) {
		console.error('[Backtest API Error]:', err);
		return json(
			{
				success: false,
				error: err?.message || 'Failed to execute backtest simulation'
			},
			{ status: 500 }
		);
	}
};
