/** The same transparent, top-left sword for SVG and WeChat Canvas. */
export const swordBadge = { left: -1, top: -2, percent: 43, viewBox: 48, scale: 0.906 };

export const swordGradients = {
  blade: { line: [13.1, 13.1, 41.45, 44.6], stops: [[0, '#b5001a'], [0.37, '#fa0528'], [1, '#ff451e']] },
  gilt: { line: [3.9, 30.7, 30.7, 3.9], stops: [[0, '#ff9b21'], [0.4, '#fff8b5'], [1, '#ffb533']] },
} as const;

type SwordPart = {
  points: number[];
  fill: `#${string}` | keyof typeof swordGradients;
  stroke?: string;
  width?: number;
};

export const swordParts: SwordPart[] = [
  { points: [12.8,22.4, 22.4,12.8, 39.3,30.7, 45.3,45.3, 30.7,39.3], fill:'#a8001e', stroke:'#53081b', width:3.4 },
  { points: [13.1,22.1, 22.1,13.1, 38.9,31.3, 44.6,44.6, 31.3,38.9], fill:'blade', stroke:'#ffcc87', width:1.6 },
  { points: [18,18, 43,43, 31.8,38.2, 14.8,21.2], fill:'#c10023' },
  { points: [19,19, 24.5,22.1, 40,40, 22,24.5], fill:'#ff9d7a' },
  { points: [2.1,7.3, 7.3,2.1, 11.2,4.9, 10.7,7.1, 19.6,16, 16,19.6, 7.1,10.7, 4.9,11.2], fill:'#cf001b', stroke:'#54091a', width:3.5 },
  { points: [4.3,7, 7,4.3, 9.3,6.6, 6.6,9.3], fill:'#ffd57c' },
  { points: [3.9,26.4, 9.3,25, 13.2,18.3, 12.8,12.8, 18.3,13.2, 25,9.3, 26.4,3.9, 30.7,10.8, 23,19.1, 22,22, 19.1,23, 10.8,30.7], fill:'gilt', stroke:'#53091b', width:3.2 },
  { points: [12.6,17.7, 17.7,12.6, 22.6,17.7, 17.7,22.6], fill:'#ed0024', stroke:'#80031a', width:1.8 },
];

export function paintAssassinationSword(ctx: CanvasRenderingContext2D, avatarLeft: number, avatarTop: number, avatarSize: number) {
  const { left, top, percent, viewBox, scale } = swordBadge;
  const factor = avatarSize * percent / 100 * scale / viewBox;
  ctx.save();
  ctx.translate(avatarLeft + left, avatarTop + top);
  ctx.scale(factor, factor);
  ctx.lineJoin = 'round';
  for (const { points, fill, stroke, width } of swordParts) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    if (fill === 'blade' || fill === 'gilt') {
      const { line, stops } = swordGradients[fill];
      const gradient = ctx.createLinearGradient(line[0], line[1], line[2], line[3]);
      for (const [offset, color] of stops) gradient.addColorStop(offset, color);
      ctx.fillStyle = gradient;
    } else {
      ctx.fillStyle = fill;
    }
    ctx.fill();
    if (stroke && width) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  ctx.restore();
}
