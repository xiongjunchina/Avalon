import assert from 'node:assert/strict';
import { delivery, encrypted, env, path, revoke, sign, timestamp } from './wechat-privacy-fixture.js';
import { test, type TestContext } from 'node:test';
import Fastify from 'fastify';
import { registerWechatPrivacy, type WechatPrivacyEvent } from '../src/wechat-privacy.js';

function fixture(t: TestContext, settings: NodeJS.ProcessEnv = env, onReceive?: (event: WechatPrivacyEvent) => Promise<void>) {
  const app = Fastify();
  const events: WechatPrivacyEvent[] = [];
  registerWechatPrivacy(app, onReceive ?? (async event => { events.push(event); }), settings);
  t.after(() => app.close());
  return { app, events };
}

test('only a fresh signed GET echoes the verification string, with no mutation', async t => {
  const { app, events } = fixture(t);
  const query = { timestamp: String(timestamp), nonce: '12345', echostr: '12345678', signature: sign(String(timestamp), '12345') };
  const response = await app.inject({ url: path, query });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body, '12345678');
  assert.match(response.headers['content-type'] as string, /^text\/plain/);
  for (const override of [
    { signature: '0'.repeat(40) }, { nonce: ['12345', '99999'] }, { echostr: '<invalid>' },
    { timestamp: String(timestamp - 600), signature: sign(String(timestamp - 600), query.nonce) },
  ]) {
    assert.equal((await app.inject({ url: path, query: { ...query, ...override } })).statusCode, 403);
  }
  assert.deepEqual(events, []);
});

test('missing or invalid credentials disable both callbacks', async t => {
  for (const settings of [{}, { ...env, WECHAT_PRIVACY_ENCODING_AES_KEY: 'invalid' }, { ...env, WECHAT_PRIVACY_TOKEN: '' }]) {
    const { app, events } = fixture(t, settings);
    const push = delivery(encrypted(revoke));
    assert.equal((await app.inject({ url: path, query: { ...push.query, echostr: '1' } })).statusCode, 503);
    assert.equal((await app.inject(push)).statusCode, 503);
    assert.deepEqual(events, []);
  }
});

test('verified revocations include only explicit local fields and the authenticated OpenID', async t => {
  const { app, events } = fixture(t);
  for (const [code, scopes] of Object.entries({ 6: ['nickname', 'avatar'], 14: ['avatar'], 19: ['nickname'], 20: ['avatar'] })) {
    const response = await app.inject(delivery(encrypted({ ...revoke, RevokeInfo: code })));
    assert.equal(response.statusCode, 200);
    assert.equal(response.body, 'success');
    const event = events.at(-1)!;
    assert.match(event.eventId, /^[a-f0-9]{64}$/);
    assert.deepEqual(event, {
      event: revoke.Event, revokeInfo: code, scopes, manualReview: false,
      createdAt: timestamp, openid: revoke.OpenID, eventId: event.eventId,
    });
  }
  assert.equal(new Set(events.map(e => e.eventId)).size, 4);
});

test('account cancellation, profile change, plugin, unsupported and ambiguous scopes require manual review', async t => {
  const { app, events } = fixture(t);
  for (const override of [
    { Event: 'user_authorization_cancellation' }, { Event: 'user_info_modified' },
    { PluginID: 'wx-plugin' }, { OpenPID: 'fixture-plugin-user' },
    { RevokeInfo: '5' }, { RevokeInfo: '999' }, { RevokeInfo: undefined },
    { RevokeInfo: '6,19' }, { RevokeInfo: ['6'] }, { RevokeInfo: 'unexpected-private-data' },
  ]) {
    const response = await app.inject(delivery(encrypted({ ...revoke, ...override })));
    assert.equal(response.body, 'success');
    const event = events.at(-1)!;
    assert.equal(event.manualReview, true);
    assert.deepEqual(event.scopes, []);
    assert.doesNotMatch(JSON.stringify(event), /unexpected-private-data|fixture-plugin-user|wx-plugin/);
  }
  assert.equal(events.length, 10);
  assert.equal(events[4].revokeInfo, '5');
  assert.equal(events[9].revokeInfo, 'unknown');
});

test('plaintext, invalid signatures, duplicate or stale query fields and oversized requests fail closed', async t => {
  const { app, events } = fixture(t);
  const push = delivery(encrypted(revoke));
  for (const invalid of [
    { ...push, payload: revoke },
    { ...push, payload: { ...push.payload, OpenID: 'plaintext' } },
    { ...push, payload: { Encrypt: encrypted(revoke) } },
    { ...push, query: { ...push.query, nonce: [push.query.nonce, '1'] } },
    { ...push, query: { ...push.query, encrypt_type: 'raw' } },
    { ...push, query: { ...push.query, msg_signature: push.query.signature } },
    delivery(push.payload.Encrypt, timestamp - 600),
    delivery(push.payload.Encrypt, timestamp + 600),
  ]) {
    assert.equal((await app.inject(invalid)).statusCode, 403);
  }
  assert.equal((await app.inject(delivery('a'.repeat(17000)))).statusCode, 413);
  assert.deepEqual(events, []);
});

test('signed but malformed, misdirected or incomplete frames cannot mutate a player', async t => {
  const { app, events } = fixture(t);
  for (const data of [
    'invalid-base64', encrypted(revoke, 'wx-other-test-only'),
    encrypted(revoke, undefined, frame => { frame[frame.length - 1] = 0; }),
    encrypted(revoke, undefined, frame => { frame.writeUInt32BE(0xffffffff, 16); }),
    encrypted({ ...revoke, AppID: 'wx-other-test-only' }),
    encrypted({ ...revoke, AppID: undefined }), encrypted({ ...revoke, OpenID: undefined }),
    encrypted({ ...revoke, CreateTime: timestamp + 1200 }),
    encrypted({ ...revoke, MsgType: 'text' }),
  ]) {
    const response = await app.inject(delivery(data));
    assert.equal(response.statusCode, 400);
    assert.equal(response.body, '');
  }
  assert.deepEqual(events, []);
});

test('a retried delivery uses one stable event ID even with new encryption and a new nonce', async t => {
  const ids: string[] = [];
  const { app } = fixture(t, env, async event => {
    ids.push(event.eventId);
    if (ids.length === 1) throw new Error('private storage failure');
  });
  const push = delivery(encrypted(revoke));
  const first = await app.inject(push);
  assert.equal(first.statusCode, 503);
  assert.equal(first.body, '');
  assert.equal((await app.inject(push)).body, 'success');
  assert.equal((await app.inject(delivery(encrypted(revoke), timestamp + 10))).body, 'success');
  assert.equal(ids.length, 3);
  assert.equal(new Set(ids).size, 1);
  await app.inject(delivery(encrypted({ ...revoke, CreateTime: timestamp - 1 })));
  assert.notEqual(ids.at(-1), ids[0]);
});

test('official secure JSON debug_demo vector verifies without sending a privacy notification', async t => {
  // Public WeChat documentation sample, not a deployed key, ID or message.
  // https://developers.weixin.qq.com/minigame/dev/guide/base-ability/message-push.html
  const { app, events } = fixture(t, {
    WECHAT_MINIGAME_APP_ID: 'wxba5fad812f8e6fb9', WECHAT_PRIVACY_TOKEN: 'AAAAA',
    WECHAT_PRIVACY_ENCODING_AES_KEY: 'A'.repeat(43),
  });
  t.mock.timers.enable({ apis: ['Date'], now: 1714112445000 });
  const response = await app.inject({
    method: 'POST', url: path,
    query: { timestamp: '1714112445', nonce: '415670741', encrypt_type: 'aes', msg_signature: '046e02f8204d34f8ba5fa3b1db94908f3df2e9b3' },
    payload: { Encrypt: '+qdx1OKCy+5JPCBFWw70tm0fJGb2Jmeia4FCB7kao+/Q5c/ohsOzQHi8khUOb05JCpj0JB4RvQMkUyus8TPxLKJGQqcvZqzDpVzazhZv6JsXUnnR8XGT740XgXZUXQ7vJVnAG+tE8NUd4yFyjPy7GgiaviNrlCTj+l5kdfMuFUPpRSrfMZuMcp3Fn2Pede2IuQrKEYwKSqFIZoNqJ4M8EajAsjLY2km32IIjdf8YL/P50F7mStwntrA2cPDrM1kb6mOcfBgRtWygb3VIYnSeOBrebufAlr7F9mFUPAJGj04=' },
  });
  assert.equal(response.body, 'success');
  assert.deepEqual(events, []);
});
