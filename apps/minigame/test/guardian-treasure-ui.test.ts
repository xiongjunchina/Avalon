import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings, type RoomView } from '@avalon/contracts';
import { classicRolesFor, createGame, failuresRequiredFor, projectGame, teamOf } from '@avalon/game-core';
import { gameAction, gameScreen } from '../src/screens/game';
import { getRoleGalleryItem } from '../../web/src/roles';
import { guideScreen } from '../src/screens/guide';
import { settingsScreen } from '../src/screens/settings';
import { layoutWebScreen } from '../src/ui/web-layout';
import { webGuideRules } from '../src/ui/web-guide-rules';

function fixture() {
  const players = Array.from({ length: 12 }, (_, i) => ({ id: `p${i + 1}`, seat: i + 1, nickname: `仙友${i + 1}` }));
  const settings = { ...defaultSettings, playerCount: 12, treasuresEnabled: true, guardianPerksEnabled: true };
  const game = createGame('mini-guardian-treasure', players, settings, a => a);
  const player = players.find(p => game.roles[p.id] === 'percival')!;
  const room: RoomView = { id: 'r', code: '123456', hostId: players[0].id, version: 1, phase: 'playing', settings,
    acceptingNewMembers: false, members: players.map(p => ({ ...p, online: true, ready: true })), game: projectGame(game, player.id) };
  return { players, settings, game, player, room };
}

test('mini game locks blue treasure entry on legacy v6 projection while modern entry stays available', () => {
  const { game, player, room } = fixture();
  game.rulesetVersion = 'standard-no-lancelot-v6';
  room.game = projectGame(game, player.id);
  const ui = { privateRoleVisible: true, ballotVisible: false, overlay: 'identity' as const };
  const identity = gameScreen(room, player, ui);
  const button = layoutWebScreen(identity, { width: 390, height: 844, top: 0, bottom: 0 }).nodes.find(n => n.id === 'treasures');
  assert.equal(button?.disabled, true);
  assert.match(button!.detail!, /蓝方法宝本局禁用；红方法宝保留/);
  assert.equal(gameAction(room, player, 'treasure:tinStaff', ui), undefined);
  const treasure = gameScreen(room, player, { ...ui, overlay: 'treasures' });
  assert.match(JSON.stringify(treasure.rows), /蓝方法宝本局禁用；红方法宝保留/);
  assert.equal(treasure.rows.some(r => r.id === 'treasure:tinStaff'), false);
  assert.equal(treasure.rows.some(r => r.id.startsWith('player:')), false);
  game.rulesetVersion = 'standard-no-lancelot-v7';
  room.game = projectGame(game, player.id);
  const modern = layoutWebScreen(gameScreen(room, player, ui), { width: 390, height: 844, top: 0, bottom: 0 }).nodes.find(n => n.id === 'treasures');
  assert.equal(modern?.disabled, false);
});

test('mini game settings and guide representations display unified treasure rule without guardian perks', () => {
  const { settings } = fixture();
  assert.match(settingsScreen(settings).rows.find(r => r.id === 'treasureRule')!.text, /双方按角色保留/);
  assert.equal(settingsScreen(settings).rows.some(r => r.id === 'rolePreferenceEnabled'), false);
  assert.match(guideScreen().rows.find(r => r.id === 'guide:treasureBalance')!.text, /双方按角色各持专属法宝/);
  assert.doesNotMatch(webGuideRules.map(r => r.text).join(''), /护法天机|心仪选角/);
});

test('classic rules show both camp counts and mark each two-failure mission from the current rules', () => {
  const model=guideScreen(undefined,'rules');
  for(const width of [320,393,1280]){
    const {nodes}=layoutWebScreen(model,{width,height:800,top:32,bottom:16});
    for(let count=5;count<=12;count++){
      const blue=classicRolesFor(count).filter(role=>teamOf(role)==='blue').length;
      const title=count+' 人局（'+blue+'蓝 '+(count-blue)+'红）';
      assert.ok(model.rows.find(n=>n.id==='guide:config:'+count)!.text.startsWith(title));
      const heading=nodes.find(n=>n.text===title)!;
      assert.ok(heading?.emphasis?.every(part=>heading.text.includes(part.text)),title);
      for(let mission=1;mission<=5;mission++){
        const prefix='guide-block:2:0:'+(count-5);
        const mark=nodes.find(n=>n.id===prefix+':threshold:'+(mission-1));
        assert.equal(mark?.text==='需2败',failuresRequiredFor(count,mission)===2);
        if(mark) assert.ok(mark.y+mark.height<=nodes.find(n=>n.id===prefix)!.y+nodes.find(n=>n.id===prefix)!.height);
      }
    }
  }
});

test('nine-seat classic uses the saved rule version and bars the new demon from the heart bell',()=>{
  const settings={...defaultSettings,playerCount:9,treasuresEnabled:true};
  const players=Array.from({length:9},(_,i)=>({id:'s'+i,seat:i+1,nickname:'仙友'+(i+1)}));
  const game=createGame('mini-nine',players,settings,a=>a);
  const player=players.find(p=>game.roles[p.id]==='minion')!;
  const viewport={width:320,height:568,top:40,bottom:12};
  const ui={privateRoleVisible:false,ballotVisible:false};
  const room:RoomView={id:'r',code:'123456',hostId:players[0].id,version:1,phase:'playing',settings,
    acceptingNewMembers:false,members:players.map(p=>({...p,online:true,ready:true}))};
  game.phase='proposing';
  game.mission=5;
  game.rounds=[{number:1,mission:5,captainId:players[0].id,direction:'clockwise',team:players.slice(0,5).map(p=>p.id),
    result:{successes:4,failures:1,passed:true}}];
  room.game=projectGame(game,player.id);
  const privateUI={...ui,privateRoleVisible:true};
  const overlay=(key:'treasures'|'identity'|'report'|'history')=>layoutWebScreen(gameScreen(room,player,{...privateUI,overlay:key,reportMission:5}),viewport).nodes;
  const identity=overlay('identity').find(n=>n.id==='treasures');
  assert.equal(identity?.disabled,true);
  assert.match(identity?.detail??'',/9人局.*女妖精.*没有专属法宝/);
  assert.ok(!overlay('treasures').some(n=>n.id.startsWith('treasure:heart')));
  assert.match(overlay('treasures').find(n=>n.id==='treasure-empty-description')!.text,/11–12/);
  assert.equal(gameAction(room,player,'treasure:heartProtect',{...privateUI,targetId:players[0].id}),undefined);
  const detail=guideScreen(getRoleGalleryItem('minion').id,'roles',false,false,0,false,9);
  assert.match(detail.rows.find(n=>n.id==='role-treasure')!.text,/9人局.*没有专属法宝/);
  assert.doesNotMatch(detail.rows.find(n=>n.id==='role-treasure')!.text,/同心铃/);
  for(const legacy of [false,true]){
    if(legacy){
      game.rulesetVersion='standard-no-lancelot-v8';
      game.roles[player.id]='loyal';
      game.rounds[0].result!.passed=false;
      room.game=projectGame(game,player.id);
    }
    const table=layoutWebScreen(gameScreen(room,player,ui),viewport).nodes;
    assert.match(table.find(n=>n.id==='score')!.text,legacy?/仙6 妖3/:/仙5 妖4/);
    assert.equal(table.find(n=>n.id==='mission:5')?.detail==='需2败',!legacy);
    assert.match(overlay('report').find(n=>n.id==='report-rule')!.text,legacy?/1 张/:/2 张/);
    const history=overlay('history'),condition=history.find(n=>n.id==='mission-condition')!;
    assert.match(condition.text,legacy?/1张/:/2张/);
    assert.equal(condition.lines?.length,1);
    const tabs=history.filter(n=>n.id.startsWith('historyMission:'));
    assert.equal(tabs.length,5);
    assert.ok(tabs.every(n=>n.text.length===4 && n.skin==='mission-tab'));
  }
});

test('Guanyin’s identity and treasure card both reflect the private capability saved with each game',()=>{
  const {players,room,game}=fixture();
  game.settings.guardianPerksEnabled=false;
  const player=players.find(p=>game.roles[p.id]==='guinevere')!;
  const viewport={width:320,height:568,top:40,bottom:12};
  const ui={privateRoleVisible:true,ballotVisible:false};
  game.phase='proposing';
  for(const [version,name] of [['v9','紫竹灵签'],['v6','慈航照妖镜'],['hair','救命毫毛']] as const){
    game.rulesetVersion='standard-no-lancelot-'+(version==='hair'?'v6':version);
    room.game=projectGame(game,player.id);
    if(version==='hair')room.game.self!.treasures={enabled:true,savingHair:{available:false,used:false,armed:false}};
    const overlay=(overlay:'identity'|'treasures')=>layoutWebScreen(gameScreen(room,player,{...ui,overlay}),viewport).nodes;
    assert.ok(overlay('identity').find(n=>n.id==='treasures')?.detail?.includes(name),name);
    assert.ok(overlay('treasures').find(n=>n.id==='treasure-role-name')?.text.includes(name),name);
  }
});
