import { json } from '@sveltejs/kit';
import { desc, eq } from 'drizzle-orm';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/server/db';
import { signals as signalsTable } from '$lib/server/db/schema';
import { isValidSymbol } from '$lib/types/market';

export const GET: RequestHandler = async ({ url }) => {
	const rawSym = (url.searchParams.get('symbol') || '').trim().toUpperCase();
	if (rawSym && !isValidSymbol(rawSym)) {
		return json({ success: false, error: 'Invalid symbol parameter' }, { status: 400 });
	}
	const rawLimit = parseInt(url.searchParams.get('limit') || '20', 10);
	const limit = Math.min(Math.max(Number.isNaN(rawLimit) ? 20 : rawLimit, 5), 100);

	try {
		const db = getDb();
		const rows = rawSym
			? db
					.select()
					.from(signalsTable)
					.where(eq(signalsTable.symbol, rawSym))
					.orderBy(desc(signalsTable.createdAt))
					.limit(limit)
					.all()
			: db.select().from(signalsTable).orderBy(desc(signalsTable.createdAt)).limit(limit).all();

		return json({
			success: true,
			signals: rows.map((r) => ({
				id: r.id,
				symbol: r.symbol,
				timeframe: r.timeframe,
				direction: r.direction,
				score: r.score,
				probability: r.probability,
				expectedValue: r.expectedValue,
				entry: r.entry,
				stopLoss: r.stopLoss,
				takeProfit: r.takeProfit,
				riskReward: r.riskReward,
				strategy: r.strategy,
				createdAt: r.createdAt
			}))
		});
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Failed to load signal history';
		return json({ success: false, signals: [], error: message }, { status: 500 });
	}
};
