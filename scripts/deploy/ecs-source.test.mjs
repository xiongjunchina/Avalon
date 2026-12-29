import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const helper=join(root,'scripts/configure-ecs-source.py'),manifest=join(root,'deploy/runtime-source-paths.json');
function git(cwd,...args){const p=spawnSync('git',args,{cwd,encoding:'utf8',env:{...process.env,GIT_TERMINAL_PROMPT:'0'}});assert.equal(p.status,0,p.stderr);return p.stdout.trim();}
function put(dir,path,content){const file=join(dir,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,content);}
function fixture(t,clean=false){
 const dir=mkdtempSync(join(tmpdir(),'avalon-ecs-source-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const remote=join(dir,'remote.git'),source=join(dir,'source'),consumer=join(dir,'consumer');
 git(dir,'init','--bare',remote);git(remote,'config','uploadpack.allowFilter','true');
 git(dir,'init','-b','main',source);git(source,'config','user.name','Source Fixture');git(source,'config','user.email','fixture@invalid');
 put(source,'.gitignore','deploy/.env.ecs\ndeploy/runtime/\ndeploy/backups/\ndeploy/certs/\n*.log\n');
 put(source,'package.json','{"name":"fixture"}\n');put(source,'apps/web/src/main.ts','export const version="base";\n');
 if(clean)put(source,'deploy/runtime-source-paths.json',readFileSync(manifest));
 put(source,'apps/server/src/index.ts','export const server=true;\n');put(source,'apps/server/migrations/001.sql','SELECT 1;\n');
 put(source,'apps/web/public/needed.webp','runtime');put(source,'apps/web/src/unused.test.ts','excluded-test');
 put(source,'docs/old.png',randomBytes(2*1024*1024));put(source,'skills/notes.md','not-runtime');put(source,'apps/minigame/assets/unused.png','no-ecs');
 git(source,'add','.');git(source,'commit','-m','base');const base=git(source,'rev-parse','HEAD');const oldBlob=git(source,'rev-parse','HEAD:docs/old.png');
 git(source,'remote','add','origin',remote);git(source,'push','origin','main');git(remote,'symbolic-ref','HEAD','refs/heads/main');
 git(dir,'clone','--no-local','file://'+remote,consumer);
 git(source,'rm','docs/old.png');put(source,'apps/web/src/main.ts','export const version="target";\n');put(source,'docs/new-large.png',randomBytes(2*1024*1024));
 put(source,'packages/contracts/src/table-layout/perspective-table-footprint.json','{"version":1}');
 put(source,'packages/contracts/src/role-descriptions.ts','export const roles = [];');
 git(source,'add','.');git(source,'commit','-m','target with generated screenshot');git(source,'push','origin','main');
 const target=git(source,'rev-parse','HEAD'),newBlob=git(source,'rev-parse','HEAD:docs/new-large.png');
 const locals={'deploy/.env.ecs':'SECRET_LOCAL_ENV\n','deploy/runtime/state':'live-runtime\n','deploy/backups/history.dump':'preserve-backup\n','deploy/certs/key.pem':'private-local-cert\n','docs/local.log':'ignored-local-log\n','docs/personal.txt':'untracked-note\n'};
 if(clean)delete locals['docs/personal.txt'];
 for(const [path,body]of Object.entries(locals))put(consumer,path,body);
 const run=(...args)=>spawnSync('python3',[helper,'--repo',consumer,'--manifest',manifest,...args],{cwd:dir,encoding:'utf8',env:{...process.env,GIT_TERMINAL_PROMPT:'0'}});
 return{dir,source,remote,consumer,base,target,oldBlob,newBlob,locals,run};
}
for(const explicit of [true,false])test('minimal source '+(explicit?'explicit filtered fetch':'legacy fetch inherits persistent filter')+' skips new media and preserves local data',t=>{
 const f=fixture(t),origin=git(f.consumer,'config','--get','remote.origin.url');
 const result=f.run();assert.equal(result.status,0,result.stderr);
 assert.equal(git(f.consumer,'config','--get','remote.origin.promisor'),'true');
 assert.equal(git(f.consumer,'config','--get','remote.origin.partialCloneFilter'),'blob:none');
 assert.equal(git(f.consumer,'config','--get','core.sparseCheckoutCone'),'false');
 for(const key of ['merge.stat','diff.renames','status.renames'])assert.equal(git(f.consumer,'config','--get',key),'false');
 git(f.consumer,'fetch','--ipv4','--no-tags',...(explicit?['--filter=blob:none']:[]),'origin','main');
 git(f.consumer,'diff','--name-only',f.base,f.target);
 git(f.consumer,'merge','--ff-only','FETCH_HEAD');
 assert.equal(git(f.consumer,'rev-parse','HEAD'),f.target);assert.equal(readFileSync(join(f.consumer,'apps/web/src/main.ts'),'utf8'),'export const version="target";\n');
 assert.equal(git(f.consumer,'config','--get','remote.origin.url'),origin);
 assert.ok(existsSync(join(f.consumer,'packages/contracts/src/table-layout/perspective-table-footprint.json')));
 assert.ok(existsSync(join(f.consumer,'packages/contracts/src/role-descriptions.ts')));
 assert.equal(existsSync(join(f.consumer,'docs/new-large.png')),false);assert.equal(existsSync(join(f.consumer,'docs/old.png')),false);
 assert.equal(existsSync(join(f.consumer,'apps/web/src/unused.test.ts')),false);assert.equal(existsSync(join(f.consumer,'apps/minigame/assets/unused.png')),false);
 assert.ok(existsSync(join(f.consumer,'apps/web/public/needed.webp')));assert.ok(existsSync(join(f.consumer,'apps/server/migrations/001.sql')));
 const physical=new Set(git(f.consumer,'cat-file','--batch-all-objects','--batch-check=%(objectname)').split('\n'));
 const again=f.run();assert.equal(again.status,0,again.stderr);
 assert.equal(git(f.consumer,'cat-file','--batch-all-objects','--batch-check=%(objectname)').split('\n').includes(f.newBlob),false,'reapply must not lazy-fetch excluded media');
 assert.equal(physical.has(f.newBlob),false,'do not query a missing blob directly: that would lazy-fetch it');assert.equal(physical.has(f.oldBlob),true,'existing history/objects are retained');
 git(f.consumer,'merge-base','--is-ancestor',f.base,f.target);
 for(const [path,body]of Object.entries(f.locals))assert.equal(readFileSync(join(f.consumer,path),'utf8'),body,path);
});
test('dry-run and pattern printing do not change Git configuration or checkout',t=>{
 const f=fixture(t),before=readFileSync(join(f.consumer,'.git/config'),'utf8');
 let r=f.run('--dry-run');assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/blob:none/);
 r=f.run('--print-patterns');assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/\/apps\/web\/src\/\*\*/);assert.doesNotMatch(r.stdout,/^\/docs/m);
 assert.equal(readFileSync(join(f.consumer,'.git/config'),'utf8'),before);assert.ok(existsSync(join(f.consumer,'docs/old.png')));
});
test('dirty tracked files refuse before modifying configuration or local data',t=>{
 const f=fixture(t);put(f.consumer,'apps/web/src/main.ts','USER_CHANGE\n');const before=readFileSync(join(f.consumer,'.git/config'),'utf8');
 const r=f.run();assert.notEqual(r.status,0);assert.match(r.stderr,/未提交|dirty/i);assert.equal(readFileSync(join(f.consumer,'.git/config'),'utf8'),before);
 assert.equal(readFileSync(join(f.consumer,'apps/web/src/main.ts'),'utf8'),'USER_CHANGE\n');for(const [path,body]of Object.entries(f.locals))assert.equal(readFileSync(join(f.consumer,path),'utf8'),body);
});
test('unsupported Git refuses without changing source, config or local data',t=>{
 const f=fixture(t),bin=join(f.dir,'bin');mkdirSync(bin);writeFileSync(join(bin,'git'),'#!/bin/sh\nif [ "$1" = "version" ]; then echo "git version 2.20.0"; exit 0; fi\nexit 90\n',{mode:0o700});
 const before=readFileSync(join(f.consumer,'.git/config'),'utf8');const r=spawnSync('python3',[helper,'--repo',f.consumer,'--manifest',manifest],{encoding:'utf8',env:{...process.env,PATH:bin+':'+process.env.PATH}});
 assert.notEqual(r.status,0);assert.match(r.stderr,/Git.*2\.25|不支持|unsupported/i);assert.equal(readFileSync(join(f.consumer,'.git/config'),'utf8'),before);
 for(const[path,body]of Object.entries(f.locals))assert.equal(readFileSync(join(f.consumer,path),'utf8'),body);
});

test('capability probe ignores a user global commit-signing policy without modifying it',t=>{
 const f=fixture(t),config=join(f.dir,'global.gitconfig');writeFileSync(config,'[commit]\n gpgsign = true\n[gpg]\n program = /bin/false\n');
 const before=readFileSync(config,'utf8');const p=spawnSync('python3',[helper,'--repo',f.consumer,'--manifest',manifest],{encoding:'utf8',env:{...process.env,GIT_CONFIG_GLOBAL:config}});
 assert.equal(p.status,0,p.stderr);assert.equal(readFileSync(config,'utf8'),before);
});
test('a non-main checkout refuses before changing source configuration',t=>{
 const f=fixture(t);git(f.consumer,'checkout','-b','personal-work');const before=readFileSync(join(f.consumer,'.git/config'),'utf8');
 const p=f.run();assert.notEqual(p.status,0);assert.match(p.stderr,/main/);assert.equal(readFileSync(join(f.consumer,'.git/config'),'utf8'),before);
 for(const[path,body]of Object.entries(f.locals))assert.equal(readFileSync(join(f.consumer,path),'utf8'),body);
});
test('manifest retains Docker build dependencies while excluding unrelated source trees',()=>{
 const data=JSON.parse(readFileSync(manifest,'utf8'));
 for(const path of ['package.json','package-lock.json','tsconfig.json','tsconfig.server.json','scripts/build-server.mjs','scripts/migrate.ts','apps/server/package.json','apps/web/package.json','apps/web/index.html','apps/web/vite.config.ts','packages/contracts/package.json','packages/game-core/package.json','deploy/Dockerfile','deploy/Caddyfile','deploy/gateway-entrypoint.sh'])assert.ok(data.files.includes(path),path);
 for(const path of ['apps/server/src','apps/server/migrations','apps/web/src','apps/web/public','packages/contracts/src','packages/game-core/src','deploy/portal/assets'])assert.ok(data.directories.includes(path),path);
 for(const path of [...data.files,...data.directories])assert.doesNotMatch(path,/^(?:docs|skills|artwork|备案素材|output|apps\/minigame)(?:\/|$)/);
});

function updateFixture(t) {
  const f = fixture(t, true);
  const {dir, consumer, remote, base} = f;
  const bin = join(dir,'bin'), log = join(dir,'calls');
  mkdirSync(bin);
  put(consumer,'deploy/runtime/last-successful-deploy',base+'\n');
  writeFileSync(log,'');
  function executable(name, body) {
    writeFileSync(join(bin,name),body,{mode:0o700});
  }
  executable('flock','#!/bin/sh\nexit 0\n');
  executable('sleep','#!/bin/sh\nexit 0\n');
  executable('docker','#!/bin/sh\necho docker >> "$CALLS"\nexit 90\n');
  // Cut a real upload-pack stream after negotiation and before the pack trailer.
  executable('cut-pack',`#!/usr/bin/env python3
import os, subprocess, sys
child = subprocess.Popen(['git-upload-pack', *sys.argv[1:]], stdout=subprocess.PIPE)
while True:
    chunk = os.read(child.stdout.fileno(), 65536)
    if not chunk:
        sys.exit(child.wait())
    if b'PACK' in chunk:
        sys.stdout.buffer.write(chunk[:chunk.index(b'PACK')+8])
        sys.stdout.buffer.flush()
        with open(os.environ['CALLS'],'a') as log:
            log.write('cut\\n')
        child.kill()
        child.wait()
        sys.exit(1)
    sys.stdout.buffer.write(chunk)
    sys.stdout.buffer.flush()
`);
  executable('git',`#!/bin/sh
set -eu
case "$1" in
  cat-file)
    # Emulate older Git that attempts network on a missing batch-check object.
    if [ "$FAULT" = legacy ]; then export GIT_NO_LAZY_FETCH=0; fi ;;
  fetch|-c)
    case " $* " in *" fetch "*) ;; *) exec "$GIT_BINARY" "$@" ;; esac
    if [ "$2" = -h ]; then exec "$GIT_BINARY" "$@"; fi
    case " $* " in *" --stdin "*) step=objects ;; *) step=refs ;; esac
    echo "$step" >> "$CALLS"
    if [ "$step" = objects ]; then
      export GIT_TRACE_PACKET="$CALLS.packets"
      if [ "$FAULT" = incomplete ]; then exit 0; fi
    fi
    if [ "$FAULT" = "$step" ] || { [ "$FAULT" = "once" ] && [ "$step" = objects ] && ! grep -q '^cut$' "$CALLS"; }; then
      exec "$GIT_BINARY" "$@" --upload-pack=cut-pack
    fi ;;
  merge)
    [ "$GIT_NO_LAZY_FETCH" = 1 ] && [ "$GIT_ALLOW_PROTOCOL" = "" ] || exit 91
    echo offline >> "$CALLS"
    mv "$REMOTE" "$REMOTE.disconnected" ;;
esac
exec "$GIT_BINARY" "$@"
`);
  const gitBinary = spawnSync('sh',['-c','command -v git'],{encoding:'utf8'}).stdout.trim();
  function update(fault, ...options) {
    writeFileSync(log,'');
    const result = spawnSync('bash',[join(root,'scripts/update-ecs.sh'),...options],{
      cwd:dir,encoding:'utf8',timeout:30000,
      env:{...process.env,AVALON_DIR:consumer,AVALON_CI_REPOSITORY:'',PATH:bin+':'+process.env.PATH,
           CALLS:log,FAULT:fault,REMOTE:remote,GIT_BINARY:gitBinary}
    });
    assert.ifError(result.error);
    const calls = readFileSync(log,'utf8').trim().split('\n').filter(Boolean);
    assert.ok(!calls.includes('docker'));
    assert.equal(readFileSync(join(consumer,'deploy/runtime/last-successful-deploy'),'utf8'),base+'\n');
    for (const [name,bytes] of Object.entries(f.locals)) {
      assert.equal(readFileSync(join(consumer,name),'utf8'),bytes,name);
    }
    return {...result,calls};
  }
  return {...f,update,packets:()=>readFileSync(log+'.packets','utf8')};
}

test('runtime blob fetch does not advertise the already fetched commit as complete', t=>{
  const f=updateFixture(t);
  // Model a retry with origin/main already pointing at a blobless target.
  assert.equal(f.run().status,0);
  git(f.consumer,'fetch','--filter=blob:none','origin','main');
  assert.equal(git(f.consumer,'rev-parse','origin/main'),f.target);
  const blob=git(f.source,'rev-parse',f.target+':apps/web/src/main.ts');
  const localObjects=()=>git(f.consumer,'cat-file','--batch-all-objects','--batch-check=%(objectname)').split('\n');
  assert.ok(!localObjects().includes(blob));
  const result=f.update('','--source-only');
  assert.equal(result.status,0,result.stderr);
  const packets=f.packets();
  // Local upload-pack may serve the blob even when GitHub omits it. Check
  // the actual protocol exchange instead of relying on checkout success.
  assert.match(packets,new RegExp('fetch> want '+blob));
  assert.doesNotMatch(packets,/fetch> have /);
  assert.ok(localObjects().includes(blob));
  assert.ok(!localObjects().includes(f.newBlob));
  assert.equal(git(f.consumer,'rev-parse','HEAD'),f.target);
  assert.equal(git(f.consumer,'status','--porcelain'),'');
});

test('successful transport with missing blobs is retried before any checkout', t=>{
  const f=updateFixture(t);
  const attempt=f.update('incomplete','--if-changed');
  assert.notEqual(attempt.status,0);
  assert.match(attempt.stderr,/仍缺少/);
  assert.deepEqual(attempt.calls,['refs','objects','objects','objects']);
  assert.equal(git(f.consumer,'rev-parse','HEAD'),f.base);
  assert.equal(git(f.consumer,'status','--porcelain'),'');
  const retry=f.update('','--source-only');
  assert.equal(retry.status,0,retry.stderr);
  assert.equal(git(f.consumer,'rev-parse','HEAD'),f.target);
});

for (const fault of ['refs','objects']) test('interrupted real '+fault+' download leaves a clean checkout and reruns without repair', t=>{
  const f=updateFixture(t);
  const attempt=f.update(fault,...(fault==='refs'?['--if-changed']:[]));
  assert.notEqual(attempt.status,0);
  assert.match(attempt.stderr,/early EOF|unexpected disconnect|remote end hung up/i);
  assert.equal(attempt.calls.filter(c=>c==='cut').length,3,attempt.stderr);
  assert.ok(!attempt.calls.includes('offline'));
  assert.equal(git(f.consumer,'rev-parse','HEAD'),f.base);
  assert.equal(git(f.consumer,'status','--porcelain'),'');
  assert.equal(readFileSync(join(f.consumer,'apps/web/src/main.ts'),'utf8'),'export const version="base";\n');
  assert.ok(!existsSync(join(f.consumer,'packages/contracts/src/role-descriptions.ts')));
  const retry=f.update('','--source-only');
  assert.equal(retry.status,0,retry.stderr);
  assert.deepEqual(retry.calls,['refs','objects','offline']);
  assert.equal(git(f.consumer,'status','--porcelain'),'');
  assert.equal(git(f.consumer,'rev-parse','HEAD'),f.target);
  assert.equal(readFileSync(join(f.consumer,'apps/web/src/main.ts'),'utf8'),'export const version="target";\n');
  assert.ok(existsSync(join(f.consumer,'packages/contracts/src/role-descriptions.ts')));
  assert.ok(!git(f.consumer,'cat-file','--batch-all-objects','--batch-check=%(objectname)').includes(f.newBlob));
});

test('a transient upload-pack interruption recovers during the same update', t=>{
  const f=updateFixture(t);
  const result=f.update('once','--source-only');
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(result.calls,['refs','objects','cut','objects','offline']);
  assert.equal(git(f.consumer,'rev-parse','HEAD'),f.target);
});

test('a Git client without lazy-fetch suppression can stage a filtered update', t=>{
  const f=updateFixture(t);
  const result=f.update('legacy','--source-only');
  assert.equal(result.status,0,result.stderr);
  assert.equal(git(f.consumer,'rev-parse','HEAD'),f.target);
  assert.ok(!git(f.consumer,'cat-file','--batch-all-objects','--batch-check=%(objectname)').includes(f.newBlob));
});

for (const [local,incoming] of [
  ['local.log','local.log'], ['local.log','local.log/sub.ts'], ['local/data.log','local'],
]) test('protect ignored local '+local+' from incoming '+incoming, t=>{
  const f=updateFixture(t);
  const path='apps/web/src/'+incoming;
  put(f.consumer,'apps/web/src/'+local,'private file\n');
  put(f.source,path,'incoming file\n');
  git(f.source,'add','-f',path);
  git(f.source,'commit','-m','path collision');
  git(f.source,'push','origin','main');
  const result=f.update('','--source-only');
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/本地文件冲突/);
  assert.ok(!result.calls.includes('offline'));
  assert.equal(git(f.consumer,'rev-parse','HEAD'),f.base);
  assert.equal(readFileSync(join(f.consumer,'apps/web/src/'+local),'utf8'),'private file\n');
});

test('lost current blobs and skipped trees are repaired offline only from verified content', t=>{
  const f=fixture(t,true);
  assert.equal(f.run().status,0);
  const raw=git(f.consumer,'cat-file','commit','HEAD')+'\n';
  renameSync(join(f.consumer,'.git/objects'),join(f.dir,'saved-objects'));
  mkdirSync(join(f.consumer,'.git/objects'));
  const oid=spawnSync('git',['hash-object','-t','commit','-w','--stdin'],{cwd:f.consumer,input:raw,encoding:'utf8'});
  assert.equal(oid.stdout.trim(),f.base);
  renameSync(f.remote,f.remote+'.disconnected');
  const repair=f.run('--prepare-update');
  assert.equal(repair.status,0,repair.stderr);
  assert.match(repair.stdout,/补齐 HEAD 目录树/);
  assert.match(repair.stdout,/补齐 \d+ 个运行对象/);
  assert.equal(git(f.consumer,'status','--porcelain'),'');
  assert.equal(git(f.consumer,'rev-parse','HEAD'),f.base);
  assert.equal(git(f.consumer,'cat-file','-p','HEAD:apps/server/migrations/001.sql'),'SELECT 1;');
  assert.ok(!git(f.consumer,'cat-file','--batch-all-objects','--batch-check=%(objectname)').includes(f.oldBlob));
});

for (const dirty of ['staged','modified','untracked']) test('preserves '+dirty+' server-side changes before any transfer', t=>{
  const f=updateFixture(t);
  const path=dirty==='untracked'?'local-note':'apps/web/src/main.ts';
  put(f.consumer,path,'local edit\n');
  if (dirty==='staged') git(f.consumer,'add',path);
  const before=git(f.consumer,'status','--porcelain');
  const result=f.update('','--source-only');
  assert.notEqual(result.status,0);
  assert.deepEqual(result.calls,[]);
  assert.equal(git(f.consumer,'status','--porcelain'),before);
  assert.equal(readFileSync(join(f.consumer,path),'utf8'),'local edit\n');
});

test('incoming tracked private paths stop before downloading or merging any blobs', t=>{
  const f=updateFixture(t);
  put(f.source,'deploy/.env.ecs','do not install');
  git(f.source,'add','-f','deploy/.env.ecs');
  git(f.source,'commit','-m','accidentally tracked local configuration');
  git(f.source,'push','origin','main');
  const result=f.update('','--source-only');
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/受保护/);
  assert.deepEqual(result.calls,['refs']);
  assert.equal(git(f.consumer,'rev-parse','HEAD'),f.base);
});
