# Release Dashboard and AI Transparency Design — 2026-08-26

## Release history boundary

The dashboard reads a checked-in ledger generated from the synchronized `main` history at implementation time. The active managed remote is `origin`, the current branch is `main`, and the audited snapshot commit is `6529265`. The application does not attempt to read `.git` at runtime because deployment environments may omit repository metadata. The ledger therefore displays only releases accepted into `main`, not local work in progress or unreferenced historic objects.

## AI answer provenance boundary

AI answer chips are created deterministically by the server from the supplied workspace context. They describe the active view, visible player/team or comparison rows, and explicit metric keys. Source chips use a controlled source-type vocabulary selected by the calling workspace. The model does not create the chips, so it cannot fabricate a provider or claim access to data that was not supplied.
