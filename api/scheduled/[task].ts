import type { Request, Response } from "express";
import { scheduledCacheTelemetryCleanup } from "../../server/api/scheduled-cache-telemetry-cleanup.js";
import { scheduledIngestMlb } from "../../server/api/scheduled-ingest-mlb.js";
import { scheduledSnapshotStats } from "../../server/api/scheduled-snapshot-stats.js";
import { scheduledSavantRefresh } from "../../server/api/scheduled-savant-refresh.js";
import {
  scheduledDailyUptimeMonitor,
  type UptimeMonitorRequest,
  type UptimeMonitorResponse,
} from "../../server/api/uptime-monitor.js";

type ScheduledTaskHandler = (req: Request, res: Response) => unknown;

/**
 * Vercel treats this dynamic file as one serverless function for every
 * /api/scheduled/<task> URL. Keeping the jobs together avoids the Hobby plan's
 * per-deployment function cap while retaining readable, named task paths.
 */
const scheduledTasks: Record<string, ScheduledTaskHandler> = {
  "refresh-savant": scheduledSavantRefresh,
  "cleanup-cache-telemetry": scheduledCacheTelemetryCleanup,
  "ingest-mlb": scheduledIngestMlb,
  "snapshot-stats": scheduledSnapshotStats,
  "daily-uptime-monitor": (req, res) =>
    scheduledDailyUptimeMonitor(
      req as unknown as UptimeMonitorRequest,
      res as unknown as UptimeMonitorResponse
    ),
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

export default function handler(req: Request, res: Response) {
  // A GET is a harmless availability check; it must never start an ingestion,
  // refresh, cleanup, snapshot, or uptime job.
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method-not-allowed" });
  }

  const taskName = getTaskName(req);
  const taskHandler = scheduledTasks[taskName];
  if (!taskHandler) {
    return res.status(404).json({ error: "unknown-scheduled-task" });
  }

  return taskHandler(req, res);
}
