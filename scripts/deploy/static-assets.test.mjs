import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {spawn,spawnSync} from 'node:child_process';

test('static resources have an exclusive file handler, and missing files are not cached HTML',async()=>{
  const source=await readFile(new URL('../../deploy/Caddyfile',import.meta.url),'utf8');
  const blocks=[...source.matchAll(/handle @assets \{([\s\S]*?)\n    \}/g)].map(match=>match[1]);
  assert.equal(blocks.length,2,'root and /avalon/ static assets must bypass SPA fallback');
  for(const block of blocks){assert.match(block,/file_server/);assert.doesNotMatch(block,/try_files/);}
  assert.match(source,/handle_errors 404 \{[\s\S]*?Cache-Control "no-store"[\s\S]*?respond "Not found" 404/);
});

test('real gateway returns 404/no-store for stale asset hashes at root and /avalon/',{skip:!process.env.CADDY_BIN&&'Set CADDY_BIN for the local gateway integration',timeout:10000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'avalon-static-assets-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,'assets'));await writeFile(join(dir,'index.html'),'<html>SPA shell</html>');await writeFile(join(dir,'assets/current.js'),'console.log("current")');
  const listener=createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
  const config=(await readFile(new URL('../../deploy/Caddyfile',import.meta.url),'utf8')).replaceAll('root * /srv',`root * "${dir}"`);
  const path=join(dir,'Caddyfile');await writeFile(path,config);
  const env={...process.env,SITE_ADDRESS:`http://127.0.0.1:${port}`,HTTPS_GLOBAL_OPTIONS:'auto_https off',TLS_DIRECTIVE:'',LOCAL_SNI:'',CLIENT_IP_SOURCE:'{remote_host}',CLIENT_PROTO_SOURCE:'{scheme}',XDG_DATA_HOME:join(dir,'data'),XDG_CONFIG_HOME:join(dir,'config')};
  const validation=spawnSync(process.env.CADDY_BIN,['validate','--config',path,'--adapter','caddyfile'],{env,encoding:'utf8'});assert.equal(validation.status,0,validation.stderr);
  const child=spawn(process.env.CADDY_BIN,['run','--config',path,'--adapter','caddyfile'],{env,stdio:['ignore','ignore','pipe']});let stderr='';child.stderr.on('data',data=>stderr+=data);
  t.after(async()=>{if(child.exitCode===null){child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));}});
  const origin=`http://127.0.0.1:${port}`;
  for(let attempt=0;attempt<50;attempt++){try{await fetch(origin);break;}catch{if(child.exitCode!==null)assert.fail(stderr);await new Promise(resolve=>setTimeout(resolve,30));}}
  for(const prefix of ['', '/avalon']){
    for(const asset of ['/assets/old-hash.js','/art/missing.webp','/audio/missing.mp3']){
      const response=await fetch(origin+prefix+asset);
      assert.equal(response.status,404,asset);assert.equal(response.headers.get('cache-control'),'no-store');assert.doesNotMatch(await response.text(),/SPA shell/);
    }
    const current=await fetch(origin+prefix+'/assets/current.js');assert.equal(current.status,200);assert.equal(current.headers.get('cache-control'),'public, max-age=86400');assert.match(current.headers.get('content-type'),/javascript/);
    const route=await fetch(origin+prefix+'/room/invite');assert.equal(route.status,200);assert.equal(route.headers.get('cache-control'),'no-cache');assert.match(await route.text(),/SPA shell/);
  }
});
