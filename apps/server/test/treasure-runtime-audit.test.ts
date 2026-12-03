import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Command, Role, ServerMessage } from '@avalon/contracts';
import type { GameState } from '@avalon/game-core';
import { confirm, gameFixture } from './game-helpers.js';
import { localSocket, origin } from './helpers.js';
import { AdminService } from '../src/admin.js';

type Fixture = Awaited<ReturnType<typeof gameFixture>>;
const rawGame = async (f: Fixture): Promise<GameState> => (await f.pool.query('SELECT state FROM games WHERE id=$1', [(await f.state()).game!.id])).rows[0].state;
const rolePlayer = async (f: Fixture, role: Role) => {
  const state = await rawGame(f);
  return f.people.find(person => state.roles[person.user.id] === role)!;
};
async function launch(f: Fixture, team: string[]) {
  const captain = (await f.state()).game!.captainId;
  await f.command(captain, 'proposeTeam', { playerIds: team, direction: 'counterclockwise' });
  await f.command(captain, 'startTeamVote');
  for (const person of f.people) await f.command(person.user.id, 'teamVote', { approve: true });
}
async function mission(f: Fixture, fail = false, team?: string[]) {
  const game = (await f.state()).game!;
  team ??= game.players.slice(0, game.missionSizes[game.mission - 1]).map(player => player.id);
  await launch(f, team);
  const state = await rawGame(f);
  const red = team.find(id => ['assassin', 'morgana', 'mordred', 'oberon', 'minion'].includes(state.roles[id]));
  if (fail) assert.ok(red);
  for (const id of team) await f.command(id, 'missionVote', { success: !fail || id !== red });
}

test('v7 all six live treasures persist their real effects, private receipts and continuation across restart', async t => {
  const f = await gameFixture(t, true, { playerCount: 12, treasuresEnabled: true, guardianPerksEnabled: true, earlyAssassinationEnabled: false });
  const percival = await rolePlayer(f, 'percival'), guinevere = await rolePlayer(f, 'guinevere');
  const mordred = await rolePlayer(f, 'mordred'), loyal = await rolePlayer(f, 'loyal');
  const oberon = await rolePlayer(f, 'oberon'), minion = await rolePlayer(f, 'minion'), assassin = await rolePlayer(f, 'assassin');
  for (const person of f.people) assert.equal((await f.state(person.user.id)).game!.self!.treasures!.enabled, true);
  await confirm(f);
  await launch(f, [minion.user.id, assassin.user.id, loyal.user.id]);
  const bell = await f.command(minion.user.id, 'useTreasure', { action: 'heartBell', targetId: assassin.user.id, advice: 'protect' });
  const bellVersion = (await f.state()).version;
  await f.store.execute(minion.user.id, f.room.id, bell);
  assert.equal((await f.state()).version, bellVersion, 'duplicate receipt must not consume or broadcast twice');
  assert.equal((await f.state(assassin.user.id)).game!.self!.treasures!.incomingHeartBell?.advice, 'protect');
  assert.equal((await f.state(loyal.user.id)).game!.self!.treasures!.incomingHeartBell, undefined);
  for (const id of [minion.user.id, assassin.user.id, loyal.user.id]) await f.command(id, 'missionVote', { success: id !== assassin.user.id });
  const oldCaptain = (await f.state()).game!.captainId;
  await f.command(oldCaptain, 'updateTeamDraft', { playerIds: [loyal.user.id], direction: 'counterclockwise' });
  await f.command(guinevere.user.id, 'useTreasure', { action: 'bambooLots' });
  assert.notEqual((await f.state()).game!.captainId, oldCaptain);
  assert.equal((await f.state()).game!.draftTeam, undefined);
  await assert.rejects(f.command(oldCaptain, 'updateTeamDraft', { playerIds: [], direction: 'clockwise' }), /NOT_CAPTAIN/);
  const missionTwo = [minion.user.id, assassin.user.id, loyal.user.id, percival.user.id];
  await mission(f, true, missionTwo);
  assert.equal((await f.state()).game!.mission, 3);
  await f.command(loyal.user.id, 'useTreasure', { action: 'jinguSeal' });
  assert.equal((await f.state(percival.user.id)).game!.self!.treasures!.jinguAllyId, loyal.user.id);
  assert.equal((await f.state(mordred.user.id)).game!.self!.treasures!.jinguAllyId, undefined);
  await f.command(percival.user.id, 'useTreasure', { action: 'tinStaff', targetId: mordred.user.id });
  assert.deepEqual((await f.state(percival.user.id)).game!.self!.treasures!.tinStaff?.result, { targetId: mordred.user.id, team: 'blue' });
  const third = (await f.state()).game!, target = third.players.find(player => player.id !== third.captainId && player.id !== oberon.user.id)!.id;
  const draft = third.players.filter(player => player.id !== target).slice(0, 4).map(player => player.id);
  await f.command(third.captainId, 'updateTeamDraft', { playerIds: [...draft, target], direction: 'counterclockwise' });
  await f.command(mordred.user.id, 'useTreasure', { action: 'humanBag', targetId: target });
  assert.equal((await f.state()).game!.draftTeam!.playerIds.includes(target), false);
  const team = third.players.filter(player => player.id !== target).slice(0, 5).map(player => player.id);
  await f.command(third.captainId, 'updateTeamDraft', { playerIds: team, direction: 'counterclockwise' });
  await f.command(oberon.user.id, 'useTreasure', { action: 'bananaFan', armed: true, targetId: team[0] });
  await launch(f, team);
  const actualTeam = (await f.state()).game!.rounds.at(-1)!.team;
  assert.equal(actualTeam.includes(team[0]), false);
  assert.equal(actualTeam.includes(target), false);
  const saved = (await rawGame(f)).treasuresState;
  for (const key of ['heartBell', 'bambooLots', 'jinguSeal', 'tinStaff', 'humanBag', 'bananaFan'] as const) assert.equal(saved?.[key]?.used, true, key);
  await f.restart();
  assert.deepEqual((await rawGame(f)).treasuresState, saved);
  await assert.rejects(f.command(percival.user.id, 'useTreasure', { action: 'tinStaff', targetId: mordred.user.id }), /ALREADY_USED/);
  for (const id of actualTeam) await f.command(id, 'missionVote', { success: true });
  assert.equal((await f.state()).game!.mission, 4);
});

test('human-bag WebSocket rejection leaves the connection usable and preserves replacement state on reconnect', async t => {
  const f = await gameFixture(t, true, { playerCount: 8, treasuresEnabled: true, earlyAssassinationEnabled: false });
  await confirm(f); await mission(f); await mission(f);
  const game = (await f.state()).game!, actor = await rolePlayer(f, 'mordred');
  const captain = f.people.find(person => person.user.id === game.captainId)!;
  const target = game.players.find(player => player.id !== game.captainId)!.id;
  const team = [target, ...game.players.filter(player => player.id !== target).slice(0, 3).map(player => player.id)];
  await f.command(captain.user.id, 'updateTeamDraft', { playerIds: team, direction: 'counterclockwise' });
  const messages: ServerMessage[] = [];
  const until = async (condition: () => boolean) => {
    for (let i = 0; i < 250; i++) { if (condition()) return; await new Promise(resolve => setTimeout(resolve, 5)); }
    assert.fail('missing WebSocket response');
  };
  const open = () => f.app.injectWS(`/api/rooms/${f.room.id}/socket`, {
    socket: localSocket(), headers: { origin, cookie: `avalon_session=${captain.token}` },
  }, { onInit: ws => ws.on('message', data => messages.push(JSON.parse(data.toString()))) });
  const socket = await open(); t.after(() => socket.terminate());
  await until(() => messages.some(message => message.type === 'snapshot'));
  await f.command(actor.user.id, 'useTreasure', { action: 'humanBag', targetId: target });
  const rejected: Command = { type: 'updateTeamDraft', commandId: randomUUID(), expectedVersion: (await f.state()).version, payload: { playerIds: team, direction: 'counterclockwise' } };
  socket.send(JSON.stringify(rejected));
  await until(() => messages.some(message => message.type === 'commandResult' && message.commandId === rejected.commandId));
  assert.deepEqual(messages.find(message => message.type === 'commandResult' && message.commandId === rejected.commandId), { type: 'commandResult', commandId: rejected.commandId, ok: false, error: 'PLAYER_BANNED_BY_HUMAN_BAG' });
  assert.equal(socket.readyState, 1);
  const legal = game.players.filter(player => player.id !== target).slice(0, 4).map(player => player.id);
  const replacement: Command = { ...rejected, commandId: randomUUID(), expectedVersion: (await f.state()).version, payload: { playerIds: legal, direction: 'counterclockwise' } };
  socket.send(JSON.stringify(replacement));
  await until(() => messages.some(message => message.type === 'commandResult' && message.commandId === replacement.commandId && message.ok));
  socket.terminate(); messages.length = 0;
  const reconnected = await open(); t.after(() => reconnected.terminate());
  await until(() => messages.some(message => message.type === 'snapshot'));
  const restored = messages.find(message => message.type === 'snapshot');
  assert.ok(restored?.type === 'snapshot');
  assert.deepEqual(restored.room.game!.draftTeam, { playerIds: legal, direction: 'counterclockwise' });
  assert.equal(restored.room.game!.humanBagBannedPlayerId, target);
});

test('multiple brawl vote skills survive persistence and expire after their one ballot', async t => {
  const f = await gameFixture(t, true, { playerCount: 10, brawlModeEnabled: true, brawlOrdealsEnabled: false, earlyAssassinationEnabled: false, captainMode: 'seat_order' });
  await confirm(f); await mission(f);
  const state = await rawGame(f);
  const blue = state.players.find(player => state.roles[player.id] === 'loyal')!;
  const red = state.players.find(player => state.roles[player.id] === 'minion')!;
  for (const [player, roleId] of [[blue, 'nezha'], [red, 'niu_mowang']] as const) {
    state.brawlRoles![player.id] = roleId;
    state.brawl!.playerStates![player.id].roleId = roleId;
  }
  await f.pool.query('UPDATE games SET state=$2 WHERE id=$1', [state.id, state]);
  await f.command(blue.id, 'brawlCommand', { action: 'useSkill', skillId: 'santou_liubi' });
  await f.command(red.id, 'brawlCommand', { action: 'useSkill', skillId: 'pingtian_handi' });
  await f.restart();
  assert.deepEqual(new Set((await f.state()).game!.brawl!.doubleVoteUserIds), new Set([blue.id, red.id]));
  const game = (await f.state()).game!, team = game.players.slice(0, 4).map(player => player.id);
  assert.equal((await f.app.inject({ url: `/api/games/${game.id}/replay`, headers: { cookie: `avalon_session=${f.people[0].token}` } })).statusCode, 404);
  await f.command(game.captainId, 'proposeTeam', { playerIds: team, direction: 'clockwise' });
  await f.command(game.captainId, 'startTeamVote');
  const approvals = new Set([blue.id, ...game.players.filter(player => player.id !== blue.id && player.id !== red.id).slice(0, 4).map(player => player.id)]);
  for (const person of f.people) await f.command(person.user.id, 'teamVote', { approve: approvals.has(person.user.id) });
  const rejected = (await f.state()).game!;
  assert.equal(rejected.rounds.at(-1)!.vote!.approvals, 6);
  assert.equal(rejected.rounds.at(-1)!.vote!.rejections, 6);
  assert.equal(rejected.phase, 'proposing');
  assert.equal(rejected.brawl!.doubleVoteUserId, undefined);
  assert.equal(rejected.brawl!.doubleVoteUserIds, undefined);
  await launch(f, team);
  assert.equal((await f.state()).game!.rounds.at(-1)!.vote!.approvals, 10);
  for (const id of team) await f.command(id, 'missionVote', { success: true });
  await mission(f);
  assert.equal((await f.state()).game!.phase, 'assassination');
  const assassin = await rolePlayer(f, 'assassin'), loyal = await rolePlayer(f, 'loyal');
  await f.command(assassin.user.id, 'assassinate', { targetId: loyal.user.id });
  const finished = await rawGame(f);
  const expectedTimeline = structuredClone(finished.brawl!.replayTimeline);
  Object.assign(finished.brawl!.replayTimeline![0], { privateProbe: 'PRIVATE_REPLAY_SENTINEL' });
  finished.brawl!.secrets!.privateReceipts[blue.id] = 'PRIVATE_REPLAY_SENTINEL';
  await f.pool.query('UPDATE games SET state=$2 WHERE id=$1', [finished.id, finished]);
  const replay = await f.app.inject({ url: `/api/games/${finished.id}/replay`, headers: { cookie: `avalon_session=${f.people[0].token}` } });
  assert.equal(replay.statusCode, 200);
  assert.deepEqual(replay.json().brawlRoles, finished.brawlRoles, 'a later replay must retain actual brawl identities');
  assert.deepEqual(replay.json().brawlReplayTimeline, expectedTimeline, 'actual treasure effects must remain in the completed replay');
  assert.equal(JSON.stringify(replay.json()).includes('PRIVATE_REPLAY_SENTINEL'), false);
  const adminReplay = await new AdminService(f.store).getGameReplay(finished.id);
  assert.deepEqual(adminReplay.brawlRoles, finished.brawlRoles);
  assert.deepEqual(adminReplay.brawlReplayTimeline, expectedTimeline);
});

test('the same persisted room switches classic to brawl and back without carrying treasure charges or abilities', async t => {
  const f = await gameFixture(t, true, { playerCount: 8, treasuresEnabled: true, earlyAssassinationEnabled: false });
  const gameIds: string[] = [];
  for (const brawl of [false, true]) {
    const started = await rawGame(f);
    gameIds.push(started.id);
    assert.equal(Boolean(started.brawl), brawl);
    // A legacy/raw room flag may remain set; brawl must ignore classic charges and capabilities.
    assert.equal(started.settings.treasuresEnabled, true);
    assert.equal((await f.state(f.people[0].user.id)).game!.self!.treasures!.enabled, !brawl);
    assert.deepEqual(started.treasuresState, brawl ? undefined : {});
    await confirm(f);
    for (let number = 1; number <= 3; number++) await mission(f);
    assert.equal((await f.state()).game!.phase, 'assassination');
    const assassin = await rolePlayer(f, 'assassin'), loyal = await rolePlayer(f, 'loyal');
    if (!brawl) {
      const percival = await rolePlayer(f, 'percival');
      await f.command(percival.user.id, 'useTreasure', { action: 'tinStaff', targetId: assassin.user.id });
      assert.equal((await rawGame(f)).treasuresState!.tinStaff!.used, true);
    }
    await f.command(assassin.user.id, 'assassinate', { targetId: loyal.user.id });
    assert.equal((await f.state()).game!.phase, 'finished');
    if (brawl) {
      const ended = await rawGame(f);
      const expectedBonus = Object.fromEntries(Object.values(ended.brawl!.playerStates!).filter(player => player.bonusRoleId).map(player => [player.userId, player.bonusRoleId]));
      assert.equal(Object.keys(expectedBonus).length, 4);
      const replay = await f.app.inject({ url: `/api/games/${ended.id}/replay`, headers: { cookie: `avalon_session=${f.people[0].token}` } });
      assert.deepEqual(replay.json().brawlBonusRoles, expectedBonus);
    }
    await f.command(f.people[0].user.id, 'returnToLobby');
    const nextSettings = { ...(await f.state()).settings, brawlModeEnabled: !brawl, brawlOrdealsEnabled: false, treasuresEnabled: true, earlyAssassinationEnabled: false };
    await f.command(f.people[0].user.id, 'updateSettings', nextSettings);
    for (const person of f.people) await f.command(person.user.id, 'setReady', { ready: true });
    await f.command(f.people[0].user.id, 'startGame'); await f.finishDeal();
  }
  const fresh = await rawGame(f);
  assert.equal(fresh.brawl, undefined);
  assert.equal(fresh.brawlRoles, undefined);
  assert.deepEqual(fresh.treasuresState, {});
  assert.equal(fresh.settings.treasuresEnabled, true);
  assert.equal(new Set([...gameIds, fresh.id]).size, 3);
  assert.equal((await f.pool.query('SELECT count(*)::int AS count FROM games WHERE room_id=$1 AND ended_at IS NOT NULL', [f.room.id])).rows[0].count, 2);
});
