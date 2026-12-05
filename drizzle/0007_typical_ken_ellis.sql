CREATE TABLE `warehouse_games` (
	`id` int AUTO_INCREMENT NOT NULL,
	`provider` varchar(64) NOT NULL,
	`provider_game_id` varchar(128) NOT NULL,
	`season` int NOT NULL,
	`official_date` varchar(10) NOT NULL,
	`home_team_mlb_id` varchar(32),
	`away_team_mlb_id` varchar(32),
	`status` varchar(64),
	`source_version` varchar(128) NOT NULL,
	`source_url` varchar(512) NOT NULL,
	`observed_at` timestamp,
	`ingestion_status` enum('pending','processing','complete','failed') NOT NULL DEFAULT 'pending',
	`attempt_count` int NOT NULL DEFAULT 0,
	`last_attempt_at` timestamp,
	`failure_reason` varchar(2048),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `warehouse_games_id` PRIMARY KEY(`id`),
	CONSTRAINT `warehouse_game_provider_id_uq` UNIQUE(`provider`,`provider_game_id`)
);
--> statement-breakpoint
CREATE TABLE `warehouse_ingestion_runs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`run_key` varchar(256) NOT NULL,
	`provider` varchar(64) NOT NULL,
	`scope` varchar(128) NOT NULL,
	`season` int NOT NULL,
	`source_version` varchar(128) NOT NULL,
	`source_url` varchar(512) NOT NULL,
	`parser_version` varchar(64) NOT NULL,
	`status` enum('pending','running','completed','failed') NOT NULL DEFAULT 'pending',
	`discovered_count` int NOT NULL DEFAULT 0,
	`claimed_count` int NOT NULL DEFAULT 0,
	`stored_count` int NOT NULL DEFAULT 0,
	`skipped_count` int NOT NULL DEFAULT 0,
	`failed_count` int NOT NULL DEFAULT 0,
	`started_at` timestamp,
	`finished_at` timestamp,
	`failure_reason` varchar(2048),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `warehouse_ingestion_runs_id` PRIMARY KEY(`id`),
	CONSTRAINT `warehouse_ingestion_run_key_uq` UNIQUE(`run_key`)
);
--> statement-breakpoint
CREATE TABLE `warehouse_pitches` (
	`id` int AUTO_INCREMENT NOT NULL,
	`provider` varchar(64) NOT NULL,
	`provider_game_id` varchar(128) NOT NULL,
	`at_bat_index` int NOT NULL,
	`pitch_index` int NOT NULL,
	`source_pitch_type_code` varchar(32),
	`batter_provider_id` varchar(128),
	`pitcher_provider_id` varchar(128),
	`bat_side` varchar(8),
	`throws` varchar(8),
	`start_speed` decimal(10,3),
	`spin_rate` decimal(12,3),
	`break_vertical` decimal(12,3),
	`break_horizontal` decimal(12,3),
	`observed_at` timestamp,
	`source_version` varchar(128) NOT NULL,
	`source_url` varchar(512) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `warehouse_pitches_id` PRIMARY KEY(`id`),
	CONSTRAINT `warehouse_pitch_source_key_uq` UNIQUE(`provider`,`provider_game_id`,`at_bat_index`,`pitch_index`)
);
--> statement-breakpoint
CREATE INDEX `warehouse_game_work_idx` ON `warehouse_games` (`provider`,`season`,`ingestion_status`,`official_date`);--> statement-breakpoint
CREATE INDEX `warehouse_game_date_idx` ON `warehouse_games` (`official_date`);--> statement-breakpoint
CREATE INDEX `warehouse_ingestion_provider_status_idx` ON `warehouse_ingestion_runs` (`provider`,`status`);--> statement-breakpoint
CREATE INDEX `warehouse_ingestion_season_idx` ON `warehouse_ingestion_runs` (`season`,`created_at`);--> statement-breakpoint
CREATE INDEX `warehouse_pitch_game_idx` ON `warehouse_pitches` (`provider`,`provider_game_id`,`at_bat_index`);--> statement-breakpoint
CREATE INDEX `warehouse_pitch_pitcher_idx` ON `warehouse_pitches` (`provider`,`pitcher_provider_id`,`observed_at`);--> statement-breakpoint
CREATE INDEX `warehouse_pitch_batter_idx` ON `warehouse_pitches` (`provider`,`batter_provider_id`,`observed_at`);