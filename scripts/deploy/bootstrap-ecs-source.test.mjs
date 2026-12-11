import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, copyFileSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const source=fileURLToPath(new URL('../bootstrap-ecs-source.sh',import.meta.url));
function run(t,{timer=true,fail=false,locked=false}={}) {
  const root=mkdtempSync(join(tmpdir(),'avalon-source-bootstrap-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const kit=join(root,'kit'), repo=join(root,'repo'), bin=join(root,'bin'), log=join(root,'commands');
  for(const dir of [kit,repo,bin])mkdirSync(dir);
  copyFileSync(source,join(kit,'bootstrap-ecs-source.sh'));
  writeFileSync(join(kit,'runtime-source-paths.json'),'{}');
  writeFileSync(join(kit,'configure-ecs-source.py'),`import os,sys\nwith open(os.environ['CALL_LOG'],'a') as f: f.write('configure '+ ' '.join(sys.argv[1:])+'\\n')\nsys.exit(${fail?'1':'0'})\n`);
  writeFileSync(join(bin,'systemctl'),`#!/bin/sh\necho "systemctl $*" >> "$CALL_LOG"\ncase "$1" in is-active) exit ${timer?'0':'1'};; show) echo failed;; esac\n`,{mode:0o700});
  writeFileSync(join(bin,'flock'),`#!/bin/sh\necho "flock $*" >> "$CALL_LOG"\nexit ${locked?'1':'0'}\n`,{mode:0o700});
  const entry=join(root,'update-avalon.sh');
  writeFileSync(entry,'echo "update $*" >> "$CALL_LOG"\n');
  const result=spawnSync('bash',[join(kit,'bootstrap-ecs-source.sh')],{encoding:'utf8',env:{...process.env,PATH:`${bin}:${process.env.PATH}`,AVALON_DIR:repo,AVALON_UPDATE_ENTRY:entry,CALL_LOG:log}});
  const calls=readFileSync(log,'utf8').trim().split('\n');
  return {result,calls,repo};
}
test('bootstrap configures under lock before the original entry, then restores only the timer',t=>{
  const {result,calls,repo}=run(t);
  assert.equal(result.status,0,result.stderr);
  const config=calls.findIndex(c=>c.startsWith('configure '));
  assert.ok(config>calls.indexOf('flock -w 30 9'));
  assert.ok(calls[config].includes(`--repo ${repo} --manifest `));
  assert.ok(calls.indexOf('flock -u 9')>config);
  assert.ok(calls.indexOf('update --if-changed')>calls.indexOf('flock -u 9'));
  assert.ok(calls.indexOf('systemctl stop avalon-auto-update.timer')<config);
  assert.equal(calls.at(-1),'systemctl start avalon-auto-update.timer');
  assert.ok(!calls.some(c=>/systemctl (?:stop|restart).*service|docker/.test(c)));
});
test('failed source configuration restores the timer and never invokes deployment',t=>{
  const {result,calls}=run(t,{fail:true});
  assert.notEqual(result.status,0);
  assert.ok(!calls.some(c=>c.startsWith('update ')));
  assert.equal(calls.at(-1),'systemctl start avalon-auto-update.timer');
});
test('an already inactive timer remains inactive',t=>{
  const {result,calls}=run(t,{timer:false});
  assert.equal(result.status,0,result.stderr);
  assert.ok(!calls.some(c=>c.startsWith('systemctl start ')||c.startsWith('systemctl stop ')));
});
test('a busy release lock prevents both configuration and deployment',t=>{
  const {result,calls}=run(t,{locked:true});
  assert.notEqual(result.status,0);
  assert.ok(!calls.some(c=>c.startsWith('configure ')||c.startsWith('update ')));
});
