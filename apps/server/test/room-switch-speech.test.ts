import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, transition, type GameState } from '@avalon/game-core';
import { defaultSettings, type User } from '@avalon/contracts';
import { PostgresStore } from '../src/store.js';

// Exercise the store's real decisions with a transaction double. Never open a database.
function storeAt(clock:()=>number, query:(sql:string)=>unknown) {
  const store=new PostgresStore({} as never,clock);
  return Object.assign(store as object,{tx:(work:(c:unknown)=>Promise<unknown>)=>work({query})}) as PostgresStore;
}

test('invite switch validates both rooms before releasing any seat',async()=>{
  const viewer={id:'guest'} as User;
  for(const [scenario,expected] of [
    ['alone','ok'],['confirmed','ok'],['others','ROOM_SWITCH_CONFIRM'],['full','ROOM_FULL'],
    ['playing','CURRENT_GAME_ACTIVE'],['other-device','ALREADY_IN_ROOM'],['same','same'],
    ['closed','ROOM_CLOSED'],['in-progress','GAME_IN_PROGRESS'],['disabled','JOIN_DISABLED'],
  ]){
    const actions:string[]=[];
    const store=storeAt(Date.now,sql=>({rows:sql.startsWith('SELECT room_id')?
      [{room_id:scenario==='same'?'b':scenario==='other-device'?'c':'a'}]:[{id:'b'}]}));
    Object.assign(store,{
      lock:async(_:unknown,id:string)=>({id,invite:'token',version:1,settings:{playerCount:2},accepting_new_members:scenario!=='disabled',
        phase:id==='a'?(scenario==='playing'?'playing':'waiting'):scenario==='closed'?'closed':scenario==='in-progress'?'playing':'waiting'}),
      members:async(_:unknown,id:string)=>id==='a'?(scenario==='others'||scenario==='confirmed'?[viewer,{}]:[viewer]):
        scenario==='full'?[{seat:1},{seat:2}]:[{seat:1}],
      removeLeavingMember:async()=>actions.push('left'),
      addMember:async(_:unknown,id:string,userId:string,seat:number)=>actions.push([id,userId,seat].join('/')),
      view:async(_:unknown,r:unknown)=>r,
    });
    const join=store.joinOrSwitch(viewer,'token',undefined,{id:'a',confirmed:scenario==='confirmed'||scenario==='playing'});
    if(expected==='ok'||expected==='same')assert.equal((await join).room.id,'b');
    else await assert.rejects(join,{code:expected});
    assert.deepEqual(actions,expected==='ok'?['left','b/guest/2']:[],scenario);
  }
});

test('server advances a silent room on deadline and ignores duplicate wakeups',async()=>{
  const players=Array.from({length:6},(_,i)=>({id:'p'+i,seat:i+1,nickname:'玩家'+i}));
  let now=1000,saves=0;
  let g=createGame('g',players,{...defaultSettings,playerCount:6,captainMode:'seat_order',voiceChatEnabled:true,discussionMode:'ordered'},a=>a);
  g.phase='proposing';
  g=transition(g,'p0',{type:'proposeTeam',payload:{playerIds:['p0','p1'],direction:'clockwise'}},[],{hostId:'p0',now});
  const store=storeAt(()=>now,()=>({rows:[]}));
  Object.assign(store,{
    lock:async()=>({phase:'playing',host_id:'p0'}),game:async()=>g,
    saveGame:async(_:unknown,_roomId:string,next:GameState)=>{g=next;saves++;},
  });
  for(let i=1;i<=7;i++){
    const due=(await store.releaseDeal('r')).deadline!;
    assert.equal(Date.parse(due),now+60000);
    now+=60000;assert.equal((await store.releaseDeal('r')).changed,true);
    assert.equal((await store.releaseDeal('r')).changed,false);assert.equal(saves,i);
  }
  assert.equal(g.phase,'team_vote');
});
