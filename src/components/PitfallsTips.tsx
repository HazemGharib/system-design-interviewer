import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Lang } from '../types';
import type { PitfallItemJson, PitfallsJson } from '../content/types';
import { getGlossaryTerm, loadPitfalls } from '../content/loadContent';
import { localizedText, t } from '../i18n';
import {
  allPitfallItems,
  filterPitfallSections,
  findPitfallItem,
  pitfallsProgress,
  togglePitfallKnown,
  type PitfallKnownFilter,
  type PitfallSectionId,
} from '../interactive/pitfallsFilter';

interface Props {
  lang: Lang;
  itemId?: string | null;
  known: Record<string, boolean>;
  onKnownChange: (next: Record<string, boolean>) => void;
  onBack: () => void;
  onToggleLang: () => void;
  onOpenTerm: (termId: string) => void;
  onOpenCheatsheet: () => void;
  onOpenGlossary: () => void;
  onOpenAws?: () => void;
}

const UI = {
  title: { ar: 'نصائح وأخطاء شائعة', en: 'Pitfalls & Tips' },
  subtitle: {
    ar: 'نصائح كود نضيف، أخطاء بتقع فيها كتير، وتحسينات خوارزمية — مع مثال اعمل كده / متعملش كده.',
    en: 'Clean-code tips, common pitfalls, and algorithm improvements — each with Do / Don’t examples.',
  },
  search: { ar: 'ابحث في النصائح…', en: 'Search tips…' },
  back: { ar: 'رجوع', en: 'Back' },
  allSections: { ar: 'الكل', en: 'All' },
  knownAll: { ar: 'الكل', en: 'All' },
  knownOnly: { ar: 'عرفتها', en: 'I know' },
  unknownOnly: { ar: 'لسه', en: 'Still learning' },
  iKnow: { ar: 'عرفت دي', en: 'I know this' },
  progress: { ar: 'التقدّم', en: 'Progress' },
  doThis: { ar: 'اعمل كده ✅', en: 'Do this ✅' },
  dontThis: { ar: 'متعملش كده ❌', en: 'Don’t do this ❌' },
  copy: { ar: 'نسخ', en: 'Copy' },
  copied: { ar: 'اتنسخ', en: 'Copied' },
  related: { ar: 'مصطلحات مرتبطة', en: 'Related terms' },
  notFound: { ar: 'العنصر مش موجود.', en: 'Item not found.' },
  loading: { ar: 'بيحمّل…', en: 'Loading…' },
  results: { ar: 'نتيجة', en: 'results' },
  complexity: { ar: 'التعقيد', en: 'Complexity' },
  openItem: { ar: 'افتح', en: 'Open' },
  wrapOn: { ar: 'لف السطر', en: 'Wrap' },
  wrapOff: { ar: 'تمرير', en: 'Scroll' },
  scrollHint: { ar: 'اسحب يمين عشان تشوف باقي الكود', en: 'Swipe sideways for the rest of the code' },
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

export function PitfallsTips({
  lang,
  itemId,
  known,
  onKnownChange,
  onBack,
  onToggleLang,
  onOpenTerm,
  onOpenCheatsheet,
  onOpenGlossary,
  onOpenAws,
}: Props) {
  const [data, setData] = useState<PitfallsJson | null>(null);
  const [query, setQuery] = useState('');
  const [sectionId, setSectionId] = useState<PitfallSectionId | 'all'>('all');
  const [knownFilter, setKnownFilter] = useState<PitfallKnownFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadPitfalls().then(d => {
      if (!cancelled) setData(d);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!itemId || !data) return;
    const el = document.getElementById(`pitfall-${itemId}`);
    el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [itemId, data]);

  const total = data ? allPitfallItems(data).length : 0;
  const progress = pitfallsProgress(total, known);

  const sections = useMemo(() => {
    if (!data) return [];
    return filterPitfallSections(data, { sectionId, query, knownFilter, known, lang });
  }, [data, sectionId, query, knownFilter, known, lang]);

  const resultCount = sections.reduce((n, s) => n + s.items.length, 0);

  const copyCode = async (key: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(c => (c === key ? null : c)), 1600);
    } catch { /* ignore */ }
  };

  const shell = (children: ReactNode) => (
    <div className="pitfalls-page" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="pitfalls-page__nav">
        <button type="button" onClick={onBack} style={btn}>{localizedText(UI.back, lang)}</button>
        <button type="button" onClick={onToggleLang} style={btn}>{lang === 'ar' ? 'English' : 'عربي'}</button>
        <button type="button" onClick={onOpenCheatsheet} style={btn}>{t('cheatsheet', lang)}</button>
        <button type="button" onClick={onOpenGlossary} style={btn}>{t('glossary', lang)}</button>
        {onOpenAws && (
          <button type="button" onClick={onOpenAws} style={btn}>{t('awsDictionary', lang)}</button>
        )}
      </div>
      {children}
    </div>
  );

  if (!data) {
    return shell(<p style={{ color: 'var(--text-secondary)' }}>{localizedText(UI.loading, lang)}</p>);
  }

  if (itemId) {
    const found = findPitfallItem(data, itemId);
    return shell(
      <>
        <div className="pitfalls-page__nav" style={{ marginTop: -4 }}>
          <button
            type="button"
            onClick={() => { location.hash = '#/pitfalls'; }}
            style={btn}
          >
            {localizedText(UI.title, lang)}
          </button>
        </div>
        {!found ? (
          <p>{localizedText(UI.notFound, lang)}</p>
        ) : (
          <PitfallCard
            item={found.item}
            sectionTitle={localizedText(found.section.title, lang)}
            lang={lang}
            known={!!known[found.item.id]}
            onToggleKnown={() => onKnownChange(togglePitfallKnown(known, found.item.id))}
            onOpenTerm={onOpenTerm}
            copiedId={copiedId}
            onCopy={copyCode}
          />
        )}
      </>,
    );
  }

  return shell(
    <>
      <header className="pitfalls-page__header">
        <h1>{localizedText(UI.title, lang)}</h1>
        <p>{localizedText(UI.subtitle, lang)}</p>
        <div className="pitfalls-progress" role="status" aria-live="polite">
          <span>{localizedText(UI.progress, lang)}: {progress.knownCount}/{progress.total} ({progress.percent}%)</span>
          <div className="pitfalls-progress__bar" aria-hidden>
            <div className="pitfalls-progress__fill" style={{ width: `${progress.percent}%` }} />
          </div>
        </div>
      </header>

      <div className="pitfalls-toolbar">
        <input
          className="pitfalls-search"
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={localizedText(UI.search, lang)}
          aria-label={localizedText(UI.search, lang)}
        />
        <div className="pitfalls-seg" role="tablist" aria-label={localizedText(UI.title, lang)}>
          {([
            ['all', localizedText(UI.allSections, lang)],
            ...data.sections.map(s => [s.id, localizedText(s.title, lang)] as const),
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={sectionId === id}
              className={`pitfalls-seg__btn${sectionId === id ? ' is-active' : ''}`}
              onClick={() => setSectionId(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="pitfalls-seg pitfalls-seg--known" role="group" aria-label={localizedText(UI.iKnow, lang)}>
          {([
            ['all', localizedText(UI.knownAll, lang)],
            ['known', localizedText(UI.knownOnly, lang)],
            ['unknown', localizedText(UI.unknownOnly, lang)],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`pitfalls-seg__btn${knownFilter === id ? ' is-active' : ''}`}
              aria-pressed={knownFilter === id}
              onClick={() => setKnownFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="pitfalls-count">{resultCount} {localizedText(UI.results, lang)}</p>
      </div>

      {sections.map(section => (
        <section key={section.id} className="pitfalls-section">
          <h2 className="pitfalls-section__title">{localizedText(section.title, lang)}</h2>
          <div className="pitfalls-list">
            {section.items.map(item => (
              <PitfallCard
                key={item.id}
                item={item}
                sectionTitle={localizedText(section.title, lang)}
                lang={lang}
                known={!!known[item.id]}
                onToggleKnown={() => onKnownChange(togglePitfallKnown(known, item.id))}
                onOpenTerm={onOpenTerm}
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

function PitfallCard({
  item,
  sectionTitle,
  lang,
  known,
  onToggleKnown,
  onOpenTerm,
  copiedId,
  onCopy,
  compact,
}: {
  item: PitfallItemJson;
  sectionTitle: string;
  lang: Lang;
  known: boolean;
  onToggleKnown: () => void;
  onOpenTerm: (id: string) => void;
  copiedId: string | null;
  onCopy: (key: string, code: string) => void;
  compact?: boolean;
}) {
  const title = localizedText(item.title, lang);
  return (
    <article
      id={`pitfall-${item.id}`}
      className={`pitfall-card${known ? ' is-known' : ''}`}
    >
      <div className="pitfall-card__top">
        <div>
          <p className="pitfall-card__section">{sectionTitle}</p>
          <h3 className="pitfall-card__title">
            <a href={`#/pitfalls/${item.id}`} className="pitfall-card__deeplink">
              {title}
            </a>
          </h3>
        </div>
        <label className="pitfall-know">
          <input
            type="checkbox"
            checked={known}
            onChange={onToggleKnown}
            aria-label={`${localizedText(UI.iKnow, lang)}: ${title}`}
          />
          <span>{localizedText(UI.iKnow, lang)}</span>
        </label>
      </div>
      <p className="pitfall-card__why">{localizedText(item.explanation, lang)}</p>

      <div className="pitfall-duo">
        <CodeBlock
          tone="do"
          uiLang={lang}
          label={localizedText(UI.doThis, lang)}
          code={item.do.code}
          complexity={item.do.complexity}
          langLabel={item.lang}
          complexityLabel={localizedText(UI.complexity, lang)}
          copyLabel={copiedId === `${item.id}-do` ? localizedText(UI.copied, lang) : localizedText(UI.copy, lang)}
          onCopy={() => onCopy(`${item.id}-do`, item.do.code)}
        />
        <CodeBlock
          tone="dont"
          uiLang={lang}
          label={localizedText(UI.dontThis, lang)}
          code={item.dont.code}
          complexity={item.dont.complexity}
          langLabel={item.lang}
          complexityLabel={localizedText(UI.complexity, lang)}
          copyLabel={copiedId === `${item.id}-dont` ? localizedText(UI.copied, lang) : localizedText(UI.copy, lang)}
          onCopy={() => onCopy(`${item.id}-dont`, item.dont.code)}
        />
      </div>

      {item.termIds.length > 0 && (
        <div className="pitfall-related">
          <span className="pitfall-related__label">{localizedText(UI.related, lang)}:</span>
          <div className="pitfall-related__links">
            {item.termIds.map(tid => {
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

      {compact && (
        <a className="pitfall-card__open" href={`#/pitfalls/${item.id}`}>
          {localizedText(UI.openItem, lang)} →
        </a>
      )}
    </article>
  );
}

function CodeBlock({
  tone,
  uiLang,
  label,
  code,
  complexity,
  langLabel,
  complexityLabel,
  copyLabel,
  onCopy,
}: {
  tone: 'do' | 'dont';
  uiLang: Lang;
  label: string;
  code: string;
  complexity?: string;
  langLabel: string;
  complexityLabel: string;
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
    <div className={`pitfall-code pitfall-code--${tone}${wrap ? ' is-wrap' : ''}${canScroll ? ' is-scrollable' : ''}`}>
      <div className="pitfall-code__head">
        <strong>{label}</strong>
        <div className="pitfall-code__meta">
          <span className="pitfall-code__lang">{langLabel}</span>
          {complexity && (
            <span className="pitfall-code__cx">{complexityLabel}: {complexity}</span>
          )}
          <button
            type="button"
            className="pitfall-code__copy"
            aria-pressed={wrap}
            onClick={() => setWrap(v => !v)}
          >
            {wrap ? localizedText(UI.wrapOff, uiLang) : localizedText(UI.wrapOn, uiLang)}
          </button>
          <button type="button" className="pitfall-code__copy" onClick={onCopy}>
            {copyLabel}
          </button>
        </div>
      </div>
      <div className="pitfall-code__body">
        <pre
          ref={preRef}
          dir="ltr"
          className={`pitfall-code__pre${wrap ? ' is-wrap' : ''}`}
        >
          <code>{code}</code>
        </pre>
        {canScroll && !wrap && (
          <p className="pitfall-code__hint">
            {localizedText(UI.scrollHint, uiLang)}
          </p>
        )}
      </div>
    </div>
  );
}
