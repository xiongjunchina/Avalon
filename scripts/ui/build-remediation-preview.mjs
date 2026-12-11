import {build} from 'esbuild';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createGame,projectGame} from '@avalon/game-core';
import {defaultSettings,defaultBrawlSettings} from '@avalon/contracts';
import {parityPlayerData} from '../../apps/minigame/scripts/parity-fixture.ts';
import {artifactDirectory} from '../lib/artifact-output.mjs';
const root=resolve(import.meta.dirname,'../..'),out=await artifactDirectory('previews/ui-remediation');
await mkdir(out,{recursive:true});
const bundle=await build({stdin:{resolveDir:root,contents:`
export {createGame,projectGame,BRAWL_ROLE_REGISTRY} from './packages/game-core/src/index.ts';
export {defaultSettings,defaultBrawlSettings} from './packages/contracts/src/index.ts';
export {entryScreen} from './apps/minigame/src/screens/entry.ts';
export {settingsScreen} from './apps/minigame/src/screens/settings.ts';
export {lobbyScreen} from './apps/minigame/src/screens/lobby.ts';
export {gameScreen,handleGameOverlay,gameAction} from './apps/minigame/src/screens/game.ts';
export {guideScreen} from './apps/minigame/src/screens/guide.ts';
export {PlayerPanel} from './apps/minigame/src/screens/player-panel.ts';
export {layoutWebScreen} from './apps/minigame/src/ui/web-layout.ts';
export {renderScreen} from './apps/minigame/src/ui/widgets.ts';
export {createArtwork} from './apps/minigame/src/ui/assets.ts';
export {installWebFonts} from './apps/minigame/src/platform/fonts.ts';
export {setWebFonts} from './apps/minigame/src/ui/web-render.ts';
`},bundle:true,format:'iife',globalName:'UiPreview',write:false,minify:true});
await writeFile(resolve(out,'canvas.js'),bundle.outputFiles[0].text);
const baseData=parityPlayerData();
function fixture(scene,mode,count=12){
 const members=Array.from({length:count},(_,i)=>({id:`00000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`,seat:i+1,nickname:i===0?'行者':i===1?'测试长昵称仙友':'仙友'+(i+1),ready:true,online:true,avatar:'leaf'}));
 const settings={...(mode==='brawl'?defaultBrawlSettings:defaultSettings),playerCount:count,autoRevealRoleEnabled:false,voiceChatEnabled:false,treasuresEnabled:mode==='classic',anonymousTeamVote:true};
 const game=createGame('00000000-1234-4321-8000-000000000001',members,settings,a=>[...a],{randomBelow:()=>0n});
 game.phase='proposing';game.mission=4;game.captainIndex=0;game.confirmed=members.map(p=>p.id);game.draftTeam={playerIds:members.slice(0,6).map(p=>p.id),direction:'clockwise'};
 if(['vote','mission','warning','result','identity','treasures','report','replay'].includes(scene))game.rounds=[{number:1,mission:4,captainId:members[0].id,team:members.slice(0,6).map(p=>p.id),direction:'clockwise',...(!['vote'].includes(scene)?{vote:{approvals:10,rejections:1,abstentions:1,passed:true,ballots:Object.fromEntries(members.map((p,i)=>[p.id,i<10?true:i===10?false:'abstain']))}}:{})}];
 if(scene==='vote'){game.phase='team_vote';game.teamVotes={};game.teamVoteStartedAt=new Date().toISOString();}
 if(['mission','warning'].includes(scene))game.phase='mission';
 if(['result','report','replay'].includes(scene)){game.rounds[0].result={successes:4,failures:2,passed:false,cards:Object.fromEntries(members.slice(0,6).map((p,i)=>[p.id,i<4]))};game.phase='finished';game.result={winner:'blue',reason:'merlin_survived'};}
 let member=members[0];
 if(mode==='brawl'&&['identity','treasures'].includes(scene))member=members.find(p=>projectGame(game,p.id).selfBrawl?.skill.actionType!=='passive')??member;
 if(mode==='classic'&&scene==='treasures')member=members.find(p=>Object.keys(projectGame(game,p.id).self?.treasures??{}).some(key=>key!=='enabled'))??member;
 const user={...member,playerCode:'123456'},view=projectGame(game,user.id);
 const room={id:'00000000-1234-4321-8000-000000000002',code:'123456',version:1,phase:scene==='waiting'?'waiting':'playing',hostId:members[0].id,settings,acceptingNewMembers:true,members,serverTime:new Date().toISOString(),...(scene==='waiting'?{}:{game:view})};
 const replay={...baseData.replay,id:game.id,playerCount:count,settings,players:members,roles:game.roles,brawlRoles:game.brawl?.enabled?Object.fromEntries(Object.entries(game.brawl.playerStates??{}).map(([id,p])=>[id,p.roleId])):undefined,rounds:view.rounds,self:{seat:user.seat,nickname:user.nickname,role:view.self?.role??'merlin',team:view.self?.team??'blue'},brawlReplayTimeline:view.brawlReplayTimeline??[],result:game.result??{winner:'blue',reason:'merlin_survived'}};
 return {scene,mode,user,room,replay,playerData:{...baseData,replay,friends:[{id:members[1].id,nickname:'测试长昵称仙友',playerCode:'654321',avatar:'moon',status:'accepted',isSender:false,online:true,roomCode:'888888'},{id:members[2].id,nickname:'另一位仙友',playerCode:'654322',avatar:'sun',status:'accepted',isSender:false,online:false}]}};
}
const fixtures={};for(const mode of ['classic','brawl'])for(const scene of ['home','setup','waiting','game','vote','mission','warning','result','identity','treasures','guide','roles','friends','direct','profile','replay','sound','report'])fixtures[mode+':'+scene]=fixture(scene,mode);
await writeFile(resolve(out,'fixtures.json'),JSON.stringify(fixtures));
await writeFile(resolve(out,'preview-info.json'),JSON.stringify({sourcePackage:resolve(root,'dist/minigame')})+'\n');
console.log(JSON.stringify({out,page:'/@fs'+resolve(out,'fixtures.json')}));
