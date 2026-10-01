# MLB Warehouse Foundation

**Status:** Foundation implemented, ingestion disabled by default  
**Scope:** Versioned warehouse storage contracts, validation, pagination, and claim rules

## What this milestone adds

SKIP now has a provider-neutral contract for future warehouse game and pitch records. It validates source identity, source version, source URL, seasons, dates, pitch indexes, and finite measurements before an adapter can persist data.

The contract also defines:

- explicit provider authorization and enablement states;
- a fail-closed `canRunWarehouseIngestion` gate;
- safe page and page-size clamps;
- pending, processing, complete, and failed game states;
- stale-processing recovery and attempt-cap rules.

## What it deliberately does not do

This milestone does **not**:

- call MLB Stats API, Baseball Savant, or another public source;
- scrape a public webpage;
- add a scheduled collector;
- expose unverified warehouse records in the UI;
- infer player identity from names;
- replace existing MLB or Savant adapters;
- claim that a provider is authorized because an endpoint is technically reachable.

A future provider adapter must supply a written contract, authorization state, exact field definitions, identifier rules, retention rules, and server-side credentials before ingestion is enabled.

## Next implementation slice

The next safe slice is an additive MySQL migration for `warehouse_ingestion_runs`, `warehouse_games`, and `warehouse_pitches`, followed by a transactional store and bounded read route. Those tables should retain provider, source version, source URL, observed time, and import/run provenance. The read route should return explicit unavailable/stale states when the database or provider is unavailable.
