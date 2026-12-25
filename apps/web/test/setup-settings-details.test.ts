import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultSettings, defaultBrawlSettings } from '@avalon/contracts';
import { SettingsFields } from '../src/PresetsPanel';

test('read-only room settings never imply new deals for games already in progress', () => {
  for (const settings of [{...defaultBrawlSettings,playerCount:5,brawlOrdealsEnabled:true},
    {...defaultSettings,playerCount:9,treasuresEnabled:true}]) {
    const html = renderToStaticMarkup(createElement(SettingsFields,{settings,gameStarted:true,onChange() {}}));
    assert.doesNotMatch(html,/只使用自己的本命技能|不抽二郎神|第五难无奇劫|9人局的女妖精/);
  }
});

test('setup details keep classic rules and voice guidance without repeating the primary choices', () => {
  const html = renderToStaticMarkup(createElement(SettingsFields, {
    settings: { ...defaultSettings, playerCount: 12, treasuresEnabled: true },
    prefix: 'setup-details', setupDetails: true, onChange: () => {},
  }));
  assert.doesNotMatch(html, /game-mode-field|player-count-field|id="setup-details-voice"|玩法模式|房间类型/);
  assert.match(html, /普通房不启用内置语音/);
  for (const id of ['captain', 'rejections', 'anonymousTeamVote', 'earlyAssassinationEnabled', 'autoRevealRoleEnabled', 'treasuresEnabled']) {
    assert.ok(html.includes(`id="setup-details-${id}"`), id);
  }
  assert.match(html, /双方按角色保留专属法宝/);
});

test('setup details keep every brawl switch and fixed rule while omitting repeated primary choices', () => {
  const html = renderToStaticMarkup(createElement(SettingsFields, {
    settings: { ...defaultBrawlSettings, voiceChatEnabled: true },
    prefix: 'setup-details', setupDetails: true, onChange: () => {},
  }));
  assert.doesNotMatch(html, /game-mode-field|player-count-field|id="setup-details-voice"|玩法模式|房间类型/);
  assert.match(html, /请全员使用网页版/);
  for (const id of ['captain', 'anonymousTeamVote', 'earlyAssassinationEnabled', 'autoRevealRoleEnabled', 'brawlOrdealsEnabled']) {
    assert.ok(html.includes(`id="setup-details-${id}"`), id);
  }
  assert.match(html, /两流必发/);
  assert.match(html, /第 2~4 难队长亲征可立军令状/);
});

test('preset editor explains the nine-player minion and the five-player brawl restrictions', () => {
  const render=(settings:typeof defaultSettings)=>renderToStaticMarkup(createElement(SettingsFields,{settings,onChange:()=>{}}));
  assert.match(render({...defaultSettings,playerCount:9,treasuresEnabled:true}),/9人局.*没有专属法宝/);
  const brawl=render({...defaultBrawlSettings,playerCount:5,brawlOrdealsEnabled:true});
  assert.match(brawl,/不抽二郎神.*第五难无奇劫.*不抽狮驼死战/);
  assert.doesNotMatch(brawl,/副法宝/);
});

test('ordinary room and preset editors retain mode, count and room-type controls', () => {
  const html = renderToStaticMarkup(createElement(SettingsFields, {
    settings: defaultSettings, onChange: () => {},
  }));
  assert.match(html, /game-mode-field/);
  assert.match(html, /player-count-field/);
  assert.match(html, /id="room-voice"/);
  assert.doesNotMatch(html, /id="room-discussion"/);
});

test('voice room settings display discussion mode selector for ordered or free voice turns', () => {
  const html = renderToStaticMarkup(createElement(SettingsFields, {
    settings: { ...defaultSettings, voiceChatEnabled: true, discussionMode: 'ordered' },
    onChange: () => {},
  }));
  assert.match(html, /id="room-discussion"/);
  assert.match(html, /麦序论道（按队长方向依次发言）/);
  assert.match(html, /全员自由讨论/);
});
