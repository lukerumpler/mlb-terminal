import type { Request, Response } from "express";
import type {
  UptimeMonitorRequest,
  UptimeMonitorResponse,
} from "../../server/api/uptime-monitor.js";

type ScheduledTaskHandler = (req: Request, res: Response) => unknown;
type ScheduledTaskLoader = () => Promise<ScheduledTaskHandler>;

/**
 * Vercel treats this dynamic file as one serverless function for every
 * /api/scheduled/<task> URL. Keeping the jobs together avoids the Hobby plan's
 * per-deployment function cap while retaining readable, named task paths.
 *
 * Each loader imports its handler only when a valid POST is received. That means
 * a GET check can return 405 without loading database or provider code.
 */
const scheduledTaskLoaders: Record<string, ScheduledTaskLoader> = {
  "refresh-savant": async () =>
    (await import("../../server/api/scheduled-savant-refresh.js"))
      .scheduledSavantRefresh,
  "cleanup-cache-telemetry": async () =>
    (await import("../../server/api/scheduled-cache-telemetry-cleanup.js"))
      .scheduledCacheTelemetryCleanup,
  "ingest-mlb": async () =>
    (await import("../../server/api/scheduled-ingest-mlb.js"))
      .scheduledIngestMlb,
  "snapshot-stats": async () =>
    (await import("../../server/api/scheduled-snapshot-stats.js"))
      .scheduledSnapshotStats,
  "daily-uptime-monitor": async () => {
    const { scheduledDailyUptimeMonitor } =
      await import("../../server/api/uptime-monitor.js");
    return (req, res) =>
      scheduledDailyUptimeMonitor(
        req as unknown as UptimeMonitorRequest,
        res as unknown as UptimeMonitorResponse
      );
  },
};

function getTaskName(req: Request): string {
  // Vercel normally provides the [task] value in req.query. The URL fallback
  // keeps the router testable and robust if a hosting adapter omits that field.
  const routeValue = req.query?.task;
  if (typeof routeValue === "string") return routeValue;

  const pathname = new URL(req.url || "/", "https://vercel.invalid").pathname;
  const segments = pathname.split("/").filter(Boolean);
  return segments[segments.length - 1] ?? "";
}

export default async function handler(req: Request, res: Response) {
  // A GET is a harmless availability check; it must never start an ingestion,
  // refresh, cleanup, snapshot, or uptime job.
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method-not-allowed" });
  }

  const taskName = getTaskName(req);
  const taskLoader = scheduledTaskLoaders[taskName];
  if (!taskLoader) {
    return res.status(404).json({ error: "unknown-scheduled-task" });
  }

  const taskHandler = await taskLoader();
  return taskHandler(req, res);
}
