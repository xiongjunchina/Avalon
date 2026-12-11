import {fitTiltedTableScene,type TiltedTableScene} from './tilted-table-layout';
import {convexPolygonIntersectsRect,TABLE_ART_ASPECT_RATIO,TABLE_ENTITY_FOOTPRINT,type TableRect} from './round-table-layout';

type StableScene=TiltedTableScene&{orbitShape?:'rounded-perimeter'};
export interface StableTableScene {scene:StableScene;avatarSize:number;wellHeight:18}

const cache=new Map<string,StableTableScene>();
const MAX_CACHE=96;

/** A match keeps one readable footprint. Phase, badges, identity and viewport
 * height cannot change the table or seats; only width/count select a scene. */
export function fitStableTableScene(count:number,{width}:{width:number}):StableTableScene|undefined {
  if(!Number.isInteger(count)||count<5||count>12||!Number.isFinite(width)||width<=0)return;
  const key=count+':'+width,cached=cache.get(key);if(cached)return cached;
  const avatarSize=width>=560?52:44;
  const cardWidth=count>10&&width<360?(width<344?56:58):avatarSize+20;
  const wellHeight=18,cardHeight=avatarSize+22+wellHeight;
  const cardRegions=Array.from({length:count},()=>[
    {x:(cardWidth-avatarSize)/2,y:0,width:avatarSize,height:avatarSize},
    {x:0,y:avatarSize+2,width:cardWidth,height:18},
    {x:0,y:avatarSize+22,width:cardWidth,height:wellHeight},
  ]);
  let scene:StableScene|undefined;
  if(width>=560||count<=8){
    const desktop=width>=560,maxHeight=desktop?Math.min(500,Math.round(width*.75)):Math.min(350,Math.round(width*.9));
    scene=fitTiltedTableScene(count,{width,maxHeight,cardWidth,cardHeight,cardRegions,avatarSize,gap:2,rotations:[35]});
    if(scene&&scene.height>(desktop?510:352))scene=undefined;
  }
  scene??=compactPerimeter(count,width,avatarSize,cardWidth,cardHeight,cardRegions);
  if(!scene)return;
  const fit={scene,avatarSize,wellHeight} satisfies StableTableScene;
  if(cache.size>=MAX_CACHE)cache.delete(cache.keys().next().value!);
  cache.set(key,fit);return fit;
}

function compactPerimeter(count:number,width:number,avatarSize:number,cardWidth:number,cardHeight:number,cardRegions:TableRect[][]):StableScene|undefined {
  const sideCount=count>=9?2:1,topCount=Math.ceil((count-sideCount*2)/2),bottomCount=count-sideCount*2-topCount;
  const cornerInset=8,arc=4,gap=2;
  const left=cardWidth/2+cornerInset,right=width-cardWidth/2-cornerInset;
  if(right-left<(Math.max(topCount,bottomCount)-1)*(cardWidth+gap))return;
  const rowXs=(n:number)=>Array.from({length:n},(_,i)=>n===1?width/2:left+(right-left)*i/(n-1));
  const edge=(i:number,n:number)=>n>1&&(i===0||i===n-1);
  const sideTop=cardHeight+arc+gap,bottomTop=sideTop+sideCount*(cardHeight+gap);
  const centres:{cx:number;cy:number}[]=[];
  rowXs(topCount).forEach((cx,i)=>centres.push({cx,cy:cardHeight/2+(edge(i,topCount)?arc:0)}));
  for(let i=0;i<sideCount;i++)centres.push({cx:width-cardWidth/2,cy:sideTop+i*(cardHeight+gap)+cardHeight/2});
  rowXs(bottomCount).map((cx,i)=>({cx,cy:bottomTop+cardHeight/2+(edge(i,bottomCount)?0:arc)})).reverse().forEach(p=>centres.push(p));
  for(let i=sideCount-1;i>=0;i--)centres.push({cx:cardWidth/2,cy:sideTop+i*(cardHeight+gap)+cardHeight/2});
  const height=Math.ceil(Math.max(...centres.map(p=>p.cy+cardHeight/2))),centerX=width/2,centerY=height/2;
  let lastAngle=-Infinity;
  const positions=centres.map(p=>{
    let angle=Math.atan2(p.cx-centerX,centerY-p.cy)*180/Math.PI;
    while(angle<=lastAngle)angle+=360;lastAngle=angle;
    return {...p,left:p.cx/width*100,top:p.cy/height*100,flank:p.cx<centerX?'left' as const:'right' as const,angle};
  });
  const boxes=positions.flatMap((p,i)=>cardRegions[i]!.map(part=>({x:p.cx-cardWidth/2+part.x,y:p.cy-cardHeight/2+part.y,width:part.width,height:part.height})));
  const rotation=-10,angle=rotation*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
  const source=TABLE_ENTITY_FOOTPRINT.polygon.map(p=>{const x=p.x-.5,y=(p.y-.5)/TABLE_ART_ASPECT_RATIO;return{x:x*cos-y*sin,y:x*sin+y*cos};});
  const fraction=Math.max(...source.map(p=>p.x))-Math.min(...source.map(p=>p.x));
  const worldWidth=width-cardWidth,polygon=(size:number)=>source.map(p=>({x:centerX+p.x*size,y:centerY+p.y*size}));
  let low=0,high=worldWidth*.75/fraction;
  for(let i=0;i<24;i++){
    const size=(low+high)/2,shape=polygon(size);
    if(boxes.some(box=>convexPolygonIntersectsRect(shape,box,3)))high=size;else low=size;
  }
  const tableWidth=low,tableHeight=tableWidth/TABLE_ART_ASPECT_RATIO;
  return {width,height,cardWidth,cardHeights:Array(count).fill(cardHeight),avatarSize,overflow:false,cardRegions,collisionMode:'regions',orbitShape:'rounded-perimeter',
    positions,orientation:height>width?'portrait':'landscape',
    // These are contour bounds, not an assertion that the rounded perimeter
    // lies on a mathematical ellipse. Existing consumers retain their fields.
    orbit:{centerX,centerY,width:worldWidth,height:height-cardHeight,rotation:0},
    ellipse:{centerX,centerY,radiusX:worldWidth/2,radiusY:(height-cardHeight)/2,rotation:0},
    table:{x:centerX-tableWidth/2,y:centerY-tableHeight/2,width:tableWidth,height:tableHeight,rotation,entityPolygon:polygon(tableWidth),entityWidthRatio:tableWidth*fraction/worldWidth}};
}
