import { ARCHETYPES, priceToY, type ModeProps } from './model';

interface Props extends ModeProps {
  selectedArchetypeId: string;
  setSelectedArchetypeId: (id: string) => void;
}

export default function ArchetypeMode({
  palette, selectedArchetypeId, setSelectedArchetypeId, setDone,
}: Props) {
  const activeArchetype = ARCHETYPES.find((a) => a.id === selectedArchetypeId) ?? ARCHETYPES[0];
  return (
    <div className="space-y-4">
      <div className="text-xs text-slate-600 dark:text-slate-300">
        点击下面 4 种最常见的 K 线长相，看清<strong>这根蜡烛里刚刚发生了什么多空博弈</strong>（记住：它只描述过去，不是算命公式）：
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {ARCHETYPES.map((a) => {
          const up = a.close >= a.open;
          const fill = up ? palette.upFill : palette.downFill;
          const stroke = up ? palette.upStroke : palette.downStroke;
          const selected = a.id === activeArchetype.id;
          const topY = priceToY(Math.max(a.open, a.close), 12, 92);
          const botY = priceToY(Math.min(a.open, a.close), 12, 92);
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => {
                setSelectedArchetypeId(a.id);
                setDone((prev) =>
                  prev.archetypes.includes(a.id)
                    ? prev
                    : { ...prev, archetypes: [...prev.archetypes, a.id] },
                );
              }}
              className={`rounded-xl border p-3 text-center transition-all cursor-pointer ${
                selected
                  ? 'border-violet-500/60 bg-violet-500/10 shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <svg viewBox="0 0 80 116" className="mx-auto h-24 w-16 select-none">
                <line
                  x1={40}
                  y1={priceToY(a.high, 12, 92)}
                  x2={40}
                  y2={priceToY(a.low, 12, 92)}
                  stroke={stroke}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                />
                <rect
                  x={26}
                  y={topY}
                  width={28}
                  height={Math.max(3, botY - topY)}
                  rx={2}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={1.3}
                />
              </svg>
              <div className="text-xs font-bold text-slate-900 dark:text-white mt-1">
                {a.name}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                {a.badge}
              </div>
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-violet-500/30 bg-violet-500/8 p-4 text-xs space-y-2 leading-relaxed">
        <div className="font-bold text-slate-900 dark:text-white">
          {activeArchetype.name}（{activeArchetype.badge}）
        </div>
        <p className="m-0! text-slate-700 dark:text-slate-200">
          <strong>刚刚发生了什么：</strong>
          {activeArchetype.whatHappened}
        </p>
        <p className="m-0! text-violet-800 dark:text-violet-300">
          <strong>量化祛魅提醒：</strong>
          {activeArchetype.quantWarning}
        </p>
      </div>
    </div>
  );
}
