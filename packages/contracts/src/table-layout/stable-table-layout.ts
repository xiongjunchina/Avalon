import {fitTiltedTableScene,type TiltedTableScene} from './tilted-table-layout.js';

// Optional for consumers that report the contour type; all returned positions
// now satisfy the mathematical ellipse described by the scene itself.
type StableScene=TiltedTableScene&{orbitShape?:'ellipse'};
export interface StableTableScene {scene:StableScene;avatarSize:number;wellHeight:18}

const cache=new Map<string,StableTableScene>();
const MAX_CACHE=96;

/** A match keeps one readable footprint. Phase, badges, identity and viewport
 * height changes cannot alter the initial fit. */
export function fitStableTableScene(count:number,{width,compact=false}:{width:number;compact?:boolean}):StableTableScene|undefined {
  if(!Number.isInteger(count)||count<5||count>12||!Number.isFinite(width)||width<=0)return;
  const key=count+':'+width+':'+compact,cached=cache.get(key);if(cached)return cached;
  const desktop=width>=560,densePhone=!desktop&&count>=9;
  const narrow=densePhone&&width<336;
  const avatarSize=desktop?52:44,cardWidth=narrow?44:densePhone?56:avatarSize+20;
  const wellHeight=18,cardHeight=avatarSize+22+wellHeight;
  const cardRegions=Array.from({length:count},()=>[
    {x:(cardWidth-avatarSize)/2,y:0,width:avatarSize,height:avatarSize},
    {x:0,y:avatarSize+2,width:cardWidth,height:18},
    {x:0,y:avatarSize+22,width:cardWidth,height:wellHeight},
  ]);
  const maxHeight=desktop?Math.min(500,Math.round(width*.75)):narrow?300:densePhone?370:Math.min(350,Math.round(width*.9));
  const targetHeight=desktop?510:densePhone?380:352;
  // Twelve seats can exhaust the preferred angle even just above 320 px.
  // Try alternatives only after the normal 35° fit has failed.
  const options={width,maxHeight,cardWidth,cardHeight,cardRegions,avatarSize,gap:narrow?1:2,rotations:[35,25,15,0]};
  const tight=compact&&narrow&&count>=11?fitTiltedTableScene(count,{...options,maxHeight:291,compact:true}):undefined;
  const fitted=tight??fitTiltedTableScene(count,options);
  if(!fitted)return;
  // A narrow, physically constrained viewport keeps its genuine readable
  // ellipse even when that scene needs vertical scrolling. Never substitute
  // a rectangular contour or discard a valid scene merely for being taller.
  const scene:StableScene=fitted.overflow===(fitted.height>targetHeight)?fitted:{...fitted,overflow:fitted.height>targetHeight};
  const fit={scene,avatarSize,wellHeight} satisfies StableTableScene;
  if(cache.size>=MAX_CACHE)cache.delete(cache.keys().next().value!);
  cache.set(key,fit);return fit;
}
