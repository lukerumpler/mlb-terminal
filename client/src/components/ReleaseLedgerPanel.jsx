import React, { useState } from 'react';
import { C, px, sans } from '../constants/colors.js';
import { RELEASE_LEDGER, RELEASE_LEDGER_SCOPE, summarizeReleaseLedger } from '../constants/releaseLedger.js';
import { Panel } from './atoms.jsx';

function releaseDate(value) {
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString([], { month:'short', day:'numeric', year:'numeric', timeZone:'UTC' });
}

export default function ReleaseLedgerPanel({ entries = RELEASE_LEDGER }) {
  const [expanded, setExpanded] = useState(false);
  const summary = summarizeReleaseLedger(entries);
  const visible = expanded ? entries : entries.slice(0, 4);
  const remaining = Math.max(0, entries.length - visible.length);

  return <Panel title="Release & Integration Ledger" accent={C.teal} badge={`${RELEASE_LEDGER_SCOPE.branch} · ${summary.count} records`}>
    <div style={{ padding:'10px 14px', borderBottom:`0.5px solid ${C.borderLight}`, display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:12, flexWrap:'wrap' }}>
      <div style={{ flex:'1 1 220px' }}>
        <div style={sans({ fontSize:12.5, fontWeight:700, color:C.text })}>Synchronized mainline history</div>
        <div style={sans({ marginTop:3, fontSize:10.5, color:C.text3, lineHeight:1.45 })}>{RELEASE_LEDGER_SCOPE.updateRule}</div>
      </div>
      <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
        <span style={{ padding:'4px 7px', border:`1px solid ${C.tealMid}`, borderRadius:999, background:C.tealSoft, color:C.teal, ...px({ fontSize:8.5, fontWeight:800, letterSpacing:'.04em' }) }}>{RELEASE_LEDGER_SCOPE.source}</span>
        <span style={{ padding:'4px 7px', border:`1px solid ${C.border}`, borderRadius:999, background:C.surface3, color:C.text3, ...px({ fontSize:8.5, fontWeight:800, letterSpacing:'.04em' }) }}>HEAD {RELEASE_LEDGER_SCOPE.currentCommit}</span>
      </div>
    </div>
    <div aria-label="Release integration history">
      {visible.map((entry, index) => <div key={entry.id} style={{ padding:'10px 14px', borderBottom:index < visible.length - 1 ? `0.5px solid ${C.borderLight}` : 'none', display:'grid', gridTemplateColumns:'minmax(72px, 90px) minmax(0, 1fr)', gap:10 }}>
        <div>
          <div style={px({ fontSize:9, fontWeight:800, color:C.teal, letterSpacing:'.05em' })}>{entry.id}</div>
          <div style={sans({ marginTop:3, fontSize:9.5, color:C.text4 })}>{releaseDate(entry.date)}</div>
        </div>
        <div style={{ minWidth:0 }}>
          <div style={sans({ fontSize:11.5, color:C.text, fontWeight:700, lineHeight:1.35 })}>{entry.title}</div>
          <div style={sans({ marginTop:3, fontSize:10, color:C.text3, lineHeight:1.4 })}>{entry.summary}</div>
          <div style={{ display:'flex', flexWrap:'wrap', gap:5, marginTop:6 }}>{entry.tags.map(tag => <span key={tag} style={{ padding:'3px 6px', border:`1px solid ${C.borderLight}`, borderRadius:999, background:C.surface2, color:C.text4, ...px({ fontSize:8, fontWeight:800, letterSpacing:'.04em' }) }}>{tag}</span>)}</div>
        </div>
      </div>)}
    </div>
    {remaining > 0 && <div style={{ padding:'8px 14px 10px', borderTop:`0.5px solid ${C.borderLight}` }}><button type="button" onClick={() => setExpanded(true)} style={{ minHeight:28, padding:'0 9px', border:`1px solid ${C.tealMid}`, borderRadius:5, background:C.tealSoft, color:C.teal, cursor:'pointer', ...px({ fontSize:9, fontWeight:800, letterSpacing:'.04em' }) }}>SHOW {remaining} EARLIER RELEASE{remaining === 1 ? '' : 'S'}</button></div>}
    {expanded && entries.length > 4 && <div style={{ padding:'8px 14px 10px', borderTop:`0.5px solid ${C.borderLight}` }}><button type="button" onClick={() => setExpanded(false)} style={{ minHeight:28, padding:'0 9px', border:`1px solid ${C.border}`, borderRadius:5, background:C.surface3, color:C.text3, cursor:'pointer', ...px({ fontSize:9, fontWeight:800, letterSpacing:'.04em' }) }}>SHOW RECENT RELEASES</button></div>}
  </Panel>;
}

export { ReleaseLedgerPanel };
