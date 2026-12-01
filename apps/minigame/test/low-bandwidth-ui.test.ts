import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createArtwork } from '../src/ui/assets.js';
import { installWebFonts } from '../src/platform/fonts.js';
import type { WxImage, WxRuntime } from '../src/platform/wechat.js';

test('ordinary home, scene and small portraits do not request optional subpackages', () => {
  const packages: string[] = [];
  const paths: string[] = [];
  const runtime = {loadSubpackage: (o: {name:string}) => packages.push(o.name), createImage: () => {
    const img = {width:160,height:160,onload:null,onerror:null,set src(path:string){paths.push(path);}};
    return img as WxImage;
  }} as unknown as WxRuntime;
  const art=createArtwork(runtime,()=>{});
  for(const name of ['home/duel-mobile.jpg','home/brawl-duel-mobile.jpg','scenes/gate.webp','roles/merlin-160.webp','scenes/pantao-table.png','scenes/pantao-table-perspective.png']) art.get(name);
  assert.deepEqual(packages,[]);
  assert.ok(paths.includes('art/scenes/pantao-table.png'));
  assert.ok(paths.includes('art/scenes/pantao-table-perspective.png'),'keep transparency in the local perspective table instead of rewriting it to JPEG');
  assert.ok(!paths.some(path=>path.startsWith('https:')),'table choice must not add a remote/HD request');
});

test('font alignment loads only the existing font subpackage once and never HD artwork', () => {
  const packages:string[]=[], paths:string[]=[];
  const retry=installWebFonts({loadFont:path=>{paths.push(path);return path;},loadSubpackage:o=>{packages.push(o.name);o.success();}});
  retry();
  assert.deepEqual(packages,['web-fonts']);
  assert.deepEqual(paths,['art/fonts/calligraphy.ttf','art/fonts/sans.ttf','web-fonts/display.ttf','web-fonts/sans700.ttf','web-fonts/homeInterface.ttf']);
});
