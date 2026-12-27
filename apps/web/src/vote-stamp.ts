import type { VoteStamp } from './team-vote-feedback.js';

type Box = { x: number; y: number; width: number; height: number };

// Find the unobstructed interval around the table centre. The ellipse is tilted:
// a fixed-width banner would cover names on some of the 5–12 seat layouts.
export function stampBox(arena: Box, seats: Box[]): Box | undefined {
  const cx = arena.x + arena.width / 2, cy = arena.y + arena.height / 2;
  let best: Box | undefined, score = 0;
  for (const height of [82, 74, 66, 58, 50]) {
    for (let offset = -20; offset <= 20; offset += 2) {
      const y = cy - height / 2 + offset;
      let left = arena.x, right = arena.x + arena.width;
      for (const seat of seats) {
        if (seat.y + seat.height + 3 <= y || seat.y - 3 >= y + height) continue;
        if (seat.x + seat.width / 2 < cx) left = Math.max(left, seat.x + seat.width + 3);
        else right = Math.min(right, seat.x - 3);
      }
      const width = Math.min(174, Math.floor(right - left));
      const x = Math.min(right - width, Math.max(left, cx - width / 2));
      const drift = Math.abs(x + width / 2 - cx);
      const value = Math.min(width, 148) + height * 1.5 - Math.abs(offset) - drift;
      if (value > score && width >= 74 && drift <= 30) {
        best = { x, y, width, height };
        score = value;
      }
    }
  }
  return best;
}

const inks = { jade: '#075744', red: '#9d251c', danger: '#75152b', amber: '#92400a' };

export function paintVoteStamp(ctx: CanvasRenderingContext2D, box: Box, stamp: VoteStamp,
  age: number, brush: string, sans: string, reduced = false) {
  if (age < 0 || age >= stamp.duration) return;
  const { width: w, height: h } = box;
  const handover = age >= 1200 ? stamp.handover : undefined;
  const progress = Math.min(1, age / 180);
  ctx.save();
  ctx.translate(box.x + w / 2, box.y + h / 2);
  if (!reduced) {
    const scale = 1 - .16 * (1 - progress) ** 2;
    ctx.scale(scale, scale);
    ctx.globalAlpha *= Math.min(1, (stamp.duration - age) / 170);
  }
  // Cut corners and a fine inset gold line echo the existing table ornaments.
  for (const inset of [1, 4]) {
    const x = w / 2 - inset, y = h / 2 - inset, cut = 8 - inset;
    ctx.beginPath();
    ctx.moveTo(-x + cut, -y); ctx.lineTo(x - cut, -y); ctx.lineTo(x, -y + cut);
    ctx.lineTo(x, y - cut); ctx.lineTo(x - cut, y); ctx.lineTo(-x + cut, y);
    ctx.lineTo(-x, y - cut); ctx.lineTo(-x, -y + cut); ctx.closePath();
    if (inset === 1) { ctx.fillStyle = inks[stamp.tone]; ctx.fill(); }
    ctx.strokeStyle = inset === 1 ? '#ffdf8a' : '#edc376';
    ctx.lineWidth = inset === 1 ? 1.6 : .7;
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const line = (value: string, y: number, size: number, color: string, title = false) => {
    ctx.font = title ? `400 ${size}px ${brush}` : `600 ${size}px ${sans}`;
    ctx.fillStyle = color;
    ctx.fillText(value, 0, y, w - 14);
  };
  const tight = w < 120;
  const totals = tight ? stamp.tally.replace('赞成', '赞').replace('反对', '反').replace('弃权', '弃') : stamp.tally;
  const next = tight ? handover?.split(' · ').at(-1) : handover;
  const detail = tight ? stamp.detail.replace('组队未通过', '未通过').replace(' · ', ' ').replace('两流必发 下队免表决','两流必发') : stamp.detail;
  line(stamp.title, -h * .235, Math.min(Math.floor(h * .34), tight ? 20 : 27), '#fff9e2', true);
  line(next || totals, h * .055, Math.min(13, Math.floor(h * .19)), '#fffaf0');
  line(detail, h * .287, Math.min(12, Math.floor(h * .18)), '#ffe39a');
  ctx.restore();
}
