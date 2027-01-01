export const WAREHOUSE_MAX_PAGE_SIZE = 250;
export const WAREHOUSE_MAX_PAGE = 100_000;
export const WAREHOUSE_STALE_PROCESSING_MS = 30 * 60_000;

/**
 * The warehouse is a storage and provenance boundary, not permission to collect
 * public data. A provider must be both explicitly authorized and enabled before
 * a future adapter may perform ingestion.
 */
export type WarehouseAuthorizationState =
  | "not_authorized"
  | "pending_review"
  | "authorized"
  | "retired";

export type WarehouseProviderConfig = {
  provider: string;
  authorizationState: WarehouseAuthorizationState;
  enabled: boolean;
};

export type WarehouseReadiness = {
  provider: string;
  authorizationState: WarehouseAuthorizationState;
  enabled: boolean;
  liveData: false;
  status:
    | "not-authorized"
    | "review-required"
    | "ready-but-disabled"
    | "enabled";
  reason: string;
};

export type WarehouseGameInput = {
  provider: string;
  providerGameId: string;
  season: number;
  officialDate: string;
  homeTeamMlbId?: string | null;
  awayTeamMlbId?: string | null;
  status?: string | null;
  sourceVersion: string;
  sourceUrl: string;
  observedAt?: Date | null;
};

export type WarehousePitchInput = {
  provider: string;
  providerGameId: string;
  atBatIndex: number;
  pitchIndex: number;
  sourcePitchTypeCode?: string | null;
  batterProviderId?: string | null;
  pitcherProviderId?: string | null;
  batSide?: string | null;
  throws?: string | null;
  startSpeed?: number | null;
  spinRate?: number | null;
  breakVertical?: number | null;
  breakHorizontal?: number | null;
  observedAt?: Date | null;
  sourceVersion: string;
  sourceUrl: string;
};

export type WarehouseValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: string; detail: string };

function requiredText(value: unknown, field: string, maxLength: number) {
  const normalized = String(value ?? "").trim();
  if (!normalized)
    return {
      ok: false as const,
      code: "missing_field",
      detail: `${field} is required`,
    };
  if (normalized.length > maxLength) {
    return {
      ok: false as const,
      code: "field_too_long",
      detail: `${field} exceeds ${maxLength} characters`,
    };
  }
  return { ok: true as const, value: normalized };
}

function optionalText(value: unknown, maxLength: number) {
  if (value == null || String(value).trim() === "") return null;
  const normalized = String(value).trim();
  return normalized.length <= maxLength ? normalized : null;
}

function isValidSeason(season: number, now = new Date()) {
  return (
    Number.isInteger(season) &&
    season >= 1876 &&
    season <= now.getUTCFullYear() + 1
  );
}

function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function finiteOptionalNumber(value: number | null | undefined, field: string) {
  if (value == null) return { ok: true as const, value: null as number | null };
  if (!Number.isFinite(value)) {
    return {
      ok: false as const,
      code: "non_finite_value",
      detail: `${field} must be finite`,
    };
  }
  return { ok: true as const, value };
}

export function getWarehouseReadiness(
  config: WarehouseProviderConfig
): WarehouseReadiness {
  const provider = String(config.provider || "").trim();
  const status =
    !provider ||
    config.authorizationState === "not_authorized" ||
    config.authorizationState === "retired"
      ? "not-authorized"
      : config.authorizationState === "pending_review"
        ? "review-required"
        : config.enabled
          ? "enabled"
          : "ready-but-disabled";
  return {
    provider,
    authorizationState: config.authorizationState,
    enabled: config.enabled,
    liveData: false,
    status,
    reason:
      status === "enabled"
        ? "Warehouse adapter is authorized and enabled; provider-specific ingestion remains an explicit adapter responsibility."
        : "No warehouse ingestion is enabled until the provider contract and authorization state permit it.",
  };
}

export function canRunWarehouseIngestion(config: WarehouseProviderConfig) {
  return Boolean(
    String(config.provider || "").trim() &&
      config.enabled &&
      config.authorizationState === "authorized"
  );
}

export function validateWarehouseGame(
  input: WarehouseGameInput,
  now = new Date()
): WarehouseValidationResult<WarehouseGameInput> {
  const provider = requiredText(input.provider, "provider", 64);
  const providerGameId = requiredText(
    input.providerGameId,
    "providerGameId",
    128
  );
  const sourceVersion = requiredText(input.sourceVersion, "sourceVersion", 128);
  const sourceUrl = requiredText(input.sourceUrl, "sourceUrl", 512);
  if (!provider.ok) return provider;
  if (!providerGameId.ok) return providerGameId;
  if (!sourceVersion.ok) return sourceVersion;
  if (!sourceUrl.ok) return sourceUrl;
  if (!isValidSeason(input.season, now)) {
    return {
      ok: false,
      code: "invalid_season",
      detail: "season must be an integer from 1876 through next year",
    };
  }
  if (!isIsoDate(input.officialDate)) {
    return {
      ok: false,
      code: "invalid_date",
      detail: "officialDate must be a real YYYY-MM-DD date",
    };
  }
  return {
    ok: true,
    value: {
      provider: provider.value,
      providerGameId: providerGameId.value,
      season: input.season,
      officialDate: input.officialDate,
      homeTeamMlbId: optionalText(input.homeTeamMlbId, 32),
      awayTeamMlbId: optionalText(input.awayTeamMlbId, 32),
      status: optionalText(input.status, 64),
      sourceVersion: sourceVersion.value,
      sourceUrl: sourceUrl.value,
      observedAt: input.observedAt ?? null,
    },
  };
}

export function validateWarehousePitch(
  input: WarehousePitchInput
): WarehouseValidationResult<WarehousePitchInput> {
  const provider = requiredText(input.provider, "provider", 64);
  const providerGameId = requiredText(
    input.providerGameId,
    "providerGameId",
    128
  );
  const sourceVersion = requiredText(input.sourceVersion, "sourceVersion", 128);
  const sourceUrl = requiredText(input.sourceUrl, "sourceUrl", 512);
  if (!provider.ok) return provider;
  if (!providerGameId.ok) return providerGameId;
  if (!sourceVersion.ok) return sourceVersion;
  if (!sourceUrl.ok) return sourceUrl;
  if (!Number.isInteger(input.atBatIndex) || input.atBatIndex < 0) {
    return {
      ok: false,
      code: "invalid_index",
      detail: "atBatIndex must be a non-negative integer",
    };
  }
  if (!Number.isInteger(input.pitchIndex) || input.pitchIndex < 0) {
    return {
      ok: false,
      code: "invalid_index",
      detail: "pitchIndex must be a non-negative integer",
    };
  }
  for (const [field, value] of [
    ["startSpeed", input.startSpeed],
    ["spinRate", input.spinRate],
    ["breakVertical", input.breakVertical],
    ["breakHorizontal", input.breakHorizontal],
  ] as const) {
    const result = finiteOptionalNumber(value, field);
    if (!result.ok) return result;
  }
  return {
    ok: true,
    value: {
      ...input,
      provider: provider.value,
      providerGameId: providerGameId.value,
      sourcePitchTypeCode: optionalText(input.sourcePitchTypeCode, 32),
      batterProviderId: optionalText(input.batterProviderId, 128),
      pitcherProviderId: optionalText(input.pitcherProviderId, 128),
      batSide: optionalText(input.batSide, 8),
      throws: optionalText(input.throws, 8),
      sourceVersion: sourceVersion.value,
      sourceUrl: sourceUrl.value,
    },
  };
}

export function clampWarehousePageSize(value: number | undefined) {
  return Math.min(
    WAREHOUSE_MAX_PAGE_SIZE,
    Math.max(1, Number.isFinite(value) ? Math.trunc(value as number) : 50)
  );
}

export function clampWarehousePage(value: number | undefined) {
  return Math.min(
    WAREHOUSE_MAX_PAGE,
    Math.max(1, Number.isFinite(value) ? Math.trunc(value as number) : 1)
  );
}

export type WarehouseGameState = {
  ingestionStatus: "pending" | "processing" | "complete" | "failed";
  attemptCount: number;
  lastAttemptAt: Date | null;
};

export function isWarehouseGameClaimEligible(
  state: WarehouseGameState,
  now: Date,
  maxAttempts = 3,
  staleProcessingMs = WAREHOUSE_STALE_PROCESSING_MS
) {
  if (state.ingestionStatus === "pending") return true;
  if (state.ingestionStatus === "failed" && state.attemptCount < maxAttempts)
    return true;
  return (
    state.ingestionStatus === "processing" &&
    (!state.lastAttemptAt ||
      now.getTime() - state.lastAttemptAt.getTime() >= staleProcessingMs)
  );
}
