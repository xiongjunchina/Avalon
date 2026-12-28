import type { Settings } from '@avalon/contracts';
import { buildSetupRoster, type SetupRosterGroup } from './setup-roster.js';

export type DealSettings = Pick<Settings, 'playerCount' | 'brawlModeEnabled' | 'autoRevealRoleEnabled'>;

export function dealTimeLeft(ms: number) {
  return Number.isFinite(ms) ? Math.max(0, Math.min(ms, 5000)) : 0;
}

// Deliberately project only the published setup. No seats, wishes, dealt roles or skins.
export function dealCard({ playerCount, brawlModeEnabled, autoRevealRoleEnabled }: DealSettings, version?: string) {
  const roster = buildSetupRoster({ playerCount, brawlModeEnabled, rolePreferenceEnabled: false }, version);
  const group = ({ camp, total, items }: SetupRosterGroup) => ({
    name: camp === 'blue' ? '蓝方' : '红方', camp, total,
    items: items.map(({ name, count, role, artPrefix, pending }) => ({
      label: name + (count > 1 || pending ? ' ×' + count : ''),
      pending,
      image: artPrefix && role !== 'loyal' && role !== 'minion' ? 'roles/' + artPrefix + '-160.webp' : undefined,
    })),
  });
  return {
    mode: brawlModeEnabled ? '仙魔大乱斗' : '经典模式',
    players: playerCount + ' 人局',
    groups: [group(roster.blue), group(roster.red)],
    hint: autoRevealRoleEnabled ? '发牌后自动亮牌，请避开旁人视线' : '发牌后点击「真身」私下查看身份',
  };
}

type Card = ReturnType<typeof dealCard>;
type Context = CanvasRenderingContext2D;
type Font = (size: number, face: '400' | '700' | 'brush') => string;
const W = 356, H = 518, mid = W / 2;
const turn = 2 * Math.PI;

// One drawing coordinate system for both runtimes, inside the available safe area.
export function dealCardBox(width: number, height: number, top = 0, bottom = 0) {
  const scale = Math.min(width / 393, 1.125, Math.max(1, height - top - bottom - 16) / H);
  const w = W * scale, h = H * scale;
  return {
    x: (width - w) / 2, y: Math.max(top + 8, Math.min((height - h) / 2, height - bottom - h - 8)),
    width: w, height: h,
  };
}

function circle(c: Context, x: number, y: number, radius: number) {
  c.beginPath();
  c.arc(x, y, radius, 0, turn);
}

function paper(c: Context) {
  c.save();
  const ivory = c.createLinearGradient(0, 0, 0, H);
  ivory.addColorStop(0, '#fffdf5');
  ivory.addColorStop(.8, '#fff7e4');
  ivory.addColorStop(1, '#faedce');
  const tint = c.createLinearGradient(0, 0, W, H);
  tint.addColorStop(0, '#d39c3026');
  tint.addColorStop(.24, '#ffffff00');
  tint.addColorStop(.74, '#ffffff00');
  tint.addColorStop(1, '#d39c3026');
  for (const d of [0, 3]) {
    const r = 13 - d;
    c.beginPath();
    c.moveTo(13, d);
    c.arcTo(W-d, d, W-d, H-d, r);
    c.arcTo(W-d, H-d, d, H-d, r);
    c.arcTo(d, H-d, d, d, r);
    c.arcTo(d, d, W-d, d, r);
    c.closePath();
    if (!d) {
      c.save();
      c.shadowColor = '#38150050'; c.shadowBlur = 18; c.shadowOffsetY = 7;
      c.fillStyle = ivory; c.fill();
      c.restore();
      c.fillStyle = tint; c.fill();
    }
    c.strokeStyle = d ? '#d5a33966' : '#d5a339'; c.lineWidth = d ? .8 : 1.5; c.stroke();
  }
  c.strokeStyle = '#d5a339'; c.lineWidth = 1.3;
  for (const x of [1, -1]) for (const y of [1, -1]) {
    c.save();
    c.translate(x > 0 ? 10 : W-10, y > 0 ? 10 : H-10);
    c.scale(x * .705, y * .705);
    c.beginPath();
    c.moveTo(2,42); c.lineTo(2,19); c.lineTo(19,19); c.lineTo(19,2); c.lineTo(42,2);
    c.moveTo(8,38); c.lineTo(8,25); c.lineTo(25,25); c.lineTo(25,8); c.lineTo(38,8);
    c.moveTo(2,14); c.lineTo(2,2); c.lineTo(14,2); c.lineTo(14,14); c.lineTo(7,14); c.lineTo(7,7); c.lineTo(9,7);
    c.stroke(); c.restore();
  }
  c.restore();
}

// Trace the two mirrored clouds and the camp seals without SVG or Path2D on WeChat.
function clock(c: Context, remaining: number) {
  c.save();
  c.translate(mid, 97);
  for (const dir of [1, -1]) {
    c.save();
    c.scale(dir, 1); c.translate(-130, -17.5); c.scale(.73, .73);
    c.strokeStyle = '#cf8d26'; c.lineWidth = 1.45; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(108,34); c.lineTo(41,34); c.bezierCurveTo(27,34,27,20,37,20); c.bezierCurveTo(44,20,43,29,38,28);
    c.moveTo(4,32); c.lineTo(21,32); c.bezierCurveTo(5,21,21,4,33,12); c.bezierCurveTo(37,-4,69,1,62,18);
    c.bezierCurveTo(57,29,43,23,47,15); c.bezierCurveTo(49,10,57,14,53,17);
    c.moveTo(32,40); c.lineTo(83,40); c.bezierCurveTo(102,40,106,19,85,19);
    c.bezierCurveTo(77,-1,62,12,68,21); c.bezierCurveTo(71,26,79,21,73,18);
    c.moveTo(55,29); c.lineTo(79,29); c.bezierCurveTo(90,29,82,22,79,24);
    c.moveTo(8,38); c.lineTo(25,38); c.moveTo(49,46); c.lineTo(68,46);
    c.stroke(); c.restore();
  }
  const gold = c.createLinearGradient(0, -42, 0, 42);
  gold.addColorStop(0, '#fffdf8'); gold.addColorStop(1, '#fff0ba');
  circle(c, 0, 0, 42);
  c.save(); c.shadowColor = '#8e5c1e30'; c.shadowBlur = 10; c.shadowOffsetY = 3;
  c.fillStyle = '#fff7dd'; c.fill(); c.restore();
  c.strokeStyle = '#c48424'; c.lineWidth = 1; c.stroke();
  circle(c, 0, 0, 38); c.fillStyle = gold; c.fill(); c.stroke();
  circle(c, 0, 0, 33.5); c.strokeStyle = '#f4d990'; c.lineWidth = 3; c.stroke();
  c.beginPath(); c.arc(0, 0, 33.5, -turn/4, turn * (remaining/5000 - .25));
  c.strokeStyle = '#a8530c'; c.stroke();
  c.strokeStyle = '#d99433'; c.lineWidth = 1;
  c.beginPath();
  for (let i = 0; i < 20; i++) {
    c.moveTo(0, -30); c.lineTo(0, i % 4 ? -28 : -26); c.rotate(turn/20);
  }
  c.stroke(); c.restore();
}

function seal(c: Context, blue: boolean, x: number, y: number, size: number, ink: string) {
  c.save(); c.translate(x-size/2, y-size/2); c.scale(size/40, size/40);
  c.fillStyle = ink; c.beginPath();
  if (blue) {
    c.moveTo(20,3); c.bezierCurveTo(10,14,15,21,20,27); c.bezierCurveTo(25,21,30,14,20,3);
    c.moveTo(5,11); c.quadraticCurveTo(5,27,19,30); c.quadraticCurveTo(11,23,12,15); c.closePath();
    c.moveTo(35,11); c.quadraticCurveTo(35,27,21,30); c.quadraticCurveTo(29,23,28,15); c.closePath();
    c.moveTo(1,22); c.quadraticCurveTo(4,34,20,32); c.quadraticCurveTo(36,34,39,22);
    c.quadraticCurveTo(33,25,31,25); c.quadraticCurveTo(20,38,9,25);
  } else {
    c.moveTo(19,2); c.bezierCurveTo(24,15,5,14,13,26); c.quadraticCurveTo(6,24,7,16);
    c.quadraticCurveTo(-1,32,18,36); c.bezierCurveTo(9,25,23,25,21,16);
    c.quadraticCurveTo(30,24,22,36); c.quadraticCurveTo(40,32,33,12);
    c.quadraticCurveTo(35,19,28,22); c.quadraticCurveTo(33,10,19,2);
  }
  c.fill(); c.restore();
}

export function paintDealCard(
  c: Context, box: ReturnType<typeof dealCardBox>, card: Card, remaining: number,
  font: Font, getArt: (name: string) => CanvasImageSource | undefined,
) {
  const scale = box.width / W;
  const small = Math.min(15, 12 / scale);
  function text(value: string, x: number, y: number, size: number, color: string, face: Parameters<Font>[1] = '700', max = W) {
    c.font = font(Math.max(small, size), face);
    c.fillStyle = color;
    const width = c.measureText(value).width;
    // Some WeChat canvases ignore the optional maxWidth argument.
    c.save(); c.translate(x, y);
    if (width > max) c.scale(max / width, 1);
    c.fillText(value, 0, 0); c.restore();
  }

  c.save(); c.translate(box.x, box.y); c.scale(scale, scale);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  paper(c);
  c.font = font(Math.max(small, 13.6), '700');
  const left = c.measureText(card.mode).width, right = c.measureText(card.players).width;
  const divider = mid + (left-right)/2;
  text(card.mode, mid-right/2-11, 34, 13.6, '#795024');
  text(card.players, mid+left/2+11, 34, 13.6, '#795024');
  c.save(); c.translate(divider, 34); c.rotate(Math.PI/4); c.fillStyle = '#ca8b2b'; c.fillRect(-2,-2,4,4); c.restore();
  clock(c, remaining);
  text(remaining > 0 ? '正在发牌' : '同步身份', mid, 166, 31.2, '#831843', 'brush');

  for (const group of card.groups) {
    const blue = group.camp === 'blue';
    const ink = blue ? '#174b99' : '#ab2522', stroke = blue ? '#4879ad' : '#bb6854';
    const y = blue ? 213.5 : 344.5;
    for (const dir of [-1, 1]) {
      const line = c.createLinearGradient(mid + dir*162, y, mid + dir*56, y);
      line.addColorStop(0, 'rgba(255,255,255,0)'); line.addColorStop(1, stroke);
      c.fillStyle = line; c.fillRect(mid + (dir === -1 ? -162 : 56), y-.5, 106, 1);
    }
    seal(c, blue, mid-36, y, 21, ink);
    text(group.name, mid-5, y, 16, ink);
    text(String(group.total), mid+21, y, 20, ink);
    text('人', mid+39, y, 16, ink);
    const slot = 324 / group.items.length;
    group.items.forEach((role, i) => {
      const x = 16 + (i+.5)*slot, cy = y+50;
      circle(c, x, cy, 26.6);
      c.save(); c.shadowColor = '#63310930'; c.shadowBlur = 5; c.shadowOffsetY = 2;
      c.fillStyle = '#fffae7'; c.fill(); c.restore();
      c.lineWidth = 1.6; c.strokeStyle = stroke; c.stroke();
      const image = role.image && getArt(role.image);
      circle(c, x, cy, 25);
      if (image) {
        c.save(); c.clip(); c.drawImage(image, x-25, cy-25, 50, 50); c.restore();
      } else {
        const wash = c.createLinearGradient(x, cy-25, x, cy+25);
        wash.addColorStop(0, '#fffdf6'); wash.addColorStop(1, blue ? '#d9edff' : '#ffe2d8');
        c.fillStyle = wash; c.fill();
        if (role.pending) text('?', x, cy, 27, ink);
        else seal(c, blue, x, cy, 32, ink);
      }
      text(role.label, x, y+92, 13.3, blue ? '#123969' : '#7e191a', '700', slot-3);
    });
  }

  c.fillStyle = '#c5883044'; c.fillRect(34, 462.5, 288, 1);
  const brown = '#6e5032';
  const hint = card.hint.split(/(真身)/).map(value => {
    const weight = value === '真身' ? '700' : '400';
    c.font = font(Math.max(13.1, small), weight);
    return { value, weight, width: c.measureText(value).width } as const;
  });
  let cursor = mid + 11 - hint.reduce((sum, part) => sum + part.width, 0) / 2;
  const lockX = cursor - 22;
  c.strokeStyle = brown; c.lineWidth = 1.35; c.lineJoin = 'round';
  c.beginPath(); c.arc(lockX, 482, 3.7, Math.PI, turn); c.lineTo(lockX+3.7, 484);
  c.moveTo(lockX-3.7, 482); c.lineTo(lockX-3.7, 484);
  c.rect(lockX-5, 484, 10, 6); c.moveTo(lockX, 486); c.lineTo(lockX, 488); c.stroke();
  for (const { value, width, weight } of hint) {
    text(value, cursor + width/2, 485, 13.1, weight === '700' ? '#b51e21' : brown, weight);
    cursor += width;
  }
  text(remaining > 0 ? String(Math.ceil(remaining / 1000)) : '·', mid, 97, 39.7, '#843509');
  c.restore();
}
