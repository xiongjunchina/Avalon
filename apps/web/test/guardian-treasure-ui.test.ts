import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultSettings, type RoomView, type RoundView } from '@avalon/contracts';
import { createGame, projectGame } from '@avalon/game-core';
import { GamePanel } from '../src/GamePanel';
import { GuideRules, roleTreasures } from '../src/GuidePanel';
import { IdentityDetails } from '../src/IdentityDetails';
import { MissionReportDialog } from '../src/MissionReportDialog';
import { SettingsFields, settingsText } from '../src/PresetsPanel';
import { TreasureModal } from '../src/TreasureModal';
import { identityTreasure } from '../src/identity-presentation';
import { GUARDIAN_TREASURE_DISABLED_REASON, treasureAccess } from '../src/treasure-access';

function fixture() {
  const players = Array.from({ length: 12 }, (_, i) => ({ id: `p${i + 1}`, seat: i + 1, nickname: `仙友${i + 1}` }));
  const settings = { ...defaultSettings, playerCount: 12, treasuresEnabled: true, guardianPerksEnabled: true };
  const game = createGame('guardian-treasure-ui', players, settings, a => a);
  game.rulesetVersion = 'standard-no-lancelot-v6';
  return { players, settings, game };
}

test('Guanyin private entry and treasure panel follow the actual treasure for each ruleset', () => {
  const { players, settings } = fixture();
  const game = createGame('guanyin-treasure',players,{...settings,guardianPerksEnabled:false},a=>a);
  const seat = players.find(p=>game.roles[p.id]==='guinevere')!;
  game.phase='proposing';
  game.mission=2;
  for (const [version, title] of [[9,'紫竹灵签'],[8,'紫竹灵签'],[6,'慈航照妖镜']] as const) {
    const view=projectGame({...game,rulesetVersion:'standard-no-lancelot-v'+version},seat.id);
    const self=view.self!;
    const label=identityTreasure(self,players.length,true,view).description;
    assert.ok(label.includes(title));
    const props={self,players,game:view,treasuresEnabled:true};
    const identity=renderToStaticMarkup(createElement(IdentityDetails,props));
    assert.ok(identity.includes(label));
    const modal=renderToStaticMarkup(createElement(TreasureModal,{...props,open:true,onClose() {}}));
    assert.ok(modal.includes(title));
  }
});

test('nine-seat minion sees the player-count restriction in both private panels', () => {
  const players = fixture().players.slice(0, 9);
  const game = createGame('nine-no-bell',players,{...defaultSettings,playerCount:9,treasuresEnabled:true},a=>a);
  const minion = players.find(p=>game.roles[p.id]==='minion')!;
  const view = projectGame(game,minion.id), self = view.self!;
  const access = treasureAccess(view,true);
  assert.equal(access.canOpen,false);
  assert.match(access.reason,/同心铃仅限 11–12 人局/);
  assert.deepEqual(identityTreasure(self,9,true,view),{enabled:false,description:access.reason});
  const props = {self,players,game:view,treasuresEnabled:true};
  const identity = renderToStaticMarkup(createElement(IdentityDetails,props));
  const modal = renderToStaticMarkup(createElement(TreasureModal,{...props,open:true,onClose() {}}));
  for (const html of [identity,modal]) {
    assert.ok(html.includes(access.reason));
    assert.doesNotMatch(html,/传音时机|未开启法宝|护法天机|选择同车同伙/);
  }
});

test('classic nine-seat fifth mission report and table keep their recorded rules', () => {
  const players = fixture().players.slice(0,9);
  const settings = {...defaultSettings,playerCount:9};
  const game = createGame('nine-report',players,settings,a=>a);
  game.phase='proposing';
  game.mission=5;
  for (const legacy of [true,false]) {
    const rulesetVersion = legacy ? 'standard-no-lancelot-v8' : game.rulesetVersion;
    const round:RoundView = {number:5,mission:5,captainId:players[0].id,direction:'clockwise',
      team:players.slice(0,5).map(p=>p.id),result:{successes:4,failures:1,passed:!legacy}};
    const report = renderToStaticMarkup(createElement(MissionReportDialog,{round,players,rulesetVersion,anonymous:true,onClose() {}}));
    assert.match(report,legacy ? /只要出现 1 张失败牌/ : /需 2 张及以上失败牌/);
    const room:RoomView = {id:'room',code:'TEST',hostId:players[0].id,version:1,phase:'playing',settings,
      members:players.map(p=>({...p,online:true,ready:true})),acceptingNewMembers:false,game:projectGame({...game,rulesetVersion},players[0].id)};
    const html = renderToStaticMarkup(createElement(GamePanel,{room,userId:players[0].id,disabled:false,connected:true,send() {}}));
    assert.match(html,legacy ? /仙6 妖3/ : /仙5 妖4/);
    assert.equal(html.includes('current-two-fails'),!legacy);
  }
});

test('blue treasure restriction is private, accurate and keeps the shared treasure button', () => {
  const { players, settings, game } = fixture();
  for (const player of players) {
    const view = projectGame(game, player.id), self = view.self!;
    const access = treasureAccess(view, true);
    if (self.team === 'blue') {
      assert.equal(access.canOpen, false, self.role);
      assert.equal(access.reason, GUARDIAN_TREASURE_DISABLED_REASON);
      assert.deepEqual(identityTreasure(self, 12, true, view), { enabled: false, description: GUARDIAN_TREASURE_DISABLED_REASON });
      const identity = renderToStaticMarkup(createElement(IdentityDetails, { self, players, game: view, treasuresEnabled: true }));
      assert.match(identity, /identity-treasure-entry-btn is-locked/);
      assert.match(identity, /蓝方法宝本局禁用；红方法宝保留/);
      assert.doesNotMatch(identity, /未开启法宝模式/);
      const modal = renderToStaticMarkup(createElement(TreasureModal, { open: true, onClose: () => {}, self, players, game: view, treasuresEnabled: true }));
      assert.match(modal, /蓝方法宝本局禁用；红方法宝保留/);
      assert.doesNotMatch(modal, /treasure-action-box|treasure-result-box|treasure-confirm-btn/);
    } else if (['mordred', 'oberon', 'minion', 'assassin'].includes(self.role)) {
      assert.equal(access.canOpen, true, self.role);
      assert.notEqual(identityTreasure(self, 12, true, view).description, GUARDIAN_TREASURE_DISABLED_REASON);
    }
    const room: RoomView = { id: 'r', code: 'TEST', hostId: players[0].id, version: 1, phase: 'playing', settings,
      acceptingNewMembers: false, members: players.map(p => ({ ...p, online: true, ready: true })), game: view };
    const table = renderToStaticMarkup(createElement(GamePanel, { room, userId: player.id, disabled: false, connected: true, send: () => {} }));
    const entry = table.match(/<button[^>]*treasure-trigger-btn[^>]*>(.*?)<\/button>/s);
    assert.ok(entry, self.role);
    assert.equal(entry[1].trim(), '法宝');
    assert.doesNotMatch(entry[0], /title=|蓝方|天机|照妖镜|锡杖|信物/);
    assert.equal(entry[0].includes('disabled=""'), !access.canOpen);
  }
});

test('saved legacy games keep projected blue treasures even with both settings enabled', () => {
  const { players, settings, game } = fixture();
  game.rulesetVersion = 'standard-no-lancelot-v5';
  const player = players.find(p => game.roles[p.id] === 'percival')!;
  const view = projectGame(game, player.id);
  assert.equal(view.self!.treasures!.disabledReason, undefined);
  assert.equal(treasureAccess(view, true).canOpen, true);
  assert.equal(identityTreasure(view.self!, players.length, settings.treasuresEnabled, view).enabled, true);
});

test('settings and public guides reflect unified treasures without guardian perks', () => {
  const { settings } = fixture();
  const render = renderToStaticMarkup(createElement(SettingsFields, {
    settings, onChange: () => {},
  }));
  assert.doesNotMatch(render, /护法天机|心仪选角/);
  assert.match(render, /双方按角色保留专属法宝/);
  assert.match(settingsText(settings), /专属法宝/);
  assert.doesNotMatch(settingsText(settings), /仅红方|护法天机|心仪选角/);
  const rules = renderToStaticMarkup(createElement(GuideRules));
  assert.doesNotMatch(rules, /护法天机|心仪选角/);
  assert.doesNotMatch(rules, /蓝方法宝禁用/);
  for (const role of ['percival', 'guinevere', 'loyal'] as const) assert.doesNotMatch(roleTreasures[role], /未开启护法天机时可用/);
});
