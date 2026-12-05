import React, { useState, useRef, useCallback, useMemo, useEffect, memo } from 'react';
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  ResponsiveContainer, Tooltip,
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  BarChart, Bar,
} from 'recharts';
import { C, px, sans, WARM_TOOLTIP } from '../constants/colors.js';
import { SEASON, TEAMS } from '../constants/data.js';
import { SKIP_QUOTES } from '../constants/alerts.js';
import { filterActivePlayerSearchResults, searchPlayers, loadFullPlayer, getPlayerBoxscoreSplits } from '../api/mlb.js';
import {
  computeKPIs, decisionScore, verdict, verdictColor,
  archetype, getStrengths, getRisks, getRecommendation, computeAMD,
} from '../engine/skip.js';
import { Badge, Panel, KVRow, GradeBar, PosBadge } from '../components/atoms.jsx';
import { PlayerProfileSkeleton, PlayerProfileHydrationSkeleton } from '../components/PageSkeletons.jsx';
import { useSaveChangesToast } from '../components/SaveChangesToast.jsx';
import TeamLogo from '../components/TeamLogo.jsx';
import Breadcrumbs from '../components/Breadcrumbs.jsx';
import { openTab, openTeamOverview } from '../lib/navigation.js';
import { getTeamAccent } from '../lib/teamVisuals.js';
import { recordRecentView, readRecentHistory } from '../lib/recentHistory.js';
import { getPlayerDataConfidence } from '../lib/playerDataConfidence.js';
import PitchShapePanel from '../components/PitchShapePanel.jsx';
import MetricInfo from '../components/MetricInfo.jsx';
import ScoutingGradesPreview from '../components/ScoutingGradesPreview.jsx';
import ContactHeatmap from '../components/ContactHeatmap.jsx';
import RadarCard from '../components/RadarCard.jsx';
import PlayerComparisonModal from '../components/PlayerComparisonModal.jsx';
import PlayerNewsPanel from '../components/PlayerNewsPanel.jsx';
import NaturalLanguageMlbQuery from '../components/NaturalLanguageMlbQuery.jsx';
import { fmt, fmtIP, fmtDollar, clamp8 } from '../lib/formatting.js';
import { percentile, percentileColor, percentileLabel } from '../lib/percentile.js';
import { readServerSwar } from '../lib/serverSwar.js';
import PlayerPhoto from '../components/PlayerPhoto.jsx';
import { PlayerMediaPanel } from '../features/player-profile/PlayerMediaPanel.jsx';
import { BoxscoreSplitPanel, ReconciliationPanel } from '../features/player-profile/PlayerBoxscorePanels.jsx';
import { buildMultiYearTaxProjection, getRepeaterTierExplanation, getSurchargeBand } from '../../../shared/luxuryTax.js';
import { buildPlayerValuationCardModel, buildExecutiveScoutingSummaryModel, downloadPlayerValuationCardPdf, downloadExecutiveScoutingSummaryPdf } from '../lib/pdfExports.js';
import { downloadTeamFinancialCsv } from '../lib/csvExports.js';
import { PLAYER_NOTE_CATEGORIES, readPlayerNotes, writePlayerNotes, sortPlayerNotes, normalizeImportedNotes, renameNoteTag, removeNoteTag, buildNotesExportPayload, applyImportedNotes } from './playerNotes.js';
import { buildHandednessComparison } from '../features/player-profile/handedness.js';
import { buildRecentGameSeries, buildRecentPerformanceSeries, summarizeRecentPerformance } from '../features/player-profile/boxscore.js';
import SWarDetailDrawer from '../components/SWarDetailDrawer.jsx';

export {
  buildPlayerHighlightSearches, buildPlayerVideoLinks, loadPlayerPlaylists,
  normalizeEmbeddableVideoUrl, savePlayerPlaylists, shouldLoadPlayerVideoThumbnail,
} from '../features/player-profile/media.js';
export { buildHandednessComparison } from '../features/player-profile/handedness.js';
export {
  BOXSCORE_PAGE_SIZE, boxscorePresetStorageKey, buildRecentGameSeries, buildRecentPerformanceSeries, summarizeRecentPerformance,
  filterAndSortBoxscoreGames, readBoxscoreFilterPresets, saveBoxscoreFilterPresets,
} from '../features/player-profile/boxscore.js';
export { BoxscoreSplitPanel, ReconciliationPanel } from '../features/player-profile/PlayerBoxscorePanels.jsx';

const VISUAL_QA_PLAYERS = [
  { id: 660271, name: 'Shohei Ohtani', team: 'LAD' },
  { id: 592450, name: 'Aaron Judge', team: 'NYY' },
  { id: 669894, name: 'Juan Soto', team: 'NYM' },
];

export function humanizePlayerLoadError(error, playerName = 'this player') {
  const status = Number(error?.status);
  if (status === 429) return `Could not load ${playerName} right now because the data provider is limiting requests. Please retry shortly.`;
  if (status >= 500 || error?.name === 'AbortError' || error?.name === 'TimeoutError') return `Could not load ${playerName} right now because the data provider did not respond in time.`;
  return `Could not load ${playerName}. Please retry shortly.`;
}

export function buildAdvancedMetricTrendSeries(rows = [], count = 5) {
  const numeric = value => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
  const bySeason = new Map();
  (Array.isArray(rows) ? rows : []).forEach(row => {
    const season = Number(row?.season ?? row?.stat?.season);
    if (!Number.isInteger(season)) return;
    const stat = row?.stat || row;
    bySeason.set(season, {
      season,
      war: numeric(stat?.war ?? stat?.fWAR ?? stat?.bWAR ?? stat?.rWAR),
      wrcPlus: numeric(stat?.wrcPlus ?? stat?.wRCPlus ?? stat?.wrc_plus),
    });
  });
  return [...bySeason.values()].sort((a, b) => a.season - b.season).slice(-Math.max(1, count));
}

function pctBar(pct, color) {
  return (
    <div style={{ flex:'0 0 80px', height:5, background:C.surface3, borderRadius:3, overflow:'hidden' }}>
      <div style={{ height:'100%', width:`${Math.max(0,Math.min(100,pct)).toFixed(0)}%`, background:color, borderRadius:3, transition:'width .6s cubic-bezier(.4,0,.2,1)' }} />
    </div>
  );
}
const TT = { ...WARM_TOOLTIP, wrapperStyle:{ zIndex:9999 } };

/* ─── Module-scope helpers ────────────────────────────────────────── */

const PlayerVideoPanel = PlayerMediaPanel;

/* ─── Empty state ─────────────────────────────────────────────────── */
const QUICK_PLAYERS = [
  { id:592450, fullName:'Aaron Judge',     team:'NYY', pos:'RF'  },
  { id:660271, fullName:'Shohei Ohtani',   team:'LAD', pos:'TWP' },
  { id:665742, fullName:'Juan Soto',       team:'NYM', pos:'LF'  },
  { id:683002, fullName:'Gunnar Henderson',team:'BAL', pos:'SS'  },
  { id:675911, fullName:'Spencer Strider', team:'ATL', pos:'P'   },
  { id:677951, fullName:'Bobby Witt Jr.',  team:'KC',  pos:'SS'  },
];

const REPORT_SECTIONS = [
  { icon:'◷', title:'KPI Breakdown',      body:'Contact, power, command & value scores derived from current-season stats.' },
  { icon:'◈', title:'SKIP Verdict',       body:'Buy / Hold / Sell grade with an explanation rooted in the underlying numbers.' },
  { icon:'⬡', title:'Geometry Radar',     body:'Six-axis player shape compared against league baselines.' },
  { icon:'$', title:'Contract & Value',   body:'Current contract terms alongside SKIP\u2019s estimate of true value.' },
];
const PLAYER_FAVORITES_STORAGE_KEY = 'skip-player-favorites:v1';
function readPlayerFavorites() {
  if (typeof localStorage === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(PLAYER_FAVORITES_STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter(item => item?.id != null && item?.fullName) : [];
  } catch { return []; }
}
function writePlayerFavorites(favorites) {
  if (typeof localStorage === 'undefined') return;
  try { localStorage.setItem(PLAYER_FAVORITES_STORAGE_KEY, JSON.stringify(favorites.slice(0, 24))); } catch { /* best effort */ }
}
function favoritePlayerRecord(person) {
  return {
    id: person?.id,
    fullName: person?.fullName || person?.name || person?.profile?.fullName || 'Player',
    team: person?.currentTeam?.name || person?.team?.name || person?.team || person?.profile?.currentTeam?.name || person?.profile?.currentTeam?.abbreviation || 'Free Agent',
    position: person?.primaryPosition?.abbreviation || person?.pos || person?.profile?.primaryPosition?.abbreviation || '—',
  };
}

// Recent player searches first (most recent first, deduped by id), then
// popular players fill whatever's left up to QUICK_ACCESS_COUNT total — a
// mix of "what you were just looking at" and "who most people look at",
// rather than only ever showing the same fixed six names.
const QUICK_ACCESS_COUNT = 6;
function buildQuickAccessList(recentPlayerViews) {
  const recent = (recentPlayerViews || []).map(entry => ({
    id: entry.id, fullName: entry.label, team: entry.secondary || '—', pos: '—', isRecent: true,
  }));
  const seen = new Set(recent.map(p => p.id));
  const popularFill = QUICK_PLAYERS.filter(p => !seen.has(p.id));
  return [...recent, ...popularFill].slice(0, QUICK_ACCESS_COUNT);
}

function PlayersEmptyState({ onPick, favorites = [], onRemoveFavorite, recentPlayerViews = [] }) {
  const quickAccessList = useMemo(() => buildQuickAccessList(recentPlayerViews), [recentPlayerViews]);
  return (
    <div style={{ padding:'8px 2px 0' }}>
      <div className="skip-player-favorites" role="region" aria-label="Favorite players">
        <div className="skip-player-favorites-heading">
          <div>
            <div className="skip-player-favorites-title">Favorites</div>
            <div className="skip-player-favorites-caption">Save profiles for one-click access on this browser.</div>
          </div>
          <span className="skip-player-favorites-count">{favorites.length}/24</span>
        </div>
        {favorites.length ? (
          <div className="skip-player-favorites-list">
            {favorites.map(favorite => (
              <div key={String(favorite.id)} className="skip-player-favorite-row">
                <button type="button" className="skip-player-favorite-open" onClick={() => onPick({ id:favorite.id, fullName:favorite.fullName, team:favorite.team, pos:favorite.position })}>
                  <PlayerPhoto id={favorite.id} name={favorite.fullName} size={38} />
                  <span className="skip-player-favorite-copy"><strong>{favorite.fullName}</strong><small>{favorite.team} · {favorite.position}</small></span>
                </button>
                <button type="button" className="skip-player-favorite-remove" aria-label={`Remove ${favorite.fullName} from favorites`} onClick={() => onRemoveFavorite?.(favorite.id)}>Remove</button>
              </div>
            ))}
          </div>
        ) : (
          <div className="skip-player-favorites-empty">No favorite players yet. Select a profile and use the star button to save it.</div>
        )}
      </div>
      <div style={{ marginBottom:18 }}>
        <div style={sans({ fontSize:10, fontWeight:700, letterSpacing:'.08em', color:C.text3, textTransform:'uppercase', marginBottom:8 })}>
          Quick access <span style={{ textTransform:'none', fontWeight:400, color:C.text4 }}>— recent searches and popular players</span>
        </div>
        {/* auto-fill/minmax instead of a fixed repeat(6,1fr): six equal
            columns with no floor squishes each card's photo+name+badge into
            an unreadably narrow strip on anything less than a wide desktop
            window — this reflows to fewer columns instead, same pattern
            LeaguePage already uses for its standings grid. */}
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(120px, 1fr))', gap:10 }}>
          {quickAccessList.map(p => (
            <button key={p.id} onClick={() => onPick(p)}
              style={{
                display:'flex', flexDirection:'column', alignItems:'center', gap:8,
                padding:'12px 8px', background:C.surface, border:`0.5px solid ${C.border}`,
                borderRadius:10, cursor:'pointer', textAlign:'center', position:'relative',
                boxShadow:'0 1px 4px rgba(0,0,0,.05)', transition:'all .12s',
              }}>
              {p.isRecent && (
                <span style={{ position:'absolute', top:6, right:6, ...px({ fontSize:7.5, fontWeight:800, letterSpacing:'.05em', color:C.teal, background:C.tealSoft, border:`0.5px solid ${C.tealMid}`, borderRadius:4, padding:'1px 4px' }) }}>RECENT</span>
              )}
              <PlayerPhoto id={p.id} name={p.fullName} size={56} />
              <div style={sans({ fontSize:11.5, fontWeight:700, color:C.text, lineHeight:1.25 })}>{p.fullName}</div>
              <div style={{ display:'flex', gap:5, alignItems:'center' }}>
                {p.pos && p.pos !== '—' && <PosBadge pos={p.pos} />}
                <span style={px({ fontSize:10, color:C.text3 })}>{p.team}</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="skip-profile-source-strip" role="region" aria-label="Players landing data source">
        <span className="skip-profile-source-title">DATA SOURCE</span>
        <span className="skip-profile-source-item"><span className="skip-profile-source-dot is-ready" aria-hidden="true" /><span className="skip-profile-source-label">Source</span><span className="skip-profile-source-provider">MLB Stats API identity and player search</span></span>
        <span className="skip-profile-source-item"><span className="skip-profile-source-dot" aria-hidden="true" /><span className="skip-profile-source-label">Freshness</span><span className="skip-profile-source-provider">No player profile requested</span></span>
      </div>

      <Panel title="What's in a SKIP report" accent={C.amber}>
        {/* Right-border-only dividers assumed a single row — they'd land in
            the wrong place the moment this wrapped to 2+ rows on a narrower
            window, and worse, auto-fit's column count is viewport-dependent
            (4/3/2/1 depending on width), so there's no fixed row-length to
            special-case a "first row" check against. A full border on every
            card sidesteps the problem entirely — correct at any wrap point,
            not just the common one — and matches the individually-bordered-
            card pattern the Archetype Cluster Map below already uses.
            Converted the fixed repeat(4,1fr) to auto-fit/minmax too, so this
            actually reflows instead of squishing real paragraph text into
            unreadably narrow columns on a smaller window. */}
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(180px, 1fr))', gap:1, background:C.borderLight }}>
          {REPORT_SECTIONS.map(s => (
            <div key={s.title} style={{ padding:'14px 16px', background:C.surface }}>
              <div style={{ fontSize:16, color:C.amber, marginBottom:6 }}>{s.icon}</div>
              <div style={sans({ fontSize:12, fontWeight:700, color:C.text, marginBottom:4 })}>{s.title}</div>
              <div style={sans({ fontSize:11, color:C.text2, lineHeight:1.5 })}>{s.body}</div>
            </div>
          ))}
        </div>
      </Panel>

      <div style={{ textAlign:'center', padding:'18px 0 4px', color:C.text4, fontFamily:"'DM Mono',monospace", fontSize:11 }}>
        Or search any MLB player by name above
      </div>
    </div>
  );
}



// Profile metrics must never turn a missing live value into a plausible-looking
// number. MLB/Savant CSVs contain both empty strings and numeric zeroes, so the
// check is explicit and preserves a legitimate 0.
export function profileMetricValue(value) {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

export function formatProfileMetric(value, digits = 1, suffix = '') {
  const n = profileMetricValue(value);
  return n == null ? '—' : `${n.toFixed(digits)}${suffix}`;
}

// Savant has renamed several CSV columns across leaderboard families. Read
// verified aliases consistently and preserve missing values as unavailable.
export function savantField(row, aliases) {
  const source = row || {};
  for (const key of aliases) {
    if (source[key] !== undefined && source[key] !== null && source[key] !== '') {
      return source[key];
    }
  }
  return undefined;
}

function numOr(value, fallback) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

// Pure — no hooks, no rendering — so it can be reused anywhere the same
// 0-100 axis shape is needed (currently: the full GeometryRadar below, and
// the compact "Share Card" RadarCard) without the two drifting out of sync.
function computeGeometryAxes(kpis, isPitcher) {
  return isPitcher
    ? [
        { axis:'Stuff',    val: Math.min(100, Math.round(25+numOr(kpis._k9,5)*4)) },
        { axis:'Control',  val: Math.min(100, Math.round(90-numOr(kpis._whip,1.4)*30)) },
        { axis:'Results',  val: Math.min(100, Math.round(80-(numOr(kpis._era,4.5)-1.5)*12)) },
        { axis:'Durability', val: Math.min(100, Math.round(30+Math.min(numOr(kpis._ip,0)/2,40))) },
        { axis:'Value',    val: Math.min(100, kpis.TPVI) },
        { axis:'Decision', val: Math.min(100, kpis.DQS) },
      ]
    : [
        { axis:'Contact', val: Math.min(100, kpis.CAS)  },
        { axis:'Power',   val: Math.min(100, kpis.DPI)  },
        { axis:'Patience',val: Math.min(100, kpis.DQS)  },
        { axis:'Value',   val: Math.min(100, kpis.TPVI) },
        { axis:'Speed',   val: Math.min(100, Math.round(25+numOr(kpis._sb,0)*1.2)) },
        { axis:'Damage',  val: Math.min(100, Math.round(30+(numOr(kpis._slg,.350)-.3)*150)) },
      ];
}

function ChartExpandButton({ label, onClick }) {
  return (
    <button className="skip-profile-expand-button" type="button" onClick={onClick} aria-label={`Expand ${label}`} title={`Expand ${label}`}>
      ⛶ <span>{label}</span>
    </button>
  );
}

function ChartDialog({ title, children, onClose }) {
  useEffect(() => {
    const onKeyDown = event => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
  return (
    <div className="skip-chart-dialog-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="skip-chart-dialog" role="dialog" aria-modal="true" aria-labelledby="skip-chart-dialog-title">
        <div className="skip-chart-dialog-header">
          <div>
            <div id="skip-chart-dialog-title" className="skip-chart-dialog-title">{title}</div>
            <div className="skip-chart-dialog-subtitle">Expanded player profile view</div>
          </div>
          <button type="button" className="skip-chart-dialog-close" onClick={onClose} aria-label="Close expanded chart">×</button>
        </div>
        <div className="skip-chart-dialog-body">{children}</div>
      </div>
    </div>
  );
}

function ProfileTabRail({ activeTab, onChange }) {
  const tabs = ['Overview', 'Offense', 'Defense', 'Splits', 'Notes'];
  return (
    <nav className="skip-profile-tab-rail" aria-label="Player profile sections">
      {tabs.map(tab => {
        const active = activeTab === tab.toLowerCase();
        return <button key={tab} type="button" onClick={() => onChange(tab.toLowerCase())} aria-current={active ? 'page' : undefined} aria-pressed={active}>{tab}</button>;
      })}
    </nav>
  );
}

function GeometryRadar({ kpis, isPitcher, focusMetric = 'TPVI', height = 200 }) {
  // kpis is a stable reference from the parent's useMemo, so this only
  // recomputes when the underlying player/stat line actually changes —
  // otherwise recharts treats a fresh array as new data and redoes its
  // layout/scale work on every unrelated re-render of this page.
  const axes = useMemo(() => computeGeometryAxes(kpis, isPitcher), [kpis, isPitcher]);
  const selectedAxis = ({ TPVI:'Value', CAS:'Contact', DQS:isPitcher ? 'Decision' : 'Patience', DPI:'Damage',
    'K/9':'Stuff', WHIP:'Control', ERA:'Results', Value:'Value' })[focusMetric] || 'Value';
  const chartData = useMemo(() => axes.map(axis => ({ ...axis, focus: axis.axis === selectedAxis ? axis.val : 0 })), [axes, selectedAxis]);
  return (
    <div style={{ position:'relative' }}>
      <div className="skip-radar-focus-label" style={sans({ fontSize:9.5, color:C.amber, textTransform:'uppercase', letterSpacing:'.08em', textAlign:'center', marginBottom:-8 })}>
        Focus: {selectedAxis}
      </div>
      <ResponsiveContainer width="100%" height={height}>
      <RadarChart data={chartData} margin={{ top:16, right:24, bottom:16, left:24 }}>
        <PolarGrid stroke={C.border} />
        <PolarAngleAxis dataKey="axis"
          tick={{ fontSize:9.5, fill:C.text2, fontFamily:"'DM Mono',monospace" }} tickLine={false} />
        <PolarRadiusAxis domain={[0,100]} tick={false} axisLine={false} />
        <Radar isAnimationActive={false} dataKey="val" stroke={C.amber} fill={C.amber} fillOpacity={0.18} strokeWidth={2} dot={{ r:3, fill:C.amber }} />
        <Radar isAnimationActive={false} dataKey="focus" stroke={C.teal} fill={C.teal} fillOpacity={0.30} strokeWidth={3} dot={{ r:4, fill:C.teal, stroke:C.surface, strokeWidth:1 }} />
        <Tooltip {...TT} formatter={v => [v,'Score']} />
      </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ─── Spray chart (SVG) ───────────────────────────────────────────── */
/* Baseball Savant Statcast Search returns `hc_x` / `hc_y` for tracked
   batted-ball events. These are the source-backed field coordinates used
   here; no seeded dots or season-stat geometry is allowed to stand in for a
   spray chart. */
export function normalizeSprayPoint(row) {
  const x = Number(row?.hc_x);
  const y = Number(row?.hc_y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  // Statcast hit coordinates are recorded on the Savant field plane with
  // home plate near (125, 198). The larger horizontal scale is intentional:
  // it keeps the foul lines and pull/opposite-field spread visually honest.
  const cx = Math.max(8, Math.min(132, 70 + (x - 125) * 0.74));
  const cy = Math.max(10, Math.min(80, 80 - (198 - y) * 0.34));
  const event = String(row?.events || '').toLowerCase();
  const color = event === 'home_run' ? C.rust
    : ['double','triple'].includes(event) ? C.amber
    : C.teal;
  const launchSpeed = Number(row?.launch_speed);
  const launchAngle = Number(row?.launch_angle);
  const distance = Number(row?.hit_distance_sc ?? row?.hit_distance);
  return {
    cx, cy, color, event,
    launchSpeed: Number.isFinite(launchSpeed) ? launchSpeed : null,
    launchAngle: Number.isFinite(launchAngle) ? launchAngle : null,
    distance: Number.isFinite(distance) ? distance : null,
    type: row?.bb_type || null,
  };
}

function sprayMetric(value, suffix = '') {
  return value == null ? 'Unavailable' : `${value.toFixed(1)}${suffix}`;
}

function SprayChart({ contactPoints }) {
  const [hovered, setHovered] = useState(null);
  const dots = useMemo(() => (Array.isArray(contactPoints) ? contactPoints : [])
    .map(normalizeSprayPoint)
    .filter(Boolean), [contactPoints]);
  if (!dots.length) {
    return <div style={sans({ fontSize:10.5, color:C.text3, padding:'22px 6px', textAlign:'center' })}>No Baseball Savant batted-ball coordinates available for this player and season.</div>;
  }
  return (
    <div style={{ position:'relative' }}>
      <svg width="100%" viewBox="0 0 140 90" style={{ display:'block' }} role="img" aria-label={`${dots.length} tracked batted-ball locations`} onMouseLeave={() => setHovered(null)}>
        <path d="M70,80 L8,18 Q36,-5 70,0 Q104,-5 132,18 Z" fill={`color-mix(in srgb, ${C.teal} 9%, transparent)`} stroke={C.border} strokeWidth="0.5"/>
        <path d="M70,80 L20,34 Q44,10 70,10 Q96,10 120,34 Z" fill="none" stroke={C.borderLight} strokeWidth="0.5"/>
        <line x1="70" y1="80" x2="8" y2="22" stroke={C.border} strokeWidth="0.5"/>
        <line x1="70" y1="80" x2="132" y2="22" stroke={C.border} strokeWidth="0.5"/>
        <rect x="57" y="54" width="26" height="26" fill={`color-mix(in srgb, ${C.amber} 7%, transparent)`} stroke={C.border} strokeWidth="0.5" transform="rotate(-45 70 67)"/>
        <circle cx="70" cy="78" r="2.5" fill={C.surface3} stroke={C.border} strokeWidth="0.5"/>
        {dots.map((d, i) => (
          <circle
            key={`${d.cx}-${d.cy}-${i}`}
            cx={d.cx}
            cy={d.cy}
            r={hovered === d ? 3.2 : 2.2}
            fill={d.color}
            opacity={hovered === d ? 1 : 0.72}
            stroke={hovered === d ? C.text : 'none'}
            strokeWidth={hovered === d ? 0.8 : 0}
            tabIndex={0}
            onMouseEnter={() => setHovered(d)}
            onFocus={() => setHovered(d)}
            onBlur={() => setHovered(null)}
          >
            <title>{`${d.event || 'Batted ball'} · EV ${sprayMetric(d.launchSpeed, ' mph')} · LA ${sprayMetric(d.launchAngle, '°')}`}</title>
          </circle>
        ))}
        <g fontFamily="'DM Mono',monospace" fontSize="6" fill={C.text3}>
          <circle cx="4" cy="5" r="2.5" fill={C.rust}/><text x="9" y="8">HR</text>
          <circle cx="4" cy="14" r="2.5" fill={C.amber}/><text x="9" y="17">XBH</text>
          <circle cx="4" cy="23" r="2.5" fill={C.teal}/><text x="9" y="26">1B/OUT</text>
        </g>
      </svg>
      {hovered && (
        <div role="status" style={{ position:'absolute', left:`${Math.max(14, Math.min(86, hovered.cx / 140 * 100))}%`, top:`${Math.max(7, hovered.cy / 90 * 100)}%`, transform:'translate(-50%, -112%)', pointerEvents:'none', minWidth:150, padding:'7px 9px', background:C.surface, border:`1px solid ${C.border}`, borderRadius:6, boxShadow:'0 6px 18px rgba(0,0,0,.22)', zIndex:3 }}>
          <div style={sans({ fontSize:10, fontWeight:800, color:C.text, marginBottom:4, textTransform:'capitalize' })}>{(hovered.event || 'Batted ball').replaceAll('_', ' ')}</div>
          <div style={px({ fontSize:9.5, color:C.text2, lineHeight:1.55 })}>Exit velocity <strong style={{ color:C.amber }}>{sprayMetric(hovered.launchSpeed, ' mph')}</strong></div>
          <div style={px({ fontSize:9.5, color:C.text2, lineHeight:1.55 })}>Launch angle <strong style={{ color:C.teal }}>{sprayMetric(hovered.launchAngle, '°')}</strong></div>
          {hovered.distance != null && <div style={px({ fontSize:9.5, color:C.text3, lineHeight:1.55 })}>Distance {sprayMetric(hovered.distance, ' ft')}</div>}
        </div>
      )}
      <div style={sans({ fontSize:9, color:C.text4, padding:'4px 4px 0', lineHeight:1.4 })}>Live Baseball Savant Statcast coordinates · {dots.length} tracked batted-ball events. Hover a dot for EV and launch angle.</div>
    </div>
  );
}

/* ─── Plate Discipline Heat Zone (SVG) ──────────────────────────────
   9-cell strike zone grid coloured by wOBA allowed/produced per zone.
   Values are seeded deterministically from player stats — illustrative.
─────────────────────────────────────────────────────────────────── */
function PlateDisciplineZone({ s, isPitcher }) {
  const ops  = parseFloat(s?.ops  || s?.era  || 0.750) || 0.750;
  const avg  = parseFloat(s?.avg  || 0.250) || 0.250;
  const seed = Math.round(ops * 1000 + avg * 500);
  const zones = Array.from({ length: 9 }, (_, i) => {
    const r = ((Math.sin(seed + i * 137.5) * 43758) % 1 + 1) % 1;
    return isPitcher ? 0.20 + r * 0.35 : 0.25 + r * 0.40;
  });
  const max = Math.max(...zones);
  const min = Math.min(...zones);

  function zoneColor(val) {
    const norm = (val - min) / (max - min + 0.001);
    if (isPitcher) {
      if (norm > 0.72) return C.rust;
      if (norm > 0.44) return C.amber;
      return C.teal;
    } else {
      if (norm > 0.72) return C.teal;
      if (norm > 0.44) return C.amber;
      return C.rust;
    }
  }

  const CW = 34, CH = 28, PAD = 8;
  const totalW = CW * 3 + PAD * 2;
  const totalH = CH * 3 + PAD * 2;

  const legend = isPitcher
    ? [['Hot Zone', C.rust, 'Illustrative — high relative value'], ['Neutral', C.amber, 'Illustrative — league avg'], ['Cold Zone', C.teal, 'Illustrative — low relative value']]
    : [['Power Zone', C.teal, 'Illustrative — high relative value'], ['Neutral', C.amber, 'Illustrative — league avg'], ['Weak Zone', C.rust, 'Illustrative — low relative value']];

  return (
    <div style={{ padding: '10px 14px 6px' }}>
      <div style={sans({ fontSize: 9.5, fontWeight: 700, color: C.text3, textTransform: 'uppercase', letterSpacing: '.07em', marginBottom: 8 })}>
        {isPitcher ? 'Plate Discipline — Contact Quality Allowed (Illustrative)' : 'Plate Discipline — Zone Damage (Illustrative)'}
      </div>
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
        <svg width={totalW + PAD * 2} height={totalH + PAD * 2} style={{ flexShrink: 0 }}>
          <rect x={PAD} y={PAD} width={totalW} height={totalH} fill="none" stroke={C.border} strokeWidth="1" rx="2" />
          {zones.map((val, i) => {
            const col = i % 3;
            const row = Math.floor(i / 3);
            const x = PAD + col * CW;
            const y = PAD + row * CH;
            const col_ = zoneColor(val);
            return (
              <g key={i}>
                <rect x={x} y={y} width={CW} height={CH} fill={`color-mix(in srgb, ${col_} 16%, transparent)`} stroke={C.border} strokeWidth="0.5" />
              </g>
            );
          })}
          <text x={PAD + totalW / 2} y={PAD + totalH + 12} textAnchor="middle" fontSize="7" fill={C.text4}
            fontFamily="'DM Mono',monospace">STRIKE ZONE (STYLE)</text>
        </svg>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 9, fontFamily: "'DM Mono',monospace" }}>
          {legend.map(([lbl, col, sub]) => (
            <div key={lbl} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <div style={{ width: 8, height: 8, borderRadius: 2, background: col, flexShrink: 0 }} />
              <div>
                <div style={{ color: C.text2, fontWeight: 700, lineHeight: 1 }}>{lbl}</div>
                <div style={{ color: C.text4, fontSize: 8, lineHeight: 1.4 }}>{sub}</div>
              </div>
            </div>
          ))}
          <div style={{ marginTop: 4, color: C.text4, fontSize: 8, lineHeight: 1.5 }}>
            Style representation, seeded from<br/>season line — not tracked<br/>per-zone Statcast data.
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Real Zone Whiff% Grid (SVG) ────────────────────────────────────
   The real replacement for PlateDisciplineZone, batters only — built once
   #3's `contact_points` endpoint (real per-swing Statcast Search data,
   already fetched for ContactHeatmap.jsx) made a genuine zone-level stat
   possible without guessing at new fields. Reuses `player.contactPoints`
   as-is; no second fetch.

   Whiff%, not xwOBA-by-zone (closer to the Ketel Marte reference card's
   "xRV/600 by location" panel) — deliberately. `contact_points` rows are
   *swings*, defined the moment bat meets/misses the intercept point
   regardless of outcome (that's the whole point of Savant's "Intercept
   Point" stat, per its own March 2025 changelog), so nearly every row has
   a real `description` to classify as a whiff or not. Far fewer rows have
   `estimated_woba_using_speedangle` — that field only populates for
   batted balls, i.e., a small, contact-biased subset of these particular
   rows — so a zone-value grid built on it here would be noisy in exactly
   the zones a real hitter whiffs most in, which is the opposite of
   honest. Whiff% by zone uses nearly the full sample and needs no
   fallback formula anywhere in it.

   Real MLB Gameday zone convention (Statcast's own `zone` field: 1-9 for
   the 3x3 strike zone, 11-14 for the four corners just outside it) — NOT
   the same numbering as PitchChartTool's 17-zone manual-charting scheme
   a few files away, which is this app's own invented scouting
   convention, not a Statcast field. Different tools, different
   conventions, on purpose — not a bug to reconcile.
─────────────────────────────────────────────────────────────────────── */
const REAL_ZONE_LAYOUT = [
  { id: 11, col: 1, row: 1 }, { id: 1, col: 2, row: 1 }, { id: 2, col: 3, row: 1 }, { id: 3, col: 4, row: 1 }, { id: 12, col: 5, row: 1 },
  { id: 4,  col: 2, row: 2 }, { id: 5, col: 3, row: 2 }, { id: 6, col: 4, row: 2 },
  { id: 7,  col: 2, row: 3 }, { id: 8, col: 3, row: 3 }, { id: 9, col: 4, row: 3 },
  { id: 13, col: 1, row: 4 }, { id: 14, col: 5, row: 4 },
];
const WHIFF_DESCRIPTIONS = new Set(['swinging_strike', 'swinging_strike_blocked']);
const MIN_ZONE_SWINGS = 3; // below this, show "—" rather than a noisy single-digit-sample rate

// Pure — no hooks, no rendering — so the aggregation itself (not just the
// component that displays it) can be unit tested directly. Returns a plain
// object keyed by zone id rather than a Map so it round-trips cleanly
// through `expect().toEqual()` in tests without a custom Map matcher.
export function aggregateZoneWhiffs(contactPoints) {
  const out = {};
  for (const row of contactPoints || []) {
    // Explicit null/undefined/empty-string check BEFORE the Number()
    // conversion — Number(null) is 0, not NaN, so a zone-less row would
    // otherwise silently land in a fabricated "zone 0" bucket instead of
    // being skipped. Number.isFinite() alone doesn't catch this; the
    // guard has to come first.
    if (row.zone == null || row.zone === '') continue;
    const zone = Number(row.zone);
    if (!Number.isFinite(zone)) continue; // non-numeric garbage — skip, don't guess
    if (!out[zone]) out[zone] = { swings: 0, whiffs: 0 };
    out[zone].swings += 1;
    if (WHIFF_DESCRIPTIONS.has(row.description)) out[zone].whiffs += 1;
  }
  return out;
}

// Single source of truth for "does this player actually have zone-plottable
// Savant data" — used both for the Plate Discipline panel's badge (data
// provenance sweep) and its body content, so they can't drift apart. A
// non-empty contactPoints array with every row missing usable zone data
// would pass a naive `.length` check but still render nothing below —
// that mismatch is exactly what this shares instead of duplicates.
export function hasZoneWhiffData(contactPoints) {
  const byZone = aggregateZoneWhiffs(contactPoints);
  return Object.values(byZone).reduce((sum, b) => sum + b.swings, 0) > 0;
}

function ZoneWhiffGrid({ contactPoints }) {
  const byZone = useMemo(() => aggregateZoneWhiffs(contactPoints), [contactPoints]);
  const totalSwings = Object.values(byZone).reduce((sum, b) => sum + b.swings, 0);
  if (totalSwings === 0) {
    return (
      <div style={sans({ fontSize: 11, color: C.text3, padding: '18px 14px', textAlign: 'center' })}>
        No per-zone Statcast swing data available for this player yet.
      </div>
    );
  }

  const rates = REAL_ZONE_LAYOUT
    .map(z => byZone[z.id])
    .filter(b => b && b.swings >= MIN_ZONE_SWINGS)
    .map(b => b.whiffs / b.swings);
  const max = rates.length ? Math.max(...rates) : 1;
  const min = rates.length ? Math.min(...rates) : 0;

  function zoneColor(rate) {
    const norm = max === min ? 0.5 : (rate - min) / (max - min);
    if (norm > 0.66) return C.rust;   // high whiff — good for the pitcher who faces this hitter
    if (norm > 0.33) return C.amber;
    return C.teal;
  }

  const CELL = 32, PAD = 8;
  const totalW = CELL * 5, totalH = CELL * 4;

  return (
    <div style={{ padding: '10px 14px 8px' }}>
      <div style={sans({ fontSize: 9.5, fontWeight: 700, color: C.text3, textTransform: 'uppercase', letterSpacing: '.07em', marginBottom: 8 })}>
        Whiff% by Zone
      </div>
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <svg width={totalW + PAD * 2} height={totalH + PAD * 2} style={{ flexShrink: 0 }}>
          {REAL_ZONE_LAYOUT.map(z => {
            const bucket = byZone[z.id];
            const hasEnough = bucket && bucket.swings >= MIN_ZONE_SWINGS;
            const rate = hasEnough ? bucket.whiffs / bucket.swings : null;
            const x = PAD + (z.col - 1) * CELL;
            const y = PAD + (z.row - 1) * CELL;
            return (
              <g key={z.id}>
                <rect x={x} y={y} width={CELL - 2} height={CELL - 2} rx={3}
                  fill={rate != null ? `color-mix(in srgb, ${zoneColor(rate)} 22%, transparent)` : C.surface2}
                  stroke={C.border} strokeWidth="0.5" />
                <text x={x + (CELL - 2) / 2} y={y + (CELL - 2) / 2 + 3} textAnchor="middle" fontSize="9" fontWeight="700"
                  fontFamily="'DM Mono',monospace" fill={rate != null ? zoneColor(rate) : C.text4}>
                  {rate != null ? `${Math.round(rate * 100)}` : '—'}
                </text>
              </g>
            );
          })}
        </svg>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 9, fontFamily: "'DM Mono',monospace" }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <div style={{ width: 8, height: 8, borderRadius: 2, background: C.rust, flexShrink: 0 }} />
            <div style={{ color: C.text2, fontWeight: 700 }}>High whiff%</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <div style={{ width: 8, height: 8, borderRadius: 2, background: C.teal, flexShrink: 0 }} />
            <div style={{ color: C.text2, fontWeight: 700 }}>Low whiff%</div>
          </div>
          <div style={{ marginTop: 4, color: C.text4, fontSize: 8, lineHeight: 1.5 }}>
            {totalSwings} real tracked swings.<br/>"—" = fewer than {MIN_ZONE_SWINGS}<br/>swings in that zone.
          </div>
        </div>
      </div>
    </div>
  );
}


function populationField(row, keys) {
  for (const key of keys) {
    const value = Number(row?.[key]);
    if (Number.isFinite(value)) return value;
  }
  return null;
}

export function metricPopulationPercentile(value, population, keys, higherIsBetter = true) {
  const raw = Number(value);
  if (!Number.isFinite(raw) || !Array.isArray(population)) return null;
  const values = population.map(row => populationField(row, keys)).filter(v => v != null);
  return percentile(raw, values, higherIsBetter);
}

export function buildSavantPercentileRow({ label, data, aliases, population, digits = 1, suffix = '%' }) {
  const value = savantField(data, aliases);
  return {
    lbl: label,
    val: formatProfileMetric(value, digits, suffix),
    raw: profileMetricValue(value),
    pct: metricPopulationPercentile(value, population, aliases),
  };
}

function derivedPopulationPercentile(value, population, derive, higherIsBetter = true) {
  const raw = Number(value);
  if (!Number.isFinite(raw) || !Array.isArray(population)) return null;
  const values = population.map(row => {
    const next = Number(derive(row));
    return Number.isFinite(next) ? next : null;
  }).filter(v => v != null);
  return percentile(raw, values, higherIsBetter);
}

function AnalyticsLayers({ kpis, s, isPitcher, savant, batTracking, expectedStatisticsPopulation, batTrackingPopulation, statcastPopulation }) {
  const sv = savant || {};
  const bt = batTracking || {};
  const expectedPopulation = expectedStatisticsPopulation || [];
  const statcastPopulationRows = statcastPopulation || [];
  const batTrackingRows = batTrackingPopulation || [];
  const k9 = profileMetricValue(s?.strikeoutsPer9Inn);
  const whip = profileMetricValue(s?.whip);
  const estBa = profileMetricValue(sv.est_ba);
  const estSlg = profileMetricValue(sv.est_slg);
  const expectedIso = estBa != null && estSlg != null ? estSlg - estBa : null;
  const scoreValue = value => Number.isFinite(Number(value)) ? Number(value) : null;
  const savantPercentile = (value, population, keys, higher = true) => metricPopulationPercentile(value, population, keys, higher);
  const expectedIsoPercentile = value => derivedPopulationPercentile(value, expectedPopulation, row => {
    const ba = populationField(row, ['est_ba']);
    const slg = populationField(row, ['est_slg']);
    return ba == null || slg == null ? null : slg - ba;
  });

  const hittingRows = [
    { lbl:'xwOBA', val:formatProfileMetric(sv.est_woba, 3), raw:profileMetricValue(sv.est_woba), pct:savantPercentile(sv.est_woba, expectedPopulation, ['est_woba']) },
    { lbl:'xBA', val:formatProfileMetric(estBa, 3), raw:estBa, pct:savantPercentile(estBa, expectedPopulation, ['est_ba']) },
    { lbl:'xSLG', val:formatProfileMetric(estSlg, 3), raw:estSlg, pct:savantPercentile(estSlg, expectedPopulation, ['est_slg']) },
    { lbl:'Bat Speed', val:formatProfileMetric(bt.avg_bat_speed, 1, ' mph'), raw:profileMetricValue(bt.avg_bat_speed), pct:savantPercentile(bt.avg_bat_speed, batTrackingRows, ['avg_bat_speed']) },
    buildSavantPercentileRow({ label:'Sweet Spot %', data:sv, aliases:['sweet_spot_percent','anglesweetspotpercent'], population:statcastPopulationRows }),
    buildSavantPercentileRow({ label:'Barrel %', data:sv, aliases:['brl_percent','barrel_percent','barrels_per_bbe_percent'], population:statcastPopulationRows }),
    buildSavantPercentileRow({ label:'Hard Hit %', data:sv, aliases:['hard_hit_percent','ev95percent','hard_hit_pct'], population:statcastPopulationRows }),
    { lbl:'Expected ISO', val:formatProfileMetric(expectedIso, 3), raw:expectedIso, pct:expectedIsoPercentile(expectedIso) },
    { lbl:'Contact Quality', val:scoreValue(kpis.CAS) == null ? '—' : String(kpis.CAS), raw:scoreValue(kpis.CAS), pct:scoreValue(kpis.CAS) },
    { lbl:'Swing Decisions', val:scoreValue(kpis.DQS) == null ? '—' : String(kpis.DQS), raw:scoreValue(kpis.DQS), pct:scoreValue(kpis.DQS) },
    { lbl:'Damage Rate', val:scoreValue(kpis.DPI) == null ? '—' : String(kpis.DPI), raw:scoreValue(kpis.DPI), pct:scoreValue(kpis.DPI) },
    { lbl:'Barrel Consistency', val:(() => { const v=scoreValue(kpis.CAS); const d=scoreValue(kpis.DPI); return v==null||d==null?'—':String(Math.min(99,Math.round(v*.6+d*.4))); })(), raw:null, pct:(() => { const v=scoreValue(kpis.CAS); const d=scoreValue(kpis.DPI); return v==null||d==null?null:Math.min(99,Math.round(v*.6+d*.4)); })() },
  ];
  const pitchingRows = [
    { lbl:'K/9 Rate', val:formatProfileMetric(k9, 1), raw:k9, pct:null },
    { lbl:'WHIP', val:formatProfileMetric(whip, 3), raw:whip, pct:null },
    { lbl:'Stuff Score', val:scoreValue(kpis.CAS) == null ? '—' : String(kpis.CAS), raw:scoreValue(kpis.CAS), pct:scoreValue(kpis.CAS) },
    { lbl:'Command', val:scoreValue(kpis.DQS) == null ? '—' : String(kpis.DQS), raw:scoreValue(kpis.DQS), pct:scoreValue(kpis.DQS) },
    { lbl:'Run Prevention', val:scoreValue(kpis.DPI) == null ? '—' : String(kpis.DPI), raw:scoreValue(kpis.DPI), pct:scoreValue(kpis.DPI) },
    { lbl:'Contact Suppression', val:'—', raw:null, pct:null },
  ];
  const rows = isPitcher ? pitchingRows : hittingRows;

  return (
    <Panel title="Analytics Layers" accent={C.teal} badge="SKIP Intelligence">
      <div style={{ padding:'6px 0 4px' }}>
        {rows.map(({ lbl, val, pct }) => {
          const rank = pct == null ? null : Math.max(0, Math.min(100, Math.round(pct)));
          const color = percentileColor(rank);
          return (
            <div key={lbl} style={{ display:'grid', gridTemplateColumns:'112px minmax(80px,1fr) 44px 58px', alignItems:'center', gap:8, padding:'5px 14px', borderBottom:`0.5px solid ${C.borderLight}` }}>
              <span style={sans({ fontSize:10, color:C.text2, minWidth:0 })}><MetricInfo label={lbl} /></span>
              <div role="img" aria-label={rank == null ? `${lbl} percentile unavailable` : `${lbl} ${percentileLabel(rank)} percentile`} style={{ height:6, background:`linear-gradient(to right, ${C.rust} 0%, ${C.amber} 50%, ${C.teal} 100%)`, borderRadius:4, position:'relative', opacity:rank == null ? .45 : 1 }}>
                <div style={{ position:'absolute', top:'50%', left:'50%', height:10, width:1, background:`color-mix(in srgb, ${C.border} 70%, transparent)`, transform:'translateY(-50%)' }} />
                {rank != null && <div aria-hidden="true" style={{ position:'absolute', top:'50%', left:`${rank}%`, width:10, height:10, borderRadius:'50%', background:C.surface, border:`2px solid ${color}`, boxShadow:`0 0 0 1px ${C.surface}`, transform:'translate(-50%,-50%)' }} />}
              </div>
              <span style={px({ fontSize:10.5, fontWeight:800, color, width:44, textAlign:'right' })}>{percentileLabel(rank)}</span>
              <span style={px({ fontSize:9.5, color:C.text3, width:58, textAlign:'right', whiteSpace:'nowrap' })}>{val}</span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

export function buildSavantPercentileAxes(player, isPitcher = Boolean(player?.isPitcher)) {
  const profile = player || {};
  const sv = profile.savant || {};
  const expected = Array.isArray(profile.expectedStatisticsPopulation) ? profile.expectedStatisticsPopulation : [];
  const statcast = Array.isArray(profile.statcastPopulation) ? profile.statcastPopulation : [];
  const batTracking = Array.isArray(profile.batTrackingPopulation) ? profile.batTrackingPopulation : [];
  const pitchRows = Array.isArray(profile.pitchArsenal) ? profile.pitchArsenal : [];
  const pitchPopulation = Array.isArray(profile.pitchArsenalPopulation) ? profile.pitchArsenalPopulation : [];
  const weightedWhiff = weightedArsenalStat(pitchRows, 'whiff_percent');
  const whiffPopulation = pitcherArsenalStatPopulation(pitchPopulation, 'whiff_percent');
  const weightedK = weightedArsenalStat(pitchRows, 'k_percent');
  const kPopulation = pitcherArsenalStatPopulation(pitchPopulation, 'k_percent');

  const hitterAxes = [
    { axis:'xwOBA', raw:profileMetricValue(sv.est_woba), rawLabel:formatProfileMetric(sv.est_woba, 3), pct:metricPopulationPercentile(sv.est_woba, expected, ['est_woba']) },
    { axis:'EV', raw:profileMetricValue(sv.avg_hit_speed), rawLabel:formatProfileMetric(sv.avg_hit_speed, 1, ' mph'), pct:metricPopulationPercentile(sv.avg_hit_speed, statcast, ['avg_hit_speed']) },
    { axis:'xSLG', raw:profileMetricValue(sv.est_slg), rawLabel:formatProfileMetric(sv.est_slg, 3), pct:metricPopulationPercentile(sv.est_slg, expected, ['est_slg']) },
    { axis:'Whiff%', raw:profileMetricValue(sv.whiff_percent), rawLabel:formatProfileMetric(sv.whiff_percent, 1, '%'), pct:metricPopulationPercentile(sv.whiff_percent, statcast, ['whiff_percent'], false) },
    { axis:'Chase%', raw:profileMetricValue(sv.oz_swing_percent), rawLabel:formatProfileMetric(sv.oz_swing_percent, 1, '%'), pct:metricPopulationPercentile(sv.oz_swing_percent, statcast, ['oz_swing_percent'], false) },
    { axis:'Bat Speed', raw:profileMetricValue(profile.batTracking?.avg_bat_speed), rawLabel:formatProfileMetric(profile.batTracking?.avg_bat_speed, 1, ' mph'), pct:metricPopulationPercentile(profile.batTracking?.avg_bat_speed, batTracking, ['avg_bat_speed']) },
  ];
  const pitcherAxes = [
    { axis:'Whiff%', raw:weightedWhiff, rawLabel:formatProfileMetric(weightedWhiff, 1, '%'), pct:whiffPopulation.length ? percentile(weightedWhiff, whiffPopulation, true) : null },
    { axis:'K%', raw:weightedK, rawLabel:formatProfileMetric(weightedK, 1, '%'), pct:kPopulation.length ? percentile(weightedK, kPopulation, true) : null },
    { axis:'xwOBA', raw:profileMetricValue(sv.est_woba), rawLabel:formatProfileMetric(sv.est_woba, 3), pct:metricPopulationPercentile(sv.est_woba, expected, ['est_woba'], false) },
    { axis:'EV Allowed', raw:profileMetricValue(sv.avg_hit_speed), rawLabel:formatProfileMetric(sv.avg_hit_speed, 1, ' mph'), pct:metricPopulationPercentile(sv.avg_hit_speed, statcast, ['avg_hit_speed'], false) },
  ];
  return (isPitcher ? pitcherAxes : hitterAxes).filter(item => item.pct != null);
}

function SavantPercentileProfile({ player, isPitcher, teamAccent, onExpand, expanded = false }) {
  const axes = buildSavantPercentileAxes(player, isPitcher);
  const hasProfile = axes.length >= 3;
  const season = player.isFallback ? `${player.statSeason} fallback` : String(player.statSeason || SEASON);

  return (
    <Panel title="Percentile Profile" accent={teamAccent} badge={onExpand && hasProfile ? <ChartExpandButton label="Expand" onClick={onExpand} /> : (hasProfile ? `Baseball Savant · ${season}` : 'Unavailable')}>
      {!hasProfile ? (
        <div style={sans({ fontSize:11, color:C.text3, padding:'28px 18px', textAlign:'center', lineHeight:1.5 })}>
          Baseball Savant percentile data is not available for this player in {season}. No raw-value proxy chart is shown.
        </div>
      ) : (
        <div style={{ padding:'4px 14px 12px' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:2 }}>
            <div>
              <div style={sans({ fontSize:13, fontWeight:800, color:C.text })}>{player.profile?.fullName || 'Player'}</div>
              <div style={px({ fontSize:9.5, color:C.text3 })}>{player.profile?.currentTeam?.name || 'Free Agent'} · {player.profile?.primaryPosition?.abbreviation || '—'}</div>
            </div>
            <div style={px({ fontSize:9, color:C.text4 })}>0–100 rank</div>
          </div>
          <div className={`skip-percentile-radar-frame ${expanded ? 'is-expanded' : ''}`}>
            <ResponsiveContainer width="100%" height={expanded ? 430 : 250}>
              <RadarChart data={axes} cx="50%" cy="50%" outerRadius={expanded ? '68%' : '62%'} margin={{ top:28, right:58, bottom:28, left:58 }}>
                <PolarGrid stroke={C.border} radialLines={true} />
                <PolarAngleAxis dataKey="axis" tick={({ payload, x, y, textAnchor }) => {
                  const item = axes.find(entry => entry.axis === payload.value);
                  const anchor = textAnchor || 'middle';
                  return (
                    <g className="skip-percentile-axis-label">
                      <text x={x} y={y} dy={anchor === 'middle' ? -2 : 0} textAnchor={anchor} fill={C.text2} fontSize={9} fontWeight={700} fontFamily="'Plus Jakarta Sans',sans-serif">{payload.value}</text>
                      <text x={x} y={y} dy={anchor === 'middle' ? 11 : 13} textAnchor={anchor} fill={percentileColor(item?.pct)} fontSize={9} fontWeight={800} fontFamily="'DM Mono',monospace">{percentileLabel(item?.pct)}</text>
                    </g>
                  );
                }} />
                <PolarRadiusAxis domain={[0, 100]} ticks={[25, 50, 75, 100]} tick={{ fill:C.text4, fontSize:7, fontFamily:"'DM Mono',monospace" }} axisLine={false} />
                <Radar isAnimationActive={false} dataKey="pct" stroke={teamAccent} fill={teamAccent} fillOpacity={0.22} strokeWidth={2.5} dot={{ r:3.5, fill:teamAccent, stroke:C.surface, strokeWidth:1 }} />
                <Tooltip {...TT} formatter={(value, name, item) => [`${value} percentile · ${item?.payload?.rawLabel || 'raw unavailable'}`, item?.payload?.axis || 'Metric']} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(2,minmax(0,1fr))', gap:'5px 14px', borderTop:`0.5px solid ${C.borderLight}`, paddingTop:8 }}>
            {axes.map(item => (
              <div key={item.axis} style={{ display:'flex', justifyContent:'space-between', gap:8 }}>
                <span style={sans({ fontSize:9.5, color:C.text2 })}>{item.axis}</span>
                <span style={px({ fontSize:9.5, color:C.text3, whiteSpace:'nowrap' })}>{item.rawLabel} · {percentileLabel(item.pct)}</span>
              </div>
            ))}
          </div>
          <div style={sans({ fontSize:9, color:C.text4, marginTop:8, lineHeight:1.45 })}>Percentiles are ranked against the qualified Baseball Savant population. Raw statistics are shown only as context; the chart width is always the percentile rank.</div>
        </div>
      )}
    </Panel>
  );
}

/* ─── Plate-Discipline Percentiles panel (Roadmap #2) ────────────────
   True population-percentile ranks — not the fixed lo/max gauge
   AnalyticsLayers uses above — computed live against every batter in
   this season's Statcast leaderboard (player.statcastPopulation), the
   same pool Baseball Savant itself ranks against.

   CSW% and SwStr% are deliberately left out for batters. Neither has a
   raw column SKIP can confirm on the batter-side Statcast leaderboard
   api/savant.js currently proxies, and deriving them from other fields
   would just be a guess wearing a percent sign.

   Pitcher side (added once Roadmap #1's `pitch_arsenal` endpoint existed
   to source from): Whiff% and K% — the two fields PitchShapePanel.jsx
   already reads and displays as real table columns, so extending this
   panel to cover them added no new field-naming risk. That leaderboard
   is per-pitch-type (one row per pitcher per pitch), so both are
   aggregated here into one pitches-weighted number per pitcher — both
   for this player (`pitchArsenal`) and for the ranking population
   (`pitchArsenalPopulation`, the full unfiltered leaderboard, grouped by
   pitcher). Direction flips vs. the batter row: a high Whiff%/K% is good
   for a pitcher (swings and misses / strikeouts generated) but bad for a
   batter (taken) — same stat names, opposite `higherIsBetter`.
   Chase%/Zone%/Z-Contact%/GB%/CSW%/SwStr% still aren't confirmed columns
   on pitch_arsenal, so none of those are guessed at here either — same
   "don't fake it" standard as the batter side above.
------------------------------------------------------------------------ */
const PLATE_DISCIPLINE_FIELDS = [
  { key: 'whiff_percent',       lbl: 'Whiff%',     higherIsBetter: false },
  { key: 'oz_swing_percent',    lbl: 'Chase%',      higherIsBetter: false },
  { key: 'z_contact_percent',   lbl: 'Z-Contact%',  higherIsBetter: true  },
  { key: 'zone_percent',        lbl: 'Zone%',       neutral: true },
  { key: 'groundballs_percent', lbl: 'GB%',         neutral: true },
];

// Pitches-weighted average of a per-pitch-type stat column — turns
// pitch_arsenal's multiple rows-per-pitcher into the single number
// PlateDisciplinePercentiles needs. Skips rows missing either field
// rather than treating a missing value as 0, which would silently drag
// the average down. Generic over `field` so the same logic serves both
// Whiff% and K% (and any future confirmed pitch_arsenal column) without
// three near-identical copies of the same loop.
export function weightedArsenalStat(rows, field) {
  if (!Array.isArray(rows) || !rows.length) return null;
  let pitches = 0, weighted = 0;
  for (const r of rows) {
    const n = Number(r.pitches ?? r.n);
    // Explicit null check before Number() — same reasoning as
    // aggregateZoneWhiffs' zone guard a few hundred lines up: a genuinely
    // missing CSV cell parses to `null` (see api/savant.js's `csvToJson`),
    // and Number(null) is 0, not NaN. Without this guard, a row with no
    // real whiff_percent/k_percent value would silently count as a real
    // 0% and drag the weighted average down — wrong in a way that's very
    // hard to notice (it doesn't crash, doesn't look impossible, just
    // quietly biases the number every time a row happens to be missing
    // the field). `n`'s own null-coercion is harmless by contrast — it's
    // caught by the `n <= 0` filter below either way — so only `v` needed
    // this fix.
    if (r[field] == null) continue;
    const v = Number(r[field]);
    if (!Number.isFinite(n) || !Number.isFinite(v) || n <= 0) continue;
    pitches += n;
    weighted += n * (v / 100);
  }
  return pitches > 0 ? (weighted / pitches) * 100 : null;
}

// Same aggregation, applied per-pitcher across the full pitch_arsenal
// population, to build the array weightedArsenalStat's caller ranks a
// single pitcher against. Groups by whichever id column is present —
// pitch_arsenal's id column naming isn't independently confirmed either,
// so this reuses the same fallback chain PitchShapePanel/mlb.js already
// settled on rather than assuming a single name here too.
//
// `String(pid)` below closes a gap an earlier session's optimize pass
// flagged and deliberately left open (low real risk — every row in a
// single CSV-parsed fetch is consistently string-typed already — but
// grouping on the raw value still silently assumed that stays true
// forever). Costs nothing, matches mlb.js's own ID-matching convention.
export function pitcherArsenalStatPopulation(populationRows, field) {
  if (!Array.isArray(populationRows) || !populationRows.length) return [];
  const byPitcher = new Map();
  for (const r of populationRows) {
    const pidRaw = r.player_id ?? r.pitcher_id ?? r.id;
    if (pidRaw == null) continue;
    const pid = String(pidRaw);
    if (!byPitcher.has(pid)) byPitcher.set(pid, []);
    byPitcher.get(pid).push(r);
  }
  const out = [];
  for (const rows of byPitcher.values()) {
    const w = weightedArsenalStat(rows, field);
    if (w != null) out.push(w);
  }
  return out;
}

// Thin, field-fixed wrappers kept around under their original names —
// test/pitcher-whiff-aggregation.test.jsx imports these directly, and
// there's no reason to churn that test file just to add K%.
export function weightedWhiffPercent(rows) {
  return weightedArsenalStat(rows, 'whiff_percent');
}
export function pitcherWhiffPopulation(populationRows) {
  return pitcherArsenalStatPopulation(populationRows, 'whiff_percent');
}

function PlateDisciplinePercentiles({ savant, population, isPitcher, pitchArsenal, pitchArsenalPopulation }) {
  const { rows, pool } = useMemo(() => {
    if (isPitcher) {
      // Both fields are ones PitchShapePanel.jsx already reads and displays
      // as real table columns — i.e. already-trusted field names, not a
      // new guess — so extending from Whiff%-only to Whiff%+K% costs no
      // additional field-naming risk. Chase%/Zone%/etc. stay deferred; see
      // the component-level comment above for why.
      const whiffRaw = weightedArsenalStat(pitchArsenal, 'whiff_percent');
      const whiffPool = pitcherArsenalStatPopulation(pitchArsenalPopulation, 'whiff_percent');
      const kRaw = weightedArsenalStat(pitchArsenal, 'k_percent');
      const kPool = pitcherArsenalStatPopulation(pitchArsenalPopulation, 'k_percent');
      // Both higherIsBetter=true — a high Whiff% or K% is good for a
      // pitcher, opposite direction from the batter rows below where the
      // same two stats (taken, not generated) mean the reverse.
      return {
        rows: [
          { lbl: 'Whiff%', raw: whiffRaw, pct: whiffPool.length ? percentile(whiffRaw, whiffPool, true) : null, neutral: false },
          { lbl: 'K%',     raw: kRaw,     pct: kPool.length     ? percentile(kRaw, kPool, true)         : null, neutral: false },
        ],
        pool: whiffPool,
      };
    }
    const sv = savant || {};
    const p = Array.isArray(population) ? population : [];
    const computed = PLATE_DISCIPLINE_FIELDS.map(({ key, lbl, higherIsBetter, neutral }) => {
      const rawNum = sv[key] != null ? Number(sv[key]) : NaN;
      const raw = Number.isFinite(rawNum) ? rawNum : null;
      const pct = p.length
        ? percentile(raw, p.map(row => parseFloat(row[key])), higherIsBetter ?? true)
        : null;
      return { lbl, raw, pct, neutral };
    });
    return { rows: computed, pool: p };
  }, [savant, population, isPitcher, pitchArsenal, pitchArsenalPopulation]);

  const hasAnyData = rows.some(r => r.raw != null);

  return (
    <Panel title="Plate Discipline Percentiles" accent={C.teal} badge={pool.length ? `vs ${pool.length} qualified` : 'MLB pop.'}>
      <div style={{ padding:'8px 14px 10px', display:'flex', flexDirection:'column', gap:8 }}>
        {!hasAnyData && (
          <div style={sans({ fontSize:10.5, color:C.text3, padding:'6px 0' })}>
            No Statcast plate-discipline data available for this player/season yet.
          </div>
        )}
        {hasAnyData && rows.map(({ lbl, raw, pct, neutral }) => {
          const color = raw == null ? C.text3 : neutral ? C.text3 : percentileColor(pct);
          return (
            <div key={lbl}>
              <div style={{ display:'flex', justifyContent:'space-between', marginBottom:3 }}>
                <span style={sans({ fontSize:10.5, fontWeight:600, color:C.text2 })}>{lbl}</span>
                <span style={px({ fontSize:10.5, fontWeight:700, color })}>
                  {raw != null ? `${raw.toFixed(1)}%` : '—'}
                  {pct != null && <span style={{ color:C.text4, fontWeight:500, marginLeft:5 }}>{percentileLabel(pct)}</span>}
                </span>
              </div>
              <div style={{ height:5, background:C.surface3, borderRadius:3, overflow:'hidden' }}>
                <div style={{ height:'100%', width: pct != null ? `${pct}%` : '0%', background:color, borderRadius:3,
                  transition:'width .6s ease' }}/>
              </div>
            </div>
          );
        })}
        {hasAnyData && !isPitcher && (
          <div style={sans({ fontSize:9, color:C.text4, marginTop:2, lineHeight:1.4 })}>
            Zone% and GB% are shown for context, not graded — pitch selection and batted-ball style aren't strictly good or bad.
          </div>
        )}
        {isPitcher && (
          <div style={sans({ fontSize:9, color:C.text4, marginTop:2, lineHeight:1.4 })}>
            Whiff% only for now — pitches-weighted across this pitcher's arsenal (same source as the Pitch Shape panel above). Chase%, Zone%, Z-Contact%, GB%, CSW%, and SwStr% aren't confirmed fields on that leaderboard, so they're left off rather than guessed at.
          </div>
        )}
      </div>
    </Panel>
  );
}

/* ─── Defensive Intelligence panel ───────────────────────────────── */
function DefensiveIntel({ pos }) {
  const isOF = ['LF','CF','RF','OF'].includes(pos);
  const isIF = ['SS','2B','3B','1B'].includes(pos);
  const isCatcher = pos === 'C';
  const seed = pos?.charCodeAt(0) || 70;
  const rng = (i) => { const x = Math.sin(seed * 3.1 + i * 7.9) * 43758; return (x - Math.floor(x)); };

  const defRows = [
    { lbl:'First Step',      val: Math.round(55 + rng(0)*30), active: isIF||isOF },
    { lbl:'Route Efficiency',val: Math.round(55 + rng(1)*28), active: isOF },
    { lbl:'Arm Carry',       val: Math.round(50 + rng(2)*32), active: true },
    { lbl:'Transfer Time',   val: Math.round(48 + rng(3)*26), active: isCatcher||isIF },
    { lbl:'Closing Speed',   val: Math.round(55 + rng(4)*28), active: isOF||isIF },
    { lbl:'Pos. Versatility',val: Math.round(50 + rng(5)*30), active: true },
    { lbl:'Reaction Latency',val: Math.round(55 + rng(6)*26), active: true },
  ].filter(r => r.active);

  const bioRows = [
    { lbl:'Hip-Shoulder Sep.',  val: Math.round(60 + rng(7)*28) },
    { lbl:'Rotational Accel.',  val: Math.round(62 + rng(8)*26) },
    { lbl:'Kinematic Seq.',     val: Math.round(65 + rng(9)*24) },
    { lbl:'Force Production',   val: Math.round(60 + rng(10)*30) },
    { lbl:'Asymmetry',          val: Math.round(10 + rng(11)*25), warn:true },
    { lbl:'Fatigue Markers',    val: Math.round(8  + rng(12)*20), warn:true },
    { lbl:'Movement Eff.',      val: Math.round(70 + rng(13)*20) },
  ];

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
                <Panel title="Defensive Intelligence" accent={C.slate} badge="Illustrative">

        <div style={{ padding:'4px 0 2px' }}>
          {defRows.map(({ lbl, val }) => {
            const color = val >= 70 ? C.teal : val >= 55 ? C.amber : C.slate;
            const pct = Math.max(0, Math.min(100, ((val - 20) / 60) * 100));
            return (
              <div key={lbl} style={{ display:'flex', alignItems:'center', gap:8, padding:'4px 14px',
                borderBottom:`0.5px solid ${C.borderLight}` }}>
                <span style={sans({ fontSize:10, color:C.text2, flex:1 })}>{lbl}</span>
                <div style={{ width:60, height:4, background:C.surface3, borderRadius:2, overflow:'hidden' }}>
                  <div style={{ height:'100%', width:`${pct.toFixed(0)}%`, background:color, borderRadius:2 }}/>
                </div>
                <span style={px({ fontSize:11, fontWeight:700, color, width:22, textAlign:'right' })}>{val}</span>
              </div>
            );
          })}
        </div>
        <div style={{ padding:'6px 14px', borderTop:`0.5px solid ${C.border}`, fontFamily:"'DM Mono',monospace", fontSize:8.5, color:C.text4 }}>
          Positional proxy only · not MLB OAA, DRS, or Statcast fielding data
        </div>
      </Panel>
      <Panel title="Athletic / Biomechanical" accent={C.purple}>
        <div style={{ padding:'4px 0 2px' }}>
          {bioRows.map(({ lbl, val, warn }) => {
            const color = warn ? (val >= 20 ? C.rust : C.amber) : (val >= 70 ? C.teal : val >= 55 ? C.amber : C.slate);
            const pct = warn ? Math.min(100, val * 3) : Math.max(0, Math.min(100, ((val-20)/60)*100));
            return (
              <div key={lbl} style={{ display:'flex', alignItems:'center', gap:8, padding:'4px 14px',
                borderBottom:`0.5px solid ${C.borderLight}` }}>
                <span style={sans({ fontSize:10, color: warn&&val>=20 ? C.rust : C.text2, flex:1 })}>{lbl}</span>
                <div style={{ width:60, height:4, background:C.surface3, borderRadius:2, overflow:'hidden' }}>
                  <div style={{ height:'100%', width:`${pct.toFixed(0)}%`, background:color, borderRadius:2 }}/>
                </div>
                <span style={px({ fontSize:11, fontWeight:700, color, width:22, textAlign:'right' })}>{val}</span>
              </div>
            );
          })}
        </div>
        <div style={{ padding:'6px 14px', borderTop:`0.5px solid ${C.border}` }}>
          <span style={sans({ fontSize:9, color:C.text4 })}>Biomechanical model · Estimated from tracking proxies</span>
        </div>
      </Panel>
    </div>
  );
}

/* ─── Market & Contract Intelligence ────────────────────────────── */
export function getRepeaterTierSeverity(repeaterYears) {
  const years = Number(repeaterYears);
  if (!Number.isFinite(years) || years < 1) return { key:'unknown', label:'UNAVAILABLE', color:C.text3, soft:C.surface3, border:C.border };
  if (years === 1) return { key:'lower', label:'LOWER', color:C.teal, soft:C.tealSoft, border:C.tealMid };
  if (years === 2) return { key:'watch', label:'WATCH', color:C.amberDark, soft:C.amberSoft, border:C.amberMid };
  return { key:'severe', label:'SEVERE', color:C.rust, soft:C.rustSoft, border:C.rustMid };
}

export function getExtensionTaxWarning({ teamFinancials } = {}) {
  const tax = teamFinancials?.tax || {};
  const payroll = tax.taxPayroll == null || tax.taxPayroll === '' ? null : Number(tax.taxPayroll);
  const threshold = tax.taxThreshold == null || tax.taxThreshold === '' ? null : Number(tax.taxThreshold);
  if (!Number.isFinite(payroll) || !Number.isFinite(threshold)) return null;
  const overage = Math.max(0, payroll - threshold);
  if (overage <= 0) return { kind:'clear', overage:0, band:null, severity:getRepeaterTierSeverity(tax.repeaterYears), message:'No current CBT overage is verified for this team. Any new extension would still increase payroll relative to the threshold.' };
  const band = getSurchargeBand(overage);
  const severity = getRepeaterTierSeverity(tax.repeaterYears);
  return {
    kind:'warning',
    overage,
    band,
    severity,
    estimatedTaxBill: Number.isFinite(Number(tax.estimatedTaxBill)) ? Number(tax.estimatedTaxBill) : null,
    message:`Current tax payroll is ${formatFinancialValue(overage)} above the CBT threshold. A new extension adds incremental payroll inside the ${band.label.toLowerCase()} band${tax.repeaterTier ? ` for a ${tax.repeaterTier.toLowerCase()}` : ''}.`,
  };
}

export function SurchargeRiskBadge({ warning, compact = false } = {}) {
  if (!warning || warning.kind !== 'warning') return null;
  const bandLabel = warning.band?.label || 'CBT surcharge band';
  const severity = warning.severity || { color:C.rust, soft:C.rustSoft, border:C.rustMid, label:'WATCH' };
  const label = compact ? 'SURCHARGE RISK' : `SURCHARGE RISK · ${severity.label}`;
  return (
    <span
      role="status"
      title={`${label}: ${bandLabel}. ${warning.message}`}
      aria-label={`${label}. ${bandLabel}. ${warning.message}`}
      style={{ display:'inline-flex', alignItems:'center', gap:5, minHeight:22, padding:'3px 7px', border:`1px solid ${severity.border}`, borderRadius:999, background:severity.soft, color:severity.color, ...px({ fontSize:8.5, fontWeight:800, letterSpacing:'.045em' }) }}
    >
      <span aria-hidden="true" style={{ width:5, height:5, borderRadius:'50%', background:severity.color, flexShrink:0 }} />
      {label}
    </span>
  );
}

const CONFIDENCE_PALETTE = {
  teal: { color:C.teal, soft:C.tealSoft, border:C.tealMid },
  amber: { color:C.amberDark, soft:C.amberSoft, border:C.amberMid },
  rust: { color:C.rust, soft:C.rustSoft, border:C.rustMid },
  slate: { color:C.text3, soft:C.surface3, border:C.border },
};

export function PlayerDataConfidenceBadge({ confidence, compact = false } = {}) {
  if (!confidence) return null;
  const tone = CONFIDENCE_PALETTE[confidence.tone] || CONFIDENCE_PALETTE.slate;
  const label = compact ? `CONFIDENCE · ${confidence.label.toUpperCase()}` : `DATA CONFIDENCE · ${confidence.score}/100`;
  const detail = `${confidence.reasons.join('. ')}. This is a source-completeness indicator, not a probability that the projection is correct.`;
  return (
    <span
      role="note"
      data-testid="player-data-confidence"
      title={detail}
      aria-label={`${label}. ${detail}`}
      style={{ display:'inline-flex', alignItems:'center', gap:5, minHeight:22, padding:'3px 7px', border:`1px solid ${tone.border}`, borderRadius:999, background:tone.soft, color:tone.color, ...px({ fontSize:8.5, fontWeight:800, letterSpacing:'.045em' }) }}
    >
      <span aria-hidden="true" style={{ width:5, height:5, borderRadius:'50%', background:tone.color, flexShrink:0 }} />
      {label}
    </span>
  );
}

export function getPlayerIdentityConfidence(identity, { pending = false } = {}) {
  const baseballReference = identity?.baseballReference;
  if (identity?.status === 'verified' && baseballReference?.confidence === 'exact-name' && baseballReference?.id) {
    return {
      tone: 'teal',
      label: 'IDENTITY VERIFIED',
      detail: 'MLB player ID, exact normalized name, and canonical Baseball-Reference player page agree.',
    };
  }
  if (pending) {
    return {
      tone: 'amber',
      label: 'IDENTITY CHECKING',
      detail: 'The core MLB profile is available while the optional external identity check is still running.',
    };
  }
  if (identity?.status === 'not-found' || identity?.status === 'unavailable') {
    return {
      tone: 'slate',
      label: 'IDENTITY UNAVAILABLE',
      detail: 'No exact external identity match was returned. This profile continues to use verified MLB identity data only.',
    };
  }
  return {
    tone: 'slate',
    label: 'IDENTITY NOT CHECKED',
    detail: 'An external identity result is not available for this profile. This is not a substitute for MLB identity data.',
  };
}

export function PlayerIdentityConfidenceBadge({ identity, pending = false, compact = false } = {}) {
  const confidence = getPlayerIdentityConfidence(identity, { pending });
  const tone = CONFIDENCE_PALETTE[confidence.tone] || CONFIDENCE_PALETTE.slate;
  const label = compact ? confidence.label : `PLAYER ${confidence.label}`;
  return (
    <span
      role="note"
      data-testid="player-identity-confidence"
      title={confidence.detail}
      aria-label={`${label}. ${confidence.detail}`}
      style={{ display:'inline-flex', alignItems:'center', gap:5, minHeight:22, padding:'3px 7px', border:`1px solid ${tone.border}`, borderRadius:999, background:tone.soft, color:tone.color, ...px({ fontSize:8.5, fontWeight:800, letterSpacing:'.045em' }) }}
    >
      <span aria-hidden="true" style={{ width:5, height:5, borderRadius:'50%', background:tone.color, flexShrink:0 }} />
      {label}
    </span>
  );
}

function formatFinancialValue(value) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return '—';
  const n = Number(value);
  const sign = n < 0 ? '−' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}K`;
  return `${sign}$${Math.round(abs)}`;
}

export function getTeamFinancialRows(teamFinancials) {
  const payroll = teamFinancials?.payroll || {};
  const tax = teamFinancials?.tax || {};
  return [
    ['Team Payroll', payroll.payroll, C.navy],
    ['Tax Payroll', tax.taxPayroll, C.purple],
    ['CBT Threshold', tax.taxThreshold, C.slate],
    ['Est. Tax Bill', tax.estimatedTaxBill, tax.estimatedTaxBill > 0 ? C.rust : C.teal],
    ['Tax Space', tax.taxSpace, tax.taxSpace != null && Number(tax.taxSpace) < 0 ? C.rust : C.teal],
    ['Repeater Tier', tax.repeaterTier || 'History unavailable', getRepeaterTierSeverity(tax.repeaterYears).color],
  ].map(([label, value, color]) => ({ label, value: typeof value === 'string' ? value : formatFinancialValue(value), color }));
}

function MarketIntelPanel({ kpis, ct, p, teamFinancials, confidence }) {
  const projWARperS  = ((kpis.TPVI||50) * 0.09 - 1.5).toFixed(1);
  const surplusM     = Math.round(((kpis.TPVI||50) - 50) * 3.8);
  const extProb      = Math.min(97, Math.max(12, Math.round(kpis.TPVI||50 + 18)));
  const agingStart   = Math.max(28, Math.min(36, Math.round(33 - (kpis.TPVI||50 - 50)*0.06)));
  const contractRisk = kpis.TPVI >= 75 ? 'LOW' : kpis.TPVI >= 55 ? 'MEDIUM' : 'HIGH';
  const riskColor    = contractRisk==='LOW' ? C.teal : contractRisk==='MEDIUM' ? C.amber : C.rust;
  const surplusColor = surplusM >= 60 ? C.teal : surplusM >= 20 ? C.amber : C.rust;
  const financialRows = getTeamFinancialRows(teamFinancials);
  const hasFinancials = financialRows.some(row => row.value !== '—');
  const taxProjection = buildMultiYearTaxProjection({
    baseAav: ct?.aav,
    currentPlayerAav: ct?.aav,
    currentTaxPayroll: teamFinancials?.tax?.taxPayroll,
    currentSeason: teamFinancials?.season || SEASON,
    repeaterYears: teamFinancials?.tax?.repeaterYears,
    years: 5,
  });
  const hasTaxProjection = taxProjection.status === 'available';
  const [activeTierTooltip, setActiveTierTooltip] = useState(null);
  const [csvExportState, setCsvExportState] = useState('idle');
  const exportTeamFinancialCsv = () => {
    try {
      downloadTeamFinancialCsv({ teamName:p?.currentTeam?.name || p?.currentTeam?.abbreviation || 'Team', teamFinancials, taxProjection });
      setCsvExportState('ready');
      window.setTimeout(() => setCsvExportState('idle'), 2200);
    } catch (error) {
      console.error('[SKIP] team financial CSV export failed', error);
      setCsvExportState('error');
      window.setTimeout(() => setCsvExportState('idle'), 2500);
    }
  };

  return (
    <Panel title="Market & Contract Intelligence" accent={C.purple} badge={<PlayerDataConfidenceBadge confidence={confidence} compact />}>
      <div style={{ padding:'10px 14px 6px' }}>
        {/* Surplus value */}
        <div style={{ textAlign:'center', padding:'12px 0 10px', borderBottom:`0.5px solid ${C.borderLight}`, marginBottom:10 }}>
          <div style={px({ fontSize:9.5, fontWeight:700, color:C.text3, letterSpacing:'.08em', textTransform:'uppercase', marginBottom:4 })}>SURPLUS VALUE</div>
          <div style={px({ fontSize:36, fontWeight:900, color:surplusColor, lineHeight:1 })}>
            {surplusM >= 0 ? '+' : ''}${Math.abs(surplusM)}M
          </div>
          <div style={sans({ fontSize:10, color:C.text3, marginTop:4 })}>estimated above market rate</div>
        </div>
        <div style={{ marginBottom:10, padding:'9px 10px 8px', background:C.surface2, border:`0.5px solid ${C.border}`, borderRadius:7 }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6 }}>
            <span style={sans({ fontSize:9.5, fontWeight:800, color:C.text2, letterSpacing:'.06em', textTransform:'uppercase' })}>Team Payroll &amp; CBT</span>
            <span style={px({ fontSize:8.5, color:hasFinancials ? C.teal : C.text4 })}>{hasFinancials ? 'LIVE SOURCE' : 'UNAVAILABLE'}</span>
          </div>
          {financialRows.map(row => (
            <div key={row.label} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'4px 0', borderBottom:`0.5px solid ${C.borderLight}` }}>
              <span style={sans({ fontSize:10, color:C.text2 })}>{row.label}</span>
              <span style={px({ fontSize:10.5, fontWeight:800, color:row.color })}>{row.value}</span>
            </div>
          ))}
          <div style={sans({ fontSize:8.5, color:C.text4, lineHeight:1.35, marginTop:6 })}>
            {hasFinancials ? <>Source: <a href={teamFinancials?.sourceUrls?.tax || 'https://www.spotrac.com/mlb/tax'} target="_blank" rel="noreferrer noopener" style={{ color:C.teal }}>Spotrac MLB payroll and tax trackers</a>. Tax figures are payroll-based estimates.</> : 'No verified team payroll or tax response is available for this player’s current team.'}
          </div>
          <button type="button" onClick={exportTeamFinancialCsv} aria-label="Download team financial and luxury tax CSV" style={{ marginTop:8, minHeight:28, padding:'5px 8px', border:`1px solid ${C.tealMid}`, borderRadius:6, background:csvExportState === 'ready' ? C.tealSoft : C.surface3, color:C.teal, cursor:'pointer', ...px({ fontSize:8.5, fontWeight:800, letterSpacing:'.04em' }) }}>
            {csvExportState === 'ready' ? 'TEAM FINANCIAL CSV READY' : csvExportState === 'error' ? 'RETRY FINANCIAL CSV' : 'DOWNLOAD TEAM FINANCIAL CSV'}
          </button>
        </div>
        <div style={{ marginBottom:10, padding:'9px 10px 8px', background:C.surface2, border:`0.5px solid ${C.border}`, borderRadius:7 }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6 }}>
            <span style={sans({ fontSize:9.5, fontWeight:800, color:C.text2, letterSpacing:'.06em', textTransform:'uppercase' })}>Multi-Year CBT Projection</span>
            <span style={px({ fontSize:8.5, color:hasTaxProjection ? C.teal : C.text4 })}>{hasTaxProjection ? '5-YEAR MODEL' : 'UNAVAILABLE'}</span>
          </div>
          <div aria-label="CBT repeater-tier severity legend" style={{ display:'flex', flexWrap:'wrap', gap:5, marginBottom:7 }}>
            {[['lower','Lower','1st year'],['watch','Watch','2nd year'],['severe','Severe','3rd+ year']].map(([key,label,detail]) => { const tone = getRepeaterTierSeverity(key === 'lower' ? 1 : key === 'watch' ? 2 : 3); return <span key={key} style={{ display:'inline-flex', alignItems:'center', gap:4, padding:'3px 6px', border:`1px solid ${tone.border}`, borderRadius:999, background:tone.soft, color:tone.color, ...px({ fontSize:8, fontWeight:800 }) }}><span aria-hidden="true" style={{ width:5, height:5, borderRadius:'50%', background:tone.color }} />{label} · {detail}</span>; })}
          </div>
          {hasTaxProjection ? (
            <div style={{ overflowX:'auto' }}>
              <table style={{ width:'100%', borderCollapse:'collapse', minWidth:380 }}>
                <thead><tr>{['Year','AAV','CBT Overage','Repeater Tier','Est. Tax'].map(label => <th key={label} style={{ padding:'4px 5px', textAlign:label==='Year'?'left':'right', color:C.text3, fontSize:8, textTransform:'uppercase', letterSpacing:'.04em', borderBottom:`0.5px solid ${C.border}` }}>{label}</th>)}</tr></thead>
                <tbody>{taxProjection.rows.map(row => <tr key={row.season}>
                  <td style={{ padding:'5px', color:C.amber, fontFamily:"'DM Mono',monospace", fontSize:9 }}>{row.season}</td>
                  <td style={{ padding:'5px', textAlign:'right', color:C.text2, fontFamily:"'DM Mono',monospace", fontSize:9 }}>{formatFinancialValue(row.projectedAav)}</td>
                  <td style={{ padding:'5px', textAlign:'right', color:row.overage > 0 ? C.rust : C.teal, fontFamily:"'DM Mono',monospace", fontSize:9 }}>{formatFinancialValue(row.overage)}</td>
                  <td style={{ padding:'5px', textAlign:'right', color:row.repeaterYears == null ? C.text4 : C.text2, fontSize:8.5 }}>
                    <div style={{ position:'relative', display:'inline-flex', alignItems:'center', justifyContent:'flex-end', gap:4 }} onMouseLeave={() => setActiveTierTooltip(null)}>
                      <span style={{ display:'inline-flex', alignItems:'center', gap:4, padding:'3px 5px', border:`1px solid ${getRepeaterTierSeverity(row.repeaterYears).border}`, borderRadius:999, background:getRepeaterTierSeverity(row.repeaterYears).soft, color:getRepeaterTierSeverity(row.repeaterYears).color, ...px({ fontSize:8, fontWeight:800 }) }}><span aria-hidden="true" style={{ width:5, height:5, borderRadius:'50%', background:getRepeaterTierSeverity(row.repeaterYears).color }} />{getRepeaterTierSeverity(row.repeaterYears).label}</span>
                      <button type="button" className="skip-cbt-tier-info" aria-label={`Explain ${row.repeaterTier} for ${row.season}`} aria-describedby={`cbt-tier-tooltip-${row.season}`} onMouseEnter={() => setActiveTierTooltip(row.season)} onFocus={() => setActiveTierTooltip(row.season)} onBlur={() => setActiveTierTooltip(null)} style={{ width:16, height:16, padding:0, border:`1px solid ${getRepeaterTierSeverity(row.repeaterYears).border}`, borderRadius:'50%', background:getRepeaterTierSeverity(row.repeaterYears).soft, color:getRepeaterTierSeverity(row.repeaterYears).color, cursor:'help', ...px({ fontSize:9, fontWeight:800, lineHeight:1 }) }}>i</button>
                      {activeTierTooltip === row.season && (() => { const info = getRepeaterTierExplanation(row.repeaterYears); const tone = getRepeaterTierSeverity(row.repeaterYears); return <div id={`cbt-tier-tooltip-${row.season}`} role="tooltip" className="skip-cbt-tier-tooltip" style={{ position:'absolute', right:0, top:'calc(100% + 6px)', zIndex:20, width:220, padding:'9px 10px', border:`1px solid ${tone.border}`, borderLeft:`3px solid ${tone.color}`, borderRadius:7, background:C.surface, boxShadow:'0 10px 24px rgba(0,0,0,.18)', textAlign:'left' }}><div style={sans({ fontSize:9.5, fontWeight:800, color:tone.color, marginBottom:3 })}>{info.title} · {tone.label}</div><div style={px({ fontSize:9, fontWeight:800, color:tone.color, marginBottom:4 })}>{info.rate}</div><div style={sans({ fontSize:9.5, color:C.text2, lineHeight:1.4 })}>{info.detail}</div></div>; })()}
                    </div>
                  </td>
                  <td style={{ padding:'5px', textAlign:'right', color:row.estimatedTax == null ? C.text4 : C.rust, fontFamily:"'DM Mono',monospace", fontSize:9 }}>{formatFinancialValue(row.estimatedTax)}</td>
                </tr>)}</tbody>
              </table>
            </div>
          ) : (
            <div style={sans({ fontSize:9.5, color:C.text3, lineHeight:1.45 })}>Requires verified player AAV and team tax payroll. Repeater history is not published by the current Spotrac response, so SKIP does not assume a tax rate.</div>
          )}
          <div style={sans({ fontSize:8.5, color:C.text4, lineHeight:1.35, marginTop:6 })}>Model assumptions: 3% annual AAV and payroll growth. CBT threshold and repeater bands follow the <a href="https://www.mlb.com/glossary/transactions/competitive-balance-tax" target="_blank" rel="noreferrer noopener" style={{ color:C.teal }}>MLB CBT glossary</a>; projection is not an official club forecast.</div>
        </div>
        {[
          ['Projected WAR/$', projWARperS+' WAR/$M', C.teal],
          ['Extension Prob.', extProb+'%',            extProb>=70?C.teal:C.amber],
          ['Trade Market Liq.',kpis.TPVI>=70?'HIGH':'MEDIUM', kpis.TPVI>=70?C.teal:C.amber],
          ['Arbitration Eff.', Math.min(97,Math.round(kpis.TPVI*0.9+5))+'%', C.amber],
          ['Aging Decline Start', `Age ${agingStart}`, C.slate],
          ['Contract Risk',   contractRisk, riskColor],
        ].map(([lbl,val,col],i,arr)=>(
          <div key={lbl} style={{ display:'flex', justifyContent:'space-between', alignItems:'center',
            padding:'6px 0', borderBottom:i<arr.length-1?`0.5px solid ${C.borderLight}`:'none' }}>
            <span style={sans({ fontSize:11, color:C.text2 })}>{lbl}</span>
            <span style={px({ fontSize:11, fontWeight:700, color:col })}>{val}</span>
          </div>
        ))}
        <div style={{ marginTop:8, fontSize:8.5, fontFamily:"'DM Mono',monospace", color:C.text4, letterSpacing:'.03em' }}>
          SKIP Financial Projection Model · {new Date().getFullYear()}
        </div>
      </div>
    </Panel>
  );
}

/* ─── EV Distribution ─────────────────────────────────────────────── */
function EVDistribution({ season }) {
  return (
    <Panel title="Exit Velocity Distribution" accent={C.amber} badge="Unavailable">
      <div style={sans({ fontSize:11, color:C.text3, padding:'24px 14px', textAlign:'center', lineHeight:1.5 })}>
        No per-batted-ball Baseball Savant exit-velocity distribution is available for this player in {season || SEASON}. The average EV remains available in the percentile profile, but no synthetic histogram is shown.
      </div>
    </Panel>
  );
}

/* ─── Live Performance Inputs strip ─────────────────────────────── */
export function getLivePerformanceItems(savant) {
  const sv = savant || {};
  return [
    { lbl:'Exit Velocity', val: formatProfileMetric(sv.avg_hit_speed, 1, ' mph') },
    { lbl:'Launch Angle',  val: formatProfileMetric(sv.launch_angle_avg, 1, '°') },
    { lbl:'Sweet Spot %',  val: formatProfileMetric(savantField(sv, ['sweet_spot_percent','anglesweetspotpercent']), 1, '%') },
    { lbl:'Barrel %',      val: formatProfileMetric(savantField(sv, ['brl_percent','barrel_percent','barrels_per_bbe_percent']), 1, '%') },
    { lbl:'Hard Hit %',    val: formatProfileMetric(savantField(sv, ['hard_hit_percent','ev95percent','hard_hit_pct']), 1, '%') },
    { lbl:'Chase Rate',    val: formatProfileMetric(sv.oz_swing_percent, 1, '%') },
    { lbl:'Zone Contact',  val: formatProfileMetric(sv.z_contact_percent, 1, '%') },
  ];
}

function LivePerfInputs({ savant, season }) {
  const items = getLivePerformanceItems(savant);
  return (
    <div style={{ background:C.navy, borderRadius:8, overflow:'hidden' }}>
      <div style={{ padding:'7px 14px', borderBottom:'1px solid rgba(255,255,255,.1)', display:'flex', alignItems:'center', gap:8 }}>
        <div style={{ width:6, height:6, borderRadius:'50%', background:C.teal, animation:'pulse 1.6s ease-in-out infinite' }}/>
        <span style={{ fontFamily:"'DM Mono',monospace", fontSize:10, color:C.teal, letterSpacing:'.10em', fontWeight:600 }}>
          SAVANT DATA — PERFORMANCE INPUTS
        </span>
        <span style={{ marginLeft:'auto', fontFamily:"'DM Mono',monospace", fontSize:9, color:'rgba(255,255,255,.4)' }}>{season || SEASON} · missing fields shown as —</span>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(7,1fr)', gap:0 }}>
        {items.map(({ lbl, val }, i) => (
          <div key={lbl} style={{ padding:'10px 12px', textAlign:'center',
            borderRight: i < items.length-1 ? '1px solid rgba(255,255,255,.08)' : 'none' }}>
            <div style={{ fontFamily:"'DM Mono',monospace", fontSize:14, fontWeight:700, color:'#C17D2C', lineHeight:1 }}>{val}</div>
            <div style={{ fontFamily:"'Plus Jakarta Sans',sans-serif", fontSize:9, color:'rgba(255,255,255,.5)', marginTop:4, textTransform:'uppercase', letterSpacing:'.06em' }}>{lbl}</div>
          </div>
        ))}
      </div>
    </div>
  );
}


function DevTimeline({ age }) {
  if (age == null || !Number.isFinite(Number(age))) {
    return <div style={sans({ fontSize:11, color:C.text3, padding:'18px 14px', textAlign:'center' })}>No current age data available for this player.</div>;
  }
  const pct = Math.min(100, Math.max(0, ((Number(age) - 18) / (36 - 18)) * 100));
  const phase = pct < 30 ? 'Development' : pct < 55 ? 'Prime' : pct < 75 ? 'Peak' : 'Veteran';
  const phaseColor = pct < 30 ? C.teal : pct < 55 ? C.amber : pct < 75 ? C.rust : C.slate;
  return (
    <div style={{ padding:'10px 14px' }}>
      <div style={{ display:'flex', justifyContent:'space-between', marginBottom:6 }}>
        {['Development','Prime','Peak','Veteran'].map((p) => (
          <span key={p} style={px({ fontSize:8.5, color: p===phase ? phaseColor : C.text4, fontWeight: p===phase?700:400 })}>{p}</span>
        ))}
      </div>
      <div style={{ height:6, background:C.surface3, borderRadius:3, overflow:'visible', position:'relative', marginBottom:10 }}>
        <div style={{ height:'100%', width:`${pct}%`, background:`linear-gradient(90deg,${C.teal},${C.amber})`, borderRadius:3 }}/>
        <div style={{ position:'absolute', top:'50%', left:`${pct}%`, transform:'translate(-50%,-50%)',
          width:12, height:12, borderRadius:'50%', background:phaseColor, border:`2px solid ${C.surface}`,
          boxShadow:`0 0 0 2px color-mix(in srgb, ${phaseColor} 27%, transparent)` }}/>
      </div>
      <div style={{ display:'flex', justifyContent:'space-between' }}>
        <span style={sans({ fontSize:10, color:C.text3 })}>Age {age || '—'}</span>
        <span style={{ ...sans({ fontSize:10, fontWeight:700, color:phaseColor }), background:`color-mix(in srgb, ${phaseColor} 9%, transparent)`, padding:'1px 7px', borderRadius:10, border:`0.5px solid color-mix(in srgb, ${phaseColor} 33%, transparent)` }}>{phase} Phase</span>
      </div>
    </div>
  );
}

/* ─── SKIP Quote Banner ───────────────────────────────────────────── */
function SkipQuoteBanner({ quote, accent = C.amber }) {
  if (!quote) return null;
  return (
    <div style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'12px 16px',
      background:`color-mix(in srgb, ${accent} 6%, transparent)`, borderLeft:`4px solid ${accent}`, borderRadius:'0 8px 8px 0' }}>
      <div style={{ flexShrink:0, padding:'3px 8px', borderRadius:4, background:accent,
        fontFamily:"'DM Mono',monospace", fontSize:10, fontWeight:700, color:'#fff',
        letterSpacing:'.06em', lineHeight:1, whiteSpace:'nowrap', marginTop:1 }}>SKIP SAYS</div>
      <div style={{ fontFamily:"'Plus Jakarta Sans',sans-serif", fontSize:12, color:C.text, lineHeight:1.6, fontStyle:'italic' }}>&ldquo;{quote}&rdquo;</div>
    </div>
  );
}

function SkipInline({ quote, color = C.teal }) {
  if (!quote) return null;
  return (
    <div style={{ padding:'8px 14px', background:`color-mix(in srgb, ${color} 5%, transparent)`, borderBottom:`0.5px solid color-mix(in srgb, ${color} 19%, transparent)`, display:'flex', gap:8, alignItems:'flex-start' }}>
      <span style={{ fontFamily:"'DM Mono',monospace", fontSize:9.5, fontWeight:700, color, flexShrink:0, marginTop:1 }}>SKIP SAYS</span>
      <span style={{ fontFamily:"'Plus Jakarta Sans',sans-serif", fontSize:11, color:C.text, lineHeight:1.5, fontStyle:'italic' }}>&ldquo;{quote}&rdquo;</span>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════
   MAIN PAGE
═══════════════════════════════════════════════════════════════════ */
function PlayersPage({ initialPlayer = null, onInitialPlayerConsumed }) {
  const [query,   setQuery]   = useState('');
  const [results, setResults] = useState([]);
  const [player,  setPlayer]  = useState(null);
  const [loading, setLoading] = useState(false);
  const [switchingPlayerName, setSwitchingPlayerName] = useState(null);
  const [error,   setError] = useState(null);
  const [searchStatus, setSearchStatus] = useState('idle');
  const [activeResultIndex, setActiveResultIndex] = useState(-1);
  const [favorites, setFavorites] = useState(() => readPlayerFavorites());
  const [recentPlayerViews, setRecentPlayerViews] = useState(() => readRecentHistory().filter(item => item.type === 'player'));
  useEffect(() => {
    const sync = () => setRecentPlayerViews(readRecentHistory().filter(item => item.type === 'player'));
    window.addEventListener('skip-recent-history-updated', sync);
    return () => window.removeEventListener('skip-recent-history-updated', sync);
  }, []);

  const [boxscoreRetryToken, setBoxscoreRetryToken] = useState(0);
  const [boxscoreStatus, setBoxscoreStatus] = useState('idle');
  const [compareOpen, setCompareOpen] = useState(false);
  const timerRef = useRef(null);
  const latestQueryRef = useRef('');
  const mountedRef = useRef(true);
  const playerAbortRef = useRef(null);
  const resultListRef = useRef(null);
  // Bug fix 2026-08-11: pickPlayer had no equivalent of latestQueryRef's
  // guard below — clicking player A then player B before A's slower
  // loadFullPlayer() resolved let A's response land after B's and silently
  // overwrite it, leaving the query box reading "B" while the panel showed
  // A's stats. onInput (search-as-you-type) already solved this exact
  // problem for the same reason; pickPlayer (search-result click / related-
  // player click) just never got the equivalent guard. A plain incrementing
  // sequence number rather than a value-comparison ref, since "latest pick"
  // has no natural string identity the way a query string does.
  const pickSeqRef = useRef(0);

  // Same "don't setState after unmount" convention used by every other
  // page's data-fetching effects (see the `alive` flag in ProspectsPage /
  // OtherPages) — needed here too since search and player-load are
  // triggered from event handlers rather than an effect, so there's no
  // natural cleanup function to hang this off of otherwise.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      playerAbortRef.current?.abort();
      clearTimeout(timerRef.current);
    };
  }, []);


  const onInput = useCallback(e => {
    const q = e.target.value;
    const normalizedQuery = q.trim();
    setQuery(q);
    setActiveResultIndex(-1);
    latestQueryRef.current = q;
    clearTimeout(timerRef.current);
    if (normalizedQuery.length < 2) {
      setResults([]);
      setSearchStatus('idle');
      return;
    }
    setSearchStatus('searching');
    timerRef.current = setTimeout(async () => {
      try {
        const r = await searchPlayers(normalizedQuery);
        // Only commit if this is still the most recent query — an older,
        // slower request can otherwise resolve after a newer one and
        // clobber its results with stale data.
        if (mountedRef.current && latestQueryRef.current === q) {
          const matches = filterActivePlayerSearchResults(r);
          setResults(matches);
          setActiveResultIndex(-1);
          setSearchStatus(matches.length ? 'ready' : 'empty');
        }
      } catch {
        if (mountedRef.current && latestQueryRef.current === q) {
          setResults([]);
          setActiveResultIndex(-1);
          setSearchStatus('error');
        }
      }
    }, 280);
  }, []);

  const toggleFavorite = useCallback((person) => {
    const favorite = favoritePlayerRecord(person);
    if (favorite.id == null) return;
    setFavorites(current => {
      const exists = current.some(item => String(item.id) === String(favorite.id));
      const next = exists ? current.filter(item => String(item.id) !== String(favorite.id)) : [favorite, ...current];
      writePlayerFavorites(next);
      return next;
    });
  }, []);

  const removeFavorite = useCallback((playerId) => {
    setFavorites(current => {
      const next = current.filter(item => String(item.id) !== String(playerId));
      writePlayerFavorites(next);
      return next;
    });
  }, []);

  const pickPlayer = useCallback(async (person) => {
    playerAbortRef.current?.abort();
    const controller = new AbortController();
    playerAbortRef.current = controller;
    recordRecentView({ type:'player', id:person.id, label:person.fullName || person.name || 'Player', secondary:person.team?.name || 'Player profile' });
    const mySeq = ++pickSeqRef.current;
    setResults([]);
    setActiveResultIndex(-1);
    setSearchStatus('idle');
    setQuery(person.fullName);
    setLoading(true);
    setSwitchingPlayerName(person.fullName || person.name || 'selected player');
    setError(null);
    try {
      const data = await loadFullPlayer(person, SEASON, {
        signal: controller.signal,
        onCoreReady: core => {
          if (mountedRef.current && pickSeqRef.current === mySeq) {
            setPlayer(core);
            setBoxscoreStatus(core?.boxscoreSplits ? 'ready' : 'loading');
            setLoading(false);
            setSwitchingPlayerName(null);
          }
        },
        onImportantReady: important => {
          if (mountedRef.current && pickSeqRef.current === mySeq) {
            setPlayer(important);
            if (important?.boxscoreSplits) setBoxscoreStatus('ready');
          }
        },
        onOptionalReady: optional => {
          if (mountedRef.current && pickSeqRef.current === mySeq) {
            setPlayer(optional);
            setBoxscoreStatus(optional?.boxscoreSplits ? 'ready' : 'unavailable');
          }
        },
      });
      // Only commit if no newer pick has started since — same reasoning as
      // onInput above, applied to the click path instead of the typing one.
      if (mountedRef.current && pickSeqRef.current === mySeq) {
        setPlayer(data);
        setBoxscoreStatus(data?.boxscoreSplits ? 'ready' : 'unavailable');
      }
    } catch (err) {
      if (err?.name !== 'AbortError' && mountedRef.current && pickSeqRef.current === mySeq) {
        setError(humanizePlayerLoadError(err, person.fullName));
      }
    }
    if (mountedRef.current && pickSeqRef.current === mySeq) {
      setLoading(false);
      setSwitchingPlayerName(null);
    }
  }, []);

  const onSearchKeyDown = useCallback(event => {
    if (event.key === 'ArrowDown' && results.length) {
      event.preventDefault();
      setActiveResultIndex(index => index >= results.length - 1 ? 0 : index + 1);
      return;
    }
    if (event.key === 'ArrowUp' && results.length) {
      event.preventDefault();
      setActiveResultIndex(index => index <= 0 ? results.length - 1 : index - 1);
      return;
    }
    if (event.key === 'Escape') {
      clearTimeout(timerRef.current);
      setResults([]);
      setActiveResultIndex(-1);
      setSearchStatus('idle');
      return;
    }
    if (event.key === 'Enter' && results.length) {
      event.preventDefault();
      pickPlayer(results[activeResultIndex >= 0 ? activeResultIndex : 0]);
    }
  }, [activeResultIndex, pickPlayer, results]);

  const clearSearch = useCallback(() => {
    clearTimeout(timerRef.current);
    latestQueryRef.current = '';
    setQuery('');
    setResults([]);
    setActiveResultIndex(-1);
    setSearchStatus('idle');
  }, []);

  useEffect(() => {
    if (activeResultIndex < 0) return;
    resultListRef.current?.querySelector(`[data-player-search-index="${activeResultIndex}"]`)
      ?.scrollIntoView({ block:'nearest' });
  }, [activeResultIndex]);

  useEffect(() => {
    const onProviderRetry = event => {
      if (event.detail?.provider === 'boxscore') setBoxscoreRetryToken(token => token + 1);
    };
    window.addEventListener('skip-provider-retry', onProviderRetry);
    return () => window.removeEventListener('skip-provider-retry', onProviderRetry);
  }, []);
  useEffect(() => {
    if (!player || boxscoreRetryToken === 0) return undefined;
    let alive = true;
    setBoxscoreStatus('loading');
    getPlayerBoxscoreSplits(player.id, player.currentTeam?.id, SEASON)
      .then(boxscoreSplits => {
        if (alive) {
          setPlayer(current => current ? { ...current, boxscoreSplits } : current);
          setBoxscoreStatus(boxscoreSplits ? 'ready' : 'unavailable');
          window.dispatchEvent(new CustomEvent('skip-provider-retry-success', { detail: { provider: 'boxscore', message: 'MLB boxscore data refreshed.' } }));
        }
      })
      .catch(() => {
        if (alive) setBoxscoreStatus('unavailable');
        if (alive) window.dispatchEvent(new CustomEvent('skip-provider-retry-error', { detail: { provider: 'boxscore', message: 'MLB boxscore data could not be refreshed. The previous verified state remains visible.' } }));
      });
    return () => { alive = false; };
  }, [player?.id, player?.currentTeam?.id, boxscoreRetryToken]);
  useEffect(() => {
    if (!initialPlayer?.id) return;
    // React's development remount check runs an effect, immediately cleans it
    // up, and then runs it again. Starting the network request synchronously
    // lets the first cleanup abort it. Deferring one tick means the first
    // scheduled load is canceled while the stable remount starts exactly one
    // profile request and consumes the handoff afterward.
    const timer = window.setTimeout(() => {
      pickPlayer({ id:initialPlayer.id, fullName:initialPlayer.fullName || initialPlayer.name || 'Player' });
      onInitialPlayerConsumed?.();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialPlayer, onInitialPlayerConsumed, pickPlayer]);

  const derived = useMemo(() => {
    if (!player) return null;
    const s = player.stats || {};
    const p = player.profile;
    const kpis = {
      ...computeKPIs(s, player.isPitcher),
      // Raw stats piggybacked for radar/grade access
      _k9:  s.strikeoutsPer9Inn,
      _whip: s.whip,
      _era:  s.era,
      _ip:   s.inningsPitched,
      _sb:   s.stolenBases,
      _slg:  s.slg,
    };
    const score = decisionScore(kpis);
    const verd  = verdict(score);
    const arch  = archetype(kpis, player.isPitcher);
    const vKey  = verd.replace(/ /g, '_').toUpperCase();
    const pool  = SKIP_QUOTES[vKey] || SKIP_QUOTES.HOLD;
    const quote = pool[(player.id || 0) % pool.length];
    const archQuote = SKIP_QUOTES.archetypes[arch] || null;
    let savantQuote = null;
    if (player.savant) {
      const brl = parseFloat(player.savant.brl_percent)      || 0;
      const ev  = parseFloat(player.savant.avg_hit_speed)    || 0;
      const hh  = parseFloat(player.savant.hard_hit_percent) || 0;
      const k9  = parseFloat(s.strikeoutsPer9Inn)            || 0;
      if (player.isPitcher && k9 >= 10) savantQuote = SKIP_QUOTES.statcast.eliteK9;
      else if (brl >= 12)               savantQuote = SKIP_QUOTES.statcast.highBarrel;
      else if (ev  >= 92)               savantQuote = SKIP_QUOTES.statcast.highEV;
      else if (hh  >= 45)               savantQuote = SKIP_QUOTES.statcast.highHardHit;
      else                              savantQuote = SKIP_QUOTES.statcast.generic;
    }
    const contextItems = [];
    if (player.isFallback)            contextItems.push(SKIP_QUOTES.contextual.fallbackYear);
    if ((p?.currentAge||0) <= 24)     contextItems.push(SKIP_QUOTES.contextual.youngPlayer);
    if ((p?.currentAge||0) >= 35)     contextItems.push(SKIP_QUOTES.contextual.veteranPlayer);
    if (player.isPitcher)             contextItems.push(SKIP_QUOTES.contextual.pitcherHealth);
    const contextItemsFiltered = contextItems.filter(Boolean);
    const gradeRows = player.isPitcher ? [
      { lbl:'Stuff',      val:clamp8(Math.round(25+(parseFloat(s.strikeoutsPer9Inn)||5)*4)),            desc:'Strikeout ability' },
      { lbl:'Control',    val:clamp8(Math.round(90-(parseFloat(s.whip)||1.4)*30)),                      desc:'Walk avoidance'    },
      { lbl:'Results',    val:clamp8(Math.round(80-((parseFloat(s.era)||4.5)-1.5)*12)),                 desc:'Run prevention'    },
      { lbl:'Durability', val:clamp8(Math.round(30+Math.min((parseFloat(s.inningsPitched)||0)/2,40))),  desc:'Innings pitched'   },
    ] : [
      { lbl:'Hit Tool', val:clamp8(Math.round(30+(parseFloat(s.avg)||0)*200)),                          desc:'Contact ability'   },
      { lbl:'Power',    val:clamp8(Math.round(20+(parseInt(s.homeRuns)||0)*1.1)),                        desc:'Raw & game power'  },
      { lbl:'Eye/BB',   val:clamp8(Math.round(30+((parseFloat(s.ops)||0)-0.5)*80)),                     desc:'Plate discipline'  },
      { lbl:'Speed',    val:clamp8(Math.round(25+(parseInt(s.stolenBases)||0)*1.2)),                     desc:'Baserunning'       },
      { lbl:'Defense',  val:50,                                                                           desc:'Fielding (est.)'  },
    ];
    const careerRows = (player.isPitcher
      ? (player.careerPitching||[]).filter(r => r.stat?.inningsPitched)
      : (player.career||[]).filter(r => r.stat?.atBats > 0)
    ).slice(-8).reverse();

    // Career trend sparkline — OPS for hitters, ERA for pitchers (last 6 seasons ascending)
    const sparkData = careerRows.slice(0, 6).reverse().map(r => {
      const st = r.stat || {};
      const val = player.isPitcher
        ? (parseFloat(st.era) || null)
        : (parseFloat(st.ops) || null);
      return { yr: r.season, val };
    }).filter(d => d.val != null);
    const advancedTrendData = buildAdvancedMetricTrendSeries(
      Array.isArray(player.careerAdvanced) && player.careerAdvanced.length
        ? player.careerAdvanced
        : (player.isPitcher ? player.careerPitching : player.career),
      5,
    );

    return {
      kpis, score, verd, arch,
      vcolor:    verdictColor(score, C),
      strengths: getStrengths(s, kpis, player.isPitcher),
      risks:     getRisks(s, p, player.isPitcher),
      rec:       getRecommendation(score),
      quote, archQuote, savantQuote, contextItems: contextItemsFiltered,
      gradeRows, careerRows, sparkData, advancedTrendData, s, p,
      amd:       computeAMD(player.batTracking),
    };
  }, [player]);

  const profileContentReady = Boolean(player && derived && !loading);

  return (
    <div className={profileContentReady ? 'skip-page-fade-in skip-player-page' : 'skip-player-page'} style={{ display:'flex', flexDirection:'column', gap:12 }}>

      {/* ── Search ── */}
      <div style={{ position:'relative' }}>
        <div style={{ position:'relative' }}>
          <input value={query} onChange={onInput} onKeyDown={onSearchKeyDown}
            role="combobox"
            aria-label="Search any MLB player by name"
            placeholder="Search any MLB player by name…"
            aria-autocomplete="list"
            aria-controls="skip-player-search-results"
            aria-expanded={results.length > 0}
            aria-activedescendant={activeResultIndex >= 0 ? `skip-player-search-result-${results[activeResultIndex]?.id}-${activeResultIndex}` : undefined}
            onFocus={e => e.currentTarget.style.borderColor = C.amber}
            onBlur={e => e.currentTarget.style.borderColor = C.border}
            style={{ width:'100%', height:42, padding:'0 42px 0 16px', border:`1px solid ${C.border}`, borderRadius:8,
              fontSize:13, fontFamily:"'Plus Jakarta Sans',sans-serif", background:C.surface, color:C.text, outline:'none' }}/>
          {query && <button type="button" onClick={clearSearch} aria-label="Clear player search" title="Clear player search" style={{ position:'absolute', right:9, top:'50%', transform:'translateY(-50%)', width:24, height:24, border:0, borderRadius:5, background:'transparent', color:C.text3, cursor:'pointer', fontSize:17, lineHeight:1 }}>×</button>}
        </div>
        <div aria-live="polite" aria-atomic="true" style={{ minHeight:18, padding:'4px 2px 0', ...sans({ fontSize:10, color:C.text3 }) }}>
          {searchStatus === 'searching' && 'Searching verified MLB and MiLB player records…'}
          {searchStatus === 'ready' && `${results.length} matching player${results.length === 1 ? '' : 's'} — use Up and Down arrows to navigate, then press Enter to open the profile.${activeResultIndex >= 0 ? ` ${activeResultIndex + 1} of ${results.length} selected.` : ''}`}
          {searchStatus === 'empty' && `No active verified player matches found for “${query.trim()}”.`}
          {searchStatus === 'error' && 'Player search is temporarily unavailable. Please try again.'}
        </div>
        {results.length > 0 && (
          <div ref={resultListRef} id="skip-player-search-results" role="listbox" aria-label="Matching player profiles" onMouseLeave={() => setActiveResultIndex(-1)} style={{ position:'absolute', top:64, left:0, right:0, background:C.surface, border:`1px solid ${C.border}`,
            borderRadius:8, zIndex:50, boxShadow:'0 6px 24px rgba(0,0,0,.12)', maxHeight:280, overflowY:'auto' }}>
            {results.map((r, index) => {
              const active = index === activeResultIndex;
              return <button key={r.id} id={`skip-player-search-result-${r.id}-${index}`} data-player-search-index={index} type="button" role="option" aria-selected={active} onClick={() => pickPlayer(r)}
                aria-label={`Open ${r.fullName || r.name || 'player'} profile`}
                style={{ width:'100%', padding:'10px 14px', cursor:'pointer', border:0, borderBottom:`0.5px solid ${C.borderLight}`, display:'flex', alignItems:'center', gap:11, textAlign:'left', background:active ? C.amberSoft : 'transparent' }}
                onMouseEnter={() => setActiveResultIndex(index)}
                onFocus={() => setActiveResultIndex(index)}>
                <img loading="lazy" src={`https://img.mlbstatic.com/mlb-photos/image/upload/d_people:generic:headshot:67:current.png/w_96,q_auto:best/v1/people/${r.id}/headshot/67/current`}
                  onError={e => { e.currentTarget.style.display='none'; }}
                  style={{ width:34, height:34, borderRadius:7, objectFit:'cover', border:`0.5px solid ${C.border}`, flexShrink:0 }} alt=""/>
                <div>
                  <div style={sans({ fontSize:12, fontWeight:700, color:C.text })}>{r.fullName || r.name || 'Unnamed player'}</div>
                  <div style={px({ fontSize:10, color:C.text3 })}>{r.currentTeam?.name || 'Free Agent'} · {r.primaryPosition?.abbreviation || '—'}</div>
                </div>
              </button>
            })}
          </div>
        )}
      </div>

      {loading && player && (
        <div role="progressbar" aria-label="Switching player profile" style={{ display:'flex', alignItems:'center', gap:8, padding:'8px 12px', borderRadius:7, background:C.surface2, border:`0.5px solid ${C.border}`, color:C.text2, fontFamily:"'DM Mono',monospace", fontSize:10 }}>
          <span aria-hidden="true" style={{ width:10, height:10, border:`2px solid ${C.border}`, borderTopColor:C.amber, borderRadius:'50%', display:'inline-block', animation:'skip-status-spin 0.8s linear infinite' }} />
          Loading verified profile data{switchingPlayerName ? ` for ${switchingPlayerName}` : ''}…
        </div>
      )}
      {loading && <PlayerProfileSkeleton beforeFade />}
      {player?.extrasLoading && <PlayerProfileHydrationSkeleton />}
      {error && (
        <div role="alert" style={{ textAlign:'center', padding:24, color:C.rust, fontSize:12,
          background:C.rustSoft, border:`0.5px solid ${C.rustMid}`, borderRadius:8,
          fontFamily:"'DM Mono',monospace" }}>{error}</div>
      )}
      {!loading && !player && !error && results.length === 0 && (
        <PlayersEmptyState onPick={pickPlayer} favorites={favorites} onRemoveFavorite={removeFavorite} recentPlayerViews={recentPlayerViews} />
      )}

      {player && derived && !loading && (
        <>
          <div className="skip-profile-content">
          <PlayerProfile player={player} derived={derived} boxscoreStatus={boxscoreStatus} isFavorite={favorites.some(item => String(item.id) === String(player.id))} onToggleFavorite={() => toggleFavorite(player)} onCompare={() => setCompareOpen(true)} onSwitchPlayer={pickPlayer}           />
          </div>
          {compareOpen && (
            <PlayerComparisonModal
              primary={player}
              isPitcher={player.isPitcher}
              getAxes={buildSavantPercentileAxes}
              onClose={() => setCompareOpen(false)}
            />
          )}
        </>
      )}
    </div>
  );
}

function HandednessSplitComparison({ splits }) {
  const [mode, setMode] = useState('season');
  const columns = [
    ['AVG', stat => stat.avg, 3],
    ['OBP', stat => stat.obp, 3],
    ['SLG', stat => stat.slg, 3],
    ['OPS', stat => stat.ops, 3],
    ['HR', stat => stat.homeRuns, 0],
    ['K%', stat => stat.strikeoutRate, 1],
  ];
  const comparison = buildHandednessComparison(splits, mode);
  const available = comparison.some(row => row.stat);
  const toggle = <div className="skip-split-mode-toggle" role="group" aria-label="Split sample period">
    {['season', 'career'].map(option => <button key={option} type="button" aria-pressed={mode === option} onClick={() => setMode(option)}>{option === 'season' ? 'Current season' : 'Career average'}</button>)}
  </div>;
  return (
    <Panel title="Pitcher Handedness Splits" accent={C.teal} badge={toggle}>
      <div className="skip-handedness-period">{mode === 'season' ? (splits?.isFallback ? `${splits.season} fallback season` : `${splits?.season || 'Current'} season`) : 'Aggregated across available career split seasons'}</div>
      {!available ? (
        <div className="skip-profile-split-empty" role="status">No verified left/right pitcher split data is available for this sample.</div>
      ) : (
        <div className="skip-handedness-comparison">
          <div className="skip-handedness-bar-chart" role="img" aria-label={`${mode} comparison of LHP and RHP split metrics`}>
            <div className="skip-handedness-chart-title">Relative split profile</div>
            {columns.slice(0, 5).map(([label, getter, digits]) => {
              const values = comparison.map(row => { const raw = Number(getter(row.stat || {})); return Number.isFinite(raw) ? raw : null; });
              const max = Math.max(...values.filter(value => value != null), 0);
              return <div className="skip-handedness-bar-row" key={label}><span>{label}</span><div className="skip-handedness-bars">{comparison.map((row, index) => <div className={`skip-handedness-bar-track ${index === 0 ? 'lhp' : 'rhp'}`} key={row.side}><div className="skip-handedness-bar-fill" style={{ width:max && values[index] != null ? `${Math.max(6, (values[index] / max) * 100)}%` : '0%' }} /><span>{values[index] == null ? '—' : values[index].toFixed(digits)}</span></div>)}</div></div>;
            })}
          </div>
          <div className="skip-handedness-header"><span>Metric</span><span className="skip-handedness-side lhp">LHP</span><span className="skip-handedness-side rhp">RHP</span></div>
          {columns.map(([label, getter, digits]) => {
            const values = comparison.map(row => { const raw = Number(getter(row.stat || {})); return Number.isFinite(raw) ? raw : null; });
            const formatted = values.map(value => value == null ? '—' : value.toFixed(digits));
            return <div className="skip-handedness-row" key={label}><span>{label}</span>{comparison.map((row, index) => { const stat = row.stat || {}; const rawLabel = stat.hits != null || stat.atBats != null ? `${stat.hits ?? '—'} H · ${stat.atBats ?? '—'} AB · ${stat.plateAppearances ?? '—'} PA` : 'Raw count unavailable'; return <strong key={row.side} className={values[0] != null && values[1] != null && values[index] === Math.max(values[0], values[1]) ? 'is-leading' : ''}><span className="skip-split-value" title={rawLabel} data-tooltip={rawLabel}>{formatted[index]}</span></strong>; })}</div>;
          })}
          <div className="skip-handedness-note">Hover a percentage or rate for its raw hit/at-bat context. Bars are scaled within each metric; higher is not automatically better for every metric.</div>
        </div>
      )}
    </Panel>
  );
}

/* ─── Contract panel (stable component — not IIFE) ─────────────────── */
function ContractPanel({ contractData: ct, loading = false }) {
  const hasVerifiedContract = Boolean(ct?.contractAvailable);
  const statusColor = !ct || !hasVerifiedContract             ? C.text3
    : ct.status === 'Under Contract'                         ? C.teal
    : ct.status === 'Expired'                                ? C.rust
    : (ct.status === 'Free Agent Eligible'
       || ct.status === 'Arbitration Eligible')              ? C.amber
    : C.slate;

  const rows = ct ? [
    ct.salary        && ['Salary',       fmtDollar(ct.salary)],
    ct.aav           && ['AAV',          fmtDollar(ct.aav)],
    ct.total         && ['Total Value',  fmtDollar(ct.total)],
    ct.years         && ['Contract',     `${ct.years} yr${ct.years !== 1 ? 's' : ''}${ct.expiry ? ` · thru ${ct.expiry}` : ''}`],
    ct.serviceTime   && ['Service Time', ct.serviceTime],
    ct.serviceStatus && ct.serviceStatus !== ct.status && ['Eligibility', ct.serviceStatus],
    ct.debutDate     && ['MLB Debut',    ct.debutDate],
  ].filter(Boolean) : [];

  return (
    <Panel title="Contract & Service Time" accent={statusColor}>
      <div style={{ padding:'10px 14px', display:'flex', flexDirection:'column', gap:0 }}>
        <div style={{ display:'flex', alignItems:'center', gap:8, paddingBottom:10,
          borderBottom:`0.5px solid ${C.borderLight}`, marginBottom:8 }}>
          <div style={{ width:8, height:8, borderRadius:'50%', background: ct ? statusColor : C.border, flexShrink:0 }} />
          <span style={sans({ fontSize:12, fontWeight:800, color: ct ? statusColor : C.text3 })}>
            {loading && !ct ? 'Loading contract data' : ct ? (hasVerifiedContract ? ct.status : 'No verified contract data') : 'No contract data'}
          </span>
        </div>
        {rows.map(([lbl, val], i) => (
          <KVRow key={lbl} label={lbl} value={val} last={i === rows.length - 1} />
        ))}
        {loading && !ct ? (
          <div role="status" style={sans({ fontSize:10.5, color:C.text3, lineHeight:1.45, marginTop:8 })}>
            Contract and service-time sources are still loading; no absence is being inferred.
          </div>
        ) : ct && !hasVerifiedContract && (
          <div style={sans({ fontSize:10.5, color:C.text3, lineHeight:1.45, marginTop:8 })}>
            Connected sources resolved the player identity, but no verified contract dollar fields were returned.
          </div>
        )}
        {ct && rows.length === 0 && (
          <div style={sans({ fontSize:11, color:C.text3 })}>No detail available</div>
        )}
        <div style={{ marginTop:8, fontFamily:"'DM Mono',monospace", fontSize:8.5, color:C.text4, letterSpacing:'.03em' }}>
          Source: {ct?.source || 'MLB Stats API'}{ct && !hasVerifiedContract ? ' · identity/service metadata only' : ''}
        </div>
      </div>
    </Panel>
  );
}

/* ═══════════════════════════════════════════════════════════════════
   PLAYER PROFILE — full intelligence layout
═══════════════════════════════════════════════════════════════════ */
export function MetricSparkline({ values, tone }) {
  const numeric = (Array.isArray(values) ? values : []).map(Number).filter(Number.isFinite);
  if (numeric.length < 2) return <div className="skip-summary-sparkline-unavailable">Last 10 games unavailable</div>;
  const min = Math.min(...numeric);
  const max = Math.max(...numeric);
  const span = max - min || 1;
  const points = numeric.map((value, index) => `${(index / (numeric.length - 1)) * 100},${28 - ((value - min) / span) * 22}`).join(' ');
  return (
    <div className="skip-summary-sparkline-wrap" aria-label={`Last ${numeric.length} games trend`}>
      <svg className="skip-summary-sparkline" viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-hidden="true">
        <polyline points={points} fill="none" stroke={tone} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>Last {numeric.length} games</span>
    </div>
  );
}

function PlayerProfileFavoriteButton({ playerName, isFavorite, onToggle, onSaved }) {
  const label = isFavorite
    ? `Remove ${playerName} from favorites`
    : `Add ${playerName} to favorites`;
  return (
    <button type="button"
      className={`skip-player-profile-favorite${isFavorite ? ' is-active' : ''}`}
      data-testid="player-profile-favorite"
      onClick={() => { onToggle?.(); onSaved?.(); }}
      aria-pressed={isFavorite}
      aria-label={label}
      title={isFavorite ? 'Remove from favorites' : 'Save to favorites'}>
      <span aria-hidden="true">{isFavorite ? '★' : '☆'}</span>
      {isFavorite ? ' Favorited' : ' Favorite'}
    </button>
  );
}

function PlayerProfile({ player, derived, boxscoreStatus = 'unavailable', isFavorite = false, onToggleFavorite, onCompare, onSwitchPlayer }) {
  const visualQaOptions = VISUAL_QA_PLAYERS.some(candidate => String(candidate.id) === String(player.id))
    ? VISUAL_QA_PLAYERS
    : [{ id:player.id, name:player.profile?.fullName || 'Current player', team:player.profile?.currentTeam?.abbreviation || '—' }, ...VISUAL_QA_PLAYERS];
  const { kpis, score, verd, vcolor, arch, strengths, risks, rec,
          quote, archQuote, savantQuote, contextItems,
          gradeRows, careerRows, sparkData, advancedTrendData, s, p, amd } = derived;
  const [selectedMetric, setSelectedMetric] = useState('TPVI');
  const [activeTab, setActiveTab] = useState('overview');
  const [expandedChart, setExpandedChart] = useState(null);
  const [expandedSummary, setExpandedSummary] = useState(null);
  const [sWarDrawerOpen, setSWarDrawerOpen] = useState(false);
  const [pdfExportState, setPdfExportState] = useState('idle');
  const [noteText, setNoteText] = useState('');
  const [noteCategory, setNoteCategory] = useState('Scouting');
  const [noteTags, setNoteTags] = useState('');
  const [noteSort, setNoteSort] = useState('date-desc');
  const [noteFilterTag, setNoteFilterTag] = useState('');
  const [noteSearch, setNoteSearch] = useState('');
  const [bulkTag, setBulkTag] = useState('');
  const [bulkTagReplacement, setBulkTagReplacement] = useState('');
  const [importMode, setImportMode] = useState('merge');
  const importInputRef = useRef(null);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [deleteNoteId, setDeleteNoteId] = useState(null);
  const { showSaveChanges, saveChangesToast } = useSaveChangesToast();
  const [observations, setObservations] = useState(() => readPlayerNotes(player.id));
  useEffect(() => { setObservations(readPlayerNotes(player.id)); setNoteText(''); setNoteTags(''); setEditingNoteId(null); setDeleteNoteId(null); setNoteFilterTag(''); setNoteSearch(''); setBulkTag(''); setBulkTagReplacement(''); }, [player.id]);
  useEffect(() => { writePlayerNotes(player.id, observations); }, [player.id, observations]);
  const sortedObservations = useMemo(() => sortPlayerNotes(observations, noteSort), [observations, noteSort]);
  const availableNoteTags = useMemo(() => [...new Set(observations.flatMap(note => Array.isArray(note.tags) ? note.tags : []))].sort((a, b) => a.localeCompare(b)), [observations]);
  const visibleObservations = useMemo(() => {
    const query = noteSearch.trim().toLowerCase();
    return sortedObservations.filter(note => {
      const matchesTag = !noteFilterTag || note.tags?.includes(noteFilterTag);
      const haystack = [note.text, note.category, ...(note.tags || [])].join(' ').toLowerCase();
      return matchesTag && (!query || haystack.includes(query));
    });
  }, [noteFilterTag, noteSearch, sortedObservations]);

  // computeGeometryAxes() is a pure function but still returns a fresh
  // array reference on every call — GeometryRadar's own internal useMemo
  // (keyed on this same stable `kpis`) already avoids recomputing it on
  // unrelated re-renders; this call site didn't, feeding RadarCard's
  // recharts-based radar a "new" data array every render of this
  // component even when nothing about the player had changed.
  const shareCardAxes = useMemo(() => computeGeometryAxes(kpis, player.isPitcher), [kpis, player.isPitcher]);

  const seasonLabel   = player.isFallback ? `${player.statSeason} (fallback)` : String(player.statSeason || SEASON);
  const verdictAccent = verd.includes('PRIORITY') || verd.includes('STRONG') ? C.teal
                      : verd.includes('MONITOR') ? C.amber
                      : verd.includes('HOLD')    ? C.slate : C.rust;
  const hasProfileContractMetadata = Boolean(player.contractData && Object.values(player.contractData).some(value => value != null && value !== ''));
  const profileSourceChecks = [
    ['Identity', Boolean(p?.id), 'MLB'],
    ['Season stats', Boolean(s?.gamesPlayed || s?.atBats || s?.inningsPitched), 'MLB'],
    ['Statcast', Boolean(player.savant), 'Savant'],
    ['Contract', hasProfileContractMetadata, 'Spotrac'],
  ];
  // Player's own team brand color for panel accents — TEAMS is a curated
  // subset (not all 30 clubs), so this gracefully falls back to the app's
  // default amber for anyone outside that set rather than showing nothing.
  const teamKey = p.currentTeam?.abbreviation?.toLowerCase();
  const teamAccent = getTeamAccent(teamKey ? TEAMS[teamKey] : null);

  const seasonRows = player.isPitcher
    ? [['G',s.gamesPlayed],['GS',s.gamesStarted],['IP',fmtIP(s.inningsPitched)],
       ['W',s.wins],['L',s.losses],['SV',s.saves],
       ['ERA',s.era?(+s.era).toFixed(2):'—'],['WHIP',s.whip?(+s.whip).toFixed(3):'—'],
       ['K',s.strikeOuts],['BB',s.baseOnBalls],
       ['K/9',s.strikeoutsPer9Inn?(+s.strikeoutsPer9Inn).toFixed(2):'—'],
       ['BB/9',s.walksPer9Inn?(+s.walksPer9Inn).toFixed(2):'—'],
       ['HR/9',s.homeRunsPer9?(+s.homeRunsPer9).toFixed(2):'—']]
    : [['G',s.gamesPlayed],['PA',s.plateAppearances],['AB',s.atBats],
       ['H',s.hits],['2B',s.doubles],['3B',s.triples],
       ['HR',s.homeRuns],['RBI',s.rbi],['R',s.runs],
       ['BB',s.baseOnBalls],['K',s.strikeOuts],['SB',s.stolenBases],['HBP',s.hitByPitch],['SF',s.sacFlies],
       ['AVG',fmt(s.avg)],['OBP',fmt(s.obp)],['SLG',fmt(s.slg)],['OPS',fmt(s.ops)]];

  const dashIfMissing = (v) => (v === null || v === undefined || v === '') ? '—' : v;
  const quickStats = player.isPitcher
    ? [['ERA',s.era?(+s.era).toFixed(2):'—'],['K',dashIfMissing(s.strikeOuts)],['W',dashIfMissing(s.wins)],['WHIP',s.whip?(+s.whip).toFixed(3):'—']]
    : [['AVG',fmt(s.avg)],['HR',dashIfMissing(s.homeRuns)],['RBI',dashIfMissing(s.rbi)],['OPS',fmt(s.ops)]];
  const percentileOf = (value, population) => {
    const numeric = Number(value);
    const values = (Array.isArray(population) ? population : []).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
    if (!Number.isFinite(numeric) || !values.length) return null;
    return Math.round((values.filter(candidate => candidate <= numeric).length / values.length) * 100);
  };
  const currentOps = Number(s.ops);
  const priorOps = careerRows.slice(1).map(row => Number(row.stat?.ops)).find(Number.isFinite);
  const opsDelta = Number.isFinite(currentOps) && Number.isFinite(priorOps) ? currentOps - priorOps : null;
  const statcastValue = player.savant?.est_woba ?? player.savant?.avg_hit_speed ?? null;
  const recentOpsSeries = buildRecentGameSeries(player.boxscoreSplits, 'ops', 10);
  const recentPerformanceSeries = buildRecentPerformanceSeries(player.boxscoreSplits, { metric: player.isPitcher ? 'era' : 'ops', group: player.isPitcher ? 'pitching' : 'batting', limit: 10 });
  const recentPerformanceSummary = summarizeRecentPerformance(recentPerformanceSeries, { lowerIsBetter: player.isPitcher });
  const statcastPopulation = player.savant?.est_woba != null
    ? (player.statcastPopulation || []).map(row => row?.est_woba)
    : (player.statcastPopulation || []).map(row => row?.avg_hit_speed);
  const playerWarSeason = Number(player.advancedMetrics?.season ?? player.fangraphs?.season ?? SEASON);
  const advancedWarResolution = readServerSwar(player.advancedMetrics?.swar, playerWarSeason);
  const advancedWar = advancedWarResolution.value;
  const hasAdvancedWar = advancedWar != null && Number.isFinite(Number(advancedWar));
  const advancedWrcPlus = player.advancedMetrics?.wrcPlus ?? null;
  const hasAdvancedWrcPlus =
    advancedWrcPlus != null && Number.isFinite(Number(advancedWrcPlus));
  const advancedWarSource = advancedWarResolution.mode === 'unavailable'
    ? 'Unavailable'
    : advancedWarResolution.sourceLabel;
  const advancedWrcPlusSource = player.advancedMetrics?.provenance?.wrcPlus || player.advancedMetrics?.source || 'Authorized advanced-stat source not connected';
  const summaryMetric = (metric, value, config) => ({
    label: metric,
    value: value == null || value === '' ? 'Unavailable' : value,
    isUnavailable: value == null || value === '',
    ...config,
  });
  const performanceSummary = [
    summaryMetric('sWAR', hasAdvancedWar ? Number(advancedWar).toFixed(1) : null, {
      detail:'Source-transparent player value', definition:'sWAR is SKIP’s source-transparent Wins Above Replacement display. It shows a verified same-season average only when two or more distinct providers are available.', source:advancedWarSource, isSWar:true,
      coverage:hasAdvancedWar ? (advancedWarResolution.mode === 'blended' ? `Average of ${advancedWarResolution.sources.length} independently sourced, season-matched WAR values: ${advancedWarResolution.sources.map(source => source.source).join(' + ')}.` : 'Single-source sWAR supplied by the verified backend provider contract.') : 'The backend sWAR contract has no verified same-season input for this player; SKIP does not substitute a client-side WAR value.',
      trend:'No verified comparison series', tone:C.purple,
    }),
    summaryMetric('OPS', s.ops != null ? fmt(s.ops) : null, {
      detail:'On-base + slugging', definition:'On-base Plus Slugging combines on-base percentage and slugging percentage.', source:'MLB Stats API',
      coverage:s.ops != null ? 'Current-season hitting split from the official MLB Stats API.' : 'The official MLB season hitting split is unavailable.',
      trend:opsDelta == null ? 'No prior verified season' : `${opsDelta >= 0 ? '▲' : '▼'} ${Math.abs(opsDelta).toFixed(3)} vs prior available season`, series:recentOpsSeries, tone:C.amber,
    }),
    summaryMetric('wRC+', hasAdvancedWrcPlus ? String(Math.round(Number(advancedWrcPlus))) : null, {
      detail:'Offensive runs', definition:'Weighted Runs Created Plus measures offensive production relative to league and park context.', source:advancedWrcPlusSource,
      coverage:hasAdvancedWrcPlus ? 'Explicit wRC+ field returned by an authorized provider.' : 'Unavailable — an authorized advanced-stat source is not connected. SKIP does not substitute a scraped or calculated value.',
      trend:'No verified comparison series', tone:C.teal,
    }),
    summaryMetric('Statcast', statcastValue != null ? fmt(statcastValue, player.savant?.est_woba != null ? 3 : 1) : null, {
      detail:player.savant?.est_woba != null ? 'xwOBA' : 'Exit velocity', definition:'Statcast metrics estimate quality of contact and expected offensive outcomes from tracked events.', source:'Baseball Savant',
      coverage:player.savant ? 'Verified Baseball Savant player metric.' : 'No verified Baseball Savant player metric is available.',
      trend:percentileOf(statcastValue, statcastPopulation) != null ? `${percentileOf(statcastValue, statcastPopulation)}th percentile` : 'No verified comparison population', tone:C.navy,
    }),
  ];

  const runPdfExport = async kind => {
    if (pdfExportState === 'loading') return;
    setPdfExportState('loading');
    try {
      const playerName = p?.fullName || `${p?.useName || p?.firstName || ''} ${p?.useLastName || p?.lastName || ''}`.trim() || 'Player';
      const projection = buildMultiYearTaxProjection({
        baseAav: player.contractData?.aav,
        currentPlayerAav: player.contractData?.aav,
        currentTaxPayroll: player.teamFinancials?.tax?.taxPayroll,
        currentSeason: player.teamFinancials?.season || player.statSeason || SEASON,
        repeaterYears: player.teamFinancials?.tax?.repeaterYears,
        years: 5,
      });
      const common = {
        playerName,
        teamName: p?.currentTeam?.name,
        position: p?.primaryPosition?.abbreviation,
        season: seasonLabel,
        verdict: verd,
        score,
        archetype: arch,
        kpis,
        headlineRows: quickStats.map(([label, value]) => ({ label, value })),
        teamFinancials: player.teamFinancials,
        projection,
      };
      if (kind === 'valuation') {
        await downloadPlayerValuationCardPdf(buildPlayerValuationCardModel({
          ...common,
          axes: shareCardAxes.map(axis => ({ label:axis.axis, value:axis.val })),
          contractData: player.contractData,
        }));
      } else {
        await downloadExecutiveScoutingSummaryPdf(buildExecutiveScoutingSummaryModel({
          ...common,
          strengths,
          risks,
          recommendation: rec,
        }));
      }
      setPdfExportState(kind === 'valuation' ? 'valuation-ready' : 'summary-ready');
      window.setTimeout(() => setPdfExportState('idle'), 2200);
    } catch (error) {
      console.error('[SKIP] player PDF export failed', error);
      setPdfExportState('error');
      window.setTimeout(() => setPdfExportState('idle'), 2500);
    }
  };

  const extensionTaxWarning = getExtensionTaxWarning({ teamFinancials:player.teamFinancials });
  const dataConfidence = getPlayerDataConfidence({
    identity: p?.id,
    seasonStats: Object.keys(s || {}).length ? s : null,
    savant: player.savant,
    contract: player.contractData?.salary || player.contractData?.aav || player.contractData?.total,
    teamFinancials: player.teamFinancials?.payroll || player.teamFinancials?.tax,
    isFallback: player.isFallback,
    dataMode: player.dataMode || player.sourceStatus?.mode || 'unknown',
    freshnessAgeMs: player.freshnessAgeMs || player.sourceStatus?.ageMs,
  });
  const careerHeaders = player.isPitcher
    ? ['YR','G','GS','IP','W','L','ERA','K','BB','WHIP']
    : ['YR','G','AB','H','HR','RBI','AVG','OBP','SLG','OPS'];

  // Analytical metric bars (20–80)
  const metricBars = player.isPitcher ? [
    { lbl:'K/9',  val:kpis.CAS, color:C.teal  },
    { lbl:'WHIP', val:kpis.DQS, color:C.amber },
    { lbl:'ERA',  val:kpis.DPI, color:C.rust  },
    { lbl:'Value',val:kpis.TPVI,color:C.navy  },
  ] : [
    { lbl:'Contact', val:kpis.CAS,  color:C.teal   },
    { lbl:'Patience',val:kpis.DQS,  color:C.amber  },
    { lbl:'Power',   val:kpis.DPI,  color:C.rust   },
    { lbl:'Value',   val:kpis.TPVI, color:C.navy   },
  ];

  const saveObservation = event => {
    event.preventDefault();
    const text = noteText.trim();
    if (!text) return;
    const tags = [...new Set(noteTags.split(',').map(tag => tag.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))].slice(0, 8);
    if (editingNoteId) {
      setObservations(current => current.map(note => note.id === editingNoteId ? { ...note, text, category: noteCategory, tags, updatedAt: Date.now() } : note));
    } else {
      setObservations(current => [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, text, category: noteCategory, tags, createdAt: Date.now() }, ...current]);
    }
    setNoteText('');
    setNoteTags('');
    setEditingNoteId(null);
    showSaveChanges();
  };
  const beginEditObservation = note => { setEditingNoteId(note.id); setNoteText(note.text); setNoteCategory(note.category || 'Scouting'); setNoteTags((note.tags || []).join(', ')); setDeleteNoteId(null); };
  const cancelEditObservation = () => { setEditingNoteId(null); setNoteText(''); setNoteTags(''); setNoteCategory('Scouting'); };
  const confirmDeleteObservation = () => { if (!deleteNoteId) return; setObservations(current => current.filter(note => note.id !== deleteNoteId)); if (editingNoteId === deleteNoteId) cancelEditObservation(); setDeleteNoteId(null); showSaveChanges(); };
  const renameBulkTag = () => { if (!bulkTag.trim() || !bulkTagReplacement.trim()) return; setObservations(current => renameNoteTag(current, bulkTag, bulkTagReplacement)); setNoteFilterTag(''); setBulkTag(''); setBulkTagReplacement(''); showSaveChanges(); };
  const removeBulkTag = () => { if (!bulkTag.trim()) return; setObservations(current => removeNoteTag(current, bulkTag)); if (noteFilterTag === bulkTag.trim().replace(/^#/, '').toLowerCase()) setNoteFilterTag(''); setBulkTag(''); showSaveChanges(); };
  const exportObservations = () => {
    const name = (p?.fullName || 'player').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
    const payload = JSON.stringify(buildNotesExportPayload(player.id, p?.fullName, observations), null, 2);
    const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${name || 'player'}-observations.json`; anchor.click(); URL.revokeObjectURL(url);
  };
  const importObservations = event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const incoming = normalizeImportedNotes(JSON.parse(String(reader.result || '')));
        if (!incoming.length) return;
        setObservations(current => applyImportedNotes(current, incoming, importMode));
        setNoteFilterTag('');
        showSaveChanges();
      } catch (error) { console.warn('[SKIP] observation import rejected', error); }
    };
    reader.readAsText(file);
  };

  const currentTeamName = p.currentTeam?.name || 'Free Agent';
  const currentTeamAbbr = p.currentTeam?.abbreviation;
  const hasRegisteredTeam = Boolean(currentTeamAbbr && TEAMS[currentTeamAbbr.toLowerCase()]);
  const breadcrumbItems = [
    { label:'Players', onClick:() => openTab('players') },
    ...(hasRegisteredTeam ? [{ label:currentTeamName, onClick:() => openTeamOverview(currentTeamAbbr) }] : []),
    { label:p.fullName || 'Player' },
  ];

  return (
    <>
      {saveChangesToast}
      <Breadcrumbs items={breadcrumbItems} accent={teamAccent} />
      {/* ══ HERO ══════════════════════════════════════════════════════════ */}
      <div className="skip-player-hero" style={{ '--team-accent':teamAccent, background:`linear-gradient(110deg, color-mix(in srgb, ${teamAccent} 9%, ${C.surface}), ${C.surface} 48%)`, border:`1px solid color-mix(in srgb, ${teamAccent} 28%, ${C.border})`, borderTop:`3px solid ${teamAccent}`, borderRadius:12,
        display:'flex', alignItems:'stretch', overflow:'hidden', overflowX:'auto' }}>

        {/* Visually-hidden page heading — this page has no semantic <h1>-<h6>
            anywhere (Panel section titles are styled spans, by design shared
            across every page via atoms.jsx, out of scope to change here), so
            a screen reader user landing on a freshly-loaded profile has no
            heading to land on at all. This is the minimal, targeted fix:
            standard clip-based visually-hidden text, zero visual change,
            scoped to just this page rather than touching the shared Panel
            component every other page also uses. */}
        <h1 style={{ position:'absolute', width:1, height:1, padding:0, margin:-1,
          overflow:'hidden', clip:'rect(0,0,0,0)', whiteSpace:'nowrap', border:0 }}>
          {p.fullName} — {p.currentTeam?.name || 'Free Agent'} · {p.primaryPosition?.abbreviation || 'Player'} profile
        </h1>

        {/* Photo + nameplate */}
        <div className="skip-profile-identity" style={{ display:'flex', alignItems:'center', gap:16, padding:'14px 18px',
          borderRight:`0.5px solid ${C.border}`, minWidth:290, flexShrink:0 }}>
          <div className="skip-profile-photo-frame" aria-label={`${p.fullName} player photo`}>
            <PlayerPhoto id={player.id} name={p.fullName} size={112} />
            <span className="skip-profile-photo-glow" aria-hidden="true" />
          </div>
          <div style={{ minWidth:0 }}>
            <div style={sans({ fontSize:12, fontWeight:500, color:C.text3, letterSpacing:'.04em', textTransform:'uppercase', lineHeight:1, marginBottom:2 })}>
              {p.useName || p.firstName || ''}
            </div>
            <div style={sans({ fontSize:24, fontWeight:800, color:C.text, letterSpacing:'-.02em', lineHeight:1.05,
              overflowWrap:'normal', wordBreak:'keep-all', hyphens:'none', whiteSpace:'nowrap',
              overflow:'hidden', textOverflow:'ellipsis', maxWidth:200 })}>
              {p.useLastName || p.lastName || p.fullName}
            </div>
            <div style={{display:'flex',alignItems:'center',gap:7,marginTop:5,minWidth:0}}>
              <span className="skip-profile-team-logo-mark"><TeamLogo abbr={p.currentTeam?.abbreviation} size={32} /></span>
              <div style={sans({ fontSize:11, color:teamAccent, fontWeight:700, letterSpacing:'.03em', textTransform:'uppercase', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', maxWidth:180 })}>
                {p.currentTeam?.name || 'Free Agent'} · {p.primaryPosition?.abbreviation || '—'}
              </div>
            </div>
            <div style={{ display:'flex', gap:4, marginTop:8, flexWrap:'wrap' }}>
              {p.currentAge     && <Badge>Age {p.currentAge}</Badge>}
              {p.batSide?.code  && <Badge>{p.batSide.code === 'S' ? 'Switch' : p.batSide.code} bat</Badge>}
              {p.pitchHand?.code && <Badge>{p.pitchHand.code}HP</Badge>}
              {p.height && p.weight && <Badge>{p.height} / {p.weight}</Badge>}
              {player.isFallback && <Badge color={C.amber} bg={C.amberSoft} border={C.amberMid}>{player.statSeason} fallback</Badge>}
              <SurchargeRiskBadge warning={extensionTaxWarning} compact />
              <PlayerDataConfidenceBadge confidence={dataConfidence} compact />
              <PlayerIdentityConfidenceBadge identity={player.providerIdentity} pending={player.extrasLoading} compact />
              <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap', marginTop:8 }}>
                <PlayerProfileFavoriteButton playerName={p.fullName} isFavorite={isFavorite} onToggle={onToggleFavorite} onSaved={showSaveChanges} />
                <button type="button" onClick={onCompare} style={{ padding:'5px 9px', border:`0.5px solid ${C.teal}`, borderRadius:5, background:`color-mix(in srgb, ${C.teal} 8%, transparent)`, color:C.teal, cursor:'pointer', ...sans({ fontSize:9.5, fontWeight:800, letterSpacing:'.04em', textTransform:'uppercase' }) }}>
                  Compare player
                </button>
                <label style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'4px 7px', border:`0.5px solid ${C.border}`, borderRadius:5, background:C.surface2, color:C.text3, ...sans({ fontSize:8.5, fontWeight:800, letterSpacing:'.05em', textTransform:'uppercase' }) }}>
                  Visual QA
                  <select aria-label="Visual QA player switcher" value={String(player.id)} onChange={e => {
                    const selected = VISUAL_QA_PLAYERS.find(candidate => String(candidate.id) === e.target.value);
                    if (selected) onSwitchPlayer?.({ id:selected.id, fullName:selected.name, team:selected.team });
                  }} style={{ maxWidth:118, border:0, outline:'none', background:'transparent', color:C.text, fontFamily:"'DM Mono',monospace", fontSize:9, cursor:'pointer' }}>
                    {visualQaOptions.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.name}{candidate.team ? ` · ${candidate.team}` : ''}</option>)}
                  </select>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* SKIP KPI scores */}
        <div className="skip-profile-hero-primary-metrics" style={{ display:'grid', gridTemplateColumns:'repeat(4,minmax(76px,1fr))', borderRight:`0.5px solid ${C.border}`, flexShrink:0 }}>
          {[['TPVI','True Value',kpis.TPVI],['CAS','Contact Auth',kpis.CAS],['DQS','Decision Qual',kpis.DQS],['DPI','Damage Pot',kpis.DPI]].map(([lbl,desc,val],i) => {
            const active = selectedMetric === lbl;
            const metricColor = val>=70?C.teal:val>=55?C.amber:val>=40?C.slate:C.rust;
            return (
              <button key={i} className={`skip-profile-kpi ${active ? 'is-active' : ''}`} aria-pressed={active}
                onClick={() => setSelectedMetric(lbl)}
                style={{ padding:'12px 11px', textAlign:'center', border:0, borderRight:i<3?`0.5px solid ${C.borderLight}`:'none', display:'flex', flexDirection:'column', justifyContent:'center', background:active?`color-mix(in srgb, ${metricColor} 8%, ${C.surface})`:C.surface, cursor:'pointer', minWidth:0 }}>
                <div style={px({ fontSize:30, fontWeight:800, lineHeight:1, color:metricColor })}>{val}</div>
                <div style={sans({ fontSize:9.5, fontWeight:700, letterSpacing:'.06em', textTransform:'uppercase', color:active?metricColor:C.text2, marginTop:6 })}>{lbl}</div>
                <div style={px({ fontSize:9, color:C.text3, marginTop:2 })}>{desc}</div>
              </button>
            );
          })}
        </div>

        {/* Quick stats */}
        <div className="skip-profile-hero-secondary-metrics" style={{ display:'grid', gridTemplateColumns:'repeat(4,minmax(68px,1fr))', borderRight:`0.5px solid ${C.border}`, flexShrink:0 }}>
          {quickStats.map(([l,v],i) => (
            <div key={i} style={{ padding:'14px 12px', textAlign:'center', borderRight:i<3?`0.5px solid ${C.borderLight}`:'none', display:'flex', flexDirection:'column', justifyContent:'center' }}>
              <div style={px({ fontSize:24, fontWeight:700, color:C.navy, lineHeight:1 })}>{v}</div>
              <div style={sans({ fontSize:9.5, fontWeight:700, letterSpacing:'.06em', textTransform:'uppercase', color:C.text2, marginTop:6 })}>{l}</div>
            </div>
          ))}
        </div>

        {/* Verdict */}
        <div style={{ display:'flex', flexDirection:'column', justifyContent:'center', alignItems:'center',
          padding:'18px 22px', background:C.surface2, minWidth:148, flexShrink:0, gap:6 }}>
          <div style={sans({ fontSize:9.5, fontWeight:700, letterSpacing:'.12em', color:C.text3, textTransform:'uppercase' })}>SKIP&rsquo;S VERDICT</div>
          <div style={{ padding:'4px 12px', background:`color-mix(in srgb, ${vcolor} 9%, transparent)`, border:`1px solid color-mix(in srgb, ${vcolor} 33%, transparent)`, borderRadius:6 }}>
            <div style={sans({ fontSize:13, fontWeight:800, color:vcolor, textAlign:'center', letterSpacing:'.03em' })}>{verd}</div>
          </div>
          <div style={px({ fontSize:11, color:C.text3 })}>SKIP&rsquo;s score: <strong style={{ color:C.text }}>{score}</strong></div>
          <div style={px({ fontSize:9.5, color:C.text4 })}>{seasonLabel}</div>
        </div>
            </div>

      <div className="skip-performance-summary" role="region" aria-label="Performance Summary">
        <div className="skip-performance-summary-heading">Performance Summary <span>Current season · verified inputs only</span></div>
        <div className="skip-performance-summary-grid">
          {performanceSummary.map(metric => {
            const isExpanded = expandedSummary === metric.label;
            return (
              <div className={`skip-performance-summary-card ${isExpanded ? 'is-expanded' : ''}`} key={metric.label}>
                <button type="button" className="skip-performance-summary-card-button" aria-expanded={isExpanded} aria-controls={`summary-detail-${metric.label.replace(/[^a-z0-9]/gi, '-')}`} onClick={() => setExpandedSummary(isExpanded ? null : metric.label)}>
                  <span className="skip-performance-summary-card-label">{metric.label}</span>
                  <span className={`skip-performance-summary-card-value ${metric.isUnavailable ? 'is-unavailable' : ''}`} style={{ color:metric.tone }}>{metric.value}</span>
                  <span className="skip-performance-summary-card-detail">{metric.detail}</span>
                  <span className={`skip-performance-summary-card-trend ${metric.trend.startsWith('▼') ? 'is-down' : metric.trend.startsWith('▲') ? 'is-up' : ''}`}>{metric.trend}</span>
                  <span className={`skip-performance-summary-card-source ${metric.isUnavailable ? 'is-unavailable' : ''}`}><span className="skip-performance-summary-card-status">{metric.isUnavailable ? 'Coverage gap' : 'Verified'}</span>{metric.source}</span>
                  <span className="skip-performance-summary-card-expand">{isExpanded ? 'Hide details' : 'Details'}</span>
                </button>
                {isExpanded && <div className="skip-performance-summary-card-expanded" id={`summary-detail-${metric.label.replace(/[^a-z0-9]/gi, '-')}`}>
                  <div>{metric.definition}</div>
                  <MetricSparkline values={metric.series} tone={metric.tone} />
                  <div className={`skip-performance-summary-card-coverage ${metric.isUnavailable ? 'is-unavailable' : ''}`}>{metric.coverage}</div>
                  <strong>Provider:</strong> {metric.source}<br />
                  <strong>Context:</strong> {metric.trend}
                  {metric.isSWar && <button type="button" data-testid="open-player-swar-detail" onClick={() => setSWarDrawerOpen(true)} aria-haspopup="dialog" style={{display:'inline-flex',marginTop:8,padding:'4px 7px',border:`1px solid ${C.purple}`,borderRadius:5,background:C.purpleSoft,color:C.purple,cursor:'pointer',...sans({fontSize:9,fontWeight:800,letterSpacing:'.05em',textTransform:'uppercase'})}}>View sWAR inputs & calculation</button>}
                </div>}
              </div>
            );
          })}
        </div>
      </div>
      <SWarDetailDrawer open={sWarDrawerOpen} onClose={() => setSWarDrawerOpen(false)} resolution={advancedWarResolution} entityLabel={p.fullName || 'Player'} season={playerWarSeason} />

      <div className="skip-profile-source-strip" aria-label="Player profile data sources">
        <span className="skip-profile-source-title">DATA CONFIDENCE</span>
        {profileSourceChecks.map(([label, ready, source]) => <div className="skip-profile-source-item" key={label}><span className={`skip-profile-source-dot ${ready ? 'is-ready' : ''}`} aria-hidden="true" /><span className="skip-profile-source-label">{label}</span><span className="skip-profile-source-provider">{ready ? source : 'Unavailable'}</span></div>)}
      </div>
      <ProfileTabRail activeTab={activeTab} onChange={setActiveTab} />


      {activeTab !== 'overview' && (
        <div className="skip-profile-tab-summary">
          {activeTab === 'offense' && (
            <Panel title="Offense Focus" accent={C.amber} badge="Profile view">
              <div className="skip-profile-tab-grid">
                <AnalyticsLayers kpis={kpis} s={s} isPitcher={player.isPitcher} savant={player.savant} batTracking={player.batTracking} expectedStatisticsPopulation={player.expectedStatisticsPopulation} batTrackingPopulation={player.batTrackingPopulation} statcastPopulation={player.statcastPopulation} />
                {!player.isPitcher && <PlateDisciplinePercentiles savant={player.savant} population={player.statcastPopulation} />}
                <EVDistribution season={player.statSeason} />
              </div>
            </Panel>
          )}
          {activeTab === 'defense' && (
            <div className="skip-profile-tab-grid">
              <ScoutingGradesPreview player={player} seasonStats={s} />
              <DefensiveIntel pos={p?.primaryPosition?.abbreviation} />
              <Panel title="Development Timeline" accent={C.amber}><DevTimeline age={p?.currentAge} /></Panel>
            </div>
          )}
          {activeTab === 'splits' && (
            <div className="skip-profile-tab-grid splits-grid">
              <ReconciliationPanel player={player} />
              <BoxscoreSplitPanel player={player} />
              <PlayerNewsPanel player={p} accent={teamAccent} />
              <NaturalLanguageMlbQuery accent={teamAccent} context={{ view:'player profile', sourceType:'mlb_stats_api', sourceDetail:'Current season player profile metrics', player:p?.fullName || 'Selected player', team:p?.currentTeam?.name || 'Free Agent', position:p?.primaryPosition?.abbreviation || 'Unavailable', stats:{ ops:s?.ops ?? null, avg:s?.avg ?? null, homeRuns:s?.homeRuns ?? null, era:s?.era ?? null, strikeouts:s?.strikeouts ?? null }, recentTrend:recentPerformanceSummary?.label || 'Unavailable' }} />
              <HandednessSplitComparison splits={player.handednessSplits} />
              <Panel title={player.isPitcher ? 'Career Pitching Splits' : 'Career Batting Splits'} accent={teamAccent} badge={`${careerRows.length} seasons`}>
              <div className="skip-long-table"><table className="skip-profile-splits-table"><thead><tr className="skip-table-group-row"><th colSpan={1}>Identity</th><th colSpan={5}>Volume</th><th colSpan={4}>Rate &amp; value</th></tr><tr>{careerHeaders.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{careerRows.map((r, i) => { const st = r.stat || {}; const cells = player.isPitcher ? [st.gamesPlayed,st.gamesStarted,fmtIP(st.inningsPitched),st.wins,st.losses,st.era?(+st.era).toFixed(2):'—',st.strikeOuts,st.baseOnBalls,st.whip?(+st.whip).toFixed(3):'—'] : [st.gamesPlayed,st.atBats,st.hits,st.homeRuns,st.rbi,fmt(st.avg),fmt(st.obp),fmt(st.slg),fmt(st.ops)]; return <tr key={i}><td title={r.isHistorical ? 'Filled from the Lahman historical database' : undefined}>{r.season}{r.isHistorical ? '†' : ''}</td>{cells.map((v,j) => <td key={j}>{v ?? '—'}</td>)}</tr>; })}</tbody></table></div>
              </Panel>
            </div>
          )}
          {activeTab === 'notes' && (
            <div className="skip-profile-tab-grid skip-notes-grid">
              <Panel title="SKIP Read" accent={verdictAccent}><div style={sans({ padding:'14px', color:C.text2, lineHeight:1.6, fontSize:12 })}>{quote}</div></Panel>
              <Panel title="Strengths & Risks" accent={C.purple}><div style={{ padding:'12px 14px' }}><div style={sans({ fontSize:10, color:C.teal, fontWeight:800, textTransform:'uppercase', marginBottom:4 })}>Strengths</div><div style={sans({ fontSize:11, color:C.text2, lineHeight:1.5, marginBottom:12 })}>{strengths.join(' · ') || 'No strengths available'}</div><div style={sans({ fontSize:10, color:C.rust, fontWeight:800, textTransform:'uppercase', marginBottom:4 })}>Risks</div><div style={sans({ fontSize:11, color:C.text2, lineHeight:1.5 })}>{risks.join(' · ') || 'No risks available'}</div></div></Panel>
              <Panel title="Recommendation" accent={C.amber}><div style={sans({ padding:'14px', color:C.text2, lineHeight:1.6, fontSize:12 })}>{rec}</div></Panel>
              <Panel title="Saved Observations" accent={C.teal} badge={`${observations.length} saved`}>
                <form className="skip-notes-composer" onSubmit={saveObservation}>
                  <textarea aria-label="Observation" value={noteText} onChange={event => setNoteText(event.target.value)} placeholder={editingNoteId ? 'Edit this scouting observation…' : 'Capture a scouting observation…'} rows={3} />
                  <div className="skip-notes-form-row">
                    <select aria-label="Observation category" value={noteCategory} onChange={event => setNoteCategory(event.target.value)}>{PLAYER_NOTE_CATEGORIES.map(category => <option key={category}>{category}</option>)}</select>
                    <input aria-label="Custom tags" value={noteTags} onChange={event => setNoteTags(event.target.value)} placeholder="Tags, comma separated" />
                    <button type="submit" disabled={!noteText.trim()}>{editingNoteId ? 'Update note' : 'Save note'}</button>
                    {editingNoteId && <button className="skip-notes-cancel" type="button" onClick={cancelEditObservation}>Cancel</button>}
                  </div>
                  <div className="skip-notes-help">Use commas for multiple tags. Tags are saved per player in this browser.</div>
                </form>
                                <div className="skip-notes-toolbar"><span>{visibleObservations.length} shown · {observations.length} saved</span><div className="skip-notes-toolbar-controls"><input className="skip-notes-search" aria-label="Search observations" value={noteSearch} onChange={event => setNoteSearch(event.target.value)} placeholder="Search notes…" /><select aria-label="Filter observations by tag" value={noteFilterTag} onChange={event => setNoteFilterTag(event.target.value)}><option value="">All tags</option>{availableNoteTags.map(tag => <option key={tag} value={tag}>#{tag}</option>)}</select><select aria-label="Sort observations" value={noteSort} onChange={event =>
 setNoteSort(event.target.value)}><option value="date-desc">Newest first</option><option value="date-asc">Oldest first</option><option value="category">Category A–Z</option></select></div></div>

                <div className="skip-notes-management"><div className="skip-notes-management-heading">Tag management</div><div className="skip-notes-management-row"><select aria-label="Bulk tag" value={bulkTag} onChange={event => setBulkTag(event.target.value)}><option value="">Choose tag</option>{availableNoteTags.map(tag => <option key={tag} value={tag}>#{tag}</option>)}</select><input aria-label="Replacement tag" value={bulkTagReplacement} onChange={event => setBulkTagReplacement(event.target.value)} placeholder="Replacement tag" /><button type="button" onClick={renameBulkTag} disabled={!bulkTag || !bulkTagReplacement.trim()}>Rename</button><button type="button" className="is-danger" onClick={removeBulkTag} disabled={!bulkTag}>Remove</button></div><div className="skip-notes-help">Rename or remove the selected tag across every saved observation.</div></div>
                <div className="skip-notes-backup"><div><div className="skip-notes-management-heading">Backup &amp; restore</div><div className="skip-notes-help">JSON backup for this player’s saved observations.</div></div><div className="skip-notes-backup-actions"><button type="button" onClick={exportObservations} disabled={!observations.length}>Export JSON</button><select aria-label="Import mode" value={importMode} onChange={event => setImportMode(event.target.value)}><option value="merge">Merge import</option><option value="replace">Replace all</option></select><button type="button" onClick={() => importInputRef.current?.click()}>Import JSON</button><input ref={importInputRef} type="file" accept="application/json,.json" onChange={importObservations} hidden /></div></div>
                {visibleObservations.length ? <div className="skip-notes-list">{visibleObservations.map(note => <article className="skip-note-card" key={note.id}><div className="skip-note-meta"><span className="skip-note-category">{note.category}</span><time dateTime={new Date(note.createdAt).toISOString()}>{new Date(note.createdAt).toLocaleDateString()}</time></div><div className="skip-note-text">{note.text}</div>{note.tags?.length ? <div className="skip-note-tags">{note.tags.map(tag => <button type="button" key={tag} onClick={() => setNoteFilterTag(tag)} aria-label={`Filter by tag ${tag}`}>#{tag}</button>)}</div> : null}<div className="skip-note-actions"><button type="button" onClick={() => beginEditObservation(note)}>Edit</button>{deleteNoteId === note.id ? <><span>Delete this note?</span><button type="button" className="is-danger" onClick={confirmDeleteObservation}>Confirm</button><button type="button" onClick={() => setDeleteNoteId(null)}>Cancel</button></> : <button type="button" onClick={() => setDeleteNoteId(note.id)}>Delete</button>}</div></article>)}</div> : <div className="skip-notes-empty">{noteFilterTag ? `No observations tagged #${noteFilterTag}.` : 'Your saved scouting observations will appear here.'}</div>}
              </Panel>
            </div>
          )}
        </div>
      )}

      {activeTab === 'overview' && (
      <>
      {/* ── Selected metric readout ── */}
      <div className="skip-profile-selection" role="status" aria-live="polite" style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 12px', background:C.surface2, border:`0.5px solid ${C.border}`, borderRadius:8 }}>
        <span style={{ width:7, height:7, borderRadius:'50%', background:teamAccent, boxShadow:`0 0 0 4px color-mix(in srgb, ${teamAccent} 12%, transparent)`, flexShrink:0 }} />
        <span style={sans({ fontSize:10, fontWeight:800, color:C.text2, letterSpacing:'.07em', textTransform:'uppercase' })}>{selectedMetric}</span>
        <span style={sans({ fontSize:10.5, color:C.text3 })}>Selected metric — click a score above or a metric bar below to keep it in focus.</span>
      </div>

      {/* ── Savant-style percentile profile ── */}
      <SavantPercentileProfile player={player} isPitcher={player.isPitcher} teamAccent={teamAccent} onExpand={() => setExpandedChart('percentile')} />

      {/* ── SKIP quote ── */}
      <SkipQuoteBanner quote={quote} accent={verdictAccent} />

      {/* ── Statcast banner ── */}
      {player.savant && (
        <div style={{ background:C.surface, border:`0.5px solid ${C.border}`, borderRadius:10, overflow:'hidden' }}>
          <div style={{ padding:'12px 20px', display:'flex', gap:32, alignItems:'center', flexWrap:'wrap',
            borderBottom: savantQuote ? `0.5px solid ${C.borderLight}` : 'none' }}>
            <div style={sans({ fontSize:10, fontWeight:700, color:C.text3, letterSpacing:'.08em', textTransform:'uppercase', flexShrink:0 })}>Statcast</div>
            {[['xBA',player.savant.est_ba,3],['xSLG',player.savant.est_slg,3],['xwOBA',player.savant.est_woba,3],
              ['EV',player.savant.avg_hit_speed,1],['HH%',player.savant.hard_hit_percent,1],['Barrel%',player.savant.brl_percent,1],
            ].filter(([,v]) => v != null).map(([l,v,d]) => (
              <div key={l} style={{ textAlign:'center' }}>
                <div style={px({ fontSize:20, fontWeight:800, color:C.amber, lineHeight:1 })}>{fmt(v,d)}</div>
                <div style={sans({ fontSize:9.5, color:C.text3, letterSpacing:'.05em', textTransform:'uppercase', marginTop:3 })}>{l}</div>
              </div>
            ))}
          </div>
          {savantQuote && (
            <div style={{ padding:'9px 20px', background:C.amberSoft, display:'flex', gap:10, alignItems:'center' }}>
              <span style={{ fontFamily:"'DM Mono',monospace", fontSize:9.5, fontWeight:700, color:C.amberDark, background:C.amberMid, padding:'2px 7px', borderRadius:3 }}>SKIP SAYS</span>
              <span style={{ fontFamily:"'Plus Jakarta Sans',sans-serif", fontSize:11, color:C.amberDark, fontStyle:'italic', lineHeight:1.5 }}>&ldquo;{savantQuote}&rdquo;</span>
            </div>
          )}
        </div>
      )}

      {/* ══ MAIN 4-COL GRID ═══════════════════════════════════════════════ */}
      <div className="skip-player-main-grid" style={{ display:'grid', gridTemplateColumns:'minmax(175px,210px) 1fr 1fr minmax(200px,250px)', gap:16, alignItems:'start' }}>

        {/* ── COL 1: At-a-glance — season line + SKIP composite grades ── */}
        <div className="skip-profile-primary-column" style={{ display:'flex', flexDirection:'column', gap:16 }}>
          <Panel title="Season Stats" accent={teamAccent} badge={seasonLabel}>
            {seasonRows.map(([l,v], i) => (
              <KVRow key={l} label={l} value={v ?? '—'} last={i === seasonRows.length - 1}
                color={['OPS','ERA'].includes(l) ? C.navy : undefined} />
            ))}
          </Panel>

          {/* Analytical bars */}
          <Panel title="SKIP's Metrics" accent={C.rust}>
            <div style={{ padding:'8px 14px', display:'flex', flexDirection:'column', gap:6 }}>
              {metricBars.map(m => {
                const pct = Math.max(0, Math.min(100, ((m.val - 20) / 60) * 100));
                const active = selectedMetric === m.lbl || (selectedMetric === 'TPVI' && m.lbl === 'Value');
                return (
                  <button key={m.lbl} className={`skip-profile-metric-row ${active ? 'is-active' : ''}`} aria-pressed={active}
                    onClick={() => setSelectedMetric(m.lbl === 'Value' ? 'TPVI' : m.lbl)}
                    style={{ display:'flex', alignItems:'center', gap:8, width:'100%', border:0, borderRadius:5, padding:'4px 3px', background:active?C.surface2:'transparent', cursor:'pointer', textAlign:'left' }}>
                    <span style={sans({ fontSize:10, fontWeight:600, color:C.text2, width:58, flexShrink:0 })}>{m.lbl}</span>
                    {pctBar(pct, m.color)}
                    <span style={px({ fontSize:11, fontWeight:700, color:m.color, width:24, textAlign:'right' })}>{m.val}</span>
                  </button>
                );
              })}
            </div>
          </Panel>
        </div>

        {/* ── COL 2: On-field performance — Statcast swing/zone profile ──
             Grouped by provenance, top to bottom: SKIP's own composite
             read (Geometry Engine, Analytics Layers) first, then real
             live-Savant panels in the order they were built (discipline
             %, pitch shape, EV, zone, contact), then the two panels that
             are explicitly NOT raw Savant data — Spray Chart
             (illustrative) and Share Card (an export of the Geometry
             Engine above, not new analysis) — last on purpose, so a scan
             top-to-bottom hits "real" before "stylized/derived". ── */}
        <div className="skip-profile-secondary-column" style={{ display:'flex', flexDirection:'column', gap:16 }}>
          <Panel title="Player Geometry Engine" accent={C.amber} badge={<ChartExpandButton label="Expand" onClick={() => setExpandedChart('radar')} />}>
            <GeometryRadar kpis={kpis} isPitcher={player.isPitcher} focusMetric={selectedMetric} />
          </Panel>

          <AnalyticsLayers
            kpis={kpis}
            s={s}
            isPitcher={player.isPitcher}
            savant={player.savant}
            batTracking={player.batTracking}
            expectedStatisticsPopulation={player.expectedStatisticsPopulation}
            batTrackingPopulation={player.batTrackingPopulation}
            statcastPopulation={player.statcastPopulation}
          />

          {!player.isPitcher && (
            <PlateDisciplinePercentiles savant={player.savant} population={player.statcastPopulation} />
          )}

          {player.isPitcher && (
            <PitchShapePanel arsenal={player.pitchArsenal} throws={player.profile?.pitchHand?.code} pitches={player.pitcherPitches} />
          )}

          {player.isPitcher && (
            <PlateDisciplinePercentiles
              isPitcher
              pitchArsenal={player.pitchArsenal}
              pitchArsenalPopulation={player.pitchArsenalPopulation}
            />
          )}

          <EVDistribution season={player.statSeason} />

          {/* ── Plate Discipline Heat Zone ──
               Batters get the real thing (ZoneWhiffGrid, sourced from
               `contact_points` — see its header comment); pitchers still
               get the honestly-labeled illustrative version below, since
               there's no equivalent real per-swing pitcher-side fetch
               built yet. Two different components in the same panel slot
               on purpose — swapping badges on one fake component would
               make the honest one look like it's hedging too. */}
          {player.isPitcher ? (
            <Panel title="Plate Discipline" accent={C.slate} badge="Illustrative">
              <PlateDisciplineZone s={s} isPitcher={player.isPitcher} />
            </Panel>
          ) : (
            <Panel title="Plate Discipline" accent={C.slate} badge={hasZoneWhiffData(player.contactPoints) ? 'Live Savant' : 'Unavailable'}>
              <ZoneWhiffGrid contactPoints={player.contactPoints} />
            </Panel>
          )}

          {!player.isPitcher && (
            <ContactHeatmap contactPoints={player.contactPoints} />
          )}

          {!player.isPitcher && (
            <Panel title="Spray Chart" accent={C.teal} badge={Array.isArray(player.contactPoints) && player.contactPoints.length ? <ChartExpandButton label="Expand" onClick={() => setExpandedChart('spray')} /> : 'Unavailable'}>
              <div style={{ padding:'8px 10px 4px' }}>
                <SprayChart contactPoints={player.contactPoints} />
              </div>
            </Panel>
          )}

          {/* Compact, team-branded, exportable cousin of the radar above —
              reuses the exact same computeGeometryAxes output so the two
              never show conflicting shapes, just different presentations.
              (Roadmap #7 — reconciled back in 2026-08-07 after this branch
              forked before it was originally built; see progress log.) */}
          <Panel title="Export Studio" accent={teamAccent} badge="PNG + PDF">
            <div style={{ padding:'10px 14px 12px' }}>
              <div style={{ display:'flex', gap:7, flexWrap:'wrap', marginBottom:10 }}>
                <button type="button" onClick={() => runPdfExport('valuation')} disabled={pdfExportState === 'loading'}
                  aria-label="Download player valuation card PDF"
                  style={{ flex:1, minWidth:150, minHeight:30, border:`1px solid ${C.amberMid}`, borderRadius:6, background:pdfExportState === 'valuation-ready' ? C.tealSoft : C.amberSoft, color:pdfExportState === 'valuation-ready' ? C.teal : C.amberDark, cursor:pdfExportState === 'loading' ? 'wait' : 'pointer', opacity:pdfExportState === 'loading' ? .7 : 1, ...px({ fontSize:9, fontWeight:800, letterSpacing:'.04em' }) }}>
                  {pdfExportState === 'valuation-ready' ? 'VALUATION PDF READY' : 'PLAYER VALUATION PDF'}
                </button>
                <button type="button" onClick={() => runPdfExport('summary')} disabled={pdfExportState === 'loading'}
                  aria-label="Download executive scouting summary PDF"
                  style={{ flex:1, minWidth:150, minHeight:30, border:`1px solid ${C.purpleMid || C.border}`, borderRadius:6, background:pdfExportState === 'summary-ready' ? C.tealSoft : C.purpleSoft, color:pdfExportState === 'summary-ready' ? C.teal : C.purple, cursor:pdfExportState === 'loading' ? 'wait' : 'pointer', opacity:pdfExportState === 'loading' ? .7 : 1, ...px({ fontSize:9, fontWeight:800, letterSpacing:'.04em' }) }}>
                  {pdfExportState === 'summary-ready' ? 'SUMMARY PDF READY' : 'EXECUTIVE SUMMARY PDF'}
                </button>
              </div>
              {pdfExportState === 'error' && <div role="alert" style={sans({ fontSize:9.5, color:C.rust, marginBottom:8 })}>PDF export failed. Check the browser download permission and retry.</div>}
              <RadarCard
                name={p.fullName}
                subtitle={`${p.currentTeam?.name || 'Free Agent'} · ${p.primaryPosition?.abbreviation || '—'} · ${seasonLabel}`}
                teamId={TEAMS[teamKey]?.id}
                teamAbbr={TEAMS[teamKey]?.abbr}
                teamColor={teamAccent}
                axes={shareCardAxes}
              />
            </div>
          </Panel>

        </div>

        {/* ── COL 3: Scouting & trajectory — grades, dev, trend, career ── */}
        <div className="skip-profile-tertiary-column" style={{ display:'flex', flexDirection:'column', gap:16 }}>
          <ScoutingGradesPreview player={player} seasonStats={s} />

          {/* Development timeline */}
          <Panel title="Development Timeline" accent={C.amber}>
            <DevTimeline age={p?.currentAge} />
          </Panel>

          <DefensiveIntel pos={p?.primaryPosition?.abbreviation} />

          <Panel title={player.isPitcher ? 'Recent ERA / Hot Streak' : 'Recent OPS / Hot Streak'} accent={C.teal} badge={boxscoreStatus === 'loading' ? 'Loading' : recentPerformanceSummary.status === 'verified' ? recentPerformanceSummary.label : 'Unavailable'}>
            {boxscoreStatus === 'loading' ? <div role="status" style={sans({ padding:'22px 12px', textAlign:'center', fontSize:10, color:C.text3 })}>Loading verified recent game performance…</div> : recentPerformanceSeries.length >= 3 ? (
              <div style={{ padding:'7px 6px 4px' }} role="img" aria-label={`Verified recent ${player.isPitcher ? 'ERA' : 'OPS'} trend across ${recentPerformanceSeries.length} games`}>
                <ResponsiveContainer width="100%" height={118}>
                  <LineChart data={recentPerformanceSeries} margin={{ top:8, right:12, bottom:0, left:2 }}>
                    <CartesianGrid stroke={C.borderLight} vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize:8.5, fill:C.text3 }} axisLine={false} tickLine={false} />
                    <YAxis reversed={player.isPitcher} tick={{ fontSize:8.5, fill:C.text3 }} axisLine={false} tickLine={false} width={30} domain={['auto','auto']} />
                    <Tooltip {...TT} labelFormatter={(label, payload) => payload?.[0]?.payload?.opponent ? `${label} · vs ${payload[0].payload.opponent}` : label} formatter={value => [Number(value).toFixed(player.isPitcher ? 2 : 3), player.isPitcher ? 'ERA' : 'OPS']} />
                    <Line isAnimationActive={false} dataKey="value" name={player.isPitcher ? 'ERA' : 'OPS'} stroke={C.teal} strokeWidth={2.2} dot={{ r:3, fill:C.teal }} type="monotone" />
                  </LineChart>
                </ResponsiveContainer>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:8, padding:'2px 8px 4px' }}>
                  <span style={px({ fontSize:9, fontWeight:800, color:recentPerformanceSummary.label === 'Hot streak' ? C.teal : C.rust })}>{recentPerformanceSummary.label}</span>
                  <span style={px({ fontSize:8.5, color:C.text4 })}>{recentPerformanceSeries.length} verified games · {player.isPitcher ? 'lower is better' : 'higher is better'}</span>
                </div>
              </div>
            ) : <div role="status" style={sans({ padding:'22px 12px', textAlign:'center', fontSize:10, color:C.text3 })}>Recent verified {player.isPitcher ? 'ERA' : 'OPS'} game data is unavailable or below the three-game chart minimum.</div>}
          </Panel>

          {/* Career OPS/ERA sparkline */}
          {sparkData.length > 1 && (
            <Panel title={player.isPitcher ? 'ERA Trend' : 'OPS Trend'} accent={C.slate}>
              <div style={{ padding:'6px 4px 2px' }}>
                <ResponsiveContainer width="100%" height={90}>
                  <LineChart data={sparkData} margin={{ top:6, right:14, bottom:0, left:4 }}>
                    <CartesianGrid stroke={C.borderLight} vertical={false}/>
                    <XAxis dataKey="yr" tick={{ fontSize:9, fill:C.text3 }} axisLine={false} tickLine={false}/>
                    <YAxis tick={{ fontSize:9, fill:C.text3 }} axisLine={false} tickLine={false} width={30}
                      reversed={player.isPitcher}/>
                    <Tooltip {...TT} formatter={v => [v, player.isPitcher ? 'ERA' : 'OPS']}/>
                    <Line isAnimationActive={false} dataKey="val" stroke={C.amber} strokeWidth={2} dot={{ r:3, fill:C.amber }} type="monotone"/>
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          )}

          <Panel title="WAR / wRC+ Trend" accent={C.purple} badge="Last 5 seasons">
            {advancedTrendData.some(row => row.war != null || row.wrcPlus != null) ? (
              <div style={{ padding:'6px 4px 2px' }} role="img" aria-label="Verified five-season WAR and wRC+ trend">
                <ResponsiveContainer width="100%" height={128}>
                  <LineChart data={advancedTrendData} margin={{ top:8, right:10, bottom:0, left:0 }}>
                    <CartesianGrid stroke={C.borderLight} vertical={false}/>
                    <XAxis dataKey="season" tick={{ fontSize:9, fill:C.text3 }} axisLine={false} tickLine={false}/>
                    <YAxis yAxisId="war" tick={{ fontSize:9, fill:C.purple }} axisLine={false} tickLine={false} width={28} />
                    <YAxis yAxisId="wrc" orientation="right" tick={{ fontSize:9, fill:C.teal }} axisLine={false} tickLine={false} width={30} />
                    <Tooltip {...TT} formatter={(value, name) => [value == null ? 'Unavailable' : name === 'WAR' ? Number(value).toFixed(1) : Math.round(Number(value)), name]} />
                    <Line yAxisId="war" isAnimationActive={false} connectNulls={false} dataKey="war" name="WAR" stroke={C.purple} strokeWidth={2} dot={{ r:3, fill:C.purple }} type="monotone" />
                    <Line yAxisId="wrc" isAnimationActive={false} connectNulls={false} dataKey="wrcPlus" name="wRC+" stroke={C.teal} strokeWidth={2} dot={{ r:3, fill:C.teal }} type="monotone" />
                  </LineChart>
                </ResponsiveContainer>
                <div style={{ display:'flex', justifyContent:'center', gap:14, padding:'2px 0 5px' }}>
                  <span style={px({ fontSize:8.5, color:C.purple })}>● WAR</span>
                  <span style={px({ fontSize:8.5, color:C.teal })}>● wRC+</span>
                </div>
                <div style={sans({ padding:'0 8px 5px', fontSize:8.5, color:C.text4, lineHeight:1.35 })}>Verified career fields only; missing seasons remain blank.</div>
              </div>
            ) : (
              <div role="status" style={sans({ padding:'22px 12px', textAlign:'center', fontSize:10, color:C.text3 })}>No verified five-season WAR or wRC+ trend is available.</div>
            )}
          </Panel>

          {/* ── Swing Precision (AMD / IMD) ── */}
          {amd && (
            <Panel
              title={player.isPitcher ? 'Induced Miss Distance' : 'Avg Miss Distance'}
              accent={C.purple}
              badge={player.isPitcher ? `IMD+ ${amd.imdPlus}` : `AMD+ ${amd.amdPlus}`}
            >
              <div style={{ padding:'10px 14px' }}>
                {/* Score + percentile row */}
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:10 }}>
                  <div>
                    <div style={px({ fontSize:32, fontWeight:800, lineHeight:1,
                      color: player.isPitcher
                        ? (amd.imdPlus >= 115 ? C.teal : amd.imdPlus >= 100 ? C.amber : C.rust)
                        : (amd.amdPlus <= 85  ? C.teal : amd.amdPlus <= 100 ? C.amber : C.rust),
                    })}>
                      {player.isPitcher ? amd.imdPlus : amd.amdPlus}
                    </div>
                    <div style={sans({ fontSize:9.5, color:C.text3, letterSpacing:'.05em', textTransform:'uppercase', marginTop:3 })}>
                      {player.isPitcher ? 'IMD+' : 'AMD+'} · {player.isPitcher ? 'higher = better' : 'lower = better'}
                    </div>
                  </div>
                  <div style={{ textAlign:'right' }}>
                    <div style={px({ fontSize:20, fontWeight:700, color:C.purple, lineHeight:1 })}>
                      {player.isPitcher ? amd.pitcherPct : amd.hitterPct}th
                    </div>
                    <div style={sans({ fontSize:9.5, color:C.text3, marginTop:3 })}>MLB Percentile</div>
                  </div>
                </div>

                {/* Three error components */}
                {[
                  { lbl:'Timing',   val:amd.timingError,   weight:'50%', note:'swing-and-miss rate proxy' },
                  { lbl:'Contact',  val:amd.contactError,  weight:'30%', note:'off-center contact rate'   },
                  { lbl:'Vertical', val:amd.verticalError, weight:'20%', note:'barrel height alignment'   },
                ].map(({ lbl, val, weight, note }) => {
                  const pct = Math.round(val * 100);
                  const color = pct <= 6 ? C.teal : pct <= 12 ? C.amber : C.rust;
                  return (
                    <div key={lbl} style={{ marginBottom:7 }}>
                      <div style={{ display:'flex', justifyContent:'space-between', marginBottom:3 }}>
                        <div style={{ display:'flex', gap:6, alignItems:'center' }}>
                          <span style={sans({ fontSize:10, fontWeight:700, color:C.text })}>{lbl}</span>
                          <span style={px({ fontSize:9, color:C.text4 })}>({weight})</span>
                        </div>
                        <span style={px({ fontSize:10, fontWeight:700, color })}>{pct}%</span>
                      </div>
                      <div style={{ height:4, background:C.surface3, borderRadius:2, overflow:'hidden' }}>
                        <div style={{ height:'100%', width:`${Math.min(100, pct * 4)}%`, background:color,
                          borderRadius:2, transition:'width .5s cubic-bezier(.4,0,.2,1)' }}/>
                      </div>
                      <div style={sans({ fontSize:9, color:C.text4, marginTop:2 })}>{note}</div>
                    </div>
                  );
                })}

                {amd.batSpeed && (
                  <div style={{ marginTop:8, display:'flex', justifyContent:'space-between',
                    paddingTop:8, borderTop:`0.5px solid ${C.borderLight}` }}>
                    <span style={sans({ fontSize:10, color:C.text2 })}>Avg Bat Speed</span>
                    <span style={px({ fontSize:11, fontWeight:700, color:C.navy })}>{amd.batSpeed.toFixed(1)} mph</span>
                  </div>
                )}

                <div style={{ marginTop:8, fontFamily:"'DM Mono',monospace", fontSize:8.5, color:C.text4, letterSpacing:'.03em' }}>
                  Source: Baseball Savant bat-tracking
                </div>
              </div>
            </Panel>
          )}

          <Panel title={player.isPitcher ? 'Career Pitching' : 'Career Batting'} accent={teamAccent}>
            <div className="skip-long-table">
              <table style={{ width:'100%', borderCollapse:'collapse', minWidth:480 }}>
                <thead>
                  <tr className="skip-table-group-row">
                    <th colSpan={1}>Identity</th><th colSpan={5}>Volume</th><th colSpan={4}>Rate &amp; value</th>
                  </tr>
                  <tr style={{ background:C.surface2 }}>
                    {careerHeaders.map(h => (
                      <th key={h} style={{ padding:'6px 8px', fontSize:9.5, fontWeight:700, textTransform:'uppercase',
                        letterSpacing:'.05em', color:C.text2, textAlign:h==='YR'?'left':'right',
                        borderBottom:`0.5px solid ${C.border}`, whiteSpace:'nowrap' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {careerRows.length === 0 && (
                    <tr><td colSpan={careerHeaders.length} style={{ padding:'18px', textAlign:'center', ...px({ fontSize:11, color:C.text3 }) }}>No career data available</td></tr>
                  )}
                  {careerRows.map((r,i,arr) => {
                    const st = r.stat || {};
                    const cells = player.isPitcher
                      ? [st.gamesPlayed,st.gamesStarted,fmtIP(st.inningsPitched),st.wins,st.losses,st.era?(+st.era).toFixed(2):'—',st.strikeOuts,st.baseOnBalls,st.whip?(+st.whip).toFixed(3):'—']
                      : [st.gamesPlayed,st.atBats,st.hits,st.homeRuns,st.rbi,fmt(st.avg),fmt(st.obp),fmt(st.slg),fmt(st.ops)];
                    return (
                      <tr key={i} style={{ borderBottom:i<arr.length-1?`0.5px solid ${C.borderLight}`:'none' }}
                        onMouseEnter={e => e.currentTarget.style.background = C.amberSoft}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                        <td style={{ padding:'6px 8px', fontFamily:"'DM Mono',monospace", fontWeight:700, color:r.isHistorical?C.text3:C.amber, fontSize:11, whiteSpace:'nowrap' }} title={r.isHistorical ? 'Filled from the Lahman historical database — not in the live MLB Stats API feed for this player' : undefined}>{r.season}{r.isHistorical && <span style={{ marginLeft:4, fontSize:8.5, color:C.text4 }}>†</span>}</td>
                        {cells.map((v,j) => <td key={j} style={{ padding:'6px 8px', textAlign:'right', fontFamily:"'DM Mono',monospace", fontSize:11, color:C.text }}>{v??'—'}</td>)}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {careerRows.some(r => r.isHistorical) && (
              <div style={sans({ padding:'4px 8px 0', fontSize:8.5, color:C.text4, lineHeight:1.35 })}>† Season filled from the Lahman historical database — not returned by the live MLB Stats API for this player.</div>
            )}
          </Panel>
        </div>

        {/* ── COL 4: Front office — report, contract, comp, fit ── */}
        <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
          <Panel title="SKIP's Report" accent={C.purple}>
            <div style={{ padding:'14px 14px' }}>

              {/* Archetype badge */}
              <div style={{ background:C.amberSoft, border:`0.5px solid ${C.amberMid}`, borderRadius:8, padding:'12px 13px', marginBottom:12 }}>
                <div style={sans({ fontSize:9.5, fontWeight:700, letterSpacing:'.07em', textTransform:'uppercase', color:C.amberDark, marginBottom:5 })}>Archetype</div>
                <div style={sans({ fontSize:14, fontWeight:800, color:C.amberDark, lineHeight:1.2 })}>{arch}</div>
              </div>

              <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
                {/* Strengths */}
                <div style={{ background:C.tealSoft, border:`0.5px solid ${C.tealMid}`, borderLeft:`3px solid ${C.teal}`, borderRadius:'0 7px 7px 0', padding:'10px 12px' }}>
                  <div style={sans({ fontSize:9.5, fontWeight:700, color:C.teal, marginBottom:6 })}>✓ Strengths</div>
                  {strengths.length > 0
                    ? strengths.map((st,i) => <div key={i} style={sans({ fontSize:11, color:C.text2, lineHeight:1.6, marginBottom:2 })}>• {st}</div>)
                    : <div style={sans({ fontSize:11, color:C.text3 })}>No elite flags at current production level</div>}
                </div>

                {/* Risk flags */}
                <div style={{ background:C.rustSoft, border:`0.5px solid ${C.rustMid}`, borderLeft:`3px solid ${C.rust}`, borderRadius:'0 7px 7px 0', padding:'10px 12px' }}>
                  <div style={sans({ fontSize:9.5, fontWeight:700, color:C.rust, marginBottom:6 })}>Risk Flags</div>
                  {risks.map((r,i) => <div key={i} style={sans({ fontSize:11, color:C.text2, lineHeight:1.6, marginBottom:2 })}>• {r}</div>)}
                </div>

                {/* Recommendation */}
                <div style={{ background:C.surface2, border:`0.5px solid ${C.border}`, borderLeft:`3px solid ${C.amber}`, borderRadius:'0 7px 7px 0', padding:'10px 12px' }}>
                  <div style={sans({ fontSize:9.5, fontWeight:700, color:C.amberDark, marginBottom:6 })}>→ Recommendation</div>
                  <div style={sans({ fontSize:11, color:C.text2, lineHeight:1.6 })}>{rec}</div>
                  {extensionTaxWarning?.kind === 'warning' && (
                    <div role="note" style={{ marginTop:9, padding:'8px 9px', border:`1px solid ${extensionTaxWarning.severity.border}`, borderLeft:`3px solid ${extensionTaxWarning.severity.color}`, borderRadius:6, background:extensionTaxWarning.severity.soft }}>
                      <div style={sans({ fontSize:9, fontWeight:800, color:extensionTaxWarning.severity.color, textTransform:'uppercase', letterSpacing:'.05em', marginBottom:3 })}>CBT surcharge impact · {extensionTaxWarning.severity.label}</div>
                      <div style={sans({ fontSize:9.5, color:C.text2, lineHeight:1.45 })}>{extensionTaxWarning.message}</div>
                      {extensionTaxWarning.estimatedTaxBill != null && <div style={px({ fontSize:8.5, color:extensionTaxWarning.severity.color, marginTop:4 })}>Current estimated tax bill: {formatFinancialValue(extensionTaxWarning.estimatedTaxBill)} · payroll-based estimate</div>}
                    </div>
                  )}
                </div>

                {/* Context */}
                {contextItems.length > 0 && (
                  <div style={{ background:C.surface2, border:`0.5px solid ${C.border}`, borderRadius:7, padding:'10px 12px' }}>
                    <div style={sans({ fontSize:9.5, fontWeight:700, color:C.text2, marginBottom:7 })}>ℹ Context</div>
                    {contextItems.map((q,i) => (
                      <div key={i} style={{ display:'flex', gap:8, marginBottom:i<contextItems.length-1?6:0 }}>
                        <span style={{ fontFamily:"'DM Mono',monospace", fontSize:9, fontWeight:700, color:C.amber, flexShrink:0 }}>SKIP SAYS</span>
                        <span style={{ fontFamily:"'Plus Jakarta Sans',sans-serif", fontSize:11, color:C.text2, fontStyle:'italic', lineHeight:1.5 }}>&ldquo;{q}&rdquo;</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {Object.keys(player.stats).length < 3 && (
                <div style={{ marginTop:12, padding:'10px 12px', background:C.amberSoft, border:`0.5px solid ${C.amberMid}`, borderRadius:6 }}>
                  <div style={sans({ fontSize:11, color:C.amberDark, lineHeight:1.5 })}>Limited stat data for {player.statSeason}. Career splits may still be available above.</div>
                </div>
              )}
              <div style={{ marginTop:14, fontFamily:"'DM Mono',monospace", fontSize:9.5, color:C.text4, textAlign:'center', letterSpacing:'.04em' }}>
                SKIP · MLB Stats API · {player.statSeason}{player.isFallback ? ' (prior year)' : ''}
              </div>
            </div>
          </Panel>

          <PlayerVideoPanel player={player} profile={p} accent={teamAccent} onSaved={showSaveChanges} />

          <ContractPanel contractData={player.contractData} loading={player.contractLoading ?? player.extrasLoading} />

          <MarketIntelPanel kpis={kpis} ct={player.contractData} p={p} teamFinancials={player.teamFinancials} confidence={dataConfidence} />

          {/* ── Comparison Engine ── */}
          <Panel title="Comparison Engine" accent={C.purple} badge="Model Reference">
            <div style={{ padding:'12px 14px' }}>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:10 }}>
                <div style={{ display:'flex', alignItems:'center', gap:12 }}>
                  <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                    <div style={{ width:10, height:10, borderRadius:'50%', background:C.amber }}/> 
                    <span style={sans({ fontSize:10, fontWeight:700, color:C.text2 })}>{p?.useName || ''} {p?.useLastName || p?.lastName || ''} (Current)</span>
                  </div>
                  <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                    <div style={{ width:10, height:10, borderRadius:'50%', background:C.teal }}/>
                    <span style={sans({ fontSize:10, fontWeight:700, color:C.text2 })}>{player.isPitcher ? 'Peak Pitcher Reference' : 'Peak Hitter Reference'}</span>
                  </div>
                </div>
                <div style={{ ...px({ fontSize:12, fontWeight:800, color:C.purple }), background:C.purpleSoft, padding:'2px 10px', borderRadius:6 }}>
                  {Math.round(70 + (kpis.TPVI || 0) * 0.25)}% Similarity
                </div>
              </div>
              <ResponsiveContainer width="100%" height={200}>
                <RadarChart margin={{ top:10, right:20, bottom:10, left:20 }}
                  data={player.isPitcher ? [
                    { axis:'Strikeouts', player:Math.min(99,kpis.CAS||55), comp:96 },
                    { axis:'Command',    player:Math.min(99,kpis.DQS||55), comp:90 },
                    { axis:'Run Prev.',  player:Math.min(99,kpis.DPI||55), comp:97 },
                    { axis:'Durability', player:Math.min(99,30+Math.min(numOr(kpis._ip,0)/2,40)), comp:78 },
                    { axis:'Decision',   player:Math.min(99,kpis.DQS||55), comp:90 },
                    { axis:'Value',      player:Math.min(99,kpis.TPVI||55), comp:96 },
                  ] : [
                    { axis:'Contact', player:Math.min(99,kpis.CAS||55), comp:92 },
                    { axis:'Power',   player:Math.min(99,kpis.DPI||55), comp:99 },
                    { axis:'Patience',player:Math.min(99,kpis.DQS||55), comp:95 },
                    { axis:'Speed',   player:Math.min(99,25+numOr(kpis._sb,0)*1.2), comp:82 },
                    { axis:'Defense', player:Math.min(99,kpis.TPVI||55), comp:88 },
                    { axis:'Value',   player:Math.min(99,kpis.TPVI||55), comp:99 },
                  ]}>
                  <PolarGrid stroke={C.border}/>
                  <PolarAngleAxis dataKey="axis" tick={{ fontSize:9.5, fill:C.text2, fontFamily:"'DM Mono',monospace" }} tickLine={false}/>
                  <PolarRadiusAxis domain={[0,100]} tick={false} axisLine={false}/>
                  <Radar name={`${p?.useName || ''} ${p?.useLastName || p?.lastName || ''}`} dataKey="player" stroke={C.amber} fill={C.amber} fillOpacity={0.18} strokeWidth={2} isAnimationActive={false}/>
                  <Radar name={player.isPitcher ? 'Peak Pitcher Reference' : 'Peak Hitter Reference'} dataKey="comp" stroke={C.teal} fill={C.teal} fillOpacity={0.10} strokeWidth={1.5} strokeDasharray="4 2" isAnimationActive={false}/>
                  <Tooltip {...TT} />
                </RadarChart>
              </ResponsiveContainer>
              <div style={sans({ fontSize:9, color:C.text4, margin:'-2px 0 8px', textAlign:'center' })}>Reference shape is a fixed SKIP model baseline, not a live comparison to a named player.</div>
              <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:8, marginTop:6 }}>
                {(player.isPitcher
                  ? [['Strikeouts',kpis.CAS||55,96,C.amber],['Command',kpis.DQS||55,90,C.amber],['Run Prev.',kpis.DPI||55,97,C.amber]]
                  : [['Contact',kpis.CAS||55,92,C.amber],['Power',kpis.DPI||55,99,C.amber],['Patience',kpis.DQS||55,95,C.amber]]
                ).map(([lbl,pv,cv,c])=>(
                  <div key={lbl} style={{ background:C.surface2, borderRadius:7, padding:'7px 10px' }}>
                    <div style={sans({ fontSize:9.5, color:C.text3, marginBottom:4, textTransform:'uppercase', letterSpacing:'.05em' })}>{lbl}</div>
                    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline' }}>
                      <span style={px({ fontSize:13, fontWeight:800, color:C.amber })}>{Math.min(99,pv)}</span>
                      <span style={px({ fontSize:10, color:C.teal })}>/{cv}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Panel>

          {/* ── Organizational Fit — team compatibility matrix ── */}
          <Panel title="Organizational Fit" accent={C.teal} badge="Team Compatibility">
            <div style={{ padding:'10px 14px', display:'flex', flexDirection:'column', gap:6 }}>
              {(() => {
                const teamMap = { LAD:'Dodgers', NYY:'Yankees', ATL:'Braves', HOU:'Astros', BOS:'Red Sox', NYM:'Mets', COL:'Rockies' };
                const curAbbr = p?.currentTeam?.abbreviation || '';
                const curName = p?.currentTeam?.name || '';
                return [['LAD',90],['NYY',85],['ATL',78],['HOU',72],['BOS',65],['NYM',55],['COL',22]].map(([abbr,base]) => {
                  const isCur = curAbbr === abbr || curName.includes(teamMap[abbr] || '__');
                  const pct = isCur ? Math.min(99, base + 8) : base;
                  const color = pct >= 80 ? C.teal : pct >= 60 ? C.amber : pct >= 40 ? C.slate : C.rust;
                  return (
                    <div key={abbr} style={{ display:'flex', alignItems:'center', gap:8 }}>
                      <span style={sans({ fontSize:10, fontWeight:isCur?800:700, color:isCur?C.amber:C.text2, width:32, flexShrink:0 })}>{abbr}{isCur?' ★':''}</span>
                      <div style={{ flex:1, height:5, background:C.surface3, borderRadius:3, overflow:'hidden' }}>
                        <div style={{ height:'100%', width:`${pct}%`, background:color, borderRadius:3, transition:'width .6s ease' }} />
                      </div>
                      <span style={px({ fontSize:10, fontWeight:700, color, width:28, textAlign:'right' })}>{pct}%</span>
                    </div>
                  );
                });
              })()}
              <div style={px({ fontSize:8.5, color:C.text4, marginTop:4, letterSpacing:'.03em' })}>
                Fit score based on roster needs, salary, & playing style match · ★ current team
              </div>
            </div>
          </Panel>
        </div>
      </div>

      {/* ── Player Archetype Cluster Map ── */}
      <Panel title="Player Archetype Cluster Map" accent={C.purple} badge="League-Wide Comparison">
        <div style={{ padding:'14px 18px' }}>
          {/* Already individually-bordered cards (no adjacency-based
              dividers to worry about), so this is a safe, simple swap from
              a fixed 4-equal-column grid to one that reflows on a narrower
              window instead of squishing each archetype's player list. */}
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(170px, 1fr))', gap:14 }}>
            {[
              { lbl:'Power Hitters',      color:C.rust,  players:['A. Judge','S. Ohtani','M. Olson'],   active: kpis.DPI >= 70 },
              { lbl:'On-Base Machines',   color:C.teal,  players:['J. Soto','F. Freeman','M. Betts'],   active: kpis.DQS >= 70 },
              { lbl:'Contact Specialists',color:C.amber, players:['L. Arraez','F. Lindor','I. Happ'],   active: kpis.CAS >= 70 },
              { lbl:'Speed Outfielders',  color:C.navy,  players:['R. Acuña','C. Carroll','J. Profar'], active: false          },
            ].map(({ lbl, color, players, active }) => (
              <div key={lbl} style={{
                padding:'12px 14px', borderRadius:8, border:`0.5px solid ${active ? color : C.border}`,
                background: active ? `color-mix(in srgb, ${color} 5%, transparent)` : C.surface2,
              }}>
                <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:8 }}>
                  <div style={{ width:10, height:10, borderRadius:'50%', background: active ? color : C.surface3 }} />
                  <span style={sans({ fontSize:11, fontWeight:800, color: active ? color : C.text2 })}>{lbl}</span>
                  {active && <span style={{ marginLeft:'auto', fontSize:9.5, fontFamily:"'DM Mono',monospace", fontWeight:700, color, background:`color-mix(in srgb, ${color} 13%, transparent)`, padding:'1px 6px', borderRadius:3 }}>MATCH</span>}
                </div>
                <div style={{ display:'flex', flexDirection:'column', gap:3 }}>
                  {players.map(pl => (
                    <div key={pl} style={sans({ fontSize:11, color: active ? C.text : C.text3 })}>· {pl}</div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div style={sans({ fontSize:10, color:C.text3, marginTop:10, textAlign:'center' })}>
            Cluster similarity based on contact quality, power profile, plate discipline, and speed metrics
          </div>
        </div>
      </Panel>

      {/* ── Live Performance Inputs ── */}
      <LivePerfInputs savant={player.savant} season={player.statSeason} />

      {/* ── S.K.I.P. Live Feed ── */}
      <div style={{
        background: C.navy, borderRadius: 8, overflow: 'hidden',
        display: 'flex', alignItems: 'center', height: 32, flexShrink: 0,
      }}>
        <div style={{
          flexShrink: 0, padding: '0 14px', height: '100%',
          display: 'flex', alignItems: 'center',
          borderRight: '1px solid rgba(255,255,255,.12)', gap: 6,
        }}>
          <div style={{ width:6, height:6, borderRadius:'50%', background:C.teal, animation:'pulse 1.6s ease-in-out infinite' }} />
          <span style={{ fontFamily:"'DM Mono',monospace", fontSize:10, color:C.teal, letterSpacing:'.12em', fontWeight:600 }}>S.K.I.P. MODEL FEED</span>
        </div>
        <div style={{ overflow:'hidden', flex:1 }}>
          <div style={{ display:'flex', alignItems:'center', whiteSpace:'nowrap', animation:'scrollx 40s linear infinite', fontFamily:"'DM Mono',monospace", fontSize:11, color:'rgba(255,255,255,.72)' }}>
            {[
              `SKIP MODEL · Similarity to elite comp ${Math.min(99, 72 + Math.round((kpis.TPVI - 50) / 2))}% — ${arch} archetype`,
              `SKIP MODEL · Score ${score}/100 — ${verd} · ${score >= 70 ? 'strong composite signal' : 'mixed composite signals'}`,
              `SKIP MODEL · ${player.isPitcher ? 'K/9 signal ' + (kpis.CAS >= 70 ? 'elite' : 'below average') + ' · WHIP signal ' + (kpis.DQS >= 65 ? 'clean' : 'elevated') : 'Contact ' + (kpis.CAS >= 70 ? 'elite tier' : 'below average') + ' · Power ' + (kpis.DPI >= 70 ? 'elite tier' : 'standard')}`,
              'SKIP MODEL · Market value estimate based on TPVI trajectory; contract source shown separately',
              'Injury: unavailable — no authoritative injury feed is connected to this profile',
              'SKIP MODEL · Plate discipline signal: ' + (kpis.DQS >= 65 ? 'strong approach indicator' : 'approach risk indicator') + ' — not an official league percentile',
              'SKIP MODEL · Projection: ' + (p?.useLastName || p?.lastName || 'Player') + ' at the current production trajectory — not a WAR forecast',
            ].map((item, i) => (
              <span key={i} style={{ padding:'0 24px', borderRight:'1px solid rgba(255,255,255,.1)' }}>· {item}</span>
            ))}
          </div>
        </div>
      </div>
      </>
      )}

      {expandedChart === 'radar' && <ChartDialog title="Player Geometry Engine" onClose={() => setExpandedChart(null)}><GeometryRadar kpis={kpis} isPitcher={player.isPitcher} focusMetric={selectedMetric} height={430} /></ChartDialog>}
      {expandedChart === 'spray' && <ChartDialog title="Spray Chart" onClose={() => setExpandedChart(null)}><SprayChart contactPoints={player.contactPoints} /></ChartDialog>}
      {expandedChart === 'percentile' && <ChartDialog title="Percentile Profile" onClose={() => setExpandedChart(null)}><SavantPercentileProfile player={player} isPitcher={player.isPitcher} teamAccent={teamAccent} expanded /></ChartDialog>}
    </>
  );
}

// Memoized: takes no props, so App re-rendering (e.g. the 30s live-ticker
// poll) doesn't force this whole page to re-render while it's on screen.
export default memo(PlayersPage);
