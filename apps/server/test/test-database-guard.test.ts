import {test} from 'node:test';
import assert from 'node:assert/strict';
import {requireIsolatedTestDatabase,assertConnectedTestDatabase} from './test-database-guard.js';
import {jobDatabase} from './ci-fixture.js';

const isolated='postgresql://test-user:private-password@isolated-pg:5432/avalon_test_123456abcdef';
test('Actions persistence accepts only the current job service and run-specific database',()=>{
  const env={
    GITHUB_ACTIONS:'true', GITHUB_RUN_ID:'98765', GITHUB_RUN_ATTEMPT:'2',
    AVALON_TEST_DATABASE:'1', AVALON_TEST_RUN_ID:'gha-98765-2',
    DATABASE_URL:'postgresql://avalon_ci:disposable@postgres:5432/avalon_test_0000000000987652',
  };
  assert.equal(jobDatabase(env).database,'avalon_test_0000000000987652');
  for(const override of [
    {GITHUB_ACTIONS:'false'}, {GITHUB_RUN_ATTEMPT:'3'}, {AVALON_TEST_RUN_ID:'gha-98765-1'},
    {DATABASE_URL:env.DATABASE_URL.replace('@postgres:', '@another-service:')},
    {DATABASE_URL:env.DATABASE_URL+'?host=other'}, {DATABASE_URL:env.DATABASE_URL+'0'},
  ])assert.throws(()=>jobDatabase({...env,...override}),/Actions job/);
});
test('database fixture requires explicit opt-in and a complete isolated database URL before connecting',()=>{
  for(const env of [{},{DATABASE_URL:isolated},{AVALON_TEST_DATABASE:'true',DATABASE_URL:isolated},{AVALON_TEST_DATABASE:'1'}])
    assert.throws(()=>requireIsolatedTestDatabase(env),/isolated test database/);
  assert.deepEqual(requireIsolatedTestDatabase({AVALON_TEST_DATABASE:'1',DATABASE_URL:isolated}),
    {connectionString:isolated,database:'avalon_test_123456abcdef'});
});
test('production, default, schema-only, malformed and redirected-schema URLs cannot authorize database writes',()=>{
  for(const value of [
    'postgresql://test-user:private-password@isolated-pg/avalon',
    'postgresql://test-user:private-password@isolated-pg/postgres',
    'postgresql://test-user:private-password@isolated-pg/template0',
    'postgresql://test-user:private-password@isolated-pg/template1',
    'postgresql://test-user:private-password@isolated-pg/avalon?options=-c%20search_path%3Davalon_test_123456abcdef',
    'postgresql://test-user:private-password@isolated-pg/avalon_test_abc',
    'postgresql://test-user:private-password@isolated-pg/avalon_test_123456abcdef/extra',
    'mysql://test-user:private-password@isolated-pg/avalon_test_123456abcdef',
    'not a URL with private-password',
    isolated+'?options=-c%20search_path%3Dpublic',
  ]) assert.throws(()=>requireIsolatedTestDatabase({AVALON_TEST_DATABASE:'1',DATABASE_URL:value}),error=>{
    assert.ok(error instanceof Error);assert.ok(!error.message.includes('private-password'));return true;
  });
});
test('current_database must match the explicitly authorized database before fixture DDL',()=>{
  assert.doesNotThrow(()=>assertConnectedTestDatabase('avalon_test_123456abcdef','avalon_test_123456abcdef'));
  for(const actual of ['avalon','postgres','avalon_test_abcdef123456',undefined])
    assert.throws(()=>assertConnectedTestDatabase('avalon_test_123456abcdef',actual),/Connected database/);
});
test('database fixture rejects a production database before allocating cleanup resources',async()=>{
  const {database}=await import('./helpers.js');
  const previousUrl=process.env.DATABASE_URL,previousOptIn=process.env.AVALON_TEST_DATABASE;
  process.env.DATABASE_URL='postgresql://test-user:private-password@127.0.0.1:1/avalon';
  process.env.AVALON_TEST_DATABASE='1';
  let registered=0;
  try{
    await assert.rejects(database({after:()=>{registered++;}}),/isolated test database/);
    assert.equal(registered,0);
  }finally{
    if(previousUrl===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=previousUrl;
    if(previousOptIn===undefined)delete process.env.AVALON_TEST_DATABASE;else process.env.AVALON_TEST_DATABASE=previousOptIn;
  }
});
