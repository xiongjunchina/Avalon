import { useState, type ReactNode } from 'react';
import { samples, type Order } from '../../../packages/contracts/src/admin-order';

export function cycle(current: Order | undefined, sort: string): Order | undefined {
  if (current?.sort !== sort) return { sort, dir: 'desc' };
  if (current.dir === 'desc') return { sort, dir: 'asc' };
}
export function useOrder(initial?: Order) {
  const [order, set] = useState<Order | undefined>(initial);
  return { order, set, pick: (key: string) => set((prev) => cycle(prev, key)) };
}
export type Ordering = ReturnType<typeof useOrder>;
export function orderParams(order?: Order, min = 0) {
  const params = new URLSearchParams();
  if (order) {
    params.set('sort', order.sort);
    params.set('dir', order.dir);
  }
  if (min) params.set('min', String(min));
  return params.toString();
}
export function SortHead({ field, state, children }: { field: string; state: Ordering; children: ReactNode }) {
  const dir = state.order?.sort === field ? state.order.dir : undefined;
  const next = dir === 'desc' ? '升序' : dir === 'asc' ? '恢复默认顺序' : '降序';
  return (
    <th
      scope="col"
      className="admin-sort-head"
      aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}
    >
      <button type="button" className="admin-sort-btn" title={'点击' + next} onClick={() => state.pick(field)}>
        {children}
        <span aria-hidden="true">{dir === 'asc' ? '↑' : dir === 'desc' ? '↓' : '⇅'}</span>
      </button>
    </th>
  );
}

export function SortSelect({
  options,
  state,
  compact = false,
}: {
  options: Record<string, string>;
  state: Ordering;
  compact?: boolean;
}) {
  const { order, set } = state;
  return (
    <label className={'admin-order-select' + (compact ? ' admin-order-mobile' : '')}>
      排序
      <select
        aria-label="排序方式"
        value={order ? order.sort + ':' + order.dir : ''}
        onChange={(e) => {
          const [sort, dir] = e.target.value.split(':');
          set(sort ? { sort, dir: dir === 'asc' ? 'asc' : 'desc' } : undefined);
        }}
      >
        <option value="">默认顺序</option>
        {Object.entries(options).flatMap(([key, label]) =>
          ['desc', 'asc'].map((d) => (
            <option key={key + d} value={key + ':' + d}>
              {label} {d === 'desc' ? '↓ 降序' : '↑ 升序'}
            </option>
          )),
        )}
      </select>
    </label>
  );
}

export function Minimum({ value, onChange, basis }: { value: number; onChange: (n: number) => void; basis: string }) {
  return (
    <label className="admin-sample">
      最低样本量
      <select aria-label={'最低样本量 · ' + basis} value={value} onChange={(e) => onChange(+e.target.value)}>
        {samples.map((n) => (
          <option key={n} value={n}>
            {n ? '≥ ' + n : '不限'}
          </option>
        ))}
      </select>
      <small>按{basis}</small>
    </label>
  );
}
