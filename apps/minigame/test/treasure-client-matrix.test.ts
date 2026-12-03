import test from 'node:test';
import assert from 'node:assert/strict';
import { BRAWL_ROLE_REGISTRY, createGame, projectGame, transition, type GameState } from '@avalon/game-core';
import { defaultSettings, type Role, type RoomView, type User } from '@avalon/contracts';
import { gameAction, gameScreen, handleGameOverlay, syncGameUi, type GameUiState } from '../src/screens/game.js';
import { layoutWebScreen } from '../src/ui/web-layout.js';
import { brawlPublicRows } from '../src/screens/brawl.js';

function classic(role: Role) {
  const players = Array.from({ length: 12 }, (_, i) => ({ id: `p${i + 1}`, seat: i + 1, nickname: `仙友${i + 1}` }));
  const settings = { ...defaultSettings, playerCount: 12, treasuresEnabled: true, guardianPerksEnabled: false };
  const game = createGame('client-treasures', players, settings, a => a, { randomBelow: () => 0n });
  const user = players.find(p => game.roles[p.id] === role)! as User;
  assert.ok(user, role);
  game.phase = 'discussion'; game.mission = 3; game.captainOrder = players.map(p=>p.id); game.captainIndex = 2;
  game.rounds = [{ number: 1, mission: 1, captainId: 'p1', direction: 'clockwise', team: ['p1','p2','p3'], result: { successes: 3, failures: 0, passed: true } },
    { number: 2, mission: 2, captainId: 'p2', direction: 'clockwise', team: ['p1','p2','p3','p4'], result: { successes: 4, failures: 0, passed: true } },
    { number: 3, mission: 3, captainId: 'p3', direction: 'clockwise', team: ['p1','p2','p3','p4','p5'] }];
  const room = (): RoomView => ({ id: 'room', code: '123456', hostId: 'p1', version: 9, phase: 'playing', settings,
    acceptingNewMembers: false, members: players.map(p => ({ ...p, ready: true, online: true })), game: projectGame(game, user.id) });
  return { game, players, user, room };
}

test('native banana fan lets its caster select and eject a particular current teammate', () => {
  const f = classic('oberon'), room = f.room();
  const target = room.game!.rounds.at(-1)!.team.at(-1)!;
  const ui: GameUiState = { privateRoleVisible: true, ballotVisible: false, overlay: 'treasures', targetId: target };
  const model = gameScreen(room, f.user, ui);
  assert.ok(model.rows.some(row => row.id === 'player:' + target), 'fan must expose the live team as selectable targets');
  const command = gameAction(room, f.user, 'treasure:bananaFan', ui);
  assert.deepEqual(command?.payload, { action: 'bananaFan', armed: true, targetId: target });
  let next = transition(f.game, f.user.id, command!, f.players.map(p => p.id));
  next = transition(next, next.rounds.at(-1)!.captainId, { type: 'startTeamVote', payload: {} }, f.players.map(p => p.id));
  for (const player of f.players) next = transition(next, player.id, { type: 'teamVote', payload: { approve: true } }, f.players.map(p => p.id));
  assert.equal(next.phase, 'mission');
  assert.equal(next.rounds.at(-1)!.team.includes(target), false, 'the chosen last member, not fallback first member, must be ejected');
  assert.equal(next.treasuresState!.bananaFan!.used, true);
});

test('native fan selects the current proposal draft instead of a previous mission team',()=>{
  const f=classic('oberon');f.game.phase='proposing';f.game.rounds=f.game.rounds.slice(0,2);
  f.game.draftTeam={playerIds:['p6','p7','p8','p9','p10'],direction:'clockwise'};
  const room=f.room(),ui:GameUiState={privateRoleVisible:true,ballotVisible:false,overlay:'treasures',targetId:'p10'};
  const targets=gameScreen(room,f.user,ui).rows.filter(r=>r.id.startsWith('player:')).map(r=>r.id);
  assert.deepEqual(targets,['player:p6','player:p7','player:p8','player:p9','player:p10']);
  assert.deepEqual(gameAction(room,f.user,'treasure:bananaFan',ui)?.payload,{action:'bananaFan',armed:true,targetId:'p10'});
  assert.equal(gameAction(room,f.user,'treasure:bananaFan',{...ui,targetId:'p1'}),undefined);
});

test('native brawl ban snapshots clear stale and optimistic selections without locking replacement drafts',()=>{
  for(const field of ['imprisonedTargetId','zhizhuBannedTargetId','qingshiTuntianTargetId'] as const){
    const f=classic('loyal'),room=f.room();room.game!.phase='proposing';room.game!.captainId=f.user.id;
    room.game!.brawl={enabled:true,events:[]};room.game!.draftTeam={playerIds:['p2','p3'],direction:'clockwise'};
    const ui:GameUiState={privateRoleVisible:false,ballotVisible:false};syncGameUi(ui,room,false,f.user.id);
    room.game!.brawl![field]='p2';syncGameUi(ui,room,false,f.user.id);
    assert.deepEqual(ui.selectedIds,['p3'],field+' must clear old selected target');
    ui.selectedIds=['p2','p3','p4'];syncGameUi(ui,room,false,f.user.id);
    assert.deepEqual(ui.selectedIds,['p3','p4'],field+' must clear optimistic target without discarding other choices');
    const command=gameAction(room,f.user,'draft',{...ui,selectedIds:['p2','p3','p4']});
    assert.deepEqual(command?.payload,{playerIds:['p3','p4'],direction:'clockwise'},field+' allows replacement');
  }
});

test('native classic controls send core-accepted commands and retain private receipts', () => {
  for (const role of ['percival','guinevere','mordred','loyal'] as const) {
    const f = classic(role);
    if (role === 'mordred') f.game.phase = 'proposing';
    if (role === 'loyal') for (const r of f.game.rounds.slice(0,2)) r.result = { successes: 2, failures: 1, passed: false };
    const room = f.room(), self = room.game!.self!;
    const target = f.players.find(p => p.id !== f.user.id && !self.merlinCandidates.includes(p.id) && p.id !== room.game!.captainId)!;
    const id = { percival:'tinStaff', guinevere:'bambooLots', mordred:'humanBag', loyal:'jinguSeal' }[role];
    const ui: GameUiState = { privateRoleVisible: true, ballotVisible: false, overlay:'treasures', targetId:target.id };
    const cmd = gameAction(room,f.user,'treasure:'+id,ui);
    assert.ok(cmd, `${role} command`);
    const next = transition(f.game,f.user.id,cmd,f.players.map(p=>p.id));
    assert.equal((next.treasuresState as any)[id].used,true, `${role} effect stored`);
    const updated = { ...room, game:projectGame(next,f.user.id) };
    assert.ok(gameScreen(updated,f.user,ui).rows.find(row=>row.id==='treasure:'+id)?.text.match(/已|查验|座|队长/), `${role} receipt visible`);
  }
});

test('native heart bell uses the projected live targets and returns only private advice receipts',()=>{
  const f=classic('minion');f.game.phase='mission';f.game.mission=2;f.game.rounds=f.game.rounds.slice(0,2);delete f.game.rounds[1].result;
  const ally=f.players.find(p=>p.id!==f.user.id&&f.game.roles[p.id]==='assassin')!;
  f.game.rounds.at(-1)!.team=[f.user.id,ally.id,...f.players.filter(p=>p.id!==f.user.id&&p.id!==ally.id).slice(0,2).map(p=>p.id)];
  const room=f.room(),ui:GameUiState={privateRoleVisible:true,ballotVisible:false,overlay:'treasures',targetId:ally.id};
  const command=gameAction(room,f.user,'treasure:heartProtect',ui);assert.ok(command);
  const next=transition(f.game,f.user.id,command,f.players.map(p=>p.id));
  assert.equal(projectGame(next,f.user.id).self!.treasures!.heartBell!.sent!.targetId,ally.id);
  assert.equal(projectGame(next,ally.id).self!.treasures!.incomingHeartBell!.advice,'protect');
  assert.equal(projectGame(next,f.players.find(p=>p.id!==f.user.id&&p.id!==ally.id)!.id).self!.treasures?.incomingHeartBell,undefined);
  assert.deepEqual(next.missionVotes,{},'advice never submits or alters actual mission cards');
});

test('native legacy mirror command is accepted at its private window and resumes the mission',()=>{
  const f=classic('guinevere');f.game.rulesetVersion='standard-no-lancelot-v5';f.game.phase='guanyin_window';
  const room=f.room(),target=room.game!.rounds.at(-1)!.team.find(id=>id!==f.user.id)!;
  const command=gameAction(room,f.user,'treasure:guanyinMirror',{privateRoleVisible:true,ballotVisible:false,overlay:'treasures',targetId:target});assert.ok(command);
  const next=transition(f.game,f.user.id,command,f.players.map(p=>p.id));
  assert.equal(next.phase,'mission');assert.equal(projectGame(next,f.user.id).self!.treasures!.guanyinMirror!.result!.targetId,target);
});

test('native legacy saving hair has a clickable control when the server exposes availability', () => {
  const f=classic('guinevere'), room=f.room(); room.game!.phase='mission';
  room.game!.self!.treasures={enabled:true,savingHair:{used:false,armed:false,available:true}};
  const ui:GameUiState={privateRoleVisible:true,ballotVisible:false,overlay:'treasures'};
  const node=layoutWebScreen(gameScreen(room,f.user,ui),{width:393,height:844,top:44,bottom:34}).nodes.find(n=>n.id==='treasure:savingHair');
  assert.equal(node?.kind,'button');
  const cmd=gameAction(room,f.user,'treasure:savingHair',ui);assert.equal(cmd?.type,'useTreasure');
});

test('native public double-vote status preserves all concurrent actors and deduplicates legacy state',()=>{
  const f=classic('loyal'), room=f.room();room.game!.brawl={enabled:true,events:[],doubleVoteUserId:'p2',doubleVoteUserIds:['p1','p2']};
  const rows=brawlPublicRows(room.game!,f.user.id,{privateRoleVisible:false,ballotVisible:false});
  assert.deepEqual(rows.filter(r=>r.id.startsWith('brawl-public:doubleVote:')).map(r=>r.text),['表决票权加倍 · 1号 仙友1','表决票权加倍 · 2号 仙友2']);
});

for (const role of Object.values(BRAWL_ROLE_REGISTRY)) test(`native 30-role command parity: ${role.id}`, () => {
  const f=classic('loyal'), players=f.players;
  const settings={...f.game.settings,brawlModeEnabled:true,brawlOrdealsEnabled:false};
  const state=createGame('client-brawl-'+role.id,players,settings,a=>a,{randomBelow:()=>0n});
  const actor='p5'; state.phase='discussion';state.mission=2;state.captainOrder=players.map(p=>p.id);state.captainIndex=0;
  state.rounds=[{number:1,mission:2,captainId:'p1',team:['p1','p2','p3','p4'],direction:'clockwise'}];
  state.roles[actor]=role.camp==='blue'?'loyal':'minion';state.brawlRoles![actor]=role.id;
  state.brawl!.playerStates![actor]={userId:actor,seat:5,roleId:role.id,camp:role.camp,skillUsed:false};
  const user=players[4] as User;
  const room:RoomView={...f.room(),settings,game:projectGame(state,actor)};
  const ui:GameUiState={privateRoleVisible:true,ballotVisible:false,overlay:'treasures'};
  const control=room.game!.selfBrawl!.skillControl;
  if(!control?.canCast){assert.equal(gameAction(room,user,'brawl:useSkill',ui),undefined);return;}
  const option=control.targetOptions?.find(o=>!o.disabled);
  if(control.requiresTarget){assert.ok(option,role.id+' legal target');handleGameOverlay(ui,room,'brawlTarget:skill:'+option.playerId,actor);}
  const cmd=gameAction(room,user,'brawl:useSkill',ui);assert.ok(cmd,role.id+' available action');
  const next=transition(state,actor,cmd,players.map(p=>p.id));
  assert.equal(next.brawl!.playerStates![actor]!.skillUsed,true);
  const after=projectGame(next,actor);assert.equal(after.selfBrawl!.skillControl?.canCast,false);
  assert.equal(gameAction({...room,game:after},user,'brawl:useSkill',ui),undefined,'cannot cast twice');
  const ended=structuredClone(state) as GameState;ended.phase='finished';ended.result={winner:'red',reason:'three_failures'};
  assert.equal(gameAction({...room,game:projectGame(ended,actor)},user,'brawl:useSkill',ui),undefined,'no casting after result');
});
