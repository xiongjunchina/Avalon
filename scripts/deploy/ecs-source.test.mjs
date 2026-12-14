import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const helper=join(root,'scripts/configure-ecs-source.py'),manifest=join(root,'deploy/runtime-source-paths.json');
function git(cwd,...args){const p=spawnSync('git',args,{cwd,encoding:'utf8',env:{...process.env,GIT_TERMINAL_PROMPT:'0'}});assert.equal(p.status,0,p.stderr);return p.stdout.trim();}
function put(dir,path,content){const file=join(dir,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,content);}
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'avalon-ecs-source-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const remote=join(dir,'remote.git'),source=join(dir,'source'),consumer=join(dir,'consumer');
 git(dir,'init','--bare',remote);git(remote,'config','uploadpack.allowFilter','true');
 git(dir,'init','-b','main',source);git(source,'config','user.name','Source Fixture');git(source,'config','user.email','fixture@invalid');
 put(source,'.gitignore','deploy/.env.ecs\ndeploy/runtime/\ndeploy/backups/\ndeploy/certs/\n*.log\n');
 put(source,'package.json','{"name":"fixture"}\n');put(source,'apps/web/src/main.ts','export const version="base";\n');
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
