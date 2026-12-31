import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { headers, service } from './helpers.js';

process.env.ADMIN_KEY ??= 'local-test-' + randomUUID();
const adminHeaders = () => ({ ...headers, 'x-admin-key': process.env.ADMIN_KEY! });

test('admin user search exposes registrationChannel without leaking openid and supports channel sorting', async (t) => {
  const f = await service(t);
  const webUser = await f.store.createGuest('网页玩家');
  const wxOpenId = 'openid-' + randomUUID();
  const wxUser = await f.store.loginWechat({ openid: wxOpenId, nickname: '微信玩家' }, true);

  const desc = await f.app.inject({ url: '/api/admin/users?sort=channel&dir=desc&limit=10', headers: adminHeaders() });
  assert.equal(desc.statusCode, 200);
  const descBody = desc.json();
  assert.equal(descBody.total, 2);
  assert.equal(descBody.users[0].id, wxUser.user.id);
  assert.equal(descBody.users[0].registrationChannel, 'wechat');
  assert.equal(descBody.users[1].id, webUser.user.id);
  assert.equal(descBody.users[1].registrationChannel, 'web');
  assert.ok(!JSON.stringify(descBody).includes(wxOpenId));

  const asc = await f.app.inject({ url: '/api/admin/users?sort=channel&dir=asc&limit=10', headers: adminHeaders() });
  assert.equal(asc.statusCode, 200);
  assert.equal(asc.json().users[0].registrationChannel, 'web');
  assert.equal(asc.json().users[1].registrationChannel, 'wechat');
});
