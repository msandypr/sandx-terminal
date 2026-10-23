import type { SessionAnalysis, SessionType } from '../types/market';

/**
 * Detect active crypto trading session & volume killzone
 * - Asia Session: 00:00 - 07:00 UTC (07:00 - 14:00 WIB)
 * - London Killzone: 07:00 - 11:00 UTC (14:00 - 18:00 WIB) -> high volatility expansion
 * - New York Killzone: 12:00 - 17:00 UTC (19:00 - 00:00 WIB) -> peak institutional volume
 * - Off Hours: 17:00 - 24:00 UTC
 */
export function detectTradingSession(timestamp: number = Date.now()): SessionAnalysis {
	const date = new Date(timestamp);
	const utcHour = date.getUTCHours();
	const utcDay = date.getUTCDay(); // 0 = Sunday, 6 = Saturday

	const isWeekend = utcDay === 0 || utcDay === 6;

	let session: SessionType = 'OFF_HOURS';
	let label = 'Off-Hours';
	let isHighVolumeWindow = false;

	if (isWeekend) {
		session = 'OFF_HOURS';
		label = 'Weekend (Low Liquidity)';
		isHighVolumeWindow = false;
	} else if (utcHour >= 12 && utcHour < 17) {
		session = 'NY_KILLZONE';
		label = 'NY Killzone (Peak Volume)';
		isHighVolumeWindow = true;
	} else if (utcHour >= 7 && utcHour < 11) {
		session = 'LONDON_KILLZONE';
		label = 'London Killzone (High Volatility)';
		isHighVolumeWindow = true;
	} else if (utcHour >= 0 && utcHour < 7) {
		session = 'ASIA';
		label = 'Asia Session (Range Formation)';
		isHighVolumeWindow = false;
	} else {
		session = 'OFF_HOURS';
		label = 'US Close / Late Session';
		isHighVolumeWindow = false;
	}

	return {
		session,
		label,
		isHighVolumeWindow,
		utcHour
	};
}
