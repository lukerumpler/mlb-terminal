import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const FUTURE_PROVIDER_CATALOG = [
  {
    providerKey: "bats",
    displayName: "BATS",
    expectedTransport: "contract-required",
    readinessNote: "Await the club-provided contract, data dictionary, and delivery method.",
  },
  {
    providerKey: "trackman",
    displayName: "TrackMan",
    expectedTransport: "webhook-or-api",
    readinessNote: "Adapter can support signed live receipts and post-session reconciliation after authorized setup.",
  },
  {
    providerKey: "rapsodo",
    displayName: "Rapsodo",
    expectedTransport: "contract-required",
    readinessNote: "Await the team’s approved export or feed specification and metric definitions.",
  },
  {
    providerKey: "hawkeye",
    displayName: "Hawk-Eye",
    expectedTransport: "contract-required",
    readinessNote: "Await the authorized baseball delivery protocol, identifiers, and schema version.",
  },
  {
    providerKey: "club-mlb",
    displayName: "Club / MLB data stream",
    expectedTransport: "contract-required",
    readinessNote: "Await the club-approved access path and the exact permitted data scope.",
  },
] as const;

export type FutureProviderKey = (typeof FUTURE_PROVIDER_CATALOG)[number]["providerKey"];
export type ProviderTransport = "webhook" | "api_pull" | "file_drop" | "stream";
export type ProviderAuthorizationState = "not_authorized" | "pending_review" | "authorized" | "retired";

export type ProviderReceiverConfig = {
  id: number;
  providerKey: string;
  enabled: boolean;
  authorizationState: ProviderAuthorizationState;
  contractVersion: string | null;
  signatureAlgorithm: string | null;
  signatureHeader: string | null;
  eventIdHeader: string | null;
  secretEnvVar: string | null;
  maxPayloadBytes: number;
};

export type FutureProviderReadinessRow = {
  providerKey: string;
  displayName: string;
  expectedTransport: string;
  status: "not-authorized" | "review-required" | "ready-but-disabled" | "enabled";
  liveData: false;
  readinessNote: string;
};

function normalizeHeaderName(value: string | null | undefined) {
  return String(value || "").trim().toLowerCase();
}

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string | null | undefined
) {
  const value = headers[normalizeHeaderName(name)];
  return Array.isArray(value) ? value[0] : value;
}

export function getFutureProviderReadiness(
  integrations: ProviderReceiverConfig[] = []
): FutureProviderReadinessRow[] {
  const byKey = new Map(integrations.map(integration => [integration.providerKey, integration]));
  return FUTURE_PROVIDER_CATALOG.map(provider => {
    const integration = byKey.get(provider.providerKey);
    const status = !integration || integration.authorizationState === "not_authorized" || integration.authorizationState === "retired"
      ? "not-authorized"
      : integration.authorizationState === "pending_review"
        ? "review-required"
        : integration.enabled
          ? "enabled"
          : "ready-but-disabled";
    return { ...provider, status, liveData: false };
  });
}

export type ProviderReceiptCandidate = {
  providerIntegrationId: number;
  providerKey: string;
  idempotencyKey: string;
  providerEventId: string | null;
  eventType: string;
  contractVersion: string | null;
  contentType: string | null;
  payloadSha256: string;
};

export type ReceiverEvaluation =
  | { accepted: false; statusCode: 401 | 413 | 503; code: string; detail: string }
  | { accepted: true; candidate: ProviderReceiptCandidate };

function normalizedSignature(value: string | undefined) {
  return String(value || "").trim().replace(/^sha256=/i, "").toLowerCase();
}

function signaturesMatch(expected: string, supplied: string) {
  const expectedBytes = Buffer.from(expected, "utf8");
  const suppliedBytes = Buffer.from(supplied, "utf8");
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

/**
 * Fail-closed generic admission gate. It makes no assumptions about a vendor’s
 * baseball payload. A later approved adapter is responsible for field parsing
 * and normalization after this gate has established provenance and replay safety.
 */
export function evaluateAuthorizedProviderReceipt(input: {
  integration: ProviderReceiverConfig | null | undefined;
  headers: Record<string, string | string[] | undefined>;
  rawBody: Buffer;
  contentType?: string | undefined;
  getSecret?: (key: string) => string | undefined;
}): ReceiverEvaluation {
  const integration = input.integration;
  if (!integration || !integration.enabled || integration.authorizationState !== "authorized") {
    return {
      accepted: false,
      statusCode: 503,
      code: "PROVIDER_NOT_AUTHORIZED",
      detail: "This provider is not authorized and enabled for SKIP ingestion.",
    };
  }
  if (input.rawBody.length > integration.maxPayloadBytes) {
    return {
      accepted: false,
      statusCode: 413,
      code: "PAYLOAD_TOO_LARGE",
      detail: "The provider event exceeds the approved payload limit.",
    };
  }
  if (integration.signatureAlgorithm !== "hmac-sha256" || !integration.signatureHeader || !integration.secretEnvVar) {
    return {
      accepted: false,
      statusCode: 503,
      code: "PROVIDER_SECURITY_NOT_CONFIGURED",
      detail: "The authorized provider requires a configured HMAC-SHA256 signature profile.",
    };
  }
  const secret = (input.getSecret || (key => process.env[key]))(integration.secretEnvVar);
  if (!secret) {
    return {
      accepted: false,
      statusCode: 503,
      code: "PROVIDER_SECURITY_NOT_CONFIGURED",
      detail: "The provider signature secret is not available to the server.",
    };
  }
  const supplied = normalizedSignature(readHeader(input.headers, integration.signatureHeader));
  const expected = createHmac("sha256", secret).update(input.rawBody).digest("hex");
  if (!supplied || !signaturesMatch(expected, supplied)) {
    return {
      accepted: false,
      statusCode: 401,
      code: "INVALID_PROVIDER_SIGNATURE",
      detail: "The provider event signature could not be verified.",
    };
  }
  const payloadSha256 = createHash("sha256").update(input.rawBody).digest("hex");
  const providerEventId = String(readHeader(input.headers, integration.eventIdHeader) || "").trim().slice(0, 255) || null;
  return {
    accepted: true,
    candidate: {
      providerIntegrationId: integration.id,
      providerKey: integration.providerKey,
      idempotencyKey: providerEventId ? `event:${providerEventId}` : `sha256:${payloadSha256}`,
      providerEventId,
      eventType: String(readHeader(input.headers, "x-skip-event-type") || "unmapped_provider_event").trim().slice(0, 128) || "unmapped_provider_event",
      contractVersion: integration.contractVersion,
      contentType: String(input.contentType || "").trim().slice(0, 128) || null,
      payloadSha256,
    },
  };
}
