import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, rateLimited, router } from "./_core/trpc";
import { llmRateLimit } from "./api/_shared.js";
import { invokeLLM } from "./_core/llm";
import { transcribeAudio } from "./_core/voiceTranscription";
import { storagePut } from "./storage";
import { z } from "zod";
import { getUserNotes, listAuthorizedProviderIntegrations, syncUserNotes } from "./db";
import { getFutureProviderReadiness } from "./provider-readiness";
import { protectedProcedure } from "./_core/trpc";
import { TRPCError } from "@trpc/server";

let aiFallbackUntil = 0;
const AI_ROSTER_INSIGHTS_CACHE_TTL_MS = 30_000;
const aiRosterInsightsCache = new Map<
  string,
  { data: unknown; expiresAt: number }
>();
const aiRosterInsightsInFlight = new Map<string, Promise<unknown>>();
const AI_QUERY_CACHE_TTL_MS = 2 * 60_000;
const AI_QUERY_MAX_CONTEXT_CHARS = 12_000;
type AiQueryResult = {
  answer: string;
  intent: "player_stat" | "team_comparison" | "unavailable";
  metric: string;
  confidence: "verified" | "unavailable";
  sourceChips: string[];
  contextChips: string[];
  error?: string;
};
const aiQueryCache = new Map<string, { data: AiQueryResult; expiresAt: number }>();
const aiQueryInFlight = new Map<string, Promise<AiQueryResult>>();

export function __resetAiQueryCacheForTests() {
  aiQueryCache.clear();
  aiQueryInFlight.clear();
}

function stableContextStringify(value: unknown): string {
  if (value == null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableContextStringify).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${stableContextStringify(record[key])}`).join(",")}}`;
}

function shortContextText(value: unknown, limit = 64): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  return text ? text.slice(0, limit) : null;
}

function buildAiQueryTransparency(context: Record<string, unknown>) {
  const sourceLabels: Record<string, string> = {
    mlb_stats_api: "MLB Stats API",
    baseball_savant: "Baseball Savant",
    internal_snapshot: "SKIP reference snapshot",
  };
  const sourceType = shortContextText(context.sourceType, 32);
  const sourceDetail = shortContextText(context.sourceDetail, 64);
  const sourceChips = [
    sourceType && sourceLabels[sourceType] ? sourceLabels[sourceType] : "Visible workspace context",
    sourceDetail,
  ].filter((value): value is string => Boolean(value)).slice(0, 2);
  const contextChips = [
    shortContextText(context.view) && `View: ${shortContextText(context.view)}`,
    shortContextText(context.player) && `Player: ${shortContextText(context.player)}`,
    shortContextText(context.team) && `Team: ${shortContextText(context.team)}`,
  ].filter((value): value is string => Boolean(value));
  const stats = context.stats && typeof context.stats === "object" && !Array.isArray(context.stats)
    ? context.stats as Record<string, unknown>
    : null;
  const metricKeys = stats
    ? Object.entries(stats).filter(([, value]) => value != null && String(value).trim() !== "").map(([key]) => key.toUpperCase()).slice(0, 4)
    : [];
  if (metricKeys.length) contextChips.push(`Visible metrics: ${metricKeys.join(" · ")}`);
  if (Array.isArray(context.visibleTeams)) contextChips.push(`Comparison rows: ${context.visibleTeams.length}`);
  const selectedMetric = shortContextText(context.metric);
  if (selectedMetric) contextChips.push(`Selected metric: ${selectedMetric}`);
  return { sourceChips, contextChips: contextChips.slice(0, 4) };
}

function buildRosterInsightsFallback(input: {
  team?: Record<string, unknown>;
  roster?: {
    hitting?: Array<Record<string, unknown>>;
    pitching?: Array<Record<string, unknown>>;
  };
}) {
  const finiteMetric = (value: unknown) => {
    if (value == null || (typeof value === "string" && value.trim() === ""))
      return NaN;
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : NaN;
  };
  const team = input.team || {};
  const strengths: Array<{ title: string; detail: string; evidence: string }> =
    [];
  const weaknesses: Array<{ title: string; detail: string; evidence: string }> =
    [];
  const pct = finiteMetric(team.pct);
  const directRunDiff = finiteMetric(team.diff);
  const runsScored = finiteMetric(team.rs);
  const runsAllowed = finiteMetric(team.ra);
  const runDiff = Number.isFinite(directRunDiff)
    ? directRunDiff
    : Number.isFinite(runsScored) && Number.isFinite(runsAllowed)
      ? runsScored - runsAllowed
      : NaN;
  const ops = finiteMetric(team.ops);
  const era = finiteMetric(team.era);
  if (Number.isFinite(runDiff)) {
    (runDiff >= 0 ? strengths : weaknesses).push({
      title:
        runDiff >= 0
          ? "Positive run differential"
          : "Negative run differential",
      detail:
        runDiff >= 0
          ? "The supplied team totals show more runs scored than allowed."
          : "The supplied team totals show more runs allowed than scored.",
      evidence: `Run differential: ${runDiff > 0 ? "+" : ""}${runDiff}`,
    });
  }
  if (Number.isFinite(ops)) {
    (ops >= 0.72 ? strengths : weaknesses).push({
      title: ops >= 0.72 ? "Offense is producing" : "Offense needs support",
      detail: "This status is derived only from the supplied team OPS value.",
      evidence: `Team OPS: ${ops.toFixed(3)}`,
    });
  }
  if (Number.isFinite(era)) {
    (era <= 4.0 ? strengths : weaknesses).push({
      title:
        era <= 4.0
          ? "Run prevention is controlled"
          : "Run prevention is a watch area",
      detail: "This status is derived only from the supplied team ERA value.",
      evidence: `Team ERA: ${era.toFixed(2)}`,
    });
  }
  if (Number.isFinite(pct)) {
    (pct >= 0.5 ? strengths : weaknesses).push({
      title: pct >= 0.5 ? "Winning record" : "Record below .500",
      detail: "This status is derived only from the supplied standings record.",
      evidence: `Winning percentage: ${pct.toFixed(3)}`,
    });
  }
  if (!strengths.length && !weaknesses.length)
    weaknesses.push({
      title: "Verified roster context is limited",
      detail:
        "No supplied aggregate team metric was available for a safe local summary.",
      evidence: "No verified team-level evidence supplied",
    });
  return {
    strengths,
    weaknesses,
    source: "Local verified roster fallback",
    fallback: true,
  };
}

// Voice-note uploads: the client records with MediaRecorder, which yields webm/opus
// (Chrome, Firefox), mp4 (Safari) or ogg. 16 MB matches the transcription limit.
const UPLOAD_AUDIO_TYPES = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav'] as const;
const UPLOAD_MAX_BYTES = 16 * 1024 * 1024;
const UPLOAD_MAX_BASE64_CHARS = Math.ceil(UPLOAD_MAX_BYTES / 3) * 4 + 8;

export const appRouter = router({
  // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  weather: router({
    getBallparkWeather: publicProcedure
      .input(z.object({
        lat: z.number(),
        lon: z.number()
      }))
      .query(async ({ input }) => {
        try {
          const url = `https://api.open-meteo.com/v1/forecast?latitude=${input.lat}&longitude=${input.lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m&timezone=auto`;
          const res = await fetch(url);
          if (!res.ok) throw new Error("Weather service unavailable");
          return await res.json();
        } catch (error) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to fetch ballpark weather"
          });
        }
      })
  }),
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  // Readiness metadata is safe to show in Settings. It contains no endpoint,
  // contract, payload, or secret value and cannot activate an integration.
  providerReadiness: router({
    list: publicProcedure.query(async () => {
      try {
        return getFutureProviderReadiness(await listAuthorizedProviderIntegrations());
      } catch (error) {
        console.warn("[providerReadiness] integration registry unavailable; returning safe disabled catalog", error);
        return getFutureProviderReadiness();
      }
    }),
  }),

  ai: router({
    rosterInsights: publicProcedure
      .input(
        z.object({
          team: z
            .record(z.string(), z.union([z.string(), z.number(), z.null()]))
            .default({}),
          roster: z.object({
            hitting: z.array(z.record(z.string(), z.unknown())).default([]),
            pitching: z.array(z.record(z.string(), z.unknown())).default([]),
          }),
        })
      )
      .mutation(async ({ input }) => {
        const key = stableContextStringify(input);
        const cached = aiRosterInsightsCache.get(key);
        if (cached && cached.expiresAt > Date.now()) return cached.data;
        if (cached) aiRosterInsightsCache.delete(key);
        const existing = aiRosterInsightsInFlight.get(key);
        if (existing) return existing;

        const request = (async () => {
          if (Date.now() < aiFallbackUntil)
            return buildRosterInsightsFallback(input);
          try {
            const response = await invokeLLM({
              model: "gpt-5-mini",
              messages: [
                {
                  role: "system",
                  content:
                    "You are a baseball front-office analyst. Use only the supplied team and roster data. Never invent missing metrics. Return concise, evidence-based strengths and weaknesses for a scouting dashboard.",
                },
                { role: "user", content: JSON.stringify(input) },
              ],
              maxCompletionTokens: 700,
              responseFormat: {
                type: "json_schema",
                json_schema: {
                  name: "roster_insights",
                  strict: true,
                  schema: {
                    type: "object",
                    properties: {
                      strengths: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            title: { type: "string" },
                            detail: { type: "string" },
                            evidence: { type: "string" },
                          },
                          required: ["title", "detail", "evidence"],
                          additionalProperties: false,
                        },
                      },
                      weaknesses: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            title: { type: "string" },
                            detail: { type: "string" },
                            evidence: { type: "string" },
                          },
                          required: ["title", "detail", "evidence"],
                          additionalProperties: false,
                        },
                      },
                      source: { type: "string" },
                    },
                    required: ["strengths", "weaknesses", "source"],
                    additionalProperties: false,
                  },
                },
              },
            });
            const content = response.choices[0]?.message?.content;
            if (typeof content !== "string")
              throw new Error("AI insights response was empty");
            const parsed = JSON.parse(content);
            const hasStrengths =
              Array.isArray(parsed?.strengths) && parsed.strengths.length > 0;
            const hasWeaknesses =
              Array.isArray(parsed?.weaknesses) && parsed.weaknesses.length > 0;
            if (!hasStrengths && !hasWeaknesses)
              throw new Error("AI insights response had no usable insights");
            return parsed;
          } catch (error) {
            const message =
              error instanceof Error ? error.message : String(error);
            if (/usage exhausted|412 precondition/i.test(message))
              aiFallbackUntil = Date.now() + 10 * 60_000;
            console.warn(
              "[ai.rosterInsights] AI provider unavailable; returning verified local fallback",
              message
            );
            return buildRosterInsightsFallback(input);
          }
        })();
        aiRosterInsightsInFlight.set(key, request);
        try {
          const result = await request;
          aiRosterInsightsCache.set(key, {
            data: result,
            expiresAt: Date.now() + AI_ROSTER_INSIGHTS_CACHE_TTL_MS,
          });
          if (aiRosterInsightsCache.size > 100)
            aiRosterInsightsCache.delete(
              aiRosterInsightsCache.keys().next().value!
            );
          return result;
        } finally {
          if (aiRosterInsightsInFlight.get(key) === request)
            aiRosterInsightsInFlight.delete(key);
        }
      }),
    query: publicProcedure
      .input(z.object({ query: z.string().trim().min(2).max(240), context: z.record(z.string(), z.unknown()).default({}) }))
      .mutation(async ({ input }) => {
        const serializedContext = stableContextStringify(input.context);
        const transparency = buildAiQueryTransparency(input.context);
        const unavailable = (error?: unknown): AiQueryResult => ({
          answer: "The AI query service is unavailable. Use the visible filters and tables to inspect verified MLB data.",
          intent: "unavailable",
          metric: "",
          confidence: "unavailable",
          ...transparency,
          ...(error ? { error: error instanceof Error ? error.message : String(error) } : {}),
        });
        if (serializedContext.length > AI_QUERY_MAX_CONTEXT_CHARS) return unavailable();
        const key = `${input.query.trim().toLowerCase()}\u0000${serializedContext}`;
        const cached = aiQueryCache.get(key);
        if (cached && cached.expiresAt > Date.now()) return cached.data;
        if (cached) aiQueryCache.delete(key);
        const existing = aiQueryInFlight.get(key);
        if (existing) return existing;

        const request = (async (): Promise<AiQueryResult> => {
          try {
            const response = await invokeLLM({
              model: "gpt-5-mini",
              messages: [
                { role: "system", content: "You are SKIP, a precise MLB intelligence query interpreter. Use only the supplied context. Never invent a statistic. If the requested value is absent, say it is unavailable. Return a concise answer suitable for a dashboard." },
                { role: "user", content: JSON.stringify(input) },
              ],
              maxCompletionTokens: 300,
              responseFormat: {
                type: "json_schema",
                json_schema: {
                  name: "mlb_query_answer",
                  strict: true,
                  schema: {
                    type: "object",
                    properties: {
                      answer: { type: "string" },
                      intent: { type: "string", enum: ["player_stat", "team_comparison", "unavailable"] },
                      metric: { type: "string" },
                      confidence: { type: "string", enum: ["verified", "unavailable"] },
                    },
                    required: ["answer", "intent", "metric", "confidence"],
                    additionalProperties: false,
                  },
                },
              },
            });
            const content = response.choices[0]?.message?.content;
            if (typeof content !== "string") throw new Error("MLB query response was empty");
            return { ...(JSON.parse(content) as Omit<AiQueryResult, "sourceChips" | "contextChips">), ...transparency };
          } catch (error) {
            return unavailable(error);
          }
        })();
        aiQueryInFlight.set(key, request);
        try {
          const result = await request;
          if (result.confidence === "verified") {
            aiQueryCache.set(key, { data: result, expiresAt: Date.now() + AI_QUERY_CACHE_TTL_MS });
            if (aiQueryCache.size > 100) aiQueryCache.delete(aiQueryCache.keys().next().value!);
          }
          return result;
        } finally {
          if (aiQueryInFlight.get(key) === request) aiQueryInFlight.delete(key);
        }
      }),
  }),

  voice: router({
    transcribe: publicProcedure
      // Paid speech-to-text call: same budget as the other LLM routes.
      .use(rateLimited("voice-transcribe", () => llmRateLimit()))
      .input(z.object({
        // Only a /manus-storage/<key> path from storage.upload is accepted; the
        // helper rejects everything else before any request is made.
        audioUrl: z.string().min(1).max(300),
        language: z.string().max(20).optional(),
        prompt: z.string().max(500).optional(),
      }))
      .mutation(async ({ input }) => {
        const result = await transcribeAudio(input);
        if ('error' in result) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: result.error,
            cause: result,
          });
        }
        return result;
      }),
  }),

  storage: router({
    // Anonymous voice-note upload. It is the app's only upload path, so it is
    // limited to short audio recordings and throttled per client.
    upload: publicProcedure
      .use(rateLimited("storage-upload", { max: 10, windowMs: 60_000 }))
      .input(z.object({
        name: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/, 'Invalid file name'),
        type: z.enum(UPLOAD_AUDIO_TYPES),
        base64: z.string().min(1).max(UPLOAD_MAX_BASE64_CHARS),
      }))
      .mutation(async ({ input }) => {
        const buffer = Buffer.from(input.base64, 'base64');
        if (buffer.length === 0 || buffer.length > UPLOAD_MAX_BYTES) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: `Audio must be between 1 byte and ${UPLOAD_MAX_BYTES / (1024 * 1024)} MB`,
          });
        }
        try {
          const result = await storagePut(input.name, buffer, input.type);
          return result;
        } catch (error) {
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: error instanceof Error ? error.message : 'Upload failed',
          });
        }
      }),
  }),

  notes: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      return getUserNotes(ctx.user.id);
    }),
    sync: protectedProcedure
      .input(z.array(z.object({
        id: z.string(),
        type: z.string(),
        player: z.string(),
        team: z.string().nullable(),
        pos: z.string().nullable(),
        pinned: z.boolean(),
        text: z.string().nullable(),
        summary: z.string().nullable(),
        isPitcher: z.boolean(),
        grades: z.string().nullable(),
        fv: z.string().nullable(),
        risk: z.string().nullable(),
        eta: z.string().nullable(),
        updatedAt: z.union([z.date(), z.number()]).transform(v => new Date(v)),
        deletedAt: z.union([z.date(), z.number(), z.null()]).transform(v => v ? new Date(v) : null).optional(),
      })))
      .mutation(async ({ ctx, input }) => {
        return syncUserNotes(ctx.user.id, input);
      }),
  }),

  // TODO: add feature routers here, e.g.
  // todo: router({
  //   list: protectedProcedure.query(({ ctx }) =>
  //     db.getUserTodos(ctx.user.id)
  //   ),
  // }),
});

export type AppRouter = typeof appRouter;
