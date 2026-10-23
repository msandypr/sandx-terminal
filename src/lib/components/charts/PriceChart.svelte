<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import {
		createChart,
		CandlestickSeries,
		LineSeries,
		HistogramSeries,
		ColorType,
		LineStyle,
		type IChartApi,
		type ISeriesApi
	} from 'lightweight-charts';
	import type { Candle, Timeframe } from '$lib/types/market';
	import type { Signal } from '$lib/types/signal';
	import type { ComputedIndicators } from '$lib/indicators';
	import { getPricePrecision, formatPrice } from '$lib/utils';
	import { marketStore } from '$lib/stores/market.svelte';
	import { findFairValueGaps, getNearestOrderBlocks } from '$lib/indicators';

	let {
		candles = [],
		indicators = null,
		signal = null,
		latestTick = null
	}: {
		candles: Candle[];
		indicators: ComputedIndicators | null;
		signal: Signal | null;
		latestTick?: Candle | null;
	} = $props();

	let chartContainer: HTMLDivElement;
	let chart: IChartApi | null = null;
	let candleSeries: ISeriesApi<'Candlestick'> | null = null;
	let volumeSeries: ISeriesApi<'Histogram'> | null = null;
	let ema20Series: ISeriesApi<'Line'> | null = null;
	let ema50Series: ISeriesApi<'Line'> | null = null;
	let ema200Series: ISeriesApi<'Line'> | null = null;
	let rsiSeries: ISeriesApi<'Line'> | null = null;

	let priceLines: any[] = [];
	let showEma = $state(true);
	let showLevels = $state(true);
	let showRsi = $state(true);
	let showFvgOb = $state(true);
	let lastRenderedSymbol = '';

	onMount(() => {
		if (!chartContainer) return;

		chart = createChart(chartContainer, {
			layout: {
				background: { type: ColorType.Solid, color: '#09090b' },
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
				borderColor: '#27272a',
				timeVisible: true,
				secondsVisible: false,
				fixLeftEdge: false,
				fixRightEdge: false,
				rightOffset: 12,
				barSpacing: 8,
				minBarSpacing: 0.05
			},
			rightPriceScale: {
				borderColor: '#27272a',
				scaleMargins: { top: 0.08, bottom: 0.15 },
				entireTextOnly: true
			}
		});

		// Volume Series (at bottom of main pane)
		volumeSeries = chart.addSeries(HistogramSeries, {
			color: '#27272a',
			priceFormat: { type: 'volume' },
			priceScaleId: 'volume'
		});

		chart.priceScale('volume').applyOptions({
			scaleMargins: { top: 0.82, bottom: 0 }
		});

		// Candlestick Series (Clean Emerald / Rose)
		candleSeries = chart.addSeries(CandlestickSeries, {
			upColor: '#10b981',
			downColor: '#f43f5e',
			borderUpColor: '#10b981',
			borderDownColor: '#f43f5e',
			wickUpColor: '#10b981',
			wickDownColor: '#f43f5e'
		});

		// EMA Lines (Distinct, clean semantic colors)
		ema20Series = chart.addSeries(LineSeries, {
			color: '#38bdf8', // Sky
			lineWidth: 1,
			title: 'EMA 20',
			priceLineVisible: false
		});

		ema50Series = chart.addSeries(LineSeries, {
			color: '#a78bfa', // Violet
			lineWidth: 1,
			title: 'EMA 50',
			priceLineVisible: false
		});

		ema200Series = chart.addSeries(LineSeries, {
			color: '#f59e0b', // Amber
			lineWidth: 2,
			title: 'EMA 200',
			priceLineVisible: false
		});

		// RSI Series on Pane 1 (Dedicated oscillator sub-pane)
		rsiSeries = chart.addSeries(
			LineSeries,
			{
				color: '#818cf8',
				lineWidth: 1,
				title: 'RSI 14',
				priceFormat: {
					type: 'custom',
					formatter: (v: number) => v.toFixed(1)
				}
			},
			1
		);

		// Reference threshold lines for RSI (70 Overbought, 30 Oversold)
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

		// Proportion panes: 78% Candlestick & EMAs, 22% RSI Oscillator
		try {
			const panes = chart.panes();
			if (panes.length > 1) {
				panes[0].setStretchFactor(3.8);
				panes[1].setStretchFactor(1.2);
			}
		} catch (e) {
			console.warn('[Chart Panes Warn]', e);
		}

		updateChartData();

		const handleResize = () => {
			if (chart && chartContainer) {
				chart.applyOptions({
					width: chartContainer.clientWidth,
					height: chartContainer.clientHeight
				});
			}
		};

		window.addEventListener('resize', handleResize);
		handleResize();

		return () => {
			window.removeEventListener('resize', handleResize);
			chart?.remove();
		};
	});

	// Re-render data when props change
	$effect(() => {
		if (candles) {
			updateChartData();
		}
	});

	// Stream live candle tick smoothly into TradingView chart
	$effect(() => {
		if (latestTick && candleSeries && volumeSeries) {
			const time = Math.floor(latestTick.timestamp / 1000) as any;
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
					color: latestTick.close >= latestTick.open ? 'rgba(16, 185, 129, 0.3)' : 'rgba(244, 63, 94, 0.3)'
				});
			} catch (e) {
				// Time order safety
			}
		}
	});

	$effect(() => {
		if (showEma !== undefined) {
			ema20Series?.applyOptions({ visible: showEma });
			ema50Series?.applyOptions({ visible: showEma });
			ema200Series?.applyOptions({ visible: showEma });
		}
	});

	$effect(() => {
		if (showRsi !== undefined && rsiSeries) {
			rsiSeries.applyOptions({ visible: showRsi });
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
			} catch (e) {}
		}
	});

	$effect(() => {
		if (showLevels !== undefined || signal) {
			updatePriceLines();
		}
	});

	function updateChartData() {
		if (!candleSeries || !volumeSeries || candles.length === 0) return;

		// Deduplicate and format candles sorted by time
		const candleData: any[] = [];
		const volumeData: any[] = [];
		const ema20Data: any[] = [];
		const ema50Data: any[] = [];
		const ema200Data: any[] = [];
		const rsiData: any[] = [];

		const sortedCandles = [...candles].sort((a, b) => a.timestamp - b.timestamp);

		for (let i = 0; i < sortedCandles.length; i++) {
			const c = sortedCandles[i];
			const time = Math.floor(c.timestamp / 1000) as any;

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
				color: c.close >= c.open ? 'rgba(16, 185, 129, 0.3)' : 'rgba(244, 63, 94, 0.3)'
			});

			if (indicators) {
				if (indicators.ema20Series[i] !== null) {
					ema20Data.push({ time, value: indicators.ema20Series[i] });
				}
				if (indicators.ema50Series[i] !== null) {
					ema50Data.push({ time, value: indicators.ema50Series[i] });
				}
				if (indicators.ema200Series[i] !== null) {
					ema200Data.push({ time, value: indicators.ema200Series[i] });
				}
				if (indicators.rsiSeries && indicators.rsiSeries[i] !== null && indicators.rsiSeries[i] !== undefined) {
					rsiData.push({ time, value: indicators.rsiSeries[i] });
				}
			}
		}

		// Dynamically adjust price precision to avoid rounding bugs on micro-cap / sub-dollar assets
		const latestPrice = sortedCandles[sortedCandles.length - 1]?.close || 1;
		const { precision, minMove } = getPricePrecision(latestPrice);

		candleSeries.applyOptions({
			priceFormat: {
				type: 'price',
				precision,
				minMove
			}
		});

		ema20Series?.applyOptions({
			priceFormat: {
				type: 'price',
				precision,
				minMove
			}
		});

		ema50Series?.applyOptions({
			priceFormat: {
				type: 'price',
				precision,
				minMove
			}
		});

		ema200Series?.applyOptions({
			priceFormat: {
				type: 'price',
				precision,
				minMove
			}
		});

		candleSeries.setData(candleData);
		volumeSeries.setData(volumeData);
		ema20Series?.setData(ema20Data);
		ema50Series?.setData(ema50Data);
		ema200Series?.setData(ema200Data);
		rsiSeries?.setData(rsiData);

		// Fit content automatically when symbol changes
		const currentSym = sortedCandles[0]?.symbol || signal?.symbol || '';
		if (currentSym && currentSym !== lastRenderedSymbol) {
			lastRenderedSymbol = currentSym;
			setTimeout(() => {
				chart?.timeScale().fitContent();
			}, 50);
		}

		updatePriceLines();
	}

	function updatePriceLines() {
		if (!candleSeries) return;

		// Remove old price lines
		for (const pl of priceLines) {
			try {
				candleSeries.removePriceLine(pl);
			} catch (e) {}
		}
		priceLines = [];

		// 1. Trade Levels (Entry, SL, TP)
		if (showLevels && signal && (signal.direction === 'LONG' || signal.direction === 'SHORT')) {
			// Entry Line (Sky)
			if (signal.entry > 0) {
				const entryLine = candleSeries.createPriceLine({
					price: signal.entry,
					color: '#38bdf8',
					lineWidth: 1,
					lineStyle: LineStyle.Dashed,
					axisLabelVisible: true,
					title: `ENTRY: $${formatPrice(signal.entry)}`
				});
				priceLines.push(entryLine);
			}

			// SL Line (Rose)
			if (signal.stopLoss > 0) {
				const slLine = candleSeries.createPriceLine({
					price: signal.stopLoss,
					color: '#f43f5e',
					lineWidth: 2,
					lineStyle: LineStyle.Solid,
					axisLabelVisible: true,
					title: `SL: $${formatPrice(signal.stopLoss)}`
				});
				priceLines.push(slLine);
			}

			// TP Line (Emerald)
			if (signal.takeProfit > 0) {
				const tpLine = candleSeries.createPriceLine({
					price: signal.takeProfit,
					color: '#10b981',
					lineWidth: 2,
					lineStyle: LineStyle.Solid,
					axisLabelVisible: true,
					title: `TP: $${formatPrice(signal.takeProfit)} (+${signal.riskReward}R)`
				});
				priceLines.push(tpLine);
			}
		}

		// 2. SMC Institutional Zones (Order Blocks & Fair Value Gaps)
		if (showFvgOb && candles.length >= 5) {
			const { demandOb, supplyOb } = getNearestOrderBlocks(candles);
			const fvgs = findFairValueGaps(candles);
			const currentPrice = candles[candles.length - 1].close;

			const unmitigatedDemandFvg = fvgs.find(
				(f) => f.type === 'BULLISH' && !f.isMitigated && f.top <= currentPrice
			);
			const unmitigatedSupplyFvg = fvgs.find(
				(f) => f.type === 'BEARISH' && !f.isMitigated && f.bottom >= currentPrice
			);

			// Bullish FVG Demand
			if (unmitigatedDemandFvg) {
				const fvgTopLine = candleSeries.createPriceLine({
					price: unmitigatedDemandFvg.top,
					color: 'rgba(56, 189, 248, 0.75)',
					lineWidth: 1,
					lineStyle: LineStyle.Dashed,
					axisLabelVisible: true,
					title: `FVG Demand: $${formatPrice(unmitigatedDemandFvg.top)}`
				});
				priceLines.push(fvgTopLine);
			}

			// Bearish FVG Supply
			if (unmitigatedSupplyFvg) {
				const fvgBottomLine = candleSeries.createPriceLine({
					price: unmitigatedSupplyFvg.bottom,
					color: 'rgba(245, 158, 11, 0.75)',
					lineWidth: 1,
					lineStyle: LineStyle.Dashed,
					axisLabelVisible: true,
					title: `FVG Supply: $${formatPrice(unmitigatedSupplyFvg.bottom)}`
				});
				priceLines.push(fvgBottomLine);
			}

			// Bullish Order Block Demand Zone
			if (demandOb) {
				const obLine = candleSeries.createPriceLine({
					price: demandOb.top,
					color: 'rgba(16, 185, 129, 0.85)',
					lineWidth: 1,
					lineStyle: LineStyle.Dotted,
					axisLabelVisible: true,
					title: `OB Demand: $${formatPrice(demandOb.top)}`
				});
				priceLines.push(obLine);
			}

			// Bearish Order Block Supply Zone
			if (supplyOb) {
				const obLine = candleSeries.createPriceLine({
					price: supplyOb.bottom,
					color: 'rgba(244, 63, 94, 0.85)',
					lineWidth: 1,
					lineStyle: LineStyle.Dotted,
					axisLabelVisible: true,
					title: `OB Supply: $${formatPrice(supplyOb.bottom)}`
				});
				priceLines.push(obLine);
			}
		}
	}
</script>

<div class="relative flex h-full w-full flex-col overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/50">
	<!-- Chart Header: Timeframe Selector & Regime Status -->
	<div class="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 px-3.5 py-2 text-xs">
		<div class="flex items-center gap-1 sm:gap-1.5 font-mono">
			<span class="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider mr-1">Timeframe</span>
			{#each (['15m', '1h', '4h', '1d'] as const) as tf}
				<button
					type="button"
					onclick={() => marketStore.setTimeframe(tf)}
					disabled={marketStore.loading}
					class="min-w-[32px] sm:min-w-[38px] rounded-md px-2 py-1 text-[11px] font-mono font-medium transition-colors {marketStore.timeframe === tf ? 'bg-zinc-100 text-zinc-950 font-bold shadow-xs' : 'bg-zinc-800/70 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 border border-zinc-700/50'} disabled:opacity-50 cursor-pointer"
				>
					{tf.toUpperCase()}
				</button>
			{/each}
		</div>

		<!-- Market Regime / Symbol Status on Right -->
		<div class="flex items-center gap-2 font-mono text-[11px]">
			{#if marketStore.regime}
				<span class="inline-block h-1.5 w-1.5 rounded-full {marketStore.regime.regime === 'TRENDING_BULL' ? 'bg-emerald-400 animate-pulse' : marketStore.regime.regime === 'TRENDING_BEAR' ? 'bg-rose-400 animate-pulse' : 'bg-amber-400'}"></span>
				<span class="text-zinc-500 text-[10px] uppercase">Regime:</span>
				<span class="font-medium {marketStore.regime.regime === 'TRENDING_BULL' ? 'text-emerald-400' : marketStore.regime.regime === 'TRENDING_BEAR' ? 'text-rose-400' : 'text-zinc-200'}">
					{marketStore.regime.description}
				</span>
			{:else}
				<span class="text-zinc-500 text-[10px]">Realtime Chart</span>
			{/if}
		</div>
	</div>

	<!-- Chart Canvas Container (Responsive height) -->
	<div bind:this={chartContainer} class="h-[380px] sm:h-[430px] lg:h-[480px] w-full min-h-[350px] flex-1"></div>

	<!-- Chart Footer: Indicator Controls & Chart Helpers -->
	<div class="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 bg-zinc-950/40 px-3.5 py-1.5 text-xs">
		<div class="flex items-center gap-1.5 font-mono">
			<span class="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider mr-1">Overlays:</span>
			<button
				type="button"
				onclick={() => (showEma = !showEma)}
				class="flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] transition-colors {showEma ? 'bg-zinc-800 text-zinc-100 border border-zinc-700/60' : 'bg-zinc-900/60 text-zinc-500 border border-zinc-800/80 hover:text-zinc-300'}"
			>
				EMA 20/50/200
			</button>
			<button
				type="button"
				onclick={() => {
					showLevels = !showLevels;
					updatePriceLines();
				}}
				class="flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] transition-colors {showLevels ? 'bg-zinc-800 text-zinc-100 border border-zinc-700/60' : 'bg-zinc-900/60 text-zinc-500 border border-zinc-800/80 hover:text-zinc-300'}"
			>
				Trade Levels
			</button>
			<button
				type="button"
				onclick={() => {
					showFvgOb = !showFvgOb;
					updatePriceLines();
				}}
				class="flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] transition-colors {showFvgOb ? 'bg-amber-950/80 text-amber-300 border border-amber-700/60' : 'bg-zinc-900/60 text-zinc-500 border border-zinc-800/80 hover:text-zinc-300'}"
			>
				SMC (FVG & OB)
			</button>
			<button
				type="button"
				onclick={() => (showRsi = !showRsi)}
				class="flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] transition-colors {showRsi ? 'bg-indigo-950/80 text-indigo-300 border border-indigo-700/60' : 'bg-zinc-900/60 text-zinc-500 border border-zinc-800/80 hover:text-zinc-300'}"
			>
				RSI Sub-Pane
			</button>
		</div>

		<div class="hidden sm:flex items-center gap-2 font-mono text-[10px] text-zinc-500">
			<span>Scroll to Zoom</span>
			<span>•</span>
			<span>Drag to Pan</span>
		</div>
	</div>
</div>
