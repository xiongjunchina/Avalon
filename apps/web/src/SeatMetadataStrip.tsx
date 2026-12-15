import {useId, type KeyboardEvent} from 'react';
import {swordBadge, swordGradients, swordParts} from './assassination-sword';
import {compactSeatRestrictions,seatCornerBadgeLayout} from './seat-status-layout';

export interface SeatMetadataItem {
  key:string;
  text:string;
  className:string;
  title?:string;
  critical?:boolean;
}

export function AssassinationSword() {
  const id = useId();
  const { left, top, percent, viewBox, scale } = swordBadge;
  const size = `${percent}%`;
  return (
    <svg className="assassination-sword" aria-hidden="true" viewBox={`0 0 ${viewBox} ${viewBox}`}
      style={{ position:'absolute', left, top, width:size, height:size, pointerEvents:'none', zIndex:8 }}>
      <defs>
        {Object.entries(swordGradients).map(([name, {line:[x1,y1,x2,y2], stops}]) => (
          <linearGradient key={name} id={id+name} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}>
            {stops.map(([offset,color]) => <stop key={offset} offset={offset} stopColor={color}/>)}
          </linearGradient>
        ))}
      </defs>
      <g transform={`scale(${scale})`} strokeLinejoin="round">
        {swordParts.map(({points,fill,stroke,width},i) => (
          <polygon key={i} points={points.join(' ')} stroke={stroke} strokeWidth={width}
            fill={fill.startsWith('#') ? fill : `url(#${id}${fill})`}/>
        ))}
      </g>
    </svg>
  );
}

/** Fixed B edge anchors, independent of captain, vote, phase and other badges. */
export function SeatCornerBadges({items,avatarSize}:{items:SeatMetadataItem[];avatarSize:number}){
  const layout=seatCornerBadgeLayout(avatarSize);
  const captain=items.find(item=>/badge-(?:next-)?captain/.test(item.className));
  const vote=items.find(item=>/chip-/.test(item.className)&&!item.className.includes('chip-pending'));
  const voteKind=vote?.className.includes('chip-approve')?'approve':vote?.className.includes('chip-reject')?'reject':vote?.className.includes('chip-abstain')?'abstain':'neutral';
  return <>
    {captain&&<span className="seat-corner seat-corner-captain" data-seat-corner="captain"
      style={{left:layout.captain.x,top:layout.captain.y,width:layout.size,height:layout.size}}
      role="img" aria-label={captain.text} title={captain.title??captain.text}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7l5 4 4-7 4 7 5-4-3 12H6L3 7Z"/><path d="M7 21h10"/></svg>
    </span>}
    {vote&&<span className={`seat-corner seat-corner-${voteKind}`} data-seat-corner="vote"
      style={{left:layout.vote.x,top:layout.vote.y,width:layout.size,height:layout.size}}
      role="img" aria-label={vote.text} title={vote.title??vote.text}>
      {voteKind==='neutral'?<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18H5zM8 7h8M8 11h8"/><circle cx="12" cy="16" r="2"/></svg>:<span aria-hidden="true">{voteKind==='approve'?'✓':voteKind==='reject'?'×':'−'}</span>}
    </span>}
  </>;
}

/** Only operative restrictions and nonredundant effects share this fixed row. */
export function SeatMetadataStrip({label,items,onDetails}:{
  label:string;
  items:SeatMetadataItem[];
  onDetails:()=>void;
}){
  const role=items.find(item=>item.className.includes('ended-seat-role-pill'));
  const restrictions=compactSeatRestrictions(items.filter(item=>item.critical).map(item=>item.text));
  const compact:SeatMetadataItem[]=role?[role]:[
    ...restrictions.map(text=>({key:'restriction-'+text,text,className:'seat-badge badge-banned'})),
    ...items.filter(item=>item.className.includes('badge-jingu-ally')||item.className.includes('badge-assassinated')||item.text==='双倍票'&&!restrictions.includes('禁投'))
      .map(item=>({...item,text:item.text==='双倍票'?'×2':item.text.replace(/^📿\s*/,''),title:item.title??item.text})),
  ];
  const description=items.map(item=>item.title&&item.title!==item.text?`${item.text}：${item.title}`:item.text).join('；');
  const onKeyDown=(event:KeyboardEvent<HTMLDivElement>)=>{
    if(event.key==='Enter'||event.key===' '){event.stopPropagation();event.preventDefault();onDetails();}
  };
  return <div className={`arena-seat-meta${restrictions.length?' is-critical':''}`} role={items.length?'button':undefined}
    tabIndex={items.length?0:undefined} data-status-count={items.length}
    aria-label={items.length?`${label}：${description}。点击查看完整身份与状态`:label}
    title={items.length?description:undefined}
    onKeyDown={items.length?onKeyDown:undefined}
    onClick={event=>{event.stopPropagation();if(items.length)onDetails();}}>
    <div className="arena-status-badges arena-meta-inline">
      {compact.map(item=><span key={item.key} className={item.className} data-seat-status={item.text} title={item.title}>{item.text}</span>)}
    </div>
  </div>;
}
