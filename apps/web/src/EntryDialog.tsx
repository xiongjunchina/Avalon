import {finishField,usePrivateDraft} from './field-editing';
import { useEffect,useRef, useState } from 'react';
import * as Label from '@radix-ui/react-label';
import type { User } from '@avalon/contracts';
import { api, describe } from './api';
import { NICKNAME_CONTENT_SAFETY_NOTICE } from './content-safety-copy';
import { Modal } from './Modal';
import { entryRoomKey, EntrySession } from './entry-session';
import {announceAccountSessionChange,subscribeAccountSessionChanges} from './account-session-sync';
import {NewPlayerPassphrase} from './NewPlayerPassphrase';

import { rememberAccount, forgetAccount, type KnownAccount } from './known-accounts';
export type { KnownAccount } from './known-accounts';
export type EntryIntent = { type: 'home' | 'create' | 'join' | 'practice' | 'account'; inviteKey?: string };

export function EntryDialog({ intent, knownAccounts, onClose, onAuthenticated }: {
  intent: EntryIntent; knownAccounts: KnownAccount[]; onClose: () => void;
  onAuthenticated: (user: User, roomId: string | null, destination: EntryIntent) => void;
}) {
  const [mode, setMode] = useState<'create' | 'switch'>('create');
  const [nickname, setNickname] = useState('');
  const [code, setCode] = useState('');
  const [passphrase,setPassphrase]=useState('');
  usePrivateDraft(setPassphrase);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [newPlayer,setNewPlayer]=useState<{user:User;roomId:string|null;destination:EntryIntent;generation:number}|null>(null);
  const [roomInput,setRoomInput]=useState('');
  const joining=intent.type==='join';
  const invited=joining&&Boolean(intent.inviteKey);
  const [accounts, setAccounts] = useState(knownAccounts);
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;
  const submitting = useRef(false);
  const mounted=useRef(true),generation=useRef(0),announcing=useRef(false);
  const session = useRef<EntrySession | null>(null);
  if (!session.current) session.current = new EntrySession({
    request: api, knownAccounts: () => accountsRef.current,
    remember: (user,key) => { const next = rememberAccount(user,key); accountsRef.current = next; setAccounts(next); },
    forget: playerCode => { const next = forgetAccount(playerCode); accountsRef.current = next; setAccounts(next); },
    registrationId: () => crypto.randomUUID(),
    changed:()=>{announcing.current=true;try{announceAccountSessionChange();}finally{announcing.current=false;}},
  });
  useEffect(()=>{
    mounted.current=true;
    const unsubscribe=subscribeAccountSessionChanges(()=>{
      if(announcing.current)return;
      generation.current++;session.current=null;
      setNewPlayer(null);
      setError('登录已在其他页面改变，本次进入已取消，请重新确认账号。');
    });
    return()=>{mounted.current=false;generation.current++;unsubscribe();};
  },[]);
  const purpose = intent.type === 'create' ? '创建房间' : intent.type === 'join' ? '加入房间'
    : intent.type === 'practice' ? '开始试玩' : intent.type === 'account' ? '查看功果簿' : '踏入取经大道';

  async function authenticate(playerCode?: string, account?: KnownAccount) {
    if (submitting.current) return;
    submitting.current = true;
    const requestGeneration=++generation.current;
    setBusy(true);
    setError('');
    try {
      const roomKey=joining?(intent.inviteKey||entryRoomKey(roomInput)):undefined;
      const data = await session.current!.authenticate({
        nickname, playerCode, passphrase:playerCode&&!account?passphrase:undefined, account, roomKey,
      });
      if(!mounted.current||requestGeneration!==generation.current)return;
      const destination=joining?{...intent,inviteKey:roomKey}:intent;
      if(!playerCode&&!data.user.hasPassphrase&&!data.user.mustChangePassphrase){
        setNewPlayer({...data,destination,generation:requestGeneration});
      }else onAuthenticated(data.user,data.roomId,destination);
    } catch (err) {
      if(!mounted.current||requestGeneration!==generation.current)return;
      if(err instanceof Error&&err.message==='ACCOUNT_RECOVERY_REQUIRED'&&playerCode){setMode('switch');setCode(playerCode);setPassphrase('');}
      setError(describe(err));
    } finally {
      submitting.current = false;
      if(mounted.current)setBusy(false);
    }
  }

  if(newPlayer)return <NewPlayerPassphrase user={newPlayer.user} purpose={purpose} onContinue={updated=>{
    if(!mounted.current||generation.current!==newPlayer.generation||updated.id!==newPlayer.user.id)return;
    // Finish the same entry attempt once, preserving its invite and destination.
    generation.current++;
    onAuthenticated(updated,newPlayer.roomId,newPlayer.destination);
  }}/>;
  return <Modal label={joining?'加入朋友的房间':mode==='switch'?'找回原账号':'设置玩家昵称'} scene="gate" onClose={() => { if (!busy) onClose(); }}>
    <section className="table-modal-sheet guest-login-card entry-sheet" aria-busy={busy}>
      <div className="table-modal-head">
        <strong>{joining?'加入朋友的房间':mode === 'create' ? '取个朋友认识的昵称' : '找回原账号'}</strong>
        <button type="button" className="secondary tool-pill" disabled={busy} onClick={onClose}>关闭</button>
      </div>
      <p className="entry-purpose">{mode==='switch'?`输入玩家 ID 和账号口令，恢复账号后继续${purpose}。`:joining
        ? invited?'邀请已带好房间信息，填好昵称即可加入。':'先填朋友发来的房间号，再填你自己的昵称。'
        : `填好玩家昵称后继续${purpose}。`}</p>
      <form onSubmit={e => { e.preventDefault(); void authenticate(mode === 'switch' ? code : undefined); }}>
      {joining&&!invited&&<>
        <Label.Root htmlFor="entry-room">房间号（朋友发给你的号码）</Label.Root>
        <input id="entry-room" value={roomInput} maxLength={2048} required autoComplete="off"
          placeholder="6 位房间号，或粘贴邀请链接" disabled={busy} aria-describedby="entry-room-hint"
          onChange={e=>{setRoomInput(e.target.value);setError('');}}/>
        <p className="hint" id="entry-room-hint">房间号只用于找到朋友开的房间。</p>
      </>}
      {accounts.length > 0 && <section className="entry-known-accounts" aria-label="本机已保存的仙籍">
        <p className="hint">本机仙籍 · 点击继续原账号</p>
        <div className="guest-known-list">
          {accounts.map(account => (
            <div key={account.playerCode} className="guest-known-row">
              <button type="button" disabled={busy}
                className="guest-known-item" onClick={() => void authenticate(account.playerCode, account)}>
                <span>{account.nickname}</span><small>玩家 ID {account.playerCode} · 继续</small>
              </button>
              <button
                type="button"
                className="guest-known-delete-btn"
                title={`从本机移除仙籍 #${account.playerCode}`}
                aria-label={`移除仙籍 #${account.playerCode}`}
                disabled={busy}
                onClick={e => {
                  e.stopPropagation();
                  const next = forgetAccount(account.playerCode);
                  accountsRef.current = next;
                  setAccounts(next);
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      </section>}
      <div className="guest-tabs-bar" role="group" aria-label="登录模式选择">
        <button type="button" aria-pressed={mode === 'create'} disabled={busy}
          className={`guest-tab-btn ${mode === 'create' ? 'is-active' : ''}`}
          onClick={() => { setMode('create'); setPassphrase(''); setError(''); }}>新玩家</button>
        <button type="button" aria-pressed={mode === 'switch'} disabled={busy}
          className={`guest-tab-btn is-switch ${mode === 'switch' ? 'is-active is-switch' : ''}`}
          onClick={() => { setMode('switch'); setError(''); }}>恢复账号</button>
      </div>
        <Label.Root htmlFor="entry-identity">{mode === 'create' ? '玩家昵称（大家怎么称呼你）' : '我的玩家 ID（不是房间号）'}</Label.Root>
        {mode === 'create' ? <input key="nickname" id="entry-identity" value={nickname}
          maxLength={20} required autoComplete="nickname" placeholder="例如：小陈、阿辉" disabled={busy}
          aria-describedby="entry-identity-hint" onChange={e => { setNickname(e.target.value); setError(''); }} />
          : <input key="code" id="entry-identity" className="guest-switch-input" enterKeyHint="next" onKeyDown={event=>finishField(event,'entry-recovery')} value={code}
            maxLength={6} pattern="\d{6}" inputMode="numeric" required autoComplete="off"
            placeholder="例如：123456" disabled={busy} aria-describedby="entry-identity-hint"
            onChange={e => { setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }} />}
        <p className="hint" id="entry-identity-hint">{mode === 'create'
          ? '填朋友认识的称呼，别填房间号；仙友码由系统自动分配。'
          : '玩家 ID 是公开编号，需要同时填写自己的账号口令。房间邀请不会授予账号权限。'}</p>
        {mode==='switch'&&<>
          <Label.Root htmlFor="entry-recovery">账号口令</Label.Root>
          <input id="entry-recovery" type="password" enterKeyHint="done" onKeyDown={event=>finishField(event)} autoComplete="current-password" maxLength={128} value={passphrase} placeholder="账号口令或管理员临时口令" disabled={busy} onChange={e=>{setPassphrase(e.target.value);setError('');}}/>
          <p className="hint">忘记或从未设置过口令时，请联系管理员核实身份后重置；临时口令登录后需先更改。原有长密钥仍可登录。第一次玩请选择“新玩家”。</p>
        </>}
        {mode === 'create' && <p className="hint">{NICKNAME_CONTENT_SAFETY_NOTICE}</p>}
        {error && <p className="error entry-error" role="alert">{error}</p>}
        <button className="entry-submit-btn btn-primary-cta" disabled={busy || (mode === 'create' ? !nickname.trim() : code.length !== 6||passphrase.length<8)} type="submit">
          {busy ? '正在进入…' : mode==='create'?joining?'使用此昵称加入房间':`取好昵称，${purpose}`:joining?'找回账号并加入房间':`找回账号，${purpose}`}
        </button>
      </form>
    </section>
  </Modal>;
}
