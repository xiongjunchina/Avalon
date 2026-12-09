import test from 'node:test';
import assert from 'node:assert/strict';
import {AccountIdentityCheck,announceAccountSessionChange,subscribeAccountSessionChanges,ACCOUNT_SESSION_STORAGE_KEY,type AccountSessionEnvironment} from '../src/account-session-sync';

test('resume waits for the current account check and rejects another identity', async () => {
  let resolve!:(value:{user:{id:string}})=>void;
  const check=new AccountIdentityCheck(()=>new Promise<{user:{id:string}}>(done=>{resolve=done;}));
  let resumed=false;const pending=check.check('self').then(result=>{if(result)resumed=true;});
  await Promise.resolve();assert.equal(resumed,false);
  resolve({user:{id:'self'}});await pending;assert.equal(resumed,true);
  const mismatch=new AccountIdentityCheck(async()=>({user:{id:'other'}}));
  await assert.rejects(mismatch.check('self'),{message:'ACCOUNT_IDENTITY_CHANGED'});
});

test('an account change invalidates pending checks so late results cannot restore a private view', async () => {
  let resolve!:(value:{user:{id:string}})=>void;
  const check=new AccountIdentityCheck(()=>new Promise<{user:{id:string}}>(done=>{resolve=done;}));
  const pending=check.check('old');check.invalidate();resolve({user:{id:'old'}});
  assert.equal(await pending,null);
});

test('simultaneous page restore signals share one identity request', async () => {
  let requests=0,resolve!:(value:{user:{id:string}})=>void;
  const check=new AccountIdentityCheck(()=>{requests++;return new Promise<{user:{id:string}}>(done=>{resolve=done;});});
  const first=check.check('self'),second=check.check('self');assert.equal(requests,1);
  resolve({user:{id:'self'}});assert.deepEqual(await first,await second);
});

test('account notifications contain only a nonce and survive unavailable browser storage', () => {
  const events=new EventTarget(),writes:[string,string][]=[],messages:unknown[]=[];
  const environment:AccountSessionEnvironment={events,storage:{setItem:(key,value)=>{writes.push([key,value]);}},createNonce:()=> 'test-nonce',channel:()=>({postMessage:value=>messages.push(value),close(){},onmessage:null})};
  let notifications=0;const unsubscribe=subscribeAccountSessionChanges(()=>notifications++,environment);
  announceAccountSessionChange(environment);assert.equal(notifications,1);
  assert.deepEqual(writes,[[ACCOUNT_SESSION_STORAGE_KEY,'test-nonce']]);
  assert.deepEqual(messages,[{type:'changed',nonce:'test-nonce'}]);
  unsubscribe();announceAccountSessionChange(environment);assert.equal(notifications,1);
  let fallback=0;const privateWindow={events:new EventTarget(),storage:{setItem(){throw Error('blocked');}},createNonce:()=> 'private-nonce'};
  const stop=subscribeAccountSessionChanges(()=>fallback++,privateWindow);announceAccountSessionChange(privateWindow);stop();assert.equal(fallback,1);
});

test('storage and broadcast delivery for one change is deduplicated', () => {
  const events=new EventTarget();let channel:{postMessage(value:unknown):void;close():void;onmessage:((event:{data:unknown})=>void)|null}|undefined;
  const environment:AccountSessionEnvironment={events,channel:()=>channel={postMessage(){},close(){},onmessage:null}};
  let count=0;const stop=subscribeAccountSessionChanges(()=>count++,environment);
  events.dispatchEvent(Object.assign(new Event('storage'),{key:ACCOUNT_SESSION_STORAGE_KEY,newValue:'same-nonce'}));
  channel!.onmessage!({data:{type:'changed',nonce:'same-nonce'}});assert.equal(count,1);stop();
});
