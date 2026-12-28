import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultSettings, type RoomView } from '@avalon/contracts';
import { BRAWL_BASE_ROLE_CONFIG, ROLE_CONFIG, createGame, failuresRequiredFor, missionSizesFor, projectGame, teamOf, transition } from '@avalon/game-core';
import { GuidePanel, GuideRules, GuideRoles, roleDescriptions } from '../src/GuidePanel.js';
import { dealCard, dealCardBox } from '../src/deal-card.js';
import { remainingSeconds, DealCountdown } from '../src/DealCountdown.js';
import { GamePanel } from '../src/GamePanel.js';

test('guide covers all retained roles, asymmetric vision and standard/extension rules without removed roles',()=>{
  const roles=renderToStaticMarkup(createElement(GuideRoles)),rules=renderToStaticMarkup(createElement(GuideRules));
  assert.equal(Object.keys(roleDescriptions).length,9);assert.equal((roles.match(/角色图案/g)??[]).length,9);
  assert.doesNotMatch(roles+rules,/兰斯洛特|兰斯特洛|Lancelot|连续两局|保底/i);
  assert.match(roleDescriptions.merlin.ability,/除黄眉老怪/);assert.match(roleDescriptions.oberon.ability,/能看到所有红方队友.*他们看不到你/);
  assert.match(roleDescriptions.percival.ability,/孙悟空和六耳猕猴.*分不清真假/);
  assert.match(roleDescriptions.guinevere.ability,/黄眉老怪/);
  for(const text of ['倒计时 5 秒','赞成多于反对','平票或全员弃权计 1 次流局','需 2 张失败牌才失败','提前刺杀','匿名','全局累计'])assert.ok(rules.includes(text),text);
  for(let n=5;n<=12;n++)assert.ok(rules.includes(`${n}人局各任务人数`));
  assert.doesNotMatch(rules,/<details|<summary|展开 5–12 人配置表/);
  assert.match(rules,/投票前可修改阵容.*队长按本难人数选人/);
});

test('guide shows guaranteed appearances only on role card headers and explains small brawl rooms',()=>{
  for(const mode of ['classic','brawl'] as const){
    const roles=renderToStaticMarkup(createElement(GuideRoles,{mode}));
    const rules=renderToStaticMarkup(createElement(GuideRules,{mode}));
    const badges=mode==='classic'
      ? [['guide-role-guinevere','9人起必出'],['guide-role-mordred','8人起必出']]
      : [['guide-brawl-role-guanyin_pusa','9人起必出'],['guide-brawl-role-huangmei_laoguai','9人起必出'],['guide-brawl-role-erlang_shen','7人起可抽']];
    for(const [id,label] of badges){
      const card=roles.split(`id="${id}"`)[1]?.split('</article>')[0];
      assert.ok(card,id);
      const [header,details]=card.split('<dl class="guide-role-dl">');
      assert.ok(header.includes(`<span class="guide-role-core-pill">${label}</span>`),id);
      assert.doesNotMatch(details,/\d+\s*人[^。<]*(必出|可抽)/,id);
    }
    assert.doesNotMatch(roles+rules,/副法宝|随机妖宝|附带仙宝/);
    if(mode==='brawl'){
      assert.match(rules,/5–6 人局不抽二郎神.*7–8 人局可抽到二郎神和黄眉老怪/);
      assert.match(rules,/5–6 人局不抽「狮驼死战」.*第五难无奇劫.*「弱水流沙」不会出现在第一难/);
    }else{
      for(const text of [roles,rules])assert.match(text,/9人局女妖精没有专属法宝。.*同心铃.*11–12人法宝局，限1次/);
    }
  }
});

test('guide player cards match the actual faction and mission tables for both modes',()=>{
  for(const mode of ['classic','brawl'] as const){
    const brawl=mode==='brawl';
    const rules=renderToStaticMarkup(createElement(GuideRules,{mode}));
    const cards=rules.split('<article class="guide-config">').slice(1).map(card=>card.split('</article>')[0]);
    assert.equal(cards.length,8);
    for(let count=5;count<=12;count++){
      const card=cards[count-5];
      if(count===9)assert.match(card,/第4、5难需2败/);
      const dealt=(brawl?BRAWL_BASE_ROLE_CONFIG:ROLE_CONFIG)[count];
      const blue=dealt.filter(r=>teamOf(r)==='blue').length;
      assert.equal(card.split('</h3>')[0].replace(/<[^>]+>/g,''),`${count} 人局（${blue}蓝 ${count-blue}红）`);
      const missions=card.split('<li ').slice(1).map(li=>li.split('</li>')[0]);
      assert.equal(missions.length,5);
      const needsTwo:number[]=[];
      missionSizesFor(count,brawl).forEach((size,i)=>{
        const required=failuresRequiredFor(count,i+1,brawl);
        if(required===2)needsTwo.push(i+1);
        assert.ok(missions[i].includes(`<strong>${size}人</strong>`));
        assert.equal(missions[i].includes('需2败'),required===2);
      });
      assert.ok(card.includes(needsTwo.length?`第${needsTwo.join('、')}难需2败`:'五难均1败即失败'));
    }
  }
});

test('captain preselects a lineup before discussion and confirms it only when opening the vote',()=>{
  const players=Array.from({length:12},(_,i)=>({id:randomUUID(),seat:i+1,nickname:`仙友${i+1}`}));
  let game=createGame(randomUUID(),players,{...defaultSettings,playerCount:12},a=>a);
  game.phase='proposing';
  const captainId=game.captainOrder[game.captainIndex];
  const team=players.slice(0,3).map(p=>p.id);
  game=transition(game,captainId,{type:'updateTeamDraft',payload:{playerIds:team,direction:'clockwise'}},players.map(p=>p.id));
  const render=()=>{
    const room:RoomView={id:randomUUID(),code:'TEAM',hostId:players[0].id,version:1,phase:'playing',settings:game.settings,acceptingNewMembers:false,members:players.map(p=>({...p,online:true,ready:true})),game:projectGame(game,captainId)};
    return renderToStaticMarkup(createElement(GamePanel,{room,userId:captainId,disabled:false,connected:true,send:()=>{}}));
  };
  assert.match(render(),/预选阵容 \(3\/3\)/);
  assert.match(render(),/待提交预选/);
  assert.doesNotMatch(render(),/确认阵容 \(3\/3\)|已确认阵容 · 开启投票|待确认提交/);
  game=transition(game,captainId,{type:'proposeTeam',payload:{playerIds:team,direction:'clockwise'}},players.map(p=>p.id));
  assert.equal(game.phase,'discussion');
  assert.match(render(),/已确认阵容 · 开启投票/);
  assert.doesNotMatch(render(),/预选阵容 \(3\/3\)/);
});

test('countdown uses server time and elapsed monotonic duration, and shows only public setup without early confirmation',()=>{
  assert.deepEqual([0,999,1000,4999,5000,9000].map(ms=>remainingSeconds(5000,ms)),[5,5,4,1,0,0]);
  assert.equal(remainingSeconds(2200,1200),1);assert.equal(remainingSeconds(-60000,0),0);
  const players=Array.from({length:5},(_,i)=>({id:randomUUID(),seat:i+1,nickname:`倒计时${i+1}`}));
  const game=createGame(randomUUID(),players,{...defaultSettings,playerCount:5},a=>a);game.phase='dealing';game.dealEndsAt='2026-09-30T08:00:05Z';
  const room:RoomView={id:randomUUID(),code:'DEAL',hostId:players[0].id,version:1,serverTime:'2026-09-30T08:00:00Z',phase:'playing',settings:game.settings,acceptingNewMembers:true,members:players.map(p=>({...p,online:true,ready:true})),game:projectGame(game,players[0].id)};
  const html=renderToStaticMarkup(createElement(GamePanel,{room,userId:players[0].id,disabled:false,connected:true,send:()=>{}}));
  assert.match(html, /正在发牌，还需5秒/);
  assert.match(html, /蓝方 3 人，孙悟空、唐三藏、取经护法/);
  assert.match(html, /红方 2 人，六耳猕猴、红孩儿/);
  assert.match(html, /发牌后点击「真身」私下查看身份/);
  assert.doesNotMatch(html, /第.*轮|私下查看我的身份|我已记住身份|倒计时[1-5]|<button|evilIds/);
  const offline=renderToStaticMarkup(createElement(DealCountdown,{deadline:game.dealEndsAt,serverTime:room.serverTime,settings:room.settings,connected:false}));
  assert.match(offline,/连接恢复后继续同步发牌/);assert.doesNotMatch(offline,/还需|canvas/);
  assert.equal(remainingSeconds(NaN, 0), 0);
  assert.equal(remainingSeconds(5100, 0), 5);
});

test('countdown follows both public setups for 5–12, including legacy classic nine and concealed brawl draws', () => {
  const counts = [[3,2],[4,2],[4,3],[5,3],[5,4],[6,4],[6,5],[7,5]];
  for (let playerCount = 5; playerCount <= 12; playerCount++) for (const brawlModeEnabled of [false, true]) {
    const card = dealCard({ playerCount, brawlModeEnabled, autoRevealRoleEnabled: true });
    assert.equal(card.players, playerCount + ' 人局');
    assert.equal(card.mode, brawlModeEnabled ? '仙魔大乱斗' : '经典模式');
    assert.deepEqual(card.groups.map(g => g.total), counts[playerCount-5]);
    assert.match(card.hint, /自动亮牌.*避开旁人/);
    assert.doesNotMatch(card.hint, /点击|真身/);
    for (const g of card.groups) {
      if (brawlModeEnabled) {
        const fixed = playerCount < 9 ? 2 : 3;
        assert.equal(g.items.filter(i => i.image).length, fixed);
        const pending = g.total - fixed;
        assert.deepEqual(g.items.filter(i => i.pending).map(i => i.label), pending ? ['待分配 ×'+pending] : []);
      } else {
        assert.ok(!g.items.some(i => i.pending));
        assert.ok(!g.items.some(i => /取经护法|女妖精/.test(i.label) && i.image));
      }
    }
  }
  const settings = { playerCount: 9, brawlModeEnabled: false, autoRevealRoleEnabled: false };
  assert.deepEqual(dealCard(settings, 'standard-no-lancelot-v8').groups.map(g => g.total), [6,3]);
  assert.deepEqual(dealCard({ ...settings, playerCount: 10 }).groups[0].items.map(i => i.label),
    ['孙悟空', '唐三藏', '观音菩萨', '取经护法 ×3']);
});

test('countdown uses the approved portrait proportions and clears safe areas', () => {
  assert.deepEqual(dealCardBox(393, 852), { x: 18.5, y: 167, width: 356, height: 518 });
  for (const [w,h] of [[320,568],[375,667],[393,650],[430,932],[1280,800]]) {
    const box = dealCardBox(w,h,88,34);
    assert.ok(box.x > 0 && box.x+box.width < w);
    assert.ok(box.y >= 88 && box.y+box.height <= h-34);
  }
});

test('guide navigation renders dedicated mode tab bar row above controls with clean dual-mode buttons', () => {
  const classicHtml = renderToStaticMarkup(createElement(GuidePanel, { onBack: () => {}, initialMode: 'classic' }));
  assert.doesNotMatch(classicHtml, /\bAVALON\b|阿瓦隆/);
  assert.match(classicHtml, /取经正果 · 群妖乱道/);
  assert.match(classicHtml, /class="guide-mode-tab-bar" role="radiogroup"/);
  assert.match(classicHtml, /class="guide-mode-tab is-active">📜 经典模式<\/button>/);
  assert.match(classicHtml, />⚔️ 仙魔大乱斗<\/button>/);
  assert.match(classicHtml, /class="guide-controls"><button[^>]*class="nav-back"[^>]*aria-label="返回原页面"/);
  assert.match(classicHtml, /class="guide-nav"/);

  const brawlHtml = renderToStaticMarkup(createElement(GuidePanel, { onBack: () => {}, initialMode: 'brawl' }));
  assert.match(brawlHtml, /class="guide-mode-tab is-active is-brawl">⚔️ 仙魔大乱斗<\/button>/);
  assert.match(brawlHtml, />📜 经典模式<\/button>/);
});
