import type { Candle } from '../types/market';

/**
 * Group consecutive candles into higher-timeframe bars without lookahead bias.
 */
export function resampleHtfCandles(candles: Candle[], groupSize = 4): Candle[] {
	const out: Candle[] = [];
	for (let i = 0; i + groupSize <= candles.length; i += groupSize) {
		const chunk = candles.slice(i, i + groupSize);
		let high = -Infinity;
		let low = Infinity;
		let volume = 0;
		for (const c of chunk) {
			if (c.high > high) high = c.high;
			if (c.low < low) low = c.low;
			volume += c.volume;
		}
		out.push({
			symbol: chunk[0].symbol,
			timeframe: 'htf',
			timestamp: chunk[0].timestamp,
			open: chunk[0].open,
			high,
			low,
			close: chunk[chunk.length - 1].close,
			volume
		});
	}
	return out;
}
