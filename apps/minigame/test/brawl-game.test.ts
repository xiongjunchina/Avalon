import assert from 'node:assert/strict';
import test from 'node:test';
import { BRAWL_ROLE_REGISTRY } from '@avalon/game-core';
import { defaultBrawlSettings, type RoomView, type User } from '@avalon/contracts';
import { gameAction, gameScreen, handleGameOverlay, syncGameUi, type GameUiState } from '../src/screens/game.js';
import * as gameHelpers from '../src/screens/game.js';

const players = Array.from({length: 5}, (_, i) => ({id:'p'+(i+1), seat:i+1, nickname:'仙友'+(i+1), avatar:'leaf'} as User & {seat:number}));
const user = players[0]!;
function room(): RoomView {
  const role = BRAWL_ROLE_REGISTRY.erlang_shen!;
  return {id:'room',phase:'playing',acceptingNewMembers:false,version:9, settings:{...defaultBrawlSettings, autoRevealRoleEnabled:true}, members:[], code:'123456',hostId:user.id,
    game:{id:'game',rulesetVersion:'brawl-v2',captainOrder:players.map(p=>p.id),phase:'proposing',players, mission:2, missionSizes:[2,3,2,3,3], captainId:user.id, rounds:[], rejectionCount:2, failuresRequired:1, progress:{confirmed:5, teamVotes:0, missionVotes:0},
      brawl:{enabled:true, events:[],wager:{redeemedCount:0}},
      self:{role:'loyal',team:'blue',evilIds:[],merlinCandidates:[], confirmed:true,teamVoted:false,missionVoted:false,canDecideEarly:false},
      selfBrawl:{roleId:role.id,roleName:role.name,roleTitle:role.title,camp:role.camp,artPrefix:role.artPrefix, skill:BRAWL_ROLE_REGISTRY.rulai_fozu!.skill,bonusRoleName:'如来佛祖',skillUsed:false,skillAvailable:false,
        peekedRoles:[{roleId:'baiyan_mojun',roleName:'百眼魔君',camp:'red'}],generalFeedback:'仅本人的技能回执',
        skillControl:{visible:true,canCast:true,requiresTarget:true,targetOptions:[{playerId:'p2',seat:2,nickname:'仙友2',disabled:true},{playerId:'p3',seat:3,nickname:'仙友3',disabled:false}]}}}
  };
}
const closed = ():GameUiState=>({privateRoleVisible:false,ballotVisible:false});

test('brawl identity stays manual when auto reveal is disabled; every public underlay excludes both private views',()=>{
  const r=room(),ui=closed(),game=r.game!;
  r.settings.autoRevealRoleEnabled=false;
  game.phase='role_reveal';syncGameUi(ui,r,true,user.id);
  assert.equal(ui.privateRoleVisible,false);
  assert.doesNotMatch(JSON.stringify(gameScreen(r,user,ui)),/仅本人的技能回执|selfBrawl|百眼魔君/);
  handleGameOverlay(ui,r,'role',user.id);
  const screen=gameScreen(r,user,ui);
  assert.match(JSON.stringify(screen.rows),/百眼魔君/);
  assert.doesNotMatch(JSON.stringify(screen.web?.underlay),/仅本人的技能回执|selfBrawl|百眼魔君|evilIds/);
  handleGameOverlay(ui,r,'treasures',user.id);
  assert.doesNotMatch(JSON.stringify(gameScreen(r,user,ui).web?.underlay),/仅本人的技能回执|selfBrawl|百眼魔君|evilIds/);
});

test('brawl opening honors the room auto reveal option without exposing its underlay',()=>{
  const r=room(),ui=closed();r.game!.phase='role_reveal';r.settings.autoRevealRoleEnabled=true;
  syncGameUi(ui,r,true,user.id);
  assert.equal(ui.privateRoleVisible,true);
  assert.equal(ui.overlay,'identity');
  const screen=gameScreen(r,user,ui);
  assert.doesNotMatch(JSON.stringify(screen.web?.underlay),/仅本人的技能回执|selfBrawl|百眼魔君|evilIds/);
});

test('skill and inspection selections are independent, obey current authority and carry the room version',()=>{
  const r=room(),ui=closed();
  const cmd=(id:string)=>gameAction(r,user,id,ui);
  assert.equal(cmd('brawl:useSkill'),undefined);
  handleGameOverlay(ui,r,'role',user.id);
  handleGameOverlay(ui,r,'brawlTarget:skill:p2',user.id);
  assert.equal(cmd('brawl:useSkill'),undefined);
  handleGameOverlay(ui,r,'brawlTarget:skill:p3',user.id);
  const skill=cmd('brawl:useSkill');
  assert.equal(skill?.expectedVersion,9);
  assert.deepEqual(skill?.payload,{action:'useSkill',skillId:'wuxingshan_zhang',targetPlayerId:'p3'});
  const self=r.game!.selfBrawl!;
  self.skillControl!.canCast=false;assert.equal(cmd('brawl:useSkill'),undefined);
  self.skillControl!.canCast=true;self.skillControl!.visible=false;assert.equal(cmd('brawl:useSkill'),undefined);
  self.canWagerInspect=true;
  handleGameOverlay(ui,r,'brawlTarget:wager:p1',user.id);assert.equal(cmd('brawl:wagerInspect'),undefined);
  handleGameOverlay(ui,r,'brawlTarget:wager:p4',user.id);
  assert.deepEqual(cmd('brawl:wagerInspect')?.payload,{action:'wagerInspect',targetPlayerId:'p4'});
  handleGameOverlay(ui,r,'overlayClose',user.id);assert.equal(cmd('brawl:wagerInspect'),undefined);
});

test('team size, public bans, team locking and military wager use engine rules',()=>{
  const r=room(),game=r.game!,ui=closed(),b=game.brawl!;
  b.extraSeatLimit=1;b.imprisonedTargetId='p5';
  assert.equal(gameHelpers.gameTeamSize(game),4);
  assert.equal(gameHelpers.canSelectGamePlayer(game,user.id,'p5'),false);
  assert.equal(gameHelpers.canSelectGamePlayer(game,'p4',user.id),false);
  ui.selectedIds=['p1','p2','p3','p4'];handleGameOverlay(ui,r,'brawl:wager:toggle',user.id);
  assert.equal((gameAction(r,user,'propose',ui)?.payload as {militaryWager?:boolean})?.militaryWager,true);
  b.ordeals={enabled:true,deck:[],currentOrdealId:'selfless_captain'};
  assert.equal(gameHelpers.canSelectGamePlayer(game,user.id,user.id),false);
  assert.equal(gameAction(r,user,'propose',ui),undefined);
  game.phase='discussion';game.rounds=[{number:1,mission:2,captainId:user.id,team:['p2','p3'],direction:'clockwise'}];b.ordeals.lastSwap={roundNumber:1} as NonNullable<typeof b.ordeals.lastSwap>;
  assert.equal(gameHelpers.canSelectGamePlayer(game,user.id,'p2'),false);
  assert.equal(gameAction(r,user,'draft',{selectedIds:[]}),undefined);
});

test('masked rounds do not report fabricated success or failure counts',()=>{
  const r=room(),g=r.game!;
  g.rounds=[{number:1,mission:1,team:['p1','p2'],direction:'clockwise',captainId:'p1',result:{successes:0,failures:0,passed:false,masked:true}}];
  for(const overlay of [undefined,'history','report'] as const) {
    const model=gameScreen(r,user,{...closed(),overlay,reportMission:1});
    assert.doesNotMatch(JSON.stringify(model.rows),/0张失败牌|成功牌0|失败牌0/);
    assert.match(JSON.stringify(model.rows),/迷雾|隐藏/);
  }
});

test('private document renders true portrait, every receipt and target availability with reachable controls',async()=>{
  const {layoutDocument}=await import('../src/ui/web-document-layout.js');
  const {hitTest}=await import('../src/ui/layout.js');
  const r=room(),b=r.game!.selfBrawl!;
  Object.assign(b,{guanyinGanluResult:{targetSeat:2,targetNickname:'仙友2',success:false},wagerInspectResult:{targetSeat:3,targetNickname:'仙友3',team:'blue'},dapengExcludedPlayerId:'p4',shituoExcludedPlayerId:'p5',zhaoyaoResult:false,phantomVisionActive:true});
  r.game!.self!.merlinCandidates=['p2','p3'];
  for(const key of ['putiDianhuaNotice','guanyinNotice','tieshanSecret','huangfengSecret','huangmeiNotice','baiguLijianStatus','baiyanDuchaStatus','jinjiaoNotice','yutuNotice'] as const)b[key]='私密'+key;
  const ui=closed();handleGameOverlay(ui,r,'role',user.id);handleGameOverlay(ui,r,'brawlTarget:skill:p3',user.id);
  const model=gameScreen(r,user,ui), v={width:320,height:568,top:24,bottom:18};
  const layout=layoutDocument(model,v),copy=layout.nodes.map(n=>n.text).join('|');
  for(const value of ['真假大圣','百眼魔君','仅本人的技能回执','军令状查验','副法宝','净瓶甘露','大鹏','狮驼','画皮惑眼','私密putiDianhuaNotice','私密guanyinNotice','私密tieshanSecret','私密huangfengSecret','私密huangmeiNotice','私密baiguLijianStatus','私密baiyanDuchaStatus','私密jinjiaoNotice','私密yutuNotice'])assert.ok(copy.includes(value),value);
  assert.ok(layout.nodes.some(n=>n.image==='roles/'+b.artPrefix+'-160.webp'));
  assert.equal(layout.nodes.find(n=>n.id==='brawlTarget:skill:p2')?.disabled,true);
  const cast=layout.nodes.find(n=>n.id==='brawl:useSkill')!;
  const scroll=Math.max(0,cast.y-layout.contentTop-12);
  const visible=layoutDocument({...model,scroll},v),node=visible.nodes.find(n=>n.id===cast.id)!;
  assert.equal(node.disabled,false);
  assert.equal(hitTest(visible.nodes.filter(n=>n.kind==='button'&&!n.disabled),node.x+node.width/2,node.y+node.height/2)?.id,cast.id);
});

test('a staked team without its captain explains the rejection and exposes no bogus action',()=>{
  const r=room(),ui={...closed(),stakeWager:true,selectedIds:['p2','p3','p4']};
  assert.equal(gameAction(r,user,'propose',ui),undefined);
  assert.ok(gameScreen(r,user,ui).rows.some(row=>row.id==='brawl-public:wagerCaptain'));
});

test('refreshing authority drops obsolete targets, and switching seats closes the previous private view',()=>{
  const r=room(),ui=closed();
  syncGameUi(ui,r,true,user.id);handleGameOverlay(ui,r,'role',user.id);
  handleGameOverlay(ui,r,'brawlTarget:skill:p3',user.id);
  assert.equal(ui.brawlSkillTargetId,'p3');
  r.game!.selfBrawl!.skillControl!.targetOptions![1]!.disabled=true;
  syncGameUi(ui,r,true,user.id);assert.equal(ui.brawlSkillTargetId,undefined);
  syncGameUi(ui,r,true,'p2');assert.equal(ui.privateRoleVisible,false);
});

test('hiding and resuming clears secret choices and targets while the real mission board stays usable',async()=>{
  const {layoutWebScreen}=await import('../src/ui/web-layout.js');
  const {hideSensitiveView}=await import('../src/ui/layout.js');
  const r=room(),g=r.game!,ui=closed();
  g.phase='mission';g.self!.team='red';
  g.rounds=[{number:1,mission:2,team:['p1','p3'],direction:'clockwise',captainId:user.id}];
  syncGameUi(ui,r,true,user.id);
  handleGameOverlay(ui,r,'mission-choice:fail',user.id);
  const nodes=()=>layoutWebScreen(gameScreen(r,user,ui),{width:393,height:844,top:24,bottom:24}).nodes;
  assert.equal(nodes().find(n=>n.id==='mission-choice:fail')?.selected,true);
  Object.assign(ui,{voteChoice:false,warning:'上一张失败牌',targetId:'p3',brawlSkillTargetId:'p4',brawlWagerTargetId:'p5'});
  hideSensitiveView(ui);
  hideSensitiveView(ui);
  assert.equal(ui.missionChoice,undefined);
  assert.equal(ui.voteChoice,undefined);
  assert.equal(ui.warning,undefined);
  assert.equal(ui.targetId,undefined);
  assert.equal(ui.brawlSkillTargetId,undefined);
  assert.equal(ui.brawlWagerTargetId,undefined);
  assert.equal(nodes().find(n=>n.id==='mission-choice:fail')?.selected,false);
  assert.equal(nodes().find(n=>n.id==='submitMission')?.disabled,true);
  handleGameOverlay(ui,r,'mission-choice:fail',user.id);
  assert.deepEqual(gameAction(r,user,'submitMission',ui)?.payload,{success:false});
});

test('private and public overlay backgrounds carry no draft card, role-specific rows or inferred alignment',()=>{
  const r=room(),g=r.game!,ui=closed();
  g.phase='mission';g.self!.team='red';g.rounds=[{number:1,mission:2,team:['p1','p2'],direction:'clockwise',captainId:user.id}];
  handleGameOverlay(ui,r,'mission-choice:fail',user.id);ui.warning='未公开的操作提示';
  for(const mode of ['brawl','classic']){
    if(mode==='classic'){g.brawl=undefined;g.selfBrawl=undefined;}
    for(const overlay of ['identity','treasures','history','more'] as const){
      const background=gameScreen(r,user,{...ui,privateRoleVisible:overlay==='identity'||overlay==='treasures',overlay,overlayReturn:'identity'}).web?.underlay;
      assert.doesNotMatch(JSON.stringify(background),/未公开的操作提示|确认提交【任务失败】|missionFail|evilIds|selfBrawl|ownTeam/);
      assert.equal(background?.web?.missionChoice,undefined);
      assert.equal(background?.web?.document,undefined);
    }
    const redRows=gameScreen(r,user,closed()).rows.map(row=>row.id);
    g.self!.team='blue';
    assert.deepEqual(gameScreen(r,user,closed()).rows.map(row=>row.id),redRows);
    g.self!.team='red';
  }
});

test('assassination rejects both privately excluded seats when tapped and when submitting a stale target',()=>{
  const r=room(),g=r.game!,ui=closed();
  g.phase='assassination';g.self!.role='assassin';
  g.selfBrawl!.dapengExcludedPlayerId='p2';g.selfBrawl!.shituoExcludedPlayerId='p3';
  for(const targetId of ['p2','p3']){
    ui.targetId='p4';
    assert.equal(gameAction(r,user,'assassinate',{...ui,targetId}),undefined);
    assert.equal(handleGameOverlay(ui,r,'player:'+targetId,user.id),true);
    assert.equal(ui.targetId,undefined);
    assert.equal(gameAction(r,user,'assassinate',ui),undefined);
    assert.doesNotMatch(JSON.stringify(gameScreen(r,user,ui)),/大鹏|狮驼|ExcludedPlayerId/);
  }
  handleGameOverlay(ui,r,'player:p5',user.id);
  assert.equal(ui.targetId,'p5');
  assert.deepEqual(gameAction(r,user,'assassinate',ui)?.payload,{targetId:'p5'});
});

test('Longma adds an optional seat and only the current sworn proposal binds its captain', () => {
  const r=room(), game=r.game!, b=game.brawl!;
  b.extraSeatLimit=1;
  b.wager={redeemedCount:0,activeCaptainId:user.id,activeRoundNumber:1};
  const propose=(...selectedIds:string[])=>gameAction(r,user,'propose',{selectedIds});
  assert.equal(propose('p2','p3'),undefined);
  assert.equal(propose('p2','p3','p4')?.type,'proposeTeam');
  assert.equal(propose('p2','p3','p4','p5')?.type,'proposeTeam');
  game.phase='discussion';
  game.rounds=[{number:1,mission:2,captainId:user.id,team:['p1','p2','p3'],militaryWager:true,direction:'clockwise'}];
  const drop=()=>gameAction(r,user,'draft',{selectedIds:['p2','p3','p4']});
  assert.equal(drop(),undefined);
  assert.equal(gameAction(r,user,'startTeamVote')?.type,'startTeamVote');
  b.imprisonedTargetId=user.id;
  assert.equal(drop()?.type,'updateTeamDraft');
  assert.equal(gameAction(r,user,'startTeamVote'),undefined);
});
