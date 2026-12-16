import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultBrawlSettings, defaultSettings, type RoomView } from '@avalon/contracts';
import { canChooseRoles, lobbyScreen, preferenceList, rolePreferenceScreen } from '../src/screens/lobby.js';
import { SettingsChoice, settingsScreen, toggleSetting } from '../src/screens/settings.js';
import { layoutWebScreen } from '../src/ui/web-layout.js';

const settings = { ...defaultBrawlSettings, rolePreferenceEnabled: true, preferenceMode: undefined };
const user = { id: 'one', nickname: '行者' };
const wishes = ['sun_wukong', 'tang_seng', 'liuer_mihou', 'yutu_jing', 'hong_haier'];
const room: RoomView = {
  id: 'waiting', code: '123456', version: 1, hostId: user.id, viewerId: user.id, phase: 'waiting',
  settings, acceptingNewMembers: false, members: [{ ...user, seat: 1, ready: false, online: true }],
  selfRolePreferences: wishes,
};

test('only enabled brawl shows mode selection and legacy presets use friends', () => {
  const row = (value: RoomView['settings']) => settingsScreen(value).rows.find(r => r.id === 'preferenceMode');
  assert.equal(row({ ...defaultSettings, rolePreferenceEnabled: true }), undefined);
  assert.equal(row({ ...settings, rolePreferenceEnabled: false }), undefined);
  assert.match(row(settings)!.text, /好友欢乐局/);
  const picker = new SettingsChoice();
  picker.open('preferenceMode', settings);
  assert.equal(picker.current?.value, 'friends');
  assert.equal(picker.choose('deduction'), 'preferenceMode');
  assert.match(row(toggleSetting(settings, 'preferenceMode'))!.text, /认真推理局/);
});

test('the private draft accepts five distinct registered roles and never enters the public lobby', () => {
  assert.deepEqual(preferenceList(['constructor', wishes[0]!, ...wishes, 'erlang_shen'], 7), wishes);
  assert.equal(canChooseRoles(room, user.id), true);
  for (const stale of [{ ...room, viewerId: 'other' }, { ...room, phase: 'playing' as const },
    { ...room, settings: { ...settings, rolePreferenceEnabled: false } }, { ...room, members: [] }]) {
    assert.equal(canChooseRoles(stale, user.id), false);
    assert.equal(rolePreferenceScreen(stale,user,wishes).web?.document, undefined);
  }
  const modal = rolePreferenceScreen(room, user, wishes);
  assert.deepEqual(modal.web?.document?.preferences, wishes);
  for (const model of [lobbyScreen(room, user), modal.web?.underlay]) {
    assert.doesNotMatch(JSON.stringify(model), /selfRolePreferences|sun_wukong|yutu_jing/);
  }
});

test('the waiting room and last selectable role stay reachable above the fixed save bar', () => {
  for (const width of [320,393,1280]) {
    const viewport = { width, height: 568, top: 42, bottom: 12 };
    assert.ok(layoutWebScreen(lobbyScreen(room,user), viewport).nodes.some(n => n.id === 'rolePreferences'));
    const modal = rolePreferenceScreen(room,user,wishes);
    modal.scroll = layoutWebScreen(modal, viewport).maxScroll;
    const { nodes } = layoutWebScreen(modal, viewport);
    const last = nodes.filter(n => n.id.startsWith('wish:role:')).at(-1)!;
    const save = nodes.find(n => n.id === 'wish:save')!;
    assert.ok(last.height >= 44 && last.y + last.height <= save.y);
    assert.ok(save.height >= 44 && save.y + save.height <= viewport.height - viewport.bottom);
    assert.match(save.text!, /5\/5/);
  }
});

test('5–6 player wishes remove Erlang from both the candidate list and existing selections', () => {
  for (const playerCount of [5, 6, 7]) {
    const setup = { ...room, settings: { ...settings, playerCount }, selfRolePreferences: ['erlang_shen', 'tang_seng'] };
    const model = rolePreferenceScreen(setup, user, setup.selfRolePreferences);
    const nodes = layoutWebScreen(model, {width:320,height:568,top:42,bottom:12}).nodes;
    assert.equal(nodes.some(n=>n.id==='wish:role:erlang_shen'), playerCount>=7);
    assert.deepEqual(model.web?.document?.preferences, playerCount>=7 ? setup.selfRolePreferences : ['tang_seng']);
    assert.match(lobbyScreen(setup, user).rows.find(n=>n.id==='rolePreferences')!.text, playerCount>=7 ? /2\/5/ : /1\/5/);
  }
});
