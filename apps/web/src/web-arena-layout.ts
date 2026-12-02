import {fitReadableRoundTableScene,type RoundTableScene} from './round-table-layout';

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
export interface WebArenaScene {scene:RoundTableScene;avatarSize?:number}

export function roundTableArtwork(){
  const base='/art/scenes/pantao_table_perspective';
  return {webp:base+'.webp?v=softlight-20261202',png:base+'.png?v=softlight-20261202'};
}

export function fitWebArenaScene(count:number,input:WebArenaMetrics):WebArenaScene|undefined {
  const maxHeight=firstScreenArenaHeight({viewportHeight:input.viewportHeight,arenaViewportTop:input.arenaTop,scrollOffset:0,reservedBelow:input.reservedBelow});
  const scene=fitReadableRoundTableScene(count,{
    width:input.width,maxHeight,ended:input.ended,
    compact:input.viewportHeight<700,
  });
  return scene?{scene,avatarSize:scene.avatarSize}:undefined;
}
