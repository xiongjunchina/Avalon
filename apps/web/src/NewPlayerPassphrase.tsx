import {useRef,useState} from 'react';
import type {User} from '@avalon/contracts';
import {PassphraseForm} from './AccountRecovery';
import {Modal} from './Modal';

/** A new-ID reminder may be skipped; it never replaces the temporary-passphrase gate. */
export function NewPlayerPassphrase({user,purpose,onContinue}:{user:User;purpose:string;onContinue:(user:User)=>void}) {
  const [editing,setEditing]=useState(false),[busy,setBusy]=useState(false);
  const saving=useRef(false),completed=useRef(false);
  function finish(updated=user){
    if(saving.current||completed.current)return;
    completed.current=true;onContinue(updated);
  }
  return <Modal label="为新 ID 设置口令" scene="gate" onClose={()=>finish()}>
    <section className="table-modal-sheet new-player-passphrase" aria-busy={busy}>
      <h2>为新 ID 设置口令</h2>
      <p className="new-player-id">你的玩家 ID：<strong>{user.playerCode}</strong></p>
      <p className="new-player-purpose">口令用于找回这个 ID，或在其他设备上用这个 ID 登录游戏。本机仍可自动登录。</p>
      {editing?<PassphraseForm user={user} onBusyChange={value=>{saving.current=value;setBusy(value);}} onSaved={updated=>{saving.current=false;finish(updated);}}/>
        :<button type="button" className="btn-primary-cta" onClick={()=>setEditing(true)}>现在设置</button>}
      <button type="button" className="secondary new-player-later" disabled={busy} onClick={()=>finish()}>稍后设置，继续{purpose}</button>
      {!editing&&<p className="new-player-note">也可稍后在个人中心的“账号口令”中设置。</p>}
    </section>
  </Modal>;
}
