import type { User } from '@avalon/contracts';
import type { WechatPlatform } from '../platform/wechat.js';
export interface KnownAccount { id: string; nickname: string; playerCode: string;recoveryCode?:string }
export class KnownAccounts {
  private readonly key = 'avalon_minigame_known_accounts';
  constructor(private readonly storage: Pick<WechatPlatform, 'get' | 'set'>) {}
  list(): KnownAccount[] {
    try {
      const raw = this.storage.get(this.key), items: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!Array.isArray(items)) return [];
      return items.filter((item): item is KnownAccount => item && typeof item.id === 'string' && typeof item.nickname === 'string' && typeof item.playerCode === 'string' && /^\d{6}$/.test(item.playerCode)).slice(0, 5).map(({id,nickname,playerCode,recoveryCode})=>({id,nickname,playerCode,...(typeof recoveryCode==='string'&&recoveryCode.length>=24?{recoveryCode}:{})}));
    } catch { return []; }
  }
  remember(user: User,recoveryCode?:string) {
    if (!user.playerCode || !/^\d{6}$/.test(user.playerCode)) return;
    const old=this.list(),proof=recoveryCode??old.find(item=>item.id===user.id)?.recoveryCode;
    this.storage.set(this.key, JSON.stringify([{ id: user.id, nickname: user.nickname, playerCode: user.playerCode,...(proof?{recoveryCode:proof}:{}) }, ...old.filter(item => item.id !== user.id && item.playerCode !== user.playerCode)].slice(0, 5)));
  }
  clearRecovery(user:User){
    const old=this.list().map(item=>item.id===user.id?{id:item.id,nickname:user.nickname,playerCode:user.playerCode??item.playerCode}:item);
    this.storage.set(this.key,JSON.stringify(old));
    if(!old.some(item=>item.id===user.id))this.remember(user);
  }
  forget(userId:string) {
    // list() is display-only: it truncates stale shortcuts and tolerates read failures.
    const raw=this.storage.get(this.key);
    if(!raw)return;
    const items:unknown=typeof raw==='string' ? JSON.parse(raw) : raw;
    if(!Array.isArray(items))throw Error('INVALID_ACCOUNT_STORAGE');
    this.storage.set(this.key,JSON.stringify(items.filter(item=>item?.id!==userId)));
  }
}
