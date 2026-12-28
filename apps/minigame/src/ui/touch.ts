import { desktopInput, type WxRuntime } from '../platform/wechat.js';

type Point = { clientX: number; clientY: number };
type Source = 'touch' | 'mouse';
interface Navigation {
  scrollBy(delta: number, inFrame?: boolean): unknown;
  tap(x: number, y: number): void;
  canScrollHorizontal?(x: number, y: number): boolean;
  scrollHorizontal?(delta: number): void;
  pressStart?(x: number, y: number): void;
  pressEnd?(): void;
}

const distance = (a: Point, b: Point) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
const mousePoint = ({ x, y }: { x: number; y: number }) => ({ clientX: x, clientY: y });

/** One gesture owns a press, even if WeChat mirrors mouse input as touches. */
export function attachTouchNavigation(runtime: WxRuntime, actions: Navigation) {
  const desktop = desktopInput(runtime);
  const raf = runtime.requestAnimationFrame?.bind(runtime) ??
    (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : undefined);
  let generation = 0, lastTime = 0, lastMotion = 0, velocity = 0;
  let active: { source: Source; start: Point; last: Point; axis?: 'x' | 'y'; mirrored?: boolean } | undefined;
  let released: { source: Source; start: Point; point: Point; at: number } | undefined;

  function coast(token: number) {
    let previous = Date.now();
    const frame = () => {
      if (token !== generation) return;
      const now = Date.now(), dt = Math.min(32, Math.max(1, now - previous));
      previous = now;
      velocity *= Math.exp(-dt / 180);
      if (Math.abs(velocity) < .025 || actions.scrollBy(velocity * dt, true) === false) return;
      raf?.(frame);
    };
    raf?.(frame);
  }

  function cancel() {
    generation++;
    if (active) actions.pressEnd?.();
    active = undefined;
    released = undefined;
  }

  function begin(source: Source, point: Point) {
    if (active && active.source !== source) {
      active.mirrored = true;
      return;
    }
    // Some desktop clients synthesize a second tap after the native mouse-up.
    if (desktop && released && source !== released.source &&
        Date.now() - released.at < 100 &&
        (distance(released.point, point) <= 6 || distance(released.start, point) <= 6)) return;
    cancel();
    lastTime = lastMotion = Date.now();
    velocity = 0;
    active = { source, start: point, last: point };
    actions.pressStart?.(point.clientX, point.clientY);
  }

  function move(source: Source, point: Point) {
    if (!active) return;
    // A second stream can contain the only move events. The first stream
    // that crosses the drag threshold owns motion until release.
    if (active.source !== source && (!active.mirrored || active.axis)) return;
    const { start, last } = active;
    if (!active.axis) {
      if (distance(point, start) <= 6) return;
      active.source = source;
      actions.pressEnd?.();
      active.axis = Math.abs(point.clientX - start.clientX) > Math.abs(point.clientY - start.clientY)
        && actions.canScrollHorizontal?.(start.clientX, start.clientY) ? 'x' : 'y';
    }
    if (active.axis === 'x') {
      actions.scrollHorizontal?.(last.clientX - point.clientX);
    } else {
      const now = Date.now(), delta = last.clientY - point.clientY;
      if (delta) {
        velocity = Math.max(-2.5, Math.min(2.5, delta / Math.max(8, now - lastTime)));
        lastMotion = now;
        actions.scrollBy(delta);
      }
      lastTime = now;
    }
    active.last = point;
  }

  function end(source: Source, point?: Point) {
    if (!active || (active.source !== source && !active.mirrored)) return;
    if (!point) return cancel();
    move(source, point);
    const gesture = active;
    active = undefined;
    if (desktop) released = { source, start: gesture.start, point, at: Date.now() };
    if (!gesture.axis) {
      actions.pressEnd?.();
      actions.tap(point.clientX, point.clientY);
    } else if (gesture.axis === 'y' && source === 'touch' && !gesture.mirrored &&
        Date.now() - lastMotion < 80 && Math.abs(velocity) > .08) {
      coast(generation);
    }
  }

  runtime.onTouchStart?.(({ touches }) => touches.length === 1 ? begin('touch', touches[0]!) : cancel());
  runtime.onTouchMove?.(({ touches }) => touches.length === 1 ? move('touch', touches[0]!) : cancel());
  runtime.onTouchEnd?.(event => end('touch', event.changedTouches[0]));
  runtime.onTouchCancel?.(() => { if (active?.source !== 'mouse') cancel(); });

  if (desktop) {
    runtime.onWheel?.(({ deltaX, deltaY, x, y }) => {
      if (!Number.isFinite(deltaY) || (!deltaY && !deltaX)) return;
      // The system already applies trackpad inertia. Keep fractional deltas.
      cancel();
      if (Number.isFinite(deltaX) && Math.abs(deltaX) > Math.abs(deltaY) && actions.canScrollHorizontal?.(x, y)) {
        actions.scrollHorizontal?.(deltaX);
      } else if (deltaY) actions.scrollBy(deltaY);
    });
    if (runtime.onMouseDown && runtime.onMouseUp && runtime.onMouseMove) {
      runtime.onMouseDown(event => { if (event.button === 0) begin('mouse', mousePoint(event)); });
      runtime.onMouseMove(event => move('mouse', mousePoint(event)));
      runtime.onMouseUp(event => { if (event.button === 0) end('mouse', mousePoint(event)); });
    }
  }
  return cancel;
}
