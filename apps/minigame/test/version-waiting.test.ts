import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parityFixture, parityPlayerData } from '../scripts/parity-fixture.js';
import { miniGameVersion } from '../src/features.js';
import { entryScreen } from '../src/screens/entry.js';
import { lobbyScreen } from '../src/screens/lobby.js';
import { PlayerPanel } from '../src/screens/player-panel.js';
import { hitTest } from '../src/ui/layout.js';
import { layoutWebScreen } from '../src/ui/web-layout.js';
import { renderWebScreen } from '../src/ui/web-render.js';
import { buildLabel } from '../../../packages/contracts/src/build-version.js';
import { joinInvitedRoom } from '../../../packages/contracts/src/room-join.js';

test('old strict servers never trigger a leave, and normal validation failures are not retried',async()=>{
  const {room}=parityFixture('waiting',6);
  const from={id:room.id,confirmed:false};
  const calls:unknown[]=[];
  await assert.rejects(joinInvitedRoom(async body=>{
    calls.push(body);
    throw Error(body.switchFrom?'INVALID_INPUT':'ALREADY_IN_ROOM');
  },' invite ',undefined,from),/ROOM_SWITCH_UNAVAILABLE/);
  assert.deepEqual(calls,[{key:'invite',switchFrom:from},{key:'invite'}]);
  await assert.rejects(joinInvitedRoom(async body=>{calls.push(body);throw Error('INVALID_INPUT');},'invalid'),/INVALID_INPUT/);
  assert.equal(calls.length,3);
  const accepted=await joinInvitedRoom(async body=>{
    if(body.switchFrom)throw Error('INVALID_INPUT');
    assert.deepEqual(body,{key:'123456',password:'1234'});
    return {room};
  },'123456','1234',from);
  assert.equal(accepted.room.id,room.id);
});

test('version comes from the build even if the account API is missing or throws',()=>{
  const version=(envVersion:string)=>miniGameVersion({getAccountInfoSync:()=>({miniProgram:{envVersion}})});
  assert.equal(version('release'),buildLabel);
  assert.equal(version('trial'),buildLabel+' · 体验版');
  assert.equal(version('develop'),buildLabel+' · 开发版');
  assert.equal(miniGameVersion({}),buildLabel);
  assert.equal(miniGameVersion({getAccountInfoSync(){throw Error();}}),buildLabel);
});

const ctx=new Proxy({} as any,{get:(_,key)=>key==='measureText'?(text:string)=>({width:[...text].reduce((n,c)=>n+(c.charCodeAt(0)<128?5:11),0)}):
  key==='createLinearGradient'||key==='createRadialGradient'?()=>({addColorStop(){}}):()=>{}});
const canvas={getContext:()=>ctx} as unknown as HTMLCanvasElement;

for(const [width,height] of [[320,568],[390,844],[393,852],[412,915],[1280,900]]){
  const vp={width,height,top:44,bottom:34,menuButton:{top:48,bottom:80,left:width-100,right:width-12,width:88,height:32}};
  test('stamps share existing rows and stay clear of other controls at '+width,async()=>{
    const {user}=parityFixture('waiting',6);
    const panel=new PlayerPanel({statistics:async()=>parityPlayerData().stats} as any,user);
    await panel.open('account');
    for(const version of ['v1.0.8','v1.0.8 · 体验版']){
      for(const freeAccess of [true,false]){
        const model=entryScreen(user);
        Object.assign(model.web!,{clientVersion:version,freeAccess});
        model.scroll=layoutWebScreen(model,vp).maxScroll;
        const layout=layoutWebScreen(model,vp);
        const stamp=layout.nodes.find(n=>n.id==='home-version')!;
        assert.ok(stamp.text.startsWith('v1.0.8'));
        assert.ok(stamp.x+stamp.width<=width-12 && stamp.y+stamp.height<=layout.contentBottom+.01);
        for(const node of layout.nodes.filter(n=>n.kind==='button'||n.id==='home-promotion')){
          assert.ok(stamp.y>=node.y+node.height-.01 || stamp.y+stamp.height<=node.y+.01 || stamp.x>=node.x+node.width-.01,node.id);
        }
      }
      const model=panel.model();model.web!.clientVersion=version;
      const nodes=layoutWebScreen(model,vp).nodes;
      const stamp=nodes.find(n=>n.id==='copyVersion')!,title=nodes.find(n=>n.id==='account-kicker')!;
      const change=nodes.find(n=>n.id==='switch')!;
      assert.equal(stamp.text,version);
      assert.ok(stamp.width>=44&&stamp.height>=44&&title.x+title.width<=stamp.x&&stamp.x+stamp.width<=change.x);
      assert.ok(stamp.y>=vp.menuButton.bottom);
      const hits=renderWebScreen(model,canvas,vp);
      assert.equal(hitTest(hits,stamp.x+stamp.width/2,stamp.y+22)?.id,'copyVersion');
    }
  });
  test('only my nickname edits, portrait opens the card, and kick stays separate at '+width,()=>{
    for(const size of [5,6,7,10,12]){
      const {room,user}=parityFixture('waiting',size);
      const model=lobbyScreen({...room,game:undefined,phase:'waiting'},user);
      const layout=layoutWebScreen(model,vp),hits=renderWebScreen(model,canvas,vp);
      const seat=layout.nodes.find(n=>n.id==='member:'+user.id)!;
      const edit=hits.filter(n=>n.id==='editMyProfile');
      assert.equal(edit.length,1);
      assert.ok(edit[0]!.x===seat.x && edit[0]!.width===seat.width);
      assert.equal(hitTest(hits,seat.x+seat.width/2,seat.y+24)?.id,seat.id);
      for(const x of [seat.x+5,seat.x+seat.width/2,seat.x+seat.width-5]){
        assert.equal(hitTest(hits,x,seat.y+seat.avatarSize!+19)?.id,'editMyProfile');
      }
      assert.ok(!model.rows.some(r=>r.id==='admission'));
      assert.ok(!hits.some(n=>n.id==='memberKick:'+user.id));
    }
  });
}
