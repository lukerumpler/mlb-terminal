/**
 * Read-side adapter for /api/mlb-warehouse.
 *
 * The archive route used MLB-specific `mlb_*` tables. Mainline deliberately
 * stores provider-neutral facts in `warehouse_*` tables, so this module maps
 * those facts explicitly instead of copying archive SQL or inventing values.
 *
 * Mapping rules:
 * - providerGameId -> archive-style gamePk only when the provider id is numeric;
 * - officialDate, season, status and team ids come from warehouse_games;
 * - team names/abbreviations come from team_master when an exact MLB id exists;
 * - pitchIndex is the neutral source's pitch ordinal; no synthetic event index is
 *   created;
 * - fields not present in the neutral schema remain null or are omitted.
 */
import { and, desc, eq, gte, lte, or, sql } from "drizzle-orm";
import type { MySql2Database } from "drizzle-orm/mysql2";
import {
  teamMaster,
  warehouseGames,
  warehousePitches,
} from "../../drizzle/schema.js";
import { MLB_WAREHOUSE_MAPPING } from "./mapping.js";

export const MLB_WAREHOUSE_PROVIDER = MLB_WAREHOUSE_MAPPING.provider;
const MAX_PAGE_SIZE = 250;
const MAX_PAGE = 100_000;

const toInt = (value: number | undefined, fallback: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.trunc(value)
    : fallback;

export const clampPageSize = (value: number | undefined) =>
  Math.min(MAX_PAGE_SIZE, Math.max(1, toInt(value, 50)));
export const clampPage = (value: number | undefined) =>
  Math.min(MAX_PAGE, Math.max(1, toInt(value, 1)));

function providerId(value: unknown): string {
  return String(value ?? "").trim();
}

export function toMlbGamePk(value: unknown): number | null {
  const normalized = providerId(value);
  return /^\d+$/.test(normalized) ? Number(normalized) : null;
}

function nullableNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function mapProviderNeutralPitch(row: any) {
  return {
    ...row,
    providerGameId: providerId(row.providerGameId),
    batterProviderId: row.batterProviderId ?? null,
    pitcherProviderId: row.pitcherProviderId ?? null,
    startSpeed: nullableNumber(row.startSpeed),
    spinRate: nullableNumber(row.spinRate),
    breakVertical: nullableNumber(row.breakVertical),
    breakHorizontal: nullableNumber(row.breakHorizontal),
  };
}

async function mapGame(db: MySql2Database<any>, row: any) {
  const [homeTeam, awayTeam] = await Promise.all([
    row.homeTeamMlbId
      ? db
          .select({
            name: teamMaster.name,
            abbreviation: teamMaster.abbreviation,
          })
          .from(teamMaster)
          .where(eq(teamMaster.mlbId, String(row.homeTeamMlbId)))
          .limit(1)
      : Promise.resolve([]),
    row.awayTeamMlbId
      ? db
          .select({
            name: teamMaster.name,
            abbreviation: teamMaster.abbreviation,
          })
          .from(teamMaster)
          .where(eq(teamMaster.mlbId, String(row.awayTeamMlbId)))
          .limit(1)
      : Promise.resolve([]),
  ]);

  return {
    ...row,
    gamePk: toMlbGamePk(row.providerGameId),
    providerGameId: providerId(row.providerGameId),
    homeTeamId: toMlbGamePk(row.homeTeamMlbId),
    awayTeamId: toMlbGamePk(row.awayTeamMlbId),
    homeTeamName: homeTeam[0]?.name ?? null,
    homeTeamAbbr: homeTeam[0]?.abbreviation ?? null,
    awayTeamName: awayTeam[0]?.name ?? null,
    awayTeamAbbr: awayTeam[0]?.abbreviation ?? null,
    venueId: null,
    venueName: null,
    homeScore: null,
    awayScore: null,
  };
}

export function createMlbWarehouseQueries(db: MySql2Database<any>) {
  return {
    async getGame(gamePk: number) {
      const rows = await db
        .select()
        .from(warehouseGames)
        .where(
          and(
            eq(warehouseGames.provider, MLB_WAREHOUSE_PROVIDER),
            eq(warehouseGames.providerGameId, String(gamePk))
          )
        )
        .limit(1);
      return rows[0] ? mapGame(db, rows[0]) : null;
    },

    async getGamePitches(
      gamePk: number,
      opts: { page?: number; pageSize?: number } = {}
    ) {
      const page = clampPage(opts.page);
      const pageSize = clampPageSize(opts.pageSize);
      const offset = (page - 1) * pageSize;
      const rows = await db
        .select()
        .from(warehousePitches)
        .where(
          and(
            eq(warehousePitches.provider, MLB_WAREHOUSE_PROVIDER),
            eq(warehousePitches.providerGameId, String(gamePk))
          )
        )
        .orderBy(warehousePitches.atBatIndex, warehousePitches.pitchIndex)
        .limit(pageSize)
        .offset(offset);
      return { page, pageSize, pitches: rows.map(mapProviderNeutralPitch) };
    },

    async getPlayerArsenal(playerId: number, season: number) {
      const rows = await db
        .select({
          pitchType: warehousePitches.sourcePitchTypeCode,
          pitches: sql<number>`count(*)`,
          avgVelocity: sql<number | null>`avg(${warehousePitches.startSpeed})`,
          avgSpinRate: sql<number | null>`avg(${warehousePitches.spinRate})`,
          avgIVB: sql<number | null>`avg(${warehousePitches.breakVertical})`,
          avgHB: sql<number | null>`avg(${warehousePitches.breakHorizontal})`,
        })
        .from(warehousePitches)
        .innerJoin(
          warehouseGames,
          and(
            eq(warehouseGames.provider, warehousePitches.provider),
            eq(warehouseGames.providerGameId, warehousePitches.providerGameId)
          )
        )
        .where(
          and(
            eq(warehousePitches.provider, MLB_WAREHOUSE_PROVIDER),
            eq(warehousePitches.pitcherProviderId, String(playerId)),
            eq(warehouseGames.season, season),
            sql`${warehousePitches.sourcePitchTypeCode} is not null`
          )
        )
        .groupBy(warehousePitches.sourcePitchTypeCode)
        .orderBy(desc(sql`count(*)`));

      return rows.map(row => ({
        pitchType: row.pitchType,
        pitches: Number(row.pitches),
        avgVelocity: nullableNumber(row.avgVelocity),
        avgSpinRate: nullableNumber(row.avgSpinRate),
        avgIVB: nullableNumber(row.avgIVB),
        avgHB: nullableNumber(row.avgHB),
        avgPfxX: null,
        avgPfxZ: null,
      }));
    },

    async getPlayerPitches(
      playerId: number,
      season: number,
      opts: {
        from?: string;
        to?: string;
        page?: number;
        pageSize?: number;
      } = {}
    ) {
      const page = clampPage(opts.page);
      const pageSize = clampPageSize(opts.pageSize);
      const offset = (page - 1) * pageSize;
      const conditions = [
        eq(warehousePitches.provider, MLB_WAREHOUSE_PROVIDER),
        eq(warehousePitches.pitcherProviderId, String(playerId)),
        eq(warehouseGames.season, season),
      ];
      if (opts.from)
        conditions.push(gte(warehouseGames.officialDate, opts.from));
      if (opts.to) conditions.push(lte(warehouseGames.officialDate, opts.to));

      const rows = await db
        .select({ pitch: warehousePitches })
        .from(warehousePitches)
        .innerJoin(
          warehouseGames,
          and(
            eq(warehouseGames.provider, warehousePitches.provider),
            eq(warehouseGames.providerGameId, warehousePitches.providerGameId)
          )
        )
        .where(and(...conditions))
        .orderBy(
          desc(warehouseGames.officialDate),
          desc(warehousePitches.providerGameId),
          desc(warehousePitches.atBatIndex),
          desc(warehousePitches.pitchIndex)
        )
        .limit(pageSize)
        .offset(offset);
      return {
        page,
        pageSize,
        pitches: rows.map(row => mapProviderNeutralPitch(row.pitch)),
      };
    },

    async getTeamGames(teamId: number, season: number, limit = 100) {
      const safeLimit = Math.min(MAX_PAGE_SIZE, Math.max(1, toInt(limit, 100)));
      const rows = await db
        .select()
        .from(warehouseGames)
        .where(
          and(
            eq(warehouseGames.provider, MLB_WAREHOUSE_PROVIDER),
            eq(warehouseGames.season, season),
            or(
              eq(warehouseGames.homeTeamMlbId, String(teamId)),
              eq(warehouseGames.awayTeamMlbId, String(teamId))
            )
          )
        )
        .orderBy(
          desc(warehouseGames.officialDate),
          desc(warehouseGames.providerGameId)
        )
        .limit(safeLimit);
      return Promise.all(rows.map(row => mapGame(db, row)));
    },

    async getIngestionStatus(season: number) {
      const rows = await db
        .select({
          status: warehouseGames.ingestionStatus,
          count: sql<number>`count(*)`,
        })
        .from(warehouseGames)
        .where(
          and(
            eq(warehouseGames.provider, MLB_WAREHOUSE_PROVIDER),
            eq(warehouseGames.season, season)
          )
        )
        .groupBy(warehouseGames.ingestionStatus);

      const status = { pending: 0, processing: 0, complete: 0, failed: 0 };
      for (const row of rows) status[row.status] = Number(row.count);
      return status;
    },
  };
}
