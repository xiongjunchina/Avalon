import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parityFixture } from '../scripts/parity-fixture.js';
import { enableSharing, inviteCard } from '../src/platform/sharing.js';
import type { RoomView } from '@avalon/contracts';

test('only open waiting rooms with seats can be invited, including legacy rooms without a token', () => {
  const { room } = parityFixture();
  const lobby: RoomView = { ...room, game: undefined, phase: 'waiting', members: room.members.slice(0, 1) };
  assert.equal(inviteCard(lobby)?.query, 'invite=' + encodeURIComponent(room.code+'@'+room.id));
  assert.equal(inviteCard({...lobby,inviteKey:'opaque-key'})?.query, 'invite=opaque-key');
  assert.equal(inviteCard({ ...lobby, acceptingNewMembers: false }), undefined);
  assert.equal(inviteCard({ ...lobby, members: room.members }), undefined);
  assert.equal(inviteCard({ ...lobby, phase: 'playing' }), undefined);
  assert.equal(inviteCard({ ...lobby, phase: 'finished' }), undefined);
  const brawl = inviteCard({ ...lobby, settings: { ...lobby.settings, brawlModeEnabled: true } })!;
  assert.match(brawl.title, /仙魔大乱斗/);
  assert.match(brawl.imageUrl, /brawl/);
});

test('unavailable or rejected Moments support falls back to a friend menu without a retry loop', () => {
  enableSharing({}, () => ({}));
  for (const kind of ['missing', 'throw', 'fail']) {
    const calls: string[][] = [];
    enableSharing({
      onShareTimeline: kind === 'missing' ? undefined : () => {},
      showShareMenu({ menus, fail }) {
        calls.push(menus);
        if (kind === 'throw') throw Error('unsupported');
        fail?.();
      },
    }, () => ({}));
    assert.deepEqual(calls.at(-1), ['shareAppMessage']);
    assert.equal(calls.length, kind === 'missing' ? 1 : 2);
  }
});
