import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	fetchAndCacheKlines,
	fetchDerivatives,
	fetchKeyPriceLevels,
	fetchOpenInterestHistory,
	resolveWorkingExchange
} from '$lib/server/exchange';
import { generateSignal } from '$lib/signal/generator';
import { computeIndicators } from '$lib/indicators';
import { detectMarketRegime } from '$lib/analysis/regime';
import {
	DEFAULT_EXCHANGE,
	isValidSymbol,
	MTF_TIMEFRAMES,
	parseExchange,
	parseTimeframe,
	type Candle,
	type TimeframeAnalysis
} from '$lib/types/market';

export const GET: RequestHandler = async ({ params, url }) => {
	const symbol = (params.symbol || 'BTCUSDT').toUpperCase();
	if (!isValidSymbol(symbol)) {
		return json({ success: false, error: 'Invalid symbol parameter' }, { status: 400 });
	}

	const requestedTf = parseTimeframe(url.searchParams.get('timeframe'), '1h');
	if (!requestedTf) {
		return json({ success: false, error: 'Invalid timeframe parameter' }, { status: 400 });
	}

	const requestedExchange = parseExchange(url.searchParams.get('exchange'), DEFAULT_EXCHANGE);
	if (!requestedExchange) {
		return json({ success: false, error: 'Invalid exchange parameter' }, { status: 400 });
	}

	try {
		const exchange = await resolveWorkingExchange(symbol, requestedTf, requestedExchange);
		const fallbackFrom = exchange !== requestedExchange ? requestedExchange : null;
		const needsActiveFetch = !(MTF_TIMEFRAMES as readonly string[]).includes(requestedTf);

		const [c15m, c1h, c4h, c1d, activeExtra, derivatives, oiHistory] = await Promise.all([
			fetchAndCacheKlines(symbol, '15m', 500, exchange),
			fetchAndCacheKlines(symbol, '1h', 500, exchange),
			fetchAndCacheKlines(symbol, '4h', 500, exchange),
			fetchAndCacheKlines(symbol, '1d', 500, exchange),
			needsActiveFetch
				? fetchAndCacheKlines(symbol, requestedTf, 500, exchange)
				: Promise.resolve(null),
			fetchDerivatives(symbol, exchange),
			fetchOpenInterestHistory(symbol, requestedTf, 30, exchange)
		]);

		const mtfMap: Record<(typeof MTF_TIMEFRAMES)[number], Candle[]> = {
			'15m': c15m,
			'1h': c1h,
			'4h': c4h,
			'1d': c1d
		};

		const mtfAnalysis: TimeframeAnalysis[] = MTF_TIMEFRAMES.map((tf) => {
			const tfCandles = mtfMap[tf];
			const indicators = computeIndicators(tfCandles);
			const regime = detectMarketRegime(tfCandles, indicators);

			let bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
			if (regime.regime === 'TRENDING_BULL') bias = 'BULLISH';
			else if (regime.regime === 'TRENDING_BEAR') bias = 'BEARISH';

			return {
				timeframe: tf,
				regime: regime.regime,
				bias,
				score: regime.trendStrength,
				indicators: indicators.latest
			};
		});

		const activeCandles =
			activeExtra ?? mtfMap[requestedTf as (typeof MTF_TIMEFRAMES)[number]] ?? c1h;
		const htfCandles =
			requestedTf === '1m' || requestedTf === '3m' || requestedTf === '5m' || requestedTf === '15m'
				? c1h
				: requestedTf === '30m' || requestedTf === '1h'
					? c4h
					: c1d;

		const [levels] = await Promise.all([fetchKeyPriceLevels(symbol, exchange, c1d)]);

		const signal = generateSignal({
			symbol,
			timeframe: requestedTf,
			candles: activeCandles,
			derivatives,
			htfCandles,
			oiHistory
		});

		return json({
			success: true,
			exchange,
			fallbackFrom,
			symbol,
			timeframe: requestedTf,
			candles: activeCandles,
			derivatives,
			levels,
			signal,
			mtfAnalysis
		});
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Failed to fetch market data';
		console.error(`[API /api/market/${symbol} Error]:`, err);
		return json({ success: false, error: message }, { status: 500 });
	}
};
