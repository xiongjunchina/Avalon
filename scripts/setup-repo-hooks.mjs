#!/usr/bin/env node
import {execFileSync} from 'node:child_process';
import {existsSync,readdirSync,chmodSync} from 'node:fs';
import {join,resolve} from 'node:path';

const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
try{
  const root=git('rev-parse','--show-toplevel');
  let configured='';
  try{configured=git('config','--get','core.hooksPath');}catch(error){if(error.status!==1)throw error;}
  if(configured&&resolve(root,configured)!==join(root,'.githooks'))throw new Error('已有 core.hooksPath='+configured+'，未覆盖；请由维护者合并现有hook与仓库门禁。');
  const hooks=['pre-commit','pre-push'];
  for(const hook of hooks)if(!existsSync(join(root,'.githooks',hook)))throw new Error('缺少版本化hook：.githooks/'+hook);
  if(!existsSync(join(root,'scripts/check-repo-hygiene.mjs')))throw new Error('缺少仓库门禁脚本。');
  if(!configured){
    const previous=resolve(root,git('rev-parse','--git-path','hooks'));
    const existing=existsSync(previous)?readdirSync(previous,{withFileTypes:true}).filter(entry=>(entry.isFile()||entry.isSymbolicLink())&&!entry.name.endsWith('.sample')):[];
    if(existing.length)throw new Error('默认hooks目录已有自定义文件，未改变配置：'+existing.map(entry=>entry.name).join('、'));
  }
  for(const hook of hooks)chmodSync(join(root,'.githooks',hook),0o755);
  if(!configured)git('config','--local','core.hooksPath','.githooks');
  console.log('已启用仓库门禁：pre-commit检查索引，pre-push检查当前HEAD；未覆盖其他hook配置。');
}catch(error){console.error('安装未完成：'+String(error.message).split('\n')[0]);process.exitCode=1;}
