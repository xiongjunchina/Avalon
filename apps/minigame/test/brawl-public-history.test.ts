import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultBrawlSettings, type BrawlBattleEvent } from '@avalon/contracts';
import { PracticeSession } from '../src/screens/practice.js';
import { gameScreen } from '../src/screens/game.js';
import { layoutDocument } from '../src/ui/web-document-layout.js';

const broadcast=(id:string,summary:string,mission?:number,visibility:BrawlBattleEvent['visibility']='anonymous_broadcast'):BrawlBattleEvent&{mission?:number}=>({
  id,summary,mission,visibility,roleId:'private-role-metadata',roleName:'不可额外揭示的施法身份',skillName:'法宝',
  description:'未用于公开播报的描述',timestamp:'2026-12-01T12:00:00Z',
});

test('battle history retains only public brawl broadcasts after the round details and groups recorded missions honestly',()=>{
  const practice=new PracticeSession({...defaultBrawlSettings,playerCount:12},'查看取经录');
  const room=practice.view();
  room.game!.brawl!.events=[
    broadcast('second','第二难公开播报',2),broadcast('secret','绝不能出现在公开历史的私密回执',1,'silent'),
    broadcast('opening','开局公开播报',0),broadcast('first','第一难公开播报',1),broadcast('legacy','旧局没有记录难次的公开播报'),
  ];
  const model=gameScreen(room,practice.user,{privateRoleVisible:false,ballotVisible:false,overlay:'history'});
  for(const width of [320,393,1280]){
    const layout=layoutDocument(model,{width,height:844,top:88,bottom:34}),nodes=layout.nodes;
    const events=nodes.filter(n=>n.id.startsWith('brawl-public-event:')&&!n.id.endsWith(':panel'));
    assert.deepEqual(events.map(n=>n.text),['开局公开播报','第一难公开播报','第二难公开播报','旧局没有记录难次的公开播报']);
    assert.ok(nodes.find(n=>n.id==='brawl-public-history')!.y>nodes.find(n=>n.id==='empty')!.y);
    const groups=nodes.filter(n=>n.id.startsWith('brawl-public-mission:'));
    assert.deepEqual(groups.map(n=>n.text),['开局天机','第1难','第2难','未记录难次']);
    assert.doesNotMatch(nodes.map(n=>n.text).join('|'),/绝不能|不可额外揭示|未用于公开/);
    assert.ok(events.every(n=>n.width>=220&&n.height>0));
  }
});

test('a mission detail includes only that mission broadcasts and long public text remains fully scrollable',()=>{
  const practice=new PracticeSession({...defaultBrawlSettings,playerCount:12},'长播报');
  const room=practice.view(),summary='金刚琢拦截已公开的法宝效果，此处只展示所有玩家均已收到的天机播报。'.repeat(8);
  room.game!.brawl!.events=[broadcast('second',summary,2),broadcast('first','第一难公开播报',1),broadcast('legacy','未记录难次的旧播报')];
  const model=gameScreen(room,practice.user,{privateRoleVisible:false,ballotVisible:false,overlay:'history',reportMission:2});
  const v={width:320,height:568,top:88,bottom:34},first=layoutDocument(model,v),event=first.nodes.find(n=>n.id==='brawl-public-event:second')!;
  assert.equal(event.text,summary);assert.equal(event.lines!.join(''),summary);
  assert.deepEqual(first.nodes.filter(n=>n.id.startsWith('brawl-public-mission:')).map(n=>n.text),['第2难']);
  assert.ok(first.maxScroll>0);
  const last=layoutDocument({...model,scroll:first.maxScroll},v),lastEvent=last.nodes.find(n=>n.id===event.id)!;
  assert.ok(lastEvent.y+lastEvent.height<=last.contentBottom,'all lines can be reached by scrolling');
  assert.ok(last.nodes.find(n=>n.id==='overlayClose'&&n.kind==='button')!.fixed);
});

test('classic games and brawl games without public broadcasts do not add an empty public log',()=>{
  const practice=new PracticeSession({...defaultBrawlSettings,playerCount:12},'无公开记录');
  const room=practice.view();room.game!.brawl!.events=[broadcast('secret','私密回执',1,'silent')];
  const model=gameScreen(room,practice.user,{privateRoleVisible:false,ballotVisible:false,overlay:'history'});
  assert.ok(!layoutDocument(model,{width:393,height:844,top:88,bottom:34}).nodes.some(n=>n.id==='brawl-public-history'));
  room.game!.brawl=undefined;
  const classic=gameScreen(room,practice.user,{privateRoleVisible:false,ballotVisible:false,overlay:'history'});
  assert.ok(!layoutDocument(classic,{width:393,height:844,top:88,bottom:34}).nodes.some(n=>n.id==='brawl-public-history'));
});
