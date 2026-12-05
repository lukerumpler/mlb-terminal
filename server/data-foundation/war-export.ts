import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  warSnapshots,
  warSnapshotVersions,
  type InsertWarSnapshot,
  type InsertWarSnapshotVersion,
} from "../../drizzle/schema.js";

export const WAR_EXPORT_PARSER_VERSION = "war-export-v1";
export const WAR_EXPORT_MAX_BYTES = 5 * 1024 * 1024;
export const WAR_EXPORT_MAX_ROWS = 100_000;
export const WAR_EXPORT_PROVIDERS = [
  "fangraphs",
  "baseball-reference",
] as const;
export const WAR_EXPORT_SCOPES = ["player", "team"] as const;

export type WarExportProvider = (typeof WAR_EXPORT_PROVIDERS)[number];
export type WarExportScope = (typeof WAR_EXPORT_SCOPES)[number];
export type WarExportAuthorizationState =
  | "not_authorized"
  | "pending_review"
  | "authorized"
  | "retired";

export type WarExportConnectorConfig = {
  provider: WarExportProvider;
  enabled: boolean;
  authorizationState: WarExportAuthorizationState;
  sourceUrl: string;
  sourceVersion: string;
  maxBytes: number;
};

export type WarExportRow = {
  providerEntityId: string;
  mlbEntityId: string | null;
  displayName: string | null;
  teamAbbreviation: string | null;
  totalWar: number | null;
  battingWar: number | null;
  pitchingWar: number | null;
  defensiveWar: number | null;
  offensiveWar: number | null;
  wrcPlus: number | null;
  sourceRowNumber: number;
  observedAt: Date | null;
};

export type WarExportParseResult =
  | {
      ok: true;
      rows: WarExportRow[];
      contentSha256: string;
      format: "csv" | "json";
    }
  | {
      ok: false;
      code: string;
      detail: string;
    };

export type WarExportIngestInput = {
  provider: WarExportProvider;
  scope: WarExportScope;
  season: number;
  sourceUrl: string;
  sourceVersion: string;
  raw: string | Buffer;
};

export type WarExportReadiness = {
  enabled: boolean;
  authorized: boolean;
  ready: boolean;
  provider: WarExportProvider | null;
  sourceUrl: string | null;
  sourceVersion: string | null;
  reason: string;
};

function clean(value: unknown, max = 255) {
  const text = String(value ?? "").trim();
  return text ? text.slice(0, max) : null;
}

function numberOrNull(value: unknown) {
  if (value == null || String(value).trim() === "") return null;
  const parsed = Number(String(value).replace(/[,%]/g, "").trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeKey(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function pick(record: Record<string, unknown>, aliases: string[]) {
  const entries = Object.entries(record);
  for (const alias of aliases) {
    const key = normalizeKey(alias);
    const found = entries.find(([name]) => normalizeKey(name) === key);
    if (found) return found[1];
  }
  return undefined;
}

function splitCsvLine(line: string) {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += char;
    }
  }
  if (quoted) throw new Error("unterminated quoted CSV field");
  cells.push(cell.trim());
  return cells;
}

function parseCsv(raw: string): Record<string, unknown>[] {
  const lines = raw
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter(line => line.trim());
  if (lines.length < 2)
    throw new Error(
      "CSV export must contain a header and at least one data row"
    );
  const headers = splitCsvLine(lines[0]);
  if (headers.some(header => !header))
    throw new Error("CSV export contains an empty header");
  return lines.slice(1).map(line => {
    const values = splitCsvLine(line);
    if (values.length !== headers.length)
      throw new Error(
        "CSV row has a different number of fields than the header"
      );
    return Object.fromEntries(
      headers.map((header, index) => [header, values[index]])
    );
  });
}

function parseJson(raw: string): Record<string, unknown>[] {
  const parsed: unknown = JSON.parse(raw);
  const rows = Array.isArray(parsed)
    ? parsed
    : (parsed as { rows?: unknown })?.rows;
  if (!Array.isArray(rows))
    throw new Error(
      "JSON export must be an array or an object with a rows array"
    );
  if (
    !rows.every(row => row && typeof row === "object" && !Array.isArray(row))
  ) {
    throw new Error("JSON export rows must be objects");
  }
  return rows as Record<string, unknown>[];
}

function normalizeRow(
  record: Record<string, unknown>,
  scope: WarExportScope,
  rowNumber: number
): WarExportRow {
  const providerEntityId = clean(
    pick(
      record,
      scope === "player"
        ? ["player_id", "playerid", "player_identifier", "id", "key"]
        : ["team_id", "teamid", "team_identifier", "team", "id", "key"]
    ),
    128
  );
  if (!providerEntityId)
    throw new Error(`row ${rowNumber}: provider entity identifier is required`);
  const values = {
    providerEntityId,
    mlbEntityId: clean(
      pick(record, ["mlb_id", "mlbid", "mlb_player_id", "mlb_team_id"]),
      32
    ),
    displayName: clean(
      pick(record, ["name", "player_name", "player", "team_name", "team"])
    ),
    teamAbbreviation:
      clean(
        pick(record, ["team_abbreviation", "team_abbr", "team", "tm"]),
        8
      )?.toUpperCase() || null,
    totalWar: numberOrNull(
      pick(record, ["war", "total_war", "totalwar", "rwar", "fwar", "bwar"])
    ),
    battingWar: numberOrNull(
      pick(record, [
        "batting_war",
        "bat_war",
        "position_player_war",
        "position_war",
      ])
    ),
    pitchingWar: numberOrNull(
      pick(record, ["pitching_war", "pit_war", "pwar"])
    ),
    defensiveWar: numberOrNull(
      pick(record, ["defensive_war", "def_war", "dwar", "fielding_war"])
    ),
    offensiveWar: numberOrNull(
      pick(record, ["offensive_war", "off_war", "owar"])
    ),
    wrcPlus: numberOrNull(pick(record, ["wrc_plus", "wrc+", "wrcplus"])),
    sourceRowNumber: rowNumber,
    observedAt: null,
  };
  if (
    [
      values.totalWar,
      values.battingWar,
      values.pitchingWar,
      values.defensiveWar,
      values.offensiveWar,
      values.wrcPlus,
    ].every(value => value == null)
  ) {
    throw new Error(
      `row ${rowNumber}: at least one supported WAR metric is required`
    );
  }
  return values;
}

export function parseWarExport(
  rawInput: string | Buffer,
  scope: WarExportScope
): WarExportParseResult {
  const raw = Buffer.isBuffer(rawInput)
    ? rawInput
    : Buffer.from(rawInput, "utf8");
  if (raw.length === 0)
    return { ok: false, code: "EMPTY_EXPORT", detail: "The export is empty." };
  if (raw.length > WAR_EXPORT_MAX_BYTES)
    return {
      ok: false,
      code: "EXPORT_TOO_LARGE",
      detail: `The export exceeds ${WAR_EXPORT_MAX_BYTES} bytes.`,
    };
  const text = raw.toString("utf8");
  const format =
    text.trimStart().startsWith("[") || text.trimStart().startsWith("{")
      ? "json"
      : "csv";
  try {
    const records = format === "json" ? parseJson(text) : parseCsv(text);
    if (records.length === 0)
      return {
        ok: false,
        code: "EMPTY_EXPORT",
        detail: "The export has no rows.",
      };
    if (records.length > WAR_EXPORT_MAX_ROWS)
      return {
        ok: false,
        code: "TOO_MANY_ROWS",
        detail: `The export exceeds ${WAR_EXPORT_MAX_ROWS} rows.`,
      };
    const rows = records.map((record, index) =>
      normalizeRow(record, scope, index + 2)
    );
    const ids = new Set<string>();
    for (const row of rows) {
      const key = row.providerEntityId;
      if (ids.has(key))
        return {
          ok: false,
          code: "DUPLICATE_ENTITY",
          detail: `Duplicate provider entity ${key}.`,
        };
      ids.add(key);
    }
    return {
      ok: true,
      rows,
      contentSha256: createHash("sha256").update(raw).digest("hex"),
      format,
    };
  } catch (error) {
    return {
      ok: false,
      code: "INVALID_EXPORT",
      detail:
        error instanceof Error
          ? error.message
          : "The export could not be parsed.",
    };
  }
}

export function readWarExportConfig(
  env: NodeJS.ProcessEnv = process.env
): WarExportConnectorConfig {
  const provider = String(env.WAR_EXPORT_PROVIDER || "")
    .trim()
    .toLowerCase() as WarExportProvider;
  return {
    provider,
    enabled: env.WAR_EXPORT_ENABLED === "true",
    authorizationState: String(
      env.WAR_EXPORT_AUTHORIZATION_STATE || "not_authorized"
    ) as WarExportAuthorizationState,
    sourceUrl: String(env.WAR_EXPORT_SOURCE_URL || "").trim(),
    sourceVersion: String(env.WAR_EXPORT_SOURCE_VERSION || "").trim(),
    maxBytes: Number(env.WAR_EXPORT_MAX_BYTES || WAR_EXPORT_MAX_BYTES),
  };
}

export function getWarExportReadiness(
  config = readWarExportConfig()
): WarExportReadiness {
  const authorized = config.authorizationState === "authorized";
  const providerValid = WAR_EXPORT_PROVIDERS.includes(config.provider);
  const ready = Boolean(
    config.enabled &&
      authorized &&
      providerValid &&
      config.sourceUrl &&
      config.sourceVersion
  );
  return {
    enabled: config.enabled,
    authorized,
    ready,
    provider: providerValid ? config.provider : null,
    sourceUrl: config.sourceUrl || null,
    sourceVersion: config.sourceVersion || null,
    reason: ready
      ? "Authorized WAR export connector is ready."
      : "WAR ingestion is disabled until provider authorization, export metadata, and the enable flag are all configured.",
  };
}

export function buildWarSnapshotVersion(
  input: WarExportIngestInput,
  parsed: Extract<WarExportParseResult, { ok: true }>
): InsertWarSnapshotVersion {
  return {
    provider: input.provider,
    scope: input.scope,
    season: input.season,
    sourceVersion: input.sourceVersion,
    sourceUrl: input.sourceUrl,
    contentSha256: parsed.contentSha256,
    parserVersion: WAR_EXPORT_PARSER_VERSION,
    rowCount: parsed.rows.length,
  };
}

export function buildWarSnapshotRows(
  snapshotVersionId: number,
  input: WarExportIngestInput,
  parsed: Extract<WarExportParseResult, { ok: true }>
): InsertWarSnapshot[] {
  return parsed.rows.map(row => ({
    snapshotVersionId,
    provider: input.provider,
    scope: input.scope,
    season: input.season,
    providerEntityId: row.providerEntityId,
    mlbEntityId: row.mlbEntityId,
    displayName: row.displayName,
    teamAbbreviation: row.teamAbbreviation,
    totalWar: row.totalWar == null ? null : String(row.totalWar),
    battingWar: row.battingWar == null ? null : String(row.battingWar),
    pitchingWar: row.pitchingWar == null ? null : String(row.pitchingWar),
    defensiveWar: row.defensiveWar == null ? null : String(row.defensiveWar),
    offensiveWar: row.offensiveWar == null ? null : String(row.offensiveWar),
    wrcPlus: row.wrcPlus == null ? null : String(row.wrcPlus),
    sourceRowNumber: row.sourceRowNumber,
    observedAt: row.observedAt,
  }));
}

export async function persistWarExport(
  db: any,
  input: WarExportIngestInput,
  parsed: Extract<WarExportParseResult, { ok: true }>
) {
  const version = buildWarSnapshotVersion(input, parsed);
  const existing = await db
    .select()
    .from(warSnapshotVersions)
    .where(
      and(
        eq(warSnapshotVersions.provider, version.provider),
        eq(warSnapshotVersions.scope, version.scope),
        eq(warSnapshotVersions.season, version.season),
        eq(warSnapshotVersions.contentSha256, version.contentSha256)
      )
    )
    .limit(1);
  if (existing[0])
    return {
      versionId: existing[0].id,
      inserted: false,
      rowCount: existing[0].rowCount,
    };
  return db.transaction(async (tx: any) => {
    const inserted = await tx.insert(warSnapshotVersions).values(version);
    const versionId = Number(inserted[0]?.insertId);
    if (!Number.isInteger(versionId) || versionId < 1)
      throw new Error("WAR snapshot version insert did not return an id");
    await tx
      .insert(warSnapshots)
      .values(buildWarSnapshotRows(versionId, input, parsed));
    return { versionId, inserted: true, rowCount: parsed.rows.length };
  });
}
