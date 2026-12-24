import type {
	IChartApi,
	IPrimitivePaneRenderer,
	IPrimitivePaneView,
	ISeriesApi,
	ISeriesPrimitive,
	Logical,
	PrimitivePaneViewZOrder,
	SeriesAttachedParameter,
	SeriesType,
	Time
} from 'lightweight-charts';
import { TIMEFRAME_SECONDS, type Candle, type Timeframe } from '$lib/types/market';

type SessionBand = {
	x1: number;
	x2: number;
	fill: string;
	border: string;
	label: string;
	labelColor: string;
};

const SESSION_DEFS = [
	{
		name: 'Tokyo',
		openUtc: 0,
		closeUtc: 9,
		fill: 'rgba(100, 210, 255, 0.045)',
		border: 'rgba(100, 210, 255, 0.30)',
		labelColor: '#64d2ff'
	},
	{
		name: 'London',
		openUtc: 7,
		closeUtc: 16,
		fill: 'rgba(255, 159, 10, 0.05)',
		border: 'rgba(255, 159, 10, 0.34)',
		labelColor: '#ff9f0a'
	},
	{
		name: 'New York',
		openUtc: 12,
		closeUtc: 21,
		fill: 'rgba(255, 55, 95, 0.045)',
		border: 'rgba(255, 55, 95, 0.30)',
		labelColor: '#ff375f'
	}
] as const;

class SessionPaneRenderer implements IPrimitivePaneRenderer {
	private bands: SessionBand[] = [];
	private showLabels = false;
	private showBorders = true;

	setBands(bands: SessionBand[], showLabels: boolean, showBorders: boolean) {
		this.bands = bands;
		this.showLabels = showLabels;
		this.showBorders = showBorders;
	}

	draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]) {
		if (this.bands.length === 0) return;

		target.useMediaCoordinateSpace(({ context, mediaSize }) => {
			const h = mediaSize.height;
			const wCanvas = mediaSize.width;
			context.save();
			context.font =
				'10px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif';

			let lastLabelEndX = 44; // Keep clear of the bottom-left TradingView attribution mark.

			for (const b of this.bands) {
				const left = Math.max(0, b.x1);
				const right = Math.min(wCanvas, b.x2);
				const w = right - left;
				if (w <= 1) continue;

				context.fillStyle = b.fill;
				context.fillRect(left, 0, w, h);

				if (this.showBorders && b.x1 >= 0 && b.x1 <= wCanvas) {
					context.strokeStyle = b.border;
					context.lineWidth = 1;
					context.setLineDash([3, 3]);
					context.beginPath();
					context.moveTo(b.x1, 0);
					context.lineTo(b.x1, h);
					context.stroke();
					context.setLineDash([]);
				}

				if (this.showLabels && w > 40 && b.x1 >= -10 && b.x1 < wCanvas - 40) {
					const text = `${b.label} buka`;
					const tw = context.measureText(text).width;
					const labelX = b.x1 + 5;
					if (labelX >= lastLabelEndX && labelX + tw <= wCanvas - 4) {
						context.fillStyle = b.labelColor;
						context.fillText(text, labelX, h - 8);
						lastLabelEndX = labelX + tw + 10;
					}
				}
			}

			context.restore();
		});
	}
}

class SessionPaneView implements IPrimitivePaneView {
	private rendererInstance = new SessionPaneRenderer();

	update(bands: SessionBand[], showLabels: boolean, showBorders: boolean) {
		this.rendererInstance.setBands(bands, showLabels, showBorders);
	}

	zOrder(): PrimitivePaneViewZOrder {
		return 'bottom';
	}

	renderer(): IPrimitivePaneRenderer {
		return this.rendererInstance;
	}
}

/**
 * Resolve any Unix-second timestamp (including between-bar and future hours) to an X coordinate.
 */
function resolveTimeToX(
	sec: number,
	timeScale: ReturnType<IChartApi['timeScale']>,
	candleSecs: number[],
	tfSec: number
): number | null {
	const direct = timeScale.timeToCoordinate(sec as Time);
	if (direct !== null) return direct;

	const n = candleSecs.length;
	if (n === 0 || tfSec <= 0) return null;

	const firstSec = candleSecs[0];
	const lastSec = candleSecs[n - 1];

	let logical: number;
	if (sec <= firstSec) {
		logical = (sec - firstSec) / tfSec;
	} else if (sec >= lastSec) {
		logical = n - 1 + (sec - lastSec) / tfSec;
	} else {
		let lo = 0;
		let hi = n - 1;
		while (lo + 1 < hi) {
			const mid = (lo + hi) >> 1;
			if (candleSecs[mid] <= sec) lo = mid;
			else hi = mid;
		}
		const t0 = candleSecs[lo];
		const t1 = candleSecs[hi];
		const frac = t1 > t0 ? (sec - t0) / (t1 - t0) : 0;
		logical = lo + frac;
	}

	// Lightweight Charts v5 returns 0 for non-integer logical indices, so interpolate between integers.
	const i0 = Math.floor(logical);
	const frac = logical - i0;
	const x0 = timeScale.logicalToCoordinate(i0 as Logical);
	if (x0 === null) return null;
	if (frac === 0) return x0;
	const x1 = timeScale.logicalToCoordinate((i0 + 1) as Logical);
	if (x1 === null) return x0;
	return x0 + (x1 - x0) * frac;
}

/**
 * Draws Tokyo, London, and New York session background bands on intraday charts.
 */
export class SessionShadingPrimitive implements ISeriesPrimitive<Time> {
	private chart: IChartApi | null = null;
	private series: ISeriesApi<SeriesType, Time> | null = null;
	private requestUpdateFn: (() => void) | null = null;
	private view = new SessionPaneView();
	private enabled = true;
	private candleSecs: number[] = [];
	private timeframe = '1h';

	attached(param: SeriesAttachedParameter<Time>) {
		this.chart = param.chart;
		this.series = param.series;
		this.requestUpdateFn = param.requestUpdate;
	}

	detached() {
		this.chart = null;
		this.series = null;
		this.requestUpdateFn = null;
	}

	setData(candles: Candle[], timeframe: string, enabled: boolean) {
		this.candleSecs = candles.map((c) => Math.floor(c.timestamp / 1000));
		this.timeframe = timeframe;
		this.enabled = enabled;
		this.updateAllViews();
		this.requestUpdateFn?.();
	}

	updateAllViews() {
		if (!this.enabled || !this.chart || !this.series || this.candleSecs.length < 2) {
			this.view.update([], false, false);
			return;
		}

		// Session shading only makes sense on intraday timeframes <= 4h.
		const intraday = ['1m', '3m', '5m', '15m', '30m', '1h', '4h'].includes(this.timeframe);
		if (!intraday) {
			this.view.update([], false, false);
			return;
		}

		const timeScale = this.chart.timeScale();
		const visibleRange = timeScale.getVisibleRange();
		if (!visibleRange) {
			this.view.update([], false, false);
			return;
		}

		const fromSec = Number(visibleRange.from);
		const toSec = Number(visibleRange.to);
		if (Number.isNaN(fromSec) || Number.isNaN(toSec)) {
			this.view.update([], false, false);
			return;
		}

		const tfSec = TIMEFRAME_SECONDS[this.timeframe as Timeframe] ?? 3600;
		// Keep range bound to the visible viewport (plus 1 day buffer) so panning left never explodes dayCount.
		const startDayMs = Math.floor(((fromSec - 86400) * 1000) / 86400000) * 86400000;
		const endDayMs = Math.ceil(((toSec + 86400) * 1000) / 86400000) * 86400000;
		const dayCount = Math.round((endDayMs - startDayMs) / 86400000);
		if (dayCount > 90) {
			this.view.update([], false, false);
			return;
		}

		const canvasWidth = this.chart.paneSize().width;
		const bands: SessionBand[] = [];
		for (let dayMs = startDayMs; dayMs <= endDayMs; dayMs += 86400000) {
			const dayOfWeek = new Date(dayMs).getUTCDay();
			if (dayOfWeek === 0 || dayOfWeek === 6) continue;

			for (const def of SESSION_DEFS) {
				const startSec = Math.floor((dayMs + def.openUtc * 3600000) / 1000);
				const endSec = Math.floor((dayMs + def.closeUtc * 3600000) / 1000);

				const x1 = resolveTimeToX(startSec, timeScale, this.candleSecs, tfSec);
				const x2 = resolveTimeToX(endSec, timeScale, this.candleSecs, tfSec);
				if (x1 === null || x2 === null || !Number.isFinite(x1) || !Number.isFinite(x2)) continue;
				if (x2 <= x1 || x2 <= 0 || x1 >= canvasWidth) continue;

				bands.push({
					x1,
					x2,
					fill: def.fill,
					border: def.border,
					label: def.name,
					labelColor: def.labelColor
				});
			}
		}

		this.view.update(bands, dayCount <= 12, dayCount <= 35);
	}

	paneViews(): readonly IPrimitivePaneView[] {
		return [this.view];
	}
}
