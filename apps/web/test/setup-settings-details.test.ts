import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultSettings, defaultBrawlSettings } from '@avalon/contracts';
import { SettingsFields } from '../src/PresetsPanel';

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
  for (const id of ['captain', 'anonymousTeamVote', 'earlyAssassinationEnabled', 'autoRevealRoleEnabled', 'rolePreferenceEnabled', 'brawlOrdealsEnabled', 'brawlPhantomVisionEnabled']) {
    assert.ok(html.includes(`id="setup-details-${id}"`), id);
  }
  assert.match(html, /两流必发/);
  assert.match(html, /第 2~4 难队长亲征可立军令状/);
});

test('ordinary room and preset editors retain mode, count and room-type controls', () => {
  const html = renderToStaticMarkup(createElement(SettingsFields, {
    settings: defaultSettings, onChange: () => {},
  }));
  assert.match(html, /game-mode-field/);
  assert.match(html, /player-count-field/);
  assert.match(html, /id="room-voice"/);
});
