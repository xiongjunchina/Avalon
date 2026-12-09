export const ACCOUNT_SESSION_CHANGED_EVENT = 'avalon:account-session-changed';
export const ACCOUNT_SESSION_STORAGE_KEY = 'avalon_session_change';
export interface AccountSessionEnvironment {
  events: EventTarget;
  storage?: Pick<Storage, 'setItem'>;
  createNonce?: () => string;
  channel?: (name: string) => {postMessage(value: unknown):void;close():void;onmessage:((event:{data:unknown})=>void)|null};
}
function browserEnvironment(): AccountSessionEnvironment | undefined {
  if(typeof window==='undefined')return;
  let storage:AccountSessionEnvironment['storage'];
  try{storage=window.localStorage;}catch{/* Private browsing can disable storage. */}
  return {events:window,storage,channel:typeof BroadcastChannel==='function'?name=>{
    const raw=new BroadcastChannel(name);
    const channel:NonNullable<ReturnType<NonNullable<AccountSessionEnvironment['channel']>>>={
      postMessage:value=>raw.postMessage(value),close:()=>raw.close(),onmessage:null,
    };
    raw.onmessage=event=>channel.onmessage?.({data:event.data});
    return channel;
  }:undefined};
}
export function announceAccountSessionChange(environment=browserEnvironment()): void {
  if(!environment)return;
  const nonce=environment.createNonce?.()??`${Date.now()}:${Math.random()}`;
  // Public change marker only. Account identifiers and recovery keys never cross this bus.
  environment.events.dispatchEvent(new CustomEvent(ACCOUNT_SESSION_CHANGED_EVENT,{detail:nonce}));
  try{environment.storage?.setItem(ACCOUNT_SESSION_STORAGE_KEY,nonce);}catch{/* Same-page notification still works. */}
  try{const channel=environment.channel?.('avalon-account-session');channel?.postMessage({type:'changed',nonce});channel?.close();}catch{/* storage remains the cross-tab fallback. */}
}
export function subscribeAccountSessionChanges(listener:()=>void,environment=browserEnvironment()):()=>void {
  if(!environment)return ()=>{};
  const seen=new Set<string>();
  const changed=(nonce:unknown)=>{
    if(typeof nonce!=='string'||!nonce||nonce.length>200||seen.has(nonce))return;
    if(seen.size>=32)seen.clear();seen.add(nonce);listener();
  };
  const local=(event:Event)=>changed((event as CustomEvent).detail);
  const storage=(event:Event)=>{const change=event as StorageEvent;if(change.key===ACCOUNT_SESSION_STORAGE_KEY)changed(change.newValue);};
  environment.events.addEventListener(ACCOUNT_SESSION_CHANGED_EVENT,local);
  environment.events.addEventListener('storage',storage);
  let channel:ReturnType<NonNullable<AccountSessionEnvironment['channel']>>|undefined;
  try{channel=environment.channel?.('avalon-account-session');if(channel)channel.onmessage=event=>{
    const data=event.data as {type?:unknown;nonce?:unknown}|null;
    if(data?.type==='changed')changed(data.nonce);
  };}catch{/* storage and same-page events still work. */}
  return()=>{environment.events.removeEventListener(ACCOUNT_SESSION_CHANGED_EVENT,local);environment.events.removeEventListener('storage',storage);channel?.close();};
}
export class AccountIdentityCheck<T extends {user:{id:string}}> {
  private generation=0;
  private pending?:{expected:string;task:Promise<T|null>};
  constructor(private read:()=>Promise<T>) {}
  invalidate(): void {this.generation++;this.pending=undefined;}
  check(expectedUserId:string):Promise<T|null> {
    if(this.pending?.expected===expectedUserId)return this.pending.task;
    const generation=++this.generation;
    const task=(async()=>{
      try{
        const session=await this.read();
        if(generation!==this.generation)return null;
        if(session.user.id!==expectedUserId)throw new Error('ACCOUNT_IDENTITY_CHANGED');
        return session;
      }catch(error){if(generation!==this.generation)return null;throw error;}
    })().finally(()=>{if(this.pending?.task===task)this.pending=undefined;});
    this.pending={expected:expectedUserId,task};return task;
  }
}
