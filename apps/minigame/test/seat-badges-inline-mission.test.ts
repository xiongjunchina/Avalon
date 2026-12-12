import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings} from '@avalon/contracts';
import {PracticeSession} from '../src/screens/practice.js';
import {gameAction,gameScreen,handleGameOverlay,type GameUiState} from '../src/screens/game.js';
import {layoutWebScreen} from '../src/ui/web-layout.js';

function fixture(){
  const practice=new PracticeSession({...defaultSettings,playerCount:12},'本机出牌核对');
  const room=practice.view(),game=room.game!;
  game.phase='mission';
  game.rounds=[{number:1,mission:1,captainId:practice.user.id,direction:'clockwise',team:game.players.slice(0,3).map(p=>p.id)}];
  game.self!.missionVoted=false;
  const ui:GameUiState={privateRoleVisible:false,ballotVisible:false};
  return {practice,room,game,ui};
}

test('native mission choices and confirmation are directly available on the table at phone and desktop widths',()=>{
  const f=fixture();
  for(const width of [320,393,580,600,601,1280]){
    const model=gameScreen(f.room,f.practice.user,f.ui),layout=layoutWebScreen(model,{width,height:844,top:44,bottom:34});
    assert.equal(model.web?.page,'table');
    const success=layout.nodes.find(n=>n.id==='mission-choice:success'),fail=layout.nodes.find(n=>n.id==='mission-choice:fail'),submit=layout.nodes.find(n=>n.id==='submitMission');
    assert.ok(success,`success visible at ${width}`);assert.ok(fail,`failure visible at ${width}`);assert.ok(submit,`submit visible at ${width}`);
    const height=width<=600?44:48;assert.equal(success.height,height);assert.equal(fail.height,height);assert.equal(submit.height,height);
    assert.equal(success.y,fail.y);assert.equal(submit.y,success.y,'all three mission controls share the approved row');
    assert.ok(Math.abs(fail.x-success.x-success.width-6)<1e-6);assert.ok(Math.abs(submit.x-fail.x-fail.width-6)<1e-6);
    assert.equal(success.fontSize,14);assert.equal(fail.fontSize,14);assert.equal(submit.fontSize,14);
    assert.equal(submit.text,'确认提交');
    assert.equal(layout.nodes.some(n=>n.id==='openMission'),false,'no preliminary task-card entry');
  }
});

test('direct native selection preserves classic blue restriction and sends the existing versioned mission command',()=>{
  const f=fixture();f.game.self!.team='blue';
  handleGameOverlay(f.ui,f.room,'mission-choice:fail',f.practice.user.id);
  assert.equal(f.ui.missionChoice,undefined);assert.ok(f.ui.warning?.includes('蓝方'));
  const warned=layoutWebScreen(gameScreen(f.room,f.practice.user,f.ui),{width:393,height:650,top:47,bottom:34});
  const warning=warned.nodes.find(n=>n.id==='mission-warning')!;assert.ok(warning);assert.ok(warning.lines!.length*warning.lineHeight!<=warning.height);
  assert.equal(warned.nodes.some(n=>n.id==='error'),false,'the warning already occupies the phase slot and must not cover players with a duplicate floating alert');
  handleGameOverlay(f.ui,f.room,'mission-choice:success',f.practice.user.id);
  assert.equal(f.ui.overlay,undefined);assert.equal(f.ui.missionChoice,true);
  const command=gameAction(f.room,f.practice.user,'submitMission',f.ui);
  assert.equal(command?.type,'missionVote');assert.deepEqual(command?.payload,{success:true});
  assert.equal(command?.expectedVersion,f.room.version);
  f.game.self!.missionVoted=true;
  const submitted=layoutWebScreen(gameScreen(f.room,f.practice.user,f.ui),{width:393,height:844,top:44,bottom:34});
  assert.equal(submitted.nodes.some(n=>n.id==='mission-choice:success'||n.id==='submitMission'||n.id==='openMission'),false);
});

test('native player status details stay directly tappable without a horizontal pager',()=>{
  const f=fixture();f.game.phase='team_vote';f.game.captainId=f.practice.user.id;
  f.game.teamVote={votedIds:[f.practice.user.id],ballots:{[f.practice.user.id]:true}};
  const layout=layoutWebScreen(gameScreen(f.room,f.practice.user,f.ui),{width:393,height:844,top:44,bottom:34});
  const metadata=layout.nodes.filter(n=>n.skin==='orbit-metadata-hitbox');
  assert.ok(metadata.length);
  for(const hit of metadata){assert.equal(hit.scrollMaxX,undefined);assert.equal(hit.metadataPage,0);assert.equal(hit.metadataWidth,hit.width);}
});
