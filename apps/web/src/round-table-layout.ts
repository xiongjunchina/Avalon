export interface RoundTableSeatPosition { left: number; top: number; flank: 'left' | 'right' }
export interface RoundTableGeometry { width:number; height:number; cardWidth:number; cardHeight:number; gap?:number }

// The source painting is 960 × 570. The seating ellipse is a uniform enlargement
// of that painting, never an independent "fill the remaining screen" oval.
export const ROUND_TABLE_ASPECT_RATIO=960/570;
export interface RoundTableSceneOptions {
  width:number; maxHeight:number; cardHeight:number; preferredCardWidth:number;
  minCardWidth:number; gap?:number; tableScale?:number;
}
export interface RoundTableScene {
  width:number; height:number; cardWidth:number; cardHeight:number;
  positions:RoundTableSeatPosition[];
  orbit:{centerX:number;centerY:number;width:number;height:number};
  table:{x:number;y:number;width:number;height:number};
}

/** Fit actual horizontal nameplates around the source painting's ellipse.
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
  for(const cardWidth of widths){
    const orbitWidth=width-cardWidth,orbitHeight=orbitWidth/ROUND_TABLE_ASPECT_RATIO;
    const height=orbitHeight+cardHeight;
    if(height>maxHeight+.0001)continue;
    const positions=roundTableSeatPositions(count,{width,height,cardWidth,cardHeight,gap});
    if(positions.length!==count)continue;
    const tableWidth=orbitWidth*Math.max(.45,Math.min(.78,options.tableScale??.66)),tableHeight=tableWidth/ROUND_TABLE_ASPECT_RATIO;
    return {width,height,cardWidth,cardHeight,positions,
      orbit:{centerX:width/2,centerY:height/2,width:orbitWidth,height:orbitHeight},
      table:{x:(width-tableWidth)/2,y:(height-tableHeight)/2,width:tableWidth,height:tableHeight}};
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
