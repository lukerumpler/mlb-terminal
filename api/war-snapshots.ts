// Vercel's catch-all function intentionally exposes only a small allowlist.
// This dedicated entry makes the protected WAR snapshot endpoint routable online.
export { default } from "../server/api/war-snapshots.js";
