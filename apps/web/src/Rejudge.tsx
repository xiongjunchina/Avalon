import { useState } from 'react';
import { startDrill, drillView, chooseDrill, drillSeatPosition } from '@avalon/game-core';
import { Modal } from './Modal';
import { assetUrl } from './deployment';
import { roundTableArtwork } from './web-arena-layout';

export function Rejudge({onClose}:{onClose:()=>void}) {
  const [state,setState]=useState(startDrill);
  const v=drillView(state);
  const choose=(id:string)=>setState(s=>chooseDrill(s,id));
  return <Modal label="重判这一难" scene="library" onClose={onClose}>
    <section className="table-modal-sheet rejudge">
      <header><h2>重判这一难</h2><button type="button" className="secondary" onClick={onClose}>关闭</button></header>
      <div key={v.title+state.submitted} className="drill-body" aria-live="polite">
        <p className="drill-meta">{v.meta} · 练习不计战绩</p>
        <h3>{v.title}</h3>
        {v.reveal ? <>
          {v.reveal.map((line,i)=><p className={i===2?'drill-note':''} key={i}>{line}</p>)}
          <div className="drill-row">
            <button type="button" className="secondary" onClick={()=>choose('drill:retry')}>重试本题</button>
            <button type="button" onClick={()=>choose('drill:next')}>{v.nextLabel}</button>
          </div>
        </> : <>
          <p>{v.prompt}</p><p className="drill-note">{v.clue}</p>
          <strong>{v.progress}</strong>
          <div className="drill-table" role="group" aria-label="选择出征队员">
            <img src={assetUrl(roundTableArtwork().webp)} alt=""/>
            {v.seats.map((seat,i)=>{
              const p=drillSeatPosition(i,v.seats.length);
              return <button type="button" key={seat.id} disabled={seat.disabled} aria-pressed={seat.selected}
                style={{left:p.x+'%',top:p.y+'%'}} onClick={()=>choose(seat.id)}>{seat.label}</button>;
            })}
          </div>
          <div className="drill-row" role="group" aria-label="是否赞成这支队伍">
            {v.votes.map(b=><button type="button" key={b.id} aria-pressed={b.selected} onClick={()=>choose(b.id)}>{b.label}</button>)}
          </div>
          <button type="button" disabled={!v.ready} onClick={()=>choose('drill:submit')}>提交判断，查看原局</button>
        </>}
      </div>
    </section>
  </Modal>;
}
