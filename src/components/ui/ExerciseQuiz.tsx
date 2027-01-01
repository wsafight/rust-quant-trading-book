import { useEffect, useRef, useState } from 'react';
import type { Exercise } from '../../data/exercises';
import { decimal } from '../../lib/decimal';
import { recordAnswer } from '../../lib/progress';

export function grade(item: Exercise, raw: string): boolean | null {
  if (!raw.trim()) return null;
  if ('answer' in item) {
    const n = decimal(raw);
    return n === null ? null : Math.abs(n - item.answer) < 1e-8;
  }
  // Reject fullwidth Chinese punctuation, fullwidth ASCII letters/operators, and ideographic space without penalizing first-attempt score.
  if (/[？，。（）【】「」：；！＞＜－｜＆［］．＋＝Ａ-Ｚａ-ｚ０-９\u3000]/.test(raw)) return null;
  // Normalize whitespace around punctuation & Unicode minus, collapse repeated spaces,
  // and safely trim spaces around member-access '.' without collapsing invalid '. .' into '..'.
  const normalize = (s: string) => {
    let out = s
      .trim()
      .replace(/[−–]/g, '-')
      .replace(/\s+/g, ' ')
      .replace(/\s*([()\[\]<>\-&;,])\s*/g, '$1')
      .replace(/\s*\.\.\s*/g, '..');
    if (!/\.\s+\./.test(out)) {
      out = out
        .replace(/([a-zA-Z0-9_)\]])\s*\.\s*([a-zA-Z_])/g, '$1.$2')
        .replace(/^\.\s+([a-zA-Z_])/g, '.$1');
    }
    return out;
  };
  return item.fixes.some((s) => normalize(s) === normalize(raw));
}
export default function ExerciseQuiz({ item, id }: { item: Exercise; id: string }) {
  const [raw, setRaw] = useState('');
  const [saved, setSaved] = useState(true);
  const [invalid, setInvalid] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const retryRef = useRef<HTMLButtonElement | null>(null);
  const numeric = 'answer' in item;
  // Keep keyboard focus inside the quiz when the submit button is swapped for the retry action.
  useEffect(() => {
    if (result !== null) retryRef.current?.focus();
  }, [result]);
  return (
    <form
      id={`quiz-${id}`}
      className="my-7 scroll-mt-20 rounded-xl border border-teal-600/40 p-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (result !== null) return;
        const correct = grade(item, raw);
        if (correct === null) {
          setInvalid(true);
          return;
        }
        setResult(correct);
        setSaved(recordAnswer(id, correct));
      }}
    >
      {!saved && <p role="alert">本次作答未保存，请检查浏览器存储权限或可用空间。</p>}
      <strong className="text-sm text-teal-800 dark:text-teal-300">
        {numeric
          ? item.unit === '%'
            ? '计算填空 · 只填百分数数值（如 12% 填 12，不含 %）'
            : '计算填空 · 只填数字'
          : 'Rust 纠错 · 只填替换片段，不执行代码'}
      </strong>
      <label className="my-3 block font-medium" htmlFor={`input-${id}`}>
        {item.question}
      </label>
      {!numeric && (
        <pre className="my-3 overflow-x-auto rounded-md bg-slate-200 p-3 text-sm dark:bg-slate-800">
          <code>{item.broken}</code>
        </pre>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          id={`input-${id}`}
          className="w-48 max-w-full rounded-md border px-3 py-2 font-mono"
          type="text"
          maxLength={80}
          spellCheck={false}
          autoComplete="off"
          readOnly={result !== null}
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value);
            setInvalid(false);
          }}
        />
        {numeric && <span>{item.unit}</span>}
        {result === null ? (
          <button type="submit" className="cursor-pointer rounded-md bg-teal-700 px-4 py-2 text-white">
            提交答案
          </button>
        ) : (
          <button
            ref={retryRef}
            type="button"
            className="cursor-pointer underline"
            onClick={() => {
              setResult(null);
              setRaw('');
              inputRef.current?.focus();
            }}
          >
            重新作答（保留首答）
          </button>
        )}
      </div>
      {invalid && (
        <p role="alert" className="mt-3">
          {numeric ? '请输入十进制数字，可带负号，勿含千分位逗号或单位。' : '请填写半角英文/符号修正片段（勿用中文全角标点或全角运算符）。'}本次未计分。
        </p>
      )}
      {result !== null && (
        <p role="status" className="mt-3 text-sm leading-6">
          {result ? '正确' : '再检查一下'}。参考答案：
          <code>{numeric ? `${item.answer} ${item.unit}` : item.fixes.join(' 或 ')}</code>。{item.explanation}
        </p>
      )}
    </form>
  );
}
