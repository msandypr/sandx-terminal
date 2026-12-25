import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { DEFAULT_EXCHANGE, parseExchange, type ExchangeId } from '$lib/types/market';
import { getFallbackExchanges } from '$lib/server/exchange';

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

type BingxTickerRaw = {
	symbol?: string;
	lastPrice?: string | number;
	quoteVolume?: string | number;
	volume?: string | number;
	priceChangePercent?: string | number;
};

const symbolCache: Partial<Record<ExchangeId, { ts: number; list: MarketSymbolSummary[] }>> = {};
const CACHE_TTL_MS = 60 * 1000;

async function fetchJson(url: string) {
	const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
	if (!res.ok) throw new Error(`API error ${res.status}`);
	return res.json();
}

async function fetchExchangeSymbols(exchange: ExchangeId): Promise<MarketSymbolSummary[]> {
	if (exchange === 'bybit_perp' || exchange === 'bybit_spot') {
		const category = exchange === 'bybit_spot' ? 'spot' : 'linear';
		const data = await fetchJson(`https://api.bybit.com/v5/market/tickers?category=${category}`);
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

	if (exchange === 'bingx_spot' || exchange === 'bingx_perp') {
		const url =
			exchange === 'bingx_spot'
				? 'https://open-api.bingx.com/openApi/spot/v1/ticker/24hr'
				: 'https://open-api.bingx.com/openApi/swap/v2/quote/ticker';
		const data = await fetchJson(url);
		const list = (data.data || []) as BingxTickerRaw[];
		if (!Array.isArray(list)) return [];
		return list
			.filter(
				(item) =>
					item.symbol &&
					String(item.symbol).endsWith('-USDT') &&
					parseFloat(String(item.lastPrice || '0')) > 0
			)
			.map((item) => {
				const symbol = String(item.symbol).replace('-', '');
				const pctRaw = String(item.priceChangePercent || '0').replace('%', '');
				return {
					symbol,
					baseCoin: symbol.replace('USDT', ''),
					price: parseFloat(String(item.lastPrice || '0')),
					priceChangePercent24h: Number((parseFloat(pctRaw) || 0).toFixed(2)),
					turnover24h: parseFloat(String(item.quoteVolume ?? item.volume ?? '0'))
				};
			})
			.sort((a, b) => b.turnover24h - a.turnover24h);
	}

	let list: BinanceTicker24hRaw[];
	if (exchange === 'binance_spot') {
		try {
			list = (await fetchJson(
				'https://api.binance.com/api/v3/ticker/24hr'
			)) as BinanceTicker24hRaw[];
		} catch {
			list = (await fetchJson(
				'https://data-api.binance.vision/api/v3/ticker/24hr'
			)) as BinanceTicker24hRaw[];
		}
	} else {
		list = (await fetchJson(
			'https://fapi.binance.com/fapi/v1/ticker/24hr'
		)) as BinanceTicker24hRaw[];
	}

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
	const rawLimit = parseInt(url.searchParams.get('limit') || '50', 10);
	const limit = Math.min(Math.max(Number.isNaN(rawLimit) ? 50 : rawLimit, 10), 500);
	const requested = parseExchange(url.searchParams.get('exchange'), DEFAULT_EXCHANGE);
	if (!requested) {
		return json({ success: false, symbols: [], error: 'Invalid exchange' }, { status: 400 });
	}

	const now = Date.now();
	let lastErr: unknown = null;

	for (const ex of getFallbackExchanges(requested)) {
		try {
			const cached = symbolCache[ex];
			if (!cached || now - cached.ts > CACHE_TTL_MS) {
				const list = await fetchExchangeSymbols(ex);
				symbolCache[ex] = { ts: now, list };
			}

			let results = symbolCache[ex]?.list ?? [];
			if (query) {
				results = results.filter(
					(item) => item.symbol.includes(query) || item.baseCoin.includes(query)
				);
			}

			return json({
				success: true,
				exchange: ex,
				fallbackFrom: ex !== requested ? requested : null,
				total: results.length,
				symbols: results.slice(0, limit)
			});
		} catch (err) {
			lastErr = err;
		}
	}

	const message = lastErr instanceof Error ? lastErr.message : 'Failed to fetch symbols';
	console.error('[Symbols API Error]:', lastErr);
	return json({ success: false, symbols: [], error: message }, { status: 500 });
};
