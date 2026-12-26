import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { spawnSync } from 'node:child_process';
import { buildMiniGame } from '../scripts/build.mjs';
import { layoutWebScreen } from '../src/ui/web-layout.js';
import { entryScreen } from '../src/screens/entry.js';
import { forLegacyWechatEngine } from './legacy-engine.js';

test('builds an importable project without server or admin secrets', async t => {
  const outDir = await mkdtemp(join(tmpdir(), 'avalon-minigame-'));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  const result=await buildMiniGame({ outDir, appId: 'wx1111111111111111', version:'7.8.91' });
  assert.equal(result.version,'7.8.91');
  await assert.rejects(buildMiniGame({outDir,version:'7bad'}),/VERSION_MUST_BE_X_Y_Z/);
  for(const dir of ['scenes','avatars','roles'])for(const name of await readdir('apps/minigame/assets/compatible/'+dir)){if(!name.endsWith('.jpg')&&name!=='pantao-table-perspective.png')continue;const expected=dir==='scenes'&&['dawn.jpg','pavilion.jpg','sword.jpg'].includes(name)?'gate.jpg':name;if(expected!==name){assert.deepEqual(await readFile('apps/minigame/assets/compatible/scenes/'+name),await readFile('apps/minigame/assets/compatible/scenes/gate.jpg'),'deduplicated scene '+name+' must match gate.jpg');continue;}assert.deepEqual(await readFile(join(outDir,'art',dir,name)),await readFile('apps/minigame/assets/compatible/'+dir+'/'+name),'packaged compatible asset '+name);}
  assert.ok(!(await readdir(join(outDir,'art/scenes'))).some(name=>name.startsWith('pantao-table-portrait.')),'retired portrait artwork must not remain in the native package');
  const entries = await readdir(outDir);
  for (const name of ['game.js', 'game.json', 'project.config.json', 'art']) assert.ok(entries.includes(name), name);
  const config = JSON.parse(await readFile(join(outDir, 'project.config.json'), 'utf8'));
  assert.equal(config.appid, 'wx1111111111111111');
  const bundle = await readFile(join(outDir, 'bundle.js'), 'utf8');
  assert.ok(bundle.includes('7.8.91') && !bundle.includes('__AVALON_VERSION__'));
  assert.doesNotMatch(bundle, /WECHAT_MINIGAME_APP_SECRET|ADMIN_KEY|server-only-secret/);
  const art = await readdir(join(outDir, 'art'));
  assert.ok(art.includes('fonts'));
  assert.ok(art.includes('scenes'));
  assert.equal(art.includes('moonlit.png'), false, 'unused legacy artwork must not consume font package budget');
  assert.ok((await readdir(join(outDir, 'art', 'roles'))).includes('merlin-160.jpg'));
});

test('default build uses the registered Mini Game AppID rather than tourist mode', async t => {
  // Verify defaults independently of the machine's local build settings.
  for (const key of ['WECHAT_MINIGAME_APP_ID', 'WECHAT_MINIGAME_VOICE_ENABLED', 'WECHAT_MINIGAME_API_BASE_URL']) {
    const previous = process.env[key];
    delete process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  const outDir = await mkdtemp(join(tmpdir(), 'avalon-minigame-appid-'));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  const result = await buildMiniGame({ outDir });
  assert.equal(result.version,JSON.parse(await readFile('package.json','utf8')).version);
  assert.equal(result.apiBaseUrl, 'https://game.ccnepower.com/avalon');
  assert.equal(result.voiceEnabled, true);
  assert.ok(JSON.parse(await readFile(join(outDir,'game.json'),'utf8')).permission?.['scope.record']);
  const bundle = await readFile(join(outDir, 'bundle.js'), 'utf8');
  assert.match(bundle, /https:\/\/game\.ccnepower\.com\/avalon/);
  assert.doesNotMatch(bundle, /avalon\.ccnepower\.com:8443|\/mafia\/api/);
  const config = JSON.parse(await readFile(join(outDir, 'project.config.json'), 'utf8'));
  assert.equal(config.appid, 'wx85ca3e7b46062c4e');
  assert.equal(result.appId, config.appid);
  assert.equal(config.compileType, 'game');
  assert.equal(config.setting.urlCheck, true);
});

test('release packaging refuses an unrelated account before building', () => {
  const attempt = spawnSync(process.execPath, ['apps/minigame/scripts/package.mjs'], {
    env: { ...process.env, WECHAT_MINIGAME_APP_ID: 'wx1111111111111111', AVALON_ARTIFACTS_DIR: process.cwd() }, encoding: 'utf8', timeout: 5000,
  });
  assert.notEqual(attempt.status, 0);
  assert.match(attempt.stderr, /RELEASE_APP_ID_MISMATCH/);
});

test('voice release environment and explicit overrides keep recording permission in sync', async t => {
  const voiceEnvironment = process.env.WECHAT_MINIGAME_VOICE_ENABLED;
  process.env.WECHAT_MINIGAME_VOICE_ENABLED = 'true';
  t.after(() => {
    if (voiceEnvironment === undefined) delete process.env.WECHAT_MINIGAME_VOICE_ENABLED;
    else process.env.WECHAT_MINIGAME_VOICE_ENABLED = voiceEnvironment;
  });
  const outDir = await mkdtemp(join(tmpdir(), 'avalon-minigame-native-voice-'));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  const enabled = await buildMiniGame({ outDir });
  assert.equal(enabled.voiceEnabled, true);
  const game = JSON.parse(await readFile(join(outDir, 'game.json'), 'utf8'));
  assert.match(game.permission['scope.record'].desc, /主动加入语音/);
  assert.doesNotMatch(await readFile(join(outDir, 'bundle.js'), 'utf8'), /WECHAT_MINIGAME_APP_SECRET|ADMIN_KEY/);

  const disabled = await buildMiniGame({ outDir, voiceEnabled: false });
  assert.equal(disabled.voiceEnabled, false);
  assert.equal(JSON.parse(await readFile(join(outDir, 'game.json'), 'utf8')).permission?.['scope.record'], undefined);

  process.env.WECHAT_MINIGAME_VOICE_ENABLED = 'false';
  const disabledByEnvironment = await buildMiniGame({ outDir });
  assert.equal(disabledByEnvironment.voiceEnabled, false);
  assert.equal(JSON.parse(await readFile(join(outDir, 'game.json'), 'utf8')).permission?.['scope.record'], undefined);
  const explicitlyEnabled = await buildMiniGame({ outDir, voiceEnabled: true });
  assert.equal(explicitlyEnabled.voiceEnabled, true);
  assert.ok(JSON.parse(await readFile(join(outDir, 'game.json'), 'utf8')).permission?.['scope.record']);
});

test('build embeds the configured HTTPS API origin only', async t => {
  const outDir = await mkdtemp(join(tmpdir(), 'avalon-minigame-origin-'));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  await buildMiniGame({ outDir, appId: 'wx1111111111111111', apiBaseUrl: 'https://avalon.example:8443' });
  assert.match(await readFile(join(outDir, 'bundle.js'), 'utf8'), /https:\/\/avalon\.example:8443/);
  await assert.rejects(buildMiniGame({ outDir, appId: 'wx1111111111111111', apiBaseUrl: 'http://avalon.example' }), /INVALID_API_ORIGIN/);
  await buildMiniGame({outDir,apiBaseUrl:'https://game.ccnepower.com/avalon/'});
  assert.ok((await readFile(join(outDir,'bundle.js'),'utf8')).includes('https://game.ccnepower.com/avalon'));
  await assert.rejects(buildMiniGame({ outDir, appId: 'touristappid' }), /INVALID_MINIGAME_APP_ID/);
});

test('build preserves and normalizes a game prefix without admitting query, traversal or credentials', async t => {
  const outDir = await mkdtemp(join(tmpdir(), 'avalon-minigame-prefix-'));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  const result = await buildMiniGame({ outDir, apiBaseUrl:'https://game.example/avalon/' });
  assert.equal(result.apiBaseUrl,'https://game.example/avalon');
  assert.match(await readFile(join(outDir,'bundle.js'),'utf8'),/https:\/\/game\.example\/avalon/);
  for (const apiBaseUrl of ['https://game.example/avalon?x=1','https://user:secret@game.example/avalon','https://game.example/avalon/../mafia','https://game.example/%2e%2e/mafia'])
    await assert.rejects(buildMiniGame({outDir,apiBaseUrl}),/INVALID_API_ORIGIN/);
});

test('rejects a package that exceeds its declared limit', async t => {
  const outDir = await mkdtemp(join(tmpdir(), 'avalon-minigame-small-'));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  await assert.rejects(buildMiniGame({ outDir, appId: 'wx1111111111111111', maxBytes: 10 }), /PACKAGE_TOO_LARGE/);
});

for (const voiceEnabled of [false, true]) test(`built bundle starts and allows practice on an older native engine with voice ${voiceEnabled ? 'enabled' : 'disabled'}`, async t => {
  const outDir = await mkdtemp(join(tmpdir(), 'avalon-minigame-runtime-'));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  await buildMiniGame({ outDir, voiceEnabled });
  const calls: string[] = [];
  const labels: string[] = [];
  const voiceEvents: string[] = [];
  let touchStart: ((event: any) => void) | undefined;
  let touchEnd: ((event: any) => void) | undefined;
  const ctx = new Proxy({}, { get: (_target, name) => (name === 'createLinearGradient' || name === 'createRadialGradient')
    ? () => ({ addColorStop() {} })
    : name === 'measureText' ? (value: string) => ({ width: value.length * 12 })
      : (...args: unknown[]) => { calls.push(String(name)); if (name === 'fillText') labels.push(String(args[0])); } });
  const wx = {
    createCanvas: () => ({ width: 390, height: 844, getContext: () => ctx }),
    getSystemInfoSync: () => ({ screenWidth: 390, screenHeight: 844, pixelRatio: 2, safeArea: { top: 44, bottom: 810 } }),
    getStorageSync: () => undefined,
    onShow() {}, onHide() {}, onTouchStart(callback: typeof touchStart) { touchStart = callback; },
    onTouchEnd(callback: typeof touchEnd) { touchEnd = callback; }, onShareAppMessage() {},
    onVoIPChatMembersChanged() { voiceEvents.push('members'); },
    onVoIPChatSpeakersChanged() { voiceEvents.push('speakers'); },
    onVoIPChatInterrupted() { voiceEvents.push('interrupted'); },
    authorize() { assert.fail('startup or practice must not request microphone access'); },
    joinVoIPChat() { assert.fail('startup or practice must not join voice automatically'); },
  };
  const bundle = await readFile(join(outDir, 'bundle.js'), 'utf8');
  // Device engines can lack newer built-ins even though the build's ES2020 syntax works.
  // Run the actual minified bundle, so the compatibility bootstrap's ordering is tested too.
  const legacyBundle = await forLegacyWechatEngine(bundle);
  assert.doesNotThrow(() => runInNewContext(legacyBundle, { wx, console, setTimeout, clearTimeout, crypto: globalThis.crypto }));
  assert.ok(calls.includes('fillText'));
  assert.deepEqual(voiceEvents, voiceEnabled ? ['members', 'speakers', 'interrupted'] : []);
  for (const text of ['一念佛魔皆幻相', '开常规房', '加入房间', '幻境单人试玩', '玩法与角色'])
    assert.ok(labels.some(label => label.includes(text)), 'full homepage renders ' + text);
  const button = layoutWebScreen(entryScreen(), { width: 390, height: 844, top: 88, bottom: 34 }).nodes.find(node => node.id === 'practice')!;
  labels.length = 0;
  touchStart?.({ touches: [{ clientX: button.x + 10, clientY: button.y + 15 }] });
  touchEnd?.({ changedTouches: [{ clientX: button.x + 10, clientY: button.y + 15 }] });
  assert.ok(labels.some(label => label.includes('幻境演练')));
});


test('incremental builds remove only obsolete artwork and keep the new font budget', async t => {
  const outDir=await mkdtemp(join(tmpdir(),'avalon-minigame-incremental-'));
  t.after(()=>rm(outDir,{recursive:true,force:true}));
  await buildMiniGame({outDir});
  await writeFile(join(outDir,'art/moonlit.png'),new Uint8Array(2_080_000));
  await writeFile(join(outDir,'art/gate.webp'),new Uint8Array(130_000));
  await writeFile(join(outDir,'art/home/duel-mobile.png'),new Uint8Array(30_000));
  await writeFile(join(outDir,'hd-art/home-duel.png'),new Uint8Array(400_000));
  const result=await buildMiniGame({outDir});
  // Project regression budget includes the new full-resolution palace composition.
  assert.ok(result.size<9*1024*1024);
  assert.ok((await readFile(join(outDir,'art/home/duel-mobile.jpg'))).length>0);
  assert.deepEqual(await readFile(join(outDir,'hd-art/home-duel.jpg')),await readFile('apps/minigame/assets/hd-art/home-duel.jpg'));
  const game=JSON.parse(await readFile(join(outDir,'game.json'),'utf8'));
  assert.ok(game.subpackages.some((p:any)=>p.name==='hd-art'));
  assert.deepEqual(await readFile(join(outDir,'hd-art/merlin-640.jpg')),await readFile('apps/minigame/assets/hd-art/merlin-640.jpg'));
  assert.equal((await readdir(join(outDir,'art'))).includes('moonlit.png'),false);
  assert.ok((await readFile(join(outDir,'art/fonts/calligraphy.ttf'))).length>0);
});

test('explicitly disabled voice build omits microphone permission', async t => {
  const outDir = await mkdtemp(join(tmpdir(), 'avalon-minigame-no-voice-'));
  t.after(() => rm(outDir, {recursive:true, force:true}));
  const result = await buildMiniGame({outDir, voiceEnabled:false});
  assert.equal(result.voiceEnabled, false);
  assert.equal(JSON.parse(await readFile(join(outDir, 'game.json'), 'utf8')).permission?.['scope.record'], undefined);
});
