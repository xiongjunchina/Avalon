import { build } from 'esbuild';
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_API_BASE_URL, normalizeServiceUrl } from './service-url.mjs';

const minigameRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(minigameRoot, '../..');

async function bytesIn(dir) {
  let total = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    total += entry.isDirectory() ? await bytesIn(path) : (await stat(path)).size;
  }
  return total;
}

export const defaultVersion = JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8')).version;
export function checkedVersion(value) {
  if (typeof value !== 'string' || !/^\d+\.\d+\.\d+$/.test(value)) throw new Error('VERSION_MUST_BE_X_Y_Z');
  return value;
}

export async function buildMiniGame({
  version = defaultVersion,
  outDir = join(repoRoot, 'dist', 'minigame'),
  appId = process.env.WECHAT_MINIGAME_APP_ID,
  apiBaseUrl = process.env.WECHAT_MINIGAME_API_BASE_URL || DEFAULT_API_BASE_URL,
  voiceEnabled = process.env.WECHAT_MINIGAME_VOICE_ENABLED !== 'false',
  perfHud = process.env.WECHAT_MINIGAME_PERF_HUD === 'true',
  maxBytes = 4 * 1024 * 1024,
} = {}) {
  checkedVersion(version);
  const serviceUrl = normalizeServiceUrl(apiBaseUrl);
  const project = JSON.parse(await readFile(join(minigameRoot, 'project.config.json'), 'utf8'));
  const selectedAppId = appId || project.appid;
  if (!/^wx[0-9a-f]{16}$/.test(selectedAppId)) throw new Error('INVALID_MINIGAME_APP_ID');
  await mkdir(outDir, { recursive: true });
  await build({
    entryPoints: [join(minigameRoot, 'src', 'main.ts')],
    bundle: true,
    platform: 'neutral',
    format: 'cjs',
    target: 'es2020',
    define: { __AVALON_VERSION__: JSON.stringify(version), __MINIGAME_PERF_HUD__: JSON.stringify(perfHud), __MINIGAME_API_BASE_URL__: JSON.stringify(serviceUrl), __APP_BASE_PATH__: JSON.stringify(new URL(serviceUrl).pathname.replace(/\/?$/, '/')), __MINIGAME_VOICE_ENABLED__: JSON.stringify(voiceEnabled) },
    minify: true,
    outfile: join(outDir, 'bundle.js'),
  });
  await copyFile(join(minigameRoot, 'game.js'), join(outDir, 'game.js'));
  const gameConfig = JSON.parse(await readFile(join(minigameRoot, 'game.json'), 'utf8'));
  if (!voiceEnabled) delete gameConfig.permission?.['scope.record'];
  await writeFile(join(outDir, 'game.json'), JSON.stringify(gameConfig, null, 2));
  project.appid = selectedAppId;
  await writeFile(join(outDir, 'project.config.json'), JSON.stringify(project, null, 2));
  await mkdir(join(outDir, 'art'), { recursive: true });
  await mkdir(join(outDir, 'art', 'scenes'), { recursive: true });
  await mkdir(join(outDir, 'art', 'emblems'), { recursive: true });
  for (const name of await readdir(join(minigameRoot, 'assets/emblems'))) if (name.endsWith('.png'))
    await copyFile(join(minigameRoot, 'assets/emblems', name), join(outDir, 'art/emblems', name));
  // Remove only the two named legacy build outputs, including on incremental rebuilds.
  await rm(join(outDir, 'art/moonlit.png'), { force: true });
  await rm(join(outDir, 'art/gate.webp'), { force: true });
  await rm(join(outDir, 'art/home/duel-mobile.png'), { force: true });
  await rm(join(outDir, 'hd-art/home-duel.png'), { force: true });
  await mkdir(join(outDir, 'art/fonts'), { recursive: true });
  await rm(join(outDir,'art/fonts/display.ttf'),{force:true});
  await rm(join(outDir,'art/fonts/display-OFL.txt'),{force:true});
  for (const name of await readdir(join(minigameRoot, 'assets/fonts')))
    if (!name.startsWith('display')&&(name.endsWith('.ttf') || name.endsWith('-OFL.txt'))) await copyFile(join(minigameRoot, 'assets/fonts', name), join(outDir, 'art/fonts', name));
  for(const folder of ['scenes','roles','avatars','home']){
    const target=join(outDir,'art',folder);await mkdir(target,{recursive:true});
    if(folder==='scenes')for(const name of ['pantao-table-portrait.webp','pantao-table-portrait.png','dawn.jpg','pavilion.jpg','sword.jpg'])await rm(join(target,name),{force:true});
    for(const name of await readdir(join(minigameRoot,'assets/compatible',folder))){
      if(!/\.(jpg|png)$/.test(name))continue;
      // dawn, pavilion and sword are byte-identical to gate.jpg; assets.ts aliases them to save ~283 KB in the 4 MB main package.
      if(folder==='scenes'&&['dawn.jpg','pavilion.jpg','sword.jpg'].includes(name))continue;
      if(folder==='scenes'&&name==='pantao-table-perspective.png'){const data=await readFile(join(minigameRoot,'assets/compatible',folder,name));if(data.length>150*1024)throw Error('PERSPECTIVE_TABLE_OVER_BUDGET');if(!data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||data[25]!==3)throw Error('PERSPECTIVE_TABLE_MUST_BE_COMPACT_INDEXED_PNG');}
      await copyFile(join(minigameRoot,'assets/compatible',folder,name),join(target,name));
      if(name.endsWith('.jpg'))await rm(join(target,name.replace(/\.jpg$/,'.webp')),{force:true});
    }
  }
  await stat(join(outDir,'art/scenes/pantao-table-perspective.png'));
  const existingHd=await stat(join(outDir,'hd-art')).catch(()=>undefined);
  const existingFonts=await stat(join(outDir,'web-fonts')).catch(()=>undefined);
  const size = await bytesIn(outDir)-(existingHd?await bytesIn(join(outDir,'hd-art')):0)-(existingFonts?await bytesIn(join(outDir,'web-fonts')):0);
  if (size > maxBytes) throw new Error(`PACKAGE_TOO_LARGE: ${size} > ${maxBytes}`);
  const hdRoot=join(outDir,'hd-art');await mkdir(hdRoot,{recursive:true});
  await writeFile(join(hdRoot,'game.js'),'// Local high-resolution artwork package.\n');
  for(const name of await readdir(join(minigameRoot,'assets/hd-art')))if(/\.(jpg|png)$/.test(name))await copyFile(join(minigameRoot,'assets/hd-art',name),join(hdRoot,name));
  const hdSize=await bytesIn(hdRoot);if(hdSize>4*1024*1024)throw Error('HD_PACKAGE_TOO_LARGE');
  const fontRoot=join(outDir,'web-fonts');await mkdir(fontRoot,{recursive:true});await writeFile(join(fontRoot,'game.js'),'// Actual web font weights.\n');
  // Bundle only the two active font families: Noto Sans SC (sans + bold) and Ma Shan Zheng.
  for(const name of ['sans500.ttf','sans500-OFL.txt','sans600.ttf','sans600-OFL.txt','homeInterface.ttf','display.ttf','display-OFL.txt'])await rm(join(fontRoot,name),{force:true});
  for(const name of await readdir(join(minigameRoot,'assets/web-fonts')))if(/^sans700/.test(name))await copyFile(join(minigameRoot,'assets/web-fonts',name),join(fontRoot,name));
  const fontSize=await bytesIn(fontRoot);if(fontSize>4*1024*1024)throw Error('FONT_PACKAGE_TOO_LARGE');
  return { outDir, version, size:size+hdSize+fontSize, appId: selectedAppId, apiBaseUrl:serviceUrl, voiceEnabled, perfHud };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await buildMiniGame();
  process.stdout.write(`Mini Game built: ${result.outDir} (${result.size} bytes)\n`);
}
