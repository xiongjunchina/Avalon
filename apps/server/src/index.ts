import { buildApp } from './app.js';
import { createPool, migrate } from './db.js';
import { PostgresStore } from './store.js';
import { runtimeConfig } from './config.js';
const pool=createPool();
try {
  const config=runtimeConfig(process.env);
  await migrate(pool,{exclusive:true});
  const {app,ownershipLost}=await buildApp({store:new PostgresStore(pool),...config});
  await app.listen({host:config.host,port:config.port});
  console.log('Avalon ready: PostgreSQL persistence enabled.');
  let stopping=false;
  async function shutdown(code: number) {
    if(stopping)return;
    stopping=true;
    // Leave headroom inside Compose's 30s grace period, even on a stalled DB.
    setTimeout(()=>process.exit(1),25_000).unref();
    try {
      await app.close();
      await pool.end();
      process.exit(code);
    } catch {
      console.error('Avalon shutdown failed.');
      process.exit(1);
    }
  }
  for(const signal of ['SIGINT','SIGTERM'] as const)process.on(signal,()=>void shutdown(0));
  void ownershipLost.then(()=>{
    // Never continue under a replacement DB session without the ownership lock.
    console.error('Avalon database ownership lost. Exiting for a clean restart.');
    return shutdown(1);
  });
}catch{console.error('Avalon startup failed. Check origin/cookie/proxy configuration, database, migrations, server ownership and port.');await pool.end();process.exitCode=1;}
