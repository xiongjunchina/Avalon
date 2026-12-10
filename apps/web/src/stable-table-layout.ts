import {fitTiltedTableScene,type TiltedTableScene} from './tilted-table-layout';

export interface StableTableScene {scene:TiltedTableScene;avatarSize:number;wellHeight:52}

/** One deterministic footprint for the entire match. Only a real width or
 * player-count change may alter it; phase, role, votes, fonts and viewport
 * height are deliberately absent from this contract. */
export function fitStableTableScene(count:number,{width}:{width:number}):StableTableScene|undefined {
  const avatarSize=width>=560?52:44;
  const cardWidth=count>10&&width<360?(width<344?56:58):avatarSize+20;
  const wellHeight=52,cardHeight=avatarSize+22+wellHeight;
  const cardRegions=Array.from({length:count},()=>[
    {x:(cardWidth-avatarSize)/2,y:0,width:avatarSize,height:avatarSize},
    {x:0,y:avatarSize+2,width:cardWidth,height:18},
    {x:0,y:avatarSize+22,width:cardWidth,height:wellHeight},
  ]);
  const scene=fitTiltedTableScene(count,{width,maxHeight:Math.round(width*1.25),cardWidth,cardHeight,cardRegions,avatarSize,gap:2,rotations:[35,25,15,0]});
  return scene?{scene,avatarSize,wellHeight}:undefined;
}
