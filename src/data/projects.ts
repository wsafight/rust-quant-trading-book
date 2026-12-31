export const PROJECTS = [
  {
    id: 'ledger',
    title: '交易账本审计',
    brief: '同一笔成交来了两次，又收到同号异价回报。核对每一行，找出反手后的真实权益。',
    output: '逐笔对账表',
    codes: ['07', 'R03'],
  },
] as const;
export type ProjectId = (typeof PROJECTS)[number]['id'];
