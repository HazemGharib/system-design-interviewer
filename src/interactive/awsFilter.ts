import type { Lang } from '../types';
import type { AwsCategoryId, AwsCategoryJson, AwsServiceJson, AwsServicesJson } from '../content/types';

export type AwsKnownFilter = 'all' | 'known' | 'unknown';

export function findAwsService(data: AwsServicesJson, id: string): {
  category: AwsCategoryJson;
  service: AwsServiceJson;
} | null {
  const service = data.services.find(s => s.id === id);
  if (!service) return null;
  const category = data.categories.find(c => c.id === service.category);
  if (!category) return null;
  return { category, service };
}

export function filterAwsServices(
  data: AwsServicesJson,
  opts: {
    categoryId: AwsCategoryId | 'all';
    query: string;
    knownFilter: AwsKnownFilter;
    known: Record<string, boolean>;
    lang: Lang;
  },
): { category: AwsCategoryJson; services: AwsServiceJson[] }[] {
  const q = opts.query.trim().toLowerCase();
  const cats = opts.categoryId === 'all'
    ? data.categories
    : data.categories.filter(c => c.id === opts.categoryId);

  return cats
    .map(category => {
      const services = data.services.filter(s => {
        if (s.category !== category.id) return false;
        if (opts.knownFilter === 'known' && !opts.known[s.id]) return false;
        if (opts.knownFilter === 'unknown' && opts.known[s.id]) return false;
        if (!q) return true;
        const hay = [
          s.id,
          s.name.ar,
          s.name.en,
          s.summary.ar,
          s.summary.en,
          s.whatItIs.ar,
          s.whatItIs.en,
          s.compareWith.ar,
          s.compareWith.en,
          s.pricingModel.ar,
          s.pricingModel.en,
          s.docsUrl,
          ...s.keyDetails.ar,
          ...s.keyDetails.en,
          ...s.whenToUse.ar,
          ...s.whenToUse.en,
          ...s.whenNotToUse.ar,
          ...s.whenNotToUse.en,
          ...s.tags,
          ...s.termIds,
          ...s.relatedServiceIds,
        ].join(' ').toLowerCase();
        return hay.includes(q);
      });
      return { category, services };
    })
    .filter(g => g.services.length > 0);
}

export function awsProgress(total: number, known: Record<string, boolean>): {
  knownCount: number;
  total: number;
  percent: number;
} {
  const knownCount = Object.values(known).filter(Boolean).length;
  const safeTotal = Math.max(0, total);
  const percent = safeTotal === 0 ? 0 : Math.round((Math.min(knownCount, safeTotal) / safeTotal) * 100);
  return { knownCount: Math.min(knownCount, safeTotal), total: safeTotal, percent };
}

export function toggleAwsKnown(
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
