/**
 * Route-facing query boundary for /api/mlb-warehouse (Step 1).
 *
 * The HTTP route is shipped before the warehouse schema is reconciled, so this
 * module deliberately has NO database access yet. Every method rejects with
 * WarehouseSchemaUnavailableError and the route answers 503
 * `warehouse-schema-unavailable`. Nothing here pretends that provider-neutral
 * `warehouse_games` / `warehouse_pitches` rows are the archive's `mlb_*` facts:
 * their identity, numeric types and columns differ and must be mapped
 * explicitly (Phase 2) before any method returns data.
 *
 * Phase 2 replaces the bodies below. The method names, argument shapes and the
 * MlbWarehouseQueries type are the contract the route and its tests rely on,
 * so the route does not change when real queries arrive.
 */
import type { MySql2Database } from "drizzle-orm/mysql2";

export const WAREHOUSE_SCHEMA_UNAVAILABLE = "WAREHOUSE_SCHEMA_UNAVAILABLE";

export class WarehouseSchemaUnavailableError extends Error {
  /**
   * A string code, not just the class: the route checks `code`, so detection
   * still works if a bundler ever ends up with two copies of this module.
   */
  readonly code = WAREHOUSE_SCHEMA_UNAVAILABLE;
  constructor(message = "MLB warehouse schema is not installed") {
    super(message);
    this.name = "WarehouseSchemaUnavailableError";
  }
}

export function isWarehouseSchemaUnavailable(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === WAREHOUSE_SCHEMA_UNAVAILABLE
  );
}

export interface PageOptions {
  page?: number;
  pageSize?: number;
}

export interface PitchWindowOptions extends PageOptions {
  from?: string;
  to?: string;
}

export interface MlbWarehouseQueries {
  getIngestionStatus(season: number): Promise<unknown>;
  getPlayerArsenal(playerId: number, season: number): Promise<unknown>;
  getPlayerPitches(
    playerId: number,
    season: number,
    opts?: PitchWindowOptions
  ): Promise<unknown>;
  getGame(gamePk: number): Promise<unknown | null>;
  getGamePitches(gamePk: number, opts?: PageOptions): Promise<unknown>;
  getTeamGames(
    teamId: number,
    season: number,
    limit?: number
  ): Promise<unknown>;
}

const unavailable = async (): Promise<never> => {
  throw new WarehouseSchemaUnavailableError();
};

// `db` is accepted (and unused) so the call site is already the final shape.
export function createMlbWarehouseQueries(
  _db?: MySql2Database<any>
): MlbWarehouseQueries {
  return {
    getIngestionStatus: unavailable,
    getPlayerArsenal: unavailable,
    getPlayerPitches: unavailable,
    getGame: unavailable,
    getGamePitches: unavailable,
    getTeamGames: unavailable,
  };
}
