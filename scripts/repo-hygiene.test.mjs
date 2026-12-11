import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,chmodSync,rmSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const checker=fileURLToPath(new URL('./check-repo-hygiene.mjs',import.meta.url));
const hookSetup=fileURLToPath(new URL('./setup-repo-hooks.mjs',import.meta.url));
const hookRoot=fileURLToPath(new URL('../.githooks/',import.meta.url));

test('Docker exclude patterns remain printable ASCII for ECS BuildKit metadata',()=>{
  // Some BuildKit versions send these patterns as non-binary gRPC metadata.
  // Comments are not transmitted, so this restriction applies only to rules.
  const contents=readFileSync(new URL('../.dockerignore',import.meta.url),'utf8').replace(/^\uFEFF/,'');
  const invalid=contents.split(/\r?\n/).flatMap((line,index)=>{
    const rule=line.trim();
    return !line.startsWith('#')&&rule&&/[^\x20-\x7e]/.test(rule)?[{line:index+1,rule}]:[];
  });
  assert.deepEqual(invalid,[],'Docker exclude-patterns metadata must use printable ASCII; keep non-runtime directories out via the source allowlist');
});

function repository(t){
  const cwd=mkdtempSync(join(tmpdir(),'avalon-hygiene-'));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const env={...process.env,GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_SYSTEM:'/dev/null'};
  const git=(...args)=>execFileSync('git',['-c','core.hooksPath=/dev/null','-c','commit.gpgsign=false','-c','user.name=Hygiene Test','-c','user.email=hygiene@example.invalid',...args],{cwd,env,stdio:'pipe'});
  git('init','-q','--initial-branch=main');
  const write=(path,contents='fixture')=>{const file=join(cwd,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,contents);};
  const check=(...args)=>spawnSync(process.execPath,[checker,...args],{cwd,env,encoding:'utf8'});
  return {cwd,git,write,check,env};
}

test('runtime media, useful documents and developer scripts remain trackable',t=>{
  const {git,write,check}=repository(t);
  for(const path of ['apps/web/public/art/scenes/table.png','apps/web/public/audio/theme.mp3','apps/minigame/assets/emblems/card.png','deploy/portal/assets/cover.webp','apps/web/test/fixtures/vote.png','apps/web/test/fixtures/response.json','docs/architecture.md','docs/architecture.svg','docs/archives/external-archive-manifest.json','docs/arena-qa-20261211/render.mjs','scripts/ui/verify.ts','skills/avalon-ui/assets/approved-battle-buttons-c.png','skills/avalon-ui/assets/approved-web-battle-layout.webp','skills/avalon-ui/assets/approved-scheme6-mobile.webp'])write(path);
  git('add','.');assert.equal(check().status,0);
});

test('tracked evidence, logs, recordings, preview packages and original drafts are rejected',t=>{
  const {git,write,check}=repository(t);
  const paths=['docs/arena-qa-20261211/after.png','docs/arena-qa-20261211/canvas-results.json','docs/arena-qa-20261211/sources.sha256','docs/arena-qa-20261211/postgres-tests.txt','docs/web-results.json','recordings/play.mov','preview/minigame.zip','debug.log','output/report.md','备案素材/review.pdf','artwork/master.psd','prototype/index.html','skills/avalon-ui/assets/approved.png'];
  for(const path of paths)write(path);git('add','.');
  const result=check();assert.equal(result.status,1);
  for(const path of paths)assert.ok(result.stdout.includes(path),path);
});

test('the gate reads neither old history nor untracked user files',t=>{
  const {git,write,check}=repository(t);
  write('docs/old-evidence.png');git('add','.');git('commit','-qm','old evidence');
  git('rm','docs/old-evidence.png');write('README.md','current source');git('add','.');git('commit','-qm','archive old evidence');
  write('private-user-material.mov','untracked user content');
  const result=check('--head');assert.equal(result.status,0);assert.ok(!result.stdout.includes('private-user-material'));
});

test('only explicit worktree mode tolerates pending deletion; CI still checks the committed tree',t=>{
  const {cwd,git,write,check}=repository(t);
  write('docs/evidence.png');git('add','.');git('commit','-qm','tracked evidence');
  unlinkSync(join(cwd,'docs/evidence.png'));
  assert.equal(check().status,1,'index must still reject a tracked missing file');
  assert.equal(check('--head').status,1,'CI must not skip a tracked missing file');
  assert.equal(check('--worktree').status,0,'local pending cleanup can be checked explicitly');
  git('add','-u');assert.equal(check().status,0,'staged cleanup is valid in the index');
  assert.equal(check('--head').status,1,'a staged deletion is not yet a clean committed HEAD');
  git('commit','-qm','archive evidence');assert.equal(check('--head').status,0);
});

test('hook setup never overrides configured or legacy user hooks',t=>{
  const {cwd,git,write,env}=repository(t);
  write('scripts/check-repo-hygiene.mjs',readFileSync(checker));
  for(const hook of ['pre-commit','pre-push'])write('.githooks/'+hook,'#!/bin/sh\nexit 0\n');
  const setup=()=>spawnSync(process.execPath,[hookSetup],{cwd,env,encoding:'utf8'});
  assert.equal(setup().status,0);assert.equal(git('config','--local','--get','core.hooksPath').toString().trim(),'.githooks');
  assert.equal(setup().status,0,'installation is idempotent');
  git('config','--local','core.hooksPath','custom-user-hooks');assert.equal(setup().status,1);
  assert.equal(git('config','--local','--get','core.hooksPath').toString().trim(),'custom-user-hooks');
  git('config','--local','--unset','core.hooksPath');write('.git/hooks/pre-commit','#!/bin/sh\nexit 0\n');
  assert.equal(setup().status,1,'a legacy hook must not be silently disabled');
});

test('pre-commit and pre-push stop newly tracked evidence before it leaves a clone',t=>{
  const {cwd,git,write,env}=repository(t);
  write('scripts/check-repo-hygiene.mjs',readFileSync(checker));
  for(const hook of ['pre-commit','pre-push']){write('.githooks/'+hook,readFileSync(join(hookRoot,hook)));chmodSync(join(cwd,'.githooks',hook),0o755);}
  git('config','--local','core.hooksPath','.githooks');write('docs/new-evidence.png');git('add','.');
  const attempt=spawnSync('git',['-c','commit.gpgsign=false','-c','user.name=Hygiene Test','-c','user.email=hygiene@example.invalid','commit','-qm','bad evidence'],{cwd,env,encoding:'utf8'});
  assert.equal(attempt.status,1,'pre-commit must block evidence in the index');
  git('commit','-qm','simulate a commit made with bypassed local hooks');
  assert.equal(spawnSync('sh',['.githooks/pre-push'],{cwd,env}).status,1,'pre-push must reject the bad HEAD without network access');
  git('rm','docs/new-evidence.png');git('commit','-qm','archive evidence');
  assert.equal(spawnSync('sh',['.githooks/pre-push'],{cwd,env}).status,0);
});
