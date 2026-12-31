import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutDocument } from '../src/ui/web-document-layout.js';
import { renderWebScreen, setWebFonts } from '../src/ui/web-render.js';
import type { Artwork } from '../src/ui/assets.js';
import type { WebNode } from '../src/ui/web-layout.js';

const viewport = { width: 393, height: 852, top: 44, bottom: 34 };
type Paint = string | { stops: string[] };

function paint(node: Partial<WebNode>, home = false, artwork?: Artwork, render = renderWebScreen) {
  const drawnImages: unknown[] = [];
  const fills: Paint[] = [], labels: { value: string; ink: string; font:string }[] = [], strokes: Paint[] = [];
  const makeGradient = () => ({ stops: [] as string[], addColorStop(_: number, color: string) { this.stops.push(color); } });
  const ctx = {
    fillStyle: '', strokeStyle: '', globalAlpha: 1, font:'',
    drawImage(image: unknown) { drawnImages.push(image); },
    fill() { fills.push(this.fillStyle); },
    fillRect() { fills.push(this.fillStyle); },
    stroke() { strokes.push(this.strokeStyle); },
    fillText(value: string) { labels.push({ value, ink: this.fillStyle, font:this.font }); },
    measureText: (value: string) => ({ width: Array.from(value).length * 8 }),
    createLinearGradient: makeGradient, createRadialGradient: makeGradient,
    save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
    rect() {}, clip() {}, quadraticCurveTo() {}, setLineDash() {}, translate() {}, scale() {},
  };
  const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement;
  render({ title: '', rows: [], web: { page: home ? 'home' : 'sheet' } }, canvas, viewport, artwork,
    { contentTop: 44, contentBottom: 818, maxScroll: 0, nodes: [{ x: 10, y: 100, width: 290, height: 110, id: 'item', text: '测试文字', kind: 'button', ...node }] });
  return { fills, labels, strokes, drawnImages };
}

function luminance(hex: string) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * rgb[0]! + .7152 * rgb[1]! + .0722 * rgb[2]!;
}

function checkLabel(skin: Partial<WebNode>, home = false) {
  const { fills, labels } = paint(skin, home);
  const gradient = fills.find(f => typeof f !== 'string');
  const surface = typeof gradient === 'object' ? gradient.stops : fills.slice(1, 2) as string[];
  assert.ok(surface.length, 'node painted a surface');
  const label = labels.find(l => l.value === (skin.text ?? '测试文字'));
  assert.ok(label, 'node painted its label');
  for (const stop of surface) {
    const a = luminance(stop), b = luminance(label.ink);
    assert.ok(a > .58, `expected light surface, got ${stop}`);
    assert.ok((a + .05) / (b + .05) >= 4.5, `${label.ink} on ${stop}`);
  }
}

for (const skin of ['dialog-frame', 'card', 'sound-frame'] as const) {
  test(`${skin} paints the web paper and gold edge`, () => {
    const { fills, strokes } = paint({ kind: 'panel', skin });
    assert.ok(fills.some(f => typeof f === 'object' && f.stops.includes('#fefcf5')));
    assert.ok(strokes.includes('#d4af37'));
  });
}

test('home toolbar has readable dark text over a light control', () => checkLabel({ id: 'friends' }, true));

test('the five core actions retain their own gemstone color and readable lettering',()=>{
  const palettes=new Set<string>();
  for(const id of ['role','treasures','history','guide','endGame']){
    const {fills,labels}=paint({id,kind:'button',skin:'core-utility',text:'核心操作',height:44,width:100});
    const gradient=fills.find((f):f is {stops:string[]}=>typeof f==='object')!;
    palettes.add(JSON.stringify(gradient.stops));
    const ink=labels.find(l=>l.value==='核心操作')!.ink;
    for(const stop of gradient.stops){const a=luminance(stop),b=luminance(ink);assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,`${id}: ${ink} on ${stop}`);}
  }
  assert.equal(palettes.size,5,'colors are determined by function rather than by sibling position');
});

test('brand text comes from the current mode and document calligraphy survives painting',()=>{
  setWebFonts({sans:'UI-Sans',display:'UI-Kaiti',calligraphy:'UI-Kaiti'});
  const brand=paint({id:'brand',kind:'label',text:'嘻游 · 仙魔大乱斗'},true);
  const foreground=brand.labels.filter(label=>label.ink==='#842b18');
  assert.equal(foreground.map(l=>l.value).join(''),'嘻游 · 仙魔大乱斗','the final dark lettering contains the current title exactly once');
  assert.ok(brand.labels.some(label=>label.ink==='#fff6db'),'light halo separates the title from detailed artwork');
  assert.ok(brand.labels.slice(brand.labels.findIndex(label=>label.ink==='#842b18')).every(label=>label.ink==='#842b18'),'foreground lettering is painted after its halo');
  const body=paint({kind:'label',skin:'text',fontFace:'calligraphy',text:'取经战报',height:30});
  assert.ok(body.labels.every(l=>l.font.includes('UI-Kaiti')));
});
test('settings row and brawl target buttons remain readable in both selection states', () => {
  for (const skin of ['setting', 'pill'] as const)
    for (const selected of [true, false]) checkLabel({ skin, selected });
});
test('brawl role card has readable text on the appropriate faction surface', () => {
  for (const team of ['blue', 'red'] as const) checkLabel({ skin: 'identity-card', team });
});

test('the brawl layout paints distinct available, selected and cast actions', () => {
  const layout = layoutDocument({ title: '技能', rows: [], web: { page: 'sheet', document: {
    kind: 'treasures', modal: true,
    brawlIdentity: { roleName: '如来佛祖', roleTitle: '世尊', camp: 'blue', motto: '法眼观世', artPrefix: 'brawl-rulai' },
    brawlItems: [
      { id: 'brawlTarget:skill:p1', text: '选甲', button: true },
      { id: 'brawlTarget:skill:p2', text: '选乙', button: true, selected: true },
      { id: 'brawl:useSkill', text: '施放技能', button: true },
    ],
  } } }, viewport);
  const surfaces = ['brawlTarget:skill:p1', 'brawlTarget:skill:p2', 'brawl:useSkill'].map(id => {
    const node = layout.nodes.find(n => n.id === id);
    assert.ok(node);
    if (id === 'brawl:useSkill') {
      const { fills, labels } = paint(node);
      const grad = fills.find((f): f is { stops: string[] } => typeof f === 'object')!;
      const ink = labels.find(l => l.value === node.text)!.ink;
      assert.equal(ink, '#ffffff');
      for (const stop of grad.stops) {
        const a = luminance(stop), b = luminance(ink);
        assert.ok((Math.max(a, b) + .05) / (Math.min(a, b) + .05) >= 4.5, `${ink} on ${stop}`);
      }
      return grad;
    }
    checkLabel(node);
    return paint(node).fills.find(f => typeof f !== 'string');
  });
  assert.equal(new Set(surfaces.map(s => JSON.stringify(s))).size, 3);
});

test('home create and join draw the gold and blue actions with white lettering', () => {
  for (const [id, mid] of [['create', '#b45309'], ['join', '#0284c7']] as const) {
    const { fills, labels } = paint({ id, image: 'emblems/crown.png', primary: id === 'create' }, true);
    assert.ok(fills.some(f => typeof f === 'object' && f.stops.includes(mid)));
    assert.equal(labels.find(l => l.value === '测试文字')?.ink, '#ffffff');
  }
});

test('vote choices use the shared bold font and readable solid selected colors', async () => {
  // Font registration persists for the lifetime of a renderer. Simulate a
  // fresh launch, then the native font subpackage arriving on that same screen.
  const renderer: typeof import('../src/ui/web-render.js') =
    await import(new URL('../src/ui/web-render.ts?vote-fonts', import.meta.url).href);
  for (const native of [false,true]) {
    if (native) renderer.setWebFonts({sans:'UI-Sans',sans700:'UI-Bold'});
    for (const [tone, surface] of [['green', '#166534'], ['red', '#991b1b'], ['gold', '#78350f']] as const) {
      const node = { skin: 'vote-choice', selected: true, tone };
      const { labels,fills } = paint(node,false,undefined,renderer.renderWebScreen),label=labels.find(l => l.value === '测试文字')!;
      assert.equal(label.ink, '#ffffff');
      assert.match(label.font,native ? /^400 16px "UI-Bold",/ : /^700 16px /);
      assert.ok(fills.includes(surface));assert.ok((luminance(label.ink)+.05)/(luminance(surface)+.05)>=4.5);
    }
  }
});

test('paper seats draw the ink cards while custom and character avatars retain their sources', () => {
  for (const [source, expected] of [
    ['emblems/cards.png', 'symbols/cards-ink.png'],
    ['roles/brawl-rulai-160.webp', 'roles/brawl-rulai-160.webp'],
    ['https://example.org/avatar.png', 'https://example.org/avatar.png'],
  ]) {
    const image = { width: 64, height: 64 };
    const requested: string[] = [];
    const artwork = { get(path: string) { requested.push(path); return path === expected ? image : undefined; } } as Artwork;
    const { drawnImages } = paint({ kind: 'seat', image: source, count: 1 }, false, artwork);
    assert.ok(requested.includes(expected!), 'expected to request ' + expected);
    assert.ok(drawnImages.includes(image), 'expected to paint ' + expected);
    if(source !== expected) assert.ok(!requested.includes(source!));
  }
});
