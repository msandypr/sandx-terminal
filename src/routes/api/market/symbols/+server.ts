import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { parseExchange, type ExchangeId } from '$lib/types/market';

export type MarketSymbolSummary = {
	symbol: string;
	baseCoin: string;
	price: number;
	priceChangePercent24h: number;
	turnover24h: number;
};

type BybitSymbolTickerRaw = {
	symbol?: string;
	lastPrice?: string;
	turnover24h?: string;
	price24hPcnt?: string;
};

type BinanceTicker24hRaw = {
	symbol?: string;
	lastPrice?: string;
	quoteVolume?: string;
	priceChangePercent?: string;
};

const symbolCache: Partial<Record<ExchangeId, { ts: number; list: MarketSymbolSummary[] }>> = {};
const CACHE_TTL_MS = 60 * 1000;

async function fetchExchangeSymbols(exchange: ExchangeId): Promise<MarketSymbolSummary[]> {
	if (exchange === 'bybit_perp') {
		const res = await fetch('https://api.bybit.com/v5/market/tickers?category=linear');
		if (!res.ok) throw new Error(`Bybit tickers error ${res.status}`);
		const data = await res.json();
		if (data.retCode !== 0 || !Array.isArray(data.result?.list)) {
			throw new Error(`Bybit tickers error: ${data.retMsg}`);
		}
		return (data.result.list as BybitSymbolTickerRaw[])
			.filter(
				(item) =>
					item.symbol && item.symbol.endsWith('USDT') && parseFloat(item.lastPrice || '0') > 0
			)
			.map((item) => {
				const symbol = item.symbol as string;
				return {
					symbol,
					baseCoin: symbol.replace('USDT', ''),
					price: parseFloat(item.lastPrice || '0'),
					priceChangePercent24h: Number((parseFloat(item.price24hPcnt || '0') * 100).toFixed(2)),
					turnover24h: parseFloat(item.turnover24h || '0')
				};
			})
			.sort((a, b) => b.turnover24h - a.turnover24h);
	}

	const url =
		exchange === 'binance_spot'
			? 'https://api.binance.com/api/v3/ticker/24hr'
			: 'https://fapi.binance.com/fapi/v1/ticker/24hr';
	const res = await fetch(url);
	if (!res.ok) throw new Error(`Binance tickers error ${res.status}`);
	const list = (await res.json()) as BinanceTicker24hRaw[];
	if (!Array.isArray(list)) return [];

	return list
		.filter(
			(item) => item.symbol && item.symbol.endsWith('USDT') && parseFloat(item.lastPrice || '0') > 0
		)
		.map((item) => {
			const symbol = item.symbol as string;
			return {
				symbol,
				baseCoin: symbol.replace('USDT', ''),
				price: parseFloat(item.lastPrice || '0'),
				priceChangePercent24h: Number(parseFloat(item.priceChangePercent || '0').toFixed(2)),
				turnover24h: parseFloat(item.quoteVolume || '0')
			};
		})
		.sort((a, b) => b.turnover24h - a.turnover24h);
}

export const GET: RequestHandler = async ({ url }) => {
	const query = (url.searchParams.get('q') || '').trim().toUpperCase();
	const exchange = parseExchange(url.searchParams.get('exchange'), 'binance_perp');
	if (!exchange) {
		return json({ success: false, symbols: [], error: 'Invalid exchange' }, { status: 400 });
	}

	const now = Date.now();

	try {
		const cached = symbolCache[exchange];
		if (!cached || now - cached.ts > CACHE_TTL_MS) {
			const list = await fetchExchangeSymbols(exchange);
			symbolCache[exchange] = { ts: now, list };
		}

		let results = symbolCache[exchange]?.list ?? [];
		if (query) {
			results = results.filter(
				(item) => item.symbol.includes(query) || item.baseCoin.includes(query)
			);
		}

		return json({
			success: true,
			exchange,
			total: results.length,
			symbols: results.slice(0, 50)
		});
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Failed to fetch symbols';
		console.error('[Symbols API Error]:', err);
		return json({ success: false, symbols: [], error: message }, { status: 500 });
	}
};
