import {test} from 'node:test';
import assert from 'node:assert/strict';
import {api,setExpectedAccountUserId} from '../src/api';

test('protected requests carry the expected account so a changed cookie cannot edit another user',async()=>{
  const original=globalThis.fetch;
  let headers:HeadersInit|undefined;
  globalThis.fetch=async(_url,init)=>{headers=init?.headers;return new Response(JSON.stringify({ok:true}),{status:200,headers:{'content-type':'application/json'}});};
  try{await api('/me',{nickname:'新名字'},'PATCH',{expectedUserId:'expected-owner'});assert.equal(new Headers(headers).get('X-Avalon-User'),'expected-owner');}
  finally{globalThis.fetch=original;}
});

test('a late protected response from the old account is discarded after switching identities',async()=>{
  const original=globalThis.fetch;
  let finish!:(value:Response)=>void;
  globalThis.fetch=()=>new Promise<Response>(resolve=>{finish=resolve;});
  try{
    setExpectedAccountUserId('old-owner');
    const response=api('/me',{nickname:'旧页面编辑'},'PATCH');
    setExpectedAccountUserId('new-owner');
    finish(new Response(JSON.stringify({user:{id:'old-owner'}}),{status:200}));
    await assert.rejects(response,/SESSION_IDENTITY_CHANGED/);
  }finally{setExpectedAccountUserId(undefined);globalThis.fetch=original;}
});
