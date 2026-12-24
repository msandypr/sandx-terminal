import {
	mapTimeframeToBinance,
	mapTimeframeToBybit,
	type Candle,
	type ExchangeId,
	type Timeframe
} from '../types/market';

export type WSStatus = 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED' | 'ERROR';

export type TickerUpdate = {
	symbol: string;
	price: number;
	priceChangePercent: number;
	highPrice: number;
	lowPrice: number;
	volume: number;
	latencyMs?: number;
};

export type CandleUpdate = Candle & {
	latencyMs?: number;
};

export class LiveMarketWebSocket {
	private ws: WebSocket | null = null;
	private sse: EventSource | null = null;
	private useSseFallback = false;
	private wsOpenedOnce = false;
	private exchange: ExchangeId;
	private symbol: string;
	private timeframe: Timeframe;
	private status: WSStatus = 'DISCONNECTED';
	private subscribedTopics: string[] = [];
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	private pingTimer: ReturnType<typeof setInterval> | null = null;
	private onTickerCallback?: (ticker: TickerUpdate) => void;
	private onCandleCallback?: (candle: CandleUpdate) => void;
	private onStatusCallback?: (status: WSStatus) => void;

	constructor(
		symbol: string = 'BTCUSDT',
		timeframe: Timeframe = '1h',
		exchange: ExchangeId = 'binance_spot'
	) {
		this.symbol = symbol.toUpperCase();
		this.timeframe = timeframe;
		this.exchange = exchange;
	}

	private get isBybit(): boolean {
		return this.exchange === 'bybit_perp' || this.exchange === 'bybit_spot';
	}

	private get isBingx(): boolean {
		return this.exchange === 'bingx_perp' || this.exchange === 'bingx_spot';
	}

	public onTicker(cb: (ticker: TickerUpdate) => void) {
		this.onTickerCallback = cb;
	}

	public onCandle(cb: (candle: CandleUpdate) => void) {
		this.onCandleCallback = cb;
	}

	public onStatus(cb: (status: WSStatus) => void) {
		this.onStatusCallback = cb;
	}

	public connect() {
		if (typeof window === 'undefined') return;

		this.cleanup();
		this.setStatus('CONNECTING');

		// BingX streams are gzip-compressed binary frames, so always relay through /api/market/stream.
		if (this.useSseFallback || this.isBingx) {
			this.connectSseRelay();
			return;
		}

		const url = this.buildWsUrl();
		this.wsOpenedOnce = false;

		try {
			this.ws = new WebSocket(url);

			this.ws.onopen = () => {
				this.wsOpenedOnce = true;
				this.setStatus('CONNECTED');
				if (this.isBybit) {
					this.subscribeBybitTopics();
					this.startBybitHeartbeat();
				}
			};

			this.ws.onmessage = (event) => {
				this.handleRawPayload(event.data);
			};

			this.ws.onerror = () => {
				if (!this.wsOpenedOnce) {
					this.useSseFallback = true;
					this.connectSseRelay();
				} else {
					this.setStatus('ERROR');
				}
			};

			this.ws.onclose = () => {
				this.subscribedTopics = [];
				if (!this.wsOpenedOnce && !this.useSseFallback) {
					this.useSseFallback = true;
					this.connectSseRelay();
					return;
				}
				if (!this.sse) {
					this.setStatus('DISCONNECTED');
					this.scheduleReconnect();
				}
			};
		} catch {
			this.useSseFallback = true;
			this.connectSseRelay();
		}
	}

	private connectSseRelay() {
		this.cleanup();
		this.setStatus('CONNECTING');

		const params = new URLSearchParams({
			symbol: this.symbol,
			timeframe: this.timeframe,
			exchange: this.exchange
		});

		try {
			const es = new EventSource(`/api/market/stream?${params.toString()}`);
			this.sse = es;

			es.addEventListener('status', (ev) => {
				const state = (ev as MessageEvent).data;
				if (state === 'connected') this.setStatus('CONNECTED');
				else if (state === 'error') this.setStatus('ERROR');
				else if (state === 'disconnected') this.setStatus('DISCONNECTED');
			});

			es.onmessage = (ev) => {
				if (this.status !== 'CONNECTED') this.setStatus('CONNECTED');
				this.handleRawPayload(ev.data);
			};

			es.onerror = () => {
				this.setStatus('DISCONNECTED');
				this.scheduleReconnect();
			};
		} catch {
			this.setStatus('ERROR');
			this.scheduleReconnect();
		}
	}

	private handleRawPayload(raw: string) {
		try {
			const msg = JSON.parse(raw);
			if (this.isBybit) {
				this.handleBybitMessage(msg);
			} else if (this.isBingx) {
				this.handleBingxMessage(msg);
			} else {
				this.handleBinanceMessage(msg);
			}
		} catch {
			// Ignore malformed upstream frame.
		}
	}

	private buildWsUrl(): string {
		if (this.exchange === 'bybit_perp') return 'wss://stream.bybit.com/v5/public/linear';
		if (this.exchange === 'bybit_spot') return 'wss://stream.bybit.com/v5/public/spot';
		const lower = this.symbol.toLowerCase();
		const interval = mapTimeframeToBinance(this.timeframe);
		const baseUrl =
			this.exchange === 'binance_spot'
				? 'wss://data-stream.binance.vision/stream'
				: 'wss://fstream.binance.com/market/stream';
		return `${baseUrl}?streams=${lower}@ticker/${lower}@kline_${interval}`;
	}

	private handleBinanceMessage(msg: { stream?: string; data?: Record<string, unknown> }) {
		const d = msg.data;
		if (!d) return;

		const eventTime = typeof d.E === 'number' ? d.E : undefined;
		const latencyMs =
			eventTime !== undefined ? Math.min(9999, Math.max(1, Date.now() - eventTime)) : undefined;

		if (d.e === '24hrTicker' && typeof d.c === 'string') {
			this.onTickerCallback?.({
				symbol: (typeof d.s === 'string' ? d.s : this.symbol).toUpperCase(),
				price: parseFloat(d.c),
				priceChangePercent: typeof d.P === 'string' ? parseFloat(d.P) : 0,
				highPrice: typeof d.h === 'string' ? parseFloat(d.h) : 0,
				lowPrice: typeof d.l === 'string' ? parseFloat(d.l) : 0,
				volume: typeof d.v === 'string' ? parseFloat(d.v) : 0,
				latencyMs
			});
			return;
		}

		if (d.e === 'kline' && d.k && typeof d.k === 'object') {
			const k = d.k as Record<string, unknown>;
			if (k.i !== mapTimeframeToBinance(this.timeframe)) return;
			this.onCandleCallback?.({
				symbol: this.symbol,
				timeframe: this.timeframe,
				timestamp: Number(k.t),
				open: parseFloat(String(k.o)),
				high: parseFloat(String(k.h)),
				low: parseFloat(String(k.l)),
				close: parseFloat(String(k.c)),
				volume: parseFloat(String(k.v)),
				quoteVolume: parseFloat(String(k.q || '0')),
				latencyMs
			});
		}
	}

	private handleBingxMessage(msg: {
		dataType?: string;
		ts?: number;
		data?: Record<string, unknown> | Record<string, unknown>[];
	}) {
		const dt = msg.dataType || '';
		const data = Array.isArray(msg.data) ? msg.data[0] : msg.data;
		if (!data) return;

		const latencyMs =
			typeof msg.ts === 'number' ? Math.min(9999, Math.max(1, Date.now() - msg.ts)) : undefined;

		if (dt.includes('@ticker')) {
			const price = parseFloat(String(data.c ?? data.lastPrice ?? '0'));
			if (price > 0) {
				const pctRaw = String(data.P ?? data.priceChangePercent ?? '0').replace('%', '');
				this.onTickerCallback?.({
					symbol: this.symbol,
					price,
					priceChangePercent: parseFloat(pctRaw) || 0,
					highPrice: parseFloat(String(data.h ?? data.highPrice ?? '0')),
					lowPrice: parseFloat(String(data.l ?? data.lowPrice ?? '0')),
					volume: parseFloat(String(data.v ?? data.volume ?? '0')),
					latencyMs
				});
			}
			return;
		}

		if (dt.includes('@kline_')) {
			const k = (data.K && typeof data.K === 'object' ? data.K : data) as Record<string, unknown>;
			const close = parseFloat(String(k.c ?? '0'));
			const ts = Number(k.t ?? k.T ?? 0);
			if (close > 0 && ts > 0) {
				this.onCandleCallback?.({
					symbol: this.symbol,
					timeframe: this.timeframe,
					timestamp: ts,
					open: parseFloat(String(k.o ?? close)),
					high: parseFloat(String(k.h ?? close)),
					low: parseFloat(String(k.l ?? close)),
					close,
					volume: parseFloat(String(k.v ?? '0')),
					quoteVolume: parseFloat(String(k.q ?? '0')),
					latencyMs
				});
			}
		}
	}

	private handleBybitMessage(msg: {
		op?: string;
		ret_msg?: string;
		topic?: string;
		ts?: number;
		data?: Record<string, unknown> | Record<string, unknown>[];
	}) {
		if (msg.op === 'pong' || msg.ret_msg === 'pong') return;

		const topic = msg.topic || '';
		const data = msg.data;
		if (!data) return;

		const latencyMs =
			typeof msg.ts === 'number' ? Math.min(9999, Math.max(1, Date.now() - msg.ts)) : undefined;

		if (topic.startsWith('tickers.')) {
			const tickerData = Array.isArray(data) ? data[0] : data;
			if (tickerData && typeof tickerData.lastPrice === 'string') {
				const pcnt =
					typeof tickerData.price24hPcnt === 'string' && tickerData.price24hPcnt !== ''
						? parseFloat(tickerData.price24hPcnt) * 100
						: 0;

				this.onTickerCallback?.({
					symbol: typeof tickerData.symbol === 'string' ? tickerData.symbol : this.symbol,
					price: parseFloat(tickerData.lastPrice),
					priceChangePercent: Number.isNaN(pcnt) ? 0 : pcnt,
					highPrice:
						typeof tickerData.highPrice24h === 'string' ? parseFloat(tickerData.highPrice24h) : 0,
					lowPrice:
						typeof tickerData.lowPrice24h === 'string' ? parseFloat(tickerData.lowPrice24h) : 0,
					volume: typeof tickerData.volume24h === 'string' ? parseFloat(tickerData.volume24h) : 0,
					latencyMs
				});
			}
			return;
		}

		if (topic.startsWith('kline.')) {
			const expectedTopic = `kline.${mapTimeframeToBybit(this.timeframe)}.${this.symbol}`;
			if (topic !== expectedTopic) return;

			const kList = Array.isArray(data) ? data : [data];
			const k = kList[0];
			if (k) {
				this.onCandleCallback?.({
					symbol: this.symbol,
					timeframe: this.timeframe,
					timestamp: parseInt(String(k.start), 10),
					open: parseFloat(String(k.open)),
					high: parseFloat(String(k.high)),
					low: parseFloat(String(k.low)),
					close: parseFloat(String(k.close)),
					volume: parseFloat(String(k.volume)),
					quoteVolume: parseFloat(String(k.turnover || '0')),
					latencyMs
				});
			}
		}
	}

	private subscribeBybitTopics() {
		if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

		const bybitInterval = mapTimeframeToBybit(this.timeframe);
		const topics = [`tickers.${this.symbol}`, `kline.${bybitInterval}.${this.symbol}`];

		const toUnsubscribe = this.subscribedTopics.filter((t) => !topics.includes(t));
		if (toUnsubscribe.length > 0) {
			this.ws.send(JSON.stringify({ op: 'unsubscribe', args: toUnsubscribe }));
		}

		const toSubscribe = topics.filter((t) => !this.subscribedTopics.includes(t));
		if (toSubscribe.length > 0) {
			this.ws.send(JSON.stringify({ op: 'subscribe', args: toSubscribe }));
		}

		this.subscribedTopics = topics;
	}

	private startBybitHeartbeat() {
		if (this.pingTimer) clearInterval(this.pingTimer);
		this.pingTimer = setInterval(() => {
			if (this.ws && this.ws.readyState === WebSocket.OPEN) {
				this.ws.send(JSON.stringify({ op: 'ping' }));
			}
		}, 20000);
	}

	public setTimeframe(tf: Timeframe) {
		if (this.timeframe === tf) return;
		this.timeframe = tf;

		if (!this.useSseFallback && this.isBybit && this.ws && this.ws.readyState === WebSocket.OPEN) {
			this.subscribeBybitTopics();
		} else {
			this.connect();
		}
	}

	private setStatus(newStatus: WSStatus) {
		this.status = newStatus;
		this.onStatusCallback?.(newStatus);
	}

	private scheduleReconnect() {
		if (this.pingTimer) clearInterval(this.pingTimer);
		if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
		this.reconnectTimer = setTimeout(() => {
			this.connect();
		}, 3000);
	}

	public cleanup() {
		this.subscribedTopics = [];
		if (this.pingTimer) {
			clearInterval(this.pingTimer);
			this.pingTimer = null;
		}
		if (this.reconnectTimer) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = null;
		}
		if (this.ws) {
			this.ws.onopen = null;
			this.ws.onmessage = null;
			this.ws.onerror = null;
			this.ws.onclose = null;
			this.ws.close();
			this.ws = null;
		}
		if (this.sse) {
			this.sse.close();
			this.sse = null;
		}
	}
}
