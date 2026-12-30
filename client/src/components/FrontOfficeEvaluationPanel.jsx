import React from 'react';
import { C, sans, px } from '../constants/colors.js';
import { Panel } from './atoms.jsx';
import { OVERVIEW_ACCENTS } from '../lib/overviewUtils.js';
import { OverviewEmptyState } from './OverviewAtoms.jsx';
import { openPlayerProfile } from '../lib/navigation.js';

export function FrontOfficeEvaluationPanel({ 
  fo, 
  team, 
  evaluationPresentation, 
  evaluationActiveLabel, 
  setEvaluationActiveLabel,
  selectedEvaluationGrade,
  frontOfficeGradeRows,
  frontOfficeOverall,
  setFutureValueModalOpen,
  FrontOfficeScoreRingPreview,
  FrontOfficeGradeCards
}) {
  return (
    <Panel title="Front Office Evaluation" accent={OVERVIEW_ACCENTS.context} badge="Decision Lens">
      <div className="skip-evaluation-content" style={{padding:'10px 12px 0'}}>
        <div className="skip-evaluation-summary-grid" style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(240px, 1fr))',gap:14,marginBottom:12}}>
          <div style={{padding:'10px',background:C.tealSoft,borderRadius:8,border:`1px solid ${C.teal}22`}}>
            <div style={sans({fontSize:10,fontWeight:800,color:C.teal,textTransform:'uppercase',letterSpacing:'.08em',marginBottom:8,display:'flex',alignItems:'center',gap:6})}>
              <span style={{fontSize:12}}>✓</span> Core Strengths
            </div>
            {fo.strengths.map(s=>(
              <div key={s} style={{display:'flex',alignItems:'flex-start',gap:6,marginBottom:6}}>
                <span style={{color:C.teal,fontSize:10,flexShrink:0,marginTop:2}}>●</span>
                <span style={sans({fontSize:11,fontWeight:600,color:C.text,lineHeight:1.3})}>{s}</span>
              </div>
            ))}
          </div>
          <div style={{padding:'10px',background:fo.weaknesses.length?C.rustSoft:C.surface2,borderRadius:8,border:`1px solid ${fo.weaknesses.length?C.rust:C.border}22`}}>
            <div style={sans({fontSize:10,fontWeight:800,color:fo.weaknesses.length?C.rust:C.text3,textTransform:'uppercase',letterSpacing:'.08em',marginBottom:8,display:'flex',alignItems:'center',gap:6})}>
              <span style={{fontSize:12}}>{fo.weaknesses.length?'✕':'○'}</span> Identified Risks
            </div>
            {fo.weaknesses.length ? fo.weaknesses.map(s=>(
              <div key={s} style={{display:'flex',alignItems:'flex-start',gap:6,marginBottom:6}}>
                <span style={{color:C.rust,fontSize:10,flexShrink:0,marginTop:2}}>●</span>
                <span style={sans({fontSize:11,fontWeight:600,color:C.text,lineHeight:1.3})}>{s}</span>
              </div>
            )) : <div style={sans({fontSize:10.5,color:C.text3,lineHeight:1.4,fontStyle:'italic'})}>No material weaknesses surfaced at current thresholds.</div>}
          </div>
        </div>
        <div style={{paddingTop:12,borderTop:`1px solid ${C.borderLight}`}} data-evaluation-presentation={evaluationPresentation}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline',marginBottom:10}}>
            <div style={sans({fontSize:10,fontWeight:800,letterSpacing:'.07em',textTransform:'uppercase',color:C.text3})}>Internal Grade Matrix</div>
            <div style={sans({fontSize:9,color:C.text4})}>Weighted against 4.30 scale</div>
          </div>
          {evaluationPresentation === 'score-ring'
            ? <FrontOfficeScoreRingPreview teamName={team.name} grades={frontOfficeGradeRows} overall={frontOfficeOverall} teamKey={team.abbr} activeLabel={evaluationActiveLabel} onActiveLabelChange={setEvaluationActiveLabel} />
            : <FrontOfficeGradeCards grades={frontOfficeGradeRows} overall={frontOfficeOverall} teamKey={team.abbr} activeLabel={evaluationActiveLabel} onActiveLabelChange={setEvaluationActiveLabel} />}
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap',marginTop:12,padding:'8px 0',borderTop:`0.5px dashed ${C.borderLight}`}}>
            <div data-selected-grade={selectedEvaluationGrade.label} style={{...sans({fontSize:9,color:C.text3,lineHeight:1.4}),flex:'1',minWidth:200}}>
              <strong style={{color:C.text2,textTransform:'uppercase',fontSize:8,letterSpacing:'.04em'}}>{selectedEvaluationGrade.label} Context: </strong>
              {selectedEvaluationGrade.detail}
            </div>
            <button type="button" onClick={() => setFutureValueModalOpen(true)} aria-haspopup="dialog" aria-label="Open organization prospect depth chart" 
              style={{
                border:`1.5px solid ${C.purple}`,borderRadius:6,background:C.surface,color:C.purple,
                padding:'6px 10px',cursor:'pointer',whiteSpace:'nowrap',...sans({fontSize:9,fontWeight:800,letterSpacing:'.04em'}),
                transition:'all 0.2s ease'
              }}
              onMouseOver={e=>e.currentTarget.style.background=C.purpleSoft}
              onMouseOut={e=>e.currentTarget.style.background=C.surface}
            >INSPECT PROSPECT DEPTH</button>
          </div>
        </div>
      </div>
    </Panel>
  );
}

export function FutureValueModal({ 
  team, 
  organizationProspectDepth, 
  setFutureValueModalOpen 
}) {
  return (
    <div className="skip-future-value-modal-backdrop" role="presentation" onMouseDown={() => setFutureValueModalOpen(false)}>
      <section className="skip-future-value-modal" role="dialog" aria-modal="true" aria-labelledby="future-value-depth-title" onMouseDown={event => event.stopPropagation()}>
        <header className="skip-future-value-modal-header">
          <div>
            <div style={sans({fontSize:9,color:C.purple,fontWeight:700,textTransform:'uppercase',letterSpacing:'.08em'})}>SKIP prospect snapshot</div>
            <h2 id="future-value-depth-title" style={px({fontSize:19,fontWeight:800,color:C.text,margin:'3px 0 0'})}>{team.name} Organization Depth</h2>
          </div>
          <button type="button" className="skip-future-value-modal-close" onClick={() => setFutureValueModalOpen(false)} aria-label="Close organization prospect depth chart">×</button>
        </header>
        <div className="skip-future-value-modal-summary">
          <span>{organizationProspectDepth.prospects.length} graded prospect{organizationProspectDepth.prospects.length === 1 ? '' : 's'}</span>
          <span>·</span>
          <span>{organizationProspectDepth.rows.length} position group{organizationProspectDepth.rows.length === 1 ? '' : 's'}</span>
          <span>·</span>
          <span>FV uses the established SKIP eFV baseline</span>
        </div>
        {organizationProspectDepth.rows.length ? <div className="skip-future-value-depth-grid">
          {organizationProspectDepth.rows.map(row => <section key={row.position} className="skip-future-value-position-group">
            <div className="skip-future-value-position-heading"><span>{row.position}</span><span>Top FV {row.topFutureValue.toFixed(0)}</span></div>
            {row.prospects.slice(0, 4).map(prospect => <a key={`${prospect.mlbId || prospect.name}-${prospect.pos}`} href="#players" className="skip-future-value-prospect-row skip-future-value-prospect-link" onClick={event => { event.preventDefault(); setFutureValueModalOpen(false); openPlayerProfile(prospect.mlbId, prospect.name); }} aria-label={`Open ${prospect.name} detailed player profile`}>
              <div><strong>{prospect.name}</strong><span>{prospect.level} · age {prospect.age}</span></div><b>{prospect.futureValue.toFixed(0)} FV</b>
            </a>)}
          </section>)}
        </div> : <OverviewEmptyState message="Prospect depth chart" detail="The current SKIP prospect snapshot has no graded prospects for this organization." />}
        <p className="skip-future-value-modal-note">Source: curated SKIP prospect snapshot. This chart is an organization-level planning view, not a live MLB Pipeline or third-party prospect ranking feed.</p>
      </section>
    </div>
  );
}
