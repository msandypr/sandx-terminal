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

export type DrawingTool =
	| 'cursor'
	| 'trendline'
	| 'ray'
	| 'hline'
	| 'hray'
	| 'vline'
	| 'box'
	| 'fib'
	| 'fibx'
	| 'long'
	| 'short'
	| 'measure';

export type DrawingPoint = {
	time: number; // Unix seconds
	price: number;
};

export type ChartDrawing = {
	id: string;
	type: Exclude<DrawingTool, 'cursor'>;
	p1: DrawingPoint;
	p2: DrawingPoint;
	p3?: DrawingPoint;
	rr?: number;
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

type ResolvedLevel = {
	ratio: number;
	price: number;
	y: number;
	color: string;
};

type ResolvedDrawing = {
	drawing: ChartDrawing;
	x1: number;
	y1: number;
	x2: number;
	y2: number;
	x3: number | null;
	y3: number | null;
	yTp: number | null;
	tpPrice: number | null;
	selected: boolean;
	fibLevels: ResolvedLevel[];
	barDiff: number | null;
};

const FIB_RETRACE_LEVELS = [
	{ ratio: 0, color: '#98989d' },
	{ ratio: 0.236, color: '#64d2ff' },
	{ ratio: 0.382, color: '#5ee580' },
	{ ratio: 0.5, color: '#ffd60a' },
	{ ratio: 0.618, color: '#30d158' },
	{ ratio: 0.786, color: '#bf5af2' },
	{ ratio: 1, color: '#98989d' }
] as const;

const FIB_EXT_LEVELS = [
	{ ratio: 0, color: '#98989d' },
	{ ratio: 0.618, color: '#64d2ff' },
	{ ratio: 1, color: '#ffd60a' },
	{ ratio: 1.272, color: '#30d158' },
	{ ratio: 1.618, color: '#5ee580' },
	{ ratio: 2.0, color: '#bf5af2' },
	{ ratio: 2.618, color: '#ff375f' }
] as const;

function resolveTimeX(
	timeScale: ReturnType<IChartApi['timeScale']>,
	unixSec: number,
	width: number,
	fromSec: number,
	toSec: number,
	tfSeconds: number
): number {
	const direct = timeScale.timeToCoordinate(unixSec as Time);
	if (direct !== null) return direct;

	// Lightweight Charts v5 can return null outside candle timestamps (e.g. right offset whitespace).
	// Interpolate smoothly from the visible logical range using integer indices.
	const logicalRange = timeScale.getVisibleLogicalRange();
	if (logicalRange && toSec > fromSec && tfSeconds > 0) {
		const barOffset = (unixSec - toSec) / tfSeconds;
		const frac =
			logicalRange.to > logicalRange.from
				? (logicalRange.to + barOffset - logicalRange.from) / (logicalRange.to - logicalRange.from)
				: 1;
		return frac * width;
	}
	if (unixSec < fromSec) return 0;
	if (unixSec > toSec) return width;
	const span = toSec - fromSec;
	return span > 0 ? ((unixSec - fromSec) / span) * width : 0;
}

function computePositionTp(drawing: ChartDrawing): {
	slPrice: number;
	tpPrice: number;
	rr: number;
} {
	const rr = drawing.rr ?? 2;
	const entry = drawing.p1.price;
	const rawRisk = Math.abs(entry - drawing.p2.price);
	const risk = rawRisk > 0 ? rawRisk : entry * 0.01;
	if (drawing.type === 'long') {
		const slPrice = entry - risk;
		return { slPrice, tpPrice: entry + risk * rr, rr };
	}
	const slPrice = entry + risk;
	return { slPrice, tpPrice: entry - risk * rr, rr };
}

class ZoneFillRenderer implements IPrimitivePaneRenderer {
	private fvgZones: ResolvedZone[] = [];
	private obZones: ResolvedZone[] = [];

	update(fvgZones: ResolvedZone[], obZones: ResolvedZone[]) {
		this.fvgZones = fvgZones;
		this.obZones = obZones;
	}

	draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]) {
		if (this.fvgZones.length === 0 && this.obZones.length === 0) return;

		target.useMediaCoordinateSpace(({ context, mediaSize }) => {
			context.save();
			for (const z of [...this.obZones, ...this.fvgZones]) {
				const left = Math.max(0, Math.min(z.x1, z.x2));
				const right = Math.min(mediaSize.width, Math.max(z.x1, z.x2));
				const w = right - left;
				if (w <= 2) continue;
				const top = Math.min(z.yTop, z.yBot);
				const h = Math.max(2, Math.abs(z.yBot - z.yTop));
				context.fillStyle = z.fill;
				context.fillRect(left, top, w, h);
			}
			context.restore();
		});
	}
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
			context.font =
				'600 10px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif';

			for (const z of this.obZones) {
				this.drawZoneOutlineAndLabel(context, z, mediaSize.width);
			}
			for (const z of this.fvgZones) {
				this.drawZoneOutlineAndLabel(context, z, mediaSize.width);
			}

			if (this.showDrawings) {
				for (const item of this.drawings) {
					this.drawUserShape(context, item, mediaSize.width, mediaSize.height);
				}
			}

			context.restore();
		});
	}

	private drawZoneOutlineAndLabel(
		ctx: CanvasRenderingContext2D,
		z: ResolvedZone,
		canvasWidth: number
	) {
		const left = Math.max(0, Math.min(z.x1, z.x2));
		const right = Math.min(canvasWidth, Math.max(z.x1, z.x2));
		const w = right - left;
		const top = Math.min(z.yTop, z.yBot);
		const h = Math.max(2, Math.abs(z.yBot - z.yTop));
		if (w <= 2) return;

		ctx.strokeStyle = z.border;
		ctx.lineWidth = 1;
		ctx.setLineDash(z.dashed ? [4, 3] : []);
		ctx.strokeRect(left, top, w, h);

		ctx.setLineDash([2, 3]);
		ctx.beginPath();
		ctx.moveTo(left, z.yMid);
		ctx.lineTo(right, z.yMid);
		ctx.stroke();
		ctx.setLineDash([]);

		if (w > 38) {
			// Pill backing keeps FVG/OB labels legible even when crossing bright candles.
			const tw = ctx.measureText(z.label).width + 8;
			const lx = left + 4;
			const ly = h >= 16 ? top + 2 : top - 15;
			ctx.fillStyle = 'rgba(11, 11, 13, 0.82)';
			ctx.fillRect(lx, ly, tw, 13);
			ctx.fillStyle = z.labelColor;
			ctx.fillText(z.label, lx + 4, ly + 10);
		}
	}

	private drawUserShape(
		ctx: CanvasRenderingContext2D,
		item: ResolvedDrawing,
		canvasWidth: number,
		canvasHeight: number
	) {
		const { drawing, x1, y1, x2, y2, x3, y3, yTp, tpPrice, selected } = item;
		const color = drawing.color ?? (selected ? '#30d158' : '#f5f5f7');

		ctx.strokeStyle = selected ? '#30d158' : color;
		ctx.lineWidth = selected ? 2 : 1.5;
		ctx.setLineDash([]);

		if (drawing.type === 'hline' || drawing.type === 'hray') {
			if (y1 < -2 || y1 > canvasHeight + 2) return;
			const startX = drawing.type === 'hray' ? Math.max(0, x1) : 0;
			ctx.setLineDash([5, 3]);
			ctx.beginPath();
			ctx.moveTo(startX, y1);
			ctx.lineTo(canvasWidth, y1);
			ctx.stroke();
			ctx.setLineDash([]);

			const label = `$${formatPrice(drawing.p1.price)}`;
			const tw = ctx.measureText(label).width + 10;
			const lx = drawing.type === 'hray' ? Math.min(canvasWidth - tw - 4, startX + 6) : 8;
			ctx.fillStyle = selected ? '#219641' : '#2c2c2e';
			ctx.fillRect(lx, y1 - 16, tw, 14);
			ctx.fillStyle = '#f5f5f7';
			ctx.fillText(label, lx + 5, y1 - 5);
			if (drawing.type === 'hray') this.drawAnchor(ctx, x1, y1, selected);
			return;
		}

		if (drawing.type === 'vline') {
			if (x1 < -2 || x1 > canvasWidth + 2) return;
			ctx.setLineDash([4, 3]);
			ctx.beginPath();
			ctx.moveTo(x1, 0);
			ctx.lineTo(x1, canvasHeight);
			ctx.stroke();
			ctx.setLineDash([]);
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
			ctx.fillStyle = selected ? 'rgba(48, 209, 88, 0.16)' : 'rgba(48, 209, 88, 0.10)';
			ctx.fillRect(left, top, w, h);
			ctx.strokeStyle = selected ? '#30d158' : 'rgba(94, 229, 128, 0.65)';
			ctx.strokeRect(left, top, w, h);
			this.drawAnchor(ctx, x1, y1, selected);
			this.drawAnchor(ctx, x2, y2, selected);
			return;
		}

		if (drawing.type === 'fib' || drawing.type === 'fibx') {
			if (drawing.type === 'fibx') {
				ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
				ctx.setLineDash([3, 3]);
				ctx.beginPath();
				ctx.moveTo(x1, y1);
				ctx.lineTo(x2, y2);
				if (x3 !== null && y3 !== null) ctx.lineTo(x3, y3);
				ctx.stroke();
				ctx.setLineDash([]);
			}

			const anchorLeft = Math.max(
				4,
				drawing.type === 'fibx' && x3 !== null ? Math.min(x1, x2, x3) : Math.min(x1, x2)
			);
			const right = Math.max(canvasWidth - 70, x1, x2, x3 ?? 0);
			const sortedLevels = [...item.fibLevels].sort((a, b) => a.y - b.y);
			for (let i = 0; i < sortedLevels.length - 1; i++) {
				const topLv = sortedLevels[i];
				const botLv = sortedLevels[i + 1];
				const h = botLv.y - topLv.y;
				if (h > 1 && right > anchorLeft) {
					ctx.fillStyle = i % 2 === 0 ? 'rgba(48, 209, 88, 0.05)' : 'rgba(255, 255, 255, 0.025)';
					ctx.fillRect(anchorLeft, topLv.y, right - anchorLeft, h);
				}
			}
			for (const lv of item.fibLevels) {
				ctx.strokeStyle = lv.color;
				ctx.lineWidth = lv.ratio === 0.5 || lv.ratio === 0.618 || lv.ratio === 1.618 ? 1.5 : 1;
				ctx.setLineDash(lv.ratio === 0 || lv.ratio === 1 ? [] : [4, 3]);
				ctx.beginPath();
				ctx.moveTo(anchorLeft, lv.y);
				ctx.lineTo(right, lv.y);
				ctx.stroke();

				const text = `${lv.ratio} ($${formatPrice(lv.price)})`;
				const tw = ctx.measureText(text).width + 8;
				ctx.fillStyle = 'rgba(11, 11, 13, 0.8)';
				ctx.fillRect(anchorLeft + 2, lv.y - 13, tw, 12);
				ctx.fillStyle = lv.color;
				ctx.fillText(text, anchorLeft + 6, lv.y - 3);
			}
			ctx.setLineDash([]);
			this.drawAnchor(ctx, x1, y1, selected);
			this.drawAnchor(ctx, x2, y2, selected);
			if (x3 !== null && y3 !== null) this.drawAnchor(ctx, x3, y3, selected);
			return;
		}

		if (drawing.type === 'long' || drawing.type === 'short') {
			if (yTp === null || tpPrice === null) return;
			const left = Math.min(x1, x2);
			const width = Math.max(120, Math.abs(x2 - x1));
			const right = Math.min(canvasWidth - 4, left + width);
			const boxW = Math.max(60, right - left);
			const entry = drawing.p1.price;
			const { slPrice, rr } = computePositionTp(drawing);
			const riskPct = entry > 0 ? (Math.abs(entry - slPrice) / entry) * 100 : 0;
			const rewardPct = entry > 0 ? (Math.abs(tpPrice - entry) / entry) * 100 : 0;

			// Profit zone (green)
			const profitTop = Math.min(y1, yTp);
			const profitH = Math.max(2, Math.abs(yTp - y1));
			ctx.fillStyle = 'rgba(48, 209, 88, 0.16)';
			ctx.fillRect(left, profitTop, boxW, profitH);
			ctx.strokeStyle = selected ? '#30d158' : 'rgba(48, 209, 88, 0.7)';
			ctx.lineWidth = selected ? 1.5 : 1;
			ctx.strokeRect(left, profitTop, boxW, profitH);

			// Risk zone (red)
			const riskTop = Math.min(y1, y2);
			const riskH = Math.max(2, Math.abs(y2 - y1));
			ctx.fillStyle = 'rgba(255, 69, 58, 0.16)';
			ctx.fillRect(left, riskTop, boxW, riskH);
			ctx.strokeStyle = selected ? '#30d158' : 'rgba(255, 69, 58, 0.7)';
			ctx.strokeRect(left, riskTop, boxW, riskH);

			// Entry midline
			ctx.strokeStyle = '#f5f5f7';
			ctx.lineWidth = 1.25;
			ctx.beginPath();
			ctx.moveTo(left, y1);
			ctx.lineTo(left + boxW, y1);
			ctx.stroke();

			const tpLabel = `TP $${formatPrice(tpPrice)} (+${rewardPct.toFixed(2)}%)`;
			const slLabel = `SL $${formatPrice(slPrice)} (-${riskPct.toFixed(2)}%)`;
			const rrLabel = `${drawing.type.toUpperCase()} 1:${rr.toFixed(1)}`;

			ctx.fillStyle = '#30d158';
			ctx.fillText(
				tpLabel,
				left + 6,
				drawing.type === 'long' ? profitTop + 12 : profitTop + profitH - 4
			);
			ctx.fillStyle = '#ff453a';
			ctx.fillText(slLabel, left + 6, drawing.type === 'long' ? riskTop + riskH - 4 : riskTop + 12);

			const badgeW = ctx.measureText(rrLabel).width + 10;
			ctx.fillStyle = selected ? '#219641' : '#2c2c2e';
			ctx.fillRect(left + boxW - badgeW - 4, y1 - 8, badgeW, 16);
			ctx.fillStyle = '#ffffff';
			ctx.fillText(rrLabel, left + boxW - badgeW + 1, y1 + 3);

			this.drawAnchor(ctx, x1, y1, selected);
			this.drawAnchor(ctx, left + boxW, y2, selected);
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

			ctx.fillStyle = up ? 'rgba(48, 209, 88, 0.16)' : 'rgba(255, 69, 58, 0.16)';
			ctx.fillRect(left, top, w, h);
			ctx.strokeStyle = up ? '#30d158' : '#ff453a';
			ctx.strokeRect(left, top, w, h);

			const sign = up ? '+' : '';
			const barText = item.barDiff !== null ? ` · ${item.barDiff} bar` : '';
			const label = `${sign}$${formatPrice(priceDiff)} (${sign}${pctDiff.toFixed(2)}%)${barText}`;
			const tw = ctx.measureText(label).width + 12;
			const labelX = Math.min(canvasWidth - tw - 4, Math.max(4, left + w / 2 - tw / 2));
			const labelY = up ? Math.max(18, top - 6) : Math.min(canvasHeight - 6, top + h + 16);

			ctx.fillStyle = up ? '#103b1d' : '#4a1412';
			ctx.fillRect(labelX, labelY - 13, tw, 17);
			ctx.strokeStyle = up ? '#30d158' : '#ff453a';
			ctx.strokeRect(labelX, labelY - 13, tw, 17);
			ctx.fillStyle = up ? '#86efac' : '#fca5a5';
			ctx.fillText(label, labelX + 6, labelY - 1);
		}
	}

	private drawAnchor(ctx: CanvasRenderingContext2D, x: number, y: number, selected: boolean) {
		ctx.fillStyle = selected ? '#30d158' : '#1c1c1e';
		ctx.strokeStyle = selected ? '#ffffff' : '#98989d';
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.arc(x, y, selected ? 4 : 3, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
	}
}

class ZoneFillPaneView implements IPrimitivePaneView {
	private rendererInstance = new ZoneFillRenderer();

	update(fvgZones: ResolvedZone[], obZones: ResolvedZone[]) {
		this.rendererInstance.update(fvgZones, obZones);
	}

	zOrder(): PrimitivePaneViewZOrder {
		return 'bottom';
	}

	renderer(): IPrimitivePaneRenderer {
		return this.rendererInstance;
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
		return 'top';
	}

	renderer(): IPrimitivePaneRenderer {
		return this.rendererInstance;
	}
}

/**
 * Renders unmitigated FVG/OB zones (fill behind candles, borders/labels & drawings above candles).
 */
export class ChartOverlaysPrimitive implements ISeriesPrimitive<Time> {
	private chart: IChartApi | null = null;
	private series: ISeriesApi<SeriesType, Time> | null = null;
	private requestUpdateFn: (() => void) | null = null;
	private fillView = new ZoneFillPaneView();
	private view = new OverlayPaneView();

	private fvgs: FvgZone[] = [];
	private obs: OrderBlockZone[] = [];
	private showFvg = false;
	private showOb = false;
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
			const x1 = resolveTimeX(timeScale, d.p1.time, width, fromSec, toSec, this.tfSeconds);
			const x2 = resolveTimeX(timeScale, d.p2.time, width, fromSec, toSec, this.tfSeconds);
			const y1 = this.series.priceToCoordinate(d.p1.price);
			const y2 = this.series.priceToCoordinate(d.p2.price);
			if (y1 === null || y2 === null) continue;

			if (d.type === 'hline' && Math.abs(y - y1) <= 7) return d.id;
			if (d.type === 'hray' && x >= x1 - 4 && Math.abs(y - y1) <= 7) return d.id;
			if (d.type === 'vline' && Math.abs(x - x1) <= 7) return d.id;
			if (d.type === 'box' || d.type === 'measure') {
				const minX = Math.min(x1, x2) - 4;
				const maxX = Math.max(x1, x2) + 4;
				const minY = Math.min(y1, y2) - 4;
				const maxY = Math.max(y1, y2) + 4;
				if (x >= minX && x <= maxX && y >= minY && y <= maxY) return d.id;
			}
			if (d.type === 'long' || d.type === 'short') {
				const { tpPrice } = computePositionTp(d);
				const yTp = this.series.priceToCoordinate(tpPrice);
				if (yTp === null) continue;
				const left = Math.min(x1, x2);
				const right = left + Math.max(120, Math.abs(x2 - x1));
				const minY = Math.min(y1, y2, yTp) - 4;
				const maxY = Math.max(y1, y2, yTp) + 4;
				if (x >= left - 4 && x <= right + 4 && y >= minY && y <= maxY) return d.id;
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
			if (d.type === 'fib' || d.type === 'fibx') {
				const x3 = d.p3
					? resolveTimeX(timeScale, d.p3.time, width, fromSec, toSec, this.tfSeconds)
					: x2;
				const minX = Math.min(x1, x2, x3);
				const maxX = Math.max(width - 70, x1, x2, x3);
				if (x >= minX && x <= maxX) {
					const defs = d.type === 'fib' ? FIB_RETRACE_LEVELS : FIB_EXT_LEVELS;
					const base = d.p3 ? d.p3.price : d.p2.price;
					const diff = d.p2.price - d.p1.price;
					for (const lv of defs) {
						const price = d.type === 'fib' ? base - diff * lv.ratio : base + diff * lv.ratio;
						const ly = this.series.priceToCoordinate(price);
						if (ly !== null && Math.abs(y - ly) <= 6) return d.id;
					}
				}
			}
		}
		return null;
	}

	updateAllViews() {
		if (!this.chart || !this.series) {
			this.fillView.update([], []);
			this.view.update([], [], [], false);
			return;
		}

		const timeScale = this.chart.timeScale();
		const range = timeScale.getVisibleRange();
		if (!range) {
			this.fillView.update([], []);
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
				const x1 = resolveTimeX(timeScale, startSec, width, fromSec, toSec, this.tfSeconds);
				resolvedFvgs.push({
					x1,
					x2: width,
					yTop,
					yBot,
					yMid,
					fill: z.type === 'BULLISH' ? 'rgba(48, 209, 88, 0.11)' : 'rgba(255, 69, 58, 0.11)',
					border: z.type === 'BULLISH' ? 'rgba(48, 209, 88, 0.45)' : 'rgba(255, 69, 58, 0.45)',
					label: z.type === 'BULLISH' ? 'FVG+' : 'FVG-',
					labelColor: z.type === 'BULLISH' ? '#30d158' : '#ff453a',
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
				const x1 = resolveTimeX(timeScale, startSec, width, fromSec, toSec, this.tfSeconds);
				resolvedObs.push({
					x1,
					x2: width,
					yTop,
					yBot,
					yMid,
					fill: z.type === 'BULLISH' ? 'rgba(100, 210, 255, 0.11)' : 'rgba(255, 159, 10, 0.11)',
					border: z.type === 'BULLISH' ? 'rgba(100, 210, 255, 0.5)' : 'rgba(255, 159, 10, 0.5)',
					label: z.type === 'BULLISH' ? 'OB+' : 'OB-',
					labelColor: z.type === 'BULLISH' ? '#64d2ff' : '#ff9f0a',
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
				const x1 = resolveTimeX(timeScale, d.p1.time, width, fromSec, toSec, this.tfSeconds);
				const x2 = resolveTimeX(timeScale, d.p2.time, width, fromSec, toSec, this.tfSeconds);
				const y1 = this.series.priceToCoordinate(d.p1.price);
				const y2 = this.series.priceToCoordinate(d.p2.price);
				if (y1 === null || y2 === null) continue;

				const x3 = d.p3
					? resolveTimeX(timeScale, d.p3.time, width, fromSec, toSec, this.tfSeconds)
					: null;
				const y3 = d.p3 ? this.series.priceToCoordinate(d.p3.price) : null;

				const fibLevels: ResolvedLevel[] = [];
				if (d.type === 'fib' || d.type === 'fibx') {
					const defs = d.type === 'fib' ? FIB_RETRACE_LEVELS : FIB_EXT_LEVELS;
					const base = d.p3 ? d.p3.price : d.p2.price;
					const diff = d.p2.price - d.p1.price;
					for (const lv of defs) {
						const price = d.type === 'fib' ? base - diff * lv.ratio : base + diff * lv.ratio;
						const y = this.series.priceToCoordinate(price);
						if (y !== null) fibLevels.push({ ratio: lv.ratio, price, y, color: lv.color });
					}
				}

				let tpPrice: number | null = null;
				let yTp: number | null = null;
				if (d.type === 'long' || d.type === 'short') {
					const pos = computePositionTp(d);
					tpPrice = pos.tpPrice;
					yTp = this.series.priceToCoordinate(tpPrice);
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
					x3,
					y3,
					yTp,
					tpPrice,
					selected: d.id === this.selectedId,
					fibLevels,
					barDiff
				});
			}
		}

		this.fillView.update(resolvedFvgs, resolvedObs);
		this.view.update(resolvedFvgs, resolvedObs, resolvedDrawings, this.showDrawings);
	}

	paneViews(): readonly IPrimitivePaneView[] {
		return [this.fillView, this.view];
	}
}
