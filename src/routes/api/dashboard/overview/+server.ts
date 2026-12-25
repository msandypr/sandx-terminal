import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export type FearGreedSnapshot = {
	value: number;
	classification: string;
	timestamp: number;
};

export type NewsItem = {
	title: string;
	link: string;
	pubDate: number;
	source: string;
};

export type GlobalMarketStats = {
	totalMarketCap: number;
	totalVolume24h: number;
	btcDominance: number;
	ethDominance: number;
	marketCapChange24h: number;
};

export type HeatmapCoin = {
	id: string;
	symbol: string;
	name: string;
	image: string;
	price: number;
	marketCap: number;
	volume24h: number;
	change1h: number;
	change24h: number;
	change7d: number;
};

type OverviewPayload = {
	fearGreed: FearGreedSnapshot | null;
	news: NewsItem[];
	globalStats: GlobalMarketStats | null;
	heatmapCoins: HeatmapCoin[];
	updatedAt: number;
};

const CACHE_TTL_MS = 3 * 60 * 1000;
let cached: OverviewPayload | null = null;

function decodeXmlEntities(raw: string): string {
	return raw
		.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#39;|&apos;/g, "'")
		.replace(/&#(\d+);/g, (_, code) => {
			const num = Number(code);
			return Number.isFinite(num) && num > 0 && num < 0x110000 ? String.fromCodePoint(num) : '';
		})
		.replace(/<[^>]*>/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

function isSafeHttpUrl(raw: string): boolean {
	try {
		const parsed = new URL(raw);
		return parsed.protocol === 'https:' || parsed.protocol === 'http:';
	} catch {
		return false;
	}
}

function parseRssItems(xml: string, source: string, limit: number = 6): NewsItem[] {
	const items: NewsItem[] = [];
	const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
	let match: RegExpExecArray | null;

	while ((match = itemRegex.exec(xml)) !== null && items.length < limit) {
		const block = match[1];
		const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
		const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
		const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);

		const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : '';
		const link = linkMatch ? decodeXmlEntities(linkMatch[1]) : '';
		const parsedDate = dateMatch ? Date.parse(decodeXmlEntities(dateMatch[1])) : Date.now();

		if (title && link && isSafeHttpUrl(link)) {
			items.push({
				title,
				link,
				pubDate: Number.isFinite(parsedDate) ? parsedDate : Date.now(),
				source
			});
		}
	}

	return items;
}

async function fetchFearGreed(): Promise<FearGreedSnapshot | null> {
	try {
		const res = await fetch('https://api.alternative.me/fng/?limit=1', {
			signal: AbortSignal.timeout(5000)
		});
		if (!res.ok) return null;
		const data = (await res.json()) as {
			data?: { value?: string; value_classification?: string; timestamp?: string }[];
		};
		const item = data?.data?.[0];
		if (!item?.value) return null;
		const value = Number(item.value);
		if (!Number.isFinite(value)) return null;
		return {
			value: Math.min(100, Math.max(0, Math.round(value))),
			classification: item.value_classification || 'Neutral',
			timestamp: item.timestamp ? Number(item.timestamp) * 1000 : Date.now()
		};
	} catch {
		return null;
	}
}

async function fetchNews(): Promise<NewsItem[]> {
	try {
		const res = await fetch('https://cointelegraph.com/rss', {
			headers: { 'User-Agent': 'Mozilla/5.0' },
			signal: AbortSignal.timeout(6000)
		});
		if (!res.ok) return [];
		const xml = await res.text();
		return parseRssItems(xml, 'Cointelegraph', 6);
	} catch {
		return [];
	}
}

async function fetchGlobalStats(): Promise<GlobalMarketStats | null> {
	try {
		const res = await fetch('https://api.coingecko.com/api/v3/global', {
			headers: { 'User-Agent': 'Mozilla/5.0' },
			signal: AbortSignal.timeout(6000)
		});
		if (!res.ok) return null;
		const jsonData = (await res.json()) as {
			data?: {
				total_market_cap?: { usd?: number };
				total_volume?: { usd?: number };
				market_cap_percentage?: { btc?: number; eth?: number };
				market_cap_change_percentage_24h_usd?: number;
			};
		};
		const d = jsonData?.data;
		if (!d?.total_market_cap?.usd) return null;
		return {
			totalMarketCap: d.total_market_cap.usd,
			totalVolume24h: d.total_volume?.usd ?? 0,
			btcDominance: Number((d.market_cap_percentage?.btc ?? 0).toFixed(1)),
			ethDominance: Number((d.market_cap_percentage?.eth ?? 0).toFixed(1)),
			marketCapChange24h: Number((d.market_cap_change_percentage_24h_usd ?? 0).toFixed(2))
		};
	} catch {
		return null;
	}
}

const EXCLUDED_HEATMAP_SYMBOLS = new Set([
	'USDT',
	'USDC',
	'USDS',
	'USDE',
	'DAI',
	'FDUSD',
	'TUSD',
	'USD1',
	'USDP',
	'BUSD',
	'RLUSD',
	'PYUSD',
	'USDF',
	'USDG',
	'USYC',
	'BUIDL',
	'USDY',
	'STETH',
	'WSTETH',
	'WBTC',
	'WETH',
	'WEETH',
	'CBBTC',
	'WBETH',
	'SUSDE'
]);

async function fetchHeatmapCoins(): Promise<HeatmapCoin[]> {
	try {
		const res = await fetch(
			'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=130&page=1&sparkline=false&price_change_percentage=1h,24h,7d',
			{
				headers: { 'User-Agent': 'Mozilla/5.0' },
				signal: AbortSignal.timeout(8000)
			}
		);
		if (!res.ok) return [];
		const list = (await res.json()) as {
			id?: string;
			symbol?: string;
			name?: string;
			image?: string;
			current_price?: number;
			market_cap?: number;
			total_volume?: number;
			price_change_percentage_1h_in_currency?: number | null;
			price_change_percentage_24h_in_currency?: number | null;
			price_change_percentage_7d_in_currency?: number | null;
			price_change_percentage_24h?: number | null;
		}[];
		if (!Array.isArray(list)) return [];

		return list
			.filter((c) => {
				const sym = (c.symbol || '').toUpperCase();
				return (
					sym.length > 0 &&
					!EXCLUDED_HEATMAP_SYMBOLS.has(sym) &&
					(c.current_price ?? 0) > 0 &&
					(c.market_cap ?? 0) > 0
				);
			})
			.slice(0, 100)
			.map((c) => ({
				id: c.id || (c.symbol || '').toLowerCase(),
				symbol: (c.symbol || '').toUpperCase(),
				name: c.name || (c.symbol || '').toUpperCase(),
				image: c.image && isSafeHttpUrl(c.image) ? c.image : '',
				price: c.current_price ?? 0,
				marketCap: c.market_cap ?? 0,
				volume24h: c.total_volume ?? 0,
				change1h: Number((c.price_change_percentage_1h_in_currency ?? 0).toFixed(2)),
				change24h: Number(
					(c.price_change_percentage_24h_in_currency ?? c.price_change_percentage_24h ?? 0).toFixed(
						2
					)
				),
				change7d: Number((c.price_change_percentage_7d_in_currency ?? 0).toFixed(2))
			}));
	} catch {
		return [];
	}
}

export const GET: RequestHandler = async () => {
	const now = Date.now();
	if (cached && now - cached.updatedAt < CACHE_TTL_MS) {
		return json({ success: true, cached: true, ...cached });
	}

	const [fearGreed, news, globalStats, heatmapCoins] = await Promise.all([
		fetchFearGreed(),
		fetchNews(),
		fetchGlobalStats(),
		fetchHeatmapCoins()
	]);

	// Preserve stale non-empty values if any upstream temporarily rate-limits or fails.
	const payload: OverviewPayload = {
		fearGreed: fearGreed ?? cached?.fearGreed ?? null,
		news: news.length > 0 ? news : (cached?.news ?? []),
		globalStats: globalStats ?? cached?.globalStats ?? null,
		heatmapCoins: heatmapCoins.length > 0 ? heatmapCoins : (cached?.heatmapCoins ?? []),
		updatedAt: now
	};

	if (payload.fearGreed || payload.news.length > 0 || payload.heatmapCoins.length > 0) {
		cached = payload;
	}

	return json({ success: true, cached: false, ...payload });
};
