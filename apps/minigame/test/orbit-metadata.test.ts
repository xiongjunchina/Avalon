import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultBrawlSettings} from '@avalon/contracts';
import {PracticeSession} from '../src/screens/practice.js';
import {gameScreen} from '../src/screens/game.js';
import {layoutWebScreen,orbitMetadataLabels} from '../src/ui/web-layout.js';
import {renderScreen} from '../src/ui/widgets.js';
import {hitTest} from '../src/ui/layout.js';
import {orbitCriticalCaption,publicPlayerStatusScreen} from '../src/ui/orbit-metadata.js';

const viewport={width:393,height:650,top:44,bottom:34};
function fixture(){
 const practice=new PracticeSession({...defaultBrawlSettings,playerCount:10},'公开状态核对'),room=practice.view(),game=room.game!;
 game.phase='team_vote';game.captainId=practice.user.id;
 game.rounds=[{number:1,mission:1,captainId:practice.user.id,direction:'clockwise',team:[practice.user.id]}];
 game.teamVote={votedIds:[],ballots:{}};
 const model=gameScreen(room,practice.user,{privateRoleVisible:false,ballotVisible:false});model.web!.practice=true;
 return {model,id:'player:'+practice.user.id};
}
test('dense native metadata retains public detail labels without creating horizontal pages',()=>{
 const {model,id}=fixture(),initial=layoutWebScreen(model,viewport),seat=initial.nodes.find(n=>n.id===id)!;
 const labels=orbitMetadataLabels(seat);assert.equal(labels.length,3);assert.equal(seat.width,56);
 assert.equal(seat.metadataWidth,seat.width);assert.equal(seat.metadataPage,0);assert.equal(seat.metadataOffset,0);
 assert.equal(initial.nodes.find(n=>n.id==='metadata:'+id)?.scrollMaxX,undefined);
 const moved=layoutWebScreen(model,viewport).nodes.find(n=>n.id===id)!;
 assert.deepEqual([moved.x,moved.y,moved.width,moved.height],[seat.x,seat.y,seat.width,seat.height]);
});
test('a metadata tap belongs to public information rather than selecting the underlying player',()=>{
 const {model,id}=fixture(),layout=layoutWebScreen(model,viewport),seat=layout.nodes.find(n=>n.id===id)!;
 const ctx=new Proxy({}, {get:(_target,key)=>key==='measureText'?(s:string)=>({width:Array.from(s).length*12}):key==='createLinearGradient'||key==='createRadialGradient'?()=>({addColorStop(){}}):()=>{}});
 const canvas={getContext:()=>ctx} as unknown as HTMLCanvasElement;
 const hits=renderScreen(model,canvas,viewport,undefined,layout),hit=hitTest(hits,seat.x+seat.width/2,seat.y+seat.avatarSize!+30);
 assert.equal(hit?.id,'metadata:'+id);
});
test('different restrictions remain explicit while equivalent selection bans share one caption',()=>{
 assert.equal(orbitCriticalCaption({criticalStatuses:['避嫌','镇压','禁选','结茧']}),'避嫌 · 禁投');
 assert.equal(orbitCriticalCaption({criticalStatuses:['镇压','禁选','结茧']}),'禁选 · 禁投');
 assert.equal(orbitCriticalCaption({criticalStatuses:['结茧','禁选']}),'禁选');
});
test('the public sheet accepts only visible labels and keeps the full public nickname',()=>{
 const {model}=fixture();
 const sheet=publicPlayerStatusScreen({count:3,text:'很长的完整仙友昵称Alpha',labels:['队长','已选'],selfBrawl:{roleName:'private-secret'},skill:'private-skill'} as any,model);
 assert.equal(sheet.web?.document?.kind,'public-status');
 const text=JSON.stringify(sheet);assert.ok(text.includes('很长的完整仙友昵称Alpha'));assert.ok(text.includes('队长 · 已选'));
 assert.ok(!text.includes('private-secret'));assert.ok(!text.includes('private-skill'));
 assert.equal(sheet.web?.underlay?.web?.room?.game?.self,undefined);assert.equal(sheet.web?.underlay?.web?.room?.game?.selfBrawl,undefined);
});
