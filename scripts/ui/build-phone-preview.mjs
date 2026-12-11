import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readdir,readFile,writeFile} from 'node:fs/promises';
import {join,relative,resolve} from 'node:path';
import {buildMiniGame} from '../../apps/minigame/scripts/build.mjs';
import {artifactDirectory} from '../lib/artifact-output.mjs';

// A phone preview must be traceable to committed UI code and current artwork.
// Existing release/preview directories are never overwritten.
const root=resolve(import.meta.dirname,'../..');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const revision=git('rev-parse','HEAD');
const dirty=git('status','--porcelain','--','apps/minigame','apps/web/src','packages','scripts/ui/build-phone-preview.mjs');
if(dirty)throw Error('PREVIEW_SOURCE_NOT_COMMITTED: commit the UI sources and artwork first');
const previews=await artifactDirectory('previews/phone-previews');
const directory=await mkdtemp(join(previews,'ui-'+revision.slice(0,7)+'-'));
const project=join(directory,'project');
const build=await buildMiniGame({outDir:project});
const configPath=join(project,'project.config.json');
const config=JSON.parse(await readFile(configPath,'utf8'));
config.projectname='AvalonUI_'+revision.slice(0,7);
await writeFile(configPath,JSON.stringify(config,null,2));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const files=[];
async function scan(dir){for(const entry of await readdir(dir,{withFileTypes:true})){
 const path=join(dir,entry.name);
 if(entry.isDirectory())await scan(path);
 else if(entry.name!=='project.private.config.json'){
  const data=await readFile(path);files.push({path:relative(project,path),bytes:data.length,sha256:sha(data)});
 }
}}
await scan(project);files.sort((a,b)=>a.path.localeCompare(b.path));
const artwork=JSON.parse(await readFile(join(root,'apps/minigame/assets/compatible/mobile-ui-sources.json'),'utf8'));
for(const [path,expected]of Object.entries(artwork.assets)){
 if(sha(await readFile(join(root,expected.source)))!==expected.sourceSha256)throw Error('PREVIEW_ARTWORK_SOURCE_STALE: '+path);
 const actual=files.find(file=>file.path==='art/'+path);
 if(!actual||actual.sha256!==expected.sha256)throw Error('PREVIEW_ARTWORK_MISMATCH: '+path);
}
const optional=files.filter(file=>file.path.startsWith('hd-art/')||file.path.startsWith('web-fonts/')).reduce((sum,file)=>sum+file.bytes,0);
const total=files.reduce((sum,file)=>sum+file.bytes,0),main=total-optional;
if(main>4*1024*1024)throw Error('PREVIEW_MAIN_PACKAGE_OVER_BUDGET');
const manifest={kind:'phone-preview-only',createdAt:new Date().toISOString(),revision,sourceCommitted:true,
 project,projectname:config.projectname,appId:build.appId,apiBaseUrl:build.apiBaseUrl,
 voiceEnabled:build.voiceEnabled,perfHud:build.perfHud,bundleSha256:files.find(file=>file.path==='bundle.js').sha256,
 mainPackageBytes:main,totalBytes:total,artwork,files};
await writeFile(join(directory,'preview-manifest.json'),JSON.stringify(manifest,null,2));
await writeFile(join(directory,'README.txt'),[
 '本目录是手机预览候选包，不是审核或发布记录。',
 '开发者工具应导入：'+project,
 '工程名：'+config.projectname,
 '源码提交：'+revision,
 '对照 preview-manifest.json 核实 bundle 与全部'+Object.keys(artwork.assets).length+'项手机素材。',
 '只使用预览生成二维码；真机反馈、开发版本上传、提审和发布分别记录。',
].join('\n')+'\n');
console.log(JSON.stringify({project,manifest:join(directory,'preview-manifest.json'),revision,bundleSha256:manifest.bundleSha256,mainPackageBytes:main,totalBytes:total},null,2));
