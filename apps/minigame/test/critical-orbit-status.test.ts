import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultBrawlSettings} from '@avalon/contracts';
import {PracticeSession} from '../src/screens/practice.js';
import {gameScreen} from '../src/screens/game.js';
import {layoutWebScreen,orbitMetadataLabels} from '../src/ui/web-layout.js';
import {measureWebText} from '../src/ui/web-document-layout.js';
import {describePublicStatus,orbitCriticalCaption,publicPlayerStatusScreen} from '../src/ui/orbit-metadata.js';

test('selfless and voting restrictions stay distinct and visible while complete sources remain in details',()=>{
 const practice=new PracticeSession({...defaultBrawlSettings,playerCount:12},'避嫌核对'),room=practice.view(),game=room.game!,id=practice.user.id;
 game.phase='proposing';game.captainId=id;game.brawl!.ordeals={enabled:true,deck:['selfless_captain'],currentOrdealId:'selfless_captain'} as any;
 const v={width:393,height:650,top:44,bottom:34},model=()=>gameScreen(room,practice.user,{privateRoleVisible:false,ballotVisible:false});
 const first=layoutWebScreen(model(),v),seat=first.nodes.find(n=>n.id==='player:'+id)!;
 assert.equal(orbitCriticalCaption(seat),'避嫌');assert.equal(first.nodes.find(n=>n.id==='metadata:'+seat.id)?.scrollMaxX,undefined);
 game.humanBagBannedPlayerId=id;game.brawl!.imprisonedTargetId=id;game.brawl!.zhizhuBannedTargetId=id;
 const all=layoutWebScreen(model(),v),stacked=all.nodes.find(n=>n.id===seat.id)!;
 assert.equal(orbitCriticalCaption(stacked),'避嫌 · 禁投');assert.ok(measureWebText('避嫌',10,'sans','700')+measureWebText('禁投',10,'sans','700')+14<=stacked.width);
 assert.ok(['队长','避嫌','镇压','禁选','结茧'].every(text=>orbitMetadataLabels(stacked).some(label=>label.text===text)));
 const details=publicPlayerStatusScreen({count:stacked.count,text:stacked.text,labels:orbitMetadataLabels(stacked).map(label=>describePublicStatus(label.text))},model());
 assert.ok(['队长','避嫌：','镇压：','禁选：','结茧：'].every(text=>JSON.stringify(details.rows).includes(text)),'all four critical restrictions remain in complete details');
 assert.deepEqual([stacked.x,stacked.y,stacked.width,stacked.height],[seat.x,seat.y,seat.width,seat.height]);
 game.phase='team_vote';const voting=layoutWebScreen(model(),v).nodes.find(n=>n.id===seat.id)!;
 assert.ok(!voting.criticalStatuses?.includes('避嫌'),'selfless applies only during proposal/discussion');
 assert.equal(orbitCriticalCaption(voting),'禁选 · 禁投');
 game.phase='assassination';const assassin=layoutWebScreen(model(),v).nodes.find(n=>n.id===seat.id)!;
 assert.deepEqual(assassin.criticalStatuses,[],'expired mission-selection restrictions must not imply assassination targeting bans');
});
