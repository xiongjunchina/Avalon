import type { AdminUserSummary, RegistrationChannel } from '@avalon/contracts';
import type { Order } from '../../../packages/contracts/src/admin-order';
import { orderParams } from './AdminOrder';
import { pct } from './AnalyticsUI';

export type AdminUserExportRow = AdminUserSummary & {
  completedCount: number;
  wins: number;
  lastGameAt: string | null;
};

export function channelLabel(channel?: RegistrationChannel): string {
  if (channel === 'wechat') return '微信';
  if (channel === 'web') return '网页';
  return '—';
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(ts);
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = raw == null ? '' : String(raw);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export async function fetchAllAdminUsers(
  request: <T>(path: string) => Promise<T>,
  query: string,
  order?: Order,
  min = 0,
): Promise<AdminUserExportRow[]> {
  const all: AdminUserExportRow[] = [];
  const seen = new Set<string>();
  const extra = orderParams(order, min);
  const suffix = extra ? `&${extra}` : '';
  let offset = 0;
  let total = Infinity;

  while (offset < total) {
    const page = await request<{ users: AdminUserExportRow[]; total: number }>(
      `/users?query=${encodeURIComponent(query)}&limit=100&offset=${offset}${suffix}`,
    );
    total = page.total;
    if (!page.users.length) break;
    for (const user of page.users) {
      if (!seen.has(user.id)) {
        seen.add(user.id);
        all.push(user);
      }
    }
    offset += page.users.length;
  }

  return all;
}

export function buildAdminUsersCsv(users: AdminUserExportRow[], freeAccessMode = false): string {
  const headers = [
    '昵称',
    '6位仙友码',
    '注册渠道',
    '对局场次',
    '完赛场次',
    '胜场',
    '完赛胜率',
    '最近结算',
    '好友数',
    '注册时间',
    '会员状态',
    '会员到期',
    '账号状态',
    '用户ID',
  ];
  const rows = users.map((u) => [
    u.nickname,
    u.playerCode,
    channelLabel(u.registrationChannel),
    u.gamesCount,
    u.completedCount,
    u.wins,
    pct(u.wins, u.completedCount),
    formatDateTime(u.lastGameAt),
    u.friendsCount,
    formatDateTime(u.createdAt),
    u.isVip ? '尊享会员' : freeAccessMode ? '公测全免' : '普通仙友',
    formatDateTime(u.vipUntil),
    u.isBanned ? '已封禁' : '正常',
    u.id,
  ]);
  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  return '\uFEFF' + lines.join('\r\n');
}
