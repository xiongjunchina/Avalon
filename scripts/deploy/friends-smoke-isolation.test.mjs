import assert from 'node:assert/strict';
import test from 'node:test';
import { assertDisposableSmoke, assertOwnedSmokeInventory, cleanupDisposableSmoke, smokeDataTables } from './friends-smoke-isolation.mjs';

const context={name:'smoke-a12',env:{PROJECT:'avalon-stage7-smoke-a12',EXPOSURE:'ngrok',APP_ORIGIN:'https://smoke-a12.ngrok-free.dev',COOKIE_SECURE:'true',TLS_DIRECTIVE:'',GATEWAY_PORT:'8089',POSTGRES_PASSWORD:'a'.repeat(64),TEST_DATA_DISPOSABLE:'true'}};
const id='11111111-1111-4111-8111-111111111111';
function inventory(users=[]) {return {tables:[...smokeDataTables,'schema_migrations','system_settings'],counts:Object.fromEntries(smokeDataTables.map(t=>[t,t==='users'?users.length:0])),users,rooms:[],games:[]};}

test('public write smoke refuses shared friends, ECS, missing disposal opt-in and non-ngrok origins',()=>{
  assert.doesNotThrow(()=>assertDisposableSmoke(context));
  for(const value of [
    {...context,name:'friends',env:{...context.env,PROJECT:'avalon-stage7-friends'}},
    {...context,name:'ecs',env:{...context.env,PROJECT:'avalon-ecs'}},
    {...context,env:{...context.env,TEST_DATA_DISPOSABLE:undefined}},
    {...context,env:{...context.env,APP_ORIGIN:'https://game.ccnepower.com'}},
  ]) assert.throws(()=>assertDisposableSmoke(value));
});

test('empty preflight rejects existing histories, accounts or unknown business tables',()=>{
  assert.doesNotThrow(()=>assertOwnedSmokeInventory(inventory(),[]));
  assert.throws(()=>assertOwnedSmokeInventory(inventory([id]),[]),/outside this run/);
  assert.throws(()=>assertOwnedSmokeInventory({...inventory(),counts:{...inventory().counts,games:1}},[],{empty:true}),/not empty/);
  assert.throws(()=>assertOwnedSmokeInventory({...inventory(),tables:[...inventory().tables,'future_private_data']},[]),/Unknown/);
});

test('mixed-run identity preserves all services and rows instead of deleting by nickname',async()=>{
  const events=[];
  await assert.rejects(cleanupDisposableSmoke(context,[id],{
    inspect:async()=>inventory([id,'22222222-2222-4222-8222-222222222222']),
    stopEndpoint:async()=>events.push('endpoint'),stopServices:async()=>events.push('services'),
    reset:async()=>events.push('reset'),
  }),/outside this run/);
  assert.deepEqual(events,[]);
});

test('cleanup stops only its endpoint and services before atomic reset and verifies empty outcome',async()=>{
  const events=[];let inspected=0;
  const result=await cleanupDisposableSmoke(context,[id],{
    inspect:async()=>++inspected===1?inventory([id]):inventory(),
    stopEndpoint:async()=>events.push('endpoint'),stopServices:async()=>events.push('services'),
    reset:async(ids)=>{assert.deepEqual(ids,[id]);events.push('reset');},
  });
  assert.deepEqual(events,['endpoint','services','reset']);assert.equal(result.cleaned,true);
});

test('failed stop or residual data cannot be reported as successful cleanup',async()=>{
  let reset=false;
  await assert.rejects(cleanupDisposableSmoke(context,[id],{
    inspect:async()=>inventory([id]),stopEndpoint:async()=>{},
    stopServices:async()=>{throw new Error('stop failed');},reset:async()=>{reset=true;},
  }),/stop failed/);
  assert.equal(reset,false);
  await assert.rejects(cleanupDisposableSmoke(context,[id],{
    inspect:async()=>inventory([id]),stopEndpoint:async()=>{},stopServices:async()=>{},reset:async()=>{},
  }),/outside this run|not empty/);
});
