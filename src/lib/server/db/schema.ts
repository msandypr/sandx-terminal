import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';

export const candles = sqliteTable(
	'candles',
	{
		id: text('id').primaryKey(),
		symbol: text('symbol').notNull(),
		timeframe: text('timeframe').notNull(),
		timestamp: integer('timestamp').notNull(),
		open: real('open').notNull(),
		high: real('high').notNull(),
		low: real('low').notNull(),
		close: real('close').notNull(),
		volume: real('volume').notNull(),
		quoteVolume: real('quote_volume').notNull()
	},
	(table) => [
		index('idx_candles_symbol_tf_time').on(table.symbol, table.timeframe, table.timestamp)
	]
);

export const signals = sqliteTable(
	'signals',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		symbol: text('symbol').notNull(),
		timeframe: text('timeframe').notNull(),
		direction: text('direction').notNull(), // 'LONG' | 'SHORT' | 'WAIT' | 'NO_TRADE'
		score: real('score').notNull(),
		probability: real('probability').notNull(),
		expectedValue: real('expected_value').notNull(),
		entry: real('entry').notNull(),
		stopLoss: real('stop_loss').notNull(),
		takeProfit: real('take_profit').notNull(),
		riskReward: real('risk_reward').notNull(),
		strategy: text('strategy').notNull(),
		reasons: text('reasons').notNull(), // JSON string array
		risks: text('risks').notNull(), // JSON string array
		createdAt: integer('created_at').notNull()
	},
	(table) => [index('idx_signals_symbol_created').on(table.symbol, table.createdAt)]
);

export const settings = sqliteTable('settings', {
	key: text('key').primaryKey(),
	value: text('value').notNull(),
	updatedAt: integer('updated_at').notNull()
});
