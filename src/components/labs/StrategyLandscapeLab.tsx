import { useMemo, useState } from 'react';
import { useLabCompletion } from '../../lib/useLabCompletion';

type RegimeId = 'trend' | 'range' | 'crisis' | 'slow-bull';
type ProfileId = 'retail' | 'small-team' | 'institution';

interface StrategyArchetype {
  id: string;
  name: string;
  subtitle: string;
  winRateProfile: string;
  capacity: string;
  edgeSource: string;
  nemesis: string;
  scores: Record<RegimeId, number>; // 1..5
  feasibility: Record<ProfileId, { level: '推荐' | '谨慎尝试' | '不建议硬碰'; note: string }>;
}

const REGIMES: Array<{ id: RegimeId; label: string; desc: string }> = [
  { id: 'trend', label: '单边大趋势（暴涨/暴跌）', desc: '价格沿着一个方向持续奔跑，突破不断延续。' },
  { id: 'range', label: '宽幅震荡（来回拉锯）', desc: '价格在区间里反复上下折返，没有明确大方向。' },
  { id: 'crisis', label: '流动性危机（黑天鹅）', desc: '相关性突然飙升、盘口变薄、插针与踩踏频发。' },
  { id: 'slow-bull', label: '温和慢牛（低波缓涨）', desc: '大盘稳步抬升，个股分化明显，波动适中。' },
];

const PROFILES: Array<{ id: ProfileId; label: string }> = [
  { id: 'retail', label: '个人业余（中低频 / 普通费率）' },
  { id: 'small-team', label: '小型专业团队（云服务器 + 完整风控）' },
  { id: 'institution', label: '头部机构（机房托管 + VIP 负费率）' },
];

const STRATEGIES: StrategyArchetype[] = [
  {
    id: 'cta',
    name: 'CTA 趋势跟踪',
    subtitle: '顺势追突破，截断亏损让利润奔跑',
    winRateProfile: '低胜率（35%~45%）· 高赔率',
    capacity: '中高容量（期货/主流币/大宗）',
    edgeSource: '赚市场情绪惯性与大周期供需失衡的钱；暴跌市也能靠做空大赚。',
    nemesis: '长期无方向的震荡磨底——反复假突破来回止损，极度考验心理承受力。',
    scores: { trend: 5, range: 1, crisis: 4, 'slow-bull': 3 },
    feasibility: {
      retail: { level: '推荐', note: '逻辑透明、频率低、不拼毫秒网速，非常适合个人用日线/4H 级别严格执行纪律。' },
      'small-team': { level: '推荐', note: '跨品种（股指+商品+债券+加密）分散组合后，危机保护能力极强。' },
      institution: { level: '推荐', note: '机构大资金的核心配置腿之一，常用来对冲股票多头暴跌。' },
    },
  },
  {
    id: 'multifactor',
    name: '多因子 / 指数增强',
    subtitle: '买一篮子高股息/低估值/高质量标的',
    winRateProfile: '中胜率 · 稳健复利',
    capacity: '分层显著（大盘指增高容量 / 小微盘易拥挤）',
    edgeSource: '赚企业盈利增长、红利现金流与市场定价偏差（小盘/估值/质量/动量）的钱。',
    nemesis: '风格极端切换（例如突然只涨巨头、小盘股集体踩踏）或全市场系统性熊市。',
    scores: { trend: 3, range: 3, crisis: 2, 'slow-bull': 5 },
    feasibility: {
      retail: { level: '推荐', note: '直接买红利/低波/宽基 ETF 再配国债做再平衡，就能拿到最省心的“低配版多因子”。' },
      'small-team': { level: '推荐', note: '周频/月频调仓即可，对硬件要求低，重点在于严防过拟合与数据清洗。' },
      institution: { level: '推荐', note: '公募指增与百亿量化私募的绝对主力战场，靠因子迭代与交易成本优化取胜。' },
    },
  },
  {
    id: 'grid',
    name: '网格震荡交易',
    subtitle: '设定上下界，每跌一格买、每涨一格卖',
    winRateProfile: '高胜率（单笔常赚）· 尾部风险大',
    capacity: '中小容量',
    edgeSource: '赚价格在区间内反复来回波动的“摆动钱”，横盘震荡市体验极佳。',
    nemesis: '单边暴跌跌穿下界一路接飞刀套死；或单边大牛市早早卖光全部筹码踏空。',
    scores: { trend: 1, range: 5, crisis: 1, 'slow-bull': 3 },
    feasibility: {
      retail: { level: '谨慎尝试', note: '规则极简单，但只适合用在“长期不归零的宽基/红利 ETF 现货”上，切忌对垃圾山寨币或高杠杆开网格！' },
      'small-team': { level: '谨慎尝试', note: '通常需结合趋势过滤或动态区间风控，避免裸抗单边破网。' },
      institution: { level: '谨慎尝试', note: '机构很少做静态网格，往往将其升级为带库存偏斜的动态做市模型。' },
    },
  },
  {
    id: 'stat-arb',
    name: '统计套利 / 期现套利',
    subtitle: '配对价差回归、永续资金费率吃息',
    winRateProfile: '高胜率 · 怕偶发黑天鹅',
    capacity: '中等容量',
    edgeSource: '赚两个高度相关资产的短暂定价错位，或永续合约多头支付的过夜资金费率。',
    nemesis: '配对协整突然永久破裂、双边下单发生单腿成交风险，或牛转熊费率骤降。',
    scores: { trend: 3, range: 4, crisis: 2, 'slow-bull': 4 },
    feasibility: {
      retail: { level: '谨慎尝试', note: '低频期现套利（现货+1x空永续吃正费率）可小仓体验；但跨所搬砖与高频配对极易卡在单腿风险和手续费上。' },
      'small-team': { level: '推荐', note: '配合 OMS 状态机与单腿强平保护后，是中小量化团队最经典的稳健收益来源。' },
      institution: { level: '推荐', note: '具备低借券成本、跨所信用额度与极低费率，夏普比率高但容量受限。' },
    },
  },
  {
    id: 'hft-mm',
    name: '高频做市 / 微观 Alpha（OFI）',
    subtitle: '双边挂单赚价差、抓毫秒级订单流',
    winRateProfile: '极高胜率 · 极度依赖速度与费率',
    capacity: '低容量（收益上限受盘口深度限制）',
    edgeSource: '为市场提供即时流动性赚取买卖价差 + 交易所 Maker 返佣 + 短瞬订单流预测。',
    nemesis: '逆向选择（被更快的人抢跑）、风控薄弱导致极端行情库存堆积，以及普通账户高昂手续费。',
    scores: { trend: 2, range: 5, crisis: 3, 'slow-bull': 4 },
    feasibility: {
      retail: { level: '不建议硬碰', note: '普通个人没有机房直连、硬风控和负 Maker 费率，冲进高频做市几乎必然在常规与危机行情中被逆向选择收割。' },
      'small-team': { level: '谨慎尝试', note: '只有在小众次主流品种或拿到做市商 VIP 费率档位后才具可行性，且危机日能否拉开价差活下来全靠硬核风控与库存偏斜。' },
      institution: { level: '推荐', note: '拥有托管机房、微秒级撤单与库存对冲的顶级做市商，反而常在流动性危机的高波动宽价差中创下盈利纪录。' },
    },
  },
];

export default function StrategyLandscapeLab() {
  const [regime, setRegime] = useState<RegimeId>('range');
  const [profile, setProfile] = useState<ProfileId>('retail');
  const [selectedId, setSelectedId] = useState<string>('cta');

  const touch = useLabCompletion('21-strategy-landscape');

  const activeRegime = REGIMES.find((r) => r.id === regime) ?? REGIMES[0];
  const activeStrategy = STRATEGIES.find((s) => s.id === selectedId) ?? STRATEGIES[0];

  const sorted = useMemo(() => {
    return [...STRATEGIES].sort((a, b) => b.scores[regime] - a.scores[regime]);
  }, [regime]);

  const badgeClass = (level: '推荐' | '谨慎尝试' | '不建议硬碰') => {
    if (level === '推荐') {
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    }
    if (level === '谨慎尝试') {
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    }
    return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
  };

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm space-y-5">
      <div>
        <span className="inline-block rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/25 px-2 py-0.5 text-[11px] font-semibold mb-1">
          交互体验台 · 量化策略流派与行情天气匹配台
        </span>
        <h3 className="text-base font-bold text-slate-900 dark:text-white m-0!">
          没有永远赚钱的圣杯：切换行情天气与自身条件，看 5 大流派谁吃香、谁挨打
        </h3>
      </div>

      {/* Step 1: Regime */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          第一步：切换当前市场天气
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {REGIMES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setRegime(r.id);
                touch();
              }}
              className={`rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                regime === r.id
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="text-xs font-bold">{r.label}</div>
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 m-0!">{activeRegime.desc}</p>
      </div>

      {/* Step 2: Profile */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          第二步：切换你的资金与基础设施条件
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {PROFILES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setProfile(p.id);
                touch();
              }}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                profile === p.id
                  ? 'border-sky-500/50 bg-sky-500/10 text-sky-800 dark:text-sky-200'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Ranked Strategy Bars */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          当前行情适配度排行（点击任意流派查看赚谁的钱与最大天敌）：
        </div>
        {sorted.map((s) => {
          const score = s.scores[regime];
          const feas = s.feasibility[profile];
          const isSelected = s.id === activeStrategy.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSelectedId(s.id);
                touch();
              }}
              className={`w-full rounded-xl border p-3 text-left transition-all cursor-pointer ${
                isSelected
                  ? 'border-emerald-500/60 bg-emerald-500/8 shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/35 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    {s.name}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
                    · {s.subtitle}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${badgeClass(
                      feas.level,
                    )}`}
                  >
                    当前身份：{feas.level}
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200">
                    行情适配 {score}/5
                  </span>
                </div>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    score >= 4
                      ? 'bg-emerald-500'
                      : score === 3
                        ? 'bg-sky-500'
                        : score === 2
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                  }`}
                  style={{ width: `${(score / 5) * 100}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Strategy Detail */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 p-4 space-y-2.5 text-xs leading-relaxed">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            流派档案：{activeStrategy.name}
          </div>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            {activeStrategy.winRateProfile} · {activeStrategy.capacity}
          </span>
        </div>
        <p className="m-0! text-slate-700 dark:text-slate-200">
          <strong className="text-emerald-700 dark:text-emerald-300">核心收益来源（赚谁的钱）：</strong>
          {activeStrategy.edgeSource}
        </p>
        <p className="m-0! text-slate-700 dark:text-slate-200">
          <strong className="text-rose-700 dark:text-rose-300">最大天敌（什么时候爆雷）：</strong>
          {activeStrategy.nemesis}
        </p>
        <p className="m-0! pt-2 border-t border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200">
          <strong className="text-sky-700 dark:text-sky-300">
            针对「{PROFILES.find((p) => p.id === profile)?.label}」的实操建议：
          </strong>
          {activeStrategy.feasibility[profile].note}
        </p>
      </div>
    </div>
  );
}
