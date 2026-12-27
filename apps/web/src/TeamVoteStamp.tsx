import { useLayoutEffect, useRef, useState } from 'react';
import type { GameView, Settings } from '@avalon/contracts';
import type { TiltedTableScene } from '../../../packages/contracts/src/table-layout/index.js';
import { TeamVoteTracker, type VoteStamp } from './team-vote-feedback.js';
import { paintVoteStamp, stampBox } from './vote-stamp.js';

export function useVoteStamp(game: GameView, scope: Settings['rejectionScope'], connected: boolean) {
  const [tracker] = useState(() => new TeamVoteTracker());
  const [stamp, setStamp] = useState<VoteStamp>();
  useLayoutEffect(() => {
    const sync = () => setStamp(tracker.update(game, connected && !document.hidden, scope, Date.now()));
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [game, connected, scope, tracker]);
  useLayoutEffect(() => {
    if (!stamp) return;
    const timer = setTimeout(() => setStamp(undefined), stamp.started + stamp.duration - Date.now());
    return () => clearTimeout(timer);
  }, [stamp]);
  return stamp;
}

export function TeamVoteStamp({ stamp, scene, width }: { stamp: VoteStamp; scene: TiltedTableScene; width: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = stampBox({ x: 0, y: 0, width, height: scene.height }, scene.positions.map((p, i) => ({
    x: p.left / 100 * width - scene.cardWidth / 2, y: p.top / 100 * scene.height - scene.cardHeights[i]! / 2,
    width: scene.cardWidth, height: scene.cardHeights[i]!,
  })));
  const w = box?.width, h = box?.height;
  useLayoutEffect(() => {
    const el = canvas.current, ctx = el?.getContext('2d');
    if (!ctx || !el || !w || !h) return;
    const ratio = window.devicePixelRatio || 1;
    el.width = Math.ceil(w * ratio);
    el.height = Math.ceil(h * ratio);
    ctx.scale(ratio, ratio);
    const styles = getComputedStyle(el);
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      paintVoteStamp(ctx, { x: 0, y: 0, width: w, height: h }, stamp, Date.now() - stamp.started,
        styles.getPropertyValue('--calligraphy').trim() || 'serif', styles.fontFamily, true);
    };
    draw();
    if (stamp.handover) {
      const timer = setTimeout(draw, Math.max(0, stamp.started + 1200 - Date.now()));
      return () => clearTimeout(timer);
    }
  }, [stamp, w, h]);
  if (!box) return null;
  return <canvas ref={canvas} className="team-vote-stamp" role="status"
    aria-label={[stamp.title, stamp.tally, stamp.detail, stamp.handover].filter(Boolean).join('，')}
    style={{ left: box.x, top: box.y, width: w, height: h, animationDuration: stamp.duration + 'ms' }} />;
}
