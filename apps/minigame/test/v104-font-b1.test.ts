import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderWebScreen, setWebFonts } from '../src/ui/web-render.js';
import { setDocumentTextMeasurer, layoutDocument } from '../src/ui/web-document-layout.js';
import type { WebNode } from '../src/ui/web-layout.js';
import type { SafeViewport } from '../src/ui/layout.js';

const v: SafeViewport = { width: 393, height: 852, top: 44, bottom: 20 };

function captureDrawCalls(nodes: WebNode[]) {
  setWebFonts({ sans: 'PackagedSans', sans700: 'PackagedSansBold', calligraphy: 'PackagedCalli', display: 'ZCOOL XiaoWei', homeInterface: 'Home Interface' });
  const calls: Array<{ text: string; font: string }> = [];
  let font = '';
  const ctx = new Proxy({}, {
    set: (_, key, value) => { if (key === 'font') font = String(value); return true; },
    get: (_, key) => key === 'measureText'
      ? (s: string) => ({ width: s.length * 8 })
      : key === 'createLinearGradient' || key === 'createRadialGradient'
        ? () => ({ addColorStop() {} })
        : (...args: unknown[]) => { if (key === 'fillText') calls.push({ text: String(args[0]), font }); },
  });
  try {
    renderWebScreen({ title: '', rows: [], web: { page: 'sheet' } }, { getContext: () => ctx } as unknown as HTMLCanvasElement, v, undefined, { nodes, maxScroll: 0, contentTop: 44, contentBottom: 832 });
  } finally {
    setDocumentTextMeasurer(undefined);
  }
  return calls;
}

test('scheme B1 keeps player nicknames on native system sans weight 400 across seats and replay', () => {
  const nodes: WebNode[] = [
    { id: 'member:1', kind: 'seat', skin: 'waiting-seat', text: '汜水清尘', x: 20, y: 100, width: 74, height: 90, image: 'emblems/leaf.png', detail: '未准备' },
    { id: 'player:2', kind: 'seat', skin: 'orbit-seat', text: '康康', count: 2, x: 110, y: 100, width: 70, height: 84, image: 'emblems/leaf.png', badge: '队长' },
    { id: 'replay:3', kind: 'label', skin: 'replay-identity-compact', text: '3号 豪哥', detail: '观音菩萨', team: 'blue', x: 20, y: 220, width: 170, height: 42, image: 'roles/guanyin-160.webp' },
  ];
  const calls = captureDrawCalls(nodes);
  for (const nickname of ['汜水清尘', '康康', '3号 豪哥']) {
    const draw = calls.find(c => c.text === nickname);
    assert.ok(draw, `expected draw call for ${nickname}`);
    assert.match(draw.font, /^400 /, `${nickname} must render at weight 400: ${draw.font}`);
    assert.ok(!/PackagedSans|Noto Sans SC|ZCOOL XiaoWei/i.test(draw.font), `${nickname} must use native system sans: ${draw.font}`);
    assert.match(draw.font, /PingFang SC/, `${nickname} must use system sans fallback stack: ${draw.font}`);
  }
  const roleDraw = calls.find(c => c.text === '观音菩萨');
  assert.ok(roleDraw && /PackagedSansBold/.test(roleDraw.font), `role name must keep Noto Sans SC bold: ${roleDraw?.font}`);
});

test('scheme B1 uses native monospace exclusively for room codes and player IDs without changing labels', () => {
  const nodes: WebNode[] = [
    { id: 'copyRoom', kind: 'button', text: '房号 401943', detail: '9/9人 · 复制', x: 20, y: 60, width: 120, height: 28, fixed: true, badge: 'table-toolbar' },
    { id: 'copyCode', kind: 'button', skin: 'code-badge', text: '#276727 📋 复制', x: 20, y: 120, width: 110, height: 24 },
    { id: 'summary:playerCode', kind: 'label', skin: 'member-code-value', text: '仙友 ID：#276727', x: 20, y: 180, width: 240, height: 24 },
  ];
  const calls = captureDrawCalls(nodes);
  const roomDigits = calls.find(c => c.text === '401943');
  const roomPrefix = calls.find(c => c.text === '房号 ');
  const badgeCode = calls.find(c => c.text === '#276727' && c.font.startsWith('400 '));
  const memberCode = calls.find(c => c.text === '#276727' && c.font.startsWith('700 '));
  const memberPrefix = calls.find(c => c.text === '仙友 ID：');
  assert.ok(roomDigits && /monospace/.test(roomDigits.font), `room digits must be monospace: ${roomDigits?.font}`);
  assert.ok(roomPrefix && /PackagedSans/.test(roomPrefix.font), `room label must stay Noto Sans SC: ${roomPrefix?.font}`);
  assert.ok(badgeCode && /monospace/.test(badgeCode.font), `code-badge ID must be monospace: ${badgeCode?.font}`);
  assert.ok(memberCode && /monospace/.test(memberCode.font), `public-status ID must be monospace: ${memberCode?.font}`);
  assert.ok(memberPrefix && /PackagedSans/.test(memberPrefix.font), `public-status label must stay Noto Sans SC: ${memberPrefix?.font}`);
});

test('account-name node uses system fontFace weight 400', () => {
  const layout = layoutDocument({
    title: '个人中心',
    rows: [],
    web: {
      page: 'sheet',
      document: {
        kind: 'account',
        activeTab: 'stats',
        user: { id: 'u1', nickname: '汜水清尘', playerCode: '276727', avatar: 'leaf' },
        stats: { total: 0, wins: 0, losses: 0, aborted: 0, byTeam: { blue: { total: 0, wins: 0, losses: 0 }, red: { total: 0, wins: 0, losses: 0 } }, byRole: [] },
      } as never,
    },
  }, v);
  const accountName = layout.nodes.find(n => n.id === 'account-name');
  assert.ok(accountName);
  assert.equal(accountName.fontFace, 'system');
  assert.equal(accountName.weight, '400');
});
