import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCliArgs,
  parseMergePlan,
  rewriteGameParticipantState,
} from './merge-player-records.mjs';

const u1 = '00000000-0000-4000-8000-000000000001';
const u2 = '00000000-0000-4000-8000-000000000002';
const u3 = '00000000-0000-4000-8000-000000000003';
const u4 = '00000000-0000-4000-8000-000000000004';
const t1 = '10000000-0000-4000-8000-000000000001';
const t2 = '10000000-0000-4000-8000-000000000002';
const tomb = '90000000-0000-4000-8000-000000000009';

test('parseMergePlan validates format and rejects cycles, duplicates, and self-merges', () => {
  const plan = parseMergePlan([
    { sourceCode: '111111', targetCode: '999999' },
    { sourceCode: '222222', targetCode: '999999' },
    { sourceCode: '333333', targetCode: '888888' },
  ]);
  assert.deepEqual(plan.sourceCodes, ['111111', '222222', '333333']);
  assert.deepEqual(plan.targetCodes, ['999999', '888888']);
  assert.deepEqual(plan.sourcesByTarget.get('999999'), ['111111', '222222']);

  assert.throws(() => parseMergePlan([{ sourceCode: '111111', targetCode: '111111' }]), /Self-merge/);
  assert.throws(() => parseMergePlan([
    { sourceCode: '111111', targetCode: '999999' },
    { sourceCode: '111111', targetCode: '888888' },
  ]), /Duplicate sourceCode/);
  assert.throws(() => parseMergePlan([
    { sourceCode: '111111', targetCode: '222222' },
    { sourceCode: '222222', targetCode: '999999' },
  ]), /Chained or cyclic/);
  assert.throws(() => parseMergePlan([{ sourceCode: '011111', targetCode: '999999' }]));

  const withOverrides = parseMergePlan({
    mappings: [
      { sourceCode: '111111', targetCode: '999999' },
      { sourceCode: '222222', targetCode: '999999' },
    ],
    overrides: [
      { gameIdPrefix: '025f7be7', sourceCode: '111111', targetCode: '888888' },
    ],
  });
  assert.equal(withOverrides.overrides.length, 1);
  assert.ok(withOverrides.targetCodes.includes('888888'));
  assert.throws(() => parseMergePlan({
    mappings: [{ sourceCode: '111111', targetCode: '999999' }],
    overrides: [{ gameIdPrefix: '025f7be7', sourceCode: '333333', targetCode: '999999' }],
  }), /must belong to merge sources/);
  assert.throws(() => parseMergePlan({
    mappings: [{ sourceCode: '111111', targetCode: '999999' }],
    overrides: [{ gameIdPrefix: '025f7be7', sourceCode: '111111', targetCode: '111111' }],
  }), /cannot be a deleted source account/);
});

test('rewriteGameParticipantState simultaneously merges multiple players and tombstones duplicate seats', () => {
  const state = {
    phase: 'finished',
    players: [
      { id: u1, seat: 1, nickname: '老甲' },
      { id: u2, seat: 2, nickname: '小甲' },
      { id: u3, seat: 3, nickname: '老乙' },
      { id: u4, seat: 4, nickname: '旁观者' },
    ],
    roles: { [u1]: 'merlin', [u2]: 'loyal', [u3]: 'morgana', [u4]: 'assassin' },
    brawlRoles: { [u1]: 'tangsanzang', [u2]: 'erlangshen', [u3]: 'niuwang', [u4]: 'honghaier' },
    brawl: {
      enabled: true,
      playerStates: {
        [u1]: { roleId: 'tangsanzang', camp: 'blue' },
        [u2]: { roleId: 'erlangshen', camp: 'blue', bonusRoleId: 'bailong' },
        [u3]: { roleId: 'niuwang', camp: 'red' },
        [u4]: { roleId: 'honghaier', camp: 'red' },
      },
      replayTimeline: [
        {
          id: 'ev-1',
          roundNumber: 1,
          mission: 1,
          phase: 'mission',
          actorId: u2,
          actorSeat: 2,
          actorNickname: '小甲',
          targetId: u3,
          targetSeat: 3,
          targetNickname: '老乙',
          roleId: 'erlangshen',
          roleName: '二郎神',
          skillName: '天眼',
          outcome: 'success',
          detail: '2号 小甲 查验 3号 老乙',
          timestamp: '2026-12-01T10:00:00Z',
        },
      ],
    },
    rounds: [
      {
        number: 1,
        mission: 1,
        captainId: u1,
        team: [u1, u3],
        direction: 'cw',
        vote: {
          approvals: 3,
          rejections: 1,
          passed: true,
          ballots: { [u1]: true, [u2]: true, [u3]: true, [u4]: false },
        },
        result: {
          successes: 1,
          failures: 1,
          passed: false,
          cards: { [u1]: true, [u3]: false },
        },
      },
    ],
    result: { winner: 'red', reason: 'assassin_hit', targetId: u1 },
  };

  const { state: rewritten } = rewriteGameParticipantState(
    state,
    new Map([
      [u1, t1],
      [u2, tomb],
      [u3, t2],
    ]),
    { tombstoneIds: [u2] },
  );

  assert.deepEqual(rewritten.players, [
    { id: t1, seat: 1, nickname: '老甲' },
    { id: tomb, seat: 2, nickname: '已注销' },
    { id: t2, seat: 3, nickname: '老乙' },
    { id: u4, seat: 4, nickname: '旁观者' },
  ]);
  assert.deepEqual(rewritten.roles, { [t1]: 'merlin', [tomb]: 'loyal', [t2]: 'morgana', [u4]: 'assassin' });
  assert.deepEqual(rewritten.brawlRoles, { [t1]: 'tangsanzang', [tomb]: 'erlangshen', [t2]: 'niuwang', [u4]: 'honghaier' });
  assert.equal(rewritten.rounds[0].captainId, t1);
  assert.deepEqual(rewritten.rounds[0].team, [t1, t2]);
  assert.equal(rewritten.rounds[0].vote.ballots[t1], true);
  assert.equal(rewritten.rounds[0].vote.ballots[tomb], true);
  assert.equal(rewritten.rounds[0].vote.ballots[t2], true);
  assert.equal(rewritten.rounds[0].vote.ballots[u4], false);
  assert.equal(rewritten.rounds[0].result.cards[t1], true);
  assert.equal(rewritten.rounds[0].result.cards[t2], false);
  assert.equal(rewritten.result.targetId, t1);
  assert.equal(rewritten.brawl.replayTimeline[0].actorId, tomb);
  assert.equal(rewritten.brawl.replayTimeline[0].actorNickname, '已注销');
  assert.equal(rewritten.brawl.replayTimeline[0].targetId, t2);
  assert.equal(rewritten.brawl.replayTimeline[0].targetNickname, '老乙');
  assert.equal(rewritten.brawl.replayTimeline[0].detail, '2号 已注销 查验 3号 老乙');

  assert.throws(
    () => rewriteGameParticipantState(state, new Map([[u1, u2]])),
    /PARTICIPANT_COLLISION_IN_GAME/,
  );
  assert.throws(
    () => rewriteGameParticipantState(state, new Map([[u1, t1], [u2, t1]])),
    /PARTICIPANT_COLLISION_IN_GAME/,
  );
});

test('parseCliArgs requires plan path and backup confirmation before apply', () => {
  assert.throws(() => parseCliArgs([]), /Usage:/);
  assert.throws(() => parseCliArgs(['--plan', '/tmp/plan.json', '--apply']), /--confirm-backup/);
  assert.deepEqual(parseCliArgs(['--plan', '/tmp/plan.json']), {
    planPath: '/tmp/plan.json',
    apply: false,
    confirmBackup: false,
    handleCollisions: 'fail',
  });
  assert.deepEqual(parseCliArgs(['--plan', '/tmp/plan.json', '--apply', '--confirm-backup', '--handle-collisions=tombstone']), {
    planPath: '/tmp/plan.json',
    apply: true,
    confirmBackup: true,
    handleCollisions: 'tombstone',
  });
});
