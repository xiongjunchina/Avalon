import {useState} from 'react';
import type {User} from '@avalon/contracts';
import {api,describe} from './api';
import {knownAccountsList,rememberAccount} from './known-accounts';

/** The public player number is deliberately separate from its private key. */
export function AccountRecovery({user}:{user:User}){
  const [key,setKey]=useState(()=>knownAccountsList().find(a=>a.id===user.id)?.recoveryCode??'');
  const [visible,setVisible]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
  async function replace(){
    setBusy(true);setError('');setNotice('');
    try{
      const result=await api<{userId:string;recoveryCode:string}>('/me/recovery',{expectedUserId:user.id},'POST',{expectedUserId:user.id});
      if(result.userId!==user.id)throw Error('SESSION_IDENTITY_CHANGED');
      rememberAccount(user,result.recoveryCode);setKey(result.recoveryCode);setVisible(true);setNotice('新密钥已生成，旧密钥和其他设备的登录已失效，请妥善保存。');
    }catch(e){setError(describe(e));}finally{setBusy(false);}
  }
  return <details className="flow-details account-recovery"><summary>账号安全与找回密钥</summary>
    <p className="hint">玩家 ID {user.playerCode} 是公开编号，用于识别玩家；房间号用于进房。恢复账号还需要下方的私密密钥。</p>
    {key?<>
      <label>私密找回密钥<input aria-label="私密找回密钥" type={visible?'text':'password'} readOnly value={key} autoComplete="off"/></label>
      <div className="account-recovery-actions">
        <button type="button" className="secondary" onClick={()=>setVisible(v=>!v)}>{visible?'隐藏密钥':'查看密钥'}</button>
        <button type="button" className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(key);setNotice('私密密钥已复制，请勿发送到群聊或房间邀请中。');}catch{setVisible(true);setError('复制失败，请选中密钥后手动复制。');}}}>复制密钥</button>
      </div>
    </>:<p className="hint">这台设备未保存密钥。当前仍已登录，可以在此生成。</p>}
    <p className="hint">密钥仅供本人保管。重新生成会使旧密钥和其他设备的登录失效。</p>
    <button type="button" className="secondary" disabled={busy} onClick={()=>void replace()}>{busy?'正在生成…':key?'重新生成找回密钥':'生成找回密钥'}</button>
    {notice&&<p role="status" className="hint">{notice}</p>}{error&&<p role="alert" className="error">{error}</p>}
  </details>;
}
