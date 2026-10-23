import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	fetchAndCacheBybitKlines,
	fetchBybitDerivatives,
	fetchBybitOpenInterestHistory,
	saveSignalToDb
} from '$lib/server/bybit';
import { generateSignal } from '$lib/signal/generator';
import { computeIndicators } from '$lib/indicators';
import { detectMarketRegime } from '$lib/analysis/regime';
import type { Timeframe, TimeframeAnalysis } from '$lib/types/market';

export const GET: RequestHandler = async ({ params, url }) => {
	const symbol = (params.symbol || 'BTCUSDT').toUpperCase();
	const requestedTf = (url.searchParams.get('timeframe') as Timeframe) || '1h';

	try {
		// Parallel fetch for all 4 key timeframes + Bybit V5 derivatives + Open Interest history
		const [c15m, c1h, c4h, c1d, derivatives, oiHistory] = await Promise.all([
			fetchAndCacheBybitKlines(symbol, '15m', 500),
			fetchAndCacheBybitKlines(symbol, '1h', 500),
			fetchAndCacheBybitKlines(symbol, '4h', 500),
			fetchAndCacheBybitKlines(symbol, '1d', 500),
			fetchBybitDerivatives(symbol),
			fetchBybitOpenInterestHistory(symbol, requestedTf, 30)
		]);

		const candleMap: Record<Timeframe, typeof c15m> = {
			'15m': c15m,
			'1h': c1h,
			'4h': c4h,
			'1d': c1d
		};

		// Compute Multi-timeframe analysis matrix
		const timeframes: Timeframe[] = ['15m', '1h', '4h', '1d'];
		const mtfAnalysis: TimeframeAnalysis[] = timeframes.map((tf) => {
			const tfCandles = candleMap[tf];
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
				indicators: indicators.latest,
				candles: tfCandles
			};
		});

		// Generate signal with institutional alpha for requested timeframe
		const activeCandles = candleMap[requestedTf] || c1h;
		const htfCandles = requestedTf === '15m' ? c1h : requestedTf === '1h' ? c4h : c1d;

		const signal = generateSignal({
			symbol,
			timeframe: requestedTf,
			candles: activeCandles,
			derivatives,
			htfCandles,
			oiHistory
		});

		// Save generated signal to local SQLite
		saveSignalToDb(signal);

		return json({
			success: true,
			symbol,
			timeframe: requestedTf,
			candles: activeCandles,
			derivatives,
			signal,
			mtfAnalysis
		});
	} catch (err: any) {
		console.error(`[API /api/market/${symbol} Error]:`, err);
		return json({ success: false, error: err?.message || 'Failed to fetch market data' }, { status: 500 });
	}
};
