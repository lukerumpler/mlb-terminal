import { readFile } from "node:fs/promises";
import { getDb } from "../server/db.ts";
import {
  getWarExportReadiness,
  parseWarExport,
  persistWarExport,
  readWarExportConfig,
  type WarExportScope,
} from "../server/data-foundation/war-export.ts";

function valueAfter(args: string[], flag: string) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

function usage() {
  console.error(
    "Usage: pnpm ingest:war -- --scope player|team --season YYYY --file export.csv"
  );
}

const args = process.argv.slice(2);
const scope = valueAfter(args, "--scope") as WarExportScope | undefined;
const season = Number(valueAfter(args, "--season"));
const file = valueAfter(args, "--file");
if (
  (scope !== "player" && scope !== "team") ||
  !Number.isInteger(season) ||
  !file
) {
  usage();
  process.exitCode = 2;
} else {
  const config = readWarExportConfig();
  const readiness = getWarExportReadiness(config);
  if (!readiness.ready || !config.provider) {
    throw new Error(`WAR export connector is not ready: ${readiness.reason}`);
  }
  const raw = await readFile(file);
  const parsed = parseWarExport(raw, scope);
  if (!parsed.ok) throw new Error(`${parsed.code}: ${parsed.detail}`);
  const db = await getDb();
  if (!db) throw new Error("DATABASE_URL is not configured");
  const result = await persistWarExport(
    db,
    {
      provider: config.provider,
      scope,
      season,
      sourceUrl: config.sourceUrl,
      sourceVersion: config.sourceVersion,
      raw,
    },
    parsed
  );
  console.log(
    JSON.stringify({
      ...result,
      provider: config.provider,
      scope,
      season,
      contentSha256: parsed.contentSha256,
    })
  );
}
