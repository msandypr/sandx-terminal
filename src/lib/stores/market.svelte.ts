import type { Candle, DerivativesData, Timeframe, TimeframeAnalysis } from '../types/market';
import type { Signal } from '../types/signal';
import { computeIndicators, type ComputedIndicators } from '../indicators';
import { detectMarketRegime, type RegimeAnalysisResult } from '../analysis/regime';
import { BybitFuturesWebSocket, type WSStatus, type TickerUpdate } from '../api/bybit-ws';

class MarketState {
	symbol = $state<string>('BTCUSDT');
	timeframe = $state<Timeframe>('1h');
	candles = $state<Candle[]>([]);
	derivatives = $state<DerivativesData | null>(null);
	signal = $state<Signal | null>(null);
	mtfAnalysis = $state<TimeframeAnalysis[]>([]);
	wsStatus = $state<WSStatus>('DISCONNECTED');
	loading = $state<boolean>(false);
	error = $state<string | null>(null);
	livePrice = $state<number | null>(null);
	lastTickDirection = $state<'UP' | 'DOWN' | 'NONE'>('NONE');
	latestCandleTick = $state<Candle | null>(null);

	watchlist = $state<string[]>([
		'BTCUSDT',
		'ETHUSDT',
		'SOLUSDT',
		'XRPUSDT',
		'DOGEUSDT',
		'SUIUSDT'
	]);

	private wsClient: BybitFuturesWebSocket | null = null;
	private tickTimeout: any = null;

	constructor() {
		if (typeof window !== 'undefined') {
			try {
				const saved = localStorage.getItem('crypto_terminal_watchlist');
				if (saved) {
					this.watchlist = JSON.parse(saved);
				}
			} catch (e) {}
		}
	}

	// Derived computations
	indicators = $derived<ComputedIndicators | null>(
		this.candles.length >= 20 ? computeIndicators(this.candles) : null
	);

	regime = $derived<RegimeAnalysisResult | null>(
		this.candles.length >= 20 && this.indicators
			? detectMarketRegime(this.candles, this.indicators)
			: null
	);

	currentPrice = $derived<number>(
		this.livePrice ??
			(this.candles.length > 0 ? this.candles[this.candles.length - 1].close : 0)
	);

	async fetchMarketData(sym?: string, tf?: Timeframe) {
		if (sym) this.symbol = sym.toUpperCase();
		if (tf) this.timeframe = tf;

		this.loading = true;
		this.error = null;

		try {
			const res = await fetch(`/api/market/${this.symbol}?timeframe=${this.timeframe}`);
			const data = await res.json();

			if (!data.success) {
				throw new Error(data.error || 'Failed to fetch market data');
			}

			this.candles = data.candles;
			this.derivatives = data.derivatives;
			this.signal = data.signal;
			this.mtfAnalysis = data.mtfAnalysis;

			if (this.candles.length > 0) {
				this.livePrice = this.candles[this.candles.length - 1].close;
			}
		} catch (err: any) {
			this.error = err.message || 'Error loading market data';
			console.error('[MarketState Fetch Error]:', err);
		} finally {
			this.loading = false;
		}
	}

	async setSymbol(newSymbol: string) {
		const sym = newSymbol.toUpperCase();
		if (this.symbol !== sym) {
			this.symbol = sym;
			this.livePrice = null;
			this.startLiveStream();
			await this.fetchMarketData();
		}
	}

	async setTimeframe(tf: Timeframe) {
		this.timeframe = tf;
		if (this.wsClient) {
			this.wsClient.setTimeframe(tf);
		}
		await this.fetchMarketData();
	}

	addToWatchlist(sym: string) {
		const s = sym.toUpperCase();
		if (!this.watchlist.includes(s)) {
			this.watchlist = [...this.watchlist, s];
			this.saveWatchlist();
		}
	}

	removeFromWatchlist(sym: string) {
		const s = sym.toUpperCase();
		this.watchlist = this.watchlist.filter((item) => item !== s);
		this.saveWatchlist();
	}

	private saveWatchlist() {
		if (typeof window !== 'undefined') {
			try {
				localStorage.setItem('crypto_terminal_watchlist', JSON.stringify(this.watchlist));
			} catch (e) {}
		}
	}

	startLiveStream() {
		if (typeof window === 'undefined') return;
		if (this.wsClient) this.wsClient.cleanup();

		this.wsClient = new BybitFuturesWebSocket(this.symbol, this.timeframe);

		this.wsClient.onStatus((status) => {
			this.wsStatus = status;
		});

		this.wsClient.onTicker((ticker: TickerUpdate) => {
			if (this.livePrice !== null) {
				if (ticker.price > this.livePrice) {
					this.lastTickDirection = 'UP';
				} else if (ticker.price < this.livePrice) {
					this.lastTickDirection = 'DOWN';
				}

				if (this.tickTimeout) clearTimeout(this.tickTimeout);
				this.tickTimeout = setTimeout(() => {
					this.lastTickDirection = 'NONE';
				}, 600);
			}

			this.livePrice = ticker.price;

			if (this.derivatives) {
				this.derivatives.markPrice = ticker.price;
				if (ticker.priceChangePercent !== undefined && !isNaN(ticker.priceChangePercent)) {
					this.derivatives.priceChangePercent24h = ticker.priceChangePercent;
				}
				if (ticker.highPrice > 0) {
					this.derivatives.high24h = ticker.highPrice;
				}
				if (ticker.lowPrice > 0) {
					this.derivatives.low24h = ticker.lowPrice;
				}
				if (ticker.volume > 0) {
					this.derivatives.volume24h = ticker.volume;
				}
			}
		});

		this.wsClient.onCandle((updatedCandle: Candle) => {
			if (this.candles.length === 0) return;
			const lastIdx = this.candles.length - 1;
			const lastCandle = this.candles[lastIdx];

			this.latestCandleTick = updatedCandle;

			if (lastCandle.timestamp === updatedCandle.timestamp) {
				// Update current active candle in-place
				this.candles[lastIdx] = updatedCandle;
			} else if (updatedCandle.timestamp > lastCandle.timestamp) {
				// New candle closed and opened
				this.candles = [...this.candles.slice(1), updatedCandle];
			}
		});

		this.wsClient.connect();
	}

	cleanup() {
		if (this.tickTimeout) clearTimeout(this.tickTimeout);
		if (this.wsClient) {
			this.wsClient.cleanup();
			this.wsClient = null;
		}
	}
}

export const marketStore = new MarketState();
