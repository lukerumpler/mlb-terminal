CREATE TABLE `game_master` (
	`id` int AUTO_INCREMENT NOT NULL,
	`mlb_game_pk` varchar(32) NOT NULL,
	`season` varchar(8),
	`scheduled_at` timestamp,
	`home_team_mlb_id` varchar(32) NOT NULL,
	`away_team_mlb_id` varchar(32) NOT NULL,
	`venue_mlb_id` varchar(32),
	`status` varchar(64),
	`source` varchar(128) NOT NULL DEFAULT 'MLB Stats API',
	`source_updated_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `game_master_id` PRIMARY KEY(`id`),
	CONSTRAINT `game_master_mlb_game_pk_uq` UNIQUE(`mlb_game_pk`)
);
--> statement-breakpoint
CREATE TABLE `player_master` (
	`id` int AUTO_INCREMENT NOT NULL,
	`mlb_id` varchar(32) NOT NULL,
	`display_name` varchar(255) NOT NULL,
	`first_name` varchar(128),
	`last_name` varchar(128),
	`birth_date` varchar(10),
	`bats` varchar(8),
	`throws` varchar(8),
	`primary_position` varchar(64),
	`current_team_mlb_id` varchar(32),
	`active` boolean,
	`source` varchar(128) NOT NULL DEFAULT 'MLB Stats API',
	`source_updated_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `player_master_id` PRIMARY KEY(`id`),
	CONSTRAINT `player_master_mlb_id_uq` UNIQUE(`mlb_id`)
);
--> statement-breakpoint
CREATE TABLE `player_provider_identities` (
	`id` int AUTO_INCREMENT NOT NULL,
	`player_master_id` int NOT NULL,
	`provider` varchar(64) NOT NULL,
	`provider_id` varchar(128) NOT NULL,
	`source` varchar(128) NOT NULL,
	`source_version` varchar(128),
	`match_method` varchar(64) NOT NULL,
	`confidence` varchar(32) NOT NULL,
	`source_updated_at` timestamp,
	`last_verified_at` timestamp NOT NULL DEFAULT (now()),
	`retired_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `player_provider_identities_id` PRIMARY KEY(`id`),
	CONSTRAINT `player_provider_identity_uq` UNIQUE(`provider`,`provider_id`),
	CONSTRAINT `player_master_provider_uq` UNIQUE(`player_master_id`,`provider`)
);
--> statement-breakpoint
CREATE TABLE `provider_request_leases` (
	`id` int AUTO_INCREMENT NOT NULL,
	`lease_key` varchar(256) NOT NULL,
	`provider` varchar(128) NOT NULL,
	`scope` varchar(128) NOT NULL,
	`owner_token` varchar(96) NOT NULL,
	`lease_until` timestamp NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `provider_request_leases_id` PRIMARY KEY(`id`),
	CONSTRAINT `provider_request_lease_key_uq` UNIQUE(`lease_key`)
);
--> statement-breakpoint
CREATE TABLE `source_imports` (
	`id` int AUTO_INCREMENT NOT NULL,
	`source` varchar(128) NOT NULL,
	`source_version` varchar(128) NOT NULL,
	`source_url` varchar(512) NOT NULL,
	`checksum` varchar(128),
	`row_count` int NOT NULL DEFAULT 0,
	`imported_at` timestamp NOT NULL DEFAULT (now()),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `source_imports_id` PRIMARY KEY(`id`),
	CONSTRAINT `source_import_version_uq` UNIQUE(`source`,`source_version`)
);
--> statement-breakpoint
CREATE TABLE `team_master` (
	`id` int AUTO_INCREMENT NOT NULL,
	`mlb_id` varchar(32) NOT NULL,
	`franchise_mlb_id` varchar(32),
	`name` varchar(255) NOT NULL,
	`abbreviation` varchar(8),
	`league` varchar(64),
	`division` varchar(64),
	`venue_mlb_id` varchar(32),
	`active` boolean,
	`source` varchar(128) NOT NULL DEFAULT 'MLB Stats API',
	`source_updated_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `team_master_id` PRIMARY KEY(`id`),
	CONSTRAINT `team_master_mlb_id_uq` UNIQUE(`mlb_id`)
);
--> statement-breakpoint
CREATE TABLE `venue_master` (
	`id` int AUTO_INCREMENT NOT NULL,
	`mlb_id` varchar(32) NOT NULL,
	`name` varchar(255) NOT NULL,
	`city` varchar(128),
	`state` varchar(128),
	`timezone` varchar(96),
	`capacity` int,
	`source` varchar(128) NOT NULL DEFAULT 'MLB Stats API',
	`source_updated_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `venue_master_id` PRIMARY KEY(`id`),
	CONSTRAINT `venue_master_mlb_id_uq` UNIQUE(`mlb_id`)
);
--> statement-breakpoint
CREATE INDEX `game_master_schedule_idx` ON `game_master` (`scheduled_at`);--> statement-breakpoint
CREATE INDEX `game_master_home_team_idx` ON `game_master` (`home_team_mlb_id`);--> statement-breakpoint
CREATE INDEX `game_master_away_team_idx` ON `game_master` (`away_team_mlb_id`);--> statement-breakpoint
CREATE INDEX `player_master_current_team_idx` ON `player_master` (`current_team_mlb_id`);--> statement-breakpoint
CREATE INDEX `player_provider_identity_master_idx` ON `player_provider_identities` (`player_master_id`);--> statement-breakpoint
CREATE INDEX `provider_request_lease_expiry_idx` ON `provider_request_leases` (`lease_until`);--> statement-breakpoint
CREATE INDEX `team_master_franchise_idx` ON `team_master` (`franchise_mlb_id`);