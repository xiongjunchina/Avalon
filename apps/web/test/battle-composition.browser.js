// Run on a complete live 12-player battle page after fonts/artwork decode.
// The real table/card and action-shell boxes are the regression boundary.
async page => {
  await page.locator('.game-play-priority [data-orbit-layout="perspective"]').waitFor();
  const result=await page.evaluate(()=>{
    const arena=document.querySelector('.game-play-priority .altar-dual-flank-arena');
    const table=document.querySelector('.game-play-priority .pantao-celestial-table-bg');
    const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
    const overlap=(a,b)=>Math.min(a.right,b.right)-Math.max(a.x,b.x)>.5&&Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>.5;
    const inside=r=>r.x>=-.5&&r.y>=-.5&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5;
    const box=rect(arena),tableBox=rect(table),center={x:box.x+box.width/2,y:box.y+box.height/2};
    const seats=[...arena.querySelectorAll('.flank-seat-card')].map(el=>{
      const r=rect(el),num=Number(el.querySelector('.flank-seat-num').textContent.replace(/\D/g,''));
      const angle=(Math.atan2(r.y+r.height/2-center.y,r.x+r.width/2-center.x)+Math.PI/2+Math.PI*2)%(Math.PI*2);
      return {num,...r,angle,firstScreen:inside(r),touchesTable:overlap(r,tableBox)};
    });
    const shells=[...document.querySelectorAll('.table-action-dock,.table-action-dock .dock-panel,.table-action-dock .dock-utility-row')].map(el=>{
      const s=getComputedStyle(el);return {className:el.className,background:s.backgroundColor,image:s.backgroundImage,border:parseFloat(s.borderTopWidth),shadow:s.boxShadow};
    });
    const menus=[...document.querySelectorAll('.dock-utility-row>.dock-utility-btn')].map(el=>({label:el.textContent.trim(),...rect(el),firstScreen:inside(rect(el)),radius:parseFloat(getComputedStyle(el).borderTopLeftRadius)}));
    const actions=[...document.querySelectorAll('.dock-inline-controls>button')].map(el=>({label:el.textContent.trim(),...rect(el),firstScreen:inside(rect(el)),radius:parseFloat(getComputedStyle(el).borderTopLeftRadius)}));
    return {orientation:arena.dataset.orbitOrientation,table:tableBox,seats,shells,menus,actions};
  });
  if(result.orientation!=='landscape')throw Error('The final design uses the horizontal seat ring on every viewport');
  if(result.seats.length!==12)throw Error('Expected all 12 seats');
  if(result.seats.some(s=>!s.firstScreen||s.touchesTable))throw Error('Seat outside first screen or touching table: '+JSON.stringify(result.seats));
  const clockwise=[...result.seats].sort((a,b)=>a.angle-b.angle).map(s=>s.num);
  const first=clockwise.indexOf(1),ordered=[...clockwise.slice(first),...clockwise.slice(0,first)];
  if(ordered.some((n,i)=>n!==i+1))throw Error('Seats must run 1–12 clockwise: '+ordered.join(','));
  if(result.shells.some(s=>s.background!=='rgba(0, 0, 0, 0)'||s.image!=='none'||s.border!==0||s.shadow!=='none'))throw Error('Duplicate action frame: '+JSON.stringify(result.shells));
  if(result.menus.length!==5||result.menus.some(s=>!s.firstScreen||s.radius<10))throw Error('Five independent rounded menus must remain on the first screen');
  if(result.actions.some(s=>!s.firstScreen||s.radius<10))throw Error('Context actions must remain independent and visible');
  return {...result,pass:true};
}
