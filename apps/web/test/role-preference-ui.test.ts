import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultBrawlSettings, defaultSettings, type Settings } from '@avalon/contracts';
import { SettingsFields } from '../src/PresetsPanel';
import { RolePreferenceModal } from '../src/RolePreferenceModal';
import { settingsText } from '../src/settings-summary';
import { GuideRules } from '../src/GuidePanel';

test('settingsText: does not display 心仪选角', () => {
  const textOff = settingsText({ ...defaultSettings, rolePreferenceEnabled: false });
  assert.ok(!textOff.includes('心仪选角'));
  const textOn = settingsText({ ...defaultSettings, rolePreferenceEnabled: true });
  assert.ok(!textOn.includes('心仪选角'));
});

test('rules and guide exclude role preference and guardian perk mentions', () => {
  const guide = renderToStaticMarkup(createElement(GuideRules));
  assert.doesNotMatch(guide, /心仪选角|8 \/ 4 \/ 2 \/ 1/);
  assert.doesNotMatch(guide, /护法天机|灵觉线索/);
});

test('room and preset forms show a mode only for brawl with preferences enabled', () => {
  const render = (settings: Settings) => renderToStaticMarkup(createElement(SettingsFields, {settings, onChange:()=>{}}));
  const enabled = { ...defaultBrawlSettings, rolePreferenceEnabled:true, preferenceMode:undefined };
  assert.doesNotMatch(render({ ...defaultSettings, rolePreferenceEnabled:true }), /选角方式/);
  assert.doesNotMatch(render({ ...enabled, rolePreferenceEnabled:false }), /选角方式/);
  assert.match(render(enabled), /value="friends" selected="">好友欢乐局/);
  assert.match(settingsText(enabled), /心仪选角 · 好友欢乐局/);
  const deduction = { ...enabled, preferenceMode:'deduction' as const };
  assert.match(render(deduction), /value="deduction" selected="">认真推理局/);
  assert.match(settingsText(deduction), /心仪选角 · 认真推理局/);
});

test('brawl preference omits Erlang and his saved wish for five and six only', () => {
  for (const playerCount of [5,6,7]) {
    const html = renderToStaticMarkup(createElement(RolePreferenceModal,{open:true,onClose:()=>{},onSave:async()=>{},
      playerCount,brawlMode:true,currentPreferences:['erlang_shen','tang_seng']}));
    assert.equal(html.includes('二郎神'),playerCount===7);
    assert.equal(html.match(/aria-pressed="true"/g)?.length,playerCount===7 ? 2 : 1);
  }
});

test('private brawl preference dialog keeps distinct, valid choices and explains assignment', () => {
  const render = (preferenceMode: Settings['preferenceMode']) =>
    renderToStaticMarkup(createElement(RolePreferenceModal, { open:true, onClose:()=>{}, onSave:async()=>{},
      playerCount:11, brawlMode:true, preferenceMode, currentPreferences:['sun_wukong','sun_wukong','unknown','tang_seng'] }));
  const html = render('deduction');
  assert.match(html, /认真推理局/);
  assert.match(html, /仅在同阵营内匹配，不影响阵营/);
  assert.match(html, /确认出战偏好 \(2\/5\)/);
  assert.equal(html.match(/aria-pressed="true"/g)?.length,2);
  assert.match(render(undefined), /志愿会影响分到蓝方或红方的概率/);
});
