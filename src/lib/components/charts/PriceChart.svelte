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
		GOLD_SYMBOLS,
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
		ArrowRightFromLine,
		SeparatorVertical,
		Square,
		Ruler,
		Magnet,
		Undo2,
		Eye,
		EyeOff,
		Trash2,
		SlidersHorizontal,
		X,
		ArrowUpFromLine,
		ArrowDownFromLine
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
		assetMode = 'crypto',
		onOpenSearch
	}: {
		candles: Candle[];
		indicators: ComputedIndicators | null;
		signal: Signal | null;
		levels?: KeyPriceLevels;
		latestTick?: Candle | null;
		assetMode?: 'crypto' | 'gold';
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

	// Keep defaults calm and uncluttered; secondary overlays live in the Indikator menu.
	let showEma20 = $state(true);
	let showEma50 = $state(true);
	let showEma200 = $state(false);
	let showRsi = $state(false);
	let showSession = $state(true);
	let showPdhL = $state(true);
	let showPwhL = $state(true);
	let showOpenLevels = $state(false);
	let showVolume = $state(true);
	let showIct = $state(false);
	let showFvg = $state(false);
	let showOb = $state(false);
	let showSignalLevels = $state(false);
	let isIndicatorMenuOpen = $state(false);

	let lastRenderedKey = '';
	let lastRenderedRev = -1;
	let chartReady = $state(false);
	let prevCandleCount = 0;
	let pendingPrependShift = 0;

	// Drawing toolbar state
	let activeTool = $state<DrawingTool>('cursor');
	let magnetEnabled = $state(true);
	let showDrawings = $state(true);
	let drawings = $state<ChartDrawing[]>([]);
	let pendingPoint1 = $state<DrawingPoint | null>(null);
	let pendingPoint2 = $state<DrawingPoint | null>(null);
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

	// Tie zone scans to candlesRevision so intra-bar live ticks never stall the main thread.
	let fvgZones = $derived.by<FvgZone[]>(() => {
		void marketStore.candlesRevision;
		if (!showFvg || candles.length < 5) return [];
		const cur = candles[candles.length - 1].close;
		const unmit = findFairValueGaps(candles).filter((f) => !f.isMitigated);
		const byDist = (a: FvgZone, b: FvgZone) =>
			Math.abs(cur - a.midpoint) - Math.abs(cur - b.midpoint);
		return [
			...unmit
				.filter((f) => f.type === 'BULLISH')
				.sort(byDist)
				.slice(0, 3),
			...unmit
				.filter((f) => f.type === 'BEARISH')
				.sort(byDist)
				.slice(0, 3)
		];
	});

	let obZones = $derived.by<OrderBlockZone[]>(() => {
		void marketStore.candlesRevision;
		if (!showOb || candles.length < 8) return [];
		const cur = candles[candles.length - 1].close;
		const unmit = findOrderBlocks(candles, 120).filter((b) => !b.isMitigated);
		const byDist = (a: OrderBlockZone, b: OrderBlockZone) =>
			Math.abs(cur - a.midpoint) - Math.abs(cur - b.midpoint);
		return [
			...unmit
				.filter((b) => b.type === 'BULLISH')
				.sort(byDist)
				.slice(0, 2),
			...unmit
				.filter((b) => b.type === 'BEARISH')
				.sort(byDist)
				.slice(0, 2)
		];
	});

	let selectedDrawing = $derived(drawings.find((d) => d.id === selectedDrawingId) ?? null);

	let previewDrawing = $derived.by<ChartDrawing | null>(() => {
		if (activeTool === 'cursor' || !pendingPoint1 || !previewPoint) return null;
		if (activeTool === 'fibx' && pendingPoint2) {
			return {
				id: '__preview__',
				type: 'fibx',
				p1: pendingPoint1,
				p2: pendingPoint2,
				p3: previewPoint
			};
		}
		return {
			id: '__preview__',
			type: activeTool,
			p1: pendingPoint1,
			p2: previewPoint
		};
	});

	let activeIndicatorCount = $derived(
		(showEma20 ? 1 : 0) +
			(showEma50 ? 1 : 0) +
			(showEma200 ? 1 : 0) +
			(showRsi ? 1 : 0) +
			(showIct ? 1 : 0) +
			(showFvg ? 1 : 0) +
			(showOb ? 1 : 0)
	);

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

	function loadDrawings(key: string) {
		if (typeof window === 'undefined') return;
		try {
			const raw = localStorage.getItem(key);
			drawings = raw ? (JSON.parse(raw) as ChartDrawing[]) : [];
		} catch {
			drawings = [];
		}
		resetPendingTool();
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

	function resetPendingTool() {
		pendingPoint1 = null;
		pendingPoint2 = null;
		previewPoint = null;
	}

	function selectTool(tool: DrawingTool) {
		activeTool = tool;
		resetPendingTool();
		if (tool !== 'cursor') {
			selectedDrawingId = null;
			showDrawings = true;
		}
	}

	function setSelectedRr(rr: number) {
		if (!selectedDrawingId) return;
		drawings = drawings.map((d) => (d.id === selectedDrawingId ? { ...d, rr } : d));
		persistDrawings();
	}

	function undoDrawing() {
		if (drawings.length === 0) return;
		drawings = drawings.slice(0, -1);
		selectedDrawingId = null;
		persistDrawings();
	}

	function deleteSelectedDrawing() {
		if (!selectedDrawingId) return;
		drawings = drawings.filter((d) => d.id !== selectedDrawingId);
		selectedDrawingId = null;
		persistDrawings();
	}

	function clearAllDrawings() {
		if (drawings.length === 0) return;
		drawings = [];
		selectedDrawingId = null;
		resetPendingTool();
		persistDrawings();
	}

	function pointFromPointerEvent(e: PointerEvent | MouseEvent): DrawingPoint | null {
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
				unixSec =
					Math.floor(last.timestamp / 1000) + Math.round(logical - (candles.length - 1)) * tfSec;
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
			let best = price;
			let bestDy = Infinity;
			for (const p of [closest.open, closest.high, closest.low, closest.close]) {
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

	let dragStartPos: { x: number; y: number } | null = null;

	function finalizeDrawingAt(pt: DrawingPoint) {
		if (!pendingPoint1) return;
		if (activeTool === 'fibx' && !pendingPoint2) {
			pendingPoint2 = pt;
			previewPoint = pt;
			return;
		}
		if (activeTool === 'fibx' && pendingPoint2) {
			drawings = [
				...drawings,
				{
					id: crypto.randomUUID(),
					type: 'fibx',
					p1: pendingPoint1,
					p2: pendingPoint2,
					p3: pt
				}
			];
			persistDrawings();
			selectTool('cursor');
			return;
		}
		const created: ChartDrawing = {
			id: crypto.randomUUID(),
			type: activeTool as Exclude<DrawingTool, 'cursor'>,
			p1: pendingPoint1,
			p2: pt,
			rr: activeTool === 'long' || activeTool === 'short' ? 2 : undefined,
			color: activeTool === 'trendline' || activeTool === 'ray' ? '#ffd60a' : undefined
		};
		drawings = [...drawings, created];
		persistDrawings();
		resetPendingTool();
		activeTool = 'cursor';
		if (created.type === 'long' || created.type === 'short') {
			selectedDrawingId = created.id;
		}
	}

	function handleDrawingPointerDown(e: PointerEvent) {
		if (activeTool === 'cursor' || e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		const target = e.currentTarget as HTMLElement | null;
		target?.setPointerCapture?.(e.pointerId);

		const pt = pointFromPointerEvent(e);
		if (!pt) return;

		if (activeTool === 'hline' || activeTool === 'hray' || activeTool === 'vline') {
			drawings = [
				...drawings,
				{
					id: crypto.randomUUID(),
					type: activeTool,
					p1: pt,
					p2: pt,
					color: activeTool === 'vline' ? '#98989d' : '#30d158'
				}
			];
			persistDrawings();
			selectTool('cursor');
			return;
		}

		if (!pendingPoint1) {
			pendingPoint1 = pt;
			previewPoint = pt;
			dragStartPos = { x: e.clientX, y: e.clientY };
			return;
		}

		dragStartPos = null;
		finalizeDrawingAt(pt);
	}

	function handleDrawingPointerMove(e: PointerEvent) {
		if (activeTool === 'cursor' || !pendingPoint1) return;
		const pt = pointFromPointerEvent(e);
		if (pt) previewPoint = pt;
	}

	function handleDrawingPointerUp(e: PointerEvent) {
		if (activeTool === 'cursor' || !pendingPoint1 || !dragStartPos) return;
		const dist = Math.hypot(e.clientX - dragStartPos.x, e.clientY - dragStartPos.y);
		dragStartPos = null;
		// Support click-and-drag seamlessly in addition to click-then-click.
		if (dist >= 10) {
			const pt = pointFromPointerEvent(e);
			if (pt) finalizeDrawingAt(pt);
		}
	}

	function handleGlobalKeydown(e: KeyboardEvent) {
		const target = e.target as HTMLElement | null;
		if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

		if (e.key === 'Escape') {
			isIndicatorMenuOpen = false;
			resetPendingTool();
			selectedDrawingId = null;
			activeTool = 'cursor';
			return;
		}
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && drawings.length > 0) {
			e.preventDefault();
			undoDrawing();
			return;
		}
		if ((e.key === 'Delete' || e.key === 'Backspace') && selectedDrawingId) {
			e.preventDefault();
			deleteSelectedDrawing();
		}
	}

	function handleHistoryLoadCheck() {
		if (!chart || marketStore.loading || marketStore.loadingOlder || !marketStore.hasMoreHistory) {
			return;
		}
		const range = chart.timeScale().getVisibleLogicalRange();
		if (range && range.from < 25) {
			marketStore.loadOlderCandles().then((added) => {
				if (added > 0) {
					pendingPrependShift += added;
				}
			});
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
				background: { type: ColorType.Solid, color: '#0b0b0d' },
				textColor: '#98989d',
				fontSize: 11,
				fontFamily:
					'-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif'
			},
			grid: {
				vertLines: { color: 'rgba(255, 255, 255, 0.035)' },
				horzLines: { color: 'rgba(255, 255, 255, 0.035)' }
			},
			crosshair: {
				vertLine: {
					color: 'rgba(255, 255, 255, 0.28)',
					style: LineStyle.Dashed,
					labelBackgroundColor: '#2c2c2e'
				},
				horzLine: {
					color: 'rgba(255, 255, 255, 0.28)',
					style: LineStyle.Dashed,
					labelBackgroundColor: '#2c2c2e'
				}
			},
			timeScale: {
				borderColor: 'rgba(255, 255, 255, 0.08)',
				timeVisible: true,
				secondsVisible: false,
				fixLeftEdge: false,
				fixRightEdge: false,
				rightOffset: 12,
				barSpacing: 8,
				minBarSpacing: 0.2
			},
			rightPriceScale: {
				borderColor: 'rgba(255, 255, 255, 0.08)',
				scaleMargins: { top: 0.08, bottom: 0.14 },
				entireTextOnly: true
			}
		});

		volumeSeries = chart.addSeries(HistogramSeries, {
			color: '#2c2c2e',
			priceFormat: { type: 'volume' },
			priceScaleId: 'volume',
			lastValueVisible: false
		});

		chart.priceScale('volume').applyOptions({
			scaleMargins: { top: 0.84, bottom: 0 }
		});

		candleSeries = chart.addSeries(CandlestickSeries, {
			upColor: '#30d158',
			downColor: '#ff453a',
			borderUpColor: '#30d158',
			borderDownColor: '#ff453a',
			wickUpColor: '#30d158',
			wickDownColor: '#ff453a'
		});

		sessionPrimitive = new SessionShadingPrimitive();
		candleSeries.attachPrimitive(sessionPrimitive);

		overlaysPrimitive = new ChartOverlaysPrimitive();
		candleSeries.attachPrimitive(overlaysPrimitive);

		ema20Series = chart.addSeries(LineSeries, {
			color: '#64d2ff',
			lineWidth: 1,
			priceLineVisible: false,
			lastValueVisible: true,
			title: ''
		});

		ema50Series = chart.addSeries(LineSeries, {
			color: '#ffd60a',
			lineWidth: 1,
			priceLineVisible: false,
			lastValueVisible: true,
			title: ''
		});

		ema200Series = chart.addSeries(LineSeries, {
			color: '#bf5af2',
			lineWidth: 1,
			priceLineVisible: false,
			lastValueVisible: false,
			title: ''
		});

		rsiSeries = chart.addSeries(
			LineSeries,
			{
				color: '#0a84ff',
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
			color: 'rgba(255, 69, 58, 0.45)',
			lineWidth: 1,
			lineStyle: LineStyle.Dashed,
			axisLabelVisible: true,
			title: '70'
		});

		rsiSeries.createPriceLine({
			price: 30,
			color: 'rgba(48, 209, 88, 0.45)',
			lineWidth: 1,
			lineStyle: LineStyle.Dashed,
			axisLabelVisible: true,
			title: '30'
		});

		chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
			handleHistoryLoadCheck();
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

		chartReady = true;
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
			chartReady = false;
			resizeObserver.disconnect();
			window.removeEventListener('keydown', handleGlobalKeydown);
			chart?.remove();
			chart = null;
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
		const rev = marketStore.candlesRevision;
		if (chartReady && rev !== lastRenderedRev && candles.length > 0) {
			lastRenderedRev = rev;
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
							? 'rgba(48, 209, 88, 0.32)'
							: 'rgba(255, 69, 58, 0.32)'
				});
			} catch {
				// Ignore out-of-order tick while switching timeframe or exchange.
			}
		}
	});

	$effect(() => {
		ema20Series?.applyOptions({ visible: showEma20 });
		ema50Series?.applyOptions({ visible: showEma50 });
		ema200Series?.applyOptions({ visible: showEma200 });
	});

	$effect(() => {
		volumeSeries?.applyOptions({ visible: showVolume });
	});

	$effect(() => {
		void marketStore.candlesRevision;
		sessionPrimitive?.setData(candles, marketStore.timeframe, showSession);
	});

	$effect(() => {
		if (!chartReady || !overlaysPrimitive) return;
		void marketStore.candlesRevision;
		overlaysPrimitive.setState({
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
			showOpenLevels !== undefined &&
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

		const prevRange = chart?.timeScale().getVisibleLogicalRange() ?? null;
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

			candleData.push({ time, open: c.open, high: c.high, low: c.low, close: c.close });
			volumeData.push({
				time,
				value: c.volume,
				color: c.close >= c.open ? 'rgba(48, 209, 88, 0.32)' : 'rgba(255, 69, 58, 0.32)'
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

		const renderKey = `${marketStore.exchange}_${sortedCandles[0]?.symbol || ''}_${marketStore.timeframe}`;
		if (renderKey !== lastRenderedKey) {
			lastRenderedKey = renderKey;
			pendingPrependShift = 0;
			requestAnimationFrame(() => {
				chart?.timeScale().fitContent();
			});
		} else if (pendingPrependShift > 0 && prevRange && candleData.length > prevCandleCount) {
			// Keep viewport anchored when older historical bars are prepended on scroll left.
			const shift = pendingPrependShift;
			pendingPrependShift = 0;
			chart?.timeScale().setVisibleLogicalRange({
				from: prevRange.from + shift,
				to: prevRange.to + shift
			});
		}

		prevCandleCount = candleData.length;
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
						color: 'rgba(100, 210, 255, 0.72)',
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
						color: 'rgba(100, 210, 255, 0.72)',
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
						color: 'rgba(191, 90, 242, 0.72)',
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
						color: 'rgba(191, 90, 242, 0.72)',
						lineWidth: 1,
						lineStyle: LineStyle.Dashed,
						axisLabelVisible: true,
						title: 'PWL'
					})
				);
			}
		}

		if (showOpenLevels) {
			if (levels.do) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: levels.do,
						color: 'rgba(100, 210, 255, 0.45)',
						lineWidth: 1,
						lineStyle: LineStyle.Dotted,
						axisLabelVisible: true,
						title: 'DO'
					})
				);
			}
			if (levels.wo) {
				priceLines.push(
					candleSeries.createPriceLine({
						price: levels.wo,
						color: 'rgba(191, 90, 242, 0.45)',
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
					color: 'rgba(255, 214, 10, 0.55)',
					lineWidth: 1,
					lineStyle: LineStyle.Dotted,
					axisLabelVisible: true,
					title: 'EQ'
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
						color: '#0a84ff',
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
						color: '#ff453a',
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
						color: '#30d158',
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
		`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#30d158] ${
			active ? 'btn-kumo text-white' : 'text-[#98989d] hover:bg-white/[0.08] hover:text-white'
		}`;

	const toolHint = $derived.by(() => {
		if (activeTool === 'cursor') return '';
		if (activeTool === 'hline' || activeTool === 'hray' || activeTool === 'vline') {
			return 'klik 1 titik';
		}
		if (activeTool === 'fibx') {
			if (!pendingPoint1) return 'klik titik A (awal tren)';
			if (!pendingPoint2) return 'klik titik B (puncak/dasar)';
			return 'klik titik C (retracement)';
		}
		if (activeTool === 'long' || activeTool === 'short') {
			return pendingPoint1 ? 'klik/lepas di Stop Loss' : 'klik/tarik dari Entry';
		}
		return pendingPoint1 ? 'klik/lepas titik kedua' : 'klik/tarik titik pertama';
	});
</script>

<div
	class="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b0b0d]"
>
	<!-- Row 1: Symbol, Exchange, Timeframes & Indikator -->
	<div
		class="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-white/[0.08] bg-[#141416] px-2.5 py-2 text-[12px] sm:flex-wrap sm:gap-2 sm:overflow-visible sm:px-3"
	>
		{#if assetMode === 'gold'}
			<div class="flex items-center gap-0.5 rounded-[9px] bg-[#1c1c1e] p-0.5">
				{#each GOLD_SYMBOLS as gSym (gSym)}
					<button
						type="button"
						onclick={() =>
							marketStore.setSymbol(
								gSym,
								marketStore.timeframe,
								gSym === 'XAUUSDT' ? 'binance_perp' : 'binance_spot'
							)}
						class="rounded-[7px] px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-[#ffd60a] focus-visible:outline-none {marketStore.symbol ===
						gSym
							? 'bg-[#ffd60a] text-black'
							: 'text-[#d1d1d6] hover:bg-white/[0.06] hover:text-white'}"
					>
						{gSym.replace('USDT', '')}
					</button>
				{/each}
			</div>
		{:else}
			<button
				type="button"
				onclick={() => onOpenSearch?.()}
				class="flex items-center gap-1.5 rounded-lg bg-[#2c2c2e] px-2.5 py-1.5 font-semibold text-white transition-colors hover:bg-[#3a3a3c] focus-visible:ring-2 focus-visible:ring-[#30d158] focus-visible:outline-none"
				title="Ganti coin (Cmd+K)"
			>
				<Search class="h-3.5 w-3.5 text-[#98989d]" aria-hidden="true" />
				<span>{marketStore.symbol.replace('USDT', '')}</span>
				<span class="font-normal text-[#8e8e93]">/USDT</span>
				<ChevronDown class="h-3.5 w-3.5 text-[#8e8e93]" aria-hidden="true" />
			</button>
		{/if}

		<select
			aria-label="Pilih exchange"
			value={marketStore.exchange}
			onchange={handleExchangeSelect}
			class="rounded-lg border-0 bg-[#2c2c2e] py-1.5 pr-8 pl-2.5 text-[12px] font-medium text-[#f5f5f7] focus:ring-2 focus:ring-[#30d158] focus:outline-none"
		>
			{#each VALID_EXCHANGES as ex (ex)}
				<option value={ex}>{EXCHANGE_META[ex].label}</option>
			{/each}
		</select>

		<div
			class="no-scrollbar flex shrink-0 flex-nowrap items-center gap-0.5 overflow-x-auto rounded-[9px] bg-[#1c1c1e] p-0.5"
		>
			{#each VALID_TIMEFRAMES as tf (tf)}
				<button
					type="button"
					onclick={() => marketStore.setTimeframe(tf)}
					disabled={marketStore.loading}
					class="shrink-0 rounded-[7px] px-2 py-1 text-[11px] font-medium tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-[#30d158] focus-visible:outline-none disabled:opacity-50 {marketStore.timeframe ===
					tf
						? 'btn-kumo font-semibold text-white'
						: 'text-[#98989d] hover:bg-white/[0.06] hover:text-white'}"
				>
					{TIMEFRAME_LABELS[tf]}
				</button>
			{/each}
		</div>

		<div class="relative">
			<button
				type="button"
				onclick={() => (isIndicatorMenuOpen = !isIndicatorMenuOpen)}
				class="flex items-center gap-1.5 rounded-lg bg-[#2c2c2e] px-2.5 py-1.5 text-[12px] font-medium text-[#f5f5f7] transition-colors hover:bg-[#3a3a3c] focus-visible:ring-2 focus-visible:ring-[#30d158] focus-visible:outline-none"
				aria-expanded={isIndicatorMenuOpen}
				aria-label="Pengaturan indikator chart"
			>
				<SlidersHorizontal class="h-3.5 w-3.5 text-[#98989d]" aria-hidden="true" />
				<span>Indikator</span>
				<span
					class="py-0.2 rounded bg-[#30d158] px-1.5 text-[10px] font-semibold text-black tabular-nums"
				>
					{activeIndicatorCount}
				</span>
			</button>

			{#if isIndicatorMenuOpen}
				<div
					class="fixed top-28 right-3 left-3 z-50 flex flex-col gap-1 rounded-2xl border border-white/[0.12] bg-[#1c1c1e] p-2.5 text-[12px] shadow-2xl sm:absolute sm:top-10 sm:right-auto sm:left-0 sm:w-60"
				>
					<div
						class="flex items-center justify-between px-1.5 pb-1 text-[11px] font-semibold text-[#8e8e93]"
					>
						<span>Indikator & Overlay</span>
						<button
							type="button"
							onclick={() => (isIndicatorMenuOpen = false)}
							class="rounded-full p-0.5 hover:bg-white/[0.1] hover:text-white"
							aria-label="Tutup panel indikator"
						>
							<X class="h-3.5 w-3.5" aria-hidden="true" />
						</button>
					</div>

					{#each [{ label: 'EMA 20 (Cyan)', active: showEma20, toggle: () => (showEma20 = !showEma20) }, { label: 'EMA 50 (Yellow)', active: showEma50, toggle: () => (showEma50 = !showEma50) }, { label: 'EMA 200 (Purple)', active: showEma200, toggle: () => (showEma200 = !showEma200) }, { label: 'RSI (14) Sub-Pane', active: showRsi, toggle: () => (showRsi = !showRsi) }, { label: 'ICT Bias & EQ 50%', active: showIct, toggle: () => (showIct = !showIct) }, { label: 'Jalur FVG (Unmitigated)', active: showFvg, toggle: () => (showFvg = !showFvg) }, { label: 'Order Block Zones', active: showOb, toggle: () => (showOb = !showOb) }, { label: 'Daily / Weekly Open', active: showOpenLevels, toggle: () => (showOpenLevels = !showOpenLevels) }, { label: 'Entry / SL / TP Sinyal', active: showSignalLevels, toggle: () => (showSignalLevels = !showSignalLevels) }] as opt (opt.label)}
						<button
							type="button"
							onclick={opt.toggle}
							class="flex items-center justify-between rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/[0.06]"
						>
							<span class={opt.active ? 'font-medium text-white' : 'text-[#98989d]'}>
								{opt.label}
							</span>
							<span class="h-2 w-2 rounded-full {opt.active ? 'bg-[#30d158]' : 'bg-[#3a3a3c]'}"
							></span>
						</button>
					{/each}
				</div>
			{/if}
		</div>

		<div class="ml-auto flex items-center gap-2 text-[12px]">
			<span
				class="rounded-lg bg-[#1c1c1e] px-2 py-1 font-medium text-[#f5f5f7] tabular-nums"
				title="Sisa waktu penutupan candle"
			>
				{candleCountdown}
			</span>
			<a
				href={resolve('/signals')}
				class="btn-kumo flex items-center gap-1.5 px-3 py-1 text-[12px] font-semibold focus-visible:ring-2 focus-visible:ring-[#30d158] focus-visible:outline-none"
			>
				<Activity class="h-3.5 w-3.5" aria-hidden="true" />
				<span>Signal</span>
			</a>
		</div>
	</div>

	<!-- Row 2: Quick Clean Toggles & Live Status -->
	<div
		class="no-scrollbar flex items-center justify-between gap-2 overflow-x-auto border-b border-white/[0.08] bg-[#141416]/60 px-2.5 py-1.5 text-[11px] sm:flex-wrap sm:overflow-visible sm:px-3"
	>
		<div class="flex shrink-0 flex-nowrap items-center gap-1.5">
			<button
				type="button"
				onclick={() => (showSession = !showSession)}
				class="flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors {showSession
					? 'bg-[#30d158]/15 text-[#30d158]'
					: 'text-[#8e8e93] hover:bg-white/[0.06] hover:text-[#d1d1d6]'}"
			>
				<Clock class="h-3 w-3" aria-hidden="true" />
				<span>Sesi</span>
			</button>

			<button
				type="button"
				onclick={() => (showPdhL = !showPdhL)}
				class="rounded-md px-2 py-0.5 font-medium transition-colors {showPdhL
					? 'bg-[#64d2ff]/15 text-[#64d2ff]'
					: 'text-[#8e8e93] hover:bg-white/[0.06] hover:text-[#d1d1d6]'}"
			>
				PDH/L
			</button>

			<button
				type="button"
				onclick={() => (showPwhL = !showPwhL)}
				class="rounded-md px-2 py-0.5 font-medium transition-colors {showPwhL
					? 'bg-[#bf5af2]/15 text-[#bf5af2]'
					: 'text-[#8e8e93] hover:bg-white/[0.06] hover:text-[#d1d1d6]'}"
			>
				PWH/L
			</button>

			<button
				type="button"
				onclick={() => (showVolume = !showVolume)}
				class="flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors {showVolume
					? 'bg-[#2c2c2e] text-white'
					: 'text-[#8e8e93] hover:bg-white/[0.06] hover:text-[#d1d1d6]'}"
			>
				<BarChart3 class="h-3 w-3" aria-hidden="true" />
				<span>Volume</span>
			</button>

			<button
				type="button"
				onclick={() => (showFvg = !showFvg)}
				class="rounded-md px-2 py-0.5 font-medium transition-colors {showFvg
					? 'bg-[#30d158]/15 text-[#30d158]'
					: 'text-[#8e8e93] hover:bg-white/[0.06] hover:text-[#d1d1d6]'}"
			>
				FVG
			</button>

			<button
				type="button"
				onclick={() => (showOb = !showOb)}
				class="rounded-md px-2 py-0.5 font-medium transition-colors {showOb
					? 'bg-[#64d2ff]/15 text-[#64d2ff]'
					: 'text-[#8e8e93] hover:bg-white/[0.06] hover:text-[#d1d1d6]'}"
			>
				OB
			</button>

			<button
				type="button"
				onclick={() => (showIct = !showIct)}
				class="rounded-md px-2 py-0.5 font-medium transition-colors {showIct
					? 'bg-[#ffd60a]/15 text-[#ffd60a]'
					: 'text-[#8e8e93] hover:bg-white/[0.06] hover:text-[#d1d1d6]'}"
			>
				ICT
			</button>
		</div>

		<span class="flex items-center gap-1.5 text-[11px] font-medium tabular-nums">
			{#if marketStore.fallbackFrom}
				<span
					class="rounded bg-[#ffd60a]/12 px-1.5 py-0.5 text-[10px] text-[#ffd60a]"
					title="{EXCHANGE_META[marketStore.fallbackFrom]
						.label} sedang tidak aktif, otomatis pindah ke {EXCHANGE_META[marketStore.exchange]
						.label}"
				>
					Fallback: {EXCHANGE_META[marketStore.exchange].label}
				</span>
			{/if}
			<span
				class="inline-block h-1.5 w-1.5 rounded-full {marketStore.wsStatus === 'CONNECTED'
					? 'bg-[#30d158]'
					: marketStore.wsStatus === 'CONNECTING'
						? 'bg-[#ffd60a]'
						: 'bg-[#ff453a]'}"
			></span>
			<span class={marketStore.wsStatus === 'CONNECTED' ? 'text-[#30d158]' : 'text-[#98989d]'}>
				{marketStore.wsStatus === 'CONNECTED'
					? `LIVE${marketStore.wsLatencyMs !== null ? ` · ${marketStore.wsLatencyMs}ms` : ''}`
					: marketStore.wsStatus === 'CONNECTING'
						? 'Menghubungkan'
						: 'Offline'}
			</span>
		</span>
	</div>

	<!-- Main Workspace: Complete Drawing Toolbar + Chart Canvas -->
	<div class="flex min-h-[300px] flex-1 overflow-hidden sm:min-h-[420px]">
		<aside
			aria-label="Alat gambar chart"
			class="no-scrollbar flex w-9 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-white/[0.08] bg-[#141416] py-1.5 sm:w-10 sm:py-2"
		>
			<button
				type="button"
				class={toolButtonClass(activeTool === 'cursor')}
				onclick={() => selectTool('cursor')}
				aria-label="Cursor dan pilih gambar"
				title="Cursor / Pilih (Esc)"
			>
				<Crosshair class="h-3.5 w-3.5" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'trendline')}
				onclick={() => selectTool('trendline')}
				aria-label="Garis tren"
				title="Trendline (2 klik)"
			>
				<TrendingUp class="h-3.5 w-3.5" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'ray')}
				onclick={() => selectTool('ray')}
				aria-label="Sinar garis tren"
				title="Ray / Garis memanjang (2 klik)"
			>
				<MoveUpRight class="h-3.5 w-3.5" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'hline')}
				onclick={() => selectTool('hline')}
				aria-label="Garis horizontal"
				title="Garis Horizontal (1 klik)"
			>
				<Minus class="h-3.5 w-3.5" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'hray')}
				onclick={() => selectTool('hray')}
				aria-label="Horizontal ray"
				title="Horizontal Ray ke kanan (1 klik)"
			>
				<ArrowRightFromLine class="h-3.5 w-3.5" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'vline')}
				onclick={() => selectTool('vline')}
				aria-label="Garis vertikal"
				title="Garis Vertikal (1 klik)"
			>
				<SeparatorVertical class="h-3.5 w-3.5" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'box')}
				onclick={() => selectTool('box')}
				aria-label="Zona kotak"
				title="Zona Kotak / Range (2 klik)"
			>
				<Square class="h-3.5 w-3.5" aria-hidden="true" />
			</button>

			<div class="my-0.5 h-px w-5 bg-white/[0.1]"></div>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'fib')}
				onclick={() => selectTool('fib')}
				aria-label="Fibonacci retracement"
				title="Fibonacci Retracement (2 klik)"
			>
				<span class="text-[9px] font-bold tracking-tight">FIB</span>
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'fibx')}
				onclick={() => selectTool('fibx')}
				aria-label="Fibonacci extension"
				title="Fib Extension / FIBx (3 klik: A, B, C)"
			>
				<span class="text-[9px] font-bold tracking-tight">FIBx</span>
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'long')}
				onclick={() => selectTool('long')}
				aria-label="Posisi Long Risk Reward"
				title="Posisi Long R:R (Entry lalu Stop Loss)"
			>
				<ArrowUpFromLine class="h-3.5 w-3.5 text-[#30d158]" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'short')}
				onclick={() => selectTool('short')}
				aria-label="Posisi Short Risk Reward"
				title="Posisi Short R:R (Entry lalu Stop Loss)"
			>
				<ArrowDownFromLine class="h-3.5 w-3.5 text-[#ff453a]" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(activeTool === 'measure')}
				onclick={() => selectTool('measure')}
				aria-label="Ukur harga dan persen"
				title="Ukur harga, %, dan bar (2 klik)"
			>
				<Ruler class="h-3.5 w-3.5" aria-hidden="true" />
			</button>

			<div class="my-0.5 h-px w-5 bg-white/[0.1]"></div>

			<button
				type="button"
				class={toolButtonClass(magnetEnabled)}
				onclick={() => (magnetEnabled = !magnetEnabled)}
				aria-label="Magnet tempel ke OHLC"
				aria-pressed={magnetEnabled}
				title="Magnet: tempel ke O/H/L/C"
			>
				<Magnet class="h-3.5 w-3.5" aria-hidden="true" />
			</button>

			<button
				type="button"
				class={toolButtonClass(false)}
				onclick={undoDrawing}
				disabled={drawings.length === 0}
				aria-label="Urungkan gambar terakhir"
				title="Undo (Ctrl+Z)"
			>
				<Undo2 class="h-3.5 w-3.5 {drawings.length === 0 ? 'opacity-35' : ''}" aria-hidden="true" />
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
					<Eye class="h-3.5 w-3.5" aria-hidden="true" />
				{:else}
					<EyeOff class="h-3.5 w-3.5" aria-hidden="true" />
				{/if}
			</button>

			<button
				type="button"
				class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#98989d] transition-colors hover:bg-[#ff453a]/15 hover:text-[#ff453a] focus-visible:ring-2 focus-visible:ring-[#ff453a] focus-visible:outline-none disabled:opacity-35"
				onclick={clearAllDrawings}
				disabled={drawings.length === 0}
				aria-label="Hapus semua gambar di simbol ini"
				title="Hapus semua gambar di {marketStore.symbol}"
			>
				<Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
			</button>
		</aside>

		<div class="relative min-w-0 flex-1">
			<div bind:this={chartContainer} class="h-full w-full"></div>

			{#if activeTool !== 'cursor'}
				<div
					role="application"
					aria-label="Area gambar chart"
					class="absolute inset-0 z-10 cursor-crosshair touch-none bg-transparent select-none"
					onpointerdown={handleDrawingPointerDown}
					onpointermove={handleDrawingPointerMove}
					onpointerup={handleDrawingPointerUp}
				></div>
			{/if}

			<!-- Clean OHLC + Inline Indicator Chips -->
			<div
				class="pointer-events-none absolute top-2 left-2 z-20 flex flex-col gap-1 text-[10px] sm:top-2.5 sm:left-3 sm:text-[11px]"
			>
				<div class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums">
					<span class="font-semibold text-white">{marketStore.symbol.replace('USDT', '')}</span>
					<span class="text-[#8e8e93]">
						· {EXCHANGE_META[marketStore.exchange].badge} · {TIMEFRAME_LABELS[
							marketStore.timeframe
						]}
					</span>
					{#if displayOhlc}
						<span class="text-[#8e8e93]">
							O <span class="text-[#f5f5f7]">{formatPrice(displayOhlc.open)}</span>
						</span>
						<span class="text-[#8e8e93]">
							H <span class="text-[#30d158]">{formatPrice(displayOhlc.high)}</span>
						</span>
						<span class="text-[#8e8e93]">
							L <span class="text-[#ff453a]">{formatPrice(displayOhlc.low)}</span>
						</span>
						<span class="text-[#8e8e93]">
							C <span class="text-white">{formatPrice(displayOhlc.close)}</span>
						</span>
						<span
							class="font-semibold {displayOhlc.changePct >= 0
								? 'text-[#30d158]'
								: 'text-[#ff453a]'}"
						>
							{displayOhlc.changePct >= 0 ? '+' : ''}{displayOhlc.changePct.toFixed(2)}%
						</span>
					{/if}
				</div>

				<div class="pointer-events-auto flex flex-wrap items-center gap-1.5 text-[10px]">
					{#if showEma20}
						<button
							type="button"
							onclick={() => (showEma20 = false)}
							class="flex items-center gap-1 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[#d1d1d6] hover:bg-white/[0.12]"
							title="Sembunyikan EMA 20"
						>
							<span class="h-1.5 w-1.5 rounded-full bg-[#64d2ff]"></span>
							<span>EMA 20</span>
						</button>
					{/if}
					{#if showEma50}
						<button
							type="button"
							onclick={() => (showEma50 = false)}
							class="flex items-center gap-1 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[#d1d1d6] hover:bg-white/[0.12]"
							title="Sembunyikan EMA 50"
						>
							<span class="h-1.5 w-1.5 rounded-full bg-[#ffd60a]"></span>
							<span>EMA 50</span>
						</button>
					{/if}
					{#if showEma200}
						<button
							type="button"
							onclick={() => (showEma200 = false)}
							class="flex items-center gap-1 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[#d1d1d6] hover:bg-white/[0.12]"
							title="Sembunyikan EMA 200"
						>
							<span class="h-1.5 w-1.5 rounded-full bg-[#bf5af2]"></span>
							<span>EMA 200</span>
						</button>
					{/if}
					{#if showSession}
						<span class="flex items-center gap-1 px-1 text-[#64d2ff]">
							<span class="inline-block h-1.5 w-2 rounded-xs bg-[#64d2ff]/70"></span>Tokyo
						</span>
						<span class="flex items-center gap-1 px-1 text-[#ff9f0a]">
							<span class="inline-block h-1.5 w-2 rounded-xs bg-[#ff9f0a]/70"></span>London
						</span>
						<span class="flex items-center gap-1 px-1 text-[#ff375f]">
							<span class="inline-block h-1.5 w-2 rounded-xs bg-[#ff375f]/70"></span>New York
						</span>
					{/if}
					{#if showIct && ictBias}
						<span
							class="rounded-md px-1.5 py-0.5 font-medium {ictBias.bias === 'BULLISH'
								? 'bg-[#30d158]/15 text-[#30d158]'
								: ictBias.bias === 'BEARISH'
									? 'bg-[#ff453a]/15 text-[#ff453a]'
									: 'bg-white/[0.08] text-[#d1d1d6]'}"
						>
							ICT {ictBias.bias} · {ictBias.zone} · {ictBias.drawOnLiquidity}
						</span>
					{/if}
				</div>

				{#if activeTool !== 'cursor'}
					<div
						class="w-fit rounded-lg border border-[#30d158]/40 bg-[#141416]/95 px-2.5 py-1 text-[11px] font-medium text-[#5ee580]"
					>
						{activeTool.toUpperCase()}: {toolHint} · Esc batal
					</div>
				{/if}

				{#if selectedDrawing && (selectedDrawing.type === 'long' || selectedDrawing.type === 'short')}
					<div
						class="pointer-events-auto flex w-fit items-center gap-1 rounded-lg border border-white/[0.12] bg-[#1c1c1e]/95 px-2 py-1 text-[11px]"
					>
						<span class="mr-1 text-[#98989d]">Target R:R</span>
						{#each [1.5, 2, 3, 4] as r (r)}
							<button
								type="button"
								onclick={() => setSelectedRr(r)}
								class="rounded px-1.5 py-0.5 font-semibold tabular-nums transition-colors {(selectedDrawing.rr ??
									2) === r
									? 'btn-kumo text-white'
									: 'text-[#d1d1d6] hover:bg-white/[0.1]'}"
							>
								1:{r}
							</button>
						{/each}
						<button
							type="button"
							onclick={deleteSelectedDrawing}
							class="ml-1 rounded px-1.5 py-0.5 text-[#ff453a] hover:bg-[#ff453a]/15"
						>
							Hapus
						</button>
					</div>
				{/if}
			</div>

			{#if marketStore.loadingOlder}
				<div
					class="pointer-events-none absolute top-2.5 right-20 z-20 flex items-center gap-1.5 rounded-lg bg-[#1c1c1e]/90 px-2.5 py-1 text-[11px] text-[#d1d1d6]"
				>
					<RefreshCw class="h-3 w-3 animate-spin text-[#30d158]" aria-hidden="true" />
					<span>Memuat histori...</span>
				</div>
			{/if}

			{#if marketStore.error && candles.length === 0}
				<div
					class="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[#0b0b0d]/95 p-6 text-center"
				>
					<AlertTriangle class="h-8 w-8 text-[#ff453a]" aria-hidden="true" />
					<div class="text-[15px] font-semibold text-white">
						Gagal memuat data dari {EXCHANGE_META[marketStore.exchange].label}
					</div>
					<p class="max-w-md text-[12px] text-[#98989d]">{marketStore.error}</p>
					<div class="flex items-center gap-2">
						<button
							type="button"
							onclick={() => marketStore.fetchMarketData()}
							class="btn-kumo flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-semibold"
						>
							<RefreshCw class="h-3.5 w-3.5" aria-hidden="true" /> Coba lagi
						</button>
						{#if marketStore.exchange === 'bybit_perp'}
							<button
								type="button"
								onclick={() => marketStore.setExchange('binance_perp')}
								class="rounded-lg bg-[#2c2c2e] px-3.5 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-[#3a3a3c]"
							>
								Pindah ke Binance Perp
							</button>
						{/if}
					</div>
				</div>
			{:else if marketStore.loading && candles.length === 0}
				<div
					class="absolute inset-0 z-30 flex items-center justify-center bg-[#0b0b0d]/80 text-[13px] text-[#98989d]"
				>
					<RefreshCw class="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> Memuat chart {marketStore.symbol}...
				</div>
			{/if}
		</div>
	</div>

	<!-- Bottom Status Bar -->
	<div
		class="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#141416] px-3 py-1.5 text-[11px] text-[#98989d]"
	>
		<div class="flex flex-wrap items-center gap-3 tabular-nums">
			<span class={marketStore.wsStatus === 'CONNECTED' ? 'text-[#30d158]' : 'text-[#8e8e93]'}>
				● {marketStore.wsStatus === 'CONNECTED'
					? `LIVE${marketStore.wsLatencyMs !== null ? ` · ${marketStore.wsLatencyMs}ms` : ''}`
					: marketStore.wsStatus === 'CONNECTING'
						? 'Menghubungkan'
						: 'Offline'}
			</span>
			<span>{sessionStatus}</span>
			<span>
				{drawings.length} gambar{selectedDrawingId
					? ' · terpilih (Delete hapus)'
					: ' · tersimpan lokal'}
			</span>
		</div>

		<div class="flex items-center gap-3 tabular-nums">
			<span>{EXCHANGE_META[marketStore.exchange].label}</span>
			<span class="font-medium text-[#f5f5f7]">{wibTimeText} WIB</span>
			<span class="hidden text-[#8e8e93] md:inline">
				Delete hapus · Esc batal · Ctrl+Z undo · scroll zoom
			</span>
		</div>
	</div>
</div>
