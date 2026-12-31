import { CURRICULUM, STAGES } from '../data/curriculum';
import { RUST_CURRICULUM, RUST_PARTS } from '../data/rustCurriculum';
import { EXERCISES } from '../data/exercises';

export const groups = [
  ...STAGES.map((s) => ({ id: `s${s.stage}`, label: `阶段 ${s.stage} · ${s.name}` })),
  ...RUST_PARTS.map((p) => ({ id: `r${p.part}`, label: `Rust 第 ${p.part} 篇 · ${p.name}` })),
];
export const topics = [
  ...CURRICULUM.map((l) => ({
    code: l.lessonCode,
    title: l.title,
    slug: l.slug,
    path: `lessons/${l.slug}`,
    group: `s${l.stage}`,
  })),
  ...RUST_CURRICULUM.map((c) => ({
    code: c.chapterCode,
    title: c.title,
    slug: c.slug,
    path: `rust/${c.slug}`,
    group: `r${c.part}`,
  })),
].map((t) => ({
  ...t,
  ids: [t.code, `stage-${t.code}`, ...(EXERCISES[t.code] ? [`practice-${t.code}`] : [])],
}));
