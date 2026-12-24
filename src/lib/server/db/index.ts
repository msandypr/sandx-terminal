import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import Database from 'better-sqlite3';
import * as schema from './schema';
import { env } from '$env/dynamic/private';

let cachedDb: BetterSQLite3Database<typeof schema> | null = null;

function ensureTables(client: Database.Database) {
	client.exec(`
		CREATE TABLE IF NOT EXISTS candles (
			id TEXT PRIMARY KEY,
			symbol TEXT NOT NULL,
			timeframe TEXT NOT NULL,
			timestamp INTEGER NOT NULL,
			open REAL NOT NULL,
			high REAL NOT NULL,
			low REAL NOT NULL,
			close REAL NOT NULL,
			volume REAL NOT NULL,
			quote_volume REAL NOT NULL
		);
		CREATE INDEX IF NOT EXISTS idx_candles_symbol_tf_time
			ON candles (symbol, timeframe, timestamp);

		CREATE TABLE IF NOT EXISTS signals (
			id TEXT PRIMARY KEY,
			symbol TEXT NOT NULL,
			timeframe TEXT NOT NULL,
			direction TEXT NOT NULL,
			score REAL NOT NULL,
			probability REAL NOT NULL,
			expected_value REAL NOT NULL,
			entry REAL NOT NULL,
			stop_loss REAL NOT NULL,
			take_profit REAL NOT NULL,
			risk_reward REAL NOT NULL,
			strategy TEXT NOT NULL,
			reasons TEXT NOT NULL,
			risks TEXT NOT NULL,
			created_at INTEGER NOT NULL
		);
		CREATE INDEX IF NOT EXISTS idx_signals_symbol_created
			ON signals (symbol, created_at);

		CREATE TABLE IF NOT EXISTS settings (
			key TEXT PRIMARY KEY,
			value TEXT NOT NULL,
			updated_at INTEGER NOT NULL
		);
	`);
}

/**
 * Lazily open SQLite and ensure tables exist so fresh DBs and builds work cleanly.
 */
export function getDb(): BetterSQLite3Database<typeof schema> {
	if (cachedDb) return cachedDb;
	if (!env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
	const client = new Database(env.DATABASE_URL);
	ensureTables(client);
	cachedDb = drizzle(client, { schema });
	return cachedDb;
}
