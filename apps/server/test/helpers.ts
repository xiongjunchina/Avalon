import { randomBytes } from 'node:crypto';
import { Socket } from 'node:net';
import { Pool } from 'pg';
import { migrate } from '../src/db.js';
import { requireIsolatedTestDatabase, assertConnectedTestDatabase } from './test-database-guard.js';
import { installJobLedger, jobDatabase, logJobResources } from './ci-fixture.js';
import { PostgresStore } from '../src/store.js';
import { buildApp } from '../src/app.js';

export const origin='http://localhost:5173';
export const headers={origin,'x-avalon-request':'1'};
export const localSocket=()=>Object.defineProperty(new Socket(),'remoteAddress',{value:'127.0.0.1'});
function fixturePool(connectionString:string,schema?:string) {
  // Use the captured, validated URL directly: test setup must never load .env.
  const pool=new Pool({connectionString,options:schema?`-c search_path=${schema}`:undefined,
    max:10,connectionTimeoutMillis:3000,idleTimeoutMillis:10000,statement_timeout:5000,
    application_name:schema??'avalon_test_admin'});
  pool.on('error',()=>{});
  return pool;
}
export async function database(t:{after:(fn:()=>Promise<void>)=>void}) {
  const inActions = process.env.GITHUB_ACTIONS === 'true';
  const target=inActions ? jobDatabase(process.env) : requireIsolatedTestDatabase(process.env);
  // Opt into the same immutable creation ledger on a local, run-specific disposable database.
  const runId=process.env.AVALON_TEST_RUN_ID;
  const audit=inActions || (!!runId && /^[a-f0-9]{12,32}$/.test(runId) && target.database==='avalon_test_'+runId);
  const schema=`avalon_test_${randomBytes(8).toString('hex')}`;
  const admin=fixturePool(target.connectionString);
  let pool:Pool|undefined,created=false,disposed=false,ledger=false;
  const cleanup=async()=>{
    if(disposed)return;disposed=true;
    const failures:unknown[]=[];
    try{await pool?.end();}catch(error){failures.push(error);}
    if(created){
      try{
        if(ledger) {
          await logJobResources(admin,schema);
          for(const table of ['users','rooms','games','dedicated_rooms']) {
            const untracked=await admin.query(`SELECT id FROM "${schema}".${table}
              EXCEPT SELECT id FROM "${schema}".fixture_resources WHERE kind=$1`,[table]);
            if(untracked.rowCount)throw new Error(`Untracked ${table} in ${schema}; fixture preserved.`);
          }
        }
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        if(audit){
          const removed=(await admin.query('SELECT to_regnamespace($1) IS NULL AS removed',[schema])).rows[0].removed;
          console.log(JSON.stringify({runId:process.env.AVALON_TEST_RUN_ID,schema,removed}));
          if(!removed)throw new Error(`Fixture schema remains: ${schema}`);
        }
      }catch(error){failures.push(error);}
    }
    try{await admin.end();}catch(error){failures.push(error);}
    if(failures.length)throw new AggregateError(failures,'Isolated test fixture cleanup failed.');
  };
  t.after(cleanup);
  try{
    const actual=(await admin.query('SELECT current_database() AS database')).rows[0]?.database;
    assertConnectedTestDatabase(target.database,actual);
    await admin.query(`CREATE SCHEMA "${schema}"`);created=true;
    pool=fixturePool(target.connectionString,schema);await migrate(pool);
    if(audit){await installJobLedger(pool);ledger=true;}
    let timestamp=Date.now();
    const now=()=>timestamp;
    let store=new PostgresStore(pool,now);
    // A process restart discards every old connection, even if pg has not
    // delivered all of their disconnect events yet. Cleanup owns the new pool.
    const reconnect=async()=>{
      await store.pool.end();
      pool=fixturePool(target.connectionString,schema);
      await migrate(pool,{exclusive:true});
      store=new PostgresStore(pool,now);
    };
    return {get pool(){return store.pool;},get store(){return store;},
      admin,schema,reconnect,advance:(ms:number)=>{timestamp+=ms;},now};
  }catch(error){
    try{await cleanup();}catch(cleanupError){throw new AggregateError([error,cleanupError],'Isolated test fixture initialization and cleanup failed.');}
    throw error;
  }
}
export async function service(t:{after:(fn:()=>Promise<void>)=>void}) {
  // Register cleanup before application startup, including failed ready/build.
  const cleanups:(()=>Promise<void>)[]=[];
  const db=await database({after:fn=>cleanups.push(fn)});
  let current:Awaited<ReturnType<typeof buildApp>>|undefined,disposed=false;
  const cleanup=async()=>{
    if(disposed)return;disposed=true;
    try{await current?.app.close();}finally{for(const fn of cleanups)await fn();}
  };
  t.after(cleanup);
  const start=async()=>{
    current=await buildApp({store:db.store,maintenanceMs:600000});
    await current.app.ready();
  };
  try{await start();}
  catch(error){try{await cleanup();}catch(cleanupError){throw new AggregateError([error,cleanupError],'Isolated test service initialization and cleanup failed.');}throw error;}
  return {
    admin:db.admin,schema:db.schema,advance:db.advance,now:db.now,
    get store(){return db.store;},get pool(){return db.pool;},
    get app(){return current!.app;},get ownershipLost(){return current!.ownershipLost;},
    restart:async({freshPool=false}={})=>{
      await current!.app.close();
      current=undefined;
      if(freshPool)await db.reconnect();
      await start();
    }
  };
}
