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
		type FvgZone,
		type KeyPriceLevels
	} from '$lib/types/market';
	import type { Signal } from '$lib/types/signal';
	import {
		findFairValueGaps,
		findOrderBlocks,
		type ComputedIndicators,
		type OrderBlockZone
	} from '$lib/indicators';
	import { computeIctBias } from '$lib/analysis/ict';
	import { getPricePrecision, formatPrice } from '$lib/utils';
	import { marketStore } from '$lib/stores/market.svelte';
	import { getWorldMarketStatus } from '$lib/analysis/session';
	import { SessionShadingPrimitive } from './session-primitive';
	import {
		ChartOverlaysPrimitive,
		type ChartDrawing,
		type DrawingPoint,
		type DrawingTool
	} from './overlays-primitive';
	import {
		Search,
		ChevronDown,
		Clock,
		BarChart3,
		RefreshCw,
		AlertTriangle,
		Activity,
		Crosshair,
		TrendingUp,
		MoveUpRight,
		Minus,
		Square,
		Ruler,
		Magnet,
		Undo2,
		Eye,
		EyeOff,
		Trash2
	} from 'lucide-svelte';

	const EMPTY_LEVELS: KeyPriceLevels = {
		pdh: null,
		pdl: null,
		do: null,
		pwh: null,
		pwl: null,
		wo: null
	};

	let {
		candles = [],
		indicators = null,
		signal = null,
		levels = EMPTY_LEVELS,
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
	let overlaysPrimitive: ChartOverlaysPrimitive | null = null;

	let priceLines: IPriceLine[] = [];
	let showEma = $state(true);
	let showRsi = $state(false);
	let showSession = $state(true);
	let showPdhL = $state(true);
	let showPwhL = $state(true);
	let showVolume = $state(true);
	let showIct = $state(true);
	let showFvg = $state(true);
	let showOb = $state(true);
	let showSignalLevels = $state(false);
	let lastRenderedKey = '';

	// Drawing toolbar state
	let activeTool = $state<DrawingTool>('cursor');
	let magnetEnabled = $state(true);
	let showDrawings = $state(true);
	let drawings = $state<ChartDrawing[]>([]);
	let pendingPoint = $state<DrawingPoint | null>(null);
	let previewPoint = $state<DrawingPoint | null>(null);
	let selectedDrawingId = $state<string | null>(null);
	let loadedStorageKey = '';

	let storageKey = $derived(`sandx_drawings_${marketStore.exchange}_${marketStore.symbol}`);

	let hoveredOhlc = $state<{
		open: number;
		high: number;
		low: number;
		close: number;
		changePct: number;
	} | null>(null);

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

	let ictBias = $derived(computeIctBias(candles, indicators?.structure ?? null, levels));

	let fvgZones = $derived.by<FvgZone[]>(() => {
		if (candles.length < 5) return [];
		const cur = candles[candles.length - 1].close;
		const unmit = findFairValueGaps(candles).filter((f) => !f.isMitigated);
		const byDist = (a: FvgZone, b: FvgZone) =>
			Math.abs(cur - a.midpoint) - Math.abs(cur - b.midpoint);
		const bulls = unmit
			.filter((f) => f.type === 'BULLISH')
			.sort(byDist)
			.slice(0, 4);
		const bears = unmit
			.filter((f) => f.type === 'BEARISH')
			.sort(byDist)
			.slice(0, 4);
		return [...bulls, ...bears];
	});

	let obZones = $derived.by<OrderBlockZone[]>(() => {
		if (candles.length < 8) return [];
		const cur = candles[candles.length - 1].close;
		const unmit = findOrderBlocks(candles, 120).filter((b) => !b.isMitigated);
		const byDist = (a: OrderBlockZone, b: OrderBlockZone) =>
			Math.abs(cur - a.midpoint) - Math.abs(cur - b.midpoint);
		const demand = unmit
			.filter((b) => b.type === 'BULLISH')
			.sort(byDist)
			.slice(0, 3);
		const supply = unmit
			.filter((b) => b.type === 'BEARISH')
			.sort(byDist)
			.slice(0, 3);
		return [...demand, ...supply];
	});

	let previewDrawing = $derived.by<ChartDrawing | null>(() => {
		if (activeTool === 'cursor' || !pendingPoint || !previewPoint) return null;
		return {
			id: '__preview__',
			type: activeTool,
			p1: pendingPoint,
			p2: previewPoint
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

	function loadDrawings(key: string) {
		if (typeof window === 'undefined') return;
		try {
			const raw = localStorage.getItem(key);
			drawings = raw ? (JSON.parse(raw) as ChartDrawing[]) : [];
		} catch {
			drawings = [];
		}
		pendingPoint = null;
		previewPoint = null;
		selectedDrawingId = null;
	}

	function persistDrawings() {
		if (typeof window === 'undefined') return;
		try {
			localStorage.setItem(storageKey, JSON.stringify(drawings));
		} catch {
			// Ignore storage quota or private-mode errors.
		}
	}

	function selectTool(tool: DrawingTool) {
		activeTool = tool;
		pendingPoint = null;
		previewPoint = null;
		if (tool !== 'cursor') selectedDrawingId = null;
	}

	function undoDrawing() {
		if (drawings.length === 0) return;
		drawings = drawings.slice(0, -1);
		selectedDrawingId = null;
		persistDrawings();
	}

	function deleteSelectedOrClear() {
		if (selectedDrawingId) {
			drawings = drawings.filter((d) => d.id !== selectedDrawingId);
			selectedDrawingId = null;
			persistDrawings();
			return;
		}
		if (drawings.length > 0) {
			drawings = [];
			persistDrawings();
		}
	}

	function clearAllDrawings() {
		if (drawings.length === 0) return;
		drawings = [];
		selectedDrawingId = null;
		pendingPoint = null;
		previewPoint = null;
		persistDrawings();
	}

	function pointFromPointerEvent(e: MouseEvent): DrawingPoint | null {
		if (!chart || !candleSeries || !chartContainer) return null;
		const rect = chartContainer.getBoundingClientRect();
		const x = e.clientX - rect.left;
		const y = e.clientY - rect.top;

		const timeScale = chart.timeScale();
		const priceRaw = candleSeries.coordinateToPrice(y);
		if (priceRaw === null) return null;

		let unixSec: number;
		const timeVal = timeScale.coordinateToTime(x);
		if (timeVal !== null) {
			unixSec = Number(timeVal);
		} else {
			const logical = timeScale.coordinateToLogical(x);
			const last = candles[candles.length - 1];
			const tfSec = TIMEFRAME_SECONDS[marketStore.timeframe] ?? 3600;
			if (logical !== null && last && candles.length > 0) {
				const lastIdx = candles.length - 1;
				unixSec = Math.floor(last.timestamp / 1000) + Math.round(logical - lastIdx) * tfSec;
			} else {
				return null;
			}
		}

		let price = Number(priceRaw);
		if (magnetEnabled && candles.length > 0) {
			const targetMs = unixSec * 1000;
			let closest = candles[0];
			let minDt = Math.abs(closest.timestamp - targetMs);
			for (let i = 1; i < candles.length; i++) {
				const dt = Math.abs(candles[i].timestamp - targetMs);
				if (dt < minDt) {
					minDt = dt;
					closest = candles[i];
				}
			}
			const candidates = [closest.open, closest.high, closest.low, closest.close];
			let best = price;
			let bestDy = Infinity;
			for (const p of candidates) {
				const cy = candleSeries.priceToCoordinate(p);
				if (cy !== null) {
					const dy = Math.abs(cy - y);
					if (dy < bestDy) {
						bestDy = dy;
						best = p;
					}
				}
			}
			if (bestDy <= 24) price = best;
		}

		return { time: unixSec, price };
	}

	function handleDrawingClick(e: MouseEvent) {
		if (activeTool === 'cursor') return;
		const pt = pointFromPointerEvent(e);
		if (!pt) return;

		if (activeTool === 'hline') {
			drawings = [
				...drawings,
				{
					id: crypto.randomUUID(),
					type: 'hline',
					p1: pt,
					p2: pt,
					color: '#38bdf8'
				}
			];
			persistDrawings();
			activeTool = 'cursor';
			pendingPoint = null;
			previewPoint = null;
			return;
		}

		if (!pendingPoint) {
			pendingPoint = pt;
			previewPoint = pt;
			return;
		}

		drawings = [
			...drawings,
			{
				id: crypto.randomUUID(),
				type: activeTool,
				p1: pendingPoint,
				p2: pt,
				color: activeTool === 'trendline' || activeTool === 'ray' ? '#facc15' : undefined
			}
		];
		persistDrawings();
		pendingPoint = null;
		previewPoint = null;
		activeTool = 'cursor';
	}

	function handleDrawingMove(e: MouseEvent) {
		if (activeTool === 'cursor' || !pendingPoint) return;
		const pt = pointFromPointerEvent(e);
		if (pt) previewPoint = pt;
	}

	function handleGlobalKeydown(e: KeyboardEvent) {
		const target = e.target as HTMLElement | null;
		if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

		if (e.key === 'Escape') {
			pendingPoint = null;
			previewPoint = null;
			selectedDrawingId = null;
			activeTool = 'cursor';
			return;
		}
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
			if (drawings.length > 0) {
				e.preventDefault();
				undoDrawing();
			}
			return;
		}
		if ((e.key === 'Delete' || e.key === 'Backspace') && selectedDrawingId) {
			e.preventDefault();
			deleteSelectedOrClear();
		}
	}

	onMount(() => {
		clockTimer = setInterval(() => {
			nowMs = Date.now();
		}, 1000);
		window.addEventListener('keydown', handleGlobalKeydown);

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
				rightOffset: 12,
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

		overlaysPrimitive = new ChartOverlaysPrimitive();
		candleSeries.attachPrimitive(overlaysPrimitive);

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

		chart.subscribeClick((param) => {
			if (activeTool !== 'cursor' || !param.point || !overlaysPrimitive) return;
			selectedDrawingId = overlaysPrimitive.findDrawingAt(param.point.x, param.point.y);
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
			window.removeEventListener('keydown', handleGlobalKeydown);
			chart?.remove();
		};
	});

	onDestroy(() => {
		if (clockTimer) clearInterval(clockTimer);
	});

	$effect(() => {
		if (storageKey !== loadedStorageKey) {
			loadedStorageKey = storageKey;
			loadDrawings(storageKey);
		}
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
		overlaysPrimitive?.setState({
			fvgs: fvgZones,
			obs: obZones,
			showFvg,
			showOb,
			drawings,
			previewDrawing,
			selectedId: selectedDrawingId,
			showDrawings,
			tfSeconds: TIMEFRAME_SECONDS[marketStore.timeframe] ?? 3600
		});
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
			showIct !== undefined &&
			showSignalLevels !== undefined &&
			levels &&
			ictBias !== undefined &&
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
						color: 'rgba(56, 189, 248, 0.78)',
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
						color: 'rgba(56, 189, 248, 0.78)',
						lineWidth: 1,
						lineStyle: LineStyle.Dashed,
						axisLabelVisible: true,
						title: 'PDL'
					})
				);
			}
			if (levels.do) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: levels.do,
						color: 'rgba(125, 211, 252, 0.55)',
						lineWidth: 1,
						lineStyle: LineStyle.Dotted,
						axisLabelVisible: true,
						title: 'DO'
					})
				);
			}
		}

		if (showPwhL) {
			if (levels.pwh) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: levels.pwh,
						color: 'rgba(167, 139, 250, 0.78)',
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
						color: 'rgba(167, 139, 250, 0.78)',
						lineWidth: 1,
						lineStyle: LineStyle.Dashed,
						axisLabelVisible: true,
						title: 'PWL'
					})
				);
			}
			if (levels.wo) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: levels.wo,
						color: 'rgba(196, 181, 253, 0.55)',
						lineWidth: 1,
						lineStyle: LineStyle.Dotted,
						axisLabelVisible: true,
						title: 'WO'
					})
				);
			}
		}

		if (showIct && ictBias) {
			priceLines.push(
				candleSeries.createPriceLine({
					price: ictBias.eqLevel,
					color: 'rgba(250, 204, 21, 0.55)',
					lineWidth: 1,
					lineStyle: LineStyle.Dotted,
					axisLabelVisible: true,
					title: 'EQ 50%'
				})
			);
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
						title: 'ENTRY'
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
						title: 'SL'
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
	}

	function handleExchangeSelect(e: Event) {
		const val = (e.target as HTMLSelectElement).value as ExchangeId;
		marketStore.setExchange(val);
	}

	const toolButtonClass = (active: boolean) =>
		`flex h-8 w-8 items-center justify-center rounded-md border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400 ${
			active
				? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
				: 'border-transparent text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-100'
		}`;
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
			class="flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-900 px-2.5 py-1 font-mono font-bold text-zinc-100 transition-colors hover:border-zinc-500 focus-visible:ring-1 focus-visible:ring-emerald-400 focus-visible:outline-none"
			title="Ganti coin (Cmd+K)"
		>
			<Search class="h-3 w-3 text-zinc-400" aria-hidden="true" />
			<span>{marketStore.symbol.replace('USDT', '')}</span>
			<span class="font-normal text-zinc-500">/USDT</span>
			<ChevronDown class="h-3 w-3 text-zinc-500" aria-hidden="true" />
		</button>

		<select
			aria-label="Pilih exchange"
			value={marketStore.exchange}
			onchange={handleExchangeSelect}
			class="cursor-pointer rounded-lg border border-zinc-700/80 bg-zinc-900 px-2.5 py-1 font-mono text-[11px] font-medium text-amber-300 focus:border-zinc-500 focus:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400"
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
					class="cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium transition-colors focus-visible:ring-1 focus-visible:ring-emerald-400 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 {marketStore.timeframe ===
					tf
						? 'border border-emerald-500/50 bg-emerald-500/20 font-bold text-emerald-300'
						: 'text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-200'}"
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
				class="flex items-center gap-1 rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-sky-300 transition-colors hover:bg-sky-500/20 focus-visible:ring-1 focus-visible:ring-sky-400 focus-visible:outline-none"
			>
				<Activity class="h-3 w-3" aria-hidden="true" />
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
				class="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 transition-colors focus-visible:ring-1 focus-visible:ring-emerald-400 focus-visible:outline-none {showEma
					? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				<span>EMA 20/50/200</span>
			</button>

			<button
				type="button"
				onclick={() => (showRsi = !showRsi)}
				class="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 transition-colors focus-visible:ring-1 focus-visible:ring-emerald-400 focus-visible:outline-none {showRsi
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
				class="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 transition-colors focus-visible:ring-1 focus-visible:ring-emerald-400 focus-visible:outline-none {showSession
					? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				<Clock class="h-3 w-3" aria-hidden="true" />
				<span>Sesi</span>
			</button>

			<button
				type="button"
				onclick={() => (showIct = !showIct)}
				class="cursor-pointer rounded-md px-2 py-0.5 transition-colors focus-visible:ring-1 focus-visible:ring-emerald-400 focus-visible:outline-none {showIct
					? 'border border-yellow-500/40 bg-yellow-500/15 text-yellow-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				ICT Bias
			</button>

			<button
				type="button"
				onclick={() => (showFvg = !showFvg)}
				class="cursor-pointer rounded-md px-2 py-0.5 transition-colors focus-visible:ring-1 focus-visible:ring-emerald-400 focus-visible:outline-none {showFvg
					? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				FVG
			</button>

			<button
				type="button"
				onclick={() => (showOb = !showOb)}
				class="cursor-pointer rounded-md px-2 py-0.5 transition-colors focus-visible:ring-1 focus-visible:ring-emerald-400 focus-visible:outline-none {showOb
					? 'border border-teal-500/40 bg-teal-500/15 text-teal-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				Order Block
			</button>

			<button
				type="button"
				onclick={() => (showPdhL = !showPdhL)}
				class="cursor-pointer rounded-md px-2 py-0.5 transition-colors focus-visible:ring-1 focus-visible:ring-emerald-400 focus-visible:outline-none {showPdhL
					? 'border border-sky-500/40 bg-sky-500/15 text-sky-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				Daily (PDH/L/DO)
			</button>

			<button
				type="button"
				onclick={() => (showPwhL = !showPwhL)}
				class="cursor-pointer rounded-md px-2 py-0.5 transition-colors focus-visible:ring-1 focus-visible:ring-emerald-400 focus-visible:outline-none {showPwhL
					? 'border border-violet-500/40 bg-violet-500/15 text-violet-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				Weekly (PWH/L/WO)
			</button>

			<button
				type="button"
				onclick={() => (showVolume = !showVolume)}
				class="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 transition-colors focus-visible:ring-1 focus-visible:ring-emerald-400 focus-visible:outline-none {showVolume
					? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
					: 'border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'}"
			>
				<BarChart3 class="h-3 w-3" aria-hidden="true" />
				<span>Volume</span>
			</button>

			<button
				type="button"
				onclick={() => (showSignalLevels = !showSignalLevels)}
				class="cursor-pointer rounded-md px-2 py-0.5 transition-colors focus-visible:ring-1 focus-visible:ring-emerald-400 focus-visible:outline-none {showSignalLevels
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
						? 'bg-emerald-400'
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

	<!-- Main Workspace: Left Drawing Toolbar + Chart Canvas -->
	<div class="flex min-h-[420px] flex-1 overflow-hidden">
		<!-- Left Drawing Toolbar -->
		<aside
			aria-label="Alat gambar chart"
			class="flex w-10 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-zinc-800/80 bg-zinc-950/90 py-2"
		>
			<button
				type="button"
				class={toolButtonClass(activeTool === 'cursor')}
				onclick={() => selectTool('cursor')}
				aria-label="Cursor dan pilih gambar"
				title="Cursor / Pilih (Esc)"
			>
				<Crosshair class="h-4 w-4" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'trendline')}
				onclick={() => selectTool('trendline')}
				aria-label="Garis tren"
				title="Trendline (2 klik)"
			>
				<TrendingUp class="h-4 w-4" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'ray')}
				onclick={() => selectTool('ray')}
				aria-label="Sinar garis tren"
				title="Ray / Garis memanjang (2 klik)"
			>
				<MoveUpRight class="h-4 w-4" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'hline')}
				onclick={() => selectTool('hline')}
				aria-label="Garis horizontal"
				title="Garis Horizontal (1 klik)"
			>
				<Minus class="h-4 w-4" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'box')}
				onclick={() => selectTool('box')}
				aria-label="Zona kotak"
				title="Zona Kotak / Range (2 klik)"
			>
				<Square class="h-4 w-4" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'fib')}
				onclick={() => selectTool('fib')}
				aria-label="Fibonacci retracement"
				title="Fibonacci Retracement (2 klik)"
			>
				<span class="font-mono text-[10px] font-bold">FIB</span>
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'measure')}
				onclick={() => selectTool('measure')}
				aria-label="Ukur harga dan persen"
				title="Ukur harga, %, dan bar (2 klik)"
			>
				<Ruler class="h-4 w-4" aria-hidden="true" />
			</button>

			<div class="my-1 h-px w-5 bg-zinc-800"></div>

			<button
				type="button"
				class={toolButtonClass(magnetEnabled)}
				onclick={() => (magnetEnabled = !magnetEnabled)}
				aria-label="Magnet tempel ke OHLC"
				aria-pressed={magnetEnabled}
				title="Magnet: tempel ke O/H/L/C"
			>
				<Magnet class="h-4 w-4" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(false)}
				onclick={undoDrawing}
				disabled={drawings.length === 0}
				aria-label="Urungkan gambar terakhir"
				title="Undo (Ctrl+Z)"
			>
				<Undo2 class="h-4 w-4 {drawings.length === 0 ? 'opacity-35' : ''}" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(!showDrawings)}
				onclick={() => (showDrawings = !showDrawings)}
				aria-label={showDrawings ? 'Sembunyikan gambar' : 'Tampilkan gambar'}
				aria-pressed={!showDrawings}
				title={showDrawings ? 'Sembunyikan semua gambar' : 'Tampilkan semua gambar'}
			>
				{#if showDrawings}
					<Eye class="h-4 w-4" aria-hidden="true" />
				{:else}
					<EyeOff class="h-4 w-4" aria-hidden="true" />
				{/if}
			</button>

			<button
				type="button"
				class="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-transparent text-zinc-400 transition-colors hover:bg-rose-950/60 hover:text-rose-300 focus-visible:ring-1 focus-visible:ring-rose-400 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-35"
				onclick={clearAllDrawings}
				disabled={drawings.length === 0}
				aria-label="Hapus semua gambar di simbol ini"
				title="Hapus semua gambar di {marketStore.symbol}"
			>
				<Trash2 class="h-4 w-4" aria-hidden="true" />
			</button>
		</aside>

		<!-- Chart Canvas + Overlays -->
		<div class="relative min-w-0 flex-1">
			<div bind:this={chartContainer} class="h-full w-full"></div>

			{#if activeTool !== 'cursor'}
				<button
					type="button"
					aria-label="Area gambar chart"
					class="absolute inset-0 z-10 cursor-crosshair bg-transparent"
					onclick={handleDrawingClick}
					onmousemove={handleDrawingMove}
				></button>
			{/if}

			<!-- Top-left OHLC, ICT Bias & Legend -->
			<div
				class="pointer-events-none absolute top-2.5 left-3 z-20 flex flex-col gap-1 font-mono text-[11px]"
			>
				<div
					class="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded bg-[#060908]/80 px-2 py-0.5"
				>
					<span class="font-bold text-zinc-100">{marketStore.symbol.replace('USDT', '')}</span>
					<span class="text-zinc-400">
						· {EXCHANGE_META[marketStore.exchange].badge} · {TIMEFRAME_LABELS[
							marketStore.timeframe
						]}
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

				<div class="flex flex-wrap items-center gap-2 px-2 text-[10px]">
					{#if showIct && ictBias}
						<span
							class="rounded border px-1.5 py-0.5 font-semibold {ictBias.bias === 'BULLISH'
								? 'border-emerald-500/40 bg-emerald-950/75 text-emerald-300'
								: ictBias.bias === 'BEARISH'
									? 'border-rose-500/40 bg-rose-950/75 text-rose-300'
									: 'border-zinc-700 bg-zinc-900/80 text-zinc-300'}"
						>
							ICT {ictBias.bias} · {ictBias.zone} · Draw {ictBias.drawOnLiquidity}
						</span>
					{/if}

					{#if showSession}
						<span class="flex items-center gap-1 text-sky-400">
							<span class="inline-block h-1.5 w-2.5 rounded-xs bg-sky-400/60"></span> Tokyo
						</span>
						<span class="flex items-center gap-1 text-amber-400">
							<span class="inline-block h-1.5 w-2.5 rounded-xs bg-amber-400/60"></span> London
						</span>
						<span class="flex items-center gap-1 text-pink-400">
							<span class="inline-block h-1.5 w-2.5 rounded-xs bg-pink-400/60"></span> New York
						</span>
					{/if}

					{#if showFvg}
						<span class="text-emerald-300/90">FVG {fvgZones.length}</span>
					{/if}
					{#if showOb}
						<span class="text-teal-300/90">OB {obZones.length}</span>
					{/if}
				</div>

				{#if activeTool !== 'cursor'}
					<div
						class="w-fit rounded border border-emerald-500/40 bg-zinc-950/90 px-2 py-0.5 text-[10px] text-emerald-300"
					>
						Mode {activeTool.toUpperCase()}: {activeTool === 'hline'
							? 'klik 1 titik'
							: pendingPoint
								? 'klik titik kedua'
								: 'klik titik pertama'} · Esc batal
					</div>
				{/if}
			</div>

			<!-- Loading / Error State -->
			{#if marketStore.error && candles.length === 0}
				<div
					class="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-zinc-950/90 p-6 text-center"
				>
					<AlertTriangle class="h-8 w-8 text-rose-400" aria-hidden="true" />
					<div class="text-sm font-semibold text-zinc-100">
						Gagal memuat data dari {EXCHANGE_META[marketStore.exchange].label}
					</div>
					<p class="max-w-md font-mono text-xs text-zinc-400">{marketStore.error}</p>
					<div class="flex items-center gap-2">
						<button
							type="button"
							onclick={() => marketStore.fetchMarketData()}
							class="flex cursor-pointer items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-white focus-visible:ring-1 focus-visible:ring-emerald-400 focus-visible:outline-none"
						>
							<RefreshCw class="h-3.5 w-3.5" aria-hidden="true" /> Coba lagi
						</button>
						{#if marketStore.exchange === 'bybit_perp'}
							<button
								type="button"
								onclick={() => marketStore.setExchange('binance_perp')}
								class="cursor-pointer rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 focus-visible:ring-1 focus-visible:ring-emerald-400 focus-visible:outline-none"
							>
								Pindah ke Binance Perp
							</button>
						{/if}
					</div>
				</div>
			{:else if marketStore.loading && candles.length === 0}
				<div
					class="absolute inset-0 z-30 flex items-center justify-center bg-zinc-950/70 font-mono text-xs text-zinc-400"
				>
					<RefreshCw class="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> Memuat chart {marketStore.symbol}...
				</div>
			{/if}
		</div>
	</div>

	<!-- Bottom Status Strip -->
	<div
		class="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 bg-zinc-950/90 px-3 py-1.5 font-mono text-[10px] text-zinc-400"
	>
		<div class="flex flex-wrap items-center gap-3">
			<span class={marketStore.wsStatus === 'CONNECTED' ? 'text-emerald-400' : 'text-zinc-500'}>
				● {marketStore.wsStatus === 'CONNECTED'
					? `LIVE${marketStore.wsLatencyMs !== null ? ` · ${marketStore.wsLatencyMs}ms` : ''}`
					: marketStore.wsStatus}
			</span>
			<span>{sessionStatus}</span>
			<span>
				{drawings.length} gambar{selectedDrawingId
					? ' · terpilih (Delete hapus)'
					: ' · tersimpan lokal'}
			</span>
		</div>

		<div class="flex items-center gap-3">
			<span>{EXCHANGE_META[marketStore.exchange].label}</span>
			<span class="text-zinc-200">{wibTimeText} WIB</span>
			<span class="hidden text-zinc-500 md:inline">
				Delete = hapus · Esc = batal · Ctrl+Z = undo · scroll = zoom
			</span>
		</div>
	</div>
</div>
