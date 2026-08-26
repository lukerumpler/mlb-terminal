import {
  boolean,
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
