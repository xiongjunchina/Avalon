import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings, type RoomView} from '@avalon/contracts';
import {createGame, projectGame} from '@avalon/game-core';
import {gameScreen} from '../src/screens/game.js';
import {entryScreen} from '../src/screens/entry.js';
import {lobbyScreen} from '../src/screens/lobby.js';
import {layoutWebScreen} from '../src/ui/web-layout.js';

function fixture(count:number,brawl:boolean,ended=false){
 const players=Array.from({length:count},(_,i)=>({id:'p'+i,seat:i+1,nickname:'仙友名字'+(i+1),ready:true,online:true}));
 const settings={...defaultSettings,playerCount:count,brawlModeEnabled:brawl};
 const state=createGame('ui-remediation',players,settings,a=>[...a],{randomBelow:()=>0n});
 state.phase=ended?'finished':'mission';state.mission=1;state.captainIndex=0;
 state.rounds=[{number:1,mission:1,captainId:players[0]!.id,team:players.slice(0,3).map(p=>p.id),direction:'clockwise'}];
 if(ended)state.result={winner:'blue',reason:'merlin_survived'};
 const user=players[0]!,room={id:'r',code:'999999',hostId:user.id,settings,members:players,version:1,acceptingNewMembers:false,phase:'playing',game:projectGame(state,user.id)} as RoomView;
 return {room,user,model:gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false,missionChoice:true,warning:'蓝方只能提交成功牌'})};
}

test('five to twelve players and five core controls fit the initial safe viewport without collisions',()=>{
 for(const [width,height] of [[320,568],[393,650],[393,700],[430,932],[1280,900]])for(const brawl of [false,true])for(const ended of [false,true])for(const count of [5,6,7,8,9,10,11,12]){
  const {model}=fixture(count,brawl,ended),v={width:width!,height:height!,top:88,bottom:34},layout=layoutWebScreen(model,v),seats=layout.nodes.filter(n=>n.kind==='seat');
  assert.equal(seats.length,count);
  for(const n of [...seats,...layout.nodes.filter(n=>n.badge==='utility'||['submitMission','rematch','openReplay'].includes(n.id))]){
   assert.ok(n.y>=v.top&&n.y+n.height<=v.height-v.bottom,`${width}/${height}/${brawl}/${ended}: ${n.id} vertical ${n.y}..${n.y+n.height}`);
   assert.ok(n.x>=0&&n.x+n.width<=v.width,`${n.id} horizontal`);
  }
  for(let i=0;i<seats.length;i++)for(let j=i+1;j<seats.length;j++){
   const a=seats[i]!,b=seats[j]!;
   // The tilted solver permits empty corners of the host boxes to intersect.
   // Check all actual avatar, name and status rectangles, including hit areas.
   assert.ok(a.collisionRegions?.length&&b.collisionRegions?.length);
   for(const r of a.collisionRegions)for(const t of b.collisionRegions){
    assert.ok(a.x+r.x+r.width<=b.x+t.x+.1||b.x+t.x+t.width<=a.x+r.x+.1||
      a.y+r.y+r.height<=b.y+t.y+.1||b.y+t.y+t.height<=a.y+r.y+.1,
      `${width}/${height}: ${a.id} overlaps ${b.id}`);
   }
  }
  assert.ok(layout.nodes.some(n=>n.id==='table-mode'&&n.text.includes(brawl?'乱斗':'经典')));
  assert.ok(layout.nodes.some(n=>n.id==='pantao-table'&&n.image));
  if(ended){assert.ok(seats.every(n=>n.roleText));assert.ok(!layout.nodes.some(n=>n.id==='result-summary'));}
  else {const utilities=layout.nodes.filter(n=>n.badge==='utility');assert.equal(utilities.length,5);assert.equal(new Set(utilities.map(n=>n.y)).size,1);}
 }
});

test('mission warnings never occupy the confirmation button rectangle',()=>{
 const {model}=fixture(12,true),nodes=layoutWebScreen(model,{width:393,height:700,top:88,bottom:34}).nodes;
 const warning=nodes.find(n=>n.id==='mission-warning')!,submit=nodes.find(n=>n.id==='submitMission')!;
 assert.ok(warning.y+warning.height<=submit.y||submit.y+submit.height<=warning.y);
});

test('waiting configuration is always displayed and social entries stay in the toolbar',()=>{
 const {room,user}=fixture(12,false);room.game=undefined;
 const nodes=layoutWebScreen(lobbyScreen(room,user),{width:393,height:844,top:88,bottom:34}).nodes;
 assert.equal(nodes.filter(n=>n.kind==='quest').length,5);
 assert.ok(!nodes.some(n=>n.id==='waiting:missions'&&/[▾▸]/.test(n.text)));
 assert.ok(nodes.find(n=>n.id==='friends')!.y<nodes.find(n=>n.kind==='seat')!.y);
 assert.equal(new Set(nodes.filter(n=>n.kind==='seat').map(n=>n.y)).size,3);
});

test('home renders the chosen headline and keeps the brand above the visual centre',()=>{
 for(const brawl of [false,true]){
  const model=entryScreen({id:'u',nickname:'玩家长昵称测试'});model.web!.settings={...defaultSettings,brawlModeEnabled:brawl};
  const nodes=layoutWebScreen(model,{width:393,height:844,top:44,bottom:34}).nodes;
  assert.ok(nodes.find(n=>n.id==='brand')!.y<844*.34);
  assert.match(nodes.find(n=>n.id==='home-headline')!.text,brawl?/三界|神魔/:/两个悟空/);
  assert.ok(nodes.find(n=>n.id==='home-description'));
 }
});
