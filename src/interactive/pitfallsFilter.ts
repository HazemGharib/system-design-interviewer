import type { Lang } from '../types';
import type { PitfallItemJson, PitfallSectionJson, PitfallsJson } from '../content/types';

export type PitfallSectionId = PitfallSectionJson['id'];

export type PitfallKnownFilter = 'all' | 'known' | 'unknown';

export function allPitfallItems(data: PitfallsJson): PitfallItemJson[] {
  return data.sections.flatMap(s => s.items);
}

export function findPitfallItem(data: PitfallsJson, id: string): {
  section: PitfallSectionJson;
  item: PitfallItemJson;
} | null {
  for (const section of data.sections) {
    const item = section.items.find(i => i.id === id);
    if (item) return { section, item };
  }
  return null;
}

export function filterPitfallItems(
  items: PitfallItemJson[],
  opts: {
    query: string;
    knownFilter: PitfallKnownFilter;
    known: Record<string, boolean>;
    lang: Lang;
  },
): PitfallItemJson[] {
  const q = opts.query.trim().toLowerCase();
  return items.filter(item => {
    if (opts.knownFilter === 'known' && !opts.known[item.id]) return false;
    if (opts.knownFilter === 'unknown' && opts.known[item.id]) return false;
    if (!q) return true;
    const hay = [
      item.id,
      item.title.ar,
      item.title.en,
      item.explanation.ar,
      item.explanation.en,
      item.do.code,
      item.dont.code,
      item.do.complexity || '',
      item.dont.complexity || '',
      ...item.tags,
      ...item.termIds,
    ].join(' ').toLowerCase();
    return hay.includes(q);
  });
}

export function filterPitfallSections(
  data: PitfallsJson,
  opts: {
    sectionId: PitfallSectionId | 'all';
    query: string;
    knownFilter: PitfallKnownFilter;
    known: Record<string, boolean>;
    lang: Lang;
  },
): PitfallSectionJson[] {
  const sections = opts.sectionId === 'all'
    ? data.sections
    : data.sections.filter(s => s.id === opts.sectionId);
  return sections
    .map(s => ({
      ...s,
      items: filterPitfallItems(s.items, opts),
    }))
    .filter(s => s.items.length > 0);
}

export function pitfallsProgress(total: number, known: Record<string, boolean>): {
  knownCount: number;
  total: number;
  percent: number;
} {
  const knownCount = Object.values(known).filter(Boolean).length;
  const safeTotal = Math.max(0, total);
  const percent = safeTotal === 0 ? 0 : Math.round((Math.min(knownCount, safeTotal) / safeTotal) * 100);
  return { knownCount: Math.min(knownCount, safeTotal), total: safeTotal, percent };
}

export function togglePitfallKnown(
  known: Record<string, boolean>,
  id: string,
  value?: boolean,
): Record<string, boolean> {
  const next = { ...known };
  const on = value ?? !next[id];
  if (on) next[id] = true;
  else delete next[id];
  return next;
}
