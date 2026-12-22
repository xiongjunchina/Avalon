import {convexPolygonIntersectsRect,TABLE_ART_ASPECT_RATIO,TABLE_ENTITY_FOOTPRINT,type TablePoint,type TableRect} from './footprint.js';

export interface TiltedTableOptions {
 width:number;maxHeight:number;cardWidth:number;cardHeight?:number;cardHeights?:readonly number[];
 gap?:number;targetEntityRatio?:number;avatarSize?:number;cardRegions?:readonly (readonly TableRect[])[];
 rotations?:readonly number[];
 compact?:boolean;
}
export interface TiltedTableSeatPosition {
 left:number;top:number;flank:'left'|'right';cx:number;cy:number;angle:number;
}
export interface TiltedTableScene {
 width:number;height:number;cardWidth:number;cardHeights:number[];avatarSize?:number;overflow:boolean;
 cardRegions?:TableRect[][];collisionMode:'cards'|'regions';
 adaptiveRotation?:{preferred:number;actual:number;reason:'narrow-readable-cards'};
 positions:TiltedTableSeatPosition[];orientation:'portrait'|'landscape';
 orbit:{centerX:number;centerY:number;width:number;height:number;rotation:number};
 ellipse:{centerX:number;centerY:number;radiusX:number;radiusY:number;rotation:number};
 table:{x:number;y:number;width:number;height:number;rotation:number;entityPolygon:TablePoint[];entityWidthRatio:number};
}
const ORBIT_ROTATION=35;
const radians=Math.PI/180;
const phases=[0,5,-5,10,-10,15,-15,20,-20,25,-25,30,-30];
const cache=new Map<string,TiltedTableScene|undefined>();
const MAX_CACHE=96;
// Bound deterministic sampling rather than spending seconds backtracking a
// horizontally impossible orbit on the main thread. Successful scenes still
// pass the same exact footprint checks; no partial/overlapping fit is returned.
const MAX_ORBIT_SAMPLES=3_000_000;
interface SearchBudget {remaining:number;seen:Set<string>}
interface Point {cx:number;cy:number;angle:number}
interface OrbitFit {a:number;b:number;points:Point[]}

/** The caller passes its reduced arena budget. The returned height is the real
 * card span, so actions follow immediately rather than retaining an old host.
 * Cards are supplied in seat order; no captain, role or badge is invented here. */
export function fitTiltedTableScene(count:number,options:TiltedTableOptions):TiltedTableScene|undefined {
 const {width,maxHeight,cardWidth,avatarSize}=options,gap=options.gap??2;
 const heights=Array.from({length:count},(_,i)=>options.cardHeights?.[i]??options.cardHeight??66);
 if(!Number.isInteger(count)||count<5||count>12||width<=cardWidth||maxHeight<=0||cardWidth<=0||heights.some(h=>!Number.isFinite(h)||h<=0))return;
 const regions=options.cardRegions?Array.from({length:count},(_,i)=>{
  const parts=options.cardRegions?.[i];
  return parts?.length?parts.map(part=>({...part})):[{x:0,y:0,width:cardWidth,height:heights[i]!}];
 }):undefined;
 const rotations=options.rotations?.length?options.rotations:width<320?[ORBIT_ROTATION,25,15,0]:[ORBIT_ROTATION];
 const key=JSON.stringify([count,width,maxHeight,cardWidth,heights,gap,options.targetEntityRatio??.7,avatarSize,regions,rotations,options.compact]);
 if(cache.has(key))return cache.get(key);
 const initial=Math.max(Math.max(...heights)+8,maxHeight);
 const growth=[0,4,8,12,16,24,32,48,64,96,128,192,256,384,512,640];
 let fit:OrbitFit|undefined,rawHeight=initial,collisionMode:'cards'|'regions'='cards',orbitRotation=ORBIT_ROTATION;
 // Approved contour seeds plus a monotone sweep search actual rectangles,
 // including asymmetric badges, without a combinatorial path beam.
 // Normal long phones resolve at the first budget; only genuinely dense or
 // short screens grow rather than shrinking readable avatar/name/role rows.
 // A very narrow screen can exhaust the horizontal room of a tilted ellipse.
 // Only after the approved angle has no readable fit do its axes turn upright;
 // the table turns by the same amount, keeping the inner and outer axes aligned.
 // Very narrow dense tables can use a rounder ellipse to fit the wing seats.
 const ratios=[.8,.75,.7,.65,.6,.55,.5,.45,.4,.35,.3];
 if(width<336&&count>=9)ratios.push(.85,.9,.95,.98);
 if(options.compact)ratios.push(1.22);
 search:for(const rotation of rotations){
  const budget:SearchBudget={remaining:MAX_ORBIT_SAMPLES,seen:new Set()};
  for(const extra of options.compact?[0]:growth){
  rawHeight=initial+extra;
  for(const mode of (regions?['cards','regions']:['cards']) as ('cards'|'regions')[]){
   for(const ratio of ratios)for(const phase of phases){
    if(budget.remaining<=0)break;
    fit=fitOrbit(count,width,rawHeight,cardWidth,heights,gap,ratio,phase,rotation,budget,mode==='regions'?regions:undefined);
    if(fit){collisionMode=mode;orbitRotation=rotation;break search;}
   }
  }
 }
 }
 if(!fit){remember(key,undefined);return;}
 const minY=Math.min(...fit.points.map((p,i)=>p.cy-heights[i]!/2));
 const maxY=Math.max(...fit.points.map((p,i)=>p.cy+heights[i]!/2));
 const height=Math.ceil(maxY-minY-1e-8),centerX=width/2,centerY=rawHeight/2-minY;
 const points=fit.points.map(p=>({...p,cy:p.cy-minY}));
 const boxes=points.flatMap((p,i)=>{
  const left=p.cx-cardWidth/2,top=p.cy-heights[i]!/2;
  return regions?.[i]?.map(part=>({x:left+part.x,y:top+part.y,width:part.width,height:part.height}))??[{x:left,y:top,width:cardWidth,height:heights[i]!}];
 });
 const worldWidth=Math.max(...points.map(p=>p.cx))-Math.min(...points.map(p=>p.cx));
 const tableRotation=orbitRotation-45,artRad=tableRotation*radians,artCos=Math.cos(artRad),artSin=Math.sin(artRad);
 const source=TABLE_ENTITY_FOOTPRINT.polygon.map(p=>{
  const x=p.x-.5,y=(p.y-.5)/TABLE_ART_ASPECT_RATIO;
  return {x:x*artCos-y*artSin,y:x*artSin+y*artCos};
 });
 const fraction=Math.max(...source.map(p=>p.x))-Math.min(...source.map(p=>p.x));
 const desired=worldWidth*Math.min(.78,Math.max(.2,options.targetEntityRatio??.7))/fraction;
 const polygon=(size:number)=>source.map(p=>({x:centerX+p.x*size,y:centerY+p.y*size}));
 let low=0,high=desired;
 for(let i=0;i<24;i++){
  const middle=(low+high)/2,shape=polygon(middle);
  if(boxes.some(box=>convexPolygonIntersectsRect(shape,box,3)))high=middle;else low=middle;
 }
 const tableWidth=low,tableHeight=tableWidth/TABLE_ART_ASPECT_RATIO;
 const scene:TiltedTableScene={width,height,cardWidth,cardHeights:heights,avatarSize,overflow:height>maxHeight+.01,
  cardRegions:regions,collisionMode,
  ...(orbitRotation!==ORBIT_ROTATION?{adaptiveRotation:{preferred:ORBIT_ROTATION,actual:orbitRotation,reason:'narrow-readable-cards' as const}}:{}),
  orientation:fit.a>=fit.b?'landscape':'portrait',
  positions:points.map(p=>({left:p.cx/width*100,top:p.cy/height*100,flank:p.cx<centerX?'left':'right',...p})),
  orbit:{centerX,centerY,width:fit.a*2,height:fit.b*2,rotation:orbitRotation},
  ellipse:{centerX,centerY,radiusX:fit.a,radiusY:fit.b,rotation:orbitRotation},
  table:{x:centerX-tableWidth/2,y:centerY-tableHeight/2,width:tableWidth,height:tableHeight,rotation:tableRotation,entityPolygon:polygon(tableWidth),entityWidthRatio:tableWidth*fraction/worldWidth}};
 remember(key,scene);return scene;
}
function remember(key:string,value:TiltedTableScene|undefined){if(cache.size>=MAX_CACHE)cache.delete(cache.keys().next().value!);cache.set(key,value);}

function fitOrbit(count:number,width:number,height:number,cardWidth:number,heights:number[],gap:number,ratio:number,phase:number,rotation:number,budget:SearchBudget,regions?:TableRect[][]):OrbitFit|undefined {
 const cos=Math.cos(rotation*radians),sin=Math.sin(rotation*radians);
 const halfWidth=(width-cardWidth)/2,halfHeight=(height-Math.min(...heights))/2;
 const b=Math.min(halfWidth/Math.hypot(ratio*cos,sin),halfHeight/Math.hypot(ratio*sin,cos)),a=b*ratio;
 if(a<=0||b<=0)return;
 // Once width caps both radii, a taller host only translates the same failed
 // orbit. Do not repeat that search at every subsequent growth candidate.
 const verticalEnvelope=2*Math.hypot(a*sin,b*cos)+Math.max(...heights);
 const shape=JSON.stringify([a,b,Math.min(height,verticalEnvelope),phase,Boolean(regions)]);
 if(budget.seen.has(shape))return;
 budget.seen.add(shape);
 const point=(angle:number):Point=>{budget.remaining--;const t=(angle+phase)*radians,x=a*Math.sin(t),y=-b*Math.cos(t);return{cx:width/2+x*cos-y*sin,cy:height/2+x*sin+y*cos,angle:angle+phase};};
 const inside=(p:Point,i:number)=>p.cx>=cardWidth/2-1e-7&&p.cx<=width-cardWidth/2+1e-7&&p.cy>=heights[i]!/2-1e-7&&p.cy<=height-heights[i]!/2+1e-7;
 const apart=(p:Point,i:number,q:Point,j:number)=>{
  if(!regions)return Math.abs(p.cx-q.cx)>=cardWidth+gap-1e-7||Math.abs(p.cy-q.cy)>=(heights[i]!+heights[j]!)/2+gap-1e-7;
  const left=p.cx-cardWidth/2,top=p.cy-heights[i]!/2,otherLeft=q.cx-cardWidth/2,otherTop=q.cy-heights[j]!/2;
  return regions[i]!.every(a=>regions[j]!.every(b=>left+a.x+a.width+gap<=otherLeft+b.x+1e-7||otherLeft+b.x+b.width+gap<=left+a.x+1e-7||top+a.y+a.height+gap<=otherTop+b.y+1e-7||otherTop+b.y+b.height+gap<=top+a.y+1e-7));
 };
 const valid=(points:Point[])=>points.every((p,i)=>inside(p,i)&&points.slice(0,i).every((q,j)=>apart(p,i,q,j)));
 // Preserve the approved twelve-seat contour whenever the real states allow it.
 // On a legacy short screen, place four cards across each arc and
 // two on each flank. All candidates still undergo the usual hitbox checks.
 if(ratio>1&&count>=11){
   const angles=[10.5,32.9,64.6,115.4,147.1,169.5,190.5,212.9,244.6,295.4,327.1,349.5];
   const points=angles.slice(0,count).map(point);
   if(valid(points))return {a,b,points};
 }
 const seeds=count===12?[
  ...(width<336?[[11,34,69,111,146,169,191,214,249,291,326,349].map(angle=>angle-rotation)]:[]),
  [0,34,60,90,120,150,180,214,240,270,300,330],
  [0,37,62,90,120,150,180,217,242,270,300,330],
  [0,39,68,100,127,152,180,219,248,280,307,332],
  [0,30,60,90,120,150,180,210,240,270,300,330],
 ]:[Array.from({length:count},(_,i)=>i*360/count)];
 for(const angles of seeds){const points=angles.map(point);if(valid(points))return{a,b,points};}
 const first=point(0);if(!inside(first,0))return;
 // Dense short screens can need markedly nonuniform angular gaps. A single
 // monotone sweep is bounded to 720 samples and does not backtrack or recurse.
 // The approved seed above still wins for ordinary phones.
 const greedy=[first];
 for(let angle=.5;angle<360&&greedy.length<count&&budget.remaining>0;angle+=.5){
  const i=greedy.length,p=point(angle);
  if(inside(p,i)&&greedy.every((q,j)=>apart(p,i,q,j)))greedy.push(p);
 }
 if(greedy.length===count&&valid(greedy))return{a,b,points:greedy};
 return;
}
