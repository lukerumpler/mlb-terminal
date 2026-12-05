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
CREATE INDEX `authorized_feed_receipt_status_idx` ON `authorized_feed_receipts` (`processing_status`,`received_at`);--> statement-breakpoint
CREATE INDEX `authorized_feed_receipt_provider_event_idx` ON `authorized_feed_receipts` (`provider_integration_id`,`provider_event_id`);--> statement-breakpoint
CREATE INDEX `authorized_provider_enabled_idx` ON `authorized_provider_integrations` (`enabled`,`authorization_state`);--> statement-breakpoint
CREATE INDEX `tracking_event_session_time_idx` ON `tracking_events` (`tracking_session_id`,`observed_at`);--> statement-breakpoint
CREATE INDEX `tracking_measurement_metric_idx` ON `tracking_measurements` (`metric_family`,`metric_key`);--> statement-breakpoint
CREATE INDEX `tracking_participant_master_idx` ON `tracking_session_participants` (`player_master_id`);--> statement-breakpoint
CREATE INDEX `tracking_session_started_idx` ON `tracking_sessions` (`started_at`);