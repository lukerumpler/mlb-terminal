import type { Request, Response } from "express";
import { scheduledIngestMlb } from "../../server/api/scheduled-ingest-mlb.js";

export default function handler(req: Request, res: Response) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method-not-allowed" });
  }
  return scheduledIngestMlb(req, res);
}
