import { mapTimeframeToBybit, type Candle, type Timeframe } from '../types/market';

export type WSStatus = 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED' | 'ERROR';

export type TickerUpdate = {
	symbol: string;
	price: number;
	priceChangePercent: number;
	highPrice: number;
	lowPrice: number;
	volume: number;
};

export class BybitFuturesWebSocket {
	private ws: WebSocket | null = null;
	private symbol: string;
	private timeframe: Timeframe;
	private status: WSStatus = 'DISCONNECTED';
	private reconnectTimer: any = null;
	private pingTimer: any = null;
	private onTickerCallback?: (ticker: TickerUpdate) => void;
	private onCandleCallback?: (candle: Candle) => void;
	private onStatusCallback?: (status: WSStatus) => void;

	constructor(symbol: string = 'BTCUSDT', timeframe: Timeframe = '1h') {
		this.symbol = symbol.toUpperCase();
		this.timeframe = timeframe;
	}

	public onTicker(cb: (ticker: TickerUpdate) => void) {
		this.onTickerCallback = cb;
	}

	public onCandle(cb: (candle: Candle) => void) {
		this.onCandleCallback = cb;
	}

	public onStatus(cb: (status: WSStatus) => void) {
		this.onStatusCallback = cb;
	}

	public getStatus(): WSStatus {
		return this.status;
	}

	public connect() {
		if (typeof window === 'undefined') return;

		this.cleanup();
		this.setStatus('CONNECTING');

		const url = 'wss://stream.bybit.com/v5/public/linear';

		try {
			this.ws = new WebSocket(url);

			this.ws.onopen = () => {
				this.setStatus('CONNECTED');
				this.subscribeTopics();
				this.startHeartbeat();
			};

			this.ws.onmessage = (event) => {
				try {
					const msg = JSON.parse(event.data);

					// Handle pong response
					if (msg.op === 'pong' || msg.ret_msg === 'pong') {
						return;
					}

					const topic: string = msg.topic || '';
					const data = msg.data;

					if (!data) return;

					if (topic.startsWith('tickers.')) {
						const tickerData = Array.isArray(data) ? data[0] : data;
						if (tickerData && tickerData.lastPrice) {
							const price = parseFloat(tickerData.lastPrice);
							const priceChangePercent =
								tickerData.price24hPcnt !== undefined && tickerData.price24hPcnt !== ''
									? parseFloat(tickerData.price24hPcnt) * 100
									: undefined;

							const high = tickerData.highPrice24h ? parseFloat(tickerData.highPrice24h) : undefined;
							const low = tickerData.lowPrice24h ? parseFloat(tickerData.lowPrice24h) : undefined;
							const vol = tickerData.volume24h ? parseFloat(tickerData.volume24h) : undefined;

							this.onTickerCallback?.({
								symbol: tickerData.symbol || this.symbol,
								price,
								priceChangePercent: priceChangePercent !== undefined && !isNaN(priceChangePercent) ? priceChangePercent : 0,
								highPrice: high !== undefined && !isNaN(high) && high > 0 ? high : 0,
								lowPrice: low !== undefined && !isNaN(low) && low > 0 ? low : 0,
								volume: vol !== undefined && !isNaN(vol) && vol > 0 ? vol : 0
							});
						}
					} else if (topic.startsWith('kline.')) {
						const kList = Array.isArray(data) ? data : [data];
						const k = kList[0];
						if (k) {
							const candle: Candle = {
								symbol: this.symbol,
								timeframe: this.timeframe,
								timestamp: parseInt(k.start, 10),
								open: parseFloat(k.open),
								high: parseFloat(k.high),
								low: parseFloat(k.low),
								close: parseFloat(k.close),
								volume: parseFloat(k.volume),
								quoteVolume: parseFloat(k.turnover || '0')
							};
							this.onCandleCallback?.(candle);
						}
					}
				} catch (err) {
					console.error('[Bybit WS Parse Error]', err);
				}
			};

			this.ws.onerror = (e) => {
				console.warn('[Bybit WS Error]', e);
				this.setStatus('ERROR');
			};

			this.ws.onclose = () => {
				this.setStatus('DISCONNECTED');
				this.scheduleReconnect();
			};
		} catch (err) {
			console.warn('[Bybit WS Connect Exception]', err);
			this.setStatus('ERROR');
			this.scheduleReconnect();
		}
	}

	private subscribeTopics() {
		if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

		const bybitInterval = mapTimeframeToBybit(this.timeframe);
		const topics = [`tickers.${this.symbol}`, `kline.${bybitInterval}.${this.symbol}`];

		this.ws.send(
			JSON.stringify({
				op: 'subscribe',
				args: topics
			})
		);
	}

	private startHeartbeat() {
		if (this.pingTimer) clearInterval(this.pingTimer);
		// Bybit requires a ping every 20 seconds
		this.pingTimer = setInterval(() => {
			if (this.ws && this.ws.readyState === WebSocket.OPEN) {
				this.ws.send(JSON.stringify({ op: 'ping' }));
			}
		}, 20000);
	}

	public setTimeframe(tf: Timeframe) {
		if (this.timeframe !== tf) {
			this.timeframe = tf;
			if (this.ws && this.ws.readyState === WebSocket.OPEN) {
				// Resubscribe with new timeframe
				this.subscribeTopics();
			} else {
				this.connect();
			}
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
	}
}
