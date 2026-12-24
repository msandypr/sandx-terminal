<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { resolve } from '$app/paths';
	import {
		createChart,
		CandlestickSeries,
		LineSeries,
		HistogramSeries,
		ColorType,
		LineStyle,
		type CandlestickData,
		type HistogramData,
		type IChartApi,
		type IPriceLine,
		type ISeriesApi,
		type LineData,
		type Time
	} from 'lightweight-charts';
	import {
		EXCHANGE_META,
		TIMEFRAME_LABELS,
		TIMEFRAME_SECONDS,
		VALID_EXCHANGES,
		VALID_TIMEFRAMES,
		type Candle,
		type ExchangeId,
		type KeyPriceLevels
	} from '$lib/types/market';
	import type { Signal } from '$lib/types/signal';
	import type { ComputedIndicators } from '$lib/indicators';
	import { getPricePrecision, formatPrice } from '$lib/utils';
	import { marketStore } from '$lib/stores/market.svelte';
	import { findFairValueGaps, getNearestOrderBlocks } from '$lib/indicators';
	import { getWorldMarketStatus } from '$lib/analysis/session';
	import { SessionShadingPrimitive } from './session-primitive';
	import {
		Search,
		ChevronDown,
		Clock,
		BarChart3,
		Layers,
		RefreshCw,
		AlertTriangle,
		Activity
	} from 'lucide-svelte';

	let {
		candles = [],
		indicators = null,
		signal = null,
		levels = { pdh: null, pdl: null, pwh: null, pwl: null },
		latestTick = null,
		onOpenSearch
	}: {
		candles: Candle[];
		indicators: ComputedIndicators | null;
		signal: Signal | null;
		levels?: KeyPriceLevels;
		latestTick?: Candle | null;
		onOpenSearch?: () => void;
	} = $props();

	let chartContainer: HTMLDivElement;
	let chart: IChartApi | null = null;
	let candleSeries: ISeriesApi<'Candlestick'> | null = null;
	let volumeSeries: ISeriesApi<'Histogram'> | null = null;
	let ema20Series: ISeriesApi<'Line'> | null = null;
	let ema50Series: ISeriesApi<'Line'> | null = null;
	let ema200Series: ISeriesApi<'Line'> | null = null;
	let rsiSeries: ISeriesApi<'Line'> | null = null;
	let sessionPrimitive: SessionShadingPrimitive | null = null;

	let priceLines: IPriceLine[] = [];
	let showEma = $state(true);
	let showRsi = $state(false);
	let showSession = $state(true);
	let showPdhL = $state(true);
	let showPwhL = $state(true);
	let showVolume = $state(true);
	let showFvgOb = $state(false);
	let showSignalLevels = $state(false);
	let lastRenderedKey = '';

	// Hovered candle OHLC (defaults to latest candle when cursor is outside chart)
	let hoveredOhlc = $state<{
		open: number;
		high: number;
		low: number;
		close: number;
		changePct: number;
	} | null>(null);

	// Live clock + candle close countdown (updated every second)
	let nowMs = $state(Date.now());
	let clockTimer: ReturnType<typeof setInterval> | null = null;

	let activeCandle = $derived(
		latestTick ?? (candles.length > 0 ? candles[candles.length - 1] : null)
	);

	let displayOhlc = $derived.by(() => {
		if (hoveredOhlc) return hoveredOhlc;
		if (!activeCandle) return null;
		const pct =
			activeCandle.open > 0
				? ((activeCandle.close - activeCandle.open) / activeCandle.open) * 100
				: 0;
		return {
			open: activeCandle.open,
			high: activeCandle.high,
			low: activeCandle.low,
			close: activeCandle.close,
			changePct: pct
		};
	});

	let candleCountdown = $derived.by(() => {
		const tfSec = TIMEFRAME_SECONDS[marketStore.timeframe] ?? 3600;
		const nowSec = Math.floor(nowMs / 1000);
		const rem = tfSec - (nowSec % tfSec);
		const h = Math.floor(rem / 3600);
		const m = Math.floor((rem % 3600) / 60);
		const s = rem % 60;
		const pad = (n: number) => n.toString().padStart(2, '0');
		return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
	});

	let wibTimeText = $derived.by(() => {
		return new Date(nowMs).toLocaleTimeString('id-ID', {
			timeZone: 'Asia/Jakarta',
			hour12: false,
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit'
		});
	});

	let sessionStatus = $derived(getWorldMarketStatus(nowMs).statusLabel);

	let activeIndicatorCount = $derived((showEma ? 1 : 0) + (showRsi ? 1 : 0));

	onMount(() => {
		clockTimer = setInterval(() => {
			nowMs = Date.now();
		}, 1000);

		if (!chartContainer) return;

		chart = createChart(chartContainer, {
			layout: {
				background: { type: ColorType.Solid, color: '#060908' },
				textColor: '#a1a1aa',
				fontSize: 11,
				fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace'
			},
			grid: {
				vertLines: { color: 'rgba(255, 255, 255, 0.03)' },
				horzLines: { color: 'rgba(255, 255, 255, 0.03)' }
			},
			crosshair: {
				vertLine: { color: '#52525b', style: LineStyle.Dashed, labelBackgroundColor: '#18181b' },
				horzLine: { color: '#52525b', style: LineStyle.Dashed, labelBackgroundColor: '#18181b' }
			},
			timeScale: {
				borderColor: '#1f2924',
				timeVisible: true,
				secondsVisible: false,
				fixLeftEdge: false,
				fixRightEdge: false,
				rightOffset: 10,
				barSpacing: 8,
				minBarSpacing: 0.05
			},
			rightPriceScale: {
				borderColor: '#1f2924',
				scaleMargins: { top: 0.08, bottom: 0.14 },
				entireTextOnly: true
			}
		});

		volumeSeries = chart.addSeries(HistogramSeries, {
			color: '#27272a',
			priceFormat: { type: 'volume' },
			priceScaleId: 'volume'
		});

		chart.priceScale('volume').applyOptions({
			scaleMargins: { top: 0.84, bottom: 0 }
		});

		candleSeries = chart.addSeries(CandlestickSeries, {
			upColor: '#10b981',
			downColor: '#f43f5e',
			borderUpColor: '#10b981',
			borderDownColor: '#f43f5e',
			wickUpColor: '#10b981',
			wickDownColor: '#f43f5e'
		});

		sessionPrimitive = new SessionShadingPrimitive();
		candleSeries.attachPrimitive(sessionPrimitive);

		ema20Series = chart.addSeries(LineSeries, {
			color: '#38bdf8',
			lineWidth: 1,
			title: 'EMA 20',
			priceLineVisible: false
		});

		ema50Series = chart.addSeries(LineSeries, {
			color: '#f59e0b',
			lineWidth: 1,
			title: 'EMA 50',
			priceLineVisible: false
		});

		ema200Series = chart.addSeries(LineSeries, {
			color: '#a78bfa',
			lineWidth: 1,
			title: 'EMA 200',
			priceLineVisible: false
		});

		rsiSeries = chart.addSeries(
			LineSeries,
			{
				color: '#818cf8',
				lineWidth: 1,
				title: 'RSI 14',
				visible: showRsi,
				priceFormat: {
					type: 'custom',
					formatter: (v: number) => v.toFixed(1)
				}
			},
			1
		);

		rsiSeries.createPriceLine({
			price: 70,
			color: 'rgba(244, 63, 94, 0.45)',
			lineWidth: 1,
			lineStyle: LineStyle.Dashed,
			axisLabelVisible: true,
			title: '70 OB'
		});

		rsiSeries.createPriceLine({
			price: 30,
			color: 'rgba(16, 185, 129, 0.45)',
			lineWidth: 1,
			lineStyle: LineStyle.Dashed,
			axisLabelVisible: true,
			title: '30 OS'
		});

		chart.subscribeCrosshairMove((param) => {
			if (!param.time || !candleSeries) {
				hoveredOhlc = null;
				return;
			}
			const bar = param.seriesData.get(candleSeries) as CandlestickData<Time> | undefined;
			if (!bar) {
				hoveredOhlc = null;
				return;
			}
			const changePct = bar.open > 0 ? ((bar.close - bar.open) / bar.open) * 100 : 0;
			hoveredOhlc = {
				open: bar.open,
				high: bar.high,
				low: bar.low,
				close: bar.close,
				changePct
			};
		});

		updateChartData();
		syncRsiPane();

		const resizeObserver = new ResizeObserver(() => {
			if (chart && chartContainer) {
				chart.applyOptions({
					width: chartContainer.clientWidth,
					height: chartContainer.clientHeight
				});
			}
		});
		resizeObserver.observe(chartContainer);

		return () => {
			resizeObserver.disconnect();
			chart?.remove();
		};
	});

	onDestroy(() => {
		if (clockTimer) clearInterval(clockTimer);
	});

	$effect(() => {
		if (candles) {
			updateChartData();
		}
	});

	$effect(() => {
		if (latestTick && candleSeries && volumeSeries) {
			const time = Math.floor(latestTick.timestamp / 1000) as Time;
			try {
				candleSeries.update({
					time,
					open: latestTick.open,
					high: latestTick.high,
					low: latestTick.low,
					close: latestTick.close
				});
				volumeSeries.update({
					time,
					value: latestTick.volume,
					color:
						latestTick.close >= latestTick.open
							? 'rgba(16, 185, 129, 0.35)'
							: 'rgba(244, 63, 94, 0.35)'
				});
			} catch {
				// Ignore out-of-order tick while switching timeframe or exchange.
			}
		}
	});

	$effect(() => {
		ema20Series?.applyOptions({ visible: showEma });
		ema50Series?.applyOptions({ visible: showEma });
		ema200Series?.applyOptions({ visible: showEma });
	});

	$effect(() => {
		volumeSeries?.applyOptions({ visible: showVolume });
	});

	$effect(() => {
		sessionPrimitive?.setData(candles, marketStore.timeframe, showSession);
	});

	$effect(() => {
		if (rsiSeries) {
			rsiSeries.applyOptions({ visible: showRsi });
			syncRsiPane();
		}
	});

	$effect(() => {
		if (
			showPdhL !== undefined &&
			showPwhL !== undefined &&
			showFvgOb !== undefined &&
			showSignalLevels !== undefined &&
			levels &&
			signal !== undefined
		) {
			updatePriceLines();
		}
	});

	function syncRsiPane() {
		try {
			const panes = chart?.panes();
			if (panes && panes.length > 1) {
				if (!showRsi) {
					panes[0].setStretchFactor(100);
					panes[1].setStretchFactor(0.001);
				} else {
					panes[0].setStretchFactor(3.8);
					panes[1].setStretchFactor(1.2);
				}
			}
		} catch {
			// Ignore if panes are not ready during chart teardown.
		}
	}

	function updateChartData() {
		if (!candleSeries || !volumeSeries || candles.length === 0) return;

		const candleData: CandlestickData<Time>[] = [];
		const volumeData: HistogramData<Time>[] = [];
		const ema20Data: LineData<Time>[] = [];
		const ema50Data: LineData<Time>[] = [];
		const ema200Data: LineData<Time>[] = [];
		const rsiData: LineData<Time>[] = [];

		const sortedCandles = [...candles].sort((a, b) => a.timestamp - b.timestamp);
		let lastTime = -1;

		for (let i = 0; i < sortedCandles.length; i++) {
			const c = sortedCandles[i];
			const unixSec = Math.floor(c.timestamp / 1000);
			if (unixSec <= lastTime) continue;
			lastTime = unixSec;
			const time = unixSec as Time;

			candleData.push({
				time,
				open: c.open,
				high: c.high,
				low: c.low,
				close: c.close
			});

			volumeData.push({
				time,
				value: c.volume,
				color: c.close >= c.open ? 'rgba(16, 185, 129, 0.35)' : 'rgba(244, 63, 94, 0.35)'
			});

			if (indicators) {
				const e20 = indicators.ema20Series[i];
				if (e20 !== null && e20 !== undefined) ema20Data.push({ time, value: e20 });
				const e50 = indicators.ema50Series[i];
				if (e50 !== null && e50 !== undefined) ema50Data.push({ time, value: e50 });
				const e200 = indicators.ema200Series[i];
				if (e200 !== null && e200 !== undefined) ema200Data.push({ time, value: e200 });
				const rsiVal = indicators.rsiSeries?.[i];
				if (rsiVal !== null && rsiVal !== undefined) rsiData.push({ time, value: rsiVal });
			}
		}

		const latestPrice = sortedCandles[sortedCandles.length - 1]?.close || 1;
		const { precision, minMove } = getPricePrecision(latestPrice);

		candleSeries.applyOptions({ priceFormat: { type: 'price', precision, minMove } });
		ema20Series?.applyOptions({ priceFormat: { type: 'price', precision, minMove } });
		ema50Series?.applyOptions({ priceFormat: { type: 'price', precision, minMove } });
		ema200Series?.applyOptions({ priceFormat: { type: 'price', precision, minMove } });

		candleSeries.setData(candleData);
		volumeSeries.setData(volumeData);
		ema20Series?.setData(ema20Data);
		ema50Series?.setData(ema50Data);
		ema200Series?.setData(ema200Data);
		rsiSeries?.setData(rsiData);

		sessionPrimitive?.setData(sortedCandles, marketStore.timeframe, showSession);

		const renderKey = `${marketStore.exchange}_${sortedCandles[0]?.symbol || ''}_${marketStore.timeframe}`;
		if (renderKey !== lastRenderedKey) {
			lastRenderedKey = renderKey;
			setTimeout(() => {
				chart?.timeScale().fitContent();
			}, 40);
		}

		updatePriceLines();
	}

	function updatePriceLines() {
		if (!candleSeries) return;

		for (const pl of priceLines) {
			try {
				candleSeries.removePriceLine(pl);
			} catch {
				// Ignore already-removed price lines during chart refresh.
			}
		}
		priceLines = [];

		if (showPdhL) {
			if (levels.pdh) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: levels.pdh,
						color: 'rgba(56, 189, 248, 0.7)',
						lineWidth: 1,
						lineStyle: LineStyle.Dashed,
						axisLabelVisible: true,
						title: 'PDH'
					})
				);
			}
			if (levels.pdl) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: levels.pdl,
						color: 'rgba(56, 189, 248, 0.7)',
						lineWidth: 1,
						lineStyle: LineStyle.Dashed,
						axisLabelVisible: true,
						title: 'PDL'
					})
				);
			}
		}

		if (showPwhL) {
			if (levels.pwh) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: levels.pwh,
						color: 'rgba(167, 139, 250, 0.7)',
						lineWidth: 1,
						lineStyle: LineStyle.Dashed,
						axisLabelVisible: true,
						title: 'PWH'
					})
				);
			}
			if (levels.pwl) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: levels.pwl,
						color: 'rgba(167, 139, 250, 0.7)',
						lineWidth: 1,
						lineStyle: LineStyle.Dashed,
						axisLabelVisible: true,
						title: 'PWL'
					})
				);
			}
		}

		if (
			showSignalLevels &&
			signal &&
			(signal.direction === 'LONG' || signal.direction === 'SHORT')
		) {
			if (signal.entry > 0) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: signal.entry,
						color: '#38bdf8',
						lineWidth: 1,
						lineStyle: LineStyle.Dashed,
						axisLabelVisible: true,
						title: `ENTRY`
					})
				);
			}
			if (signal.stopLoss > 0) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: signal.stopLoss,
						color: '#f43f5e',
						lineWidth: 2,
						lineStyle: LineStyle.Solid,
						axisLabelVisible: true,
						title: `SL`
					})
				);
			}
			if (signal.takeProfit > 0) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: signal.takeProfit,
						color: '#10b981',
						lineWidth: 2,
						lineStyle: LineStyle.Solid,
						axisLabelVisible: true,
						title: `TP +${signal.riskReward}R`
					})
				);
			}
		}

		if (showFvgOb && candles.length >= 5) {
			const { demandOb, supplyOb } = getNearestOrderBlocks(candles);
			const fvgs = findFairValueGaps(candles);
			const currentPrice = candles[candles.length - 1].close;

			const demandFvg = fvgs.find(
				(f) => f.type === 'BULLISH' && !f.isMitigated && f.top <= currentPrice
			);
			const supplyFvg = fvgs.find(
				(f) => f.type === 'BEARISH' && !f.isMitigated && f.bottom >= currentPrice
			);

			if (demandFvg) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: demandFvg.top,
						color: 'rgba(56, 189, 248, 0.75)',
						lineWidth: 1,
						lineStyle: LineStyle.Dotted,
						axisLabelVisible: true,
						title: 'FVG+'
					})
				);
			}
			if (supplyFvg) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: supplyFvg.bottom,
						color: 'rgba(245, 158, 11, 0.75)',
						lineWidth: 1,
						lineStyle: LineStyle.Dotted,
						axisLabelVisible: true,
						title: 'FVG-'
					})
				);
			}
			if (demandOb) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: demandOb.top,
						color: 'rgba(16, 185, 129, 0.85)',
						lineWidth: 1,
						lineStyle: LineStyle.Dotted,
						axisLabelVisible: true,
						title: 'OB+'
					})
				);
			}
			if (supplyOb) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: supplyOb.bottom,
						color: 'rgba(244, 63, 94, 0.85)',
						lineWidth: 1,
						lineStyle: LineStyle.Dotted,
						axisLabelVisible: true,
						title: 'OB-'
					})
				);
			}
		}
	}

	function handleExchangeSelect(e: Event) {
		const val = (e.target as HTMLSelectElement).value as ExchangeId;
		marketStore.setExchange(val);
	}
</script>

<div
	class="flex h-full w-full flex-col overflow-hidden rounded-xl border border-zinc-800/90 bg-[#060908]"
>
	<!-- Row 1: Symbol, Exchange & Timeframes -->
	<div
		class="flex flex-wrap items-center gap-2 border-b border-zinc-800/80 bg-zinc-950/80 px-3 py-2 text-xs"
	>
		<button
			type="button"
			onclick={() => onOpenSearch?.()}
			class="flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-900 px-2.5 py-1 font-mono font-bold text-zinc-100 transition-colors hover:border-zinc-500"
			title="Ganti coin (⌘K)"
		>
			<Search class="h-3 w-3 text-zinc-400" />
			<span>{marketStore.symbol.replace('USDT', '')}</span>
			<span class="font-normal text-zinc-500">/USDT</span>
			<ChevronDown class="h-3 w-3 text-zinc-500" />
		</button>

		<select
			aria-label="Pilih exchange"
			value={marketStore.exchange}
			onchange={handleExchangeSelect}
			class="cursor-pointer rounded-lg border border-zinc-700/80 bg-zinc-900 px-2.5 py-1 font-mono text-[11px] font-medium text-amber-300 focus:border-zinc-500 focus:outline-none"
		>
			{#each VALID_EXCHANGES as ex (ex)}
				<option value={ex}>{EXCHANGE_META[ex].label}</option>
			{/each}
		</select>

		<div class="flex flex-wrap items-center gap-0.5 font-mono">
			{#each VALID_TIMEFRAMES as tf (tf)}
				<button
					type="button"
					onclick={() => marketStore.setTimeframe(tf)}
					disabled={marketStore.loading}
					class="cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium transition-colors {marketStore.timeframe ===
					tf
						? 'border border-emerald-500/50 bg-emerald-500/20 font-bold text-emerald-300'
						: 'text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-200'} disabled:opacity-50"
				>
					{TIMEFRAME_LABELS[tf]}
				</button>
			{/each}
		</div>

		<div class="ml-auto flex items-center gap-2 font-mono text-[11px]">
			<span
				class="rounded-md border border-zinc-800 bg-zinc-900/90 px-2 py-0.5 text-zinc-300"
				title="Sisa waktu penutupan candle"
			>
				{candleCountdown}
			</span>
			<a
				href={resolve('/signals')}
				class="flex items-center gap-1 rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-sky-300 transition-colors hover:bg-sky-500/20"
			>
				<Activity class="h-3 w-3" />
				<span>Signal</span>
			</a>
		</div>
	</div>

	<!-- Row 2: Overlays & Indicators -->
	<div
		class="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/70 bg-zinc-950/60 px-3 py-1.5 font-mono text-[11px]"
	>
		<div class="flex flex-wrap items-center gap-1.5">
			<button
				type="button"
				onclick={() => (showEma = !showEma)}
				class="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 transition-colors {showEma
					? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				<span>EMA 20/50/200</span>
			</button>

			<button
				type="button"
				onclick={() => (showRsi = !showRsi)}
				class="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 transition-colors {showRsi
					? 'border border-indigo-500/40 bg-indigo-500/20 text-indigo-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				<span>RSI (14)</span>
				<span class="rounded bg-zinc-800 px-1 text-[9px] text-zinc-300">{activeIndicatorCount}</span
				>
			</button>

			<button
				type="button"
				onclick={() => (showSession = !showSession)}
				class="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 transition-colors {showSession
					? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				<Clock class="h-3 w-3" />
				<span>Sesi</span>
			</button>

			<button
				type="button"
				onclick={() => (showPdhL = !showPdhL)}
				class="cursor-pointer rounded-md px-2 py-0.5 transition-colors {showPdhL
					? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				PDH/L
			</button>

			<button
				type="button"
				onclick={() => (showPwhL = !showPwhL)}
				class="cursor-pointer rounded-md px-2 py-0.5 transition-colors {showPwhL
					? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				PWH/L
			</button>

			<button
				type="button"
				onclick={() => (showVolume = !showVolume)}
				class="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 transition-colors {showVolume
					? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				<BarChart3 class="h-3 w-3" />
				<span>Volume</span>
			</button>

			<button
				type="button"
				onclick={() => (showFvgOb = !showFvgOb)}
				class="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 transition-colors {showFvgOb
					? 'border border-amber-500/40 bg-amber-500/15 text-amber-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				<Layers class="h-3 w-3" />
				<span>SMC</span>
			</button>

			<button
				type="button"
				onclick={() => (showSignalLevels = !showSignalLevels)}
				class="cursor-pointer rounded-md px-2 py-0.5 transition-colors {showSignalLevels
					? 'border border-sky-500/40 bg-sky-500/15 text-sky-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				Entry/SL/TP
			</button>
		</div>

		<div class="flex items-center gap-2 text-[10px]">
			<span class="flex items-center gap-1.5">
				<span
					class="inline-block h-1.5 w-1.5 rounded-full {marketStore.wsStatus === 'CONNECTED'
						? 'animate-pulse bg-emerald-400'
						: marketStore.wsStatus === 'CONNECTING'
							? 'bg-amber-400'
							: 'bg-rose-400'}"
				></span>
				<span
					class={marketStore.wsStatus === 'CONNECTED'
						? 'font-semibold text-emerald-400'
						: 'text-zinc-400'}
				>
					{marketStore.wsStatus === 'CONNECTED'
						? `LIVE${marketStore.wsLatencyMs !== null ? ` · ${marketStore.wsLatencyMs}ms` : ''}`
						: marketStore.wsStatus}
				</span>
			</span>
		</div>
	</div>

	<!-- Chart Canvas + In-Chart OHLC Overlay -->
	<div class="relative min-h-[420px] w-full flex-1">
		<div bind:this={chartContainer} class="h-full w-full"></div>

		<!-- Top-left OHLC & Session Legend -->
		<div
			class="pointer-events-none absolute top-2.5 left-3 z-10 flex flex-col gap-1 font-mono text-[11px]"
		>
			<div
				class="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded bg-[#060908]/75 px-2 py-0.5 backdrop-blur-xs"
			>
				<span class="font-bold text-zinc-100">{marketStore.symbol.replace('USDT', '')}</span>
				<span class="text-zinc-400">
					· {EXCHANGE_META[marketStore.exchange].badge} · {TIMEFRAME_LABELS[marketStore.timeframe]}
				</span>
				{#if displayOhlc}
					<span class="text-zinc-400">
						O <span class="text-zinc-200">{formatPrice(displayOhlc.open)}</span>
					</span>
					<span class="text-zinc-400">
						H <span class="text-emerald-400">{formatPrice(displayOhlc.high)}</span>
					</span>
					<span class="text-zinc-400">
						L <span class="text-rose-400">{formatPrice(displayOhlc.low)}</span>
					</span>
					<span class="text-zinc-400">
						C <span class="text-zinc-100">{formatPrice(displayOhlc.close)}</span>
					</span>
					<span
						class={displayOhlc.changePct >= 0
							? 'font-semibold text-emerald-400'
							: 'font-semibold text-rose-400'}
					>
						{displayOhlc.changePct >= 0 ? '+' : ''}{displayOhlc.changePct.toFixed(2)}%
					</span>
				{/if}
			</div>

			{#if showSession}
				<div class="flex items-center gap-3 px-2 text-[10px]">
					<span class="flex items-center gap-1 text-sky-400">
						<span class="inline-block h-1.5 w-2.5 rounded-xs bg-sky-400/60"></span> Tokyo
					</span>
					<span class="flex items-center gap-1 text-amber-400">
						<span class="inline-block h-1.5 w-2.5 rounded-xs bg-amber-400/60"></span> London
					</span>
					<span class="flex items-center gap-1 text-pink-400">
						<span class="inline-block h-1.5 w-2.5 rounded-xs bg-pink-400/60"></span> New York
					</span>
				</div>
			{/if}
		</div>

		<!-- Loading / Error State -->
		{#if marketStore.error && candles.length === 0}
			<div
				class="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-zinc-950/90 p-6 text-center"
			>
				<AlertTriangle class="h-8 w-8 text-rose-400" />
				<div class="text-sm font-semibold text-zinc-100">
					Gagal memuat data dari {EXCHANGE_META[marketStore.exchange].label}
				</div>
				<p class="max-w-md font-mono text-xs text-zinc-400">{marketStore.error}</p>
				<div class="flex items-center gap-2">
					<button
						type="button"
						onclick={() => marketStore.fetchMarketData()}
						class="flex cursor-pointer items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-white"
					>
						<RefreshCw class="h-3.5 w-3.5" /> Coba lagi
					</button>
					{#if marketStore.exchange === 'bybit_perp'}
						<button
							type="button"
							onclick={() => marketStore.setExchange('binance_perp')}
							class="cursor-pointer rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
						>
							Pindah ke Binance Perp
						</button>
					{/if}
				</div>
			</div>
		{:else if marketStore.loading && candles.length === 0}
			<div
				class="absolute inset-0 z-20 flex items-center justify-center bg-zinc-950/70 font-mono text-xs text-zinc-400"
			>
				<RefreshCw class="mr-2 h-4 w-4 animate-spin" /> Memuat chart {marketStore.symbol}...
			</div>
		{/if}
	</div>

	<!-- Bottom Status Strip -->
	<div
		class="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 bg-zinc-950/90 px-3 py-1.5 font-mono text-[10px] text-zinc-400"
	>
		<div class="flex items-center gap-3">
			<span class={marketStore.wsStatus === 'CONNECTED' ? 'text-emerald-400' : 'text-zinc-500'}>
				● {marketStore.wsStatus === 'CONNECTED'
					? `LIVE${marketStore.wsLatencyMs !== null ? ` · ${marketStore.wsLatencyMs}ms` : ''}`
					: marketStore.wsStatus}
			</span>
			<span>{sessionStatus}</span>
		</div>

		<div class="flex items-center gap-3">
			<span>{EXCHANGE_META[marketStore.exchange].label}</span>
			<span class="text-zinc-200">{wibTimeText} WIB</span>
			<span class="hidden text-zinc-500 md:inline">scroll = zoom · drag = geser</span>
		</div>
	</div>
</div>
