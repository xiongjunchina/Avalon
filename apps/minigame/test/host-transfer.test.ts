import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Command, RoomView } from '@avalon/contracts';
import { canTransferHost, hostChangeNotice, transferPrompt } from '../../../packages/contracts/src/host-transfer.js';
import { parityFixture } from '../scripts/parity-fixture.js';
import { gameScreen } from '../src/screens/game.js';
import { LobbyController, lobbyScreen } from '../src/screens/lobby.js';
import { publicPlayerCardScreen } from '../src/ui/orbit-metadata.js';
import { layoutWebScreen } from '../src/ui/web-layout.js';

test('host transfer uses current room phase, online membership and version, not the local seat number',()=>{
  const {room,user}=parityFixture('result',6);
  const target=room.members[1]!;
  const online={...room,hostId:user.id,phase:'finished' as const,members:room.members.map(m=>({...m,online:true}))};
  const sent:Command[]=[];
  const lobby=new LobbyController({} as never,user);
  lobby.setConnection({send(cmd){sent.push(cmd);return true;}});
  for(const blocked of [
    {...online,phase:'playing' as const}, {...online,id:'local-practice'}, {...online,id:'practice-room'},
    {...online,hostId:target.id}, {...online,members:[]},
    {...online,members:online.members.map(m=>({...m,online:false}))},
  ]){lobby.setRoom(blocked);assert.equal(lobby.transferHost(target.id),false);}
  assert.equal(sent.length,0);
  for(const state of [online,{...online,phase:'waiting' as const,game:undefined,version:99}]){
    lobby.setRoom(state);assert.equal(lobby.transferHost(user.id),false);
    assert.ok(lobby.transferHost(target.id));
    const cmd=sent.at(-1)!;
    assert.equal(cmd.type,'transferHost');assert.deepEqual(cmd.payload,{userId:target.id});
    assert.equal(cmd.expectedVersion,state.version);
    const after={...state,hostId:target.id};
    assert.ok(!canTransferHost(after,user.id,target.id));
    assert.equal(hostChangeNotice(state,state,user.id),undefined);
    assert.equal(hostChangeNotice(undefined,after,user.id),undefined);
    assert.equal(hostChangeNotice(state,{...after,id:'other'},target.id),undefined);
    assert.match(hostChangeNotice(state,after,target.id)!,/你已成为房主/);
    assert.ok(hostChangeNotice(state,after,user.id)!.includes(target.nickname));
    assert.ok(transferPrompt(target,state.phase==='finished').includes(target.seat+'号「'+target.nickname+'」'));
  }
});

test('finished host badge and rematch authority move together, without moving any seat or covering role text',()=>{
  for(const count of [5,12]){
    const {room,user}=parityFixture('result',count);
    const other={...room.members[1]!,online:true};
    for(const width of [320,393,1280]){
      const viewport={width,height:width===320?568:800,top:48,bottom:24};
      const layout=(hostId:string)=>{
        const current:RoomView={...room,hostId,phase:'finished'};
        const model=gameScreen(current,user,{privateRoleVisible:false,ballotVisible:false});
        const nodes=layoutWebScreen(model,viewport).nodes;
        const seats=nodes.filter(n=>n.skin==='orbit-seat');
        assert.deepEqual(seats.filter(n=>n.badge==='房主').map(n=>n.id),['player:'+hostId]);
        assert.equal(nodes.some(n=>n.id==='rematch'),hostId===user.id);
        return seats.map(n=>[n.x,n.y,n.roleText,n.text]);
      };
      assert.deepEqual(layout(user.id),layout(other.id));
      const card=publicPlayerCardScreen({member:other,selfId:user.id,isHost:false,canKick:true,canTransfer:true,inGame:false},lobbyScreen(room,user));
      const buttons=layoutWebScreen(card,viewport).nodes;
      const transfer=buttons.find(n=>n.id==='memberTransfer:'+other.id)!;
      assert.equal(transfer.kind,'button');assert.ok(transfer.height>=44);
      assert.ok(transfer.y+transfer.height<=buttons.find(n=>n.id==='memberKick:'+other.id)!.y);
    }
  }
});
