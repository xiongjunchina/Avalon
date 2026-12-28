import type { WechatPlatform } from '../platform/wechat.js';
import type { SafeViewport } from './layout.js';

export function resizeCanvas(canvas: HTMLCanvasElement, viewport: SafeViewport, ratio: number) {
  // Assigning the backing dimensions resets the transform before rescaling.
  canvas.width = Math.round(viewport.width * ratio);
  canvas.height = Math.round(viewport.height * ratio);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is unavailable');
  context.scale(ratio, ratio);
  return context;
}

export function drawShell(platform: WechatPlatform, viewport = platform.viewport()): HTMLCanvasElement {
  const canvas = platform.canvas();
  const context = resizeCanvas(canvas, viewport, platform.screen().pixelRatio);
  context.fillStyle = '#101b2a';
  context.fillRect(0, 0, viewport.width, viewport.height);
  context.textAlign = 'center';
  context.fillStyle = '#e8d5a8';
  context.font = 'bold 30px sans-serif';
  context.fillText('嘻游 · 谁是真悟空', viewport.width / 2, viewport.height * 0.38);
  context.font = '16px sans-serif';
  context.fillText('正在准备小游戏…', viewport.width / 2, viewport.height * 0.47);
  return canvas;
}
