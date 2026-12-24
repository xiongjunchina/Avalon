import { useState } from 'react';
import type { Player, Role } from '@avalon/contracts';
import { assignFemaleDemons, assignLoyalGuardians, BRAWL_ROLE_REGISTRY } from '@avalon/game-core';
import { Modal } from './Modal';
import { getRoleGalleryItem } from './roles';

export interface PracticeSeatPickerProps {
  gameId?: string;
  rulesetVersion?: string;
  players: Player[];
  roles: Record<string, Role>;
  brawlRoles?: Record<string, string>;
  brawlBonusRoles?: Record<string, string>;
  value: string;
  onChange: (id: string) => void;
}

export function PracticeSeatOptions({gameId='practice',rulesetVersion,players,roles,brawlRoles,brawlBonusRoles,value,onChange}:PracticeSeatPickerProps){
  const loyalGuardians=assignLoyalGuardians(gameId,players,roles,rulesetVersion);
  const femaleDemons=assignFemaleDemons(gameId,players,roles);
  return <div className="practice-view-options" aria-label="演练玩家列表">{players.map(p=>{
    const baseRole=brawlRoles
      ? BRAWL_ROLE_REGISTRY[brawlRoles[p.id]]?.name??'身份待分配'
      : roles[p.id]?getRoleGalleryItem(roles[p.id],loyalGuardians[p.id],femaleDemons[p.id]).name:'身份待分配';
    const bonusName=brawlBonusRoles?.[p.id]?BRAWL_ROLE_REGISTRY[brawlBonusRoles[p.id]]?.name:undefined;
    const role=bonusName?`${baseRole}（附${bonusName}）`:baseRole;
    const selected=p.id===value;
    return <button key={p.id} type="button" className="secondary practice-view-option" aria-pressed={selected}
      data-player-id={p.id} aria-label={`${p.seat}号 ${p.nickname}，${role}${selected?'，当前视角':''}`}
      onClick={()=>onChange(p.id)}>
      <span className="practice-view-scroll"><span className="practice-view-row">
        <span className="practice-view-number">{p.seat}号</span>
        <span className="practice-view-player-name" title={p.nickname}>{p.nickname}</span>
        <span className="practice-view-role">{role}</span>
      </span></span>
      <span className="practice-view-current" aria-hidden="true">{selected?'✓':''}</span>
    </button>;
  })}</div>;
}

/** A compact trigger avoids making the whole practice toolbar a large form field. */
export function PracticeSeatPicker(props:PracticeSeatPickerProps) {
  const {players,value,onChange}=props;
  const [open, setOpen] = useState(false);
  const player = players.find(p => p.id === value);
  return <>
    <button type="button" className="practice-view-trigger" aria-label="切换试玩视角" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <span className="practice-view-seat"><span className="practice-view-label">视角 · </span>{player?.seat}号</span><span className="practice-view-name" title={player?.nickname}>{player?.nickname}</span><span className="practice-view-arrow" aria-hidden="true">⌄</span>
    </button>
    {open && <Modal label="切换试玩视角" scene="sword" onClose={() => setOpen(false)}>
      <section className="table-modal-sheet practice-view-sheet">
        <div className="table-modal-head"><strong>切换演练视角</strong><button type="button" className="secondary practice-view-return" onClick={() => setOpen(false)}>返回</button></div>
        <PracticeSeatOptions {...props} onChange={id=>{onChange(id);setOpen(false);}}/>
      </section>
    </Modal>}
  </>;
}
