import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GlossaryEntry } from '../../data/glossary';
import { loadProgress, markTermExplored, PROGRESS_EVENT } from '../../lib/progress';
import { isRustPath } from '../../lib/route';
import { activateModal } from '../../lib/modal';

interface Props {
  baseUrl?: string;
}

type TabMode = 'search' | 'glossary' | 'rust-map';

interface SearchResultItem {
  key: string;
  badge: string;
  badgeClass: string;
  title: string;
  subtitle: string;
  href: string;
  done?: boolean;
}

type PaletteData = {
  projects: typeof import('../../data/projects').PROJECTS;
  curriculum: typeof import('../../data/curriculum').CURRICULUM;
  formatLessonOrder: typeof import('../../data/curriculum').formatLessonOrder;
  glossary: typeof import('../../data/glossary').GLOSSARY;
  rustCurriculum: typeof import('../../data/rustCurriculum').RUST_CURRICULUM;
  rustParts: typeof import('../../data/rustCurriculum').RUST_PARTS;
};

type PaletteWindow = Window & {
  __quantPaletteReady?: boolean;
  __quantPaletteQueue?: string[];
};

const GLOSSARY_CATEGORIES: Array<GlossaryEntry['category']> = [
  '基础入门',
  '盘口与成交',
  '合约与账本',
  '策略与统计',
  '系统与风控',
  '进阶策略与期权',
];

export default function CommandPalette({ baseUrl = '/' }: Props) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<TabMode>('search');
  const [glossaryCategory, setGlossaryCategory] = useState<string>('全部');
  const [partFilter, setPartFilter] = useState<number>(-1);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [completedLessons, setCompletedLessons] = useState<string[]>([]);
  const [completedRust, setCompletedRust] = useState<string[]>([]);
  const [exploredTerms, setExploredTerms] = useState<string[]>([]);
  const [exploredRustCount, setExploredRustCount] = useState(0);
  const [isRustContext, setIsRustContext] = useState(false);
  const [data, setData] = useState<PaletteData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const lessonUrl = (slug: string) => `${normalizedBase}lessons/${slug}/`;
  const rustUrl = (slug: string) => `${normalizedBase}rust/${slug}/`;

  useEffect(() => {
    const paletteWindow = window as PaletteWindow;
    setIsRustContext(isRustPath(window.location.pathname, baseUrl));
    const sync = () => {
      const p = loadProgress();
      setCompletedLessons(p.completedLessons);
      setCompletedRust(p.completedRustChapters);
      setExploredTerms(p.exploredTerms);
      setExploredRustCount(p.exploredRustConcepts.length);
    };
    sync();
    window.addEventListener(PROGRESS_EVENT, sync);
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', sync);

    // The header buttons may be clicked before this island hydrates: replay the queued tab.
    paletteWindow.__quantPaletteReady = true;
    const queued = paletteWindow.__quantPaletteQueue;
    if (queued && queued.length > 0) {
      const pendingTab = queued[queued.length - 1];
      queued.length = 0;
      setTab(pendingTab === 'glossary' || pendingTab === 'rust-map' ? pendingTab : 'search');
      setOpen(true);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setTab('search');
        setOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    const onOpenEvent = (e: Event) => {
      const custom = e as CustomEvent<{ tab?: TabMode }>;
      setTab(custom.detail?.tab || 'search');
      setOpen(true);
    };
    const onModalOpen = (event: Event) => {
      if ((event as CustomEvent<HTMLElement>).detail !== dialogRef.current) setOpen(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('quant-open-palette', onOpenEvent);
    document.addEventListener('quant-modal-open', onModalOpen);
    return () => {
      paletteWindow.__quantPaletteReady = false;
      window.removeEventListener(PROGRESS_EVENT, sync);
      window.removeEventListener('storage', sync);
      window.removeEventListener('pageshow', sync);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('quant-open-palette', onOpenEvent);
      document.removeEventListener('quant-modal-open', onModalOpen);
    };
  }, []);

  // Keep the large curriculum/glossary indexes out of the initial page bundle;
  // load them on first open of the palette.
  useEffect(() => {
    if (!open || data) return;
    let cancelled = false;
    Promise.all([
      import('../../data/projects'),
      import('../../data/curriculum'),
      import('../../data/glossary'),
      import('../../data/rustCurriculum'),
    ])
      .then(([projects, curriculum, glossary, rust]) => {
        if (cancelled) return;
        setData({
          projects: projects.PROJECTS,
          curriculum: curriculum.CURRICULUM,
          formatLessonOrder: curriculum.formatLessonOrder,
          glossary: glossary.GLOSSARY,
          rustCurriculum: rust.RUST_CURRICULUM,
          rustParts: rust.RUST_PARTS,
        });
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, data]);

  useEffect(() => {
    if (!open || !dialogRef.current) return;
    return activateModal(dialogRef.current, inputRef.current);
  }, [open]);

  useEffect(() => {
    if (open && tab === 'search') inputRef.current?.focus();
  }, [open, tab, data]);

  const searchResults = useMemo<SearchResultItem[]>(() => {
    if (!data) return [];
    const { projects, curriculum, formatLessonOrder, glossary, rustCurriculum } = data;
    const q = query.trim().toLowerCase();

    const lessonItems: Array<SearchResultItem & { rank: number }> = curriculum
      .filter((l) => {
        if (!q) return true;
        const order = formatLessonOrder(l.slug);
        return [
          `第${order}课`,
          `第 ${order} 课`,
          `#${order}`,
          order,
          l.lessonCode,
          l.title,
          l.subtitle,
          ...l.quantFocus,
          l.labName,
          l.stageName,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .map((l) => {
        const order = formatLessonOrder(l.slug);
        const codeLower = l.lessonCode.toLowerCase();
        const rank =
          !q
            ? 0
            : codeLower === q
              ? 3
              : order === q || `第${order}课` === q || `第 ${order} 课` === q
                ? 2
                : l.title.toLowerCase().includes(q)
                  ? 1
                  : 0;
        return {
          key: `lesson-${l.slug}`,
          badge: order,
          badgeClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
          title: l.title,
          subtitle: `第 ${order} 课 · 代号 [${l.lessonCode}] · ${l.stageName} · ${l.labName}`,
          href: lessonUrl(l.slug),
          done: completedLessons.includes(l.slug),
          rank,
        };
      });

    const termItems: Array<SearchResultItem & { rank: number }> = q
      ? glossary
          .filter((g) => [g.term, g.short, g.analogy, g.category].join(' ').toLowerCase().includes(q))
          .map((g) => ({
            key: `term-${g.id}`,
            badge: '术语',
            badgeClass: 'bg-teal-500/12 text-teal-700 dark:text-teal-300',
            title: g.term,
            subtitle: g.short,
            href: g.lessonSlug ? lessonUrl(g.lessonSlug) : normalizedBase,
            rank: g.term.toLowerCase().includes(q) ? 2 : 0,
          }))
      : [];

    const rustItems: Array<SearchResultItem & { rank: number }> = rustCurriculum
      .filter((r) => {
        if (!q) return true;
        return [r.chapterCode, r.title, r.subtitle, r.engineeringGoal, ...r.rustConcepts]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .map((r) => ({
        key: `rust-${r.slug}`,
        badge: r.chapterCode,
        badgeClass: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
        title: `[Rust实战] ${r.title}`,
        subtitle: r.rustConcepts.join(' · '),
        href: rustUrl(r.slug),
        done: completedRust.includes(r.slug),
        rank: !q ? 0 : r.chapterCode.toLowerCase() === q ? 3 : r.title.toLowerCase().includes(q) ? 1 : 0,
      }));

    const tools: Array<SearchResultItem & { rank: number }> = [
      { path: 'projects/', title: '实践项目中心', subtitle: '浏览全部 5 个综合实践项目与报告交付' },
      { path: 'progress/', title: '学习仪表盘', subtitle: '查看掌握情况、导出或导入进度' },
      { path: 'review/', title: '阶段测验与错题回顾', subtitle: '选择、计算填空和 Rust 纠错' },
      ...projects.map((p) => ({
        path: `projects/${p.id}/`,
        title: p.title,
        subtitle: `实践项目：${p.output}`,
      })),
    ]
      .filter((t) => q && `${t.title} ${t.subtitle}`.toLowerCase().includes(q))
      .map((t) => ({
        key: t.path,
        title: t.title,
        subtitle: t.subtitle,
        badge: '实践',
        href: `${normalizedBase}${t.path}`,
        badgeClass: 'bg-teal-500/12 text-teal-700 dark:text-teal-300',
        rank: t.title.toLowerCase().includes(q) ? 2 : 0,
      }));

    const combined = isRustContext
      ? [...tools, ...termItems, ...rustItems, ...lessonItems]
      : [...tools, ...termItems, ...lessonItems, ...rustItems];
    if (q) combined.sort((a, b) => b.rank - a.rank);
    return combined;
  }, [query, completedLessons, completedRust, isRustContext, data]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, tab, open]);

  useEffect(() => {
    if (!open || tab !== 'search') return;
    const active = listRef.current?.querySelector<HTMLElement>('[data-palette-selected="true"]');
    active?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, open, tab]);

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (searchResults.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (i + 1) % searchResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => (i - 1 + searchResults.length) % searchResults.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = searchResults[selectedIndex];
      if (target) {
        window.location.href = target.href;
      }
    }
  };

  if (!open) return null;

  const glossary = data?.glossary ?? [];
  const filteredGlossary =
    glossaryCategory === '全部'
      ? glossary
      : glossary.filter((g) => g.category === glossaryCategory);
  const activeOptionId =
    searchResults.length > 0 ? `quant-palette-option-${selectedIndex}` : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/65 backdrop-blur-sm px-4 pt-[8vh]"
      onClick={() => setOpen(false)}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="全站检索与术语词典"
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1621] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Mode Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-2.5 bg-slate-50/80 dark:bg-slate-900/60">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab('search')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                tab === 'search'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              ⌘K 全站检索
            </button>
            <button
              type="button"
              onClick={() => setTab('glossary')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                tab === 'glossary'
                  ? 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/30'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              小白术语词典（{exploredTerms.length}/{glossary.length}）
            </button>
            <button
              type="button"
              onClick={() => setTab('rust-map')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                tab === 'rust-map'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Rust 实战图谱（已点读 {exploredRustCount} 项）
            </button>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-md px-2 py-0.5 font-mono text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer"
          >
            ESC
          </button>
        </div>

        {!data ? (
          <div className="px-4 py-10 text-center text-xs text-slate-500" role="status">
            {loadError ? '加载检索索引失败，请刷新页面后重试。' : '正在加载检索索引…'}
          </div>
        ) : (
          <>
            {tab === 'search' && (
              <div>
                <div className="border-b border-slate-200 dark:border-slate-800 px-4 py-3">
                  <input
                    ref={inputRef}
                    type="text"
                    role="combobox"
                    aria-label="搜索课程、术语或 Rust 概念"
                    aria-expanded="true"
                    aria-controls="quant-palette-results"
                    aria-autocomplete="list"
                    aria-activedescendant={activeOptionId}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={handleInputKeyDown}
                    placeholder="输入任意关键词：bps、做空、滑点、爆仓、期权、凯利、或 Rust 语法（BTreeMap、enum）..."
                    className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
                  />
                </div>

                <div
                  ref={listRef}
                  id="quant-palette-results"
                  role="listbox"
                  aria-label="搜索结果"
                  className="max-h-[58vh] overflow-y-auto p-2 space-y-1"
                >
                  {searchResults.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500">
                      没有匹配 “{query}” 的内容，试试搜索「菜市场」「bps」「爆仓」「回测」「期权」。
                    </div>
                  ) : (
                    searchResults.map((item, idx) => {
                      const isSelected = idx === selectedIndex;
                      return (
                        <a
                          key={item.key}
                          id={`quant-palette-option-${idx}`}
                          role="option"
                          aria-selected={isSelected}
                          href={item.href}
                          data-palette-selected={isSelected ? 'true' : undefined}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          className={`flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors ${
                            isSelected
                              ? 'bg-emerald-500/12 border border-emerald-500/30'
                              : 'border border-transparent hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <span
                            className={`shrink-0 inline-flex h-7 min-w-10 items-center justify-center rounded-lg px-1.5 font-mono text-[11px] font-bold ${item.badgeClass}`}
                          >
                            {item.badge}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {item.title}
                              </span>
                              {item.done && (
                                <span className="shrink-0 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  ✓ 已完成
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {item.subtitle}
                            </div>
                          </div>
                        </a>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {tab === 'glossary' && (
              <div className="max-h-[62vh] overflow-y-auto p-4 space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {['全部', ...GLOSSARY_CATEGORIES].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setGlossaryCategory(cat)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer border transition-colors ${
                        glossaryCategory === cat
                          ? 'bg-teal-500/15 border-teal-500/40 text-teal-700 dark:text-teal-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {filteredGlossary.map((entry) => {
                    const seen = exploredTerms.includes(entry.id);
                    return (
                      <div
                        key={entry.id}
                        className={`rounded-xl border p-3.5 transition-colors ${
                          seen
                            ? 'border-teal-500/35 bg-teal-500/5'
                            : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 hover:border-teal-500/40'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => markTermExplored(entry.id)}
                          className="block w-full text-left cursor-pointer"
                        >
                          <span className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {entry.term}
                            </span>
                            <span className="text-[10px] text-slate-400">{entry.category}</span>
                          </span>
                          <span className="block text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            {entry.short}
                          </span>
                          <span className="mt-2 block rounded-lg bg-white/80 dark:bg-slate-950/50 px-2.5 py-1.5 text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
                            <strong className="text-teal-700 dark:text-teal-300">示例 / 提示：</strong>
                            {entry.analogy}
                          </span>
                        </button>
                        {entry.lessonSlug && (
                          <a
                            href={lessonUrl(entry.lessonSlug)}
                            className="mt-2 inline-block text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                          >
                            去对应课程体验 →
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === 'rust-map' && (
              <div className="max-h-[62vh] overflow-y-auto p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPartFilter(-1)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer border transition-colors ${
                        partFilter === -1
                          ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      全部 {data.rustParts.length} 篇
                    </button>
                    {data.rustParts.map((pt) => (
                      <button
                        key={pt.part}
                        type="button"
                        onClick={() => setPartFilter(pt.part)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-mono font-semibold cursor-pointer border transition-colors ${
                          partFilter === pt.part
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        P{pt.part}
                      </button>
                    ))}
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">
                    书二已完成 {completedRust.length}/{data.rustCurriculum.length} 章
                  </span>
                </div>

                {data.rustParts.filter((pt) => partFilter === -1 || pt.part === partFilter).map((pt) => {
                  const items = data.rustCurriculum.filter((c) => c.part === pt.part);
                  return (
                    <div key={pt.part} className="space-y-2">
                      <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-slate-500">
                        Part 0{pt.part} · {pt.name}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {items.map((chapter) => {
                          const done = completedRust.includes(chapter.slug);
                          return (
                            <a
                              key={chapter.slug}
                              href={rustUrl(chapter.slug)}
                              className={`rounded-xl border p-3 transition-colors ${
                                done
                                  ? 'border-emerald-500/35 bg-emerald-500/5 hover:border-emerald-500/60'
                                  : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 hover:border-amber-500/50'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1.5">
                                <span className="truncate">
                                  {chapter.chapterCode}. {chapter.title}
                                </span>
                                {done && (
                                  <span className="shrink-0 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                    ✓
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {chapter.rustConcepts.map((rc) => (
                                  <span
                                    key={rc}
                                    className="rounded bg-amber-500/12 border border-amber-500/25 px-1.5 py-0.5 font-mono text-[10px] text-amber-700 dark:text-amber-300"
                                  >
                                    {rc}
                                  </span>
                                ))}
                              </div>
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
