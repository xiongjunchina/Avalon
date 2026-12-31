import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAdminUsersCsv, channelLabel, fetchAllAdminUsers, type AdminUserExportRow } from '../src/admin-users-export';

test('channelLabel maps registration channels to Chinese labels', () => {
  assert.equal(channelLabel('wechat'), '微信');
  assert.equal(channelLabel('web'), '网页');
  assert.equal(channelLabel(undefined), '—');
});

test('fetchAllAdminUsers paginates and deduplicates across pages', async () => {
  const makeUser = (id: string, playerCode: string, channel: 'wechat' | 'web'): AdminUserExportRow => ({
    id,
    nickname: `玩家-${playerCode}`,
    playerCode,
    registrationChannel: channel,
    isBanned: false,
    isVip: false,
    vipUntil: null,
    gamesCount: 3,
    completedCount: 2,
    wins: 1,
    lastGameAt: '2026-12-30T12:00:00.000Z',
    friendsCount: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
  });

  const u1 = makeUser('11111111-1111-1111-1111-111111111111', '100001', 'wechat');
  const u2 = makeUser('22222222-2222-2222-2222-222222222222', '100002', 'web');
  const u3 = makeUser('33333333-3333-3333-3333-333333333333', '100003', 'wechat');

  const calls: string[] = [];
  const rows = await fetchAllAdminUsers(async <T,>(path: string) => {
    calls.push(path);
    if (path.includes('offset=0')) return { users: [u1, u2], total: 3 } as T;
    return { users: [u2, u3], total: 3 } as T;
  }, '100', { sort: 'games', dir: 'desc' }, 0);

  assert.equal(calls.length, 2);
  assert.match(calls[0]!, /limit=100&offset=0&sort=games&dir=desc/);
  assert.deepEqual(rows.map((u) => u.id), [u1.id, u2.id, u3.id]);
});

test('buildAdminUsersCsv emits UTF-8 BOM, channel labels and escapes formulas/quotes', () => {
  const csv = buildAdminUsersCsv([
    {
      id: 'id-1',
      nickname: '=SUM(1,2),"悟空"',
      playerCode: '888888',
      registrationChannel: 'wechat',
      isBanned: false,
      isVip: true,
      vipUntil: '2027-01-01T00:00:00.000Z',
      gamesCount: 10,
      completedCount: 8,
      wins: 5,
      lastGameAt: '2026-12-30T12:00:00.000Z',
      friendsCount: 2,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'id-2',
      nickname: '普通网页',
      playerCode: '123456',
      registrationChannel: 'web',
      isBanned: true,
      isVip: false,
      vipUntil: null,
      gamesCount: 0,
      completedCount: 0,
      wins: 0,
      lastGameAt: null,
      friendsCount: 0,
      createdAt: '2026-12-02T00:00:00.000Z',
    },
  ], true);

  assert.ok(csv.startsWith('\uFEFF昵称,6位仙友码,注册渠道,'));
  assert.ok(csv.includes('"\'=SUM(1,2),""悟空""",888888,微信,10,8,5,62.5%,2026-12-30 20:00:00,2,2026-12-01 08:00:00,尊享会员,2027-01-01 08:00:00,正常,id-1'));
  assert.ok(csv.includes('普通网页,123456,网页,0,0,0,—,,0,2026-12-02 08:00:00,公测全免,,已封禁,id-2'));
});
