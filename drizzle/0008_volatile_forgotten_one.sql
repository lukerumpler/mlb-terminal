CREATE TABLE `war_snapshot_versions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`provider` varchar(64) NOT NULL,
	`scope` varchar(32) NOT NULL,
	`season` int NOT NULL,
	`source_version` varchar(128) NOT NULL,
	`source_url` varchar(512) NOT NULL,
	`content_sha256` varchar(64) NOT NULL,
	`parser_version` varchar(64) NOT NULL,
	`row_count` int NOT NULL,
	`imported_at` timestamp NOT NULL DEFAULT (now()),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `war_snapshot_versions_id` PRIMARY KEY(`id`),
	CONSTRAINT `war_snapshot_version_hash_uq` UNIQUE(`provider`,`scope`,`season`,`content_sha256`)
);
--> statement-breakpoint
CREATE TABLE `war_snapshots` (
	`id` int AUTO_INCREMENT NOT NULL,
	`snapshot_version_id` int NOT NULL,
	`provider` varchar(64) NOT NULL,
	`scope` enum('player','team') NOT NULL,
	`season` int NOT NULL,
	`provider_entity_id` varchar(128) NOT NULL,
	`mlb_entity_id` varchar(32),
	`display_name` varchar(255),
	`team_abbreviation` varchar(8),
	`total_war` decimal(10,3),
	`batting_war` decimal(10,3),
	`pitching_war` decimal(10,3),
	`defensive_war` decimal(10,3),
	`offensive_war` decimal(10,3),
	`wrc_plus` decimal(10,3),
	`source_row_number` int NOT NULL,
	`observed_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `war_snapshots_id` PRIMARY KEY(`id`),
	CONSTRAINT `war_snapshot_identity_uq` UNIQUE(`snapshot_version_id`,`scope`,`provider_entity_id`)
);
--> statement-breakpoint
CREATE INDEX `war_snapshot_version_lookup_idx` ON `war_snapshot_versions` (`provider`,`scope`,`season`,`imported_at`);--> statement-breakpoint
CREATE INDEX `war_snapshot_player_lookup_idx` ON `war_snapshots` (`scope`,`mlb_entity_id`,`season`,`provider`);--> statement-breakpoint
CREATE INDEX `war_snapshot_team_lookup_idx` ON `war_snapshots` (`scope`,`team_abbreviation`,`season`,`provider`);--> statement-breakpoint
CREATE INDEX `war_snapshot_version_idx` ON `war_snapshots` (`snapshot_version_id`);