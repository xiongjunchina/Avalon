import {finishField,usePrivateDraft} from './field-editing';
import {useEffect,useRef,useState} from 'react';
import type {User} from '@avalon/contracts';
import {api,describe} from './api';
import {clearKnownRecoveryCode,rememberAccount} from './known-accounts';
import {passphraseDraftError} from './account-passphrase';

export function PassphraseForm({user,onSaved,onBusyChange}:{user:User;onSaved:(user:User)=>void;onBusyChange?:(busy:boolean)=>void}) {
  const formRef=useRef<HTMLFormElement>(null);
  const [passphrase,setPassphrase]=useState(''),[confirmation,setConfirmation]=useState('');
  usePrivateDraft(setPassphrase,setConfirmation);
  useEffect(()=>{
    const details=formRef.current?.closest('details');
    const reset=()=>{if(!details?.open){setPassphrase('');setConfirmation('');setError('');}};
    details?.addEventListener('toggle',reset);
    return ()=>details?.removeEventListener('toggle',reset);
  },[]);
  const mismatch=confirmation!==''&&!passphrase.startsWith(confirmation);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const saving=useRef(false),mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  async function save(){
    if(saving.current)return;
    const invalid=passphraseDraftError(passphrase,confirmation);if(invalid){setError(invalid);return;}
    saving.current=true;setBusy(true);onBusyChange?.(true);setError('');setNotice('');
    try {
      const result=await api<{user:User}>('/me/passphrase',{expectedUserId:user.id,passphrase},'POST',{expectedUserId:user.id});
      if(!mounted.current)return;
      if(result.user.id!==user.id)throw Error('SESSION_IDENTITY_CHANGED');
      clearKnownRecoveryCode(user.id);rememberAccount(result.user);
      setPassphrase('');setConfirmation('');setNotice('私密口令已保存，其他设备的旧登录和旧口令已失效。');onSaved(result.user);
    }catch(cause){if(mounted.current)setError(describe(cause));}finally{saving.current=false;if(mounted.current){setBusy(false);onBusyChange?.(false);}}
  }
  return <form ref={formRef} className="account-passphrase-form" aria-label="设置账号口令" aria-busy={busy} onSubmit={e=>{e.preventDefault();void save();}}>
    <p className="hint">玩家 ID {user.playerCode} 是公开编号。换设备时用“玩家 ID＋账号口令”登录，房间号只用于进房。</p>
    <label htmlFor="account-new-passphrase">{user.mustChangePassphrase?'新的私密口令':'设置私密口令'}</label>
    <input id="account-new-passphrase" enterKeyHint="next" onKeyDown={event=>finishField(event,'account-confirm-passphrase')} type="password" autoComplete="new-password" minLength={8} maxLength={64} required value={passphrase} disabled={busy} onChange={e=>{setPassphrase(e.target.value);setError('');setNotice('');}} aria-describedby="account-passphrase-hint"/>
    <label htmlFor="account-confirm-passphrase">再次输入口令</label>
    <input id="account-confirm-passphrase" enterKeyHint="done" onKeyDown={event=>finishField(event)} aria-invalid={mismatch} onBlur={()=>{if(confirmation&&confirmation!==passphrase)setError('两次输入的口令不一致，请重新确认。');}} type="password" autoComplete="new-password" minLength={8} maxLength={64} required value={confirmation} disabled={busy} onChange={e=>{setConfirmation(e.target.value);setError('');}}/>
    <p id="account-passphrase-hint" className="hint passphrase-policy-hint">口令≥8位，须含字母和数字，可使用符号。{user.mustChangePassphrase?'新口令须与临时口令不同。':'请自行记住口令。'}</p>
    {(error||mismatch)&&<p className="error" role="alert">{error||'两次输入的口令不一致，请重新确认。'}</p>}{notice&&<p className="hint passphrase-success" role="status">{notice}</p>}
    <button type="submit" disabled={busy} className="btn-primary-cta">{busy?'正在保存…':user.mustChangePassphrase?'保存私密口令并继续':'保存私密口令'}</button>
  </form>;
}

export function AccountRecovery({user,onUser,ref}:{user:User;onUser?:(user:User)=>void;ref?:React.Ref<HTMLDetailsElement>}) {
  return <details ref={ref} className="flow-details account-recovery"><summary>账号口令 · {user.hasPassphrase?'修改':'设置'}</summary>
    <PassphraseForm user={user} onSaved={updated=>onUser?.(updated)}/>
    <p className="hint">忘记口令时，可在仍登录的设备重设；所有设备均已退出时，请联系管理员核实身份后设置临时口令。</p>
  </details>;
}

export function ForcedPassphraseScreen({user,onSaved,onLogout,error,busy=false}:{user:User;onSaved:(user:User)=>void;onLogout:()=>void;error?:string;busy?:boolean}) {
  return <main className="app-shell passphrase-gate" data-scene="gate" data-view="passphrase"><section className="panel account forced-passphrase-panel" aria-label="先设置自己的私密口令">
    <h1>先设置自己的私密口令</h1>
    <p className="hint">你正在使用管理员配置的临时口令。完成修改后才能进入游戏，管理员不会看到你设置的新口令。</p>
    {error&&<p className="error" role="alert">{error}</p>}
    <PassphraseForm user={user} onSaved={onSaved}/>
    <button type="button" className="secondary passphrase-logout" disabled={busy} onClick={onLogout}>退出登录</button>
  </section></main>;
}
