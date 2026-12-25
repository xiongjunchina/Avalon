import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, transition, projectGame } from '../src/index.js';
import type { Player, Settings } from '@avalon/contracts';

const players: Player[] = [
  { id: 'p1', seat: 1, nickname: '玩家1' },
  { id: 'p2', seat: 2, nickname: '玩家2' },
  { id: 'p3', seat: 3, nickname: '玩家3' },
  { id: 'p4', seat: 4, nickname: '玩家4' },
  { id: 'p5', seat: 5, nickname: '玩家5' },
  { id: 'p6', seat: 6, nickname: '玩家6' },
];

const orderedSettings: Settings = {
  playerCount: 6,
  captainMode: 'seat_order',
  anonymousTeamVote: true,
  rejectionScope: 'game',
  earlyAssassinationEnabled: false,
  guardianPerksEnabled: false,
  voiceChatEnabled: true,
  discussionMode: 'ordered',
  autoRevealRoleEnabled: false,
  treasuresEnabled: false,
  rolePreferenceEnabled: false,
  brawlModeEnabled: false,
  brawlOrdealsEnabled: false,
  brawlPhantomVisionEnabled: false,
};

test('ordered discussion follows captain direction, allows passing turns, and auto-unmutes muted players', () => {
  let g = createGame('game-1', players, orderedSettings, (arr) => arr);
  const online = players.map(p => p.id);
  const host = { hostId: 'p1', now: 1000 };

  // Skip dealing
  g.phase = 'proposing';

  // p1 is captain. Host mutes p3 due to noise
  g = transition(g, 'p1', { type: 'togglePlayerMute', payload: { targetUserId: 'p3', muted: true } }, online, host);
  assert.deepEqual(g.mutedPlayerIds, ['p3']);

  // p1 proposes team [p1, p2] with clockwise direction
  g = transition(g, 'p1', {
    type: 'proposeTeam',
    payload: { playerIds: ['p1', 'p2'], direction: 'clockwise' },
  }, online, host);

  assert.equal(g.phase, 'discussion');
  assert.ok(g.discussionState);
  assert.equal(g.discussionState.step, 'captain_intro');
  assert.equal(g.discussionState.speakerId, 'p1');
  assert.equal(g.discussionState.speakerSeat, 1);
  // Order clockwise from p1: [1, 2, 3, 4, 5, 6]
  assert.deepEqual(g.discussionState.order, ['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);

  // Step 1: Captain finishes intro, passes turn to next player
  g = transition(g, 'p1', { type: 'passSpeakerTurn', payload: {} }, online, host);
  assert.ok(g.discussionState);
  assert.equal(g.discussionState.step, 'member_speech');
  assert.equal(g.discussionState.speakerId, 'p2');
  assert.equal(g.discussionState.speakerSeat, 2);

  // Step 2: p2 speaks and passes turn to p3
  // p3 was muted! When turn reaches p3, system must auto-unmute p3!
  g = transition(g, 'p2', { type: 'passSpeakerTurn', payload: {} }, online, host);
  assert.ok(g.discussionState);
  assert.equal(g.discussionState.speakerId, 'p3');
  assert.equal(g.discussionState.speakerSeat, 3);
  assert.deepEqual(g.mutedPlayerIds, [], 'p3 should be automatically unmuted when speaking');

  // p3 -> p4 -> p5 -> p6
  g = transition(g, 'p3', { type: 'passSpeakerTurn', payload: {} }, online, host);
  assert.ok(g.discussionState);
  assert.equal(g.discussionState.speakerId, 'p4');
  g = transition(g, 'p4', { type: 'passSpeakerTurn', payload: {} }, online, host);
  assert.ok(g.discussionState);
  assert.equal(g.discussionState.speakerId, 'p5');
  g = transition(g, 'p5', { type: 'passSpeakerTurn', payload: {} }, online, host);
  assert.ok(g.discussionState);
  assert.equal(g.discussionState.speakerId, 'p6');

  // Step 3: p6 finishes, goes back to captain for summary
  g = transition(g, 'p6', { type: 'passSpeakerTurn', payload: {} }, online, host);
  assert.ok(g.discussionState);
  assert.equal(g.discussionState.step, 'captain_summary');
  assert.equal(g.discussionState.speakerId, 'p1');

  // Project game view verifies client receives discussion state
  const view = projectGame(g, 'p2');
  assert.equal(view.discussion?.mode, 'ordered');
  assert.equal(view.discussion?.step, 'captain_summary');
  assert.equal(view.discussion?.speakerId, 'p1');
  assert.equal(view.discussion?.speakerSeat, 1);

  // Captain locks team and starts vote
  g = transition(g, 'p1', { type: 'startTeamVote', payload: {} }, online, host);
  assert.equal(g.phase, 'team_vote');
  assert.equal(g.discussionState, undefined);
});

test('ordered discussion works correctly with counterclockwise direction', () => {
  let g = createGame('game-2', players, orderedSettings, (arr) => arr);
  const online = players.map(p => p.id);
  const host = { hostId: 'p1', now: 1000 };
  g.phase = 'proposing';

  // p1 proposes team [p1, p3] with counterclockwise direction
  g = transition(g, 'p1', {
    type: 'proposeTeam',
    payload: { playerIds: ['p1', 'p3'], direction: 'counterclockwise' },
  }, online, host);

  assert.equal(g.phase, 'discussion');
  // Order counterclockwise from p1: [1, 6, 5, 4, 3, 2]
  assert.deepEqual(g.discussionState?.order, ['p1', 'p6', 'p5', 'p4', 'p3', 'p2']);

  // Captain finishes intro -> p6
  g = transition(g, 'p1', { type: 'passSpeakerTurn', payload: {} }, online, host);
  assert.equal(g.discussionState?.speakerId, 'p6');
});
