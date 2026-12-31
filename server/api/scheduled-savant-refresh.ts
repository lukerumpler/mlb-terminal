import type { Request, Response } from "express";
import { isAuthorizedScheduledRequest } from "./scheduled-auth";
import { runWithProviderLease } from "../provider-coordination";
import { currentMlbSeason } from "../mlb-warehouse/ingest";
// @ts-expect-error The legacy Savant handler is intentionally JavaScript.
import { warmSavantCache } from "./savant.js";

export async function scheduledSavantRefresh(req: Request, res: Response) {
  try {
    if (!(await isAuthorizedScheduledRequest(req)))
      return res.status(403).json({ error: "cron-only" });
    const season = String(currentMlbSeason());
    const result = await runWithProviderLease(
      { provider: "savant", scope: `scheduled-season-warm:${season}` },
      () => warmSavantCache(season)
    );
    if (!result.executed) {
      return res.status(202).json({
        ok: true,
        refreshed: false,
        reason: result.coordination,
        policy: "nightly-utc",
      });
    }
    return res.json({
      ok: true,
      refreshed: "savant",
      policy: "nightly-utc",
      coordination: result.coordination,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Savant nightly refresh failed";
    console.error("[scheduled-savant-refresh]", error);
    return res
      .status(500)
      .json({ error: message, timestamp: new Date().toISOString() });
  }
}
