CREATE TABLE `authorized_feed_receipts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`provider_integration_id` int NOT NULL,
	`idempotency_key` varchar(256) NOT NULL,
	`provider_event_id` varchar(255),
	`event_type` varchar(128) NOT NULL,
	`contract_version` varchar(128),
	`provider_occurred_at` timestamp,
	`received_at` timestamp NOT NULL DEFAULT (now()),
	`content_type` varchar(128),
	`payload_storage_key` varchar(512),
	`payload_sha256` varchar(64) NOT NULL,
	`processing_status` enum('received','pending_normalization','normalized','rejected','failed') NOT NULL DEFAULT 'received',
	`rejection_code` varchar(128),
	`rejection_detail` varchar(512),
	`normalized_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `authorized_feed_receipts_id` PRIMARY KEY(`id`),
	CONSTRAINT `authorized_feed_receipt_idempotency_uq` UNIQUE(`provider_integration_id`,`idempotency_key`)
);
--> statement-breakpoint
CREATE TABLE `authorized_provider_integrations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`provider_key` varchar(64) NOT NULL,
	`display_name` varchar(128) NOT NULL,
	`transport` enum('webhook','api_pull','file_drop','stream') NOT NULL,
	`authorization_state` enum('not_authorized','pending_review','authorized','retired') NOT NULL DEFAULT 'not_authorized',
	`enabled` boolean NOT NULL DEFAULT false,
	`contract_version` varchar(128),
	`signature_algorithm` varchar(64),
	`signature_header` varchar(128),
	`event_id_header` varchar(128),
	`secret_env_var` varchar(128),
	`max_payload_bytes` int NOT NULL DEFAULT 2097152,
	`activated_at` timestamp,
	`last_received_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `authorized_provider_integrations_id` PRIMARY KEY(`id`),
	CONSTRAINT `authorized_provider_key_uq` UNIQUE(`provider_key`)
);
--> statement-breakpoint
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
CREATE TABLE `tracking_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`provider_integration_id` int NOT NULL,
	`tracking_session_id` int,
	`source_receipt_id` int NOT NULL,
	`provider_event_id` varchar(255) NOT NULL,
	`event_category` varchar(128) NOT NULL,
	`observed_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tracking_events_id` PRIMARY KEY(`id`),
	CONSTRAINT `tracking_event_provider_event_uq` UNIQUE(`provider_integration_id`,`provider_event_id`)
);
--> statement-breakpoint
CREATE TABLE `tracking_measurements` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tracking_event_id` int NOT NULL,
	`metric_family` varchar(96) NOT NULL,
	`metric_key` varchar(128) NOT NULL,
	`value` decimal(18,8) NOT NULL,
	`unit` varchar(64) NOT NULL,
	`source_field` varchar(255) NOT NULL,
	`quality_state` varchar(64),
	`observed_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `tracking_measurements_id` PRIMARY KEY(`id`),
	CONSTRAINT `tracking_measurement_event_field_uq` UNIQUE(`tracking_event_id`,`source_field`)
);
--> statement-breakpoint
CREATE TABLE `tracking_session_participants` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tracking_session_id` int NOT NULL,
	`provider_participant_id` varchar(255) NOT NULL,
	`role` varchar(64),
	`player_master_id` int,
	`match_method` varchar(64),
	`match_status` enum('unmatched','exact_identifier','pending_review','rejected') NOT NULL DEFAULT 'unmatched',
	`source_receipt_id` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tracking_session_participants_id` PRIMARY KEY(`id`),
	CONSTRAINT `tracking_participant_session_provider_uq` UNIQUE(`tracking_session_id`,`provider_participant_id`)
);
--> statement-breakpoint
CREATE TABLE `tracking_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`provider_integration_id` int NOT NULL,
	`provider_session_id` varchar(255) NOT NULL,
	`source_receipt_id` int,
	`session_type` varchar(128),
	`location_label` varchar(255),
	`device_identifier` varchar(255),
	`started_at` timestamp,
	`ended_at` timestamp,
	`contract_version` varchar(128),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tracking_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `tracking_session_provider_session_uq` UNIQUE(`provider_integration_id`,`provider_session_id`)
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
CREATE INDEX `authorized_feed_receipt_status_idx` ON `authorized_feed_receipts` (`processing_status`,`received_at`);--> statement-breakpoint
CREATE INDEX `authorized_feed_receipt_provider_event_idx` ON `authorized_feed_receipts` (`provider_integration_id`,`provider_event_id`);--> statement-breakpoint
CREATE INDEX `authorized_provider_enabled_idx` ON `authorized_provider_integrations` (`enabled`,`authorization_state`);--> statement-breakpoint
CREATE INDEX `game_master_schedule_idx` ON `game_master` (`scheduled_at`);--> statement-breakpoint
CREATE INDEX `game_master_home_team_idx` ON `game_master` (`home_team_mlb_id`);--> statement-breakpoint
CREATE INDEX `game_master_away_team_idx` ON `game_master` (`away_team_mlb_id`);--> statement-breakpoint
CREATE INDEX `player_master_current_team_idx` ON `player_master` (`current_team_mlb_id`);--> statement-breakpoint
CREATE INDEX `player_provider_identity_master_idx` ON `player_provider_identities` (`player_master_id`);--> statement-breakpoint
CREATE INDEX `provider_request_lease_expiry_idx` ON `provider_request_leases` (`lease_until`);--> statement-breakpoint
CREATE INDEX `team_master_franchise_idx` ON `team_master` (`franchise_mlb_id`);--> statement-breakpoint
CREATE INDEX `tracking_event_session_time_idx` ON `tracking_events` (`tracking_session_id`,`observed_at`);--> statement-breakpoint
CREATE INDEX `tracking_measurement_metric_idx` ON `tracking_measurements` (`metric_family`,`metric_key`);--> statement-breakpoint
CREATE INDEX `tracking_participant_master_idx` ON `tracking_session_participants` (`player_master_id`);--> statement-breakpoint
CREATE INDEX `tracking_session_started_idx` ON `tracking_sessions` (`started_at`);--> statement-breakpoint
CREATE INDEX `war_snapshot_version_lookup_idx` ON `war_snapshot_versions` (`provider`,`scope`,`season`,`imported_at`);--> statement-breakpoint
CREATE INDEX `war_snapshot_player_lookup_idx` ON `war_snapshots` (`scope`,`mlb_entity_id`,`season`,`provider`);--> statement-breakpoint
CREATE INDEX `war_snapshot_team_lookup_idx` ON `war_snapshots` (`scope`,`team_abbreviation`,`season`,`provider`);--> statement-breakpoint
CREATE INDEX `war_snapshot_version_idx` ON `war_snapshots` (`snapshot_version_id`);--> statement-breakpoint
CREATE INDEX `warehouse_game_work_idx` ON `warehouse_games` (`provider`,`season`,`ingestion_status`,`official_date`);--> statement-breakpoint
CREATE INDEX `warehouse_game_date_idx` ON `warehouse_games` (`official_date`);--> statement-breakpoint
CREATE INDEX `warehouse_ingestion_provider_status_idx` ON `warehouse_ingestion_runs` (`provider`,`status`);--> statement-breakpoint
CREATE INDEX `warehouse_ingestion_season_idx` ON `warehouse_ingestion_runs` (`season`,`created_at`);--> statement-breakpoint
CREATE INDEX `warehouse_pitch_game_idx` ON `warehouse_pitches` (`provider`,`provider_game_id`,`at_bat_index`);--> statement-breakpoint
CREATE INDEX `warehouse_pitch_pitcher_idx` ON `warehouse_pitches` (`provider`,`pitcher_provider_id`,`observed_at`);--> statement-breakpoint
CREATE INDEX `warehouse_pitch_batter_idx` ON `warehouse_pitches` (`provider`,`batter_provider_id`,`observed_at`);