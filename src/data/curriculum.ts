import { entries } from './generated/curriculum.ts';

export interface CurriculumLesson {
  lessonNumber: number;
  lessonCode: string;
  slug: string;
  stage: number;
  stageName: string;
  title: string;
  subtitle: string;
  quantFocus: string[];
  labName: string;
  readMinutes: number;
  rustChapterSlug?: string;
  rustChapterTitle?: string;
  rustLinkKind?: 'direct' | 'related';
  optional?: boolean;
  status: 'live' | 'upcoming';
}

export interface StageMeta {
  stage: number;
  name: string;
  tagline: string;
}

export const STAGES: StageMeta[] = [
  {
    stage: 0,
    name: '交易零基础先修',
    tagline: '从菜市场盘口、账单基本词、资产货架、K 线图读懂到跨市场规则摩擦，零门槛打通交易与看盘常识。',
  },
  {
    stage: 1,
    name: '看懂成交与隐形成本',
    tagline: '亲手把盘口买穿、体验做市商被“抢跑”，看清每一笔成交背后看不见的费用。',
  },
  {
    stage: 2,
    name: '合约规则、仓位数学与资金账本',
    tagline: '算清永续费率、杠杆 ETF 磨损、ETF 溢价、利率地心引力与凯利仓位，守住账户每一分账。',
  },
  {
    stage: 3,
    name: '策略研发与回测防骗',
    tagline: '从交易心理学出发，学会把想法写成可回测规则并扣齐成本，拆穿撮合幻想、脏数据与过拟合陷阱。',
  },
  {
    stage: 4,
    name: '主流策略流派与截面选股',
    tagline: '拆解做市报价、OFI、配对套利、趋势与网格，再从 Rank IC 过渡到动量、多因子与机器学习阈值。',
  },
  {
    stage: 5,
    name: '组合风险、期权与实盘监控',
    tagline: '用风险平价、再平衡、尾部压力与最小方差管住组合，再用期权 Greeks、Alpha 衰减监控与流派全景收口。',
  },
  {
    stage: 6,
    name: '实盘自动化与系统避坑常识',
    tagline: '把策略搬上实盘前的 6 道系统护栏：断网超时、一键急停、协议精度、并发错账与洪峰卡顿（第 46–48 课 / 代号 13–15 可作自动化进阶选修）。',
  },
  {
    stage: 7,
    name: '综合实践：交付策略研究报告',
    tagline: '用 24 个合成交易日走完假设、数据审计、逐日核账、保留验证、纸面监控与报告，和 Rust 程序逐笔核对。',
  },
];

export const CURRICULUM: CurriculumLesson[] = entries;

export const LIVE_LESSONS = CURRICULUM.filter((l) => l.status === 'live');

export const LESSON_ORDER_MAP: Record<string, number> = Object.fromEntries(
  CURRICULUM.map((lesson, index) => [lesson.slug, index + 1]),
);

export function getLessonOrder(slug: string): number {
  return LESSON_ORDER_MAP[slug] ?? 0;
}

export function formatLessonOrder(slug: string): string {
  const order = getLessonOrder(slug);
  return order > 0 ? String(order).padStart(2, '0') : '';
}
