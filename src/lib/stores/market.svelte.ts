import {
	DEFAULT_EXCHANGE,
	type Candle,
	type DerivativesData,
	type ExchangeId,
	type KeyPriceLevels,
	type Timeframe,
	type TimeframeAnalysis
} from '../types/market';
import type { Signal } from '../types/signal';
import { computeIndicators, type ComputedIndicators } from '../indicators';
import { detectMarketRegime, type RegimeAnalysisResult } from '../analysis/regime';
import {
	LiveMarketWebSocket,
	type CandleUpdate,
	type TickerUpdate,
	type WSStatus
} from '../api/live-ws';

class MarketState {
	exchange = $state<ExchangeId>(DEFAULT_EXCHANGE);
	fallbackFrom = $state<ExchangeId | null>(null);
	symbol = $state<string>('BTCUSDT');
	timeframe = $state<Timeframe>('1h');
	lastCryptoSymbol = $state<string>('BTCUSDT');
	candles = $state.raw<Candle[]>([]);
	candlesRevision = $state<number>(0);
	derivatives = $state<DerivativesData | null>(null);
	levels = $state<KeyPriceLevels>({
		pdh: null,
		pdl: null,
		do: null,
		pwh: null,
		pwl: null,
		wo: null
	});
	signal = $state<Signal | null>(null);
	mtfAnalysis = $state<TimeframeAnalysis[]>([]);
	wsStatus = $state<WSStatus>('DISCONNECTED');
	wsLatencyMs = $state<number | null>(null);
	loading = $state<boolean>(false);
	loadingOlder = $state<boolean>(false);
	hasMoreHistory = $state<boolean>(true);
	error = $state<string | null>(null);
	livePrice = $state<number | null>(null);
	lastTickDirection = $state<'UP' | 'DOWN' | 'NONE'>('NONE');
	latestCandleTick = $state<Candle | null>(null);

	watchlist = $state<string[]>(['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT', 'SUIUSDT']);

	private wsClient: LiveMarketWebSocket | null = null;
	private tickTimeout: ReturnType<typeof setTimeout> | null = null;
	private fetchController: AbortController | null = null;
	private fetchSeq = 0;

	constructor() {
		if (typeof window !== 'undefined') {
			try {
				const saved = localStorage.getItem('crypto_terminal_watchlist');
				if (saved) {
					this.watchlist = JSON.parse(saved);
				}
			} catch {
				// Ignore corrupt or blocked localStorage on startup.
			}
		}
	}

	// Only recompute heavy indicator series when bars change (fetch, prepend, or new candle), not on intra-bar ticks.
	indicators = $derived.by<ComputedIndicators | null>(() => {
		void this.candlesRevision;
		return this.candles.length >= 20 ? computeIndicators(this.candles) : null;
	});

	regime = $derived<RegimeAnalysisResult | null>(
		this.candles.length >= 20 && this.indicators
			? detectMarketRegime(this.candles, this.indicators)
			: null
	);

	currentPrice = $derived<number>(
		this.livePrice ?? (this.candles.length > 0 ? this.candles[this.candles.length - 1].close : 0)
	);

	async fetchMarketData(sym?: string, tf?: Timeframe, ex?: ExchangeId) {
		if (sym) this.symbol = sym.toUpperCase();
		if (tf) this.timeframe = tf;
		if (ex) this.exchange = ex;

		this.fetchController?.abort();
		const controller = new AbortController();
		this.fetchController = controller;
		const seq = ++this.fetchSeq;

		this.loading = true;
		this.error = null;

		try {
			const res = await fetch(
				`/api/market/${this.symbol}?timeframe=${this.timeframe}&exchange=${this.exchange}`,
				{ signal: controller.signal }
			);
			const data = await res.json();

			if (seq !== this.fetchSeq) return;
			if (!data.success) {
				throw new Error(data.error || 'Failed to fetch market data');
			}

			const resolvedExchange = (data.exchange as ExchangeId | undefined) ?? this.exchange;
			this.fallbackFrom = (data.fallbackFrom as ExchangeId | null | undefined) ?? null;
			const switchedByFallback = resolvedExchange !== this.exchange;
			if (switchedByFallback) {
				this.exchange = resolvedExchange;
			}

			this.candles = data.candles;
			this.candlesRevision += 1;
			this.hasMoreHistory = true;
			this.derivatives = data.derivatives;
			this.levels = data.levels ?? {
				pdh: null,
				pdl: null,
				do: null,
				pwh: null,
				pwl: null,
				wo: null
			};
			this.signal = data.signal;
			this.mtfAnalysis = data.mtfAnalysis;

			if (this.candles.length > 0) {
				this.livePrice = this.candles[this.candles.length - 1].close;
			}

			if (switchedByFallback) {
				this.startLiveStream();
			}
		} catch (err: unknown) {
			if (err instanceof DOMException && err.name === 'AbortError') return;
			if (seq !== this.fetchSeq) return;
			this.error = err instanceof Error ? err.message : 'Error loading market data';
			console.error('[MarketState Fetch Error]:', err);
		} finally {
			if (seq === this.fetchSeq) {
				this.loading = false;
			}
		}
	}

	async loadOlderCandles(): Promise<number> {
		if (this.loading || this.loadingOlder || !this.hasMoreHistory || this.candles.length === 0) {
			return 0;
		}

		const reqKey = `${this.exchange}_${this.symbol}_${this.timeframe}`;
		const earliestTs = this.candles[0].timestamp;
		this.loadingOlder = true;

		try {
			const res = await fetch(
				`/api/market/${this.symbol}/history?timeframe=${this.timeframe}&exchange=${this.exchange}&endTime=${earliestTs}&limit=500`
			);
			const data = await res.json();
			if (reqKey !== `${this.exchange}_${this.symbol}_${this.timeframe}`) return 0;
			if (!data.success || !Array.isArray(data.candles)) return 0;

			if (data.candles.length === 0) {
				this.hasMoreHistory = false;
				return 0;
			}

			const existing = new Set(this.candles.map((c) => c.timestamp));
			const older = (data.candles as Candle[]).filter((c) => !existing.has(c.timestamp));
			if (older.length === 0) {
				this.hasMoreHistory = false;
				return 0;
			}

			this.hasMoreHistory = Boolean(data.hasMore);
			this.candles = [...older, ...this.candles].sort((a, b) => a.timestamp - b.timestamp);
			this.candlesRevision += 1;
			return older.length;
		} catch {
			return 0;
		} finally {
			this.loadingOlder = false;
		}
	}

	async setSymbol(newSymbol: string, newTimeframe?: Timeframe, newExchange?: ExchangeId) {
		const sym = newSymbol.toUpperCase();
		const tfChanged = newTimeframe !== undefined && newTimeframe !== this.timeframe;
		const exChanged = newExchange !== undefined && newExchange !== this.exchange;
		if (this.symbol !== sym || tfChanged || exChanged) {
			if (!['XAUUSDT', 'PAXGUSDT', 'XAUTUSDT'].includes(sym)) {
				this.lastCryptoSymbol = sym;
			}
			this.symbol = sym;
			if (newTimeframe) this.timeframe = newTimeframe;
			if (newExchange) this.exchange = newExchange;
			this.livePrice = null;
			this.latestCandleTick = null;
			this.wsLatencyMs = null;
			this.startLiveStream();
			await this.fetchMarketData();
		}
	}

	async setExchange(ex: ExchangeId) {
		if (this.exchange === ex) return;
		this.exchange = ex;
		this.livePrice = null;
		this.latestCandleTick = null;
		this.wsLatencyMs = null;
		this.startLiveStream();
		await this.fetchMarketData();
	}

	async setTimeframe(tf: Timeframe) {
		this.timeframe = tf;
		this.latestCandleTick = null;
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
			} catch {
				// Ignore storage quota or private-mode failures.
			}
		}
	}

	startLiveStream() {
		if (typeof window === 'undefined') return;
		if (this.wsClient) this.wsClient.cleanup();

		this.wsClient = new LiveMarketWebSocket(this.symbol, this.timeframe, this.exchange);

		this.wsClient.onStatus((status) => {
			this.wsStatus = status;
		});

		this.wsClient.onTicker((ticker: TickerUpdate) => {
			if (ticker.symbol !== this.symbol) return;
			if (ticker.latencyMs !== undefined) {
				this.wsLatencyMs = ticker.latencyMs;
			}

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
				if (!isNaN(ticker.priceChangePercent)) {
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

		this.wsClient.onCandle((updatedCandle: CandleUpdate) => {
			if (updatedCandle.symbol !== this.symbol || updatedCandle.timeframe !== this.timeframe)
				return;
			if (updatedCandle.latencyMs !== undefined) {
				this.wsLatencyMs = updatedCandle.latencyMs;
			}
			if (this.candles.length === 0) return;

			const lastIdx = this.candles.length - 1;
			const lastCandle = this.candles[lastIdx];

			this.latestCandleTick = updatedCandle;

			if (lastCandle.timestamp === updatedCandle.timestamp) {
				// Update latest bar in place so intra-bar ticks only stream to series.update().
				this.candles[lastIdx] = updatedCandle;
			} else if (updatedCandle.timestamp > lastCandle.timestamp) {
				this.candles = [...this.candles.slice(1), updatedCandle];
				this.candlesRevision += 1;
			}
		});

		this.wsClient.connect();
	}

	cleanup() {
		this.fetchController?.abort();
		if (this.tickTimeout) clearTimeout(this.tickTimeout);
		if (this.wsClient) {
			this.wsClient.cleanup();
			this.wsClient = null;
		}
	}
}

export const marketStore = new MarketState();
