#!/usr/bin/env node
import {execFileSync} from 'node:child_process';

const modes=new Set(['--index','--head','--worktree']);
const args=process.argv.slice(2);
if(args.length>1||args.length===1&&!modes.has(args[0])){
  console.error('用法：node scripts/check-repo-hygiene.mjs [--index|--head|--worktree]');
  process.exitCode=2;
}else{
  const mode=args[0]??'--index';
  const git=(...command)=>execFileSync('git',command,{encoding:'utf8',env:{...process.env,GIT_OPTIONAL_LOCKS:'0'},stdio:['ignore','pipe','pipe']}).split('\0').filter(Boolean);
  try{
    const tracked=git(...(mode==='--head'?['ls-tree','-r','--name-only','-z','HEAD']:['ls-files','--cached','-z']));
    const deleted=mode==='--worktree'?new Set(git('ls-files','--deleted','-z')):new Set();
    const violations=tracked.filter(path=>!deleted.has(path)).map(path=>({path,reason:violation(path)})).filter(row=>row.reason);
    if(violations.length){
      console.log('仓库门禁未通过：取证产物须保存到仓库外，提交仅保留脚本、规范和归档索引。');
      for(const {path,reason}of violations)console.log(JSON.stringify(path)+'：'+reason);
      process.exitCode=1;
    }else console.log('仓库门禁通过（'+mode.slice(2)+'）；仅检查当前跟踪路径，未读取历史或未跟踪资料。');
  }catch(error){console.error('无法检查Git跟踪路径：'+String(error.message).split('\n')[0]);process.exitCode=2;}
}

function violation(path){
  if(/^(?:output|备案素材|artwork|prototype|design)\//.test(path))return '已外置的过程产物或原稿目录';
  if(/(?:^|\/)(?:node_modules|dist|coverage|playwright-report|test-results|\.playwright-mcp|bgm-candidates)(?:\/|$)/.test(path))return '构建、测试或候选素材产物';
  const runtimeMedia=/^(?:apps\/web\/public\/|apps\/minigame\/assets\/|deploy\/portal\/assets\/|apps\/[^/]+\/src\/assets\/|packages\/[^/]+\/assets\/)/.test(path);
  const fixtures=/(?:^|\/)(?:test|tests)\/fixtures\//.test(path);
  const baselines=new Set(['skills/avalon-ui/assets/approved-web-battle-layout.webp','skills/avalon-ui/assets/approved-battle-buttons-c.png','skills/avalon-ui/assets/approved-scheme6-mobile.webp']);
  if(fixtures||baselines.has(path))return;
  if(/\.(?:log|zip|tar|tgz|gz|7z|rar|bundle|pack|psd|psb|ai|sketch|fig|xcf|blend)$/i.test(path))return '日志、发布包或设计原稿应外置';
  if(!runtimeMedia&&/\.(?:png|jpe?g|webp|avif|gif|bmp|heic|tiff?|mp4|mov|webm|mkv|avi|mp3|m4a|wav|ogg|flac)$/i.test(path))return '非运行截图、录屏或候选媒体应外置';
  // Keep prose, code-based diagrams and reproducible checking scripts. A dated
  // evidence directory may retain these sources, not its generated payloads.
  if(/\.(?:md|mjs|cjs|js|ts|tsx|py|sh|sql|svg|mmd|mermaid|drawio)$/i.test(path))return;
  if(/^docs\/(?:[^/]*(?:\d{8}|\d{4}-\d{2}-\d{2})\/|(?:evidence|screenshots|recordings|test-results)\/)/i.test(path))return '取证目录仅保留说明和复现脚本，结果载荷应外置';
  if(/^docs\//.test(path)&&/(?:^|\/|[-_.])(?:results?|run-manifest|acceptance|builds|sources)\.(?:json|sha256)$/i.test(path))return '自动生成的取证结果应外置';
  return undefined;
}
