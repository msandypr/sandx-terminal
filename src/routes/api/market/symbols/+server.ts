import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

let cachedSymbols: any[] = [];
let lastCacheTime = 0;
const CACHE_TTL_MS = 60 * 1000; // 1 minute

export const GET: RequestHandler = async ({ url }) => {
	const query = (url.searchParams.get('q') || '').trim().toUpperCase();
	const now = Date.now();

	try {
		if (cachedSymbols.length === 0 || now - lastCacheTime > CACHE_TTL_MS) {
			const res = await fetch('https://api.bybit.com/v5/market/tickers?category=linear');
			if (res.ok) {
				const data = await res.json();
				if (data.retCode === 0 && Array.isArray(data.result?.list)) {
					cachedSymbols = data.result.list
						.filter((item: any) => item.symbol && item.symbol.endsWith('USDT'))
						.map((item: any) => {
							const lastPrice = parseFloat(item.lastPrice || '0');
							const turnover = parseFloat(item.turnover24h || '0');
							const change = parseFloat(item.price24hPcnt || '0') * 100;
							return {
								symbol: item.symbol,
								baseCoin: item.symbol.replace('USDT', ''),
								price: lastPrice,
								priceChangePercent24h: Number(change.toFixed(2)),
								turnover24h: turnover
							};
						})
						.sort((a: any, b: any) => b.turnover24h - a.turnover24h);

					lastCacheTime = now;
				}
			}
		}

		let results = cachedSymbols;
		if (query) {
			results = cachedSymbols.filter(
				(item) => item.symbol.includes(query) || item.baseCoin.includes(query)
			);
		}

		// Limit to top 50 matches for fast response
		return json({
			success: true,
			total: results.length,
			symbols: results.slice(0, 50)
		});
	} catch (err: any) {
		console.error('[Symbols API Error]:', err);
		return json({ success: false, symbols: [], error: err.message }, { status: 500 });
	}
};
