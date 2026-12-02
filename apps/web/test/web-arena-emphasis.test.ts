import {test} from 'node:test';
import assert from 'node:assert/strict';
import {firstScreenArenaHeight,fitWebArenaScene,roundTableArtwork} from '../src/web-arena-layout.js';
import {convexPolygonIntersectsRect} from '../src/round-table-layout.js';

const metrics=(viewportWidth:number,viewportHeight:number,width:number,ended=false)=>({width,viewportWidth,viewportHeight,arenaTop:120,reservedBelow:130,ended});

function assertScene(count:number,input:ReturnType<typeof metrics>){
  const fitted=fitWebArenaScene(count,input);
  assert.ok(fitted,`${count} players on ${input.viewportWidth}×${input.viewportHeight} must fit`);
  const scene=fitted.scene;
  assert.equal(scene.orientation,'landscape');
  assert.ok(scene.orbit.width>scene.orbit.height,'the seating ring remains horizontal on phones and desktop');
  assert.ok(input.arenaTop+scene.height+input.reservedBelow<=input.viewportHeight-12+.0001,'the complete roster and main controls stay on the first screen');
  assert.equal(scene.positions.length,count);
  assert.ok(scene.table.entityPolygon&&scene.table.entityPolygon.length>=3,'the actual table contour must be available');
  const boxes=scene.positions.map(p=>({x:p.left/100*scene.width-scene.cardWidth/2,y:p.top/100*scene.height-scene.cardHeight/2,right:p.left/100*scene.width+scene.cardWidth/2,bottom:p.top/100*scene.height+scene.cardHeight/2}));
  for(const [i,box]of boxes.entries()){
    assert.ok(box.x>=-.0001&&box.y>=-.0001&&box.right<=scene.width+.0001&&box.bottom<=scene.height+.0001,`seat ${i+1} must stay in its arena`);
    assert.equal(convexPolygonIntersectsRect(scene.table.entityPolygon,{x:box.x,y:box.y,width:scene.cardWidth,height:scene.cardHeight}),false,`seat ${i+1} must stay outside the opaque table; transparent PNG corners may overlap`);
    for(const other of boxes.slice(i+1))assert.ok(box.right<=other.x||box.x>=other.right||box.bottom<=other.y||box.y>=other.bottom,'horizontal name/role footprints cannot overlap');
  }
  return fitted;
}

test('first-screen arena budget remains stable when the document scrolls',()=>{
  const initial=firstScreenArenaHeight({viewportHeight:844,arenaViewportTop:120,scrollOffset:0,reservedBelow:130});
  const scrolled=firstScreenArenaHeight({viewportHeight:844,arenaViewportTop:-180,scrollOffset:300,reservedBelow:130});
  assert.equal(initial,scrolled);
  assert.equal(initial,582);
  assert.equal(firstScreenArenaHeight({viewportHeight:844,arenaViewportTop:120,scrollOffset:0,reservedBelow:160}),552,'a warning reserves space instead of covering the core menu');
});

test('every viewport retains a horizontal outer ring and a smaller non-overlapping perspective table',()=>{
  for(const [viewportWidth,viewportHeight,width]of [[320,568,280],[393,650,353],[393,844,353],[430,932,390],[1280,800,620]]){
    for(let count=5;count<=12;count++)for(const ended of [false,true]){
      const fitted=assertScene(count,metrics(viewportWidth!,viewportHeight!,width!,ended));
      assert.ok(fitted.avatarSize!==undefined&&fitted.avatarSize>=(width!<300?24:36),'use the established readable avatar profile');
    }
  }
});

test('phase changes and resize choose a deterministic profile without feeding child dimensions back into the next fit',()=>{
  const base=metrics(393,844,353),scene=assertScene(12,base);
  const warning=assertScene(12,{...base,reservedBelow:180});
  assert.ok(warning.scene.height+180+120<=844-12);
  assertScene(12,{...base,ended:true});
  assertScene(12,metrics(320,568,280));
  assert.deepEqual(fitWebArenaScene(12,base),scene,'resizing back restores the same scene');
});

test('all viewports load the approved pure perspective artwork without portrait substitution',()=>{
  assert.deepEqual(roundTableArtwork(),{webp:'/art/scenes/pantao_table_perspective.webp?v=softlight-20261202',png:'/art/scenes/pantao_table_perspective.png?v=softlight-20261202'});
});
