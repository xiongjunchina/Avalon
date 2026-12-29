import {SortSelect,useOrder} from './AdminOrder';
import {measure,compare} from '../../../packages/contracts/src/admin-order';
import { gameConfirm, gameInput, gameNotice } from './game-dialog';
import { useEffect, useRef, useState } from 'react';
import { defaultSettings, type AdminUserSummary, type DedicatedRoom, type PlayerCodeAvailability, type PlayerCodeReservation, type PlayerCodeAllocation, type PlayerCodeHistoryPage, type Settings } from '@avalon/contracts';
import { Modal } from './Modal';
import { PasswordChoice } from './RoomAccess';
import { SettingsFields } from './PresetsPanel';
import { errors } from './api';
import { adminRoomPhaseLabel, closeDedicatedRoomSession, reclaimDedicatedRoom, reclaimPlayerCode } from './admin-room-state';

export type AdminApi = <T>(path:string,body?:unknown,method?:string)=>Promise<T>;
const message=(e:unknown)=>e instanceof Error?(e.message==='DEDICATED_ROOM_CHANGED'?'专属房归属已变更，请刷新后重试。':errors[e.message]??e.message):'操作失败，请重试。';
export function DedicatedRoomCard({room:r,busy,onEdit,onEnd,onReclaim}:{room:DedicatedRoom;busy:boolean;onEdit:()=>void;onEnd:()=>void;onReclaim:()=>void}) {
  return <article className="special-card">
    <strong>{r.code} · {r.name}</strong><p>房主：{r.managerName} #{r.managerCode} · {r.settings.playerCount}人 · {r.hasPassword?'有密码':'无密码'} · {r.activeRoomId?adminRoomPhaseLabel(r.activePhase):'待开桌'}</p>
    <div className="special-room-actions">
      <button type="button" className="admin-action-btn" disabled={!!r.activeRoomId||busy} onClick={onEdit}>修改配置与密码</button>
      {r.activeRoomId&&<button type="button" className="admin-action-btn danger" disabled={busy} onClick={onEnd}>结束本次房间</button>}
      {!r.activeRoomId&&<button type="button" className="admin-action-btn danger" disabled={busy} onClick={onReclaim}>回收专属房</button>}
    </div>
    {r.activeRoomId&&<small>{r.activePhase==='finished'?'本局已结束，房主可返回等待区续局；也可结束本次房间后重新开桌。':'本次房间关闭后可编辑配置；等待区改密可由房主直接操作。'}</small>}
  </article>;
}

export function SpecialAdmin({request,refreshToken=0,onRoomsChanged}:{request:AdminApi;refreshToken?:number;onRoomsChanged?:()=>Promise<void>|void}) {
  const capacity=useOrder(),assigned=useOrder(),history=useOrder();
  const historyQuery=history.order?'?dir='+history.order.dir:'';
  const latest=useRef(0);
  const [rooms,setRooms]=useState<DedicatedRoom[]>([]),[codes,setCodes]=useState<PlayerCodeReservation[]>([]),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const [allocations,setAllocations]=useState<PlayerCodeAllocation[]>([]),[nextCursor,setNextCursor]=useState<string|null>(null);
  const [editing,setEditing]=useState<DedicatedRoom|null|undefined>(),[code,setCode]=useState(''),[name,setName]=useState(''),[managerCode,setManagerCode]=useState(''),[settings,setSettings]=useState<Settings>({...defaultSettings}),[password,setPassword]=useState<string|null|undefined>();
  const [reserve,setReserve]=useState(''),[note,setNote]=useState('');
  const [pendingRooms,setPendingRooms]=useState<string[]>([]);
  const [reissuing,setReissuing]=useState(false);
  const [historyRefresh,setHistoryRefresh]=useState(0);
  async function load(){
    const [r,c]=await Promise.all([
      request<{rooms:DedicatedRoom[];pendingCodes?:string[]}>('/dedicated-rooms'),
      request<{codes:PlayerCodeReservation[]}>('/player-codes')
    ]);
    setRooms(r.rooms);setPendingRooms(r.pendingCodes??[]);setCodes(c.codes);setError('');
  }
  useEffect(()=>{void load().catch(e=>setError(message(e)));},[request,refreshToken]);
  useEffect(()=>{
    const seq=++latest.current;
    setAllocations([]);setNextCursor(null);
    void request<PlayerCodeHistoryPage>('/player-codes/history'+historyQuery).then(page=>{
      if(seq!==latest.current)return;
      setAllocations(page.history);
      setNextCursor(page.nextCursor);
    }).catch(e=>{if(seq===latest.current)setError(message(e))});
    return ()=>{latest.current++};
  },[request,refreshToken,historyQuery,historyRefresh]);
  async function moreHistory(){
    if(!nextCursor||busy)return;
    const seq=latest.current;
    setBusy(true);setError('');
    try{
      const params=new URLSearchParams(historyQuery);
      params.set('cursor',nextCursor);
      const h=await request<PlayerCodeHistoryPage>('/player-codes/history?'+params);
      if(seq!==latest.current)return;
      setAllocations(list=>[...list,...h.history.filter(a=>!list.some(old=>old.id===a.id))]);
      setNextCursor(h.nextCursor);
    }catch(e){if(seq===latest.current)setError(message(e))}
    finally{setBusy(false)}
  }
  async function run(action:()=>Promise<void>){
    setBusy(true);setError('');setNotice('');
    try{await action();setHistoryRefresh(n=>n+1);await load();}
    catch(e){setError(message(e));}
    finally{setBusy(false);}
  }
  function edit(r:DedicatedRoom|null,roomCode=''){setError('');setEditing(r);setReissuing(!!roomCode);setCode(r?.code??roomCode);setName(r?.name??'');setManagerCode(r?.managerCode??'');setSettings(r?.settings??{...defaultSettings});setPassword(undefined);}
  async function findPlayer(playerCode:string) {
    if(!/^[1-9]\d{5}$/.test(playerCode))throw Error('请输入玩家当前的六位仙友码。');
    const result=await request<{users:AdminUserSummary[]}>(`/users?query=${playerCode}&limit=10`);
    const player=result.users.find(u=>u.playerCode===playerCode);
    if(!player)throw Error('未找到该仙友码，请核对后重试。');
    return player;
  }
  async function grant(playerCode:string) {
    const current=await gameInput(`分配靓号 ${playerCode}，请输入接收玩家当前的六位仙友码。`,'');
    if(current===null)return;
    const player=await findPlayer(current.trim());
    if(!await gameConfirm(`将 ${player.nickname} 的仙友码由 ${player.playerCode} 改为 ${playerCode}？已有开局记录时原号将保留。`))return;
    await request(`/users/${player.id}/player-code`,{playerCode,expectedCode:player.playerCode});
    setNotice(`靓号 ${playerCode} 已分配给 ${player.nickname}。`);
  }
  const bySize=capacity.order,byDate=assigned.order;
  const sortedRooms=bySize?rooms.slice().sort((a,b)=>compare(measure(a.settings.playerCount),measure(b.settings.playerCount),bySize.dir)):rooms;
  const assignedDate=(c:PlayerCodeReservation)=>measure(c.assignedAt?Date.parse(c.assignedAt):null);
  const sortedCodes=byDate?codes.slice().sort((a,b)=>compare(assignedDate(a),assignedDate(b),byDate.dir)):codes;
  return <div className="special-admin">
    {error&&editing===undefined&&<p className="error special-feedback" role="alert">{error}</p>}{notice&&<p className="notice special-feedback" role="status">{notice}</p>}
    <section className="admin-panel"><div className="admin-panel-title"><h3 className="admin-panel-title">专属房管理</h3><button type="button" className="admin-primary-btn" onClick={()=>edit(null)}>新建专属房</button></div>
      <SortSelect state={capacity} options={{capacity:"房间人数"}}/>
      <p className="hint">结束本次房间会保留房号和配置。空闲时可回收房号，再分配给其他玩家。</p>
      <div className="special-list">
      {pendingRooms.map(number=><article className="special-card" key={number}>
        <strong>房号 {number} · 待分配</strong>
        <div className="special-room-actions"><button type="button" className="admin-action-btn" disabled={busy} onClick={()=>edit(null,number)}>重新分配</button></div>
      </article>)}
      {sortedRooms.map(r=><DedicatedRoomCard key={r.id} room={r} busy={busy} onEdit={()=>edit(r)} onReclaim={()=>void run(async()=>{
        if(await reclaimDedicatedRoom(r,request,gameConfirm))setNotice(`专属房 ${r.code} 已回收，可重新分配。`);
      })} onEnd={()=>void run(async()=>{
        if(await closeDedicatedRoomSession(r,request,gameConfirm)){setNotice(`房间【${r.code}】本次开桌已结束，专属配置已保留。`);await onRoomsChanged?.();}
      })}/>)}{!rooms.length&&!pendingRooms.length&&<p>尚无专属房，可在此创建。</p>}</div>
    </section>
    <section className="admin-panel"><h3 className="admin-panel-title">仙友靓号管理</h3><p className="hint">回收的靓号仅供管理员重新分配。原持有人自动换为普通仙友码，对局中暂不可改号。</p>
      <form className="special-form" onSubmit={e=>{e.preventDefault();void run(async()=>{await request('/player-codes',{code:reserve,note});setReserve('');setNote('');setNotice('号码已预留。');});}}>
        <label className="admin-input-label">六位仙友码<input className="admin-input" inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} required value={reserve} onChange={e=>setReserve(e.target.value.replace(/\D/g,''))}/></label>
        <label className="admin-input-label">备注<input className="admin-input" maxLength={80} value={note} onChange={e=>setNote(e.target.value)}/></label><button disabled={busy} className="admin-primary-btn">预留号码</button>
      </form>
      <p className="special-code-counts">待分配 {codes.filter(c=>c.state==='reserved').length} · 已分配 {codes.filter(c=>c.state==='assigned').length} · 历史旧号 {codes.filter(c=>c.state==='retired').length}</p>
      <SortSelect state={assigned} options={{time:"分配时间"}}/>
      <div className="special-list">{sortedCodes.map(c=><article className="special-card" key={c.code}><strong>{c.code} · {c.state==='assigned'?'已分配':c.state==='retired'?'历史旧号保留':'待分配'}</strong>
        {c.nickname&&<p>{c.state==='assigned'?'持有玩家':'原玩家'}：{c.nickname}</p>}{c.note&&<p>备注：{c.note}</p>}
        {c.state==='assigned'&&<p>原仙友码：{c.oldCode} · 分配时间：{c.assignedAt?new Date(c.assignedAt).toLocaleString():'—'}</p>}
        {c.state==='reserved'?<div className="special-room-actions">
          <button type="button" className="admin-action-btn" disabled={busy} onClick={()=>void run(()=>grant(c.code))}>分配给玩家</button>
          <button type="button" className="admin-action-btn danger" disabled={busy} onClick={()=>void run(async()=>{
            if(!await gameConfirm(`解除 ${c.code} 的预留？之后系统可以将此号码随机分配给新玩家。`))return;
            await request(`/player-codes/${c.code}`,undefined,'DELETE');setNotice('预留已解除。');
          })}>解除预留</button>
        </div>:c.assignmentId&&c.userId&&<button type="button" className="admin-action-btn danger" disabled={busy} onClick={()=>void run(async()=>{
          const result=await reclaimPlayerCode(c,request,gameConfirm);
          if(result){setNotice(result);gameNotice(result);}
        })}>{c.state==='retired'?'回收历史靓号':'回收靓号'}</button>}
      </article>)}{!codes.length&&<p>暂无预留或已分配的靓号。</p>}</div>
    </section>
    <section className="admin-panel"><h3 className="admin-panel-title">分配记录</h3><p className="hint">号码释放或重新分配后，历史记录仍可回看。</p>
      <SortSelect state={history} options={{time:"记录时间"}}/>
      <div className="special-list">{allocations.map(a=><article className="special-card" key={a.id}>
        <strong>{a.isReclaim?'回收换号 · ':''}{a.oldCode} → {a.newCode}</strong><p>玩家：{a.nickname??'账号已删除'} · {a.isReclaim?'换为普通仙友码':a.retained?'当时保留旧号':'当时释放旧号'}</p>
        {a.reclaimedAt&&<small>靓号已回收 · {new Date(a.reclaimedAt).toLocaleString()}</small>}
        {a.note&&<p>预留备注：{a.note}</p>}<small><time dateTime={a.createdAt}>{new Date(a.createdAt).toLocaleString()}</time></small>
      </article>)}{!allocations.length&&<p>暂无分配记录。</p>}</div>
      {nextCursor&&<button type="button" className="admin-action-btn" disabled={busy} onClick={()=>void moreHistory()}>{busy?'正在读取…':'加载更多分配记录'}</button>}
    </section>
    {editing!==undefined&&<Modal label={editing?'编辑专属房':'创建专属房'} scene="gate" onClose={()=>{if(!busy)setEditing(undefined);}}>
      <section className="admin-panel special-editor"><div className="special-editor-head"><strong>{editing?'编辑专属房':'创建专属房'}</strong><button type="button" disabled={busy} className="admin-back-btn" onClick={()=>setEditing(undefined)}>关闭</button></div>
        <form onSubmit={e=>{e.preventDefault();void run(async()=>{
          const manager=await findPlayer(managerCode);
          if(reissuing&&!await gameConfirm(`将专属房 ${code} 分配给 ${manager.nickname}（${managerCode}）？将使用本次填写的配置和密码。`))return;
          await request(`/dedicated-rooms${editing?'/'+editing.id:''}`,{code,name,managerId:manager.id,settings,...(password!==undefined?{password}:{})},editing?'PUT':'POST');
          setEditing(undefined);setNotice('专属房配置已保存，房主可在建房页选择开桌。');
        });}}>
          <label className="admin-input-label">固定房号<input value={code} className="admin-input" required readOnly={!!editing||reissuing} pattern="[1-9][0-9]{5}" maxLength={6} inputMode="numeric" onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/></label>
          <label className="admin-input-label">房间名称<input value={name} className="admin-input" required maxLength={30} onChange={e=>setName(e.target.value)}/></label>
          <label className="admin-input-label">房主管理者仙友码<input value={managerCode} className="admin-input" required pattern="[1-9][0-9]{5}" maxLength={6} inputMode="numeric" onChange={e=>setManagerCode(e.target.value.replace(/\D/g,''))}/></label>
          <PasswordChoice key={editing?.id??'new'} hasSaved={!!editing} onChange={setPassword}/>
          <fieldset disabled={busy}><SettingsFields settings={settings} onChange={patch=>setSettings(s=>({...s,...patch}))}/></fieldset>
          {error&&<p className="error" role="alert">{error}</p>}
          <button disabled={busy||(typeof password==='string'&&(password.length<4||password.length>8))} className="admin-primary-btn">{busy?'正在保存…':'保存专属房'}</button>
        </form>
      </section>
    </Modal>}
  </div>;
}

export function PlayerCodeEditor({user,request,onClose,onSaved}:{user:AdminUserSummary;request:AdminApi;onClose:()=>void;onSaved:()=>void}) {
  const [currentCode,setCurrentCode]=useState(user.playerCode);
  const [code,setCode]=useState(user.playerCode),[check,setCheck]=useState<PlayerCodeAvailability|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const [history,setHistory]=useState<Array<Pick<PlayerCodeAllocation,'oldCode'|'newCode'|'retained'|'createdAt'|'isReclaim'|'reclaimedAt'>>>([]);
  useEffect(()=>{let active=true;setCheck(null);if(!/^[1-9]\d{5}$/.test(code))return;const t=setTimeout(()=>void request<PlayerCodeAvailability>(`/player-codes/check?code=${code}&userId=${user.id}`).then(r=>{if(active)setCheck(r);}).catch(e=>{if(active)setError(message(e));}),250);return()=>{active=false;clearTimeout(t);};},[code,user.id,currentCode]);
  useEffect(()=>{void request<{history:typeof history}>(`/users/${user.id}/player-code-history`).then(r=>setHistory(r.history)).catch(e=>setError(message(e)));},[user.id,currentCode]);
  const available=check&&['available','reserved'].includes(check.status);
  return <Modal label="管理仙友码" scene="gate" onClose={()=>{if(!busy)onClose();}}><section className="admin-panel special-editor">
    <div className="special-editor-head"><strong>{user.nickname} · 仙友码管理</strong><button className="admin-back-btn" disabled={busy} onClick={onClose}>关闭</button></div>
    <p>当前仙友码：<strong>{currentCode}</strong></p><p className="hint">改号保留账号、好友和会员；从未开局则释放旧号，存在任何已开局记录则保留旧号。</p>
    <form onSubmit={async e=>{e.preventDefault();if(!available||!await gameConfirm(`将 ${user.nickname} 的仙友码从 ${currentCode} 改为 ${code}？`))return;void(async()=>{setBusy(true);setError('');try{const r=await request<{retained:boolean}>(`/users/${user.id}/player-code`,{playerCode:code,expectedCode:currentCode});setCurrentCode(code);setNotice(`已改为 ${code}，旧号${r.retained?'保留':'已释放'}。`);onSaved();}catch(e){setError(message(e));}finally{setBusy(false);}})();}}>
      <label className="admin-input-label" htmlFor="new-player-code">新仙友码</label><input id="new-player-code" value={code} inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} className="admin-input" onChange={e=>{setCode(e.target.value.replace(/\D/g,''));setError('');setNotice('');}}/>
      {check&&<p role="status" className={available?'notice':'hint'}>{check.status==='occupied'?`已占用：${check.nickname}，不能分配。`:check.status==='retired'?'该旧号关联历史对局，不能分配。':check.status==='current'?'这是玩家当前号码。':check.status==='reserved'?'后台预留号，可以分配。':'号码可用。'}</p>}
      <button disabled={busy||!available} className="admin-primary-btn">保存仙友码</button>
    </form>
    <details><summary>改号记录</summary>{history.length?history.map((h,i)=><p key={i}>{h.oldCode} → {h.newCode} · {h.isReclaim?'回收换号':h.reclaimedAt?'靓号已回收':h.retained?'旧号保留':'旧号释放'} · {new Date(h.createdAt).toLocaleString()}</p>):<p>尚无改号记录。</p>}</details>
    {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
  </section></Modal>;
}
