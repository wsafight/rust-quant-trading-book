import { entries } from './generated/rustCurriculum.ts';

export interface RustChapterMeta {
  chapterNumber: number;
  chapterCode: string;
  slug: string;
  part: number;
  partName: string;
  title: string;
  subtitle: string;
  engineeringGoal: string;
  rustConcepts: string[];
  readMinutes: number;
  quantLessonSlug?: string;
  quantLessonTitle?: string;
}

export interface RustPartMeta {
  part: number;
  name: string;
  tagline: string;
}

export const RUST_PARTS: RustPartMeta[] = [
  {
    part: 0,
    name: '环境起步与路线选择',
    tagline: '跑通本地 Cargo 测试与最小所有权/借用边界，按自身基础选择入门路线 A 或进阶路线 B。',
  },
  {
    part: 1,
    name: '零误差数据底座',
    tagline: '用 Newtype、BTreeMap 与 i128 整数刻度约束单位、表示精度和盘口更新顺序。',
  },
  {
    part: 2,
    name: '撮合、执行与风控核心',
    tagline: '用枚举和穷尽匹配约束状态转换，通过运行时校验与边界测试核对数量和风险敞口。',
  },
  {
    part: 3,
    name: '协议、并发与高可靠系统',
    tagline: '通过零浮点 serde 解析、单写者全序堆与 Tokio 有界背压守住极端行情下的确定性。',
  },
  {
    part: 4,
    name: '量化算法库与端到端边界',
    tagline: '用 Const Generics、零分配快照与 NaN/Inf 严格拒收实现策略算法与全链路防线。',
  },
  {
    part: 5,
    name: '从历史数据到研究报告',
    tagline: '用同一份收盘序列实现策略、核算成本，导出可复查的离线研究记录。',
  },
];

export const RUST_CURRICULUM: RustChapterMeta[] = entries;
