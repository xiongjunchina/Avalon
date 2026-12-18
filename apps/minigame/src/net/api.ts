import {applicationUrl} from './urls.js';
import type { User } from '@avalon/contracts';
import type { WechatPlatform } from '../platform/wechat.js';
import { MiniGameSession } from './session.js';

export function networkCode(error: unknown): string {
  const message = error && typeof error === 'object' && 'errMsg' in error ? String(error.errMsg) : '';
  if (/not in domain list|url not in|合法域名/i.test(message)) return 'NETWORK_DOMAIN';
  if (/ssl|tls|certificate|hand.?shake/i.test(message)) return 'NETWORK_TLS';
  if (/timeout|timed out/i.test(message)) return 'NETWORK_TIMEOUT';
  return 'NETWORK';
}

export class MiniGameApi {
  readonly session: MiniGameSession;
  private expectedUserId?:string;
  constructor(
    private readonly platform: WechatPlatform,
    private readonly baseUrl: string,
    private readonly options: { timeoutMs?: number } = {},
  ) {
    this.session = new MiniGameSession(platform);
  }

  request<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', options: { timeoutMs?: number } = {}): Promise<T> {
    const token = this.session.get();
    return new Promise((resolve, reject) => {
      let finished = false;
      const finish = (action: () => void) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        action();
      };
      const timer = setTimeout(() => finish(() => reject(new Error('NETWORK_TIMEOUT'))), options.timeoutMs ?? this.options.timeoutMs ?? 10_000);
      this.platform.request({
        url: applicationUrl(this.baseUrl,`api${path}`),
        method,
        header: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(!path.startsWith('/sessions/')&&!(path==='/me'&&method==='GET')&&this.expectedUserId?{'X-Avalon-User':this.expectedUserId}:{}),
        },
        ...(body === undefined ? {} : { data: body }),
        success: response => finish(() => {
          if (response.statusCode < 200 || response.statusCode >= 300) {
            const error = response.data && typeof response.data === 'object' && 'error' in response.data
              ? String(response.data.error) : `HTTP_${response.statusCode}`;
            reject(new Error(error));
          } else if (typeof response.data === 'string' || response.data == null) {
            reject(new Error('NETWORK_RESPONSE'));
          } else resolve(response.data as T);
        }),
        fail: cause => finish(() => reject(new Error(networkCode(cause)))),
      });
    });
  }

  // Recovery and automatic re-login can only restore an existing WeChat account.
  login() { return this.wechatSession('resume'); }

  loginAfterConsent(nickname?: string) { return this.wechatSession('register', nickname); }

  private async wechatSession(intent: 'resume' | 'register', nickname?: string): Promise<{ user: User; token: string; newlyCreated?:boolean }> {
    const code = await this.platform.login();
    const result = await this.request<{ user: User; token: string; newlyCreated?:boolean }>('/sessions/minigame', {
      code, intent, ...(nickname ? { nickname } : {}),
    });
    if (!result.token || !result.user?.id) throw Error('SESSION_TOKEN_MISSING');
    this.session.set(result.token);
    this.expectedUserId=result.user.id;
    return result;
  }

  async resumeOnLaunch(): Promise<User | undefined> {
    if (!this.session.get()) return;
    try {
      return await this.refresh();
    } catch (error) {
      if (!(error instanceof Error) || !['UNAUTHENTICATED', 'SESSION_EXPIRED', 'HTTP_401'].includes(error.message)) throw error;
    }
    // Only an expired session can reach this path. Never register on another user's device.
    this.clearSession();
    try {
      return (await this.login()).user;
    } catch (error) {
      if (error instanceof Error && error.message === 'WECHAT_REGISTRATION_REQUIRED') return;
      throw error;
    }
  }

  async refresh(): Promise<User> {
    const result = await this.request<{ user: User }>('/sessions/refresh', {}, 'POST');
    this.expectedUserId=result.user.id;
    return result.user;
  }

  async switchAccount(playerCode: string, expectedUserId?: string,recoveryCode?:string): Promise<User> {
    return this.restoreAccount(playerCode,expectedUserId,recoveryCode?{recoveryCode}:{});
  }
  async loginWithPassphrase(playerCode:string,passphrase:string,expectedUserId?:string):Promise<User>{
    return this.restoreAccount(playerCode,expectedUserId,{passphrase});
  }
  private async restoreAccount(playerCode:string,expectedUserId:string|undefined,proof:{recoveryCode?:string;passphrase?:string}):Promise<User>{
    if (!this.session.get()) throw new Error('UNAUTHENTICATED');
    const restore=()=>this.request<{ user: User; token: string }>('/sessions/switch', { playerCode, ...(expectedUserId?{expectedUserId}:{}),...proof });
    let result:{user:User;token:string};
    try{result=await restore();}
    catch(error){
      if(!(proof.recoveryCode||proof.passphrase)||!(error instanceof Error)||error.message!=='UNAUTHENTICATED')throw error;
      this.clearSession();await this.login();result=await restore();
    }
    if (!result.token) throw new Error('SESSION_TOKEN_MISSING');
    if((expectedUserId&&result.user.id!==expectedUserId)||result.user.playerCode!==playerCode)throw Error('SESSION_IDENTITY_CHANGED');
    this.session.set(result.token);
    this.expectedUserId=result.user.id;
    return result.user;
  }

  async logout(): Promise<void> {
    try { if (this.session.get()) await this.request<{ ok: boolean }>('/sessions', {}, 'DELETE'); }
    finally { this.session.clear();this.expectedUserId=undefined; }
  }
  clearSession() { this.session.clear();this.expectedUserId=undefined; }
}
