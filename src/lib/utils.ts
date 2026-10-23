import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}

export function getPricePrecision(price: number): { precision: number; minMove: number } {
	if (!price || isNaN(price)) return { precision: 2, minMove: 0.01 };
	const abs = Math.abs(price);
	if (abs < 0.0001) return { precision: 8, minMove: 0.00000001 };
	if (abs < 0.01) return { precision: 6, minMove: 0.000001 };
	if (abs < 1) return { precision: 4, minMove: 0.0001 };
	if (abs < 10) return { precision: 3, minMove: 0.001 };
	return { precision: 2, minMove: 0.01 };
}

export function formatPrice(price: number | null | undefined): string {
	if (price === null || price === undefined || isNaN(price)) return '---';
	const abs = Math.abs(price);
	if (abs >= 1000) {
		return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	}
	if (abs >= 10) {
		return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	}
	if (abs >= 1) {
		return price.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
	}
	if (abs >= 0.01) {
		return price.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
	}
	if (abs >= 0.0001) {
		return price.toLocaleString('en-US', { minimumFractionDigits: 6, maximumFractionDigits: 6 });
	}
	return price.toLocaleString('en-US', { minimumFractionDigits: 8, maximumFractionDigits: 8 });
}

export function roundPrice(price: number, currentRefPrice?: number): number {
	const ref = currentRefPrice ?? price;
	const { precision } = getPricePrecision(ref);
	return Number(price.toFixed(precision));
}
