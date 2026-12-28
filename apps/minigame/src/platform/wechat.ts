import type { ProfileRuntime } from './wechat-profile.js';
import type { PrivacyRuntime } from './privacy.js';
import type { NativeVoiceRuntime } from './native-voice.js';
import type { SafeViewport } from '../ui/layout.js';
export interface WxRequestOptions {
  url: string;
  method?: string;
  header?: Record<string, string>;
  data?: unknown;
  success(result: { statusCode: number; data: unknown; header?: Record<string, string> }): void;
  fail(error: unknown): void;
}

export interface WxSocketTask {
  send(options: { data: string }): void;
  close(options?: { code?: number; reason?: string }): void;
  onOpen(callback: () => void): void;
  onMessage(callback: (event: { data: string }) => void): void;
  onClose(callback: (event: { code: number }) => void): void;
  onError(callback: (error: unknown) => void): void;
}

export interface WxImage {
  width: number;
  height: number;
  src: string;
  onload: (() => void) | null;
  onerror: (() => void) | null;
}

export interface WxAvatarCanvas {
  width: number;
  height: number;
  getContext(type: '2d'): Pick<CanvasRenderingContext2D, 'drawImage'> | null;
  toTempFilePathSync(options: { fileType: 'jpg'; quality: number }): string;
}

export interface WxRuntime extends NativeVoiceRuntime, PrivacyRuntime, ProfileRuntime {
  createCanvas(): HTMLCanvasElement;
  loadFont?(path: string): string | null;
  createOffscreenCanvas?(options: { type: '2d'; width: number; height: number }): WxAvatarCanvas;
  createImage?(): WxImage;
  loadSubpackage?(options:{name:string;success():void;fail(error:unknown):void;complete?():void}):unknown;
  chooseImage?(options: { count: number; sizeType: string[]; sourceType: string[];
    success(result: { tempFilePaths: string[]; tempFiles?: { size: number }[] }): void; fail(error: unknown): void }): void;
  getFileSystemManager?(): { readFileSync(path: string, encoding: 'base64'): string | ArrayBuffer };
  getSystemInfoSync(): { platform?: string; windowWidth?: number; windowHeight?: number; screenWidth: number; screenHeight: number; pixelRatio: number; safeArea?: { top: number; bottom: number; left?:number; right?:number } };
  getMenuButtonBoundingClientRect?(): { top: number; bottom: number;left?:number;right?:number;width?:number;height?:number };
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, value: unknown): void;
  removeStorageSync(key: string): void;
  setClipboardData?(options: { data: string; success(): void; fail(error: unknown): void }): void;
  request(options: WxRequestOptions): void;
  connectSocket(options: { url: string; header?: Record<string, string> }): WxSocketTask;
  login(options: { success(result: { code: string }): void; fail(error: unknown): void }): void;
  showKeyboard?(options: { defaultValue?: string; maxLength?: number; confirmType?: string; success?(): void; fail?(error: unknown): void }): void;
  updateKeyboard?(options:{value:string}):void;
  hideKeyboard?(): void;
  onKeyboardHeightChange?(callback: (event:{height:number})=>void):void;
  offKeyboardHeightChange?(callback: (event:{height:number})=>void):void;
  onKeyboardConfirm?(callback: (event: { value: string }) => void): void;
  offKeyboardConfirm?(callback: (event: { value: string }) => void): void;
  onKeyboardComplete?(callback: (event?: { value?: string }) => void): void;
  offKeyboardComplete?(callback: (event?: { value?: string }) => void): void;
  onKeyboardInput?(callback: (event: { value: string }) => void): void;
  offKeyboardInput?(callback: (event: { value: string }) => void): void;
  onWheel?(callback: (event: { x: number; y: number; deltaX: number; deltaY: number }) => void): void;
  onMouseDown?(callback: (event: MousePoint & { button: number }) => void): void;
  onMouseMove?(callback: (event: MousePoint) => void): void;
  onMouseUp?(callback: (event: MousePoint & { button: number }) => void): void;
  onWindowResize?(callback: (size: WindowSize) => void): void;
  onTouchStart?(callback: (event: { touches: { clientX: number; clientY: number }[] }) => void): void;
  onTouchMove?(callback: (event: { touches: { clientX: number; clientY: number }[] }) => void): void;
  onTouchCancel?(callback: () => void): void;
  onTouchEnd?(callback: (event: { changedTouches: { clientX: number; clientY: number }[] }) => void): void;
  createInnerAudioContext?(): { src: string; loop?: boolean; volume?: number; play(): void; pause(): void; stop(): void; destroy(): void; onEnded?(callback: () => void): void; onError?(callback: (error?: {errCode?:number;errMsg?:string}) => void): void };
  onShow(callback: (options?: { query?: { invite?: string } }) => void): void;
  onHide(callback: () => void): void;
  onShareAppMessage?(callback: () => { title: string; imageUrl: string; query?: string }): void;
  onShareTimeline?(callback: () => { title: string; imageUrl: string }): void;
  showShareMenu?(options: { menus: ('shareAppMessage' | 'shareTimeline')[]; fail?(): void }): void;
  shareAppMessage?(options: { title: string; imageUrl: string; query: string }): void;
  getAccountInfoSync?(): { miniProgram?: { envVersion?: string } };
  getLaunchOptionsSync?(): { query?: { invite?: string } };
  vibrateShort?(options?: { type?: 'light' | 'medium' | 'heavy'; success?(): void; fail?(): void }): void;
  setPreferredFramesPerSecond?(fps:number):void;
  requestAnimationFrame?(callback: () => void): number;
}

export interface WindowSize { windowWidth: number; windowHeight: number }
interface MousePoint { x: number; y: number }

export function desktopInput(runtime: WxRuntime) {
  const platform = runtime.getSystemInfoSync?.().platform?.toLowerCase();
  return platform ? ['windows', 'mac', 'macos', 'win32', 'darwin', 'linux', 'devtools', 'ohos_pc'].includes(platform)
    : !!(runtime.onWheel || runtime.onMouseDown);
}

export class WechatPlatform {
  constructor(readonly runtime: WxRuntime) {}
  vibrate(type: 'light' | 'medium' | 'heavy' = 'light') {
    try { this.runtime.vibrateShort?.({ type }); } catch { /* ignore on unsupported devices */ }
  }
  canvas() { return this.runtime.createCanvas(); }
  screen() { return this.runtime.getSystemInfoSync(); }
  viewport(size?: WindowSize): SafeViewport {
    const info = this.screen();
    // A desktop window can be much smaller than the physical screen. The
    // resize callback is authoritative even if getSystemInfoSync still lags.
    const desktop = desktopInput(this.runtime);
    const width = size?.windowWidth ?? info.windowWidth;
    const height = size?.windowHeight ?? info.windowHeight;
    const screen = desktop && width && height && width > 0 && height > 0 ? {
      ...info, screenWidth: width, screenHeight: height,
      safeArea: info.screenWidth === width && info.screenHeight === height ? info.safeArea : undefined,
    } : info;
    const statusTop = screen.safeArea?.top ?? 0;
    const insets={
      left:Math.max(0,screen.safeArea?.left??0),
      right:Math.max(0,screen.screenWidth-(screen.safeArea?.right??screen.screenWidth)),
    };
    const bottom=Math.max(screen.screenWidth<760?24:0,screen.screenHeight-(screen.safeArea?.bottom??screen.screenHeight));
    // Share the navigation row when the complete native exclusion rectangle is known.
    let top = statusTop + 44;
    try {
      const capsule = this.runtime.getMenuButtonBoundingClientRect?.();
      if(capsule&&Number.isFinite(capsule.left)&&Number.isFinite(capsule.right)&&capsule.left!>0&&capsule.right!<=screen.screenWidth&&capsule.right!>capsule.left!&&Number.isFinite(capsule.top)&&capsule.top>=0&&capsule.bottom>capsule.top&&capsule.bottom<screen.screenHeight/2){
        return {width:screen.screenWidth,height:screen.screenHeight,top:statusTop,bottom,...insets,menuButton:{left:capsule.left!,right:capsule.right!,top:capsule.top,bottom:capsule.bottom,width:capsule.right!-capsule.left!,height:capsule.bottom-capsule.top}};
      }
      if (capsule && Number.isFinite(capsule.bottom) && capsule.bottom > statusTop && capsule.bottom < screen.screenHeight / 2)
        top = Math.max(top, capsule.bottom + 8);
    } catch { /* Older runtimes use the conservative navigation-row reserve. */ }
    return { width: screen.screenWidth, height: screen.screenHeight, top,
      bottom,...insets };
  }
  get(key: string) { return this.runtime.getStorageSync(key); }
  set(key: string, value: unknown) { this.runtime.setStorageSync(key, value); }
  remove(key: string) { this.runtime.removeStorageSync(key); }
  request(options: WxRequestOptions) { this.runtime.request(options); }
  socket(url: string, header?: Record<string, string>) { return this.runtime.connectSocket({ url, header }); }
  login(): Promise<string> {
    return new Promise((resolve, reject) => this.runtime.login({ success: value => value.code?.trim() ? resolve(value.code) : reject(new Error('WECHAT_LOGIN_FAILED')), fail: cause => { const message = cause && typeof cause === 'object' && 'errMsg' in cause ? String(cause.errMsg) : ''; reject(new Error(/timeout/i.test(message) ? 'WECHAT_LOGIN_TIMEOUT' : /cancel/i.test(message) ? 'WECHAT_LOGIN_CANCELLED' : 'WECHAT_LOGIN_FAILED')); } }));
  }
  onShow(callback: (options?: { query?: { invite?: string } }) => void) { this.runtime.onShow(callback); }
  onHide(callback: () => void) { this.runtime.onHide(callback); }
}
