import {fitTiltedTableScene,type TiltedTableScene} from './tilted-table-layout';

export function firstScreenArenaHeight(input:{viewportHeight:number;arenaViewportTop:number;scrollOffset:number;reservedBelow:number}){
  // Recover the unscrolled layout position. Scrolling must not cause the arena
  // to grow, move its own footer, and trigger a ResizeObserver feedback cycle.
  const top=input.arenaViewportTop+input.scrollOffset;
  return Math.max(0,Math.floor(input.viewportHeight-top-input.reservedBelow-12));
}

export interface WebArenaMetrics {
  width:number;viewportWidth:number;viewportHeight:number;arenaTop:number;reservedBelow:number;
  ended:boolean;
}
export interface WebArenaScene {scene:TiltedTableScene;avatarSize:number}

export function roundTableArtwork(){
  const base='/art/scenes/pantao_table_perspective';
  return {webp:base+'.webp?v=softlight-20261202',png:base+'.png?v=softlight-20261202'};
}

export function fitWebArenaScene(count:number,input:WebArenaMetrics&{statusRows?:number[]}):WebArenaScene|undefined {
  // A shortens the real arena box, rather than centring a smaller ring inside
  // the old box. The following action dock therefore moves up by the same 20%.
  const maxHeight=Math.floor(firstScreenArenaHeight({viewportHeight:input.viewportHeight,arenaViewportTop:input.arenaTop,scrollOffset:0,reservedBelow:input.reservedBelow})*.8);
  const avatarSize=input.width>=560?52:input.width>=400?48:input.width>=320?44:36;
  const cardWidth=avatarSize+20;
  const cardHeights=Array.from({length:count},(_,index)=>avatarSize+(input.ended?37:20)+(input.statusRows?.[index]??0)*18);
  const cardRegions=cardHeights.map((_,index)=>[
    {x:(cardWidth-avatarSize)/2,y:0,width:avatarSize,height:avatarSize},
    {x:0,y:avatarSize+2,width:cardWidth,height:18},
    ...(input.ended?[{x:0,y:avatarSize+22,width:cardWidth,height:15}]:[]),
    ...Array.from({length:input.statusRows?.[index]??0},(_,row)=>({x:0,y:avatarSize+(input.ended?39:22)+row*18,width:cardWidth,height:16})),
  ]);
  const scene=fitTiltedTableScene(count,{
    width:input.width,maxHeight,cardWidth,cardHeights,cardRegions,avatarSize,gap:2,
  });
  return scene?{scene,avatarSize}:undefined;
}
