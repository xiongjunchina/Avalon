import type { User } from '@avalon/contracts';
export interface KnownAccount { id: string; nickname: string; playerCode: string; lastSeen: number; recoveryCode?:string }
const key = 'avalon_known_accounts';
const credentialKey='avalon_account_recovery_keys';
function credentials():Record<string,string>{
  try{
    const value:unknown=JSON.parse(localStorage.getItem(credentialKey)??'{}');
    return value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).filter(([,v])=>typeof v==='string'&&v.length>=24&&v.length<=128)):{};
  }catch{return {};}
}
export function knownAccountForNickname(accounts: KnownAccount[], nickname: string): KnownAccount | undefined {
  return accounts.filter(account => account.nickname.trim() === nickname.trim())
    .sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0))[0];
}
export function knownAccountsList(): KnownAccount[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    const saved=credentials();
    return Array.isArray(list) ? list.filter((a): a is KnownAccount => a && typeof a.id==='string' && typeof a.nickname==='string' && /^\d{6}$/.test(a.playerCode)).slice(0,5).map(({id,nickname,playerCode,lastSeen})=>({id,nickname,playerCode,lastSeen,...(saved[id]?{recoveryCode:saved[id]}:{})})) : [];
  } catch { return []; }
}
export function rememberAccount(user: User,recoveryCode?:string): KnownAccount[] {
  const list=knownAccountsList();
  if (!user.playerCode) return list;
  const next=[{id:user.id,nickname:user.nickname,playerCode:user.playerCode,lastSeen:Date.now()},...list.filter(a=>a.id!==user.id && a.playerCode!==user.playerCode)].slice(0,5);
  try {
    const saved=credentials();
    if(user.hasPassphrase)delete saved[user.id];
    else if(recoveryCode&&recoveryCode.length>=24&&recoveryCode.length<=128)saved[user.id]=recoveryCode;
    const retained=Object.fromEntries(next.filter(a=>saved[a.id]).map(a=>[a.id,saved[a.id]]));
    localStorage.setItem(credentialKey,JSON.stringify(retained));
    localStorage.setItem(key,JSON.stringify(next));
  } catch { /* The current authenticated session remains usable. */ }
  return knownAccountsList();
}
/** A self-selected passphrase stays out of persistent browser storage. */
export function clearKnownRecoveryCode(userId:string):boolean {
  try {
    const saved=credentials();
    delete saved[userId];
    localStorage.setItem(credentialKey,JSON.stringify(saved));
    return true;
  } catch {return false;}
}
/** A player code may be reassigned. Only erase data for the verified user ID. */
export function clearPrivateAccountData(userId:string):boolean {
  if(!userId)return false;
  let cleared=clearKnownRecoveryCode(userId);
  try {
    const others=knownAccountsList().filter(a=>a.id!==userId);
    localStorage.setItem(key,JSON.stringify(others.map(({recoveryCode:_,...account})=>account)));
  } catch {cleared=false;}
  try {
    for(let i=localStorage.length-1;i>=0;i--){
      const name=localStorage.key(i);
      if(name?.endsWith(':'+userId) && (name.startsWith('avalon:guanyin-read:')||name.startsWith('avalon:heart-bell-read:'))){
        localStorage.removeItem(name);
      }
    }
  } catch {cleared=false;}
  return cleared;
}
export function forgetAccount(playerCode: string): KnownAccount[] {
  const list = knownAccountsList();
  const next = list.filter(a => a.playerCode !== playerCode);
  try {
    const saved=credentials();for(const item of list)if(item.playerCode===playerCode)delete saved[item.id];
    localStorage.setItem(credentialKey,JSON.stringify(saved));
    localStorage.setItem(key, JSON.stringify(next.map(({recoveryCode:_,...item})=>item)));
  } catch { /* ignore */ }
  return next;
}
