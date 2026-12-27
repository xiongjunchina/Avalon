import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultBrawlSettings, defaultSettings, type TeamBallot } from '@avalon/contracts';
import { captain, createGame, missionSizesFor, projectGame, transition } from '@avalon/game-core';
import { TeamVoteTracker } from '../src/team-vote-feedback.js';
import { stampBox } from '../src/vote-stamp.js';
import { fitStableTableScene } from '../../../packages/contracts/src/table-layout/index.js';

function table(brawl = false, count = 0) {
  const playerCount = brawl ? 10 : 6;
  const settings = { ...(brawl ? defaultBrawlSettings : defaultSettings), playerCount,
    brawlOrdealsEnabled: false, anonymousTeamVote: true, earlyAssassinationEnabled: false };
  const players = Array.from({ length: playerCount }, (_, i) => ({ id: 'p' + i, seat: i + 1, nickname: '仙友' + i }));
  const ids = players.map(p => p.id);
  let state = createGame('test', players, settings, a => a, { randomBelow: () => 0n });
  state.confirmed = ids;
  state.phase = 'proposing';
  state.captainOrder = ids;
  state.captainIndex = 0;
  state.rejectionCount = count;
  const tracker = new TeamVoteTracker();
  const view = () => projectGame(state, ids[0]);
  const sync = (now = 100, active = true) => tracker.update(view(), active, settings.rejectionScope, now);
  sync();
  const propose = () => {
    const playerIds = ids.slice(0, missionSizesFor(playerCount, brawl)[0]);
    state = transition(state, captain(state), { type: 'proposeTeam', payload: { playerIds, direction: 'clockwise' } }, ids);
    assert.equal(sync(), undefined);
    state = transition(state, captain(state), { type: 'startTeamVote', payload: {} }, ids);
    return sync();
  };
  const vote = (choice: (i: number) => TeamBallot) => {
    for (const [i, id] of ids.entries()) {
      state = transition(state, id, { type: 'teamVote', payload: { approve: choice(i) } }, ids, undefined, () => 0);
      if (i < ids.length - 1) assert.equal(sync(), undefined);
    }
    return sync()!;
  };
  return { sync, tracker, view, propose, vote, get game() { return state; } };
}

test('pass uses the final public totals once, even when individual ballots are hidden', () => {
  const f = table();
  f.propose();
  const stamp = f.vote(i => i === 5 ? 'abstain' : i < 4);
  assert.equal(f.view().rounds[0].vote?.ballots, undefined);
  assert.equal(stamp.title, '组队通过');
  assert.equal(stamp.tally, '4赞成 1反对 1弃权');
  assert.equal(stamp.captainId, undefined);
  assert.equal(f.sync(1299), stamp);
  assert.equal(f.sync(1300), undefined);
  assert.equal(f.sync(1500), undefined);
});

test('ties hand off the captain, new proposals clear the stamp, all abstentions are distinct', () => {
  const f = table();
  f.propose();
  const tie = f.vote(i => i < 3);
  assert.match(tie.detail, /平票.*全局 1\/5/);
  assert.equal(tie.captainId, 'p1');
  assert.match(tie.handover!, /第1难.*2号/);
  f.propose();
  const abstain = f.vote(() => 'abstain');
  assert.notEqual(abstain.key, tie.key);
  assert.match(abstain.detail, /全员弃权.*2\/5/);
  assert.equal(abstain.captainId, 'p2');
  assert.equal(f.sync(2600), undefined);
});

test('classic warns on fourth rejection, then shows the final outcome without a new captain', () => {
  const f = table(false, 3);
  f.propose();
  assert.match(f.vote(() => false).detail, /再流局一次/);
  f.propose();
  const final = f.vote(() => false);
  assert.equal(f.view().result?.reason, 'five_rejections');
  assert.equal(final.title, '五次流局');
  assert.equal(final.detail, '群妖获胜');
  assert.equal(final.handover, undefined);
  assert.equal(final.captainId, undefined);
});

test('a brawl skill can turn a losing tally into a pass without exposing its owner', () => {
  const f = table(true);
  f.propose();
  f.game.brawl!.shawujingBaozhangArmed = true;
  const result = f.vote(() => false);
  assert.equal(result.title, '组队通过');
  assert.match(result.detail, /技能生效/);
  assert.equal(result.tally, '0赞成 10反对');
  assert.equal(result.captainId, undefined);
});

test('brawl counts per mission and forces departure without inventing a zero-vote result', () => {
  const f = table(true);
  f.propose();
  assert.match(f.vote(() => false).detail, /本难 1\/2/);
  f.propose();
  assert.match(f.vote(() => false).detail, /两流必发/);
  const forced = f.propose()!;
  assert.equal(forced.title, '强制出征');
  assert.equal(forced.tally, '两流必发');
  assert.equal(f.view().phase, 'mission');
});

test('initial snapshot, resume, replay, cancelled proposal and game switch never replay old votes', () => {
  const f = table();
  f.propose();
  f.vote(() => false);
  const game = f.view();
  assert.equal(new TeamVoteTracker().update(game, true, 'game', 110), undefined);
  assert.equal(f.sync(120, false), undefined);
  assert.equal(f.sync(130), undefined);
  assert.equal(f.tracker.update({ ...game, id: 'next' }, true, 'mission', 150), undefined);
  const tracker = new TeamVoteTracker();
  tracker.update({ ...game, rounds: [] }, true, 'mission', 0);
  assert.equal(tracker.update({ ...game, rounds: [{ ...game.rounds[0], cancellation: 'captain_changed' }] }, true, 'mission', 200), undefined);
  assert.equal(tracker.update(game, true, 'mission', 210), undefined);
});

test('stamp stays clear of every seat, nameplate and status well on phones and desktop', () => {
  for (const width of [288, 296, 320, 336, 351, 366, 369, 388, 404, 560, 700, 1024]) {
    for (let count = 5; count <= 12; count++) {
      const { scene } = fitStableTableScene(count, { width, compact: width <= 296 })!;
      const seats = scene.positions.map((p, i) => ({
        x: width * p.left / 100 - scene.cardWidth / 2, y: scene.height * p.top / 100 - scene.cardHeights[i] / 2,
        width: scene.cardWidth, height: scene.cardHeights[i],
      }));
      const box = stampBox({ x: 0, y: 0, width, height: scene.height }, seats);
      assert.ok(box, `${width}x${count}`);
      for (const seat of seats) assert.ok(box.x >= seat.x + seat.width || box.x + box.width <= seat.x ||
        box.y >= seat.y + seat.height || box.y + box.height <= seat.y);
    }
  }
});
