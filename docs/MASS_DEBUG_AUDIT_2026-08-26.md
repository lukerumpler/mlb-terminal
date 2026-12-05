# Mass Debug Audit — 2026-08-26

## Confirmed repairs

The server LLM helper now supports both generic `max_tokens` and GPT-specific `max_completion_tokens`. The two current GPT-5-mini procedures use the completion-token form, preserving a visible-output budget without changing other model families. The roster-insights cache now uses the same recursive canonical JSON key strategy as `ai.query`, so semantically identical roster input with different JavaScript key order does not spend a second model request.

The Voice Scouting Note recorder now stops microphone tracks, aborts an unsettled file reader, and suppresses state updates or transcription callbacks after the modal unmounts. Its asynchronous FileReader errors are handled within the callback lifecycle rather than by an ineffective outer `try` block.

The complete application smoke fixture now includes the mounted AI query mutation contract. This removed a test-only `trpc.ai.query` exception that had been caught by the component error boundary and therefore obscured an untested Intelligence render path.

## Verified existing safeguards

The central MLB request builder already sorts parameter keys before composing its URL cache key, so no request-key patch was warranted. Recent development, browser-console, and network logs contained no current runtime or HTTP failure entries. Existing stale-response handling, official source provenance, and unavailable-state behavior were retained.

## Validation target

Focused LLM, roster-cache, voice-app, and release-ledger tests pass after the repairs. The final release gate must still include TypeScript validation, production build, and the complete suite.

## Desktop and mobile review

The current Team Overview rendered without an error boundary at 1280px and 375px. The desktop view retained compact leaders, evaluation, export controls, source/status labels, and the slow ticker. The mobile view retained the workspace rail, team selector, metric hierarchy, and fixed bottom navigation without a visible horizontal-layout break. No visual code change was warranted from this review.
