import { useEffect, useState } from 'react';
import { loadProgress, PROGRESS_EVENT, type LearningProgress } from '../../lib/progress';
import { topics, groups } from '../../lib/learning';
import { EXERCISES } from '../../data/exercises';
import ExerciseQuiz from './ExerciseQuiz';
import { REVIEW } from '../../data/review';
import PredictQuiz from './PredictQuiz';

export default function ReviewDesk({ base }: { base: string }) {
  const [filter, setFilter] = useState('s0');
  const [attempts, setAttempts] = useState<LearningProgress['attempts']>({});
  useEffect(() => {
    const refresh = () => setAttempts(loadProgress().attempts);
    refresh();
    const target = new URLSearchParams(window.location.search).get('group');
    if (target && (target === 'mistakes' || groups.some((g) => g.id === target))) setFilter(target);
    const events = [PROGRESS_EVENT, 'storage', 'pageshow'];
    events.forEach((event) => window.addEventListener(event, refresh));
    return () => events.forEach((event) => window.removeEventListener(event, refresh));
  }, []);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('question');
    if (id && topics.some((t) => t.group === filter && t.ids.includes(id))) {
      document.getElementById(`quiz-${id}`)?.scrollIntoView();
    }
  }, [filter]);
  const selected = topics.filter((t) => t.group === filter);
  const ids = selected.flatMap((t) => t.ids.slice(1));
  const scores = ids.map((id) => attempts[id]).filter(Boolean);
  const mistakes = topics.flatMap((t) =>
    t.ids.flatMap((id) => {
      const result = attempts[id];
      if (!result || (result.first && result.latest)) return [];
      return [{ ...t, id, corrected: result.latest }];
    }),
  );
  return (
    <section className="mt-6">
      <label className="block">
        选择阶段或查看错题
        <select
          className="mt-2 block w-full rounded-lg border p-3 dark:bg-slate-900"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            window.history.replaceState(null, '', `?group=${e.target.value}`);
          }}
        >
          <option value="mistakes">错题回顾（{mistakes.length}）</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.label}
            </option>
          ))}
        </select>
      </label>
      {filter === 'mistakes' ? (
        <div className="mt-5 grid gap-4">
          {!mistakes.length && <p>尚无错题。每道题会保存首答和最近一次结果。</p>}
          {mistakes.map((m) => {
            const kindLabel =
              m.id === m.code
                ? '章内自测'
                : m.id.startsWith('stage-')
                  ? '阶段题'
                  : m.code.startsWith('R')
                    ? 'Rust 纠错'
                    : '计算填空';
            return (
              <div key={m.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="rounded bg-slate-200/80 dark:bg-slate-800 px-1.5 py-0.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  {kindLabel}
                </span>
                <a className="underline" href={`${base}${m.path}/#quiz-${m.code}`}>
                  {m.label} · {m.title}
                </a>
                <span> · {m.corrected ? '已订正' : '待复习'}</span>
                {m.id !== m.code && (
                  <button
                    type="button"
                    className="ml-2 cursor-pointer underline"
                    onClick={() => {
                      window.history.replaceState(null, '', `?group=${m.group}&question=${m.id}`);
                      setFilter(m.group);
                    }}
                  >
                    {m.id.startsWith('stage-') ? '重做阶段题' : '重做填空或纠错题'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <p role="status" className="mt-5">
            已答 {scores.length}/{ids.length} · 首答正确 {scores.filter((s) => s.first).length} · 最近正确{' '}
            {scores.filter((s) => s.latest).length}（仅计本页阶段题与填空/纠错；含章内题总口径见仪表盘）
          </p>
          {selected.map((t) => {
            const [question, answer, b, c, explanation] = REVIEW[t.code];
            return (
              <div key={t.code} className="mt-8">
                <a className="text-sm underline" href={`${base}${t.path}/`}>
                  {t.label} · {t.title}
                </a>
                <PredictQuiz
                  quizId={`stage-${t.code}`}
                  mode="review"
                  question={question}
                  explanation={explanation}
                  correctIndex={0}
                  options={[answer, b, c].map((text, i) => ({ label: 'ABC'[i], text }))}
                />
                {EXERCISES[t.code] && <ExerciseQuiz id={`practice-${t.code}`} item={EXERCISES[t.code]} />}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
