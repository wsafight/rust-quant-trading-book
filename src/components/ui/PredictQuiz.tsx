import { Fragment, useState } from 'react';
import { recordAnswer } from '../../lib/progress';
import { optionOrder } from '../../lib/quiz';

function renderInlineCode(text: string) {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) =>
    part.startsWith('`') && part.endsWith('`') && part.length > 2 ? (
      <code
        key={idx}
        className="rounded bg-slate-200/80 dark:bg-slate-800 px-1 py-0.5 font-mono text-[13px] text-slate-900 dark:text-amber-200"
      >
        {part.slice(1, -1)}
      </code>
    ) : (
      <Fragment key={idx}>{part}</Fragment>
    ),
  );
}

interface QuizOption {
  label: string;
  text: string;
}

interface PredictQuizProps {
  quizId: string;
  question: string;
  options: QuizOption[];
  correctIndex: number;
  explanation: string;
  mode?: 'predict' | 'review';
}

export default function PredictQuiz({
  quizId,
  question,
  options,
  correctIndex,
  explanation,
  mode = 'predict',
}: PredictQuizProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const [saved, setSaved] = useState<boolean | null>(null);
  const revealed = selected !== null;
  const isCorrect = selected === correctIndex;
  const isReview = mode === 'review';

  return (
    <div id={`quiz-${quizId}`} className="scroll-mt-20 my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-3">
        <span className="rounded-md bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/25 px-2 py-0.5 text-[11px] font-semibold">
          {isReview ? '阶段测验' : '直觉检视'}
        </span>
        <span className="text-xs text-slate-500 dark:text-slate-400" role="status">
          {saved === false ? '本次作答未保存，请检查浏览器存储权限或可用空间。' : saved ? '首次作答与最近结果已保存在本机' : '答题记录仅写入本机'}
        </span>
      </div>

      <p className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 mt-0! mb-4 leading-snug">
        {renderInlineCode(question)}
      </p>

      <div className="space-y-2">
        {optionOrder(question, options.length).map((idx, position) => {
          const opt = options[idx];
          const isUserChoice = selected === idx;
          const isRight = idx === correctIndex;

          let style =
            'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 hover:border-violet-500/50 text-slate-800 dark:text-slate-200';
          if (revealed) {
            if (isRight) {
              style =
                'border-emerald-500/60 bg-emerald-500/12 text-emerald-900 dark:text-emerald-200 font-medium';
            } else if (isUserChoice) {
              style =
                'border-rose-500/60 bg-rose-500/12 text-rose-900 dark:text-rose-200';
            } else {
              style =
                'border-slate-200/60 dark:border-slate-800/60 opacity-60 text-slate-500 dark:text-slate-400';
            }
          }

          return (
            <button
              key={idx}
              type="button"
              aria-disabled={revealed}
              onClick={() => {
                if (revealed) return;
                setSelected(idx);
                setSaved(recordAnswer(quizId, idx === correctIndex));
              }}
              className={`w-full flex items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-all ${revealed ? 'cursor-default' : 'cursor-pointer'} ${style}`}
            >
              <span className="font-mono text-xs font-bold mt-0.5 shrink-0 opacity-80">
                {String.fromCharCode(65 + position)}
              </span>
              <span className="flex-1">{renderInlineCode(opt.text)}</span>
              {revealed && isRight && <span className="text-emerald-500 text-xs font-bold">✓</span>}
              {revealed && isUserChoice && !isRight && (
                <span className="text-rose-500 text-xs font-bold">✗</span>
              )}
            </button>
          );
        })}
      </div>

      {revealed && (
        <div
          className={`mt-4 rounded-xl border p-4 text-[13.5px] leading-relaxed ${
            isCorrect
              ? 'border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-950/25 text-slate-800 dark:text-slate-200'
              : 'border-amber-500/30 bg-amber-50/80 dark:bg-amber-950/25 text-slate-800 dark:text-slate-200'
          }`}
        >
          <div className="font-semibold mb-1 text-xs">
            {isCorrect ? (isReview ? '回答正确！' : '直觉准确！') : '差一点——看看真实机制：'}
          </div>
          <p role="status" className="m-0!">{renderInlineCode(explanation)}</p>
          <button type="button" className="mt-3 cursor-pointer underline" onClick={() => setSelected(null)}>
            重新作答（保留首答）
          </button>
        </div>
      )}
    </div>
  );
}
