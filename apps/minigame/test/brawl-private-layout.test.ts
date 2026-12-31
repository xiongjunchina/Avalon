import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultBrawlSettings } from '@avalon/contracts';
import { guideScreen } from '../src/screens/guide.js';
import { layoutDocument } from '../src/ui/web-document-layout.js';
import type { ScreenModel } from '../src/ui/widgets.js';
import { hitTest } from '../src/ui/layout.js';
const v={width:320,height:568,top:24,bottom:18};
test('creation setup renders selectable brawl mode, rules and correct random lineup on a small phone',()=>{
  const model:ScreenModel={title:'开坛',rows:[],web:{page:'setup',document:{kind:'settings',activeTab:'setup',settings:defaultBrawlSettings}}};
  const initial=layoutDocument(model,v).nodes;
  assert.ok(!initial.some(n=>n.id==='setupDetailsToggle'));
  assert.ok(initial.some(n=>n.id==='brawlOrdealsEnabled'));
  const {nodes}=layoutDocument(model,v);
  const b=nodes.find(n=>n.id==='gameMode:brawl');
  assert.ok(b?.selected);
  assert.equal(hitTest([b],b.x+b.width/2,b.y+b.height/2)?.id,'gameMode:brawl');
  assert.ok(nodes.some(n=>n.id==='brawlOrdealsEnabled'));
  assert.ok(!nodes.some(n=>n.id==='brawlPhantomVisionEnabled'||n.id==='rolePreferenceEnabled'));
  assert.ok(nodes.some(n=>n.id==='setupTab:roster'));
  model.web!.document!.setupTab='roster';
  const roster=layoutDocument(model,v).nodes;
  assert.equal(roster.find(n=>n.id==='setupPending:blue')?.text,'待分配');
  assert.match(roster.find(n=>n.id==='setup-roster-note')!.text,/随机分配/);
  assert.ok(!roster.some(n=>n.id==='setupRole:loyal'));
});

test('completed replay shows real roles and bonus alongside opening, round, and assassination actions',()=>{
  const timeline=['game_start','team_voting','assassination'].map((phase,i)=>({id:'event'+i,roundNumber:i,mission:i,phase,actorId:'p',actorSeat:1,actorNickname:'甲',roleId:i===1?'rulai_fozu':'erlang_shen',roleName:i===1?'如来佛祖':'二郎神',skillName:i===1?'五行山掌':'天眼',detail:'回放细节'+i,outcome:'info'}));
  const replay={id:'game',settings:defaultBrawlSettings,playerCount:5,players:[{id:'p',nickname:'甲',seat:1}],roles:{p:'loyal'},self:{seat:1,team:'blue',role:'loyal'},brawlRoles:{p:'erlang_shen'},brawlBonusRoles:{p:'rulai_fozu'},rounds:[],inspections:[],earlyWindows:[],result:{winner:'blue',reason:'merlin_survived'},brawlReplayTimeline:timeline} as unknown as import('@avalon/contracts').Replay;
  const model:ScreenModel={title:'复盘',rows:[],web:{page:'sheet',document:{kind:'replay',expanded:['identities'],replay}}};
  const nodes=layoutDocument(model,v).nodes;
  assert.match(nodes.find(n=>n.id==='replay-player:p')?.text??'',/二郎神/);
  assert.match(nodes.find(n=>n.id==='replay-skills:p')?.text??'',/本命技能：天眼照虚\n旧局副法宝：五行山掌（源自如来佛祖）/);
  assert.match(nodes.find(n=>n.id==='brawl-timeline:event1')!.text,/甲 · 二郎神 · 五行山掌（源自如来佛祖）/);
  for(const action of timeline)assert.ok(nodes.some(n=>n.text.includes(action.detail)));
});

test('replay restores the actual cards in a completed fog round, while the live report stays masked',()=>{
  const players=[{id:'p1',nickname:'甲',seat:1},{id:'p2',nickname:'乙',seat:2}];
  const result={passed:true,successes:1,failures:1,cards:{p1:true,p2:false},masked:true};
  const rounds=[{number:1,mission:1,team:['p1','p2'],captainId:'p1',direction:'clockwise',result}];
  const replay={id:'game',settings:defaultBrawlSettings,playerCount:5,players,roles:{p1:'merlin',p2:'assassin'},self:{seat:1,team:'blue',role:'merlin'},rounds,inspections:[],earlyWindows:[],result:{winner:'blue',reason:'merlin_survived'}} as unknown as import('@avalon/contracts').Replay;
  const model:ScreenModel={title:'复盘',rows:[],web:{page:'sheet',document:{kind:'replay',replay}}};
  const replayNodes=layoutDocument(model,v).nodes;
  assert.match(replayNodes.find(n=>n.id==='round-result:1')?.text??'',/成功×1.*失败×1/);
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
      assert.ok(cast.fixed);assert.ok(cast.y+cast.height<=viewport.height-viewport.bottom);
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

test('private brawl identity retains usage limits tactics and the real role art without a classic fallback',async()=>{
  const {createGame,projectGame,BRAWL_ROLE_REGISTRY}=await import('@avalon/game-core');
  const {gameScreen,handleGameOverlay}=await import('../src/screens/game.js');
  const players=Array.from({length:9},(_,i)=>({id:'p'+(i+1),seat:i+1,nickname:'仙友'+(i+1),online:true,ready:true}));
  const user=players[0]!,settings={...defaultBrawlSettings,playerCount:9};
  for(const roleId of ['rulai_fozu','sun_wukong']){
    const state=createGame('private-role-'+roleId,players,settings,items=>[...items],{randomBelow:()=>0n});state.phase='proposing';
    const role=BRAWL_ROLE_REGISTRY[roleId]!;state.roles[user.id]=roleId==='sun_wukong'?'merlin':'loyal';Object.assign(state.brawl!.playerStates![user.id],{roleId,camp:role.camp,skillUsed:false});
    const room:import('@avalon/contracts').RoomView={id:'room',code:'123456',version:1,hostId:user.id,phase:'playing',acceptingNewMembers:false,settings,members:players,game:projectGame(state,user.id)};
    const ui:import('../src/screens/game.js').GameUiState={overlay:'identity',privateRoleVisible:true,ballotVisible:false};
    const layout=layoutDocument(gameScreen(room,user,ui),{width:393,height:844,top:88,bottom:34});
    assert.match(layout.nodes.find(n=>n.id==='brawl-skill-usage')?.text??'',role.skill.actionType==='passive'?/常驻被动/:/整局限用 1 次/);
    assert.ok(layout.nodes.find(n=>n.id==='identity-tip-badge')?.text.includes('心法'));
    assert.ok((layout.nodes.find(n=>n.id==='brawl-role-tactics')?.text.length??0)>0);
    const art=layout.nodes.find(n=>n.id==='identityArt')!,cast=layout.nodes.find(n=>n.id==='brawl:useSkill');
    assert.equal(art.skin,'identity-card');if(cast){assert.ok(cast.fixed&&cast.y+cast.height<=810);}
    assert.equal(handleGameOverlay(ui,room,'identityArt'),true);
    const model=gameScreen(room,user,ui),artNodes=layoutDocument(model,{width:393,height:844,top:88,bottom:34}).nodes;
    assert.equal(model.web?.document?.brawlRoleId,roleId);
    assert.equal(artNodes.find(n=>n.id==='role-large')?.image,'roles/'+role.artPrefix+'-640.webp');
    assert.ok(!artNodes.some(n=>n.id==='guideArtPrev'||n.id==='guideArtNext'));
    handleGameOverlay(ui,room,'overlayClose');assert.equal(ui.overlay,'identity');
  }
});

test('twelve-seat private spell and art actions stay fixed below an independently scrolling body',async()=>{
  const {createGame,projectGame}=await import('@avalon/game-core');const {gameScreen}=await import('../src/screens/game.js');
  const players=Array.from({length:12},(_,i)=>({id:'p'+(i+1),seat:i+1,nickname:'名字很长的仙友'+(i+1),online:true,ready:true}));
  const user=players[0]!,settings={...defaultBrawlSettings,playerCount:12},state=createGame('private-twelve',players,settings,items=>[...items],{randomBelow:()=>0n});state.phase='proposing';state.roles[user.id]='loyal';Object.assign(state.brawl!.playerStates![user.id],{roleId:'rulai_fozu',camp:'blue',skillUsed:false});
  const room:import('@avalon/contracts').RoomView={id:'room',code:'123456',version:1,hostId:user.id,phase:'playing',acceptingNewMembers:false,settings,members:players,game:projectGame(state,user.id)};
  for(const [width,height] of [[320,568],[393,844]])for(const overlay of ['identity','treasures'] as const){
    const model=gameScreen(room,user,{overlay,privateRoleVisible:true,ballotVisible:false,brawlSkillTargetId:players[1]!.id}),viewport={width:width!,height:height!,top:88,bottom:34},first=layoutDocument(model,viewport),last=layoutDocument({...model,scroll:first.maxScroll},viewport);
    assert.ok(first.maxScroll>0);
    for(const layout of [first,last]){
      assert.equal(layout.nodes.find(n=>n.id==='identityArt')?.skin,'identity-card');
      for(const id of ['brawl:useSkill','overlayClose']){const buttons=layout.nodes.filter(n=>n.id===id&&n.kind==='button'&&(id==='brawl:useSkill'||n.y>=layout.contentBottom));assert.equal(buttons.length,1);const button=buttons[0]!;assert.ok(button.fixed);assert.ok(button.y>=layout.contentBottom+6&&button.y+button.height<=viewport.height-viewport.bottom);assert.equal(button.y,first.nodes.find(n=>n.id===id&&n.y>=layout.contentBottom)!.y);assert.equal(hitTest(layout.nodes.filter(n=>n.kind==='button'&&!n.disabled),button.x+button.width/2,button.y+button.height/2)?.id,id);}
      assert.ok(layout.nodes.filter(n=>n.id.startsWith('brawlTarget:')).every(n=>n.clipBottom===layout.contentBottom));
    }
  }
});

test('role list and details share the availability header without repeating it in tactics',()=>{
  for(const [id,brawl,availability] of [
    ['guinevere',false,'9人起必出'],['mordred',false,'8人起必出'],
    ['guanyin_pusa',true,'9人起必出'],['huangmei_laoguai',true,'9人起必出'],['erlang_shen',true,'7人起可抽'],
  ] as const){
    const list=layoutDocument(guideScreen(undefined,'roles',false,false,0,brawl),v).nodes;
    const heading=list.find(n=>n.id===(brawl?'guide-role:brawl:':'guide-role:')+id)!;
    if(brawl)assert.equal(heading.guideHeading!.badges.filter(b=>b.text===availability).length,1,id);
    else assert.ok(heading.text.includes(availability),id);
    const tactics=list.find(n=>n.id===(brawl?'guide-role-tip:'+id:'guide:'+id+':tip'))!;
    assert.doesNotMatch(tactics.text,/人.*必出|人及以上可抽/);
    const detail=layoutDocument(guideScreen((brawl?'brawl:':'')+id,'roles'),v).nodes;
    assert.equal(detail.filter(n=>n.text.includes(availability)).length,1,id);
  }
});

test('small brawl rooms expose their restricted roster and four-card ordeal deck before starting',()=>{
  for(const playerCount of [5,6,7]){
    const model:ScreenModel={title:'开坛',rows:[],web:{page:'setup',document:{kind:'settings',activeTab:'setup',settings:{...defaultBrawlSettings,playerCount,brawlOrdealsEnabled:true}}}};
    const note=layoutDocument(model,v).nodes.find(n=>n.id==='brawl-rejections')!.text;
    assert.equal(note.includes('第五难无奇劫'),playerCount<=6);
    assert.equal(note.includes('不抽狮驼死战'),playerCount<=6);
    model.web!.document!.setupTab='roster';
    const roster=layoutDocument(model,v).nodes;
    assert.equal(roster.find(n=>n.id==='setup-roster-note')!.text.includes('不抽二郎神'),playerCount<=6);
    assert.ok(!roster.some(n=>n.text.includes('副法宝')));
  }
  const rules=guideScreen(undefined,'rules',false,false,0,true).rows;
  assert.match(rules.find(n=>n.id==='guide:ordeals')!.text,/第五难无奇劫.*不抽狮驼死战/);
  assert.match(rules.find(n=>n.id==='guide:role')!.text,/本命技能/);
  assert.doesNotMatch(guideScreen(undefined,'config',false,false,0,true).rows.map(n=>n.text).join(' '),/副法宝|附带/);
});
