import { useEffect, useState } from 'react';
import { GLOSSARY } from '../../data/glossary';
import { PROJECTS } from '../../data/projects';
import { CURRICULUM } from '../../data/curriculum';
import { RUST_CURRICULUM } from '../../data/rustCurriculum';
import { summarize } from '../../lib/learning';
import { loadProgress, PROGRESS_EVENT, type LearningProgress } from '../../lib/progress';

const rate = (correct: number, count: number) => (count ? `${Math.round((correct / count) * 100)}%` : '—');
export default function Dashboard({ base }: { base: string }) {
  const [progress, setProgress] = useState<LearningProgress | null>(null);
  useEffect(() => {
    const refresh = () => setProgress(loadProgress());
    refresh();
    const events = [PROGRESS_EVENT, 'storage', 'pageshow'];
    events.forEach((event) => window.addEventListener(event, refresh));
    return () => events.forEach((event) => window.removeEventListener(event, refresh));
  }, []);
  if (!progress) return <p role="status">正在读取本机进度…</p>;
  const { byGroup, pending, next, unanswered } = summarize(progress);
  const answered = byGroup.reduce((s, g) => s + g.answered, 0);
  const total = byGroup.reduce((s, g) => s + g.total, 0);
  const corrected = byGroup.reduce((s, g) => s + g.corrected, 0);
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
    ['交互实验', progress.completedLabs.length, CURRICULUM.length],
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
            <progress
              className="block"
              aria-label={label}
              value={n}
              max={total}
            />
          </div>
        ))}
      </dl>
      <h2>优先复习</h2>
      <p>
        最近答错 {pending.length} 道，首答错误后已订正 {corrected} 道。已点读{' '}
        {progress.exploredRustConcepts.length} 个 Rust 概念。
      </p>
      {pending.length > 0 ? (
        <>
          <ol className="my-3 space-y-2 text-sm">
            {pending.slice(0, 5).map((t) => (
              <li key={t.id}>
                <a
                  className="underline"
                  href={
                    t.id === t.code
                      ? `${base}${t.path}/#quiz-${t.code}`
                      : `${base}review/?group=${t.group}&question=${t.id}`
                  }
                >
                  {t.code} · {t.title}（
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
          {next && (
            <a className="action" href={`${base}${next.path}/`}>
              下一篇未读：{next.code} · {next.title}
            </a>
          )}
          {unanswered && (
            <a
              className="underline"
              href={
                !progress.attempts[unanswered.code]
                  ? `${base}${unanswered.path}/#quiz-${unanswered.code}`
                  : `${base}review/?group=${unanswered.group}&question=${unanswered.ids.find((id) => !progress.attempts[id])}`
              }
            >
              继续未答题：{unanswered.code}
            </a>
          )}
          {!unanswered && !next && (
            <a className="underline" href={`${base}projects/`}>
              回到实践项目
            </a>
          )}
        </div>
      )}
      <h2>分阶段掌握情况</h2>
      <p className="text-sm">
        选择阶段进入测验。下表包含章内题、阶段题和填空或纠错题。正确率取整，答题少时请先看覆盖量。
      </p>
      <div className="sheet stages" tabIndex={0} role="region" aria-label="阶段统计">
        <table>
          <caption className="py-1 pl-3 text-left text-xs sm:hidden">横向滑动查看全部统计</caption>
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
            {byGroup.map((g) => (
              <tr key={g.id}>
                <td>
                  <a className="underline" href={`${base}review/?group=${g.id}`}>
                    {g.label}
                  </a>
                </td>
                <td>
                  {g.read}/{g.chapters}
                </td>
                <td>
                  {g.answered}/{g.total}
                </td>
                <td>{rate(g.first, g.answered)}</td>
                <td>{rate(g.latest, g.answered)}</td>
                <td className={g.answered > g.latest ? 'font-bold text-amber-800 dark:text-amber-300' : ''}>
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
