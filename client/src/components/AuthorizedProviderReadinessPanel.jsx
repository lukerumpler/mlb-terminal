import React from "react";
import { C, px, sans } from "../constants/colors.js";
import { Panel } from "./atoms.jsx";

const FALLBACK_PROVIDERS = [
  ["bats", "BATS", "Club contract and data dictionary required", "not-authorized"],
  ["trackman", "TrackMan", "Signed live-event and post-session adapter prepared", "not-authorized"],
  ["rapsodo", "Rapsodo", "Approved export/feed definition and metric units required", "not-authorized"],
  ["hawkeye", "Hawk-Eye", "Authorized baseball delivery protocol and identifiers required", "not-authorized"],
  ["club-mlb", "Club / MLB stream", "Approved team access path and permitted scope required", "not-authorized"],
].map(([providerKey, displayName, readinessNote, status]) => ({ providerKey, displayName, readinessNote, status, liveData: false }));

const STATUS_COPY = {
  "not-authorized": "Contract required",
  "review-required": "Review required",
  "ready-but-disabled": "Ready · disabled",
  enabled: "Enabled",
};

/**
 * This panel is intentionally informational until the organization supplies an
 * authorized vendor contract. It never queries a provider or suggests data is live.
 */
export function AuthorizedProviderReadinessPanelContent({ providers = FALLBACK_PROVIDERS }) {
  const rows = Array.isArray(providers) && providers.length ? providers : FALLBACK_PROVIDERS;
  const liveCount = rows.filter(provider => provider.status === "enabled").length;
  return (
    <Panel title="Authorized Feed Readiness" accent={C.teal} badge={`${liveCount} live connection${liveCount === 1 ? "" : "s"}`}>
      <div style={{ padding: "10px 14px", borderBottom: `0.5px solid ${C.borderLight}` }}>
        <div style={sans({ fontSize: 12.5, fontWeight: 700, color: C.text })}>
          Future team-data receiver
        </div>
        <div style={sans({ fontSize: 10.5, color: C.text3, lineHeight: 1.5, marginTop: 3 })}>
          SKIP is prepared to receive an authorized team feed, but no BATS, TrackMan, Rapsodo, Hawk-Eye, or club/MLB connection is active. This panel reports readiness only; it does not request, estimate, or display vendor data.
        </div>
      </div>
      <div role="list" aria-label="Future authorized baseball data providers">
        {rows.map((provider, index) => (
          <div
            key={provider.providerKey}
            role="listitem"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "9px 14px",
              borderBottom: index < rows.length - 1 ? `0.5px solid ${C.borderLight}` : "none",
            }}
          >
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", flexShrink: 0, background: provider.status === "enabled" ? C.teal : C.amber }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={sans({ fontSize: 11.5, fontWeight: 800, color: C.text })}>{provider.displayName}</div>
              <div style={sans({ fontSize: 9.5, color: C.text3, lineHeight: 1.35, marginTop: 2 })}>{provider.readinessNote}</div>
            </div>
            <span style={px({ fontSize: 8.5, fontWeight: 800, color: provider.status === "enabled" ? C.teal : C.amberDark, border: `1px solid ${provider.status === "enabled" ? C.tealMid : C.amberMid}`, background: provider.status === "enabled" ? C.tealSoft : C.amberSoft, padding: "4px 6px", borderRadius: 5, whiteSpace: "nowrap" })}>
              {(STATUS_COPY[provider.status] || "Contract required").toUpperCase()}
            </span>
          </div>
        ))}
      </div>
      <div role="note" style={{ padding: "9px 14px", borderTop: `0.5px solid ${C.borderLight}`, background: C.surface2, ...sans({ fontSize: 10, color: C.text3, lineHeight: 1.45 }) }}>
        Before activation, a team administrator must provide written authorization, current vendor documentation, delivery/signature details, source identifiers, metric units, and a limited approved test feed. Secrets are kept server-side and raw feed payloads are retained outside the database.
      </div>
    </Panel>
  );
}

export default function AuthorizedProviderReadinessPanel() {
  return <AuthorizedProviderReadinessPanelContent />;
}
