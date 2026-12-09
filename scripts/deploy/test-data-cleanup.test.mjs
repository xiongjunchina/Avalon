import test from 'node:test';
import assert from 'node:assert/strict';
import { expectedAfterCleanup, verifyPreserved, checkForeignKeys } from './test-data-cleanup.mjs';

test('cleanup preserves real users, game history and cross-user audit rows byte for byte',()=>{
  const before={users:[{id:'test',nickname:'验收'},{id:'real',nickname:'真实'}],games:[{id:'tg',state:{players:[{id:'test'}]}},{id:'rg',state:{winner:'good'}}],game_participants:[{game_id:'tg',user_id:'test'},{game_id:'rg',user_id:'real'}],rooms:[{id:'tr'},{id:'rr'}],content_safety_reviews:[{id:'review',user_id:'real',status:'pending'}]};
  const after=expectedAfterCleanup(before,{userIds:['test'],gameIds:['tg'],roomIds:['tr']});
  assert.deepEqual(after,{users:[{id:'real',nickname:'真实'}],games:[{id:'rg',state:{winner:'good'}}],game_participants:[{game_id:'rg',user_id:'real'}],rooms:[{id:'rr'}],content_safety_reviews:[{id:'review',user_id:'real',status:'pending'}]});
  assert.doesNotThrow(()=>verifyPreserved(after,structuredClone(after)));
  const changed=structuredClone(after); changed.games[0].state.winner='evil';
  assert.throws(()=>verifyPreserved(after,changed),/games/);
});
test('unknown inbound cascade prevents cleanup',()=>{
  const fk={table_schema:'public',target_schema:'public',table:'sessions',target:'users',columns:['user_id']};
  assert.doesNotThrow(()=>checkForeignKeys([fk]));
  assert.throws(()=>checkForeignKeys([{...fk,table_schema:'untracked_history'}]),/Unknown/);
  assert.throws(()=>checkForeignKeys([{...fk,columns:'{user_id}'}]),/Unknown/);
  assert.throws(()=>checkForeignKeys([{table:'new_real_history',target:'users',columns:['owner_id'],target_columns:['id']}]),/Unknown/);
  assert.throws(()=>checkForeignKeys([{table:'sessions',target:'users',columns:['unexpected_owner'],target_columns:['id']}]),/Unknown/);
});
