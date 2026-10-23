CREATE TABLE `candles` (
	`id` text PRIMARY KEY NOT NULL,
	`symbol` text NOT NULL,
	`timeframe` text NOT NULL,
	`timestamp` integer NOT NULL,
	`open` real NOT NULL,
	`high` real NOT NULL,
	`low` real NOT NULL,
	`close` real NOT NULL,
	`volume` real NOT NULL,
	`quote_volume` real NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_candles_symbol_tf_time` ON `candles` (`symbol`,`timeframe`,`timestamp`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `signals` (
	`id` text PRIMARY KEY NOT NULL,
	`symbol` text NOT NULL,
	`timeframe` text NOT NULL,
	`direction` text NOT NULL,
	`score` real NOT NULL,
	`probability` real NOT NULL,
	`expected_value` real NOT NULL,
	`entry` real NOT NULL,
	`stop_loss` real NOT NULL,
	`take_profit` real NOT NULL,
	`risk_reward` real NOT NULL,
	`strategy` text NOT NULL,
	`reasons` text NOT NULL,
	`risks` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_signals_symbol_created` ON `signals` (`symbol`,`created_at`);