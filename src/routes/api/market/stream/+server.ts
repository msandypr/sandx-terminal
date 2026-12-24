import { gunzipSync } from 'node:zlib';
import type { RequestHandler } from './$types';
import {
	DEFAULT_EXCHANGE,
	isValidSymbol,
	mapTimeframeToBinance,
	mapTimeframeToBingx,
	mapTimeframeToBybit,
	parseExchange,
	parseTimeframe,
	toBingxSymbol,
	type ExchangeId,
	type Timeframe
} from '$lib/types/market';

function mapTimeframeToBingxSpotWs(tf: Timeframe): string {
	const map: Record<Timeframe, string> = {
		'1m': '1min',
		'3m': '3min',
		'5m': '5min',
		'15m': '15min',
		'30m': '30min',
		'1h': '60min',
		'4h': '4hour',
		'12h': '12hour',
		'1d': '1day',
		'3d': '3day',
		'1w': '1week'
	};
	return map[tf] ?? '60min';
}

function buildUpstreamUrl(exchange: ExchangeId, symbol: string, timeframe: Timeframe): string {
	if (exchange === 'bybit_perp') return 'wss://stream.bybit.com/v5/public/linear';
	if (exchange === 'bybit_spot') return 'wss://stream.bybit.com/v5/public/spot';
	if (exchange === 'bingx_perp') return 'wss://open-api-swap.bingx.com/swap-market';
	if (exchange === 'bingx_spot') return 'wss://open-api-ws.bingx.com/market';

	const lower = symbol.toLowerCase();
	const interval = mapTimeframeToBinance(timeframe);
	const baseUrl =
		exchange === 'binance_spot'
			? 'wss://data-stream.binance.vision/stream'
			: 'wss://fstream.binance.com/market/stream';
	return `${baseUrl}?streams=${lower}@ticker/${lower}@kline_${interval}`;
}

async function decodeMessage(raw: unknown): Promise<string> {
	if (typeof raw === 'string') return raw;
	if (raw instanceof ArrayBuffer) {
		try {
			return gunzipSync(Buffer.from(raw)).toString('utf8');
		} catch {
			return Buffer.from(raw).toString('utf8');
		}
	}
	if (typeof Blob !== 'undefined' && raw instanceof Blob) {
		const buf = Buffer.from(await raw.arrayBuffer());
		try {
			return gunzipSync(buf).toString('utf8');
		} catch {
			return buf.toString('utf8');
		}
	}
	return '';
}

export const GET: RequestHandler = async ({ url, request }) => {
	const symbol = (url.searchParams.get('symbol') || 'BTCUSDT').toUpperCase();
	if (!isValidSymbol(symbol)) {
		return new Response('Invalid symbol', { status: 400 });
	}

	const timeframe = parseTimeframe(url.searchParams.get('timeframe'), '1h');
	if (!timeframe) {
		return new Response('Invalid timeframe', { status: 400 });
	}

	const exchange = parseExchange(url.searchParams.get('exchange'), DEFAULT_EXCHANGE);
	if (!exchange) {
		return new Response('Invalid exchange', { status: 400 });
	}

	const upstreamUrl = buildUpstreamUrl(exchange, symbol, timeframe);
	const encoder = new TextEncoder();
	const isBybit = exchange === 'bybit_perp' || exchange === 'bybit_spot';
	const isBingx = exchange === 'bingx_perp' || exchange === 'bingx_spot';

	let upstream: WebSocket | null = null;
	let pingTimer: ReturnType<typeof setInterval> | null = null;
	let closed = false;

	const cleanup = () => {
		if (closed) return;
		closed = true;
		if (pingTimer) {
			clearInterval(pingTimer);
			pingTimer = null;
		}
		if (upstream) {
			upstream.onopen = null;
			upstream.onmessage = null;
			upstream.onerror = null;
			upstream.onclose = null;
			try {
				upstream.close();
			} catch {
				// Ignore close errors during teardown.
			}
			upstream = null;
		}
	};

	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			const send = (chunk: string) => {
				if (closed) return;
				try {
					controller.enqueue(encoder.encode(chunk));
				} catch {
					cleanup();
				}
			};

			request.signal.addEventListener('abort', () => {
				cleanup();
				try {
					controller.close();
				} catch {
					// Stream already closed.
				}
			});

			try {
				upstream = new WebSocket(upstreamUrl);
				if (isBingx) upstream.binaryType = 'arraybuffer';

				upstream.onopen = () => {
					send('event: status\ndata: connected\n\n');
					if (isBybit && upstream) {
						const interval = mapTimeframeToBybit(timeframe);
						upstream.send(
							JSON.stringify({
								op: 'subscribe',
								args: [`tickers.${symbol}`, `kline.${interval}.${symbol}`]
							})
						);
					} else if (isBingx && upstream) {
						const bxSym = toBingxSymbol(symbol);
						const interval =
							exchange === 'bingx_spot'
								? mapTimeframeToBingxSpotWs(timeframe)
								: mapTimeframeToBingx(timeframe);
						upstream.send(
							JSON.stringify({
								id: 'kline',
								reqType: 'sub',
								dataType: `${bxSym}@kline_${interval}`
							})
						);
						upstream.send(
							JSON.stringify({
								id: 'ticker',
								reqType: 'sub',
								dataType: `${bxSym}@ticker`
							})
						);
					}
					pingTimer = setInterval(() => {
						if (isBybit && upstream?.readyState === WebSocket.OPEN) {
							upstream.send(JSON.stringify({ op: 'ping' }));
						}
						send(': keepalive\n\n');
					}, 15000);
				};

				upstream.onmessage = async (event) => {
					const payload = await decodeMessage(event.data);
					if (!payload) return;
					if (isBingx && payload === 'Ping') {
						upstream?.send('Pong');
						return;
					}
					send(`data: ${payload}\n\n`);
				};

				upstream.onerror = () => {
					send('event: status\ndata: error\n\n');
				};

				upstream.onclose = () => {
					send('event: status\ndata: disconnected\n\n');
					cleanup();
					try {
						controller.close();
					} catch {
						// Stream already closed.
					}
				};
			} catch {
				cleanup();
				try {
					controller.close();
				} catch {
					// Stream already closed.
				}
			}
		},
		cancel() {
			cleanup();
		}
	});

	return new Response(stream, {
		headers: {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache, no-transform',
			Connection: 'keep-alive',
			'X-Accel-Buffering': 'no'
		}
	});
};
