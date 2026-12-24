import type {
	IChartApi,
	IPrimitivePaneRenderer,
	IPrimitivePaneView,
	ISeriesApi,
	ISeriesPrimitive,
	PrimitivePaneViewZOrder,
	SeriesAttachedParameter,
	SeriesType,
	Time
} from 'lightweight-charts';
import type { Candle } from '$lib/types/market';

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
		fill: 'rgba(56, 189, 248, 0.045)',
		border: 'rgba(56, 189, 248, 0.28)',
		labelColor: '#38bdf8'
	},
	{
		name: 'London',
		openUtc: 7,
		closeUtc: 16,
		fill: 'rgba(245, 158, 11, 0.045)',
		border: 'rgba(245, 158, 11, 0.28)',
		labelColor: '#f59e0b'
	},
	{
		name: 'New York',
		openUtc: 12,
		closeUtc: 21,
		fill: 'rgba(244, 114, 182, 0.045)',
		border: 'rgba(244, 114, 182, 0.28)',
		labelColor: '#f472b6'
	}
] as const;

class SessionPaneRenderer implements IPrimitivePaneRenderer {
	private bands: SessionBand[] = [];
	private showLabels = false;

	setBands(bands: SessionBand[], showLabels: boolean) {
		this.bands = bands;
		this.showLabels = showLabels;
	}

	draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]) {
		if (this.bands.length === 0) return;

		target.useMediaCoordinateSpace(({ context, mediaSize }) => {
			const h = mediaSize.height;
			context.save();
			context.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';

			for (const b of this.bands) {
				const left = Math.max(0, b.x1);
				const right = Math.min(mediaSize.width, b.x2);
				const w = right - left;
				if (w <= 1) continue;

				context.fillStyle = b.fill;
				context.fillRect(left, 0, w, h);

				context.strokeStyle = b.border;
				context.lineWidth = 1;
				context.setLineDash([3, 3]);
				if (b.x1 >= 0 && b.x1 <= mediaSize.width) {
					context.beginPath();
					context.moveTo(b.x1, 0);
					context.lineTo(b.x1, h);
					context.stroke();
				}
				context.setLineDash([]);

				if (this.showLabels && w > 48 && b.x1 >= -10 && b.x1 < mediaSize.width - 40) {
					context.fillStyle = b.labelColor;
					context.fillText(`${b.label} buka`, Math.max(4, b.x1 + 4), h - 8);
				}
			}

			context.restore();
		});
	}
}

class SessionPaneView implements IPrimitivePaneView {
	private rendererInstance = new SessionPaneRenderer();

	update(bands: SessionBand[], showLabels: boolean) {
		this.rendererInstance.setBands(bands, showLabels);
	}

	zOrder(): PrimitivePaneViewZOrder {
		return 'bottom';
	}

	renderer(): IPrimitivePaneRenderer {
		return this.rendererInstance;
	}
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
	private candles: Candle[] = [];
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
		this.candles = candles;
		this.timeframe = timeframe;
		this.enabled = enabled;
		this.updateAllViews();
		this.requestUpdateFn?.();
	}

	updateAllViews() {
		if (!this.enabled || !this.chart || !this.series || this.candles.length < 2) {
			this.view.update([], false);
			return;
		}

		// Session shading only makes sense on intraday timeframes <= 4h.
		const intraday = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h'].includes(this.timeframe);
		if (!intraday) {
			this.view.update([], false);
			return;
		}

		const timeScale = this.chart.timeScale();
		const visibleRange = timeScale.getVisibleRange();
		if (!visibleRange) {
			this.view.update([], false);
			return;
		}

		const fromSec = Number(visibleRange.from);
		const toSec = Number(visibleRange.to);
		if (Number.isNaN(fromSec) || Number.isNaN(toSec)) {
			this.view.update([], false);
			return;
		}

		// Limit rendered days to keep canvas drawing light when zoomed far out.
		const startDayMs = Math.floor((fromSec * 1000) / 86400000) * 86400000;
		const endDayMs = Math.ceil((toSec * 1000) / 86400000) * 86400000;
		const dayCount = Math.round((endDayMs - startDayMs) / 86400000);
		if (dayCount > 25) {
			this.view.update([], false);
			return;
		}

		const bands: SessionBand[] = [];
		for (let dayMs = startDayMs; dayMs <= endDayMs; dayMs += 86400000) {
			const dayOfWeek = new Date(dayMs).getUTCDay();
			if (dayOfWeek === 0 || dayOfWeek === 6) continue;

			for (const def of SESSION_DEFS) {
				const startSec = Math.floor((dayMs + def.openUtc * 3600000) / 1000) as Time;
				const endSec = Math.floor((dayMs + def.closeUtc * 3600000) / 1000) as Time;

				const x1 = timeScale.timeToCoordinate(startSec);
				const x2 = timeScale.timeToCoordinate(endSec);
				if (x1 === null && x2 === null) continue;

				const left = x1 ?? 0;
				const right = x2 ?? left + 80;
				if (right < 0) continue;

				bands.push({
					x1: left,
					x2: right,
					fill: def.fill,
					border: def.border,
					label: def.name,
					labelColor: def.labelColor
				});
			}
		}

		this.view.update(bands, dayCount <= 10);
	}

	paneViews(): readonly IPrimitivePaneView[] {
		return [this.view];
	}
}
