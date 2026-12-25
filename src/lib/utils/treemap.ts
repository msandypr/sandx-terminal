export type TreemapInput = {
	id: string;
	weight: number;
};

export type TreemapRect<T extends TreemapInput> = {
	x: number; // 0..100 (%)
	y: number; // 0..100 (%)
	w: number; // 0..100 (%)
	h: number; // 0..100 (%)
	item: T;
};

function worstAspect(row: { scaled: number }[], side: number): number {
	if (row.length === 0 || side <= 0) return Infinity;
	let sum = 0;
	let max = 0;
	let min = Infinity;
	for (const r of row) {
		sum += r.scaled;
		if (r.scaled > max) max = r.scaled;
		if (r.scaled < min) min = r.scaled;
	}
	if (min <= 0 || sum <= 0) return Infinity;
	const s2 = side * side;
	const sum2 = sum * sum;
	return Math.max((s2 * max) / sum2, sum2 / (s2 * min));
}

/**
 * Pure squarified treemap layout returning percentage coordinates (0..100)
 * so tiles scale responsively inside any container aspect ratio.
 */
export function computeSquarifiedTreemap<T extends TreemapInput>(
	items: T[],
	width: number = 1000,
	height: number = 560
): TreemapRect<T>[] {
	const positive = items.filter((item) => item.weight > 0).sort((a, b) => b.weight - a.weight);
	if (positive.length === 0) return [];

	const totalWeight = positive.reduce((acc, item) => acc + item.weight, 0);
	const totalArea = width * height;
	const nodes = positive.map((item) => ({
		item,
		scaled: (item.weight / totalWeight) * totalArea
	}));

	const rects: TreemapRect<T>[] = [];
	let x = 0;
	let y = 0;
	let w = width;
	let h = height;
	let remaining = nodes;

	const placeRow = (row: typeof nodes) => {
		const rowArea = row.reduce((acc, n) => acc + n.scaled, 0);
		if (rowArea <= 0) return;

		if (w >= h) {
			const stripW = rowArea / h;
			let curY = y;
			for (const n of row) {
				const rectH = stripW > 0 ? n.scaled / stripW : 0;
				rects.push({
					x: (x / width) * 100,
					y: (curY / height) * 100,
					w: (stripW / width) * 100,
					h: (rectH / height) * 100,
					item: n.item
				});
				curY += rectH;
			}
			x += stripW;
			w = Math.max(0, w - stripW);
		} else {
			const stripH = rowArea / w;
			let curX = x;
			for (const n of row) {
				const rectW = stripH > 0 ? n.scaled / stripH : 0;
				rects.push({
					x: (curX / width) * 100,
					y: (y / height) * 100,
					w: (rectW / width) * 100,
					h: (stripH / height) * 100,
					item: n.item
				});
				curX += rectW;
			}
			y += stripH;
			h = Math.max(0, h - stripH);
		}
	};

	while (remaining.length > 0 && w > 0 && h > 0) {
		const side = Math.min(w, h);
		const row: typeof nodes = [remaining[0]];
		let idx = 1;

		while (idx < remaining.length) {
			const next = remaining[idx];
			const currWorst = worstAspect(row, side);
			const nextWorst = worstAspect([...row, next], side);
			if (nextWorst <= currWorst) {
				row.push(next);
				idx += 1;
			} else {
				break;
			}
		}

		placeRow(row);
		remaining = remaining.slice(idx);
	}

	return rects;
}
