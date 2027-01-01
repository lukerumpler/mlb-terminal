import React from 'react';
import { SkeletonBlock } from './atoms.jsx';

// Matches the ResponsiveContainer height of the chart it stands in for, so
// there's no layout shift when the real chart pops in.
export function OverviewEmptyState({ message, detail, status = 'Unavailable' }) {
  const detailIsLong = typeof detail === 'string' && detail.length > 62;
  return <div className="skip-overview-empty-state" role="status">
    <span className="skip-overview-empty-mark" aria-hidden="true">—</span>
    <div className="skip-overview-empty-copy">
      <div className="skip-overview-empty-heading">
        <span className="skip-overview-empty-status">{status}</span>
        <span className="skip-overview-empty-separator" aria-hidden="true">·</span>
        <span className="skip-overview-empty-message">{message}</span>
      </div>
      {detail && (detailIsLong ? <details className="skip-overview-empty-note"><summary>More detail</summary><span className="skip-overview-empty-detail">{detail}</span></details> : <span className="skip-overview-empty-detail">{detail}</span>)}
    </div>
  </div>;
}

export function ChartFallback({ height }) {
  return (
    <div style={{ height, display:'flex', alignItems:'center', justifyContent:'center', padding:'0 8px' }}>
      <SkeletonBlock width="100%" height={Math.max(28, height - 24)} radius={6}/>
    </div>
  );
}
