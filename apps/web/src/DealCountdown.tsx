import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { dealCard, dealCardBox, dealTimeLeft, paintDealCard, type DealSettings } from './deal-card';
import { assetUrl } from './deployment';

export function remainingSeconds(remainingMs: number, elapsedMs: number) {
  return Math.ceil(dealTimeLeft(remainingMs - elapsedMs) / 1000);
}

function DealCanvas({ card, remaining }: { card: ReturnType<typeof dealCard>; remaining: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const repaint = useRef<((ms: number) => void) | undefined>(undefined);
  useLayoutEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const images = new Map<string, HTMLImageElement>();
    const styles = getComputedStyle(canvas);
    const font = (size: number, face: '400' | '700' | 'brush') =>
      (face === 'brush' ? '400' : face) + ' ' + size + 'px ' + styles.getPropertyValue(face === 'brush' ? '--calligraphy' : '--sans');
    let time = 0;
    const draw = () => {
      const { clientWidth: w, clientHeight: h } = canvas;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      if (canvas.width !== Math.round(w*dpr)) canvas.width = Math.round(w*dpr);
      if (canvas.height !== Math.round(h*dpr)) canvas.height = Math.round(h*dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      paintDealCard(ctx, dealCardBox(w, h), card, time, font, name => {
        const image = images.get(name);
        return image?.naturalWidth ? image : undefined;
      });
    };
    repaint.current = ms => { time = ms; draw(); };
    const resize = new ResizeObserver(draw);
    resize.observe(canvas);
    for (const { items } of card.groups) for (const { image } of items) {
      if (!image) continue;
      const portrait = new Image();
      images.set(image, portrait);
      portrait.onload = draw;
      portrait.src = assetUrl('/art/' + image + '?v=audit1');
    }
    // Canvas text does not repaint by itself when a subset font finishes loading.
    let active = true;
    const labels = card.groups.flatMap(g => g.items.map(r => r.label)).join('');
    void Promise.allSettled([
      document.fonts.load(font(31, 'brush'), '正在发牌同步身份'),
      document.fonts.load(font(14, '700'), card.mode + card.players + '蓝方红方人0123456789真身' + labels),
      document.fonts.load(font(13, '400'), card.hint),
    ]).then(() => { if (active) draw(); });
    return () => {
      active = false;
      resize.disconnect();
      images.forEach(image => { image.onload = null; });
      repaint.current = undefined;
    };
  }, [card]);
  useLayoutEffect(() => { repaint.current?.(remaining); }, [card, remaining]);
  return <canvas ref={ref} aria-hidden="true" />;
}

export function DealCountdown({ deadline, serverTime, connected, onTick, settings, rulesetVersion }: {
  deadline?: string;
  serverTime?: string;
  connected: boolean;
  onTick?: () => void;
  settings: DealSettings;
  rulesetVersion?: string;
}) {
  const anchor = useMemo(() => ({
    received: performance.now(),
    remaining: deadline && serverTime ? Date.parse(deadline)-Date.parse(serverTime) : 0,
  }), [deadline, serverTime]);
  const { playerCount, brawlModeEnabled, autoRevealRoleEnabled } = settings;
  const card = useMemo(() => dealCard({ playerCount, brawlModeEnabled, autoRevealRoleEnabled }, rulesetVersion),
    [playerCount, brawlModeEnabled, autoRevealRoleEnabled, rulesetVersion]);
  const [, render] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => render(n => n+1), 100);
    return () => clearInterval(timer);
  }, []);
  const remaining = dealTimeLeft(anchor.remaining - (performance.now() - anchor.received));
  const seconds = remainingSeconds(remaining, 0);
  const previousSecond = useRef(seconds);
  useEffect(() => {
    if (connected && seconds > 0 && seconds <= 3 && seconds === previousSecond.current-1) onTick?.();
    previousSecond.current = seconds;
  }, [seconds, connected, onTick]);
  if (!connected) return <p className="deal-offline" role="status">连接恢复后继续同步发牌</p>;
  return <section className="deal-countdown" data-scene="sword" aria-label="发牌倒计时">
    <DealCanvas card={card} remaining={remaining} />
    <div className="sr-only">
      {card.mode} · {card.players}
      <p role="status" aria-live="polite">{seconds > 0 ? `正在发牌，还需${seconds}秒` : '正在同步身份牌…'}</p>
      {card.groups.map(group => <p key={group.camp}>{group.name} {group.total} 人，{group.items.map(r => r.label).join('、')}</p>)}
      {card.hint}
    </div>
  </section>;
}
