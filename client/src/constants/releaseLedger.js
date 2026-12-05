export const RELEASE_LEDGER = [
  {
    id: '6529265',
    date: '2026-08-26',
    title: 'Master debugging and code-improvement release',
    summary: 'Audited runtime behavior, client request paths, source guards, and static checks across the synchronized mainline.',
    tags: ['Quality gate', 'Runtime audit'],
  },
  {
    id: '56ae0aa',
    date: '2026-08-26',
    title: 'WAR methodology release tracker',
    summary: 'Recorded the compatible source-transparent WAR methodology enhancement after its validated release work.',
    tags: ['sWAR', 'Methodology'],
  },
  {
    id: '6c6ca0b',
    date: '2026-08-26',
    title: 'WAR methodology workspace',
    summary: 'Added a dedicated Knowledge workspace that labels WAR guidance as conceptual methodology rather than live player data.',
    tags: ['Knowledge', 'Source scope'],
  },
  {
    id: 'f0a3529',
    date: '2026-08-26',
    title: 'sWAR disagreement tracker',
    summary: 'Recorded the validated source-disagreement review cue for transparent WAR comparisons.',
    tags: ['sWAR', 'Review cue'],
  },
  {
    id: 'c57de0b',
    date: '2026-08-26',
    title: 'sWAR disagreement indicator',
    summary: 'Added a compact indicator only when independently verified source values materially differ.',
    tags: ['sWAR', 'Source variance'],
  },
  {
    id: '81ed956',
    date: '2026-08-26',
    title: 'sWAR source-detail drawer',
    summary: 'Published exact verified inputs, provider names, and calculation explanations for the source-transparent WAR display.',
    tags: ['sWAR', 'Provenance'],
  },
  {
    id: 'c55f914',
    date: '2026-08-26',
    title: 'Data-foundation hardening',
    summary: 'Added source-versioned player, team, venue, and game record foundations plus conservative provider request leases.',
    tags: ['Data foundation', 'Provider safety'],
  },
];

export const RELEASE_LEDGER_SCOPE = {
  branch: 'main',
  currentCommit: '6529265',
  source: 'Synchronized managed repository history',
  updateRule: 'Entries are added only after a change is accepted into main; local work in progress is not shown as a published release.',
};

export function summarizeReleaseLedger(entries = RELEASE_LEDGER) {
  const valid = Array.isArray(entries) ? entries.filter(entry => entry?.id && entry?.date && entry?.title) : [];
  return { count: valid.length, latest: valid[0] || null };
}
