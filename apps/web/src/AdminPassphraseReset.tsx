import {finishField,usePrivateDraft} from './field-editing';
import {useState} from 'react';
import type {AdminUserSummary} from '@avalon/contracts';
import {passphraseDraftError} from './account-passphrase';
import {describe} from './api';
import {Modal} from './Modal';

export function AdminPassphraseReset({user,request,onClose}:{user:AdminUserSummary;request:<T>(path:string,body?:unknown,method?:string)=>Promise<T>;onClose:()=>void}) {
  const [passphrase,setPassphrase]=useState(''),[confirmation,setConfirmation]=useState('');
  usePrivateDraft(setPassphrase,setConfirmation);
  const mismatch=confirmation!==''&&!passphrase.startsWith(confirmation);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
  async function reset(){
    const invalid=passphraseDraftError(passphrase,confirmation);if(invalid){setError(invalid);return;}
    setBusy(true);setError('');
    try {
      const result=await request<{ok:boolean;userId:string;playerCode:string}>(`/users/${user.id}/passphrase`,{expectedPlayerCode:user.playerCode,temporaryPassphrase:passphrase});
      if(!result.ok||result.userId!==user.id||result.playerCode!==user.playerCode)throw Error('SESSION_IDENTITY_CHANGED');
      setPassphrase('');setConfirmation('');setSaved(true);
    }catch(cause){setError(describe(cause));}finally{setBusy(false);}
  }
  return <Modal label="重置玩家口令" scene="dawn" onClose={()=>{if(!busy)onClose();}}>
    <section className="admin-passphrase-reset">
      <header><h2 id="admin-passphrase-title">重置玩家口令</h2><button type="button" className="secondary" disabled={busy} onClick={onClose}>关闭</button></header>
      <p className="admin-passphrase-target"><strong>{user.nickname}</strong><span>玩家 ID {user.playerCode}</span></p>
      {saved?<div role="status" className="passphrase-success"><strong>临时口令已设置</strong><p>该账号所有设备的旧登录已退出。请线下告诉本人刚才设置的临时口令；他登录后必须设置自己的新口令。</p><button type="button" className="secondary" onClick={onClose}>完成</button></div>
        :<form onSubmit={e=>{e.preventDefault();void reset();}} aria-busy={busy}>
          <p>请先线下核实本人身份。本次会退出该账号所有设备的登录，保留玩家 ID、战绩和专用房归属。</p>
          <label htmlFor="admin-temporary-passphrase">临时口令</label><input id="admin-temporary-passphrase" enterKeyHint="next" onKeyDown={event=>finishField(event,'admin-confirm-temporary-passphrase')} type="password" autoComplete="new-password" minLength={8} maxLength={64} value={passphrase} required disabled={busy} onChange={e=>{setPassphrase(e.target.value);setError('');}}/>
          <label htmlFor="admin-confirm-temporary-passphrase">再次输入临时口令</label><input id="admin-confirm-temporary-passphrase" enterKeyHint="done" onKeyDown={event=>finishField(event)} aria-invalid={mismatch} onBlur={()=>{if(confirmation&&confirmation!==passphrase)setError('两次输入的口令不一致，请重新确认。');}} type="password" autoComplete="new-password" minLength={8} maxLength={64} value={confirmation} required disabled={busy} onChange={e=>{setConfirmation(e.target.value);setError('');}}/>
          <p className="hint passphrase-policy-hint">口令≥8位，须含字母和数字，可使用符号。玩家首次登录后须更改，管理员无法查看新口令。</p>
          {(error||mismatch)&&<p className="error" role="alert">{error||'两次输入的口令不一致，请重新确认。'}</p>}
          <button type="submit" className="btn-primary-cta" disabled={busy}>{busy?'正在重置…':'确认重置临时口令'}</button>
        </form>}
    </section>
  </Modal>;
}
