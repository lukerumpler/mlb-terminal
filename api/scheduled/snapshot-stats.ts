import type { Request, Response } from "express";
import { scheduledSnapshotStats } from "../../server/api/scheduled-snapshot-stats.js";

export default function handler(req: Request, res: Response) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method-not-allowed" });
  }
  return scheduledSnapshotStats(req, res);
}
