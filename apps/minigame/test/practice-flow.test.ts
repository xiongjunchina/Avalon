import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings, defaultBrawlSettings } from '@avalon/contracts';
import { findBuiltinAvatar } from '../../web/src/avatar-catalog.js';
import { PracticeSession } from '../src/screens/practice.js';
import { gameAction, syncGameUi, type GameUiState } from '../src/screens/game.js';

test('classic and brawl practice show all three current avatar groups instead of filling bots from the treasure prefix', () => {
  for (const defaults of [defaultSettings, defaultBrawlSettings]) for (let playerCount = 5; playerCount <= 12; playerCount++) {
    const session = new PracticeSession({ ...defaults, playerCount }, '行者');
    const members = session.view().members;
    const categories = members.map(member => findBuiltinAvatar(member.avatarUrl)?.category);
    assert.deepEqual([...new Set(categories)].sort(), ['beasts', 'chibi', 'treasures']);
    const counts = ['beasts', 'chibi', 'treasures'].map(category => categories.filter(value => value === category).length);
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `unbalanced ${playerCount}-player avatars: ${categories}`);
    assert.equal(new Set(members.map(member => member.avatarUrl)).size, playerCount);
    session.switchSeat(members[2]!.id);
    assert.equal(session.user.avatarUrl, members[2]!.avatarUrl);
  }
});

test('5–12 player practice games complete through the real Mini Game actions and shared rules', () => {
  for (let count = 5; count <= 12; count++) {
    const session = new PracticeSession({ ...defaultSettings, playerCount: count, ladyEnabled: true, earlyAssassinationEnabled: true, treasuresEnabled: true }, '行者');
    const ui: GameUiState = { privateRoleVisible: false, ballotVisible: false };
    for (let step = 0; step < 200 && session.view().phase !== 'finished'; step++) {
      const room = session.view(), game = room.game!;
      syncGameUi(ui, room);
      ui.selectedIds = game.players.filter(player => player.id !== game.humanBagBannedPlayerId)
        .slice(0, game.missionSizes[game.mission - 1]).map(player => player.id);
      ui.targetId = game.players.find(player => player.id !== session.user.id)?.id;
      if (game.phase === 'guanyin_window') {
        ui.privateRoleVisible = true;
        ui.targetId = game.rounds.at(-1)?.team.find(id => id !== session.user.id);
      }
      const action = ['confirmRole', 'propose', 'startTeamVote', 'approve', 'treasure:guanyinMirror', 'missionSuccess', 'earlySkip', 'assassinate']
        .map(id => gameAction(room, session.user, id, ui)).find(Boolean);
      if (action) session.act(action);
      else assert.equal(session.stepBot(), true, count + '人练习未能推进：' + game.phase);
    }
    assert.equal(session.view().phase, 'finished', count + '人练习必须能正常结算');
    assert.ok(session.view().game?.result);
  }
});

test('practice rematches retain the last deal as weight input without exposing audit through the player view', () => {
  const first = new PracticeSession(defaultSettings, '行者');
  const second = new PracticeSession(defaultSettings, '行者', first);
  const previousRoles = first.perspectives();
  const evidence = (second as unknown as { game: import('@avalon/game-core').GameState }).game.roleAssignmentAudit!;
  for (const player of previousRoles) assert.deepEqual(evidence.players[player.id].recentRoles, [player.role]);
  assert.equal('roleAssignmentAudit' in second.view().game!, false);
});

test('ordered practice passes all bot turns and yields at the human summary',()=>{
  const session=new PracticeSession({...defaultSettings,playerCount:6,voiceChatEnabled:true,discussionMode:'ordered',captainMode:'seat_order'},'行者');
  session.act({type:'confirmRole',payload:{}});
  const players=session.view().game!.players;
  session.act({type:'proposeTeam',payload:{playerIds:players.slice(0,2).map(p=>p.id),direction:'counterclockwise'}});
  assert.equal(session.view().game!.discussion?.step,'captain_intro');
  session.act({type:'passSpeakerTurn',payload:{}});
  assert.equal(session.view().game!.discussion?.step,'captain_summary');
  assert.equal(session.view().game!.discussion?.speakerId,session.user.id);
  session.act({type:'passSpeakerTurn',payload:{}});
  assert.equal(session.view().game!.phase,'team_vote');
});
