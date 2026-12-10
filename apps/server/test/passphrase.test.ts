import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { credentialFixture, credentialHeaders as headers } from './account-credential-fixture.js';
import { verifySecret } from '../src/access-secrets.js';
import { LoginAttempts, validatePassphrase } from '../src/passphrases.js';
const cookie = (token: string) => ({ cookie: `avalon_session=${token}` });

test('an authenticated owner sets a private passphrase without changing identity and revokes other credentials', async t => {
  const f = await credentialFixture(t), owner = await f.store.createGuest('原玩家', { registrationId: randomUUID() });
  const previous = await f.store.switchAccount(owner.user.playerCode!, owner.user.id, owner.token);
  const response = await f.app.inject({ method: 'POST', url: '/api/me/passphrase', headers: { ...headers, ...cookie(owner.token), 'x-avalon-user': owner.user.id },
    payload: { expectedUserId: owner.user.id, passphrase: 'Lotus8426' } });
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().user.id, owner.user.id); assert.equal(response.json().user.hasPassphrase, true);
  assert.equal(response.json().user.mustChangePassphrase, false); assert.ok(!response.body.includes('Lotus8426'));
  assert.equal(await verifySecret('Lotus8426', f.users.get(owner.user.id)!.recovery_hash), true);
  assert.equal(f.users.get(owner.user.id)!.guest_registration_id, null);
  assert.equal((await f.store.authenticate(owner.token)).id, owner.user.id);
  await assert.rejects(f.store.authenticate(previous.token), /UNAUTHENTICATED/);
  await assert.rejects(f.store.switchAccount(owner.user.playerCode!, owner.user.id, undefined, owner.recoveryCode), /ACCOUNT_RECOVERY_INVALID/);
  const login = await f.app.inject({ method: 'POST', url: '/api/sessions/switch', headers, payload: { playerCode: owner.user.playerCode, passphrase: 'Lotus8426' } });
  assert.equal(login.statusCode, 200, login.body); assert.equal(login.json().user.id, owner.user.id);
  const unsafeAlias = await f.app.inject({ method: 'POST', url: '/api/sessions/switch', headers, payload: { playerCode: owner.user.playerCode, recoveryCode: 'Lotus8426' } });
  assert.equal(unsafeAlias.statusCode, 403); assert.equal(unsafeAlias.json().error, 'ACCOUNT_RECOVERY_INVALID');
  const denied = await f.app.inject({ method: 'POST', url: '/api/sessions/switch', headers, payload: { playerCode: owner.user.playerCode, passphrase: 'Incorrect8' } });
  assert.equal(denied.statusCode, 403); assert.equal(denied.json().error, 'PASSPHRASE_INVALID');
});

test('new login accepts a legacy private key manually and account cooldown spans source IPs', async t => {
  const f = await credentialFixture(t), owner = await f.store.createGuest('旧密钥账号');
  const login = await f.app.inject({ method: 'POST', url: '/api/sessions/switch', headers, payload: { playerCode: owner.user.playerCode, passphrase: owner.recoveryCode } });
  assert.equal(login.statusCode, 200); assert.equal(login.json().user.hasPassphrase, false);
  for (let i = 0; i < 5; i++) {
    const denied = await f.app.inject({ method: 'POST', url: '/api/sessions/switch', headers, remoteAddress: `127.0.0.${i+1}`,
      payload: { playerCode: owner.user.playerCode, passphrase: 'wrong-private-choice' } });
    assert.equal(denied.statusCode, 403);
  }
  const cooled = await f.app.inject({ method: 'POST', url: '/api/sessions/switch', headers, remoteAddress: '127.0.0.99', payload: { playerCode: owner.user.playerCode, passphrase: owner.recoveryCode } });
  assert.equal(cooled.statusCode, 429); assert.equal(cooled.json().error, 'LOGIN_COOLDOWN');
});

test('login controls enforce IP and global budgets and allow recovery after bounded cooldown', () => {
  let now = 0;
  const attempts = new LoginAttempts(() => now);
  for (let i = 0; i < 30; i++) attempts.begin('account-'+i,'same-ip');
  assert.throws(() => attempts.begin('another-account','same-ip'), /LOGIN_COOLDOWN/);
  const global = new LoginAttempts(() => now);
  for (let i = 0; i < 240; i++) global.begin('account-'+i,'ip-'+i);
  assert.throws(() => global.begin('next','new-ip'), /LOGIN_COOLDOWN/);
  const failures = new LoginAttempts(() => now);
  for (let i = 0; i < 5; i++) { failures.begin('owner','ip-'+i); failures.failure('owner','ip-'+i); }
  assert.throws(() => failures.begin('owner','new-ip'), /LOGIN_COOLDOWN/);
  now += 15_001; failures.begin('owner','new-ip');
  failures.failure('owner','new-ip');
  assert.throws(() => failures.begin('owner','another-ip'), /LOGIN_COOLDOWN/);
  failures.clearAccount('owner'); failures.begin('owner','fresh-ip');
});

test('policy accepts arbitrary digit or letter choices while rejecting repeated patterns', () => {
  validatePassphrase('59380724','111111'); validatePassphrase('LotusRiver','111111');
  assert.throws(() => validatePassphrase('abcdabcd','111111'), /PASSPHRASE_WEAK/);
});

test('admin temporary passphrase permits only authenticated replacement and cannot be reused as a permanent passphrase', async t => {
  const beforeKey = process.env.ADMIN_KEY; process.env.ADMIN_KEY = 'isolated-passphrase-admin';
  t.after(() => { if (beforeKey === undefined) delete process.env.ADMIN_KEY; else process.env.ADMIN_KEY = beforeKey; });
  const f = await credentialFixture(t), owner = await f.store.createGuest('原玩家'), other = await f.store.createGuest('旁观者');
  const roomId = f.seedRoom([owner.user.id, other.user.id]);
  const reset = (expectedPlayerCode: string, key = process.env.ADMIN_KEY!) => f.app.inject({ method: 'POST', url: `/api/admin/users/${owner.user.id}/passphrase`,
    headers: { ...headers, 'x-admin-key': key }, payload: { expectedPlayerCode, temporaryPassphrase: 'River8642' } });
  assert.equal((await reset(owner.user.playerCode!, 'wrong-admin')).statusCode, 401);
  assert.equal((await reset(other.user.playerCode!)).statusCode, 409);
  const changed = await reset(owner.user.playerCode!); assert.equal(changed.statusCode, 200, changed.body);
  assert.equal(changed.json().mustChangePassphrase, true); assert.ok(!changed.body.includes('River8642'));
  await assert.rejects(f.store.authenticate(owner.token), /UNAUTHENTICATED/);
  assert.equal((await f.store.authenticate(other.token)).id, other.user.id);
  const login = await f.app.inject({ method: 'POST', url: '/api/sessions/switch', headers, payload: { playerCode: owner.user.playerCode, passphrase: 'River8642' } });
  assert.equal(login.statusCode, 200, login.body); assert.equal(login.json().user.mustChangePassphrase, true);
  const session = String(login.headers['set-cookie']).split(';')[0];
  const pendingHeaders = { ...headers, cookie: session, 'x-avalon-user': owner.user.id };
  const me = await f.app.inject({ url: '/api/me', headers: pendingHeaders });
  assert.equal(me.statusCode, 200); assert.equal(me.json().user.mustChangePassphrase, true); assert.equal(me.json().roomId, null);
  assert.equal((await f.app.inject({ method: 'POST', url: '/api/sessions/refresh', headers: pendingHeaders })).statusCode, 200);
  for(const [url,payload] of [
    ['/api/sessions/guest',{nickname:'绕过注册',forceNew:true}],
    ['/api/sessions/minigame',{code:'unused-wechat-code'}],
    ['/api/sessions/web-handoff/exchange',{ticket:'A'.repeat(43)}],
  ] as const) {
    const denied=await f.app.inject({method:'POST',url,headers:pendingHeaders,payload});
    assert.equal(denied.statusCode,403,`${url}: ${denied.body}`);assert.equal(denied.json().error,'PASSPHRASE_CHANGE_REQUIRED');
  }
  for (const url of ['/api/me/games', '/api/me/stats', `/api/rooms/${roomId}`]) {
    const denied = await f.app.inject({ url, headers: pendingHeaders });
    assert.equal(denied.statusCode, 403); assert.equal(denied.json().error, 'PASSPHRASE_CHANGE_REQUIRED');
  }
  const legacy = await f.app.inject({ method: 'POST', url: '/api/me/recovery', headers: pendingHeaders, payload: { expectedUserId: owner.user.id } });
  assert.equal(legacy.statusCode, 403); assert.equal(legacy.json().error, 'PASSPHRASE_CHANGE_REQUIRED');
  const same = await f.app.inject({ method: 'POST', url: '/api/me/passphrase', headers: pendingHeaders, payload: { expectedUserId: owner.user.id, passphrase: 'River8642' } });
  assert.equal(same.statusCode, 400); assert.equal(same.json().error, 'PASSPHRASE_REUSE');
  const replacement = await f.app.inject({ method: 'POST', url: '/api/me/passphrase', headers: pendingHeaders, payload: { expectedUserId: owner.user.id, passphrase: 'Cloud7539' } });
  assert.equal(replacement.statusCode, 200, replacement.body); assert.equal(replacement.json().user.mustChangePassphrase, false);
  assert.equal((await f.app.inject({ url: `/api/rooms/${roomId}`, headers: pendingHeaders })).statusCode, 200);
});

test('setting a passphrase rejects short, common, repeated and public-number choices without trimming', async t => {
  const f = await credentialFixture(t), owner = await f.store.createGuest('原玩家');
  for (const passphrase of ['123456', '12345678', 'aaaaaaaa', 'password', owner.user.playerCode!.padEnd(8, '0'), ' Good8426']) {
    const response = await f.app.inject({ method: 'POST', url: '/api/me/passphrase', headers: { ...headers, ...cookie(owner.token) }, payload: { expectedUserId: owner.user.id, passphrase } });
    assert.equal(response.statusCode, 400); assert.equal(response.json().error, 'PASSPHRASE_WEAK');
  }
});
