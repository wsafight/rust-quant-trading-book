interface SearchResultItem {
  key: string;
  badge: string;
  badgeClass: string;
  title: string;
  subtitle: string;
  href: string;
  done?: boolean;
}

export type PaletteData = {
  projects: typeof import('../data/projects').PROJECTS;
  curriculum: typeof import('../data/curriculum').CURRICULUM;
  formatLessonOrder: typeof import('../data/curriculum').formatLessonOrder;
  glossary: typeof import('../data/glossary').GLOSSARY;
  rustCurriculum: typeof import('../data/rustCurriculum').RUST_CURRICULUM;
  rustParts: typeof import('../data/rustCurriculum').RUST_PARTS;
};

type Entry = SearchResultItem & {
  kind: 'lesson' | 'rust' | 'term' | 'tool';
  keywords: string;
  titleKey: string;
  slug?: string;
  code?: string;
  aliases?: string[];
};

const key = (...fields: string[]) => fields.join(' ').toLowerCase();

// Build once after the optional palette loads. Keep progress and queries out of
// this index so neither typing nor answering a quiz re-normalizes the catalog.
export function buildSearchIndex(data: PaletteData, base: string, rustFirst: boolean): Entry[] {
  const lessons = data.curriculum.map((lesson): Entry => {
    const { slug, title, lessonCode, stageName, labName } = lesson;
    const order = data.formatLessonOrder(slug);
    const aliases = [order, `第${order}课`, `第 ${order} 课`, `#${order}`];
    return {
      kind: 'lesson',
      slug,
      title,
      aliases,
      code: key(lessonCode),
      titleKey: key(title),
      keywords: key(...aliases, lessonCode, title, lesson.subtitle, ...lesson.quantFocus, labName, stageName),
      key: `lesson-${slug}`,
      badge: order,
      href: `${base}lessons/${slug}/`,
      badgeClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
      subtitle: `第 ${order} 课 · 代号 [${lessonCode}] · ${stageName} · ${labName}`,
    };
  });
  const rust = data.rustCurriculum.map((r): Entry => ({
    kind: 'rust',
    slug: r.slug,
    code: key(r.chapterCode),
    titleKey: key(r.title),
    keywords: key(r.chapterCode, r.title, r.subtitle, r.engineeringGoal, ...r.rustConcepts),
    key: `rust-${r.slug}`,
    badge: r.chapterCode,
    href: `${base}rust/${r.slug}/`,
    badgeClass: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
    title: `[Rust实战] ${r.title}`,
    subtitle: r.rustConcepts.join(' · '),
  }));
  const terms = data.glossary.map((g): Entry => ({
    kind: 'term',
    titleKey: key(g.term),
    keywords: key(g.term, g.short, g.analogy, g.category),
    key: `term-${g.id}`,
    badge: '术语',
    title: g.term,
    subtitle: g.short,
    badgeClass: 'bg-teal-500/12 text-teal-700 dark:text-teal-300',
    href: g.lessonSlug ? `${base}lessons/${g.lessonSlug}/` : base,
  }));
  const tools = [
    {
      path: 'projects/',
      title: '实践项目中心',
      subtitle: `浏览全部 ${data.projects.length} 个综合实践项目与报告交付`,
    },
    { path: 'progress/', title: '学习仪表盘', subtitle: '查看掌握情况、导出或导入进度' },
    { path: 'review/', title: '阶段测验与错题回顾', subtitle: '选择、计算填空和 Rust 纠错' },
    ...data.projects.map((p) => ({
      path: `projects/${p.id}/`,
      title: p.title,
      subtitle: `实践项目：${p.output}`,
    })),
  ].map(({ path, title, subtitle }): Entry => ({
    kind: 'tool',
    titleKey: key(title),
    keywords: key(title, subtitle),
    key: path,
    title,
    subtitle,
    badge: '实践',
    href: `${base}${path}`,
    badgeClass: 'bg-teal-500/12 text-teal-700 dark:text-teal-300',
  }));
  return rustFirst ? [...tools, ...terms, ...rust, ...lessons] : [...tools, ...terms, ...lessons, ...rust];
}

export function search(index: Entry[], query: string, lessons: string[], rust: string[]): SearchResultItem[] {
  const q = key(query.trim());
  const completed = new Set([...lessons, ...rust]);
  const buckets: SearchResultItem[][] = [[], [], [], []];
  for (const entry of index) {
    if (q ? !entry.keywords.includes(q) : !entry.slug) continue;
    let rank = 0;
    if (q) {
      if (entry.code === q) rank = 3;
      else if (entry.aliases?.includes(q)) rank = 2;
      else if (entry.titleKey.includes(q)) rank = entry.slug ? 1 : 2;
    }
    buckets[rank].push(entry.slug ? { ...entry, done: completed.has(entry.slug) } : entry);
  }
  return buckets.reverse().flat();
}
