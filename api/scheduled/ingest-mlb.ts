import type { Request, Response } from "express";
import { scheduledIngestMlb } from "../../server/api/scheduled-ingest-mlb.js";

/**
 * Vercel needs a concrete function file for this nested scheduled URL.
 * Keep it POST-only so a browser GET can never execute an ingestion job.
 */
export default function handler(req: Request, res: Response) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method-not-allowed" });
  }
  return scheduledIngestMlb(req, res);
}
