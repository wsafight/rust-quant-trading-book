import type { LearningProgress } from './progress';
import { CURRICULUM, STAGES, formatLessonOrder } from '../data/curriculum';
import { RUST_CURRICULUM, RUST_PARTS } from '../data/rustCurriculum';
import { EXERCISES } from '../data/exercises';

export const groups = [
  ...STAGES.map((s) => ({ id: `s${s.stage}`, label: `阶段 ${s.stage} · ${s.name}` })),
  ...RUST_PARTS.map((p) => ({ id: `r${p.part}`, label: `Rust 第 ${p.part} 篇 · ${p.name}` })),
];
export const topics = [
  ...CURRICULUM.map((l) => {
    const order = formatLessonOrder(l.slug);
    return {
      code: l.lessonCode,
      order,
      label: `第 ${order} 课（${l.lessonCode}）`,
      title: l.title,
      slug: l.slug,
      path: `lessons/${l.slug}`,
      group: `s${l.stage}`,
    };
  }),
  ...RUST_CURRICULUM.map((c) => ({
    code: c.chapterCode,
    order: '',
    label: c.chapterCode,
    title: c.title,
    slug: c.slug,
    path: `rust/${c.slug}`,
    group: `r${c.part}`,
  })),
].map((t) => ({
  ...t,
  ids: [t.code, `stage-${t.code}`, ...(EXERCISES[t.code] ? [`practice-${t.code}`] : [])],
}));

export function summarize(progress: LearningProgress) {
  const read = new Set([...progress.completedLessons, ...progress.completedRustChapters]);
  const byGroup = groups.map((g) => {
    const chapters = topics.filter((t) => t.group === g.id);
    const ids = chapters.flatMap((t) => t.ids);
    const answers = ids.map((id) => progress.attempts[id]).filter(Boolean);
    return {
      ...g,
      read: chapters.filter((t) => read.has(t.slug)).length,
      chapters: chapters.length,
      total: ids.length,
      answered: answers.length,
      first: answers.filter((a) => a.first).length,
      latest: answers.filter((a) => a.latest).length,
      corrected: answers.filter((a) => !a.first && a.latest).length,
    };
  });
  const pending = topics.flatMap((t) =>
    t.ids.flatMap((id) => (progress.attempts[id]?.latest === false ? [{ ...t, id }] : [])),
  );
  const next = topics.find((t) => !read.has(t.slug));
  const unanswered = topics.find((t) => t.ids.some((id) => !progress.attempts[id]));
  return { byGroup, pending, next, unanswered };
}
