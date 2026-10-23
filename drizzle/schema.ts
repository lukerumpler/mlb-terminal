import {
  boolean,
  decimal,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  longtext,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Shared server-side API cache. Payloads are provider responses only; callers
 * still decide whether a fresh or stale record is acceptable for their route.
 */
export const apiResponseCache = mysqlTable("apiResponseCache", {
  id: int("id").autoincrement().primaryKey(),
  cacheKey: varchar("cacheKey", { length: 512 }).notNull().unique(),
  source: varchar("source", { length: 128 }).notNull(),
  payload: longtext("payload").notNull(),
  freshUntil: timestamp("freshUntil").notNull(),
  staleUntil: timestamp("staleUntil").notNull(),
  lastAttemptDay: varchar("lastAttemptDay", { length: 10 }),
  failureUntil: timestamp("failureUntil"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ApiResponseCache = typeof apiResponseCache.$inferSelect;
export type InsertApiResponseCache = typeof apiResponseCache.$inferInsert;

/** Aggregated cache outcomes for the current and recent UTC days. */
export const apiCacheTelemetry = mysqlTable("apiCacheTelemetry", {
  id: int("id").autoincrement().primaryKey(),
  telemetryKey: varchar("telemetryKey", { length: 256 }).notNull().unique(),
  provider: varchar("provider", { length: 128 }).notNull(),
  outcome: varchar("outcome", { length: 32 }).notNull(),
  day: varchar("day", { length: 10 }).notNull(),
  count: int("count").default(0).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ApiCacheTelemetry = typeof apiCacheTelemetry.$inferSelect;
export type InsertApiCacheTelemetry = typeof apiCacheTelemetry.$inferInsert;

/** UTC-backed observations for the uptime-monitor feature. */
export const uptimeMonitorChecks = mysqlTable(
  "uptime_monitor_checks",
  {
    id: int("id").autoincrement().primaryKey(),
    endpoint: varchar("endpoint", { length: 512 }).notNull(),
    statusCode: int("status_code").notNull(),
    latencyMs: int("latency_ms").notNull(),
    passed: boolean("passed").notNull(),
    checkedAt: timestamp("checked_at").notNull(),
    runKey: varchar("run_key", { length: 96 }).notNull(),
  },
  table => [
    index("uptime_monitor_endpoint_checked_idx").on(table.endpoint, table.checkedAt),
    uniqueIndex("uptime_monitor_endpoint_run_idx").on(table.endpoint, table.runKey),
  ]
);

/** The scheduled callback is authorized by its platform task identity. */
export const uptimeMonitorSchedules = mysqlTable(
  "uptime_monitor_schedules",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 96 }).notNull().unique(),
    scheduleCronTaskUid: varchar("schedule_cron_task_uid", { length: 65 }),
    cronExpression: varchar("cron_expression", { length: 64 }).notNull(),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => [index("uptime_monitor_task_uid_idx").on(table.scheduleCronTaskUid)]
);

export type UptimeMonitorCheck = typeof uptimeMonitorChecks.$inferSelect;
export type InsertUptimeMonitorCheck = typeof uptimeMonitorChecks.$inferInsert;

/** Personal scouting notes and structured reports. */
export const scoutingNotes = mysqlTable("scoutingNotes", {
  id: varchar("id", { length: 64 }).primaryKey(),
  userId: int("userId").notNull(),
  type: varchar("type", { length: 32 }).notNull(), // 'quick' | 'report'
  player: varchar("player", { length: 255 }).notNull(),
  team: varchar("team", { length: 128 }),
  pos: varchar("pos", { length: 64 }),
  pinned: boolean("pinned").default(false).notNull(),
  text: longtext("text"),
  summary: longtext("summary"),
  isPitcher: boolean("isPitcher").default(false).notNull(),
  grades: longtext("grades"), // JSON stringified tool grades
  fv: varchar("fv", { length: 32 }),
  risk: varchar("risk", { length: 32 }),
  eta: varchar("eta", { length: 32 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  deletedAt: timestamp("deletedAt"), // For soft delete sync
}, (table) => [
  index("scouting_notes_user_idx").on(table.userId),
  index("scouting_notes_updated_idx").on(table.updatedAt),
]);

export type ScoutingNote = typeof scoutingNotes.$inferSelect;
export type InsertScoutingNote = typeof scoutingNotes.$inferInsert;

/**
 * Normalized foundation records. These tables deliberately hold source-backed
 * identity and operational context only; statistics and derived SKIP metrics
 * remain in their provider-specific or analytical layers.
 */
export const playerMaster = mysqlTable(
  "player_master",
  {
    id: int("id").autoincrement().primaryKey(),
    mlbId: varchar("mlb_id", { length: 32 }).notNull(),
    displayName: varchar("display_name", { length: 255 }).notNull(),
    firstName: varchar("first_name", { length: 128 }),
    lastName: varchar("last_name", { length: 128 }),
    birthDate: varchar("birth_date", { length: 10 }),
    bats: varchar("bats", { length: 8 }),
    throws: varchar("throws", { length: 8 }),
    primaryPosition: varchar("primary_position", { length: 64 }),
    currentTeamMlbId: varchar("current_team_mlb_id", { length: 32 }),
    active: boolean("active"),
    source: varchar("source", { length: 128 }).notNull().default("MLB Stats API"),
    sourceUpdatedAt: timestamp("source_updated_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("player_master_mlb_id_uq").on(table.mlbId),
    index("player_master_current_team_idx").on(table.currentTeamMlbId),
  ]
);

export const teamMaster = mysqlTable(
  "team_master",
  {
    id: int("id").autoincrement().primaryKey(),
    mlbId: varchar("mlb_id", { length: 32 }).notNull(),
    franchiseMlbId: varchar("franchise_mlb_id", { length: 32 }),
    name: varchar("name", { length: 255 }).notNull(),
    abbreviation: varchar("abbreviation", { length: 8 }),
    league: varchar("league", { length: 64 }),
    division: varchar("division", { length: 64 }),
    venueMlbId: varchar("venue_mlb_id", { length: 32 }),
    active: boolean("active"),
    source: varchar("source", { length: 128 }).notNull().default("MLB Stats API"),
    sourceUpdatedAt: timestamp("source_updated_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("team_master_mlb_id_uq").on(table.mlbId),
    index("team_master_franchise_idx").on(table.franchiseMlbId),
  ]
);

export const venueMaster = mysqlTable(
  "venue_master",
  {
    id: int("id").autoincrement().primaryKey(),
    mlbId: varchar("mlb_id", { length: 32 }).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    city: varchar("city", { length: 128 }),
    state: varchar("state", { length: 128 }),
    timezone: varchar("timezone", { length: 96 }),
    capacity: int("capacity"),
    source: varchar("source", { length: 128 }).notNull().default("MLB Stats API"),
    sourceUpdatedAt: timestamp("source_updated_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => [uniqueIndex("venue_master_mlb_id_uq").on(table.mlbId)]
);

export const gameMaster = mysqlTable(
  "game_master",
  {
    id: int("id").autoincrement().primaryKey(),
    mlbGamePk: varchar("mlb_game_pk", { length: 32 }).notNull(),
    season: varchar("season", { length: 8 }),
    scheduledAt: timestamp("scheduled_at"),
    homeTeamMlbId: varchar("home_team_mlb_id", { length: 32 }).notNull(),
    awayTeamMlbId: varchar("away_team_mlb_id", { length: 32 }).notNull(),
    venueMlbId: varchar("venue_mlb_id", { length: 32 }),
    status: varchar("status", { length: 64 }),
    source: varchar("source", { length: 128 }).notNull().default("MLB Stats API"),
    sourceUpdatedAt: timestamp("source_updated_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("game_master_mlb_game_pk_uq").on(table.mlbGamePk),
    index("game_master_schedule_idx").on(table.scheduledAt),
    index("game_master_home_team_idx").on(table.homeTeamMlbId),
    index("game_master_away_team_idx").on(table.awayTeamMlbId),
  ]
);

/** Cross-provider identity claims, retained with their source and version. */
export const playerProviderIdentities = mysqlTable(
  "player_provider_identities",
  {
    id: int("id").autoincrement().primaryKey(),
    playerMasterId: int("player_master_id").notNull(),
    provider: varchar("provider", { length: 64 }).notNull(),
    providerId: varchar("provider_id", { length: 128 }).notNull(),
    source: varchar("source", { length: 128 }).notNull(),
    sourceVersion: varchar("source_version", { length: 128 }),
    matchMethod: varchar("match_method", { length: 64 }).notNull(),
    confidence: varchar("confidence", { length: 32 }).notNull(),
    sourceUpdatedAt: timestamp("source_updated_at"),
    lastVerifiedAt: timestamp("last_verified_at").defaultNow().notNull(),
    retiredAt: timestamp("retired_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("player_provider_identity_uq").on(table.provider, table.providerId),
    uniqueIndex("player_master_provider_uq").on(table.playerMasterId, table.provider),
    index("player_provider_identity_master_idx").on(table.playerMasterId),
  ]
);

/** Import ledger prevents unversioned public-data claims from becoming opaque. */
export const sourceImports = mysqlTable(
  "source_imports",
  {
    id: int("id").autoincrement().primaryKey(),
    source: varchar("source", { length: 128 }).notNull(),
    sourceVersion: varchar("source_version", { length: 128 }).notNull(),
    sourceUrl: varchar("source_url", { length: 512 }).notNull(),
    checksum: varchar("checksum", { length: 128 }),
    rowCount: int("row_count").notNull().default(0),
    importedAt: timestamp("imported_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  table => [uniqueIndex("source_import_version_uq").on(table.source, table.sourceVersion)]
);

/**
 * A short durable lease supplements local in-flight Maps. It coordinates
 * provider work across autoscaled server instances without replacing a route's
 * own cache, daily policy, cooldown, or stale fallback.
 */
export const providerRequestLeases = mysqlTable(
  "provider_request_leases",
  {
    id: int("id").autoincrement().primaryKey(),
    leaseKey: varchar("lease_key", { length: 256 }).notNull(),
    provider: varchar("provider", { length: 128 }).notNull(),
    scope: varchar("scope", { length: 128 }).notNull(),
    ownerToken: varchar("owner_token", { length: 96 }).notNull(),
    leaseUntil: timestamp("lease_until").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("provider_request_lease_key_uq").on(table.leaseKey),
    index("provider_request_lease_expiry_idx").on(table.leaseUntil),
  ]
);

export type PlayerMaster = typeof playerMaster.$inferSelect;
export type InsertPlayerMaster = typeof playerMaster.$inferInsert;
export type TeamMaster = typeof teamMaster.$inferSelect;
export type InsertTeamMaster = typeof teamMaster.$inferInsert;
export type VenueMaster = typeof venueMaster.$inferSelect;
export type InsertVenueMaster = typeof venueMaster.$inferInsert;
export type GameMaster = typeof gameMaster.$inferSelect;
export type InsertGameMaster = typeof gameMaster.$inferInsert;
export type PlayerProviderIdentity = typeof playerProviderIdentities.$inferSelect;
export type InsertPlayerProviderIdentity = typeof playerProviderIdentities.$inferInsert;

/**
 * Future club-authorized provider configuration. Rows must remain disabled
 * until an organization has supplied a current contract, authorized access,
 * and provider-specific authentication details. Secret values are never stored
 * here; only a future server-side environment variable name may be referenced.
 */
export const authorizedProviderIntegrations = mysqlTable(
  "authorized_provider_integrations",
  {
    id: int("id").autoincrement().primaryKey(),
    providerKey: varchar("provider_key", { length: 64 }).notNull(),
    displayName: varchar("display_name", { length: 128 }).notNull(),
    transport: mysqlEnum("transport", ["webhook", "api_pull", "file_drop", "stream"]).notNull(),
    authorizationState: mysqlEnum("authorization_state", ["not_authorized", "pending_review", "authorized", "retired"])
      .notNull()
      .default("not_authorized"),
    enabled: boolean("enabled").notNull().default(false),
    contractVersion: varchar("contract_version", { length: 128 }),
    signatureAlgorithm: varchar("signature_algorithm", { length: 64 }),
    signatureHeader: varchar("signature_header", { length: 128 }),
    eventIdHeader: varchar("event_id_header", { length: 128 }),
    secretEnvVar: varchar("secret_env_var", { length: 128 }),
    maxPayloadBytes: int("max_payload_bytes").notNull().default(2_097_152),
    activatedAt: timestamp("activated_at"),
    lastReceivedAt: timestamp("last_received_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("authorized_provider_key_uq").on(table.providerKey),
    index("authorized_provider_enabled_idx").on(table.enabled, table.authorizationState),
  ]
);

/**
 * Idempotent source-receipt ledger for future authorized raw feed messages.
 * Raw payload bytes stay in object storage; this table retains only an object
 * key, checksum, source timing, and processing status.
 */
export const authorizedFeedReceipts = mysqlTable(
  "authorized_feed_receipts",
  {
    id: int("id").autoincrement().primaryKey(),
    providerIntegrationId: int("provider_integration_id").notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 256 }).notNull(),
    providerEventId: varchar("provider_event_id", { length: 255 }),
    eventType: varchar("event_type", { length: 128 }).notNull(),
    contractVersion: varchar("contract_version", { length: 128 }),
    providerOccurredAt: timestamp("provider_occurred_at"),
    receivedAt: timestamp("received_at").defaultNow().notNull(),
    contentType: varchar("content_type", { length: 128 }),
    payloadStorageKey: varchar("payload_storage_key", { length: 512 }),
    payloadSha256: varchar("payload_sha256", { length: 64 }).notNull(),
    processingStatus: mysqlEnum("processing_status", ["received", "pending_normalization", "normalized", "rejected", "failed"])
      .notNull()
      .default("received"),
    rejectionCode: varchar("rejection_code", { length: 128 }),
    rejectionDetail: varchar("rejection_detail", { length: 512 }),
    normalizedAt: timestamp("normalized_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("authorized_feed_receipt_idempotency_uq").on(table.providerIntegrationId, table.idempotencyKey),
    index("authorized_feed_receipt_status_idx").on(table.processingStatus, table.receivedAt),
    index("authorized_feed_receipt_provider_event_idx").on(table.providerIntegrationId, table.providerEventId),
  ]
);

/** Future normalized vendor session; vocabulary remains provider-specific until an adapter maps it. */
export const trackingSessions = mysqlTable(
  "tracking_sessions",
  {
    id: int("id").autoincrement().primaryKey(),
    providerIntegrationId: int("provider_integration_id").notNull(),
    providerSessionId: varchar("provider_session_id", { length: 255 }).notNull(),
    sourceReceiptId: int("source_receipt_id"),
    sessionType: varchar("session_type", { length: 128 }),
    locationLabel: varchar("location_label", { length: 255 }),
    deviceIdentifier: varchar("device_identifier", { length: 255 }),
    startedAt: timestamp("started_at"),
    endedAt: timestamp("ended_at"),
    contractVersion: varchar("contract_version", { length: 128 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("tracking_session_provider_session_uq").on(table.providerIntegrationId, table.providerSessionId),
    index("tracking_session_started_idx").on(table.startedAt),
  ]
);

/** A session participant remains unmatched unless an approved exact identity claim links it to player_master. */
export const trackingSessionParticipants = mysqlTable(
  "tracking_session_participants",
  {
    id: int("id").autoincrement().primaryKey(),
    trackingSessionId: int("tracking_session_id").notNull(),
    providerParticipantId: varchar("provider_participant_id", { length: 255 }).notNull(),
    role: varchar("role", { length: 64 }),
    playerMasterId: int("player_master_id"),
    matchMethod: varchar("match_method", { length: 64 }),
    matchStatus: mysqlEnum("match_status", ["unmatched", "exact_identifier", "pending_review", "rejected"])
      .notNull()
      .default("unmatched"),
    sourceReceiptId: int("source_receipt_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("tracking_participant_session_provider_uq").on(table.trackingSessionId, table.providerParticipantId),
    index("tracking_participant_master_idx").on(table.playerMasterId),
  ]
);

/** Provider event or play preserved with its vendor identifier and receipt lineage. */
export const trackingEvents = mysqlTable(
  "tracking_events",
  {
    id: int("id").autoincrement().primaryKey(),
    providerIntegrationId: int("provider_integration_id").notNull(),
    trackingSessionId: int("tracking_session_id"),
    sourceReceiptId: int("source_receipt_id").notNull(),
    providerEventId: varchar("provider_event_id", { length: 255 }).notNull(),
    eventCategory: varchar("event_category", { length: 128 }).notNull(),
    observedAt: timestamp("observed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("tracking_event_provider_event_uq").on(table.providerIntegrationId, table.providerEventId),
    index("tracking_event_session_time_idx").on(table.trackingSessionId, table.observedAt),
  ]
);

/** Unit-bearing source observations; derived scouting values are intentionally not stored in this raw layer. */
export const trackingMeasurements = mysqlTable(
  "tracking_measurements",
  {
    id: int("id").autoincrement().primaryKey(),
    trackingEventId: int("tracking_event_id").notNull(),
    metricFamily: varchar("metric_family", { length: 96 }).notNull(),
    metricKey: varchar("metric_key", { length: 128 }).notNull(),
    value: decimal("value", { precision: 18, scale: 8 }).notNull(),
    unit: varchar("unit", { length: 64 }).notNull(),
    sourceField: varchar("source_field", { length: 255 }).notNull(),
    qualityState: varchar("quality_state", { length: 64 }),
    observedAt: timestamp("observed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("tracking_measurement_event_field_uq").on(table.trackingEventId, table.sourceField),
    index("tracking_measurement_metric_idx").on(table.metricFamily, table.metricKey),
  ]
);

export type AuthorizedProviderIntegration = typeof authorizedProviderIntegrations.$inferSelect;
export type InsertAuthorizedProviderIntegration = typeof authorizedProviderIntegrations.$inferInsert;
export type AuthorizedFeedReceipt = typeof authorizedFeedReceipts.$inferSelect;
export type InsertAuthorizedFeedReceipt = typeof authorizedFeedReceipts.$inferInsert;
/**
 * Versioned warehouse execution ledger. It is inert until a provider adapter
 * has an approved contract and the runtime explicitly enables ingestion.
 */
export const warehouseIngestionRuns = mysqlTable(
  "warehouse_ingestion_runs",
  {
    id: int("id").autoincrement().primaryKey(),
    runKey: varchar("run_key", { length: 256 }).notNull(),
    provider: varchar("provider", { length: 64 }).notNull(),
    scope: varchar("scope", { length: 128 }).notNull(),
    season: int("season").notNull(),
    sourceVersion: varchar("source_version", { length: 128 }).notNull(),
    sourceUrl: varchar("source_url", { length: 512 }).notNull(),
    parserVersion: varchar("parser_version", { length: 64 }).notNull(),
    status: mysqlEnum("status", ["pending", "running", "completed", "failed"])
      .notNull()
      .default("pending"),
    discoveredCount: int("discovered_count").notNull().default(0),
    claimedCount: int("claimed_count").notNull().default(0),
    storedCount: int("stored_count").notNull().default(0),
    skippedCount: int("skipped_count").notNull().default(0),
    failedCount: int("failed_count").notNull().default(0),
    startedAt: timestamp("started_at"),
    finishedAt: timestamp("finished_at"),
    failureReason: varchar("failure_reason", { length: 2048 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("warehouse_ingestion_run_key_uq").on(table.runKey),
    index("warehouse_ingestion_provider_status_idx").on(table.provider, table.status),
    index("warehouse_ingestion_season_idx").on(table.season, table.createdAt),
  ]
);

/**
 * Provider-neutral game work queue. The schedule owns season/date; a feed
 * write must not overwrite those fields or reset a claim attempt.
 */
export const warehouseGames = mysqlTable(
  "warehouse_games",
  {
    id: int("id").autoincrement().primaryKey(),
    provider: varchar("provider", { length: 64 }).notNull(),
    providerGameId: varchar("provider_game_id", { length: 128 }).notNull(),
    season: int("season").notNull(),
    officialDate: varchar("official_date", { length: 10 }).notNull(),
    homeTeamMlbId: varchar("home_team_mlb_id", { length: 32 }),
    awayTeamMlbId: varchar("away_team_mlb_id", { length: 32 }),
    status: varchar("status", { length: 64 }),
    sourceVersion: varchar("source_version", { length: 128 }).notNull(),
    sourceUrl: varchar("source_url", { length: 512 }).notNull(),
    observedAt: timestamp("observed_at"),
    ingestionStatus: mysqlEnum("ingestion_status", ["pending", "processing", "complete", "failed"])
      .notNull()
      .default("pending"),
    attemptCount: int("attempt_count").notNull().default(0),
    lastAttemptAt: timestamp("last_attempt_at"),
    failureReason: varchar("failure_reason", { length: 2048 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("warehouse_game_provider_id_uq").on(table.provider, table.providerGameId),
    index("warehouse_game_work_idx").on(table.provider, table.season, table.ingestionStatus, table.officialDate),
    index("warehouse_game_date_idx").on(table.officialDate),
  ]
);

/** Immutable, source-bearing pitch observations. No scouting grade is stored here. */
export const warehousePitches = mysqlTable(
  "warehouse_pitches",
  {
    id: int("id").autoincrement().primaryKey(),
    provider: varchar("provider", { length: 64 }).notNull(),
    providerGameId: varchar("provider_game_id", { length: 128 }).notNull(),
    atBatIndex: int("at_bat_index").notNull(),
    pitchIndex: int("pitch_index").notNull(),
    sourcePitchTypeCode: varchar("source_pitch_type_code", { length: 32 }),
    batterProviderId: varchar("batter_provider_id", { length: 128 }),
    pitcherProviderId: varchar("pitcher_provider_id", { length: 128 }),
    batSide: varchar("bat_side", { length: 8 }),
    throws: varchar("throws", { length: 8 }),
    startSpeed: decimal("start_speed", { precision: 10, scale: 3 }),
    spinRate: decimal("spin_rate", { precision: 12, scale: 3 }),
    breakVertical: decimal("break_vertical", { precision: 12, scale: 3 }),
    breakHorizontal: decimal("break_horizontal", { precision: 12, scale: 3 }),
    observedAt: timestamp("observed_at"),
    sourceVersion: varchar("source_version", { length: 128 }).notNull(),
    sourceUrl: varchar("source_url", { length: 512 }).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("warehouse_pitch_source_key_uq").on(table.provider, table.providerGameId, table.atBatIndex, table.pitchIndex),
    index("warehouse_pitch_game_idx").on(table.provider, table.providerGameId, table.atBatIndex),
    index("warehouse_pitch_pitcher_idx").on(table.provider, table.pitcherProviderId, table.observedAt),
    index("warehouse_pitch_batter_idx").on(table.provider, table.batterProviderId, table.observedAt),
  ]
);

export type WarehouseIngestionRun = typeof warehouseIngestionRuns.$inferSelect;
export type InsertWarehouseIngestionRun = typeof warehouseIngestionRuns.$inferInsert;
export type WarehouseGame = typeof warehouseGames.$inferSelect;
export type InsertWarehouseGame = typeof warehouseGames.$inferInsert;
export type WarehousePitch = typeof warehousePitches.$inferSelect;
export type InsertWarehousePitch = typeof warehousePitches.$inferInsert;

/**
 * Immutable provider export metadata. One row represents one accepted export
 * version, identified by its content hash and source contract.
 */
export const warSnapshotVersions = mysqlTable(
  "war_snapshot_versions",
  {
    id: int("id").autoincrement().primaryKey(),
    provider: varchar("provider", { length: 64 }).notNull(),
    scope: varchar("scope", { length: 32 }).notNull(),
    season: int("season").notNull(),
    sourceVersion: varchar("source_version", { length: 128 }).notNull(),
    sourceUrl: varchar("source_url", { length: 512 }).notNull(),
    contentSha256: varchar("content_sha256", { length: 64 }).notNull(),
    parserVersion: varchar("parser_version", { length: 64 }).notNull(),
    rowCount: int("row_count").notNull(),
    importedAt: timestamp("imported_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("war_snapshot_version_hash_uq").on(table.provider, table.scope, table.season, table.contentSha256),
    index("war_snapshot_version_lookup_idx").on(table.provider, table.scope, table.season, table.importedAt),
  ]
);

/** Provider-owned WAR observations for one player-season or team-season. */
export const warSnapshots = mysqlTable(
  "war_snapshots",
  {
    id: int("id").autoincrement().primaryKey(),
    snapshotVersionId: int("snapshot_version_id").notNull(),
    provider: varchar("provider", { length: 64 }).notNull(),
    scope: mysqlEnum("scope", ["player", "team"]).notNull(),
    season: int("season").notNull(),
    providerEntityId: varchar("provider_entity_id", { length: 128 }).notNull(),
    mlbEntityId: varchar("mlb_entity_id", { length: 32 }),
    displayName: varchar("display_name", { length: 255 }),
    teamAbbreviation: varchar("team_abbreviation", { length: 8 }),
    totalWar: decimal("total_war", { precision: 10, scale: 3 }),
    battingWar: decimal("batting_war", { precision: 10, scale: 3 }),
    pitchingWar: decimal("pitching_war", { precision: 10, scale: 3 }),
    defensiveWar: decimal("defensive_war", { precision: 10, scale: 3 }),
    offensiveWar: decimal("offensive_war", { precision: 10, scale: 3 }),
    wrcPlus: decimal("wrc_plus", { precision: 10, scale: 3 }),
    sourceRowNumber: int("source_row_number").notNull(),
    observedAt: timestamp("observed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("war_snapshot_identity_uq").on(table.snapshotVersionId, table.scope, table.providerEntityId),
    index("war_snapshot_player_lookup_idx").on(table.scope, table.mlbEntityId, table.season, table.provider),
    index("war_snapshot_team_lookup_idx").on(table.scope, table.teamAbbreviation, table.season, table.provider),
    index("war_snapshot_version_idx").on(table.snapshotVersionId),
  ]
);

export type WarSnapshotVersion = typeof warSnapshotVersions.$inferSelect;
export type InsertWarSnapshotVersion = typeof warSnapshotVersions.$inferInsert;
export type WarSnapshot = typeof warSnapshots.$inferSelect;
export type InsertWarSnapshot = typeof warSnapshots.$inferInsert;
