import { timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { sdk } from "../_core/sdk";

type ScheduledAuthOptions = {
  /** Cleanup Heartbeat callbacks additionally identify their task UID. */
  requireTaskUid?: boolean;
};

function matchesCronSecret(authorization: string | undefined): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;

  const match = authorization?.match(/^Bearer\s+(.+)$/i);
  const provided = match?.[1]?.trim();
  if (!provided) return false;

  const expectedBytes = Buffer.from(expected, "utf8");
  const providedBytes = Buffer.from(provided, "utf8");
  return (
    expectedBytes.length === providedBytes.length &&
    timingSafeEqual(expectedBytes, providedBytes)
  );
}

/**
 * Authorize either Vercel Cron's `Authorization: Bearer CRON_SECRET` header or
 * the existing authenticated Manus Heartbeat session. Do not treat a configured
 * secret as a reason to disable the previous Manus cron path.
 */
export async function isAuthorizedScheduledRequest(
  req: Request,
  options: ScheduledAuthOptions = {}
): Promise<boolean> {
  const authHeader = req.headers?.authorization;
  const authorization = Array.isArray(authHeader) ? authHeader[0] : authHeader;

  // Vercel Cron has no Manus task UID, so its secret is an independent trusted
  // path even for the cleanup handler that requires a UID from Manus Heartbeat.
  if (matchesCronSecret(authorization)) return true;

  try {
    const user = await sdk.authenticateRequest(req);
    return (
      user.isCron === true && (!options.requireTaskUid || Boolean(user.taskUid))
    );
  } catch {
    // Invalid/missing caller credentials are an authorization failure, not an
    // application error. The handler returns HTTP 403 without doing any work.
    return false;
  }
}
