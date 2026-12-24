import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import Database from 'better-sqlite3';
import * as schema from './schema';
import { env } from '$env/dynamic/private';

let cachedDb: BetterSQLite3Database<typeof schema> | null = null;

/**
 * Lazily open SQLite so SvelteKit build-time module analysis does not require DATABASE_URL.
 */
export function getDb(): BetterSQLite3Database<typeof schema> {
	if (cachedDb) return cachedDb;
	if (!env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
	const client = new Database(env.DATABASE_URL);
	cachedDb = drizzle(client, { schema });
	return cachedDb;
}
