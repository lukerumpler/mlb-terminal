import React, { useEffect, useRef } from 'react';

// A one-win spread is a display-only review cue; it never changes sWAR itself.
export const MATERIAL_SWAR_DISAGREEMENT_WAR = 1;

function formatWar(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric.toFixed(1) : 'Unavailable';
}

function calculationText(resolution) {
  const sources = resolution?.sources || [];
  if (resolution?.mode === 'blended') {
    return `(${sources.map(source => formatWar(source.value)).join(' + ')}) ÷ ${sources.length} = ${formatWar(resolution.value)}`;
  }
  if (resolution?.mode === 'single-source') return `${formatWar(resolution.value)} · no average calculated`;
  return 'Unavailable · no verified same-season source input';
}

export function getSwarSourceDisagreement(sources = []) {
  const values = (Array.isArray(sources) ? sources : [])
    .map(source => Number(source?.value))
    .filter(Number.isFinite);
  if (values.length < 2) return { isMaterial: false, spread: null, threshold: MATERIAL_SWAR_DISAGREEMENT_WAR };
  const spread = Math.round((Math.max(...values) - Math.min(...values)) * 10) / 10;
  return {
    isMaterial: spread >= MATERIAL_SWAR_DISAGREEMENT_WAR,
    spread,
    threshold: MATERIAL_SWAR_DISAGREEMENT_WAR,
  };
}

/**
 * A compact, source-transparent WAR explanation. It deliberately receives a
 * resolved record rather than provider payloads, so it cannot turn missing
 * values into a proxy or present aliases as independent sources.
 */
export default function SWarDetailDrawer({ open, onClose, resolution, entityLabel = 'Player', season }) {
  const closeRef = useRef(null);
  const drawerRef = useRef(null);
  const restoreFocusRef = useRef(null);
  const sources = resolution?.sources || [];

  useEffect(() => {
    if (!open) return undefined;
    restoreFocusRef.current = document.activeElement;
    closeRef.current?.focus();
    const onKeyDown = event => {
      if (event.key === 'Escape') { event.preventDefault(); onClose?.(); return; }
      if (event.key !== 'Tab') return;
      const focusable = drawerRef.current?.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      restoreFocusRef.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  const isBlended = resolution?.mode === 'blended';
  const isSingleSource = resolution?.mode === 'single-source';
  const disagreement = getSwarSourceDisagreement(sources);

  return (
    <div className="skip-provenance-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose?.(); }}>
      <aside ref={drawerRef} className="skip-provenance-drawer" role="dialog" aria-modal="true" aria-labelledby="skip-swar-title" aria-describedby="skip-swar-explanation">
        <div className="skip-provenance-header">
          <div>
            <div id="skip-swar-title" className="skip-provenance-title">sWAR source detail</div>
            <div className="skip-provenance-context">{entityLabel} · {season || 'Season unavailable'} · source-transparent WAR</div>
          </div>
          <button ref={closeRef} type="button" className="skip-provenance-close" onClick={onClose} aria-label="Close sWAR source detail">×</button>
        </div>
        <div className="skip-provenance-body">
          <section className="skip-provenance-entry" aria-label="sWAR calculation">
            <div className="skip-provenance-entry-head">
              <div className="skip-provenance-entry-label">Displayed sWAR</div>
              <span className={`skip-provenance-status ${sources.length ? 'is-ready' : ''}`}>{isBlended ? 'Blended' : isSingleSource ? 'Single source' : 'Unavailable'}</span>
            </div>
            <div className="skip-provenance-grid">
              <div><span>Displayed value</span><strong>{formatWar(resolution?.value)}</strong></div>
              <div><span>Calculation</span><strong data-testid="swar-calculation">{calculationText(resolution)}</strong></div>
            </div>
          </section>

          {sources.length ? (
            <section className="skip-provenance-entry" aria-label="Verified sWAR inputs">
              <div className="skip-provenance-entry-head"><div className="skip-provenance-entry-label">Verified inputs</div></div>
              <div className="skip-provenance-grid">
                {sources.map(source => (
                  <div key={source.sourceId}>
                    <span>{source.source}</span>
                    <strong>{formatWar(source.value)} WAR · {source.season}</strong>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {disagreement.isMaterial && (
            <section className="skip-swar-disagreement" role="status" aria-label="Material sWAR source disagreement" data-testid="swar-disagreement">
              <div className="skip-swar-disagreement-title">Material source disagreement</div>
              <div><strong>{formatWar(disagreement.spread)} WAR spread</strong> across verified inputs. This exceeds SKIP&rsquo;s {formatWar(disagreement.threshold)}-WAR review threshold; the displayed sWAR remains their transparent equal-weight average.</div>
            </section>
          )}

          <div id="skip-swar-explanation" className="skip-provenance-note">
            {isBlended
              ? 'sWAR averages only distinct, verified sources for this exact season. Each value above contributes equally to the displayed result.'
              : isSingleSource
                ? 'sWAR does not manufacture an average from one source. The displayed value is the sole verified same-season input.'
                : 'No verified same-season input is available. sWAR remains unavailable; SKIP does not substitute a proxy, mirror, or estimate.'}
          </div>
        </div>
      </aside>
    </div>
  );
}
