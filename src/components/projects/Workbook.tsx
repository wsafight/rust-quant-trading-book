import { revision } from '../../lib/revision';
import { useState } from 'react';
import { PROJECTS, type ProjectId } from '../../data/projects';
import { decimal } from '../../lib/decimal';
import { markProjectComplete } from '../../lib/progress';

type Cell = string | number;
export type Sheet = { title: string; columns: string[]; rows: Cell[][] };
export function Table({ title, columns, rows }: Sheet) {
  return (
    <div className="sheet max-h-96" tabIndex={0} role="region" aria-label={title}>
      <table aria-label={title}>
        <caption className="py-1 pl-3 text-left text-xs sm:hidden">{title} · 横向滑动查看各列</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th scope="col" key={c}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((value, j) => (
                <td key={j}>{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Choice({
  label,
  options,
  value,
  change,
}: {
  label: string;
  options: number[];
  value: number;
  change: (n: number) => void;
}) {
  return (
    <label>
      {label}
      <select className="block w-full" value={value} onChange={(e) => change(Number(e.target.value))}>
        {options.map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
    </label>
  );
}

type Delivery = {
  project: ProjectId;
  settings: string;
  sheets: Sheet[];
  checks: [question: string, answer: number, explanation: string][];
  conclusion: string;
};
// Bind the assessment to this particular run, not a previous set of inputs.
export function Delivery(props: Delivery) {
  return <Assessment key={props.settings} {...props} />;
}
function Assessment({ project, settings, sheets, checks, conclusion }: Delivery) {
  const [step, setStep] = useState(0);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(true);
  const current = checks[step];
  const meta = PROJECTS.find((p) => p.id === project)!;
  const report = [
    `# ${meta.title}：${meta.output}`,
    `合成数据，仅供教学。代码版本：${revision}。`,
    settings,
    ...sheets.map(({ title, columns, rows }) =>
      [
        `## ${title}`,
        '',
        ...[columns, columns.map(() => '---'), ...rows].map((r) => `|${r.join('|')}|`),
      ].join('\n'),
    ),
    '## 验收记录',
    ...checks.map(([q, a, why]) => `${q}：${a}。${why}`),
    '## 结论与范围',
    conclusion,
  ].join('\n\n');
  return (
    <section className="mt-7 border-l-4 border-teal-600 bg-teal-50 p-5 dark:bg-teal-950/40">
      <h2 className="!mt-0">
        验收与交付 · {step}/{checks.length}
      </h2>
      {checks.slice(0, step).map(([q, a, why]) => (
        <p className="mb-2 text-sm" key={q}>
          ✓ {q}：{a}。{why}
        </p>
      ))}
      {current ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = decimal(input);
            if (n === null || Math.abs(n - current[1]) > 1e-8) {
              setError(n === null ? '请输入数字，不带单位。' : `再核算一次：${current[2]}`);
              return;
            }
            if (step + 1 === checks.length) setSaved(markProjectComplete(project));
            setError('');
            setInput('');
            setStep(step + 1);
          }}
        >
          <label>
            {current[0]}
            <input
              type="text"
              className="mt-2 block"
              maxLength={24}
              autoComplete="off"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
          <button className="action mt-3" type="submit">
            核对答案
          </button>
          <p role="alert">{error}</p>
        </form>
      ) : (
        <div role="status">
          <p>{conclusion}</p>
          {!saved && <p>本机无法保存进度，请下载留存。</p>}
          <a
            className="action mt-4"
            href={`data:text/markdown;charset=utf-8,${encodeURIComponent(report)}`}
            download={`${project}.md`}
          >
            下载{meta.output}（Markdown）
          </a>
        </div>
      )}
    </section>
  );
}
