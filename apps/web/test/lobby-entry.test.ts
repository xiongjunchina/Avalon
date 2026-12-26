import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LobbyHome } from '../src/LobbyHome';
import { EntryDialog } from '../src/EntryDialog';

const noop = () => {};
const props = {
  freeAccess: true, busy: false, voiceEnabled: false,
  hasInvitation: false, friendRequests: 0, soundControl: null,
  onVoiceChange: noop, onAccount: noop, onSignIn: noop, onLogout: noop,
  onFriends: noop, onGuide: noop, onCreate: noop, onJoin: noop,
};

test('visitor and signed-in home expose the same hero and public guide without a registration form', () => {
  const visitor = renderToStaticMarkup(createElement(LobbyHome, { ...props, user: null }));
  const signedIn = renderToStaticMarkup(createElement(LobbyHome, {
    ...props, user: { id: 'p1', nickname: '仙友', playerCode: '123456' },
  }));
  const hero = (html: string) => html.slice(html.indexOf('<div class="mp-logo-block">'), html.indexOf('<footer'));
  assert.equal(hero(visitor), hero(signedIn));
  assert.match(visitor, /<h2><span>两个悟空，<\/span><span>你信哪一个？<\/span><\/h2>/);
  assert.match(visitor, /<p>组队、表决、暗中试探，找出取经路上的妖。<\/p>/);
  assert.match(visitor, /一念佛魔皆幻相，谁是修道取经人/);
  assert.match(visitor, /<source media="\(max-width: 899px\)" srcSet="\/art\/home\/duel-mobile\.webp\?v=wukong-duel-v5"/);
  assert.match(visitor, /<img[^>]+src="\/art\/home\/duel-desktop\.webp\?v=wukong-duel-v5"[^>]+alt="孙悟空与六耳猕猴相对而立"/);
  assert.doesNotMatch(visitor, /mp-medallion|\/art\/roles\//);
  assert.match(visitor, /玩法与角色/);
  assert.match(visitor, /加入房间/);
  assert.doesNotMatch(visitor, /<form|<input|请留取经尊号|仙友码/);
  assert.match(signedIn, /个人中心/);
  assert.match(visitor, /公测盛典/);
});

test('both room modes retain room entries, move practice off home and disable submissions while busy', () => {
  const buttons = (html: string) => [...html.matchAll(/<button\b[^>]*>.*?<\/button>/gs)].map(match => match[0]);
  for (const voiceEnabled of [false, true]) {
    for (const busy of [false, true]) {
      const html = renderToStaticMarkup(createElement(LobbyHome, { ...props, user: null, voiceEnabled, busy }));
      const rendered = buttons(html);
      assert.doesNotMatch(html, /practice-entry|幻境单人试玩|熟悉玩法/);
      for (const name of [voiceEnabled ? '开语音房' : '开常规房', '加入房间']) {
        const entry = rendered.find(button => button.includes(name));
        assert.ok(entry, `missing public entry: ${name}`);
        assert.equal(/\bdisabled=""/.test(entry), busy, `busy state for ${name}`);
      }
      const modes = rendered.filter(button => button.includes('role="radio"'));
      assert.equal(modes.length, 2);
      assert.equal(modes[0].includes('aria-checked="true"'), !voiceEnabled);
      assert.equal(modes[1].includes('aria-checked="true"'), voiceEnabled);
      assert.match(html, /玩法与角色/);
      assert.match(html, /功果簿/);
    }
  }
});

test('the public promotion follows system configuration and invitation context has a visible entry', () => {
  const promoted = renderToStaticMarkup(createElement(LobbyHome, { ...props, user: null }));
  assert.doesNotMatch(promoted.slice(0, promoted.indexOf('<footer')), /公测盛典|lobby-free-access-banner/);
  assert.ok(promoted.indexOf('公测盛典') > promoted.indexOf('</nav>'), 'promotion belongs after navigation, away from character portraits');
  const html = renderToStaticMarkup(createElement(LobbyHome, {
    ...props, user: null, freeAccess: false, hasInvitation: true,
  }));
  assert.doesNotMatch(html, /限时免费/);
  assert.match(html, /加入邀请房间/);
  assert.match(html, /已收到朋友邀请/);
});

test('identity prompt explains the pending action, retains account recovery, and never prints the invitation token', () => {
  const html = renderToStaticMarkup(createElement(EntryDialog, {
    intent: { type: 'join', inviteKey: 'private-invite-token' },
    knownAccounts: [{ id: 'old', nickname: '旧仙友', playerCode: '123456', lastSeen: 0,recoveryCode:'private-account-proof-not-for-public-display' }],
    onClose: noop, onAuthenticated: noop,
  }));
  assert.match(html, /使用此昵称加入房间/);
  assert.match(html, /恢复账号/);
  assert.match(html, /玩家 ID 123456/);
  assert.match(html, /旧仙友/);
  assert.doesNotMatch(html, /private-invite-token/);
  assert.doesNotMatch(html, /private-account-proof-not-for-public-display/);
  assert.doesNotMatch(html, /id="entry-room"/);
  assert.match(html, /邀请已带好房间信息/);
});

test('first-time number joins put the room field before the separate player nickname',()=>{
  const html=renderToStaticMarkup(createElement(EntryDialog,{
    intent:{type:'join'},knownAccounts:[],onClose:noop,onAuthenticated:noop,
  }));
  assert.ok(html.indexOf('id="entry-room"')<html.indexOf('id="entry-identity"'));
  assert.match(html,/房间号（朋友发给你的号码）/);
  assert.match(html,/玩家昵称（大家怎么称呼你）/);
  assert.match(html,/小陈、阿辉/);
  assert.doesNotMatch(html,/尊号|请留取经尊号/);
});

test('waiting room displays mission preview directly without details/summary fold and adopts ivory gold theme', () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const mainSrc = readFileSync(resolve(dir, '../src/main.tsx'), 'utf-8');
  assert.match(mainSrc, /<div className="waiting-mission-preview is-direct-display">/);
  assert.match(mainSrc, /<div className="waiting-mission-summary-bar">五难人数与本局配置<\/div>/);
  assert.doesNotMatch(mainSrc, /<details className="waiting-mission-preview/);
  assert.doesNotMatch(mainSrc, /<summary>五难人数与本局配置<\/summary>/);

  const scenesCss = readFileSync(resolve(dir, '../src/scenes.css'), 'utf-8');
  assert.match(scenesCss, /\.waiting-mission-preview\.is-direct-display/);
  assert.match(scenesCss, /\.waiting-mission-summary-bar/);
  const waitingRowCss = scenesCss.slice(
    scenesCss.indexOf('/* Waiting Room Bottom Voice & Social Row */'),
    scenesCss.indexOf('/* 2. Seat Speaking Pulsating Ring'),
  );
  assert.match(waitingRowCss,/\.waiting-voice-social-row/);
  assert.doesNotMatch(waitingRowCss, /rgba\(32,\s*14,\s*18/);
  assert.doesNotMatch(waitingRowCss, /rgba\(45,\s*20,\s*24/);
  assert.doesNotMatch(waitingRowCss, /rgba\(62,\s*22,\s*20/);
});
