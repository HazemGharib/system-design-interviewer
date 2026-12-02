import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Lang } from '../types';
import type { AwsCategoryId, AwsServiceJson, AwsServicesJson } from '../content/types';
import { getGlossaryTerm, loadAwsServices } from '../content/loadContent';
import { localizedText, t } from '../i18n';
import {
  awsProgress,
  filterAwsServices,
  findAwsService,
  toggleAwsKnown,
  type AwsKnownFilter,
} from '../interactive/awsFilter';

interface Props {
  lang: Lang;
  serviceId?: string | null;
  known: Record<string, boolean>;
  onKnownChange: (next: Record<string, boolean>) => void;
  onBack: () => void;
  onToggleLang: () => void;
  onOpenTerm: (termId: string) => void;
  onOpenService: (id: string) => void;
  onOpenCheatsheet: () => void;
  onOpenGlossary: () => void;
  onOpenPitfalls: () => void;
}

const UI = {
  title: { ar: 'قاموس AWS', en: 'AWS Dictionary' },
  subtitle: {
    ar: 'خدمات أمازون ويب سيرفسز (AWS) بلغة بسيطة للمبتدئين — مع أمثلة، متى تستخدمها، ومتى لأ، ورابط للتوثيق الرسمي.',
    en: 'Amazon Web Services explained for beginners — with examples, when to use / when not to, and official docs links.',
  },
  search: { ar: 'ابحث في خدمات AWS…', en: 'Search AWS services…' },
  back: { ar: 'رجوع', en: 'Back' },
  allCategories: { ar: 'الكل', en: 'All' },
  knownAll: { ar: 'الكل', en: 'All' },
  knownOnly: { ar: 'عرفتها', en: 'I know' },
  unknownOnly: { ar: 'لسه', en: 'Still learning' },
  iKnow: { ar: 'عرفت دي', en: 'I know this' },
  progress: { ar: 'التقدّم', en: 'Progress' },
  results: { ar: 'نتيجة', en: 'results' },
  loading: { ar: 'بيحمّل…', en: 'Loading…' },
  notFound: { ar: 'الخدمة مش موجودة.', en: 'Service not found.' },
  openItem: { ar: 'افتح', en: 'Open' },
  officialDocs: { ar: 'التوثيق الرسمي', en: 'Official docs' },
  keyDetails: { ar: 'تفاصيل مهمة', en: 'Key details' },
  whenToUse: { ar: 'استخدمها لما', en: 'When to use' },
  whenNotToUse: { ar: 'متستخدمهاش لما', en: 'When not to use' },
  compareWith: { ar: 'قارن مع', en: 'Compare with' },
  relatedServices: { ar: 'خدمات مرتبطة', en: 'Related services' },
  relatedTerms: { ar: 'مصطلحات مرتبطة', en: 'Related terms' },
  pricing: { ar: 'التسعير', en: 'Pricing' },
  doThis: { ar: 'اعمل كده ✅', en: 'Do this ✅' },
  dontThis: { ar: 'متعملش كده ❌', en: 'Don’t do this ❌' },
  copy: { ar: 'نسخ', en: 'Copy' },
  copied: { ar: 'اتنسخ', en: 'Copied' },
  wrapOn: { ar: 'لف السطر', en: 'Wrap' },
  wrapOff: { ar: 'تمرير', en: 'Scroll' },
  scrollHint: { ar: 'اسحب يمين عشان تشوف باقي الكود', en: 'Swipe sideways for the rest of the code' },
  startHere: { ar: 'ابدأ من هنا', en: 'Start here' },
} as const;

const btn: CSSProperties = {
  padding: '10px 14px',
  borderRadius: 10,
  border: '1px solid var(--border-default)',
  background: 'var(--bg-elevated)',
  color: 'var(--text-primary)',
  fontWeight: 600,
  fontSize: '0.8125rem',
  cursor: 'pointer',
  minHeight: 40,
  touchAction: 'manipulation',
};

export function AwsDictionary({
  lang,
  serviceId,
  known,
  onKnownChange,
  onBack,
  onToggleLang,
  onOpenTerm,
  onOpenService,
  onOpenCheatsheet,
  onOpenGlossary,
  onOpenPitfalls,
}: Props) {
  const [data, setData] = useState<AwsServicesJson | null>(null);
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState<AwsCategoryId | 'all'>('all');
  const [knownFilter, setKnownFilter] = useState<AwsKnownFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadAwsServices().then(d => {
      if (!cancelled) setData(d);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!serviceId || !data) return;
    document.getElementById(`aws-${serviceId}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [serviceId, data]);

  const total = data?.services.length ?? 0;
  const progress = awsProgress(total, known);

  const groups = useMemo(() => {
    if (!data) return [];
    return filterAwsServices(data, { categoryId, query, knownFilter, known, lang });
  }, [data, categoryId, query, knownFilter, known, lang]);

  const resultCount = groups.reduce((n, g) => n + g.services.length, 0);

  const copyCode = async (key: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(c => (c === key ? null : c)), 1600);
    } catch { /* ignore */ }
  };

  const shell = (children: ReactNode) => (
    <div className="aws-page" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="aws-page__nav">
        <button type="button" onClick={onBack} style={btn}>{localizedText(UI.back, lang)}</button>
        <button type="button" onClick={onToggleLang} style={btn}>{lang === 'ar' ? 'English' : 'عربي'}</button>
        <button type="button" onClick={onOpenCheatsheet} style={btn}>{t('cheatsheet', lang)}</button>
        <button type="button" onClick={onOpenGlossary} style={btn}>{t('glossary', lang)}</button>
        <button type="button" onClick={onOpenPitfalls} style={btn}>{t('pitfallsTips', lang)}</button>
      </div>
      {children}
    </div>
  );

  if (!data) {
    return shell(<p style={{ color: 'var(--text-secondary)' }}>{localizedText(UI.loading, lang)}</p>);
  }

  if (serviceId) {
    const found = findAwsService(data, serviceId);
    return shell(
      <>
        <div className="aws-page__nav" style={{ marginTop: -4 }}>
          <button type="button" onClick={() => { location.hash = '#/aws'; }} style={btn}>
            {localizedText(UI.title, lang)}
          </button>
        </div>
        {!found ? (
          <p>{localizedText(UI.notFound, lang)}</p>
        ) : (
          <AwsCard
            service={found.service}
            categoryTitle={localizedText(found.category.title, lang)}
            startHere={localizedText(found.category.startHere, lang)}
            lang={lang}
            known={!!known[found.service.id]}
            onToggleKnown={() => onKnownChange(toggleAwsKnown(known, found.service.id))}
            onOpenTerm={onOpenTerm}
            onOpenService={onOpenService}
            data={data}
            copiedId={copiedId}
            onCopy={copyCode}
          />
        )}
      </>,
    );
  }

  return shell(
    <>
      <header className="aws-page__header">
        <h1>{localizedText(UI.title, lang)}</h1>
        <p>{localizedText(UI.subtitle, lang)}</p>
        <div className="aws-progress" role="status" aria-live="polite">
          <span>{localizedText(UI.progress, lang)}: {progress.knownCount}/{progress.total} ({progress.percent}%)</span>
          <div className="aws-progress__bar" aria-hidden>
            <div className="aws-progress__fill" style={{ width: `${progress.percent}%` }} />
          </div>
        </div>
      </header>

      <div className="aws-toolbar">
        <input
          className="aws-search"
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={localizedText(UI.search, lang)}
          aria-label={localizedText(UI.search, lang)}
        />
        <div className="aws-seg" role="tablist" aria-label={localizedText(UI.title, lang)}>
          {([
            ['all', localizedText(UI.allCategories, lang)],
            ...data.categories.map(c => [c.id, localizedText(c.title, lang)] as const),
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={categoryId === id}
              className={`aws-seg__btn${categoryId === id ? ' is-active' : ''}`}
              onClick={() => setCategoryId(id as AwsCategoryId | 'all')}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="aws-seg aws-seg--known" role="group" aria-label={localizedText(UI.iKnow, lang)}>
          {([
            ['all', localizedText(UI.knownAll, lang)],
            ['known', localizedText(UI.knownOnly, lang)],
            ['unknown', localizedText(UI.unknownOnly, lang)],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`aws-seg__btn${knownFilter === id ? ' is-active' : ''}`}
              aria-pressed={knownFilter === id}
              onClick={() => setKnownFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="aws-count">{resultCount} {localizedText(UI.results, lang)}</p>
      </div>

      {groups.map(({ category, services }) => (
        <section key={category.id} className="aws-section" id={`aws-cat-${category.id}`}>
          <h2 className="aws-section__title">{localizedText(category.title, lang)}</h2>
          <p className="aws-section__hint">
            <strong>{localizedText(UI.startHere, lang)}:</strong>{' '}
            {localizedText(category.startHere, lang)}
          </p>
          <div className="aws-list">
            {services.map(service => (
              <AwsCard
                key={service.id}
                service={service}
                categoryTitle={localizedText(category.title, lang)}
                startHere={localizedText(category.startHere, lang)}
                lang={lang}
                known={!!known[service.id]}
                onToggleKnown={() => onKnownChange(toggleAwsKnown(known, service.id))}
                onOpenTerm={onOpenTerm}
                onOpenService={onOpenService}
                data={data}
                copiedId={copiedId}
                onCopy={copyCode}
                compact
              />
            ))}
          </div>
        </section>
      ))}
    </>,
  );
}

function AwsCard({
  service,
  categoryTitle,
  startHere,
  lang,
  known,
  onToggleKnown,
  onOpenTerm,
  onOpenService,
  data,
  copiedId,
  onCopy,
  compact,
}: {
  service: AwsServiceJson;
  categoryTitle: string;
  startHere: string;
  lang: Lang;
  known: boolean;
  onToggleKnown: () => void;
  onOpenTerm: (id: string) => void;
  onOpenService: (id: string) => void;
  data: AwsServicesJson;
  copiedId: string | null;
  onCopy: (key: string, code: string) => void;
  compact?: boolean;
}) {
  const title = localizedText(service.name, lang);
  const related = service.relatedServiceIds
    .map(id => data.services.find(s => s.id === id))
    .filter(Boolean) as AwsServiceJson[];

  return (
    <article
      id={`aws-${service.id}`}
      className={`aws-card${known ? ' is-known' : ''}${compact ? ' is-compact' : ''}`}
    >
      <div className="aws-card__top">
        <div>
          <p className="aws-card__cat">{categoryTitle}</p>
          <h3 className="aws-card__title">
            <a className="aws-card__deeplink" href={`#/aws/${service.id}`}>
              {title}
            </a>
          </h3>
        </div>
        <label className="aws-know">
          <input
            type="checkbox"
            checked={known}
            onChange={onToggleKnown}
            aria-label={`${localizedText(UI.iKnow, lang)}: ${title}`}
          />
          <span>{localizedText(UI.iKnow, lang)}</span>
        </label>
      </div>

      <p className="aws-card__summary">{localizedText(service.summary, lang)}</p>
      <p className="aws-card__pricing">
        <span>{localizedText(UI.pricing, lang)}</span>
        <span className="aws-chip">{localizedText(service.pricingModel, lang)}</span>
      </p>

      {!compact && (
        <>
          <p className="aws-card__body">{localizedText(service.whatItIs, lang)}</p>

          <BulletBlock title={localizedText(UI.keyDetails, lang)} items={service.keyDetails[lang]} />
          <BulletBlock title={localizedText(UI.whenToUse, lang)} items={service.whenToUse[lang]} />
          <BulletBlock title={localizedText(UI.whenNotToUse, lang)} items={service.whenNotToUse[lang]} />

          <div className="aws-block">
            <h4>{localizedText(UI.compareWith, lang)}</h4>
            <p>{localizedText(service.compareWith, lang)}</p>
          </div>

          <p className="aws-section__hint" style={{ marginTop: 8 }}>
            <strong>{localizedText(UI.startHere, lang)}:</strong> {startHere}
          </p>

          {service.example && (
            <div className="aws-duo">
              <CodeBlock
                tone="do"
                uiLang={lang}
                label={localizedText(UI.doThis, lang)}
                code={service.example.do.code}
                copyLabel={copiedId === `${service.id}-do` ? localizedText(UI.copied, lang) : localizedText(UI.copy, lang)}
                onCopy={() => onCopy(`${service.id}-do`, service.example!.do.code)}
              />
              <CodeBlock
                tone="dont"
                uiLang={lang}
                label={localizedText(UI.dontThis, lang)}
                code={service.example.dont.code}
                copyLabel={copiedId === `${service.id}-dont` ? localizedText(UI.copied, lang) : localizedText(UI.copy, lang)}
                onCopy={() => onCopy(`${service.id}-dont`, service.example!.dont.code)}
              />
            </div>
          )}
        </>
      )}

      <div className="aws-card__links">
        <a className="aws-docs" href={service.docsUrl} target="_blank" rel="noreferrer">
          {localizedText(UI.officialDocs, lang)} ↗
        </a>
        {compact && (
          <a className="aws-card__open" href={`#/aws/${service.id}`}>
            {localizedText(UI.openItem, lang)} →
          </a>
        )}
      </div>

      {!compact && related.length > 0 && (
        <div className="aws-related">
          <span className="aws-related__label">{localizedText(UI.relatedServices, lang)}:</span>
          <div className="aws-related__links">
            {related.map(s => (
              <button key={s.id} type="button" className="aws-related__btn" onClick={() => onOpenService(s.id)}>
                {localizedText(s.name, lang)}
              </button>
            ))}
          </div>
        </div>
      )}

      {!compact && service.termIds.length > 0 && (
        <div className="aws-related">
          <span className="aws-related__label">{localizedText(UI.relatedTerms, lang)}:</span>
          <div className="aws-related__links">
            {service.termIds.map(tid => {
              const term = getGlossaryTerm(tid);
              if (!term) return null;
              return (
                <a
                  key={tid}
                  href={`#/glossary/${tid}`}
                  onClick={(e) => { e.preventDefault(); onOpenTerm(tid); }}
                >
                  {localizedText(term.name, lang)}
                </a>
              );
            })}
          </div>
        </div>
      )}
    </article>
  );
}

function BulletBlock({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="aws-block">
      <h4>{title}</h4>
      <ul>
        {items.map((item, i) => <li key={i}>{item}</li>)}
      </ul>
    </div>
  );
}

function CodeBlock({
  tone,
  uiLang,
  label,
  code,
  copyLabel,
  onCopy,
}: {
  tone: 'do' | 'dont';
  uiLang: Lang;
  label: string;
  code: string;
  copyLabel: string;
  onCopy: () => void;
}) {
  const [wrap, setWrap] = useState(false);
  const [canScroll, setCanScroll] = useState(false);
  const preRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const el = preRef.current;
    if (!el || wrap) {
      setCanScroll(false);
      return;
    }
    const measure = () => setCanScroll(el.scrollWidth > el.clientWidth + 2);
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [code, wrap]);

  return (
    <div className={`aws-code aws-code--${tone}${wrap ? ' is-wrap' : ''}${canScroll ? ' is-scrollable' : ''}`}>
      <div className="aws-code__head">
        <strong>{label}</strong>
        <div className="aws-code__meta">
          <span className="aws-code__lang">ts</span>
          <button type="button" className="aws-code__copy" aria-pressed={wrap} onClick={() => setWrap(v => !v)}>
            {wrap ? localizedText(UI.wrapOff, uiLang) : localizedText(UI.wrapOn, uiLang)}
          </button>
          <button type="button" className="aws-code__copy" onClick={onCopy}>{copyLabel}</button>
        </div>
      </div>
      <div className="aws-code__body">
        <pre ref={preRef} dir="ltr" className={`aws-code__pre${wrap ? ' is-wrap' : ''}`}>
          <code>{code}</code>
        </pre>
        {canScroll && !wrap && (
          <p className="aws-code__hint">{localizedText(UI.scrollHint, uiLang)}</p>
        )}
      </div>
    </div>
  );
}
