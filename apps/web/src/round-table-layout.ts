export interface RoundTableSeatPosition { left: number; top: number; flank: 'left' | 'right' }
export interface RoundTableGeometry { width:number; height:number; cardWidth:number; cardHeight:number; gap?:number }

// The original horizontal composition remains the seating reference. The new
// perspective painting has its own natural aspect; it is contained inside the
// ring, rather than stretched to imitate the players' ellipse.
export const ROUND_TABLE_ASPECT_RATIO=960/570;
export const TABLE_ART_ASPECT_RATIO=1.5;
export const PERSPECTIVE_TABLE_ASPECT_RATIO=TABLE_ART_ASPECT_RATIO;
export interface RoundTableSceneOptions {
  width:number; maxHeight:number; cardHeight:number; preferredCardWidth:number;
  minCardWidth:number; gap?:number; tableScale?:number;tableAspectRatio?:number;
  minOrbitAspectRatio?:number;
}
export interface RoundTableScene {
  width:number; height:number; cardWidth:number; cardHeight:number;
  orientation:'landscape'|'portrait';
  positions:RoundTableSeatPosition[];
  orbit:{centerX:number;centerY:number;width:number;height:number};
  table:{x:number;y:number;width:number;height:number;rotation:0|90};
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
    let tableWidth=Math.min(orbitWidth*scale,orbitHeight*scale*tableAspect),tableHeight=tableWidth/tableAspect;
    // A card includes the avatar, nickname, badge and final role row. Limit a
    // centred table analytically against every complete box, not just avatars.
    // This conservative box test also protects the opaque edges of new art.
    let clearanceScale=1;
    for(const p of positions){
      const dx=Math.max(0,Math.abs(p.left/100*width-width/2)-cardWidth/2-3);
      const dy=Math.max(0,Math.abs(p.top/100*height-height/2)-cardHeight/2-3);
      clearanceScale=Math.min(clearanceScale,Math.max(dx/(tableWidth/2),dy/(tableHeight/2)));
    }
    tableWidth*=clearanceScale;tableHeight*=clearanceScale;
    return {width,height,cardWidth,cardHeight,positions,orientation:'landscape',
      orbit:{centerX:width/2,centerY:height/2,width:orbitWidth,height:orbitHeight},
      table:{x:(width-tableWidth)/2,y:(height-tableHeight)/2,width:tableWidth,height:tableHeight,rotation:0}};
  }
}

/** One readable profile policy is shared by DOM and Canvas. Prefer the original
 * wide oval; use a mildly taller horizontal oval before reducing real avatars.
 * Narrow/short phones fall back within the same first-screen height budget. */
export function fitReadableRoundTableScene(count:number,options:{width:number;maxHeight:number;ended:boolean;compact?:boolean;tableAspectRatio?:number}):(RoundTableScene&{avatarSize:number})|undefined {
  const preferred=options.width>=560?52:options.width>=400?48:options.width>=320?44:32;
  for(let avatarSize=preferred;avatarSize>=24;avatarSize-=4){
    const scene=fitRoundTableScene(count,{
      width:options.width,maxHeight:options.maxHeight,cardHeight:avatarSize+(options.ended?36:22),
      preferredCardWidth:Math.max(56,avatarSize+24),minCardWidth:avatarSize+12,gap:2,
      minOrbitAspectRatio:1.25,tableAspectRatio:options.tableAspectRatio??PERSPECTIVE_TABLE_ASPECT_RATIO,
    });
    if(scene)return {...scene,avatarSize};
  }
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
