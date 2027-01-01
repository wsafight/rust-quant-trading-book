import { useEffect, useState } from 'react';
import { GLOSSARY } from '../../data/glossary';
import { PROJECTS } from '../../data/projects';
import { CURRICULUM, STAGES } from '../../data/curriculum';
import { RUST_CURRICULUM, RUST_PARTS } from '../../data/rustCurriculum';
import { summarize, topics } from '../../lib/learning';
import { loadProgress, PROGRESS_EVENT, type LearningProgress } from '../../lib/progress';

const rate = (correct: number, count: number) => (count ? `${Math.round((correct / count) * 100)}%` : '—');
export default function Dashboard({ base, validLabIds }: { base: string; validLabIds?: string[] }) {
  const [progress, setProgress] = useState<LearningProgress | null>(null);
  const [bookFilter, setBookFilter] = useState<'all' | 'quant' | 'rust'>('all');
  useEffect(() => {
    const refresh = () => setProgress(loadProgress());
    refresh();
    const events = [PROGRESS_EVENT, 'storage', 'pageshow'];
    events.forEach((event) => window.addEventListener(event, refresh));
    return () => events.forEach((event) => window.removeEventListener(event, refresh));
  }, []);
  if (!progress) return <p role="status">正在读取本机进度…</p>;
  const { byGroup, pending, next, unanswered } = summarize(progress);
  const matchesBook = (groupId: string) =>
    bookFilter === 'all' || (bookFilter === 'quant' ? groupId.startsWith('s') : groupId.startsWith('r'));
  const visibleGroups = byGroup.filter((g) => matchesBook(g.id));
  const visiblePending = pending.filter((t) => matchesBook(t.group));
  const readSet = new Set([...progress.completedLessons, ...progress.completedRustChapters]);
  const visibleTopics = topics.filter((t) => matchesBook(t.group));
  const visibleNext = bookFilter === 'all' ? next : visibleTopics.find((t) => !readSet.has(t.slug));
  const visibleUnanswered =
    bookFilter === 'all'
      ? unanswered
      : visibleTopics.find((t) => t.ids.some((id) => !progress.attempts[id]));
  const answered = byGroup.reduce((s, g) => s + g.answered, 0);
  const total = byGroup.reduce((s, g) => s + g.total, 0);
  const corrected = visibleGroups.reduce((s, g) => s + g.corrected, 0);
  const completedLabsCount = validLabIds?.length
    ? progress.completedLabs.filter((id) => validLabIds.includes(id)).length
    : progress.completedLabs.length;
  const counts: [string, number, number][] = [
    [
      '交易课',
      CURRICULUM.filter((l) => progress.completedLessons.includes(l.slug)).length,
      CURRICULUM.length,
    ],
    [
      'Rust 章节',
      RUST_CURRICULUM.filter((c) => progress.completedRustChapters.includes(c.slug)).length,
      RUST_CURRICULUM.length,
    ],
    ['交互实验', completedLabsCount, CURRICULUM.length],
    ['术语', GLOSSARY.filter((t) => progress.exploredTerms.includes(t.id)).length, GLOSSARY.length],
    ['测验', answered, total],
    ['项目验收', PROJECTS.filter((p) => progress.completedProjects.includes(p.id)).length, PROJECTS.length],
  ];
  return (
    <>
      <dl className="mt-6 grid gap-x-10 gap-y-4 sm:grid-cols-2">
        {counts.map(([label, n, total]) => (
          <div key={label}>
            <div className="flex justify-between">
              <dt>{label}</dt>
              <dd className="tabular-nums">
                {n} / {total}
              </dd>
            </div>
            <progress className="block" aria-label={label} value={n} max={total} />
          </div>
        ))}
      </dl>
      <h2>优先复习</h2>
      <p>
        最近答错 {visiblePending.length} 道，首答错误后已订正 {corrected} 道。已点读{' '}
        {progress.exploredRustConcepts.length} 个 Rust 概念。
      </p>
      {visiblePending.length > 0 ? (
        <>
          <ol className="my-3 space-y-2 text-sm">
            {visiblePending.slice(0, 5).map((t) => (
              <li key={t.id}>
                <a
                  className="underline"
                  href={
                    t.id === t.code
                      ? `${base}${t.path}/#quiz-${t.code}`
                      : `${base}review/?group=${t.group}&question=${t.id}`
                  }
                >
                  {t.label} · {t.title}（
                  {t.id === t.code ? '章内题' : t.id.startsWith('stage-') ? '阶段题' : '填空或纠错'}）
                </a>
              </li>
            ))}
          </ol>
          <a href={`${base}review/?group=mistakes`} className="action">
            查看全部错题与订正
          </a>
        </>
      ) : (
        <div className="controls">
          {visibleNext && (
            <a className="action" href={`${base}${visibleNext.path}/`}>
              下一篇未读：{visibleNext.label} · {visibleNext.title}
            </a>
          )}
          {visibleUnanswered && (
            <a
              className="underline"
              href={
                !progress.attempts[visibleUnanswered.code]
                  ? `${base}${visibleUnanswered.path}/#quiz-${visibleUnanswered.code}`
                  : `${base}review/?group=${visibleUnanswered.group}&question=${visibleUnanswered.ids.find((id) => !progress.attempts[id])}`
              }
            >
              继续未答题：{visibleUnanswered.label}
            </a>
          )}
          {!visibleUnanswered && !visibleNext && (
            <a className="underline" href={`${base}projects/`}>
              回到实践项目
            </a>
          )}
        </div>
      )}
      <h2>分阶段掌握情况</h2>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm m-0!">
          选择阶段进入测验。下表包含章内题、阶段题和填空或纠错题。正确率取整，答题少时请先看覆盖量。
        </p>
        <div className="flex items-center gap-1.5 text-xs">
          {[
            ['all', `全部（${byGroup.length}）`],
            ['quant', `仅交易主书（${STAGES.length}）`],
            ['rust', `仅 Rust 实战书（${RUST_PARTS.length}）`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={bookFilter === key}
              onClick={() => setBookFilter(key as 'all' | 'quant' | 'rust')}
              className={`cursor-pointer rounded-md border px-2.5 py-1 ${
                bookFilter === key
                  ? 'border-emerald-500/50 bg-emerald-500/15 font-semibold text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="sheet stages" tabIndex={0} role="region" aria-label="阶段统计">
        <table>
          <thead>
            <tr>
              {['阶段', '已读', '已答', '首答正确率', '最近正确率', '待订正'].map((s) => (
                <th scope="col" key={s}>
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleGroups.map((g) => (
              <tr key={g.id}>
                <td>
                  <a className="underline" href={`${base}review/?group=${g.id}`}>
                    {g.label}
                  </a>
                </td>
                <td data-label="已读">
                  {g.read}/{g.chapters}
                </td>
                <td data-label="已答">
                  {g.answered}/{g.total}
                </td>
                <td data-label="首答">{rate(g.first, g.answered)}</td>
                <td data-label="最近">{rate(g.latest, g.answered)}</td>
                <td
                  data-label="待订正"
                  className={g.answered > g.latest ? 'font-bold text-amber-800 dark:text-amber-300' : ''}
                >
                  {g.answered - g.latest}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>项目验收记录</h2>
      <ul className="divide-y divide-slate-300 text-sm dark:divide-slate-700">
        {PROJECTS.map((p) => (
          <li key={p.id}>
            <a className="flex justify-between gap-3 py-3" href={`${base}projects/${p.id}/`}>
              <span className="underline">{p.title}</span>
              <strong className="shrink-0">
                {progress.completedProjects.includes(p.id) ? '已通过' : '待验收'}
              </strong>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
