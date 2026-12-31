import { useEffect, useState } from 'react';
import { loadProgress, PROGRESS_EVENT, type LearningProgress } from '../../lib/progress';
import { CURRICULUM, STAGES } from '../../data/curriculum';
import { RUST_CURRICULUM, RUST_PARTS } from '../../data/rustCurriculum';
import { REVIEW } from '../../data/review';
import PredictQuiz from './PredictQuiz';

const topics = [
  ...CURRICULUM.map(l => ({ code: l.lessonCode, title: l.title, path: `lessons/${l.slug}`, group: `s${l.stage}` })),
  ...RUST_CURRICULUM.map(c => ({ code: c.chapterCode, title: c.title, path: `rust/${c.slug}`, group: `r${c.part}` })),
];

export default function ReviewDesk({ base }: { base: string }) {
  const [filter, setFilter] = useState('s0');
  const [attempts, setAttempts] = useState<LearningProgress['attempts']>({});
  useEffect(() => {
    const refresh = () => setAttempts(loadProgress().attempts);
    refresh();
    window.addEventListener(PROGRESS_EVENT, refresh);
    return () => window.removeEventListener(PROGRESS_EVENT, refresh);
  }, []);
  const selected = topics.filter(t => t.group === filter);
  const scores = selected.map(t => attempts[`stage-${t.code}`]).filter(Boolean);
  const mistakes = topics.flatMap(t => [t.code, `stage-${t.code}`].flatMap(id => {
    const result = attempts[id];
    if (!result || (result.first && result.latest)) return [];
    return [{ ...t, id, corrected: result.latest }];
  }));
  return (
    <section className="mt-6">
      <label className="block">选择阶段或查看错题
        <select className="mt-2 block w-full rounded-lg border p-3 dark:bg-slate-900" value={filter}
          onChange={e => setFilter(e.target.value)}>
          <option value="mistakes">错题回顾（{mistakes.length}）</option>
          {STAGES.map(s => <option key={s.stage} value={`s${s.stage}`}>阶段 {s.stage} · {s.name}</option>)}
          {RUST_PARTS.map(p => <option key={p.part} value={`r${p.part}`}>Rust 第 {p.part} 篇 · {p.name}</option>)}
        </select>
      </label>
      {filter === 'mistakes' ? (
        <div className="mt-5 grid gap-4">
          {!mistakes.length && <p>尚无错题。每道题会保存首答和最近一次结果。</p>}
          {mistakes.map(m => <div key={m.id}>
            <a className="underline" href={`${base}${m.path}#quiz-${m.code}`}>{m.code} · {m.title}</a>
            <span> · {m.corrected ? '已订正' : '待复习'}</span>
            {m.id.startsWith('stage-') && <button type="button" className="ml-3 cursor-pointer underline"
              onClick={() => {
                setFilter(m.group);
                requestAnimationFrame(() => document.getElementById(`quiz-${m.id}`)?.scrollIntoView());
              }}>重做阶段题</button>}
          </div>)}
        </div>
      ) : (
        <>
          <p role="status" className="mt-5">已答 {scores.length}/{selected.length} · 首答正确 {scores.filter(s => s.first).length} · 最近正确 {scores.filter(s => s.latest).length}</p>
          {selected.map(t => {
            const [question, answer, b, c, explanation] = REVIEW[t.code];
            return <div key={t.code} className="mt-8">
              <a className="text-sm underline" href={`${base}${t.path}`}>{t.code} · {t.title}</a>
              <PredictQuiz quizId={`stage-${t.code}`} question={question} explanation={explanation} correctIndex={0}
                options={[answer, b, c].map((text, i) => ({ label: 'ABC'[i], text }))} />
            </div>;
          })}
        </>
      )}
    </section>
  );
}
