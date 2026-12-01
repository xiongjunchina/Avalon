import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultBrawlSettings } from '@avalon/contracts';
import { layoutDocument } from '../src/ui/web-document-layout.js';
import type { ScreenModel } from '../src/ui/widgets.js';
import { hitTest } from '../src/ui/layout.js';
const v={width:320,height:568,top:24,bottom:18};
test('creation setup renders selectable brawl mode, rules and correct random lineup on a small phone',()=>{
  const model:ScreenModel={title:'开坛',rows:[],web:{page:'setup',document:{kind:'settings',activeTab:'setup',settings:defaultBrawlSettings}}};
  const {nodes}=layoutDocument(model,v);
  const b=nodes.find(n=>n.id==='gameMode:brawl');
  assert.ok(b?.selected);
  assert.equal(hitTest([b],b.x+b.width/2,b.y+b.height/2)?.id,'gameMode:brawl');
  assert.ok(nodes.some(n=>n.id==='brawlOrdealsEnabled'));
  assert.ok(nodes.some(n=>n.id==='brawlPhantomVisionEnabled'));
  assert.match(nodes.map(n=>n.text).join('|'),/盲盒/);
  assert.ok(!nodes.some(n=>n.id==='setupRole:loyal'));
});

test('completed replay shows real roles and bonus alongside opening, round, and assassination actions',()=>{
  const timeline=['game_start','team_voting','assassination'].map((phase,i)=>({id:'event'+i,roundNumber:i,mission:i,phase,actorId:'p',actorSeat:1,actorNickname:'甲',roleName:'二郎神',skillName:'天眼',detail:'回放细节'+i,outcome:'info'}));
  const replay={id:'game',settings:defaultBrawlSettings,playerCount:5,players:[{id:'p',nickname:'甲',seat:1}],roles:{p:'loyal'},self:{seat:1,team:'blue',role:'loyal'},brawlRoles:{p:'erlang_shen'},brawlBonusRoles:{p:'rulai_fozu'},rounds:[],inspections:[],earlyWindows:[],result:{winner:'blue',reason:'merlin_survived'},brawlReplayTimeline:timeline} as unknown as import('@avalon/contracts').Replay;
  const model:ScreenModel={title:'复盘',rows:[],web:{page:'sheet',document:{kind:'replay',expanded:['identities'],replay}}};
  const nodes=layoutDocument(model,v).nodes;
  assert.match(nodes.find(n=>n.id==='replay-player:p')?.detail??'',/二郎.*如来/);
  for(const action of timeline)assert.ok(nodes.some(n=>n.text.includes(action.detail)));
});

test('replay restores the actual cards in a completed fog round, while the live report stays masked',()=>{
  const players=[{id:'p1',nickname:'甲',seat:1},{id:'p2',nickname:'乙',seat:2}];
  const result={passed:true,successes:1,failures:1,cards:{p1:true,p2:false},masked:true};
  const rounds=[{number:1,mission:1,team:['p1','p2'],captainId:'p1',direction:'clockwise',result}];
  const replay={id:'game',settings:defaultBrawlSettings,playerCount:5,players,roles:{p1:'merlin',p2:'assassin'},self:{seat:1,team:'blue',role:'merlin'},rounds,inspections:[],earlyWindows:[],result:{winner:'blue',reason:'merlin_survived'}} as unknown as import('@avalon/contracts').Replay;
  const model:ScreenModel={title:'复盘',rows:[],web:{page:'sheet',document:{kind:'replay',replay}}};
  const replayNodes=layoutDocument(model,v).nodes;
  assert.equal(replayNodes.find(n=>n.id==='round-result-count:1')?.text,'1|1');
  assert.equal(replayNodes.find(n=>n.id==='task-card:1:p2')?.detail,'作祟');
  const live:ScreenModel={title:'战报',rows:[],web:{page:'sheet',backId:'overlayClose',document:{kind:'report',modal:true,reportMission:1,game:{phase:'proposing',rounds,players,mission:2} as unknown as import('@avalon/contracts').GameView}}};
  const nodes=layoutDocument(live,v).nodes;
  assert.ok(nodes.some(n=>n.id==='report-masked'));
  assert.ok(!nodes.some(n=>n.id==='report-fail-total'));
});

test('nine-seat skill and inspection targets share compact rows, preserve full labels and keep the spell in view',async()=>{
  const {createGame,projectGame}=await import('@avalon/game-core');
  const {gameScreen}=await import('../src/screens/game.js');
  const players=Array.from({length:9},(_,i)=>({id:'p'+(i+1),seat:i+1,nickname:'仙友'+(i+1),online:true,ready:true}));
  const user=players[0]!,settings={...defaultBrawlSettings,playerCount:9};
  const state=createGame('layout-nine',players,settings,items=>[...items],{randomBelow:()=>0n});
  state.phase='proposing';state.mission=2;state.roles[user.id]='loyal';
  Object.assign(state.brawl!.playerStates![user.id],{roleId:'rulai_fozu',camp:'blue',skillUsed:false});
  state.brawl!.wager={redeemedCount:1,pendingInspectorId:user.id};
  const game=projectGame(state,user.id);
  const room:import('@avalon/contracts').RoomView={id:'room',code:'123456',version:1,hostId:user.id,phase:'playing',acceptingNewMembers:false,settings,members:players,game};
  const opts=game.selfBrawl!.skillControl!.targetOptions!;
  assert.equal(opts.length,9);
  for(const width of [393,320]){
    if(width===320)opts[0]!.nickname='名字很长的东海仙友';
    const viewport={width,height:width===393?844:568,top:24,bottom:24};
    for(const overlay of ['identity','treasures'] as const){
      const model=gameScreen(room,user,{overlay,privateRoleVisible:true,ballotVisible:false,brawlSkillTargetId:opts[1]!.playerId});
      const layout=layoutDocument(model,viewport),cast=layout.nodes.find(n=>n.id==='brawl:useSkill')!;
      if(width===393)assert.ok(cast.y+cast.height<=layout.contentBottom,overlay+' cast bottom '+(cast.y+cast.height)+' exceeds '+layout.contentBottom);
      for(const kind of ['skill','wager']){
        const targets=layout.nodes.filter(n=>n.id.startsWith('brawlTarget:'+kind+':'));
        const expected=kind==='skill'?opts.map(o=>o.playerId):players.slice(1).map(p=>p.id);
        assert.deepEqual(targets.map(n=>n.id.split(':')[2]),expected);
        for(const [i,target] of targets.entries()){
          assert.ok(target.width>110 && target.height>=36);
          if(i%2===1){
            const prev=targets[i-1]!;
            assert.equal(target.y,prev.y);
            assert.ok(target.x>=prev.x+prev.width);
          }
        }
      }
      const disabled=layout.nodes.find(n=>n.id==='brawlTarget:skill:'+user.id)!;
      assert.ok(disabled.disabled);
      assert.equal(disabled.lines!.join('').replace(/\s/g,''),disabled.text.replace(/\s/g,''));
      assert.ok(disabled.lines!.length*disabled.lineHeight!<=disabled.height);
      if(width===393){
        assert.equal(hitTest(layout.nodes.filter(n=>n.kind==='button'&&!n.disabled),cast.x+cast.width/2,cast.y+cast.height/2)?.id,'brawl:useSkill');
      }
    }
  }
});
