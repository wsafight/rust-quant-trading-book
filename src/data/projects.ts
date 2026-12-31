export const PROJECTS = [
  {
    id: 'ledger',
    title: '交易账本审计',
    brief: '同一笔成交来了两次，又收到同号异价回报。核对每一行，找出反手后的真实权益。',
    output: '逐笔对账表',
    codes: ['07', 'R03'],
  },
  {
    id: 'recovery',
    title: '交易系统故障恢复',
    brief: '行情从 41 跳到 44，撤单也没回音。用拒单和恢复后的探测单证明闸门有效。',
    output: '故障与拒单时间线',
    codes: ['04', '11', '12', '16', 'R06', 'R14', 'R20'],
  },
  {
    id: 'trend',
    title: '双均线策略研究',
    brief: '冻结均线窗口和执行延迟，用 24 日基准或 60 日情景检查后半段能否跑赢现金。',
    output: '样本外研究报告',
    codes: ['08C', '22', '23', '24', '25', '26', '27', 'R15', 'R18', 'R22'],
  },
  {
    id: 'factors',
    title: '多因子选股与指数增强',
    brief: '用盈利收益率和动量构建五组组合。指数增强的超额来自高分股、低分股，还是换手成本？',
    output: '分组回测与归因表',
    codes: ['08B', '17B', '18C', '18E', '09C', 'R11'],
  },
  {
    id: 'etf',
    title: 'ETF 多资产组合管理',
    brief: '股债金三只 ETF，比较目标权重和最小方差解。价格变动后决定是否调仓，再测一次股债同跌。',
    output: '组合调仓与压力报告',
    codes: ['05C', '19', '19B', '19C', '19D', 'R13'],
  },
] as const;
export type ProjectId = (typeof PROJECTS)[number]['id'];
