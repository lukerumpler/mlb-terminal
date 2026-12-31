import type { Request, Response } from "express";
import { scheduledSavantRefresh } from "../../server/api/scheduled-savant-refresh.js";

export default function handler(req: Request, res: Response) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method-not-allowed" });
  }
  return scheduledSavantRefresh(req, res);
}
