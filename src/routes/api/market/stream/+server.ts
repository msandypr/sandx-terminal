import type { RequestHandler } from './$types';
import {
	isValidSymbol,
	mapTimeframeToBinance,
	mapTimeframeToBybit,
	parseExchange,
	parseTimeframe,
	type ExchangeId,
	type Timeframe
} from '$lib/types/market';

function buildUpstreamUrl(exchange: ExchangeId, symbol: string, timeframe: Timeframe): string {
	if (exchange === 'bybit_perp') {
		return 'wss://stream.bybit.com/v5/public/linear';
	}
	const lower = symbol.toLowerCase();
	const interval = mapTimeframeToBinance(timeframe);
	const baseUrl =
		exchange === 'binance_spot'
			? 'wss://stream.binance.com:9443/stream'
			: 'wss://fstream.binance.com/market/stream';
	return `${baseUrl}?streams=${lower}@ticker/${lower}@kline_${interval}`;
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

	const exchange = parseExchange(url.searchParams.get('exchange'), 'binance_perp');
	if (!exchange) {
		return new Response('Invalid exchange', { status: 400 });
	}

	const upstreamUrl = buildUpstreamUrl(exchange, symbol, timeframe);
	const encoder = new TextEncoder();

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

				upstream.onopen = () => {
					send('event: status\ndata: connected\n\n');
					if (exchange === 'bybit_perp' && upstream) {
						const interval = mapTimeframeToBybit(timeframe);
						upstream.send(
							JSON.stringify({
								op: 'subscribe',
								args: [`tickers.${symbol}`, `kline.${interval}.${symbol}`]
							})
						);
					}
					pingTimer = setInterval(() => {
						if (exchange === 'bybit_perp' && upstream?.readyState === WebSocket.OPEN) {
							upstream.send(JSON.stringify({ op: 'ping' }));
						}
						send(': keepalive\n\n');
					}, 15000);
				};

				upstream.onmessage = (event) => {
					const payload = typeof event.data === 'string' ? event.data : '';
					if (payload) {
						send(`data: ${payload}\n\n`);
					}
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
