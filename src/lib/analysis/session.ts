import type { SessionAnalysis } from '../types/market';

export type WorldMarketSession = {
	name: 'Sydney' | 'Tokyo' | 'London' | 'New York';
	isOpen: boolean;
	color: string;
};

const MARKET_WINDOWS: {
	name: WorldMarketSession['name'];
	openUtc: number;
	closeUtc: number;
	color: string;
}[] = [
	{ name: 'Sydney', openUtc: 22, closeUtc: 7, color: '#a1a1aa' },
	{ name: 'Tokyo', openUtc: 0, closeUtc: 9, color: '#38bdf8' },
	{ name: 'London', openUtc: 7, closeUtc: 16, color: '#f59e0b' },
	{ name: 'New York', openUtc: 12, closeUtc: 21, color: '#f472b6' }
];

function isHourInRange(hour: number, open: number, close: number): boolean {
	if (open < close) return hour >= open && hour < close;
	return hour >= open || hour < close;
}

/**
 * Detect active crypto trading session & volume killzone in UTC.
 */
export function detectTradingSession(timestamp: number = Date.now()): SessionAnalysis {
	const date = new Date(timestamp);
	const utcHour = date.getUTCHours();
	const utcDay = date.getUTCDay();
	const isWeekend = utcDay === 0 || utcDay === 6;

	if (isWeekend) {
		return {
			session: 'OFF_HOURS',
			label: 'Weekend (Low Liquidity)',
			isHighVolumeWindow: false,
			utcHour
		};
	}

	if (utcHour >= 12 && utcHour < 17) {
		return {
			session: 'NY_KILLZONE',
			label: 'NY Killzone (Peak Volume)',
			isHighVolumeWindow: true,
			utcHour
		};
	}

	if (utcHour >= 7 && utcHour < 11) {
		return {
			session: 'LONDON_KILLZONE',
			label: 'London Killzone (High Volatility)',
			isHighVolumeWindow: true,
			utcHour
		};
	}

	if (utcHour >= 0 && utcHour < 7) {
		return {
			session: 'ASIA',
			label: 'Asia Session (Range Formation)',
			isHighVolumeWindow: false,
			utcHour
		};
	}

	return {
		session: 'OFF_HOURS',
		label: 'US Close / Late Session',
		isHighVolumeWindow: false,
		utcHour
	};
}

/**
 * Compute world market open/close status and next session transition label for the chart bar.
 */
export function getWorldMarketStatus(timestamp: number = Date.now()): {
	markets: WorldMarketSession[];
	statusLabel: string;
} {
	const date = new Date(timestamp);
	const utcDay = date.getUTCDay();
	const utcHour = date.getUTCHours();
	const utcMin = date.getUTCMinutes();
	const currentMinutes = utcHour * 60 + utcMin;
	const isWeekend = utcDay === 0 || utcDay === 6;

	const markets: WorldMarketSession[] = MARKET_WINDOWS.map((w) => ({
		name: w.name,
		isOpen: !isWeekend && isHourInRange(utcHour, w.openUtc, w.closeUtc),
		color: w.color
	}));

	if (isWeekend) {
		return { markets, statusLabel: 'Akhir pekan · Crypto 24/7' };
	}

	// Prefer reporting the active primary session close countdown (NY > London > Tokyo).
	const priorityOrder: WorldMarketSession['name'][] = ['New York', 'London', 'Tokyo'];
	for (const name of priorityOrder) {
		const win = MARKET_WINDOWS.find((w) => w.name === name);
		if (win && isHourInRange(utcHour, win.openUtc, win.closeUtc)) {
			const closeMinutes = win.closeUtc * 60;
			const diff =
				closeMinutes >= currentMinutes
					? closeMinutes - currentMinutes
					: 1440 - currentMinutes + closeMinutes;
			const h = Math.floor(diff / 60);
			const m = diff % 60;
			return { markets, statusLabel: `${win.name} tutup ${h}j ${m}m` };
		}
	}

	// Otherwise report time until next Tokyo/Sydney open.
	const nextOpen = 24 * 60 - currentMinutes;
	const h = Math.floor(nextOpen / 60);
	const m = nextOpen % 60;
	return { markets, statusLabel: `Tokyo buka ${h}j ${m}m` };
}
