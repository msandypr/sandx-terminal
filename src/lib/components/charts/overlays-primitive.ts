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
import type { FvgZone } from '$lib/types/market';
import type { OrderBlockZone } from '$lib/indicators/orderblock';
import { formatPrice } from '$lib/utils';

export type DrawingTool = 'cursor' | 'trendline' | 'ray' | 'hline' | 'box' | 'fib' | 'measure';

export type DrawingPoint = {
	time: number; // Unix seconds
	price: number;
};

export type ChartDrawing = {
	id: string;
	type: Exclude<DrawingTool, 'cursor'>;
	p1: DrawingPoint;
	p2: DrawingPoint;
	color?: string;
};

type ResolvedZone = {
	x1: number;
	x2: number;
	yTop: number;
	yBot: number;
	yMid: number;
	fill: string;
	border: string;
	label: string;
	labelColor: string;
	dashed: boolean;
};

type ResolvedDrawing = {
	drawing: ChartDrawing;
	x1: number;
	y1: number;
	x2: number;
	y2: number;
	selected: boolean;
	width: number;
	fibYs: { ratio: number; price: number; y: number; color: string }[];
	barDiff: number | null;
};

const FIB_LEVELS = [
	{ ratio: 0, color: '#94a3b8' },
	{ ratio: 0.236, color: '#38bdf8' },
	{ ratio: 0.382, color: '#2dd4bf' },
	{ ratio: 0.5, color: '#f59e0b' },
	{ ratio: 0.618, color: '#10b981' },
	{ ratio: 0.786, color: '#a78bfa' },
	{ ratio: 1, color: '#94a3b8' }
] as const;

function resolveTimeX(
	timeScale: ReturnType<IChartApi['timeScale']>,
	unixSec: number,
	width: number,
	fromSec: number,
	toSec: number
): number {
	const direct = timeScale.timeToCoordinate(unixSec as Time);
	if (direct !== null) return direct;
	if (unixSec < fromSec) return 0;
	if (unixSec > toSec) return width;
	const span = toSec - fromSec;
	return span > 0 ? ((unixSec - fromSec) / span) * width : 0;
}

class OverlayPaneRenderer implements IPrimitivePaneRenderer {
	private fvgZones: ResolvedZone[] = [];
	private obZones: ResolvedZone[] = [];
	private drawings: ResolvedDrawing[] = [];
	private showDrawings = true;

	update(
		fvgZones: ResolvedZone[],
		obZones: ResolvedZone[],
		drawings: ResolvedDrawing[],
		showDrawings: boolean
	) {
		this.fvgZones = fvgZones;
		this.obZones = obZones;
		this.drawings = drawings;
		this.showDrawings = showDrawings;
	}

	draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]) {
		target.useMediaCoordinateSpace(({ context, mediaSize }) => {
			context.save();
			context.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';

			// Order blocks behind FVGs so overlapping zones stay legible.
			for (const z of this.obZones) {
				this.drawZone(context, z, mediaSize.width);
			}
			for (const z of this.fvgZones) {
				this.drawZone(context, z, mediaSize.width);
			}

			if (this.showDrawings) {
				for (const item of this.drawings) {
					this.drawUserShape(context, item, mediaSize.width, mediaSize.height);
				}
			}

			context.restore();
		});
	}

	private drawZone(ctx: CanvasRenderingContext2D, z: ResolvedZone, canvasWidth: number) {
		const left = Math.max(0, Math.min(z.x1, z.x2));
		const right = Math.min(canvasWidth, Math.max(z.x1, z.x2));
		const w = right - left;
		const top = Math.min(z.yTop, z.yBot);
		const h = Math.max(2, Math.abs(z.yBot - z.yTop));
		if (w <= 2) return;

		ctx.fillStyle = z.fill;
		ctx.fillRect(left, top, w, h);

		ctx.strokeStyle = z.border;
		ctx.lineWidth = 1;
		ctx.setLineDash(z.dashed ? [4, 3] : []);
		ctx.strokeRect(left, top, w, h);

		// 50% consequent encroachment / midpoint line.
		ctx.setLineDash([2, 3]);
		ctx.beginPath();
		ctx.moveTo(left, z.yMid);
		ctx.lineTo(right, z.yMid);
		ctx.stroke();
		ctx.setLineDash([]);

		if (w > 34) {
			ctx.fillStyle = z.labelColor;
			const textY = h >= 14 ? top + 11 : top - 3;
			ctx.fillText(z.label, left + 5, textY);
		}
	}

	private drawUserShape(
		ctx: CanvasRenderingContext2D,
		item: ResolvedDrawing,
		canvasWidth: number,
		canvasHeight: number
	) {
		const { drawing, x1, y1, x2, y2, selected } = item;
		const color = drawing.color ?? (selected ? '#38bdf8' : '#e4e4e7');

		ctx.strokeStyle = selected ? '#38bdf8' : color;
		ctx.lineWidth = selected ? 2 : 1.5;
		ctx.setLineDash([]);

		if (drawing.type === 'hline') {
			if (y1 < -2 || y1 > canvasHeight + 2) return;
			ctx.setLineDash([5, 3]);
			ctx.beginPath();
			ctx.moveTo(0, y1);
			ctx.lineTo(canvasWidth, y1);
			ctx.stroke();
			ctx.setLineDash([]);

			const label = `$${formatPrice(drawing.p1.price)}`;
			const tw = ctx.measureText(label).width + 10;
			ctx.fillStyle = selected ? '#0284c7' : '#27272a';
			ctx.fillRect(8, y1 - 16, tw, 14);
			ctx.fillStyle = '#f4f4f5';
			ctx.fillText(label, 13, y1 - 5);
			return;
		}

		if (drawing.type === 'trendline' || drawing.type === 'ray') {
			let endX = x2;
			let endY = y2;
			if (drawing.type === 'ray' && Math.abs(x2 - x1) > 1) {
				const slope = (y2 - y1) / (x2 - x1);
				if (x2 >= x1) {
					endX = canvasWidth;
					endY = y1 + slope * (canvasWidth - x1);
				} else {
					endX = 0;
					endY = y1 + slope * (0 - x1);
				}
			}

			ctx.beginPath();
			ctx.moveTo(x1, y1);
			ctx.lineTo(endX, endY);
			ctx.stroke();
			this.drawAnchor(ctx, x1, y1, selected);
			this.drawAnchor(ctx, x2, y2, selected);
			return;
		}

		if (drawing.type === 'box') {
			const left = Math.min(x1, x2);
			const top = Math.min(y1, y2);
			const w = Math.abs(x2 - x1);
			const h = Math.abs(y2 - y1);
			ctx.fillStyle = selected ? 'rgba(56, 189, 248, 0.16)' : 'rgba(56, 189, 248, 0.10)';
			ctx.fillRect(left, top, w, h);
			ctx.strokeStyle = selected ? '#38bdf8' : 'rgba(56, 189, 248, 0.7)';
			ctx.strokeRect(left, top, w, h);
			this.drawAnchor(ctx, x1, y1, selected);
			this.drawAnchor(ctx, x2, y2, selected);
			return;
		}

		if (drawing.type === 'fib') {
			const left = Math.min(x1, x2);
			const right = Math.max(canvasWidth - 60, Math.max(x1, x2));
			for (let i = 0; i < item.fibYs.length; i++) {
				const lv = item.fibYs[i];
				ctx.strokeStyle = lv.color;
				ctx.lineWidth = lv.ratio === 0.5 || lv.ratio === 0.618 ? 1.4 : 1;
				ctx.setLineDash(lv.ratio === 0 || lv.ratio === 1 ? [] : [4, 3]);
				ctx.beginPath();
				ctx.moveTo(left, lv.y);
				ctx.lineTo(right, lv.y);
				ctx.stroke();

				ctx.fillStyle = lv.color;
				ctx.fillText(`${lv.ratio} ($${formatPrice(lv.price)})`, left + 4, lv.y - 3);
			}
			ctx.setLineDash([]);
			this.drawAnchor(ctx, x1, y1, selected);
			this.drawAnchor(ctx, x2, y2, selected);
			return;
		}

		if (drawing.type === 'measure') {
			const left = Math.min(x1, x2);
			const top = Math.min(y1, y2);
			const w = Math.abs(x2 - x1);
			const h = Math.abs(y2 - y1);
			const priceDiff = drawing.p2.price - drawing.p1.price;
			const pctDiff = drawing.p1.price > 0 ? (priceDiff / drawing.p1.price) * 100 : 0;
			const up = priceDiff >= 0;

			ctx.fillStyle = up ? 'rgba(16, 185, 129, 0.16)' : 'rgba(244, 63, 94, 0.16)';
			ctx.fillRect(left, top, w, h);
			ctx.strokeStyle = up ? '#10b981' : '#f43f5e';
			ctx.strokeRect(left, top, w, h);

			const sign = up ? '+' : '';
			const barText = item.barDiff !== null ? ` · ${item.barDiff} bar` : '';
			const label = `${sign}$${formatPrice(priceDiff)} (${sign}${pctDiff.toFixed(2)}%)${barText}`;
			const tw = ctx.measureText(label).width + 12;
			const labelX = Math.min(canvasWidth - tw - 4, Math.max(4, left + w / 2 - tw / 2));
			const labelY = up ? Math.max(18, top - 6) : Math.min(canvasHeight - 6, top + h + 16);

			ctx.fillStyle = up ? '#064e3b' : '#4c0519';
			ctx.fillRect(labelX, labelY - 13, tw, 17);
			ctx.strokeStyle = up ? '#10b981' : '#f43f5e';
			ctx.strokeRect(labelX, labelY - 13, tw, 17);
			ctx.fillStyle = up ? '#a7f3d0' : '#fecdd3';
			ctx.fillText(label, labelX + 6, labelY - 1);
		}
	}

	private drawAnchor(ctx: CanvasRenderingContext2D, x: number, y: number, selected: boolean) {
		ctx.fillStyle = selected ? '#38bdf8' : '#18181b';
		ctx.strokeStyle = selected ? '#e0f2fe' : '#a1a1aa';
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.arc(x, y, selected ? 4 : 3, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
	}
}

class OverlayPaneView implements IPrimitivePaneView {
	private rendererInstance = new OverlayPaneRenderer();

	update(
		fvgZones: ResolvedZone[],
		obZones: ResolvedZone[],
		drawings: ResolvedDrawing[],
		showDrawings: boolean
	) {
		this.rendererInstance.update(fvgZones, obZones, drawings, showDrawings);
	}

	zOrder(): PrimitivePaneViewZOrder {
		return 'normal';
	}

	renderer(): IPrimitivePaneRenderer {
		return this.rendererInstance;
	}
}

/**
 * Renders unmitigated FVG/OB zones and interactive user drawings in native chart coordinates.
 */
export class ChartOverlaysPrimitive implements ISeriesPrimitive<Time> {
	private chart: IChartApi | null = null;
	private series: ISeriesApi<SeriesType, Time> | null = null;
	private requestUpdateFn: (() => void) | null = null;
	private view = new OverlayPaneView();

	private fvgs: FvgZone[] = [];
	private obs: OrderBlockZone[] = [];
	private showFvg = true;
	private showOb = true;
	private drawings: ChartDrawing[] = [];
	private previewDrawing: ChartDrawing | null = null;
	private selectedId: string | null = null;
	private showDrawings = true;
	private tfSeconds = 3600;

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

	setState(opts: {
		fvgs: FvgZone[];
		obs: OrderBlockZone[];
		showFvg: boolean;
		showOb: boolean;
		drawings: ChartDrawing[];
		previewDrawing: ChartDrawing | null;
		selectedId: string | null;
		showDrawings: boolean;
		tfSeconds: number;
	}) {
		this.fvgs = opts.fvgs;
		this.obs = opts.obs;
		this.showFvg = opts.showFvg;
		this.showOb = opts.showOb;
		this.drawings = opts.drawings;
		this.previewDrawing = opts.previewDrawing;
		this.selectedId = opts.selectedId;
		this.showDrawings = opts.showDrawings;
		this.tfSeconds = opts.tfSeconds;
		this.updateAllViews();
		this.requestUpdateFn?.();
	}

	findDrawingAt(x: number, y: number): string | null {
		if (!this.showDrawings || !this.chart || !this.series) return null;
		const timeScale = this.chart.timeScale();
		const range = timeScale.getVisibleRange();
		if (!range) return null;
		const width = this.chart.paneSize().width;
		const fromSec = Number(range.from);
		const toSec = Number(range.to);

		for (let i = this.drawings.length - 1; i >= 0; i--) {
			const d = this.drawings[i];
			const x1 = resolveTimeX(timeScale, d.p1.time, width, fromSec, toSec);
			const x2 = resolveTimeX(timeScale, d.p2.time, width, fromSec, toSec);
			const y1 = this.series.priceToCoordinate(d.p1.price);
			const y2 = this.series.priceToCoordinate(d.p2.price);
			if (y1 === null || y2 === null) continue;

			if (d.type === 'hline' && Math.abs(y - y1) <= 7) return d.id;
			if (d.type === 'box' || d.type === 'measure') {
				const minX = Math.min(x1, x2) - 4;
				const maxX = Math.max(x1, x2) + 4;
				const minY = Math.min(y1, y2) - 4;
				const maxY = Math.max(y1, y2) + 4;
				if (x >= minX && x <= maxX && y >= minY && y <= maxY) return d.id;
			}
			if (d.type === 'trendline' || d.type === 'ray') {
				const dx = x2 - x1;
				const dy = y2 - y1;
				const lenSq = dx * dx + dy * dy;
				if (lenSq === 0) continue;
				const rawT = ((x - x1) * dx + (y - y1) * dy) / lenSq;
				const t = d.type === 'ray' ? Math.max(0, rawT) : Math.max(0, Math.min(1, rawT));
				const px = x1 + t * dx;
				const py = y1 + t * dy;
				if (Math.hypot(x - px, y - py) <= 8) return d.id;
			}
			if (d.type === 'fib') {
				const minX = Math.min(x1, x2);
				const maxX = Math.max(width - 60, Math.max(x1, x2));
				if (x >= minX && x <= maxX) {
					const diff = d.p2.price - d.p1.price;
					for (const lv of FIB_LEVELS) {
						const ly = this.series.priceToCoordinate(d.p2.price - diff * lv.ratio);
						if (ly !== null && Math.abs(y - ly) <= 6) return d.id;
					}
				}
			}
		}
		return null;
	}

	updateAllViews() {
		if (!this.chart || !this.series) {
			this.view.update([], [], [], false);
			return;
		}

		const timeScale = this.chart.timeScale();
		const range = timeScale.getVisibleRange();
		if (!range) {
			this.view.update([], [], [], false);
			return;
		}

		const width = this.chart.paneSize().width;
		const fromSec = Number(range.from);
		const toSec = Number(range.to);

		const resolvedFvgs: ResolvedZone[] = [];
		if (this.showFvg) {
			for (const z of this.fvgs) {
				const yTop = this.series.priceToCoordinate(z.top);
				const yBot = this.series.priceToCoordinate(z.bottom);
				const yMid = this.series.priceToCoordinate(z.midpoint);
				if (yTop === null || yBot === null || yMid === null) continue;
				const startSec = z.startTime ? Math.floor(z.startTime / 1000) : fromSec;
				const x1 = resolveTimeX(timeScale, startSec, width, fromSec, toSec);
				resolvedFvgs.push({
					x1,
					x2: width,
					yTop,
					yBot,
					yMid,
					fill: z.type === 'BULLISH' ? 'rgba(16, 185, 129, 0.11)' : 'rgba(244, 63, 94, 0.11)',
					border: z.type === 'BULLISH' ? 'rgba(16, 185, 129, 0.45)' : 'rgba(244, 63, 94, 0.45)',
					label: z.type === 'BULLISH' ? 'FVG+' : 'FVG-',
					labelColor: z.type === 'BULLISH' ? '#6ee7b7' : '#fda4af',
					dashed: false
				});
			}
		}

		const resolvedObs: ResolvedZone[] = [];
		if (this.showOb) {
			for (const z of this.obs) {
				const yTop = this.series.priceToCoordinate(z.top);
				const yBot = this.series.priceToCoordinate(z.bottom);
				const yMid = this.series.priceToCoordinate(z.midpoint);
				if (yTop === null || yBot === null || yMid === null) continue;
				const startSec = Math.floor(z.timestamp / 1000);
				const x1 = resolveTimeX(timeScale, startSec, width, fromSec, toSec);
				resolvedObs.push({
					x1,
					x2: width,
					yTop,
					yBot,
					yMid,
					fill: z.type === 'BULLISH' ? 'rgba(20, 184, 166, 0.12)' : 'rgba(251, 146, 60, 0.12)',
					border: z.type === 'BULLISH' ? 'rgba(20, 184, 166, 0.55)' : 'rgba(251, 146, 60, 0.55)',
					label: z.type === 'BULLISH' ? 'OB+' : 'OB-',
					labelColor: z.type === 'BULLISH' ? '#5eead4' : '#fdba74',
					dashed: true
				});
			}
		}

		const allDrawings = this.previewDrawing
			? [...this.drawings, this.previewDrawing]
			: this.drawings;
		const resolvedDrawings: ResolvedDrawing[] = [];

		if (this.showDrawings) {
			for (const d of allDrawings) {
				const x1 = resolveTimeX(timeScale, d.p1.time, width, fromSec, toSec);
				const x2 = resolveTimeX(timeScale, d.p2.time, width, fromSec, toSec);
				const y1 = this.series.priceToCoordinate(d.p1.price);
				const y2 = this.series.priceToCoordinate(d.p2.price);
				if (y1 === null || y2 === null) continue;

				const fibYs: ResolvedDrawing['fibYs'] = [];
				if (d.type === 'fib') {
					const diff = d.p2.price - d.p1.price;
					for (const lv of FIB_LEVELS) {
						const price = d.p2.price - diff * lv.ratio;
						const y = this.series.priceToCoordinate(price);
						if (y !== null) {
							fibYs.push({ ratio: lv.ratio, price, y, color: lv.color });
						}
					}
				}

				const barDiff =
					d.type === 'measure' && this.tfSeconds > 0
						? Math.abs(Math.round((d.p2.time - d.p1.time) / this.tfSeconds))
						: null;

				resolvedDrawings.push({
					drawing: d,
					x1,
					y1,
					x2,
					y2,
					selected: d.id === this.selectedId,
					width,
					fibYs,
					barDiff
				});
			}
		}

		this.view.update(resolvedFvgs, resolvedObs, resolvedDrawings, this.showDrawings);
	}

	paneViews(): readonly IPrimitivePaneView[] {
		return [this.view];
	}
}
