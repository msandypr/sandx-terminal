import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { fetchAndCacheKlines } from '$lib/server/exchange';
import { DEFAULT_EXCHANGE, isValidSymbol, parseExchange, parseTimeframe } from '$lib/types/market';

export const GET: RequestHandler = async ({ params, url }) => {
	const symbol = (params.symbol || 'BTCUSDT').toUpperCase();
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

	const rawEnd = url.searchParams.get('endTime');
	const endTime = rawEnd ? parseInt(rawEnd, 10) : undefined;
	if (rawEnd && (!Number.isFinite(endTime) || (endTime ?? 0) <= 0)) {
		return json({ success: false, error: 'Invalid endTime parameter' }, { status: 400 });
	}

	const rawLimit = parseInt(url.searchParams.get('limit') || '500', 10);
	const limit = Math.min(Math.max(Number.isNaN(rawLimit) ? 500 : rawLimit, 50), 1000);

	try {
		const candles = await fetchAndCacheKlines(symbol, timeframe, limit, exchange, endTime);
		return json({
			success: true,
			symbol,
			exchange,
			timeframe,
			candles,
			hasMore: candles.length >= Math.min(limit, 50)
		});
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Failed to load older candles';
		console.error(`[API /api/market/${symbol}/history Error]:`, err);
		return json({ success: false, error: message }, { status: 500 });
	}
};
