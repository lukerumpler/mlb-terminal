# Backend Source Consensus Contract

**Status:** Design and implementation contract.  
**Purpose:** Allow SKIP to accept a backend consensus output only when independent, authorized, equivalent source records meet a visible agreement threshold. This is a data-quality gate, not a claim of statistical truth or a substitute for source licensing.

## Core rule

> A **65% agreement rate** means that at least 65% of the eligible, independent source records are numerically consistent within the declared tolerance for one exact metric, entity, and season. It does **not** mean that the result is “65% accurate,” “95% certain,” or objectively correct.

SKIP will never label agreement as a 95% certainty rate unless a separately validated statistical calibration process defines that rate, its validation population, and its error bounds. The output field is therefore named `agreementRate`; no `certainty` percentage is produced.

## Eligible source-record contract

Every candidate must contain the following normalized fields before it may enter the gate.

| Field | Requirement | Reason |
|---|---|---|
| `metric` | Exact canonical metric identifier, such as `team_win_pct`. | Prevents incompatible metrics from merging. |
| `metricFamily` | Exact methodology family identifier. | Prevents fWAR, bWAR, wRC+, and a SKIP model score from collapsing into one number. |
| `entityId` | Exact canonical Player, Team, Game, or Venue identifier. | Prevents accidental cross-entity agreement. |
| `season` | Exact requested integer season. | Prevents current and historical values from mixing. |
| `value` | Finite number; `0` is accepted and `null` is rejected. | Preserves real zero values without creating false data. |
| `sourceId` and `source` | Distinct provider identity. | Prevents a mirror or duplicate feed from counting twice. |
| `authorization` | Explicit value `authorized`. | A technically reachable page, scraper, or wrapper cannot enter the gate. |
| `status` | Explicit value `verified`. | Rejects estimated, stale, synthetic, unparsed, or unavailable records. |
| `observedAt`, `freshness`, `methodology` | Present provenance fields. | Lets the UI explain what was used and when. |

## Agreement decision

The resolver receives a requested metric contract plus candidate records. It first rejects records that violate identity, season, metric, metric-family, authorization, verification, provenance, finite-value, or distinct-source rules. It then identifies the largest source set whose values lie inside the caller-specified absolute tolerance.

An output is emitted only when all conditions are met:

1. at least **two** independent eligible sources are in the agreement set;
2. the agreement-set size divided by all eligible independent records is at least **0.65**; and
3. every agreeing value is within the metric definition’s declared tolerance.

The emitted value is the equal-weight mean of the agreeing records, rounded only to the metric definition’s configured display precision. All agreeing sources, all eligible-but-disagreeing sources, and all rejected candidates remain in the response.

## Output shape

```json
{
  "metric": "team_win_pct",
  "metricFamily": "official-standings",
  "entityId": "team:135",
  "season": 2026,
  "value": 0.593,
  "mode": "consensus",
  "status": "verified-consensus",
  "agreementRate": 0.67,
  "agreementThreshold": 0.65,
  "certainty": null,
  "sourceLabel": "Consensus · 2 of 3 authorized sources",
  "sources": [],
  "disagreeingSources": [],
  "rejectedCandidates": [],
  "methodology": "SKIP source consensus gate v1; equal-weight mean of the agreeing sources"
}
```

When the gate cannot emit a value, it returns `mode: "unavailable"`, `value: null`, and structured rejection information. It does not fall back to zero, an inferred number, a scraper, a mirror, or a browser calculation.

## sWAR boundary

`sWAR` remains SKIP’s **source-transparent WAR** contract. It accepts only exact-season, verified, distinct provider WAR inputs and displays each provider’s raw value. The generic consensus resolver does not transform standings, Statcast, a model score, or a calculated estimate into sWAR.

If SKIP later receives two or more **authorized, documented Team WAR** provider inputs, the established server-owned sWAR resolver remains responsible for the sWAR calculation and its source drawer. Until then, sWAR stays explicitly unavailable. A future standings-based output may be added only as a separately labeled **SKIP-derived Team Wins-Above-Replacement Estimate**, never as sWAR.

## Live-source boundary

This contract does not authorize any provider call. The current project has no configured multi-provider authorized Team WAR input set. Consequently, implementation of the reusable gate is limited to deterministic server logic and tests; it does not connect the public FanGraphs, Baseball-Reference, Baseball Savant scraper/wrapper, or marketplace paths reviewed in the source matrix.
