import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { ContentSafety } from '../src/content-safety.js';

// Built-ins are immutable application artwork, not user uploads or remote URLs.
// Any provider/database call here means a catalog item was sent down the upload path.
function builtinSafety() {
  return new ContentSafety({ query: async () => { assert.fail('built-in avatar must not query upload storage'); } } as unknown as Pool,
    { enabled: true, origin: 'https://game.example', basePath: '/avalon/' });
}

test('all thirty built-in avatars pass the enabled publication and read gates, including the chibi selection', async () => {
  const safety = builtinSafety();
  for (let index = 1; index <= 30; index++) {
    for (const suffix of ['', '?v=v2']) {
      const avatarUrl = `/art/avatars/wx-${index}.webp${suffix}`;
      assert.equal(await safety.avatar(avatarUrl), avatarUrl, avatarUrl);
      assert.deepEqual(safety.sanitize({ avatarUrl, wechatAvatarUrl: avatarUrl }), { avatarUrl, wechatAvatarUrl: avatarUrl });
    }
  }
  assert.equal(await safety.avatar(null), null);
  assert.equal(await safety.avatar(undefined), undefined);
});

test('built-in exemption rejects out-of-catalog and disguised paths without accepting arbitrary remote images', async () => {
  const safety = builtinSafety();
  for (const value of [
    '/art/avatars/wx-0.webp', '/art/avatars/wx-31.webp', '/art/avatars/wx-100.webp',
    '/art/avatars/wx-01.webp', '/art/avatars/wx-28.png', '/art/avatars/wx-28.webp/extra',
    '/art/avatars/../private.webp', '/art/avatars/wx-28.webp?redirect=https://evil.example',
    '/art/avatars/wx-28.webp?v=v2&redirect=elsewhere', '/art/avatars/wx-28.webp#fragment',
    'https://evil.example/art/avatars/wx-28.webp', '//evil.example/art/avatars/wx-28.webp',
    'https://game.example/art/avatars/wx-28.webp',
  ]) {
    await assert.rejects(safety.avatar(value), { message: 'INVALID_AVATAR' }, value);
    assert.deepEqual(safety.sanitize({ avatarUrl: value }), { avatarUrl: undefined }, value);
  }
});
