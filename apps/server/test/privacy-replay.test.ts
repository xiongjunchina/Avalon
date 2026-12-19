import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { redactReplay } from '../src/privacy-replay.js';

const user = randomUUID();
const other = randomUUID();
const twin = randomUUID();
const nickname = '甲.*($1)[+]🐒';

function snapshot() {
  return {
    id: randomUUID(),
    players: [
      { id: other, nickname: '乙', seat: 2 },
      { id: user, nickname, seat: 1, avatarUrl: 'fixture-image', wechatAvatarUrl: 'fixture-wechat', playerCode: 'fixture-code' },
      { id: twin, nickname, seat: 11 },
    ],
    roles: { [user]: 'merlin', [twin]: 'loyal', [other]: 'assassin' },
    captainOrder: [other, user, twin],
    rounds: [{ captainId: other, team: [user, twin], vote: { ballots: { [user]: true, [other]: false, [twin]: false } } }],
    result: { winner: 'red', targetId: user },
    bananaFanNotice: '将01号·' + nickname + '换为11号·' + nickname,
    roleAssignmentAudit: { players: { [user]: { preferences:['assassin'], weights:{assassin:8}, recentRoles: ['loyal'], profile: { nickname } }, [twin]: { profile: { nickname } } } },
    brawlRoles: { [user]: 'sun_wukong', [twin]: 'guanyin' },
    brawl: {
      playerStates: { [user]: { userId: user, seat: 1, roleId: 'sun_wukong' } },
      events: [{ summary: '【1号 · ' + nickname + '】被换下，11号' + nickname + '补位。' }],
      replayTimeline: [{
        actorId: twin, actorSeat: 11, actorNickname: nickname,
        targetId: user, targetSeat: 1, targetNickname: nickname,
        detail: '【11号 · ' + nickname + '】查验【1号 · ' + nickname + '】',
      }],
      ordeals: { lastSwap: { removedId: user, removedSeat: 1, removedNickname: nickname, addedId: twin, addedSeat: 11, addedNickname: nickname } },
      wager: { inspectResult: { targetId: user, targetSeat: 1, targetNickname: nickname, team: 'blue' } },
      secrets: {
        jinjiaoResult: { targetSeat: 1, targetNickname: nickname, absorbed: false },
        yutuResult: { targetSeat: 11, targetNickname: nickname, discarded: true },
        huangmeiDianhuaNotice: { targetBlueUserId: twin, targetSeat: 1, targetNickname: nickname },
        privateReceipts: { [twin]: '遇到【1号 · ' + nickname + '】', [user]: '已核对11号' + nickname },
        zhaoyaoResult: { teamPlayerIds: [other, user, twin], teamSummary: '2号乙、1号' + nickname + '、11号' + nickname },
      },
    },
  };
}

test('profile-only removal rewrites seat-qualified names across public, private and nested role records', () => {
  const saved = snapshot();
  const before = structuredClone(saved);
  const clean = redactReplay(saved, user, false) as typeof saved;
  assert.deepEqual(saved, before);
  assert.deepEqual(clean.players, saved.players.map(p => p.id === user ? { id:user, seat:1, playerCode:p.playerCode, nickname:'匿名仙友' } : p));
  assert.deepEqual(clean.roles, saved.roles);
  assert.deepEqual(clean.rounds, saved.rounds);
  assert.deepEqual(clean.result, saved.result);
  assert.equal(clean.roleAssignmentAudit.players[user].profile.nickname, '匿名仙友');
  assert.deepEqual(clean.roleAssignmentAudit.players[user].preferences, []);
  assert.deepEqual(clean.roleAssignmentAudit.players[user].weights, {});
  assert.deepEqual(clean.roleAssignmentAudit.players[user].recentRoles, ['loyal']);
  const narrow=redactReplay(saved,user,false,false) as typeof saved;
  assert.deepEqual(narrow.roleAssignmentAudit.players[user].preferences,['assassin']);
  assert.equal(narrow.players[1].avatarUrl,'fixture-image');
  assert.equal(clean.roleAssignmentAudit.players[twin].profile.nickname, nickname);
  assert.equal(clean.bananaFanNotice, '将01号·匿名仙友换为11号·' + nickname);
  assert.equal(clean.brawl.events[0].summary, '【1号 · 匿名仙友】被换下，11号' + nickname + '补位。');
  const action = clean.brawl.replayTimeline[0];
  assert.equal(action.actorNickname, nickname);
  assert.equal(action.targetNickname, '匿名仙友');
  assert.equal(action.detail, '【11号 · ' + nickname + '】查验【1号 · 匿名仙友】');
  assert.equal(clean.brawl.ordeals.lastSwap.removedNickname, '匿名仙友');
  assert.equal(clean.brawl.ordeals.lastSwap.addedNickname, nickname);
  assert.equal(clean.brawl.wager.inspectResult.targetNickname, '匿名仙友');
  assert.equal(clean.brawl.secrets.jinjiaoResult.targetNickname, '匿名仙友');
  assert.equal(clean.brawl.secrets.yutuResult.targetNickname, nickname);
  assert.equal(clean.brawl.secrets.huangmeiDianhuaNotice.targetNickname, '匿名仙友');
  assert.equal(clean.brawl.secrets.privateReceipts[twin], '遇到【1号 · 匿名仙友】');
  assert.equal(clean.brawl.secrets.privateReceipts[user], '已核对11号' + nickname);
  assert.equal(clean.brawl.secrets.zhaoyaoResult.teamSummary, '2号乙、1号匿名仙友、11号' + nickname);
  assert.deepEqual(redactReplay(clean, user, false), clean);
});

test('account deletion uses a different UUID per game and retains vote, team and role references', () => {
  const saved = snapshot();
  const clean = redactReplay(saved, user, true) as typeof saved;
  const id = clean.players[1].id;
  assert.match(id, /^[a-f0-9-]{36}$/);
  assert.notEqual(id, (redactReplay(saved, user, true) as typeof saved).players[1].id);
  assert.equal(JSON.stringify(clean).includes(user), false);
  assert.deepEqual(clean.players[1], { id, nickname: '已注销', seat: 1 });
  assert.deepEqual(clean.players[2], saved.players[2]);
  assert.equal(clean.id, saved.id);
  assert.deepEqual(clean.captainOrder, [other, id, twin]);
  assert.deepEqual(clean.result, { winner: 'red', targetId: id });
  assert.deepEqual(clean.rounds[0].team, [id, twin]);
  assert.deepEqual(clean.rounds[0].vote.ballots, { [id]: true, [other]: false, [twin]: false });
  assert.equal(clean.roles[id], 'merlin');
  assert.equal(clean.brawlRoles[id], 'sun_wukong');
  assert.equal(clean.brawl.playerStates[id].userId, id);
  assert.equal(clean.brawl.replayTimeline[0].targetId, id);
  assert.equal(clean.brawl.secrets.privateReceipts[id], '已核对11号' + nickname);
  assert.equal(clean.brawl.secrets.privateReceipts[twin], '遇到【1号 · 已注销】');
  assert.equal(clean.roleAssignmentAudit.players[id].profile.nickname, '已注销');
  assert.equal(clean.brawl.secrets.huangmeiDianhuaNotice.targetBlueUserId, twin);
});

test('a nickname identical to an enum or embedded in another player name leaves gameplay values intact', () => {
  const saved = {
    players: [{ id: user, nickname: 'red', seat: 1 }, { id: twin, seat: 11, nickname: '1号red' }],
    winner: 'red', roles: { [user]: 'red' }, logs: ['【11号 · 1号red】遇到1号red'], nested: { playerId: user, nickname: 'red' },
    actor: { actorId: user, actorNickname: 'red' }, legacy: { ['actor:' + user]: 'id=' + user },
  };
  const clean = redactReplay(saved, user, true) as typeof saved;
  const id = clean.players[0].id;
  assert.equal(clean.winner, 'red');
  assert.equal(clean.roles[id], 'red');
  assert.deepEqual(clean.players[1], saved.players[1]);
  assert.equal(clean.nested.nickname, '已注销');
  assert.equal(clean.actor.actorNickname, '已注销');
  assert.deepEqual(clean.logs, ['【11号 · 1号red】遇到1号已注销']);
  assert.deepEqual(clean.legacy, { ['actor:' + id]: 'id=' + id });
});

test('ambiguous, missing or malformed players and invalid nested data abort instead of a partial rewrite', () => {
  const p = { id: user, seat: 1, nickname };
  for (const data of [
    null, {}, { players: [] }, { players: [{ ...p, id: twin }] }, { players: [p, { ...p, seat: 2 }] },
    { players: [p, { ...p, id: twin }] }, { players: [{ ...p, nickname: '' }] },
    { players: [{ ...p, seat: 0 }] }, { players: [p], bad: new Map() },
  ]) assert.throws(() => redactReplay(data, user, true), /INVALID_REPLAY_IDENTITY/);
  assert.equal(p.nickname, nickname);
});
