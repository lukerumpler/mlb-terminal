export const PROVIDER_REASON = Object.freeze({
  RETRY_GATED: "retry-gated",
  COOLDOWN: "cooldown",
  PROVIDER_BLOCKED: "provider-blocked",
  PROVIDER_ERROR: "provider-error",
  RATE_LIMITED: "rate-limited",
});

function normalizedStatus(status) {
  const value = Number(status);
  return Number.isInteger(value) && value >= 100 && value <= 599 ? value : null;
}

function errorTypeFor({ status, error, errorType }) {
  if (errorType) return errorType;
  if (normalizedStatus(status) != null) return "http";
  if (error?.name === "AbortError" || error?.code === "ETIMEDOUT")
    return "timeout";
  if (error) return "network";
  return null;
}

/**
 * A deliberately small, machine-readable description of one provider source.
 * The URL is retained for diagnostics; callers may omit it from UI output.
 */
export function upstreamMetadata({
  source,
  url = null,
  status = null,
  blocked = false,
  error = null,
  errorType = null,
} = {}) {
  return {
    source: String(source || "unknown"),
    url: url ? String(url) : null,
    status: normalizedStatus(status),
    blocked: blocked === true,
    errorType: errorTypeFor({ status, error, errorType }),
  };
}

export function upstreamMetadataFromError(error, { source, url } = {}) {
  return upstreamMetadata({
    source,
    url,
    status: error?.status,
    blocked: error?.providerBlocked === true,
    error,
    errorType: error?.errorType,
  });
}

export function upstreamMetadataFromSettled(result, descriptor = {}) {
  if (result?.status === "fulfilled") {
    return upstreamMetadata({
      ...descriptor,
      status: descriptor.status ?? 200,
    });
  }
  return upstreamMetadataFromError(result?.reason, descriptor);
}

export function providerError(
  reason,
  message,
  { status, retryAfterSeconds, upstream = [], detail } = {}
) {
  const error = new Error(message);
  error.reason = reason;
  error.status = status;
  error.retryAfterSeconds = retryAfterSeconds;
  error.upstream = Array.isArray(upstream) ? upstream : [];
  if (detail) error.detail = detail;
  return error;
}
