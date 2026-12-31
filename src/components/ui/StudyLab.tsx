import { useState, type ReactNode } from 'react';

export type Control = [label: string, min: number, max: number, initial: number, step?: number];

interface Props {
  title: string;
  controls: Control[];
  children: (values: number[]) => ReactNode;
  onComplete: () => void;
}

/** Keep comparisons on the same inputs until the reader changes a parameter. */
export default function StudyLab({ title, controls, children, onComplete }: Props) {
  const [values, setValues] = useState(() => controls.map(([, , , initial]) => initial));
  const [changed, setChanged] = useState<number[]>([]);
  const complete = changed.length === controls.length;
  return (
    <section className="my-6 rounded-xl border border-teal-500/40 p-5 text-sm">
      <strong>{title}</strong>
      <div className="my-4 grid gap-4 sm:grid-cols-2">
        {controls.map(([label, min, max, , step = 1], i) => (
          <label key={label}>
            <span className="flex justify-between gap-2">
              {label} {changed.includes(i) && '✓'}<output className="font-mono">{values[i]}</output>
            </span>
            <input type="range" className="mt-2 w-full accent-teal-600" min={min} max={max} step={step}
              value={values[i]} onChange={e => {
                const next = values.slice();
                next[i] = e.currentTarget.valueAsNumber;
                setValues(next);
                if (changed.includes(i)) return;
                setChanged([...changed, i]);
                if (changed.length + 1 === controls.length) onComplete();
              }} />
          </label>
        ))}
      </div>
      <div aria-live="polite" className="rounded-lg bg-teal-500/10 p-4 tabular-nums leading-7">
        {children(values)}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-xs">
        <span>{complete ? '已比较全部变量' : `分别调整各项，比较结果（${changed.length}/${controls.length}）`}</span>
        <button type="button" className="cursor-pointer underline" onClick={() => { setValues(controls.map(c => c[3])); setChanged([]); }}>
          恢复参数
        </button>
      </div>
    </section>
  );
}
