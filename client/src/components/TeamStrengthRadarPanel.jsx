import React, { Suspense } from 'react';
import { C, sans } from '../constants/colors.js';
import { Panel } from './atoms.jsx';
import { OVERVIEW_ACCENTS } from '../lib/overviewUtils.js';
import { ChartFallback } from './OverviewAtoms.jsx';

export function TeamStrengthRadarPanel({
  showOrganizationRadar,
  setShowOrganizationRadar,
  strengthData,
  teamAccent,
  hasLeagueBenchmark,
  StrengthRadar,
  getStrengthRadarBenchmarkCaption,
  leagueTeamCount,
  radarSource
}) {
  return (
    <Panel title="Team Strength Radar" accent={OVERVIEW_ACCENTS.context} badge="Percentiles">
      <div style={{padding:'8px 12px 0',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
        <div style={sans({fontSize:9,color:C.text3,fontWeight:700,textTransform:'uppercase',letterSpacing:'.04em'})}>
          {showOrganizationRadar ? 'Organization View' : 'Major League Profile'}
        </div>
        <button type="button" onClick={() => setShowOrganizationRadar(!showOrganizationRadar)}
          style={{
            border:`1px solid ${C.border}`,borderRadius:4,background:C.surface,padding:'3px 8px',cursor:'pointer',
            ...sans({fontSize:8.5,fontWeight:800,color:showOrganizationRadar ? C.purple : C.text3}),
            transition:'all 0.15s ease'
          }}
          onMouseOver={e=>e.currentTarget.style.borderColor=C.borderDark}
          onMouseOut={e=>e.currentTarget.style.borderColor=C.border}
          aria-label={showOrganizationRadar ? "Switch to major league profile" : "Add organization depth to radar"}
        >
          {showOrganizationRadar ? 'SWITCH TO TEAM' : 'ADD ORG DEPTH'}
        </button>
      </div>
      <div style={{padding:'3px 8px 0'}}>
        <Suspense fallback={<ChartFallback height={196}/> }>
          <StrengthRadar data={strengthData} accent={teamAccent} showLeagueBenchmark={hasLeagueBenchmark}/>
        </Suspense>
      </div>
      <div style={{padding:'0 14px 10px',...sans({fontSize:9.5,color:C.text4,lineHeight:1.4})}}>
        {showOrganizationRadar && <span style={{color:C.purple,fontWeight:700}}>Seventh axis: organization depth · </span>}
        {getStrengthRadarBenchmarkCaption({ hasLeagueBenchmark, leagueTeamCount, radarSource })}
      </div>
    </Panel>
  );
}
