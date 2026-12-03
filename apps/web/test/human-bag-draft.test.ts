import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultSettings, type RoomView } from '@avalon/contracts';
import { createGame, projectGame } from '@avalon/game-core';
import { GamePanel } from '../src/GamePanel.js';
import { describe } from '../src/api.js';

test('a stale draft shows the banned seat as unselected and keeps its other chosen members', () => {
  const players = Array.from({ length: 8 }, (_, i) => ({ id: `p${i + 1}`, seat: i + 1, nickname: `仙友${i + 1}` }));
  const settings = { ...defaultSettings, playerCount: 8, treasuresEnabled: true, captainMode: 'seat_order' as const };
  const state = createGame('human-bag-draft', players, settings, values => values, { randomBelow: () => 0n });
  state.phase = 'proposing'; state.mission = 3; state.captainIndex = 0;
  state.draftTeam = { playerIds: ['p2', 'p3'], direction: 'counterclockwise' };
  const game = projectGame(state, 'p1');
  game.humanBagBannedPlayerId = 'p2';
  const room: RoomView = { id: 'r', code: '123456', hostId: 'p1', version: 1, phase: 'playing', settings,
    acceptingNewMembers: false, members: players.map(p => ({ ...p, ready: true, online: true })), game };
  const html = renderToStaticMarkup(createElement(GamePanel, { room, userId: 'p1', disabled: false, connected: true, send: () => {} }));
  const banned = html.match(/<div[^>]*data-player-id="p2"[^>]*>/)?.[0];
  const retained = html.match(/<div[^>]*data-player-id="p3"[^>]*>/)?.[0];
  assert.ok(banned); assert.ok(retained);
  assert.doesNotMatch(banned, /is-on-team|已入阵|aria-pressed="true"/);
  assert.match(retained, /is-on-team/);
});

test('human-bag draft rejection explains reselection rather than suggesting a network failure', () => {
  const message = describe(new Error('PLAYER_BANNED_BY_HUMAN_BAG'));
  assert.match(message, /人种袋/);
  assert.match(message, /重新选择|调整队伍/);
  assert.doesNotMatch(message, /网络|连接/);
});
