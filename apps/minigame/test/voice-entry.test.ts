import {lobbyScreen} from '../src/screens/lobby.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {NativeVoice} from '../src/platform/native-voice.js';
import {layoutWebScreen,type WebNode} from '../src/ui/web-layout.js';
import {measureWebText} from '../src/ui/web-document-layout.js';
import {parityFixture} from '../scripts/parity-fixture.js';
import {gameScreen} from '../src/screens/game.js';

test('voice join is visible before effects settings without scrolling on short phones',()=>{
 const voice=new NativeVoice({},async()=>({} as any),()=>{});voice.syncRoom('test-room',5);
 for(const width of [320,390,430]){
  const layout=layoutWebScreen({title:'声音设置',rows:voice.rows(),web:{page:'sheet',document:{kind:'sound',modal:true,soundPreferences:{music:true,effects:true}}}}, {width,height:568,top:88,bottom:34});
  const join=layout.nodes.find(n=>n.id==='voice:join')!;
  assert.ok(join,'voice join exists');
  assert.deepEqual(layout.nodes.filter(n=>n.id.startsWith('sound:')).map(n=>n.id), ['sound:music','sound:effects']);
  assert.ok(join.y>=layout.contentTop && join.y+join.height<=layout.contentBottom,'join must be fully visible without scrolling');
 }
});

test('room voice controls are directly reachable in the game without opening sound settings',()=>{
 const {room,user}=parityFixture('game');
 for(const joined of [false,true])for(const width of [320,390,430]){
  const model=gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false});
  model.web!.voice={joined,connecting:false,muted:true,deafened:false,members:2,speakers:1};
  const layout=layoutWebScreen(model,{width,height:700,top:88,bottom:34});
  for(const id of joined?['voice:microphone','voice:speaker','voice:leave']:['voice:join']){
   const n=layout.nodes.find(n=>n.id===id)!;assert.ok(n);assert.ok(n.y>=88&&n.y+n.height<666);assert.ok(n.x>=0&&n.x+n.width<=width);
  }
 }
});

test('game voice controls fit alongside the round without moving seats or actions',()=>{
 const {room,user}=parityFixture('game',10);
 room.game.mission=4;room.game.failuresRequired=2;
 room.game.players[0]!.nickname='行者唐三藏ABC123限时密令第999';
 for(const [width,height] of [[320,568],[360,700],[393,844],[430,932],[1280,800]] as const){
  const v={width,height,top:44,bottom:34,menuButton:{left:width-100,right:width-12,top:48,bottom:80,width:88,height:32}};
  const model=gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false});
  const anchors=(nodes:WebNode[])=>nodes
    .filter(n=>n.kind==='seat'||n.badge==='utility'||n.skin==='core-action'||n.id==='mission-overview-heading')
    .map(({id,x,y,width,height})=>({id,x,y,width,height}));
  const before=anchors(layoutWebScreen(model,v).nodes);
  for(const state of ['join','connecting','joined','muted']){
   const joined=state==='joined'||state==='muted';
   model.web!.voice={joined,connecting:state==='connecting',muted:state==='muted',deafened:state==='muted',members:2,speakers:1};
   model.web!.chatBubbles={[user.id]:'正在传音，队长请注意'};
   const {nodes,contentTop,contentBottom}=layoutWebScreen(model,v);
   const buttons=nodes.filter(n=>n.id.startsWith('voice:'));
   assert.deepEqual(buttons.map(n=>n.id),joined?['voice:microphone','voice:speaker','voice:leave']:[state==='connecting'?'voice:leave':'voice:join']);
   assert.deepEqual(buttons.map(n=>n.text),joined?[state==='muted'?'开麦':'静音',state==='muted'?'恢复收听':'暂停收听','退出语音']:[state==='connecting'?'连接中 · 取消':'加入语音并开麦']);
   const round=nodes.find(n=>n.id==='current-round')!;
   assert.match(round.text,/第4难.*需2败.*0:0/);
   const phase=nodes.find(n=>n.id==='phase-summary');
   if(phase){assert.equal(phase.lines!.join(''),phase.text);assert.ok(phase.lines!.length*phase.lineHeight!<=phase.height);}
   else{assert.ok(width===320&&height===568,'only extreme synthetic short screens fold the phase line into current-round');assert.ok(nodes.find(n=>n.id==='arena-frame')!.y>=round.y+round.height+8);}
   for(const button of buttons){
    assert.ok(button.y>=contentTop && button.y+button.height<=contentBottom && button.width>=24 && button.height>=24);
    assert.ok(button.x>=round.x+round.width && button.x+button.width<=width);
    assert.ok(measureWebText(button.text,button.width<45?10:11,'sans','700')<=button.width-4);
    for(const other of nodes.filter(n=>n!==button&&n.kind!=='panel')){
     assert.ok(other.x+other.width<=button.x||other.x>=button.x+button.width||other.y+other.height<=button.y||other.y>=button.y+button.height,button.id+' overlaps '+other.id);
    }
   }
   const copy=nodes.find(n=>n.id==='copyRoom')!;
   assert.ok(copy.skin==='table-compact-room'?measureWebText(room.code,10,'sans','600')<=copy.width:measureWebText(copy.text,11,'sans','700')<=copy.width-16);
   assert.deepEqual(anchors(nodes),before);
  }
 }
});

test('no room voice entry in practice, disabled clients or 11–12 player tables',()=>{
 for(const count of [5,10,11,12]){
  const {room,user}=parityFixture('game',count);
  const model=gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false});
  const entry=()=>layoutWebScreen(model,{width:390,height:844,top:88,bottom:34}).nodes.some(n=>n.id.startsWith('voice:'));
  assert.equal(entry(),false);
  model.web!.voice={joined:false,connecting:false,muted:true,deafened:false,members:0,speakers:0};
  assert.equal(entry(),count<=10);
  model.web!.practice=true;
  assert.equal(entry(),false);
 }
});

test('waiting room voice rows do not overlap settings or waiting ribbon',()=>{
 const {room,user}=parityFixture();room.game=undefined as any;
 for(const joined of [false,true]){
 const model=lobbyScreen(room,user);model.web!.voice={joined,connecting:false,muted:true,deafened:false,members:2,speakers:0};
 const {nodes}=layoutWebScreen(model,{width:390,height:844,top:88,bottom:34});
 const settings=nodes.find(n=>n.id==='settings')!,ribbon=nodes.find(n=>n.id==='ribbon')!;
 for(const n of nodes.filter(n=>n.id.startsWith('voice:')||n.id==='voice-members')){
 if(n.y<ribbon.y){assert.ok(n.y>=settings.y+settings.height);assert.ok(n.y+n.height<=ribbon.y);}
 }
 }
});

test('waiting room has exactly one voice entry and no duplicate microphone control',()=>{
 const {room,user}=parityFixture();room.game=undefined as any;
 for(const joined of [false,true])for(const width of [320,390,430]){
 const model=lobbyScreen(room,user);model.web!.voice={joined,connecting:false,muted:false,deafened:false,members:2,speakers:1};
 const {nodes}=layoutWebScreen(model,{width,height:844,top:88,bottom:34});
 assert.equal(nodes.filter(n=>n.id===(joined?'voice:microphone':'voice:join')).length,1);
 if(!joined)assert.equal(nodes.find(n=>n.id==='voice:join')!.text,'加入语音并开麦');
 }
});

test('waiting and active game seats display per-player speech instead of a shared count',()=>{
 const {room,user}=parityFixture();
 for(const waiting of [true,false]){
 const active=waiting?{...room,game:undefined}:room,model=waiting?lobbyScreen(active as any,user):gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false});
 const other=room.members.find(m=>m.id!==user.id)!;
 model.web!.voice={joined:true,connecting:false,muted:true,deafened:false,members:2,speakers:1,players:{[user.id]:'live',[other.id]:'speaking'}};
 const {nodes}=layoutWebScreen(model,{width:390,height:844,top:88,bottom:34});
 assert.equal(nodes.find(n=>n.id===(waiting?'member:':'player:')+user.id)!.micState,'muted');
 assert.equal(nodes.find(n=>n.id===(waiting?'member:':'player:')+other.id)!.micState,'speaking');
 assert.ok(nodes.filter(n=>n.micState==='speaking').length===1);
 }
});
