import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const compatible = new URL('../assets/compatible/', import.meta.url);
const root = new URL('../../../', import.meta.url);
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function jpegSize(bytes: Buffer) {
  assert.equal(bytes.readUInt16BE(0), 0xffd8, 'packaged pictures must use a native-compatible JPEG');
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) { offset++; continue; }
    const marker = bytes[offset + 1]!; offset += 2;
    if (marker === 0xff || marker === 0xd8 || marker === 0xd9) continue;
    const size = bytes.readUInt16BE(offset);
    if ([0xc0, 0xc1, 0xc2].includes(marker)) return { width: bytes.readUInt16BE(offset + 5), height: bytes.readUInt16BE(offset + 3) };
    offset += size;
  }
  assert.fail('JPEG has no dimensions');
}

test('both first-screen paintings retain phone-width pixels without an HD download', () => {
  for (const name of ['duel-mobile', 'brawl-duel-mobile']) {
    const size = jpegSize(readFileSync(new URL(`home/${name}.jpg`, compatible)));
    assert.ok(size.width >= 600 && size.width <= 640, `${name}: ${size.width}px cannot supply a clear phone first screen`);
    assert.equal(size.height, size.width * 2, 'preserve the original full portrait composition');
  }
});

test('all thirty avatars use the compact current-source size rather than the old dark originals', () => {
  for (let index = 1; index <= 30; index++) {
    const size = jpegSize(readFileSync(new URL(`avatars/wx-${index}.jpg`, compatible)));
    assert.ok(size.width >= 96 && size.width <= 160, `wx-${index} still uses a ${size.width}px legacy asset`);
    assert.equal(size.height, size.width);
  }
});

test('generated first-screen and avatar pictures record the exact current web source and packaged output', () => {
  const manifestUrl = new URL('mobile-ui-sources.json', compatible);
  assert.ok(existsSync(manifestUrl), 'generation must retain source hashes so an old same-name avatar cannot silently ship');
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8')) as { assets: Record<string, { source: string; sourceSha256: string; sha256: string }> };
  assert.equal(Object.keys(manifest.assets).length, 33);
  for (const [name, item] of Object.entries(manifest.assets)) {
    assert.equal(hash(readFileSync(new URL(item.source, root))), item.sourceSha256, `${name}: web source changed without regeneration`);
    assert.equal(hash(readFileSync(new URL(name, compatible))), item.sha256, `${name}: stale packaged artwork differs from the source generation`);
  }
});

test('the contained perspective table keeps compact indexed alpha PNG with native-compatible decoding',()=>{
  const bytes=readFileSync(new URL('scenes/pantao-table-perspective.png',compatible));
  assert.deepEqual([...bytes.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  assert.equal(bytes[25],3,'use an indexed palette instead of the large original RGBA PNG');
  assert.ok(bytes.includes(Buffer.from('tRNS')),'transparent edges must survive native packaging');
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
  assert.ok(width>=320&&width<=480&&height>=200&&height<=320,'supply real phone pixels without an HD-size table');
  assert.ok(Math.abs(width/height-1.5)<.001,'contain the new source painting without changing its proportions');
  const manifest=JSON.parse(readFileSync(new URL('mobile-ui-sources.json',compatible),'utf8'));
  const asset=manifest.assets['scenes/pantao-table-perspective.png'];
  assert.equal(asset.width,width);assert.equal(asset.height,height);
  assert.ok(bytes.length<=150*1024,'keep the table within the remaining main-package budget');
});
