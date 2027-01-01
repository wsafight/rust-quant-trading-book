import { useId, useState, type ReactNode } from 'react';

export type Control = [label: string, min: number, max: number, initial: number, step?: number];

interface Props {
  title: string;
  controls: Control[];
  children: (values: number[]) => ReactNode;
  onComplete: () => void;
}

/** Keep comparisons on the same inputs until the reader changes a parameter. */
export default function StudyLab({ title, controls, children, onComplete }: Props) {
  const id = useId();
  const [values, setValues] = useState(() => controls.map(([, , , initial]) => initial));
  const [changed, setChanged] = useState<number[]>([]);
  const complete = changed.length === controls.length;
  return (
    <section className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm text-sm">
      <div className="mb-3">
        <span className="inline-block rounded-md bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/25 px-2 py-0.5 text-[11px] font-semibold mb-1">
          交互实验台
        </span>
        <strong className="block text-base text-slate-900 dark:text-white">{title}</strong>
      </div>
      <div className="my-4 grid gap-4 sm:grid-cols-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4">
        {controls.map(([label, min, max, , step = 1], i) => (
          <div key={label}>
            <span className="flex justify-between gap-2 text-xs">
              <label htmlFor={`${id}-${i}`} className="text-slate-600 dark:text-slate-300">{label} {changed.includes(i) && '✓'}</label>
              <output className="font-mono font-bold text-slate-900 dark:text-white">{values[i]}</output>
            </span>
            <input id={`${id}-${i}`} type="range" className="mt-2 w-full accent-teal-600 cursor-pointer" min={min} max={max} step={step}
              value={values[i]} onChange={e => {
                const next = values.slice();
                next[i] = e.currentTarget.valueAsNumber;
                setValues(next);
                if (changed.includes(i)) return;
                setChanged([...changed, i]);
                if (changed.length + 1 === controls.length) onComplete();
              }} />
          </div>
        ))}
      </div>
      <div aria-live="polite" className="rounded-xl border border-teal-500/25 bg-teal-500/8 p-4 tabular-nums leading-7">
        {children(values)}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span>{complete ? '已比较全部变量' : `分别调整各项，比较结果（${changed.length}/${controls.length}）`}</span>
        <button type="button" className="cursor-pointer underline hover:text-teal-600 dark:hover:text-teal-400" onClick={() => { setValues(controls.map(c => c[3])); setChanged([]); }}>
          恢复参数
        </button>
      </div>
    </section>
  );
}
