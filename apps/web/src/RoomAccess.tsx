import { useEffect, useId, useState } from 'react';
import type { DedicatedRoom, RoomView, Settings } from '@avalon/contracts';
import { api, describe } from './api';
import {Modal} from './Modal';

export type CreationAccess = { dedicatedRoomId?: string; password?: string | null };
export function PasswordChoice({ hasSaved, onChange }: { hasSaved?: boolean; onChange:(password:string|null|undefined)=>void }) {
  const id=useId(),[mode,setMode]=useState(hasSaved?'keep':'none'),[password,setPassword]=useState('');
  function choose(value:string) { setMode(value);onChange(value==='keep'?undefined:value==='none'?null:password); }
  return <fieldset className="room-access-field"><legend>入房密码</legend>
    <div className="access-options">
      {hasSaved && <label><input type="radio" name={id} checked={mode==='keep'} onChange={()=>choose('keep')}/>沿用已保存设置</label>}
      <label><input type="radio" name={id} checked={mode==='none'} onChange={()=>choose('none')}/>不设密码</label>
      <label><input type="radio" name={id} checked={mode==='set'} onChange={()=>choose('set')}/>设置新密码</label>
    </div>
    {mode==='set' && <><label htmlFor={id}>新密码（4–8位字符）</label><input id={id} type="password" autoComplete="new-password" minLength={4} maxLength={8} value={password} onChange={e=>{setPassword(e.target.value);onChange(e.target.value);}}/></>}
  </fieldset>;
}
export function RoomCreationAccess({onChange,onSettings,compact=false,value}:{onChange:(value:CreationAccess)=>void;onSettings:(s:Settings)=>void;compact?:boolean;value?:CreationAccess}) {
  const [rooms,setRooms]=useState<DedicatedRoom[]>([]),[localSelected,setSelected]=useState(''),[error,setError]=useState(''),[localPassword,setPassword]=useState<string|null|undefined>();
  const selected=compact&&value?value.dedicatedRoomId??'':localSelected;
  const password=compact&&value?value.password:localPassword;
  const [editorOpen,setEditorOpen]=useState(false);
  useEffect(()=>{let active=true;void api<{rooms:DedicatedRoom[]}>('/me/dedicated-rooms').then(r=>{if(active)setRooms(r.rooms);}).catch(e=>{if(active)setError(describe(e));});return()=>{active=false;};},[]);
  const roomLabel=selected?rooms.find(r=>r.id===selected)?.name??'专属房':'普通房 · 随机房号';
  const passwordLabel=typeof password==='string'?(password.length>=4&&password.length<=8?'已设密码':'密码待补全'):selected&&password===undefined?'沿用密码设置':'无密码';
  const selectRoom=(value:string)=>{setSelected(value);setPassword(undefined);onChange(value?{dedicatedRoomId:value}:{});const room=rooms.find(r=>r.id===value);if(room)onSettings(room.settings);};
  const setCreationPassword=(value:string|null|undefined)=>{setPassword(value);onChange({...(selected?{dedicatedRoomId:selected}:{}),password:value});};
  if(compact)return <section className="setup-c-card setup-c-access">
    <div><h2>房号与密码</h2><p>{roomLabel} · {passwordLabel}</p></div><button type="button" onClick={()=>setEditorOpen(true)}>更改 ›</button>
    {editorOpen&&<Modal label="房号与密码设置" scene="library" onClose={()=>setEditorOpen(false)}><section className="table-modal-sheet setup-c-access-sheet">
      <header><h2>房号与密码</h2><button type="button" onClick={()=>setEditorOpen(false)}>关闭</button></header>
      <label htmlFor="dedicated-room">开桌方式</label><select id="dedicated-room" value={selected} onChange={e=>selectRoom(e.target.value)}><option value="">普通房 · 随机房号</option>{rooms.map(r=><option key={r.id} value={r.id} disabled={!!r.activeRoomId}>{r.code} · {r.name}{r.activeRoomId?'（已开桌）':''}</option>)}</select>
      {error&&<p className="error" role="alert">{error}</p>}
      <fieldset><legend>入房密码</legend><div className="setup-c-password-options">
        {selected&&<label><input type="radio" name="setup-creation-password" checked={password===undefined} onChange={()=>setCreationPassword(undefined)}/>沿用已保存设置</label>}
        <label><input type="radio" name="setup-creation-password" checked={password===null||(!selected&&password===undefined)} onChange={()=>setCreationPassword(null)}/>不设密码</label>
        <label><input type="radio" name="setup-creation-password" checked={typeof password==='string'} onChange={()=>setCreationPassword('')}/>设置新密码</label>
      </div>{typeof password==='string'&&<><label htmlFor="setup-creation-password">新密码（4–8位字符）</label><input id="setup-creation-password" type="password" autoComplete="new-password" minLength={4} maxLength={8} value={password} onChange={e=>setCreationPassword(e.target.value)}/></>}</fieldset>
      <p className="hint">房号入房按需验证密码，有效邀请链接可直接入房。倒计时开始后锁定密码设置。</p>
      <button type="button" className="setup-c-access-done" onClick={()=>setEditorOpen(false)}>完成</button>
    </section></Modal>}
  </section>;
  return <details className="panel room-access-card room-creation-options flow-details"><summary>{selected ? rooms.find(r=>r.id===selected)?.name ?? '专属房' : '普通房 · 随机房号'} · {typeof password==='string' ? (password.length>=4&&password.length<=8 ? '已设密码' : '密码待补全') : selected && password===undefined ? '沿用密码设置' : '无密码'}<span>房号与密码设置</span></summary><div className="room-access-editor">
    <label htmlFor="dedicated-room">开桌方式</label>
    <select id="dedicated-room" value={selected} onChange={e=>{const value=e.target.value;setSelected(value);setPassword(undefined);onChange(value?{dedicatedRoomId:value}:{});const room=rooms.find(r=>r.id===value);if(room)onSettings(room.settings);}}>
      <option value="">普通房 · 随机房号</option>
      {rooms.map(r=><option key={r.id} value={r.id} disabled={!!r.activeRoomId}>{r.code} · {r.name}{r.activeRoomId?'（已开桌）':''}</option>)}
    </select>
    {error && <p className="error" role="alert">{error}</p>}
    <PasswordChoice key={selected} hasSaved={!!selected} onChange={password=>{setPassword(password);onChange({...(selected?{dedicatedRoomId:selected}:{}),password});}}/>
    <p className="hint">房号入房按需验证密码；有效邀请链接可直接入房。倒计时开始后锁定密码设置。</p>
  </div></details>;
}
export function RoomPasswordSettings({room,onSaved}:{room:RoomView;onSaved:(room:RoomView)=>void}) {
  const [password,setPassword]=useState<string|null|undefined>(),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  return <section className="room-access-card"><h3>房间密码</h3>
    <p className="hint">当前{room.hasPassword?'已设置密码':'无密码'}。保存后旧邀请链接失效，请重新分享。</p>
    <PasswordChoice hasSaved onChange={v=>{setPassword(v);setMessage('');setError('');}}/>
    <button type="button" disabled={busy||room.phase!=='waiting'||password===undefined||(typeof password==='string'&&(password.length<4||password.length>8))} onClick={()=>void(async()=>{
      setBusy(true);setError('');try{const r=await api<{room:RoomView}>(`/rooms/${room.id}/password`,{password,expectedVersion:room.version});onSaved(r.room);setMessage('密码设置已保存，邀请链接已更新。');}catch(e){setError(describe(e));}finally{setBusy(false);}
    })()}>{busy?'正在保存…':'保存密码设置'}</button>
    {error&&<p className="error" role="alert">{error}</p>}{message&&<p className="notice" role="status">{message}</p>}
  </section>;
}
