import { timingSafeEqual } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../db.ts";
import { warSnapshots, warSnapshotVersions } from "../../drizzle/schema.js";
import {
  WAR_EXPORT_PROVIDERS,
  WAR_EXPORT_SCOPES,
  getWarExportReadiness,
  parseWarExport,
  persistWarExport,
  readWarExportConfig,
  type WarExportProvider,
  type WarExportScope,
} from "../data-foundation/war-export.ts";

function tokenMatches(expected: string, supplied: string) {
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

function validSeason(value: unknown) {
  const season = Number(value);
  const latest = new Date().getUTCFullYear() + 1;
  return Number.isInteger(season) && season >= 1876 && season <= latest
    ? season
    : null;
}

function validScope(value: unknown): value is WarExportScope {
  return WAR_EXPORT_SCOPES.includes(value as WarExportScope);
}

function validProvider(value: unknown): value is WarExportProvider {
  return WAR_EXPORT_PROVIDERS.includes(value as WarExportProvider);
}

export default async function warSnapshotsHandler(req: any, res: any) {
  const config = readWarExportConfig();
  const readiness = getWarExportReadiness(config);
  if (req.method === "GET") {
    const db = await getDb();
    if (!db)
      return res
        .status(200)
        .json({ available: false, readiness, snapshots: [] });
    const season = validSeason(req.query?.season);
    const scope = req.query?.scope;
    if (!season || !validScope(scope)) {
      return res
        .status(400)
        .json({ error: "season and scope=player|team are required" });
    }
    const rows = await db
      .select()
      .from(warSnapshots)
      .where(
        and(eq(warSnapshots.scope, scope), eq(warSnapshots.season, season))
      )
      .orderBy(desc(warSnapshots.createdAt))
      .limit(500);
    return res.status(200).json({
      available: true,
      source: "versioned authorized WAR export",
      readiness,
      season,
      scope,
      snapshots: rows,
    });
  }
  if (req.method !== "POST")
    return res.status(405).json({ error: "Method not allowed" });
  if (!readiness.ready || !config.provider) {
    return res.status(503).json({
      error: "WAR export connector is not authorized and enabled",
      readiness,
    });
  }
  const ingestToken = process.env.WAR_EXPORT_INGEST_TOKEN;
  const suppliedToken = String(req.headers?.["x-war-ingest-token"] || "");
  if (!ingestToken || !tokenMatches(ingestToken, suppliedToken)) {
    return res
      .status(401)
      .json({ error: "Valid WAR ingestion token required" });
  }
  const season = validSeason(req.body?.season);
  const scope = req.body?.scope;
  const provider = String(req.body?.provider || config.provider).toLowerCase();
  const sourceUrl = String(req.body?.sourceUrl || config.sourceUrl).trim();
  const sourceVersion = String(
    req.body?.sourceVersion || config.sourceVersion
  ).trim();
  if (!season || !validScope(scope) || !validProvider(provider)) {
    return res
      .status(400)
      .json({ error: "provider, season, and scope=player|team are required" });
  }
  if (
    provider !== config.provider ||
    sourceUrl !== config.sourceUrl ||
    sourceVersion !== config.sourceVersion
  ) {
    return res.status(400).json({
      error:
        "Export metadata does not match the configured authorized connector",
    });
  }
  const raw = req.body?.export;
  if (typeof raw !== "string")
    return res
      .status(400)
      .json({ error: "export must be a CSV or JSON string" });
  const parsed = parseWarExport(raw, scope);
  if (!parsed.ok)
    return res.status(422).json({ error: parsed.detail, code: parsed.code });
  const db = await getDb();
  if (!db) return res.status(503).json({ error: "database-not-configured" });
  const result = await persistWarExport(
    db,
    { provider, scope, season, sourceUrl, sourceVersion, raw },
    parsed
  );
  return res.status(result.inserted ? 201 : 200).json({
    available: true,
    source: "versioned authorized WAR export",
    ...result,
    contentSha256: parsed.contentSha256,
  });
}
