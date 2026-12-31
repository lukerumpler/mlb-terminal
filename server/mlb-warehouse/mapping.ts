/**
 * Explicit source contract for the provider-neutral warehouse read adapter.
 *
 * This is metadata, not permission to fetch. A future ingestion job must still
 * pass the authorized-provider and signed-receipt gates before writing rows.
 */
export const MLB_WAREHOUSE_MAPPING = {
  provider: "MLB Stats API",
  sourceVersion: "statsapi-v1",
  sourceUrl: "https://statsapi.mlb.com/api/v1",
  parserVersion: "warehouse-adapter-v1",
  fields: {
    providerGameId: "warehouse_games.provider_game_id -> gamePk when numeric",
    season: "warehouse_games.season -> season",
    officialDate: "warehouse_games.official_date -> officialDate",
    homeTeamMlbId: "warehouse_games.home_team_mlb_id -> homeTeamId",
    awayTeamMlbId: "warehouse_games.away_team_mlb_id -> awayTeamId",
    status: "warehouse_games.status -> status",
    pitchType: "warehouse_pitches.source_pitch_type_code -> pitchType",
    velocity: "warehouse_pitches.start_speed -> startSpeed",
    spinRate: "warehouse_pitches.spin_rate -> spinRate",
    verticalBreak: "warehouse_pitches.break_vertical -> breakVertical",
    horizontalBreak: "warehouse_pitches.break_horizontal -> breakHorizontal",
    hitByPitch: "mlb_season_stat_snapshots.hit_by_pitch -> hitByPitch",
    sacrificeFlies: "mlb_season_stat_snapshots.sac_flies -> sacFlies",
  },
  unavailableFields: [
    "venueId",
    "venueName",
    "homeScore",
    "awayScore",
    "avgPfxX",
    "avgPfxZ",
  ],
} as const;

export const MLB_WAREHOUSE_PROVIDER = MLB_WAREHOUSE_MAPPING.provider;

/** Convert only an all-numeric provider game identifier into an MLB gamePk. */
export function toMlbGamePk(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const gamePk = Number(value);
  return Number.isSafeInteger(gamePk) ? gamePk : null;
}

const nullableNumber = (value: unknown): number | null => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== "string" || value.trim() === "") return null;
  const normalized = value.trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) {
    return null;
  }
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
};

/** Normalize measurements while preserving all provider identifiers verbatim. */
export function mapProviderNeutralPitch<T extends Record<string, unknown>>(
  pitch: T
) {
  return {
    ...pitch,
    startSpeed: nullableNumber(pitch.startSpeed),
    spinRate: nullableNumber(pitch.spinRate),
    breakVertical: nullableNumber(pitch.breakVertical),
    breakHorizontal: nullableNumber(pitch.breakHorizontal),
  };
}

export type MlbWarehouseMapping = typeof MLB_WAREHOUSE_MAPPING;
