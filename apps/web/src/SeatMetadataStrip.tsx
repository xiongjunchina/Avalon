import {useLayoutEffect,useRef,useState,type KeyboardEvent} from 'react';

export interface SeatMetadataItem {
  key:string;
  text:string;
  className:string;
  title?:string;
  critical?:boolean;
}

/** Public projected information only; pagination never changes a seat's footprint. */
export function SeatMetadataStrip({label,items,onDetails}:{
  label:string;
  items:SeatMetadataItem[];
  onDetails:()=>void;
}){
  const rail=useRef<HTMLDivElement>(null);
  const [page,setPage]=useState(0);
  const gesture=useRef({x:0,y:0,moved:false});
  const restrictions=items.filter(item=>item.critical);
  const restrictionOrder=['避嫌','镇压','排除','禁选','罚禁','流沙','结茧','吞天'];
  const restriction=[...restrictions].sort((a,b)=>(restrictionOrder.indexOf(a.text)<0?99:restrictionOrder.indexOf(a.text))-(restrictionOrder.indexOf(b.text)<0?99:restrictionOrder.indexOf(b.text)))[0];
  const restrictionText=restriction
    ?restrictions.length>1?`${restriction.text} +${restrictions.length-1}`:restriction.text
    :undefined;
  const displayItems=restriction?[{...restriction,text:restrictionText!}]:items;
  const restrictionSummary=restrictions.length?`限制：${restrictions.map(item=>item.text).join('、')}；${restrictions.length>1?`共${restrictions.length}项限制；`:''}`:'';
  const contentKey=JSON.stringify(displayItems);
  const multiple=displayItems.length>1;
  useLayoutEffect(()=>{
    if(rail.current)rail.current.scrollLeft=0;
    setPage(0);
  },[contentKey]);
  const goTo=(next:number)=>{
    const index=Math.max(0,Math.min(displayItems.length-1,next));
    if(rail.current)rail.current.scrollLeft=index*rail.current.clientWidth;
    setPage(index);
  };
  const onKeyDown=(event:KeyboardEvent<HTMLDivElement>)=>{
    event.stopPropagation();
    if(event.key==='Enter'||event.key===' '){event.preventDefault();onDetails();return;}
    const next=event.key==='ArrowRight'?page+1:event.key==='ArrowLeft'?page-1:
      event.key==='Home'?0:event.key==='End'?displayItems.length-1:undefined;
    if(next!==undefined){event.preventDefault();goTo(next);}
  };
  const current=Math.min(page,Math.max(0,displayItems.length-1));
  return <div className={`arena-seat-meta${multiple?' has-more':''}${restriction?' is-critical':''}`} role={items.length?'button':undefined}
    tabIndex={items.length?0:undefined} data-status-count={items.length}
    aria-label={items.length?`${label}：${displayItems[current].text}，第${current+1}/${displayItems.length}项。${restrictionSummary}${multiple?'左右滑动或方向键切换；':''}点击查看完整身份与状态`:label}
    title={items.length?`${restrictionSummary}点击查看完整身份与状态`:undefined}
    onKeyDown={items.length?onKeyDown:undefined}
    onPointerDown={event=>{gesture.current={x:event.clientX,y:event.clientY,moved:false};}}
    onPointerMove={event=>{if(Math.hypot(event.clientX-gesture.current.x,event.clientY-gesture.current.y)>6)gesture.current.moved=true;}}
    onClick={event=>{event.stopPropagation();if(items.length&&!gesture.current.moved)onDetails();gesture.current.moved=false;}}>
    <div className="arena-status-badges arena-meta-rail" ref={rail} onScroll={event=>{
      const target=event.currentTarget;
      if(target.clientWidth)setPage(Math.max(0,Math.min(displayItems.length-1,Math.round(target.scrollLeft/target.clientWidth))));
    }}>
      {displayItems.map((item,index)=><span className="arena-meta-page" data-status-page={index+1} key={item.key}>
        <span className={item.className} title={item.title}>{item.text}</span>
      </span>)}
    </div>
    {multiple&&<span className="arena-meta-pages" aria-hidden="true">
      {displayItems.map((item,index)=><span key={item.key} className={index===current?'is-current':undefined}/>)}
    </span>}
  </div>;
}
