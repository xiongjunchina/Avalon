import { createContext, useContext, useEffect, useState } from 'react';
import type { Board, Order } from '../../../packages/contracts/src/admin-order';
import type { Report } from '../../../packages/contracts/src/admin-analytics';
import { orderParams, useOrder, Minimum } from './AdminOrder';

export const BoardSource = createContext<
  ((params: string, current: () => boolean) => Promise<Report | undefined>) | undefined
>(undefined);

const samples: Record<string, string> = {
  blueWins: '蓝方局数',
  blueGames: '蓝方局数',
  blueRate: '蓝方局数',
  redWins: '红方局数',
  redGames: '红方局数',
  redRate: '红方局数',
  together: '同阵营局数',
  togetherWins: '同阵营局数',
  togetherRate: '同阵营局数',
  opposed: '交锋局数',
  opposedWins: '交锋局数',
  opposedLosses: '交锋局数',
  opposedRate: '交锋局数',
  tasks: '实际出征次数',
  successes: '实际出征次数',
  successRate: '实际出征次数',
  recent: '近十局样本',
  previous: '此前十局样本',
  difference: '前后二十局样本',
};
const bases: Partial<Record<Board, string>> = {
  pairs: '同桌局数',
  blue: '蓝方局数',
  red: '红方局数',
  specialty: '代表角色局数',
  leaders: '普通提案次数',
};
export type RankingView = { min: number; order?: Order; id?: string };
export function useBoard(report: Report, board: Board, initial?: RankingView) {
  const state = useOrder(initial?.order);
  const [min, setMin] = useState(initial?.min ?? 0);
  const [retry, setRetry] = useState(0);
  const load = useContext(BoardSource);
  const [result, setResult] = useState<{ key: string; data?: Report }>();
  const key = state.order || min ? 'board=' + board + '&' + orderParams(state.order, min) : '';
  useEffect(() => {
    if (!load || !key) return;
    let active = true;
    setResult(undefined);
    load(key, () => active)
      .then((data) => {
        if (active) setResult({ key, data });
      })
      .catch(() => {
        if (active) setResult({ key });
      });
    return () => {
      active = false;
    };
  }, [key, load, retry]);
  const remote = Boolean(key && load);
  const data = remote ? (result?.key === key ? result.data : undefined) : report;
  const narrow = (state.order?.sort === 'recent' || state.order?.sort === 'previous') && min > 10;
  const empty =
    remote && !data ? (
      result?.key === key ? (
        <button type="button" className="admin-retry" onClick={() => setRetry((n) => n + 1)}>
          暂未取得排名，点击重试
        </button>
      ) : (
        <span role="status">正在统计…</span>
      )
    ) : narrow ? (
      '该列最多统计 10 局，请降低最低样本量'
    ) : undefined;
  const basis = samples[state.order?.sort ?? ''] ?? bases[board] ?? '有效完赛局数';
  const control = <Minimum value={min} onChange={setMin} basis={basis} />;
  return { state, control, data, empty, min };
}
