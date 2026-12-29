import { createContext, useContext, useEffect, useState } from 'react';
import { defaultWinMinimum, type Board, type Order } from '../../../packages/contracts/src/admin-order';
import type { Report } from '../../../packages/contracts/src/admin-analytics';
import { orderParams, useOrder, Minimum } from './AdminOrder';

type Source = {
  load: (params: string, current: () => boolean) => Promise<Report | undefined>;
  winMinimum: [number, (value: number) => void];
  snapshotMinimum?: number;
};
export const BoardSource = createContext<Source | undefined>(undefined);

function WinMinimum({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  const next = Number(draft);
  const valid = /^[1-9][0-9]*$/.test(draft) && Number.isSafeInteger(next);
  return (
    <form
      className="win-minimum admin-sample seg"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onChange(next);
      }}
    >
      <label>
        最低完赛
        <input
          aria-label="最低完赛局数"
          inputMode="numeric"
          value={draft}
          aria-invalid={!valid}
          onChange={(e) => setDraft(e.target.value.trim())}
        />
        局
      </label>
      <button type="submit" disabled={!valid || next === value}>
        应用
      </button>
      {value !== defaultWinMinimum && (
        <button type="button" onClick={() => onChange(defaultWinMinimum)}>
          恢复 {defaultWinMinimum} 局
        </button>
      )}
      {!valid && <span role="alert">请输入正整数，当前按 {value} 局上榜</span>}
    </form>
  );
}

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
export type RankingView = { order?: Order; id?: string };
export function useBoard(report: Report, board: Board, initial?: RankingView) {
  const state = useOrder(initial?.order);
  const source = useContext(BoardSource);
  const load = source?.load;
  const wins = board === 'wins';
  const defaultMin = wins ? (source?.snapshotMinimum ?? defaultWinMinimum) : 0;
  const localMinimum = useState(defaultMin);
  const [min, setMin] = wins && source ? source.winMinimum : localMinimum;
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: Report }>();
  const key = state.order || min !== defaultMin ? 'board=' + board + '&' + orderParams(state.order, min) : '';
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
  const narrow = !wins && (state.order?.sort === 'recent' || state.order?.sort === 'previous') && min > 10;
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
  const control = wins ? (
    <WinMinimum key={min} value={min} onChange={setMin} />
  ) : (
    <Minimum value={min} onChange={setMin} basis={basis} />
  );
  return { state, control, data, empty, min };
}
