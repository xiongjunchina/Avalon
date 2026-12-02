import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { MiniGameApi } from '../src/net/api.js';
import type { WechatPlatform, WxRequestOptions } from '../src/platform/wechat.js';
import { PlayerExtras } from '../src/screens/player-extras.js';

test('wx.login creates and stores a bearer session used by refresh', async () => {
  const stored = new Map<string, unknown>();
  const calls: WxRequestOptions[] = [];
  const platform = {
    login: async () => 'wechat-code',
    get: (key: string) => stored.get(key),
    set: (key: string, value: unknown) => stored.set(key, value),
    remove: (key: string) => stored.delete(key),
    request: (options: WxRequestOptions) => {
      calls.push(options);
      options.success({ statusCode: 200, data: options.url.endsWith('/sessions/minigame')
        ? { user: { id: 'u1' }, token: 'session-token' } : { user: { id: 'u1' } } });
    },
  } as unknown as WechatPlatform;
  const api = new MiniGameApi(platform, 'https://game.example/avalon/');
  const login = await api.login();
  assert.equal(login.user.id, 'u1');
  assert.deepEqual(calls[0].data, { code: 'wechat-code' });
  assert.equal(calls[0].url, 'https://game.example/avalon/api/sessions/minigame');
  assert.equal(stored.get('avalon_minigame_session'), 'session-token');
  await api.request('/sessions/refresh', {}, 'POST');
  assert.equal(calls[1].header?.Authorization, 'Bearer session-token');
  assert.equal(calls[1].url, 'https://game.example/avalon/api/sessions/refresh');
});

test('request rejects after timeout when wx never responds', async () => {
  const platform = { get: () => undefined, request: () => {} } as unknown as WechatPlatform;
  const api = new MiniGameApi(platform, 'https://avalon.example:8443', { timeoutMs: 15 });
  await assert.rejects(api.request('/health'), /NETWORK_TIMEOUT/);
});

test('logout revokes the current server session and clears local storage', async () => {
  const stored = new Map<string, unknown>([['avalon_minigame_session', 'session-token']]);
  const calls: WxRequestOptions[] = [];
  const platform = {
    get: (key: string) => stored.get(key), remove: (key: string) => stored.delete(key),
    request: (options: WxRequestOptions) => { calls.push(options); options.success({ statusCode: 200, data: { ok: true } }); },
  } as unknown as WechatPlatform;
  const api = new MiniGameApi(platform, 'https://avalon.example:8443');
  await api.logout();
  assert.equal(calls[0]?.method, 'DELETE');
  assert.equal(calls[0]?.header?.Authorization, 'Bearer session-token');
  assert.equal(stored.has('avalon_minigame_session'), false);
});

test('logout reaches session revocation through Fastify when WeChat supplies the default JSON header', async t => {
  const app = Fastify();
  t.after(() => app.close());
  const activeSessions = new Set(['session-token']);
  app.delete('/api/sessions', async req => {
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    if (token) activeSessions.delete(token);
    return { ok: true };
  });
  const emptyJson = await app.inject({
    method: 'DELETE', url: '/api/sessions',
    headers: { 'content-type': 'application/json', authorization: 'Bearer session-token' },
  });
  assert.equal(emptyJson.statusCode, 400);
  assert.equal(emptyJson.json().code, 'FST_ERR_CTP_EMPTY_JSON_BODY');
  assert.equal(activeSessions.has('session-token'), true);

  const stored = new Map<string, unknown>([['avalon_minigame_session', 'session-token']]);
  const platform = {
    get: (key: string) => stored.get(key), remove: (key: string) => stored.delete(key),
    request: (options: WxRequestOptions) => {
      // Reproduce wx.request's JSON transport while retaining the real server parser.
      void app.inject({
        method: options.method as 'DELETE', url: new URL(options.url).pathname,
        headers: { 'content-type': 'application/json', ...options.header },
        ...(options.data === undefined ? {} : { payload: JSON.stringify(options.data) }),
      }).then(response => options.success({ statusCode: response.statusCode, data: response.json() }), options.fail);
    },
  } as unknown as WechatPlatform;
  await new MiniGameApi(platform, 'https://avalon.example').logout();
  assert.equal(activeSessions.has('session-token'), false);
  assert.equal(stored.has('avalon_minigame_session'), false);
});

for (const failure of ['http', 'network'] as const) {
  test(`logout clears local storage even when server revocation fails with ${failure}`, async () => {
    const stored = new Map<string, unknown>([['avalon_minigame_session', 'session-token']]);
    const platform = {
      get: (key: string) => stored.get(key), remove: (key: string) => stored.delete(key),
      request: (options: WxRequestOptions) => failure === 'http'
        ? options.success({ statusCode: 400, data: { error: 'INVALID_REQUEST' } })
        : options.fail({ errMsg: 'request:fail connection closed' }),
    } as unknown as WechatPlatform;
    const api = new MiniGameApi(platform, 'https://avalon.example');
    await assert.rejects(api.logout(), failure === 'http' ? /INVALID_REQUEST/ : /^Error: NETWORK$/);
    assert.equal(stored.has('avalon_minigame_session'), false);
  });
}

test('account switch replaces the mini-game bearer token', async () => {
  const stored = new Map<string, unknown>([['avalon_minigame_session', 'old-token']]);
  const platform = {
    get: (key: string) => stored.get(key), set: (key: string, value: unknown) => stored.set(key, value),
    request: (options: WxRequestOptions) => { assert.deepEqual(options.data,{playerCode:'123456',expectedUserId:'new-user'});options.success({ statusCode: 200, data: { user: { id: 'new-user' }, token: 'new-token' } }); },
  } as unknown as WechatPlatform;
  const api = new MiniGameApi(platform, 'https://avalon.example:8443');
  assert.equal((await api.switchAccount('123456','new-user')).id, 'new-user');
  assert.equal(stored.get('avalon_minigame_session'), 'new-token');
});

test('profile updates wait 20 seconds while game and voice calls retain their default 10-second timeout', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls: WxRequestOptions[] = [];
  const platform = { get: () => undefined, request: (options: WxRequestOptions) => calls.push(options) } as unknown as WechatPlatform;
  const api = new MiniGameApi(platform, 'https://avalon.example/avalon');
  const profile = new PlayerExtras(api).updateProfile({ nickname: '仙友', avatar: 'leaf', avatarUrl: null });
  const game = api.request('/rooms/room/commands', { type: 'ready' });
  const voice = api.request('/rooms/room/wechat-voice-ticket', { code: 'login-code' });
  let profileSettled = false;
  void profile.then(() => { profileSettled = true; }, () => { profileSettled = true; });
  const profileRejected = assert.rejects(profile, /NETWORK_TIMEOUT/);
  const gameRejected = assert.rejects(game, /NETWORK_TIMEOUT/);
  const voiceRejected = assert.rejects(voice, /NETWORK_TIMEOUT/);
  assert.equal(calls[0].method, 'PATCH');
  assert.ok(calls[0].url.endsWith('/api/me'));
  t.mock.timers.tick(10_000);
  await Promise.all([gameRejected, voiceRejected]);
  assert.equal(profileSettled, false);
  t.mock.timers.tick(9_999);
  await Promise.resolve();
  assert.equal(profileSettled, false);
  t.mock.timers.tick(1);
  await profileRejected;
  assert.equal(profileSettled, true);
});
