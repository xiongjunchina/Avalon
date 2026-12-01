import tableFootprint from './perspective-table-footprint.json' with {type:'json'};

export interface RoundTableSeatPosition { left: number; top: number; flank: 'left' | 'right' }
export interface RoundTableGeometry { width:number; height:number; cardWidth:number; cardHeight:number; gap?:number }
export interface TablePoint {x:number;y:number}
export interface TableRect {x:number;y:number;width:number;height:number}

// The original horizontal composition remains the seating reference. The new
// perspective painting has its own natural aspect; it is contained inside the
// ring, rather than stretched to imitate the players' ellipse.
export const ROUND_TABLE_ASPECT_RATIO=960/570;
export const TABLE_ART_ASPECT_RATIO=tableFootprint.aspectRatio;
export const PERSPECTIVE_TABLE_ASPECT_RATIO=TABLE_ART_ASPECT_RATIO;
export const TABLE_ENTITY_FOOTPRINT={...tableFootprint,polygon:tableFootprint.polygon.map(([x,y])=>({x,y}))};
export interface RoundTableSceneOptions {
  width:number; maxHeight:number; cardHeight:number; preferredCardWidth:number;
  minCardWidth:number; gap?:number; tableScale?:number;tableAspectRatio?:number;
  minOrbitAspectRatio?:number;
  entityFootprint?:readonly TablePoint[];targetEntityRatio?:number;minimumEntityRatio?:number;
}
export interface RoundTableScene {
  width:number; height:number; cardWidth:number; cardHeight:number;
  orientation:'landscape'|'portrait';
  positions:RoundTableSeatPosition[];
  orbit:{centerX:number;centerY:number;width:number;height:number};
  table:{x:number;y:number;width:number;height:number;rotation:0|90;entityPolygon?:TablePoint[];entityWidthRatio?:number};
}

/** SAT on the actual opaque artwork. Transparent PNG corners and the soft
 * surrounding mist may overlap a card; opaque table pixels may not. */
export function convexPolygonIntersectsRect(polygon:readonly TablePoint[],rect:TableRect,gap=0):boolean {
  if(polygon.length<3)return false;
  const corners=[{x:rect.x-gap,y:rect.y-gap},{x:rect.x+rect.width+gap,y:rect.y-gap},{x:rect.x+rect.width+gap,y:rect.y+rect.height+gap},{x:rect.x-gap,y:rect.y+rect.height+gap}];
  const axes=[{x:1,y:0},{x:0,y:1},...polygon.map((p,i)=>({x:polygon[(i+1)%polygon.length]!.y-p.y,y:p.x-polygon[(i+1)%polygon.length]!.x}))];
  return axes.every(axis=>{
    const a=polygon.map(p=>p.x*axis.x+p.y*axis.y),b=corners.map(p=>p.x*axis.x+p.y*axis.y);
    return Math.max(...a)>Math.min(...b)+1e-7&&Math.max(...b)>Math.min(...a)+1e-7;
  });
}

const supportCache=new WeakMap<readonly TablePoint[],Map<number,{x:number;y:number;min:number;max:number}[]>>();
function entityWidthLimit(polygon:readonly TablePoint[],aspect:number,boxes:TableRect[],cx:number,cy:number):number {
  let byAspect=supportCache.get(polygon);if(!byAspect){byAspect=new Map();supportCache.set(polygon,byAspect);}
  let supports=byAspect.get(aspect);
  if(!supports){
    const points=polygon.map(p=>({x:p.x-.5,y:(p.y-.5)/aspect}));
    const axes=[{x:1,y:0},{x:0,y:1},...points.map((p,i)=>({x:points[(i+1)%points.length]!.y-p.y,y:p.x-points[(i+1)%points.length]!.x}))];
    supports=axes.map(axis=>{const values=points.map(p=>p.x*axis.x+p.y*axis.y);return {...axis,min:Math.min(...values),max:Math.max(...values)};});
    byAspect.set(aspect,supports);
  }
  return Math.min(...boxes.map(box=>{
    const x=box.x+box.width/2-cx,y=box.y+box.height/2-cy,hw=box.width/2+3.0001,hh=box.height/2+3.0001;
    // For each separating axis, solve the exact width where the centred
    // uniform painting first reaches this complete card. Any separating axis
    // protects the card; every card must remain protected.
    return Math.max(0,...supports!.map(axis=>{
      const centre=x*axis.x+y*axis.y,radius=Math.abs(axis.x)*hw+Math.abs(axis.y)*hh;
      if(centre-radius>=0&&axis.max>0)return (centre-radius)/axis.max;
      if(centre+radius<=0&&axis.min<0)return (centre+radius)/axis.min;
      return 0;
    }));
  }));
}

/** Fit actual horizontal nameplates around a clockwise horizontal ellipse.
 * Only the nameplate width changes within the caller's readable budget. Avatar
 * and text height stay intact. If a viewport cannot fit that footprint, return
 * undefined rather than distorting either ellipse or silently overlapping IDs. */
export function fitRoundTableScene(count:number,options:RoundTableSceneOptions):RoundTableScene|undefined {
  const {width,maxHeight,cardHeight,minCardWidth,gap=2}=options;
  if(count<1||width<=0||cardHeight<=0)return;
  const preferred=Math.max(minCardWidth,Math.min(options.preferredCardWidth,width));
  const widths:number[]=[];
  for(let value=preferred;value>minCardWidth;value-=2)widths.push(value);
  widths.push(minCardWidth);
  const minimumAspect=Math.max(1.25,Math.min(ROUND_TABLE_ASPECT_RATIO,options.minOrbitAspectRatio??ROUND_TABLE_ASPECT_RATIO));
  const aspects=[ROUND_TABLE_ASPECT_RATIO,1.55,1.4,1.25].filter(a=>a>=minimumAspect-.0001);
  if(!aspects.includes(minimumAspect))aspects.push(minimumAspect);
  let best:RoundTableScene|undefined,bestEntityRatio=-Infinity;
  for(const aspect of aspects)for(const cardWidth of widths){
    const orbitWidth=Math.min(width-cardWidth,(maxHeight-cardHeight)*aspect);
    if(orbitWidth<=0)continue;
    const orbitHeight=orbitWidth/aspect;
    const height=orbitHeight+cardHeight;
    if(height>maxHeight+.0001)continue;
    // Height-limited desktop frames may be narrower than their host. Always fit
    // cards against the physical ring, then centre that frame in the host.
    const frameWidth=orbitWidth+cardWidth,offsetX=(width-frameWidth)/2;
    const positions=roundTableSeatPositions(count,{width:frameWidth,height,cardWidth,cardHeight,gap})
      .map(p=>({...p,left:(offsetX+p.left/100*frameWidth)/width*100}));
    if(positions.length!==count)continue;
    const scale=Math.max(.1,Math.min(.78,options.tableScale??.66));
    const tableAspect=options.tableAspectRatio??ROUND_TABLE_ASPECT_RATIO;
    if(!Number.isFinite(tableAspect)||tableAspect<=0)return;
    const entity=options.entityFootprint;
    const entityFraction=entity?Math.max(...entity.map(p=>p.x))-Math.min(...entity.map(p=>p.x)):1;
    let tableWidth=entity?orbitWidth*(options.targetEntityRatio??.6)/entityFraction:Math.min(orbitWidth*scale,orbitHeight*scale*tableAspect),tableHeight=tableWidth/tableAspect;
    // A card includes the avatar, nickname, badge and final role row. Limit a
    // centred table analytically against every complete box, not just avatars.
    // This conservative box test also protects the opaque edges of new art.
    if(entity){
      const boxes=positions.map(p=>({x:p.left/100*width-cardWidth/2,y:p.top/100*height-cardHeight/2,width:cardWidth,height:cardHeight}));
      tableWidth=Math.min(tableWidth,entityWidthLimit(entity,tableAspect,boxes,width/2,height/2));tableHeight=tableWidth/tableAspect;
    }else{
      let clearanceScale=1;
      for(const p of positions){
        const dx=Math.max(0,Math.abs(p.left/100*width-width/2)-cardWidth/2-3);
        const dy=Math.max(0,Math.abs(p.top/100*height-height/2)-cardHeight/2-3);
        clearanceScale=Math.min(clearanceScale,Math.max(dx/(tableWidth/2),dy/(tableHeight/2)));
      }
      tableWidth*=clearanceScale;tableHeight*=clearanceScale;
    }
    const table={x:(width-tableWidth)/2,y:(height-tableHeight)/2,width:tableWidth,height:tableHeight,rotation:0 as const};
    const scene:RoundTableScene={width,height,cardWidth,cardHeight,positions,orientation:'landscape',
      orbit:{centerX:width/2,centerY:height/2,width:orbitWidth,height:orbitHeight},
      table:entity?{...table,entityPolygon:entity.map(p=>({x:table.x+p.x*tableWidth,y:table.y+p.y*tableHeight})),entityWidthRatio:tableWidth*entityFraction/orbitWidth}:table};
    if(!entity)return scene;
    if(scene.table.entityWidthRatio!>bestEntityRatio+.000001){best=scene;bestEntityRatio=scene.table.entityWidthRatio!;}
    // First choose a sufficiently substantial table on the widest legal ring.
    // If no candidate reaches that threshold, preserve the same avatar profile
    // and return its largest safe table rather than shrinking people further.
    if(scene.table.entityWidthRatio!>=(options.minimumEntityRatio??.55))return scene;
  }
  return best;
}

/** One readable profile policy is shared by DOM and Canvas. Prefer the original
 * wide oval; use a mildly taller horizontal oval before reducing real avatars.
 * Narrow/short phones fall back within the same first-screen height budget. */
const readableSceneCache=new Map<string,(RoundTableScene&{avatarSize:number})|undefined>();
export function fitReadableRoundTableScene(count:number,options:{width:number;maxHeight:number;ended:boolean;compact?:boolean;tableAspectRatio?:number}):(RoundTableScene&{avatarSize:number})|undefined {
  const key=[count,options.width,options.maxHeight,options.ended,options.compact,options.tableAspectRatio].join(':');
  if(readableSceneCache.has(key))return readableSceneCache.get(key);
  const remember=(value:(RoundTableScene&{avatarSize:number})|undefined)=>{
    if(readableSceneCache.size>=128)readableSceneCache.delete(readableSceneCache.keys().next().value!);
    readableSceneCache.set(key,value);return value;
  };
  const preferred=options.width>=560?52:options.width>=400?48:options.width>=320?44:32;
  for(let avatarSize=preferred;avatarSize>=24;avatarSize-=4){
    const scene=fitRoundTableScene(count,{
      width:options.width,maxHeight:options.maxHeight,cardHeight:avatarSize+(options.ended?36:22),
      preferredCardWidth:Math.max(56,avatarSize+24),minCardWidth:avatarSize+12,gap:2,
      minOrbitAspectRatio:1.25,tableAspectRatio:options.tableAspectRatio??PERSPECTIVE_TABLE_ASPECT_RATIO,
      entityFootprint:TABLE_ENTITY_FOOTPRINT.polygon,targetEntityRatio:.6,minimumEntityRatio:.55,
    });
    if(scene)return remember({...scene,avatarSize});
  }
  return remember(undefined);
}

const geometryCache=new Map<string,RoundTableSeatPosition[]>();

/** All centres lie on one ellipse. A pixel geometry additionally reserves the
 * complete avatar/name footprint; a caller can retry a narrower nameplate if an
 * exceptionally short viewport cannot fit the preferred width. Never substitute
 * straight side columns for a crowded ellipse. */
export function roundTableSeatPositions(count: number, geometry?:RoundTableGeometry): RoundTableSeatPosition[] {
  if (count < 1) return [];
  const width=geometry?.width??100,height=geometry?.height??100;
  const rx=geometry?(width-geometry.cardWidth)/2:36,ry=geometry?(height-geometry.cardHeight)/2:36/ROUND_TABLE_ASPECT_RATIO;
  const key=[count,width,height,geometry?.cardWidth,geometry?.cardHeight,geometry?.gap].join(':');
  const cached=geometryCache.get(key);if(cached)return cached;
  if(rx<=0||ry<=0)return [];
  const point=(angle:number)=>({x:width/2+Math.cos(angle)*rx,y:height/2+Math.sin(angle)*ry,angle});
  const convert=(points:ReturnType<typeof point>[])=>points.map(p=>({left:p.x/width*100,top:p.y/height*100,flank:p.x<width/2?'left' as const:'right' as const}));
  const cw=(geometry?.cardWidth??0)+(geometry?.gap??0),ch=(geometry?.cardHeight??0)+(geometry?.gap??0);
  const separate=(a:ReturnType<typeof point>,b:ReturnType<typeof point>)=>Math.abs(a.x-b.x)+.0001>=cw||Math.abs(a.y-b.y)+.0001>=ch;
  const fits=(points:ReturnType<typeof point>[])=>points.every((a,i)=>points.slice(i+1).every(b=>separate(a,b)));
  let result:RoundTableSeatPosition[]=[];
  // Prefer the regular ellipse with one player at the top. Never optimize a
  // whole clockwise circle greedily: it can put seven players on one flank and
  // only three on the other even though every centre satisfies the ellipse.
  const regular=Array.from({length:count},(_,i)=>point(-Math.PI/2+i*Math.PI*2/count));
  if(fits(regular))result=convert(regular);
  if(!result.length){
    const even=count%2===0,half=Math.floor((count-1)/2),base=Array.from({length:half},(_,i)=>-90+(i+1)*360/count);
    let bestGap=Infinity;
    for(let scale=1;scale>=.3;scale-=.01)for(let offset=even?0:-16;offset<=(even?0:16);offset+=2){
      const centre=even?0:(base[0]!+base.at(-1)!)/2;
      const right=base.map(a=>(centre+(a-centre)*scale+offset)*Math.PI/180);
      const points=[point(-Math.PI/2),...right.map(point),...(even?[point(Math.PI/2)]:[]),...[...right].reverse().map(a=>point(Math.PI-a))];
      if(!fits(points))continue;
      const gaps=points.map((p,i)=>(points[(i+1)%count]!.angle+(i===count-1?Math.PI*2:0))-p.angle),largest=Math.max(...gaps);
      if(largest<bestGap){bestGap=largest;result=convert(points);}
    }
    if(!result.length)for(let startDegree=-89;startDegree<0;startDegree+=2){
      const poles=[point(-Math.PI/2),...(even?[point(Math.PI/2)]:[])],right:ReturnType<typeof point>[]=[];
      for(let degree=startDegree;degree<90&&right.length<half;degree+=.5){
        const candidate=point(degree*Math.PI/180),mirror=point(Math.PI-candidate.angle);
        if(!separate(candidate,mirror)||!poles.every(p=>separate(p,candidate)&&separate(p,mirror)))continue;
        if(right.every(p=>separate(p,candidate)&&separate(point(Math.PI-p.angle),candidate)&&separate(p,mirror)))right.push(candidate);
      }
      if(right.length!==half)continue;
      const points=[poles[0]!,...right,...(even?[poles[1]!]:[]),...[...right].reverse().map(p=>point(Math.PI-p.angle))];
      const gaps=points.map((p,i)=>(points[(i+1)%count]!.angle+(i===count-1?Math.PI*2:0))-p.angle),largest=Math.max(...gaps);
      if(largest<bestGap){bestGap=largest;result=convert(points);}
    }
  }
  if(geometryCache.size>=128)geometryCache.delete(geometryCache.keys().next().value!);
  geometryCache.set(key,result);return result;
}
