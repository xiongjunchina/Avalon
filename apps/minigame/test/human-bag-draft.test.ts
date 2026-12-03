import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultSettings, type RoomView, type User } from '@avalon/contracts';
import { createGame, projectGame } from '@avalon/game-core';
import { gameAction, syncGameUi, type GameUiState } from '../src/screens/game.js';

function fixture() {
  const players = Array.from({ length: 8 }, (_, i) => ({ id: `p${i + 1}`, seat: i + 1, nickname: `仙友${i + 1}` }));
  const settings = { ...defaultSettings, playerCount: 8, treasuresEnabled: true, captainMode: 'seat_order' as const };
  const state = createGame('human-bag-draft', players, settings, values => values, { randomBelow: () => 0n });
  state.phase = 'proposing';
  state.mission = 3;
  state.captainIndex = 0;
  state.draftTeam = { playerIds: ['p2', 'p3'], direction: 'counterclockwise' };
  const user = players[0] as User;
  const room: RoomView = { id: 'r', code: '123456', hostId: user.id, version: 1, phase: 'playing', settings,
    acceptingNewMembers: false, members: players.map(p => ({ ...p, ready: true, online: true })), game: projectGame(state, user.id) };
  return { room, user };
}

test('a newly banned member is removed even when the received draft itself is unchanged', () => {
  const { room, user } = fixture();
  const ui: GameUiState = { privateRoleVisible: false, ballotVisible: false };
  syncGameUi(ui, room, false, user.id);
  assert.deepEqual(ui.selectedIds, ['p2', 'p3']);
  room.game!.humanBagBannedPlayerId = 'p2';
  syncGameUi(ui, room, false, user.id);
  assert.deepEqual(ui.selectedIds, ['p3']);
  assert.equal(ui.direction, 'counterclockwise');
  assert.deepEqual(room.game!.draftTeam?.playerIds, ['p2', 'p3'], 'projection is not mutated locally');
  assert.deepEqual(gameAction(room, user, 'draft', { ...ui, selectedIds: [...ui.selectedIds!, 'p4'] })?.payload,
    { playerIds: ['p3', 'p4'], direction: 'counterclockwise' });
});

test('an old local selection cannot resend a human-bag target or block removing another member', () => {
  const { room, user } = fixture();
  room.game!.humanBagBannedPlayerId = 'p2';
  assert.deepEqual(gameAction(room, user, 'draft', { selectedIds: ['p2', 'p3', 'p4'], direction: 'clockwise' })?.payload,
    { playerIds: ['p3', 'p4'], direction: 'clockwise' });
  assert.deepEqual(gameAction(room, user, 'draft', { selectedIds: ['p2'], direction: 'clockwise' })?.payload,
    { playerIds: [], direction: 'clockwise' });
  assert.equal(gameAction(room, user, 'propose', { selectedIds: ['p1', 'p2', 'p3', 'p4'] }), undefined,
    'removing a banned member must not submit an undersized team');
});

test('a ban removes an in-flight optimistic choice even when the server draft key is unchanged', () => {
  const { room, user } = fixture();
  room.game!.draftTeam!.playerIds = ['p3'];
  const ui: GameUiState = { privateRoleVisible: false, ballotVisible: false };
  syncGameUi(ui, room, false, user.id);
  ui.selectedIds = ['p3', 'p2', 'p4'];
  ui.direction = 'clockwise';
  const draftKey = ui.draftKey;
  room.game!.humanBagBannedPlayerId = 'p2';
  syncGameUi(ui, room, false, user.id);
  assert.equal(ui.draftKey, draftKey);
  assert.deepEqual(ui.selectedIds, ['p3', 'p4']);
  assert.equal(ui.direction, 'clockwise', 'other optimistic edits remain intact');
});
