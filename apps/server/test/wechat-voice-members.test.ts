import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildApp} from '../src/app.js';
import {DomainError,type PostgresStore} from '../src/store.js';

test('voice tags require scoped calls and reciprocal observations and never expose a room roster',async t=>{
  const env={WECHAT_MINIGAME_VOICE_ENABLED:'true',WECHAT_MINIGAME_APP_ID:'wx-test',WECHAT_MINIGAME_APP_SECRET:'test-secret'};
  for(const [key,value] of Object.entries(env)){
    const old=process.env[key];process.env[key]=value;
    t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
  }
  const room='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
  let members=['alice','bob','carol','dave'];
  let playerCount=6;
  const lookups:string[]=[];
  const store={
    now:()=>Date.now(),pool:{
      connect:async()=>({query:async()=>({rows:[{acquired:true}]}),on(){},release(){}}),
      query:async(sql:string,[user]:string[])=>{
        assert.match(sql,/SELECT wechat_openid FROM users WHERE id=\$1$/);
        lookups.push(user);
        return {rows:[{wechat_openid:'wx-'+user}]};
      },
    },
    pendingDeals:async()=>[],recoverPresence:async()=>{},maintain:async()=>[],
    authenticate:async(token:string)=>{
      if(!token)throw new DomainError('UNAUTHENTICATED',401);
      return {id:token==='second-session'?'alice':token};
    },
    roomFor:async(id:string)=>{
      if(!members.includes(id))throw new DomainError('FORBIDDEN',403);
      return {room:{settings:{playerCount},members:members.map(id=>({id}))}};
    },
  } as unknown as PostgresStore;
  t.mock.method(globalThis,'fetch',async(input:URL)=>{
    const code=new URL(input).searchParams.get('js_code');
    return new Response(JSON.stringify({openid:'wx-'+code,session_key:'test-key'}));
  });
  const {app}=await buildApp({store,maintenanceMs:600000});t.after(()=>app.close());
  const headers=(id:string)=>({authorization:'Bearer '+id});
  const url='/api/rooms/'+room+'/wechat-voice-members';
  const request=(id:string,nonceStr:string,openIdList:string[],leave=false,roomId=room)=>
    app.inject({method:'POST',url:'/api/rooms/'+roomId+'/wechat-voice-members',headers:headers(id),payload:{nonceStr,openIdList,leave}});
  const ticket=async(id:string)=>{
    const res=await app.inject({method:'POST',url:'/api/rooms/'+room+'/wechat-voice-ticket',headers:headers(id),payload:{code:id}});
    assert.equal(res.statusCode,200,res.body);
    assert.deepEqual(Object.keys(res.json()).sort(),['groupId','nonceStr','signature','timeStamp']);
    assert.doesNotMatch(res.body,/wx-|test-secret|test-key/);
    return res.json().nonceStr as string;
  };
  const empty={nonceStr:'0'.repeat(48),openIdList:[]};
  assert.equal((await app.inject({method:'GET',url,headers:headers('alice')})).statusCode,404);
  assert.equal((await app.inject({method:'POST',url,headers:{origin:'http://localhost:5173','x-avalon-request':'1',cookie:'avalon_session=alice'},payload:empty})).statusCode,401);
  assert.equal((await request('outsider',empty.nonceStr,[])).statusCode,403);
  assert.equal((await request('alice',empty.nonceStr,[])).statusCode,403);
  assert.deepEqual(lookups,[]);
  const a=await ticket('alice'),b=await ticket('bob');
  assert.equal((await request('second-session',a,[])).statusCode,403);
  assert.equal((await request('bob',a,[])).statusCode,403);
  assert.equal((await request('alice',a,[],false,other)).statusCode,403);
  assert.equal((await request('alice',a,Array(11).fill('wx-bob'))).statusCode,400);
  playerCount=11;
  assert.equal((await request('alice',a,[])).statusCode,409);
  playerCount=6;
  const list=['wx-bob','wx-carol','wx-alice','wx-outsider'];
  const expectAlice=async(peer:string|null)=>{
    const res=await request('alice',a,list);
    assert.equal(res.statusCode,200,res.body);
    assert.equal(res.headers['cache-control'],'no-store');
    assert.deepEqual(res.json(),{playerIds:[peer,null,'alice',null]});
    assert.doesNotMatch(res.body,/wx-|carol|outsider|test-key/);
  };
  await expectAlice(null); // Bob has a ticket but has not joined.
  await request('bob',b,['wx-bob']);
  await expectAlice(null); // Bob has not observed Alice.
  assert.deepEqual((await request('bob',b,['wx-alice'])).json(),{playerIds:['alice']});
  await expectAlice('bob');
  members=members.filter(id=>id!=='bob');
  await expectAlice(null);
  assert.equal((await request('bob',b,['wx-alice'])).statusCode,403);
  members.push('bob');
  await request('bob',b,[],true);
  await expectAlice(null);
  assert.equal((await request('bob',b,['wx-alice'])).statusCode,403);
  assert.deepEqual(lookups,['alice','alice','bob','bob']);
});
