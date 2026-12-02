import {test} from 'node:test';
import assert from 'node:assert/strict';
import {firstScreenArenaHeight,fitWebArenaScene,roundTableArtwork} from '../src/web-arena-layout.js';
import {convexPolygonIntersectsRect} from '../src/round-table-layout.js';

const metrics=(viewportWidth:number,viewportHeight:number,width:number,ended=false)=>({width,viewportWidth,viewportHeight,arenaTop:120,reservedBelow:130,ended});

function assertScene(count:number,input:ReturnType<typeof metrics>&{statusRows?:number[]}){
  const fitted=fitWebArenaScene(count,input);
  assert.ok(fitted,`${count} players on ${input.viewportWidth}×${input.viewportHeight} must fit`);
  const scene=fitted.scene;
  if(scene.adaptiveRotation){
    assert.ok(input.width<320,'only a genuinely narrow arena may adapt the approved angle');
    assert.equal(scene.adaptiveRotation.preferred,35);
    assert.equal(scene.adaptiveRotation.reason,'narrow-readable-cards');
    assert.ok([25,15,0].includes(scene.adaptiveRotation.actual));
    assert.equal(scene.ellipse.rotation,scene.adaptiveRotation.actual);
  }else assert.equal(scene.ellipse.rotation,35,'mainstream arenas retain approved A');
  assert.equal(scene.table.rotation,scene.ellipse.rotation-45,'the B table and player orbit keep their relative direction');
  // The documented narrow/short-screen exception keeps readable cards and
  // natural downward scrolling; mainstream long phones and desktop retain
  // the full first-screen control requirement.
  if(input.viewportHeight>=700||input.viewportWidth>=900)assert.ok(input.arenaTop+scene.height+input.reservedBelow<=input.viewportHeight-12+.0001,'the complete roster and core controls must remain on the first screen');
  const originalBudget=firstScreenArenaHeight({viewportHeight:input.viewportHeight,arenaViewportTop:input.arenaTop,scrollOffset:0,reservedBelow:input.reservedBelow});
  if(!scene.overflow)assert.ok(scene.height<=Math.floor(originalBudget*.8),'the actual arena height releases one fifth for the following actions');
  assert.equal(scene.positions.length,count);
  assert.ok(scene.table.entityPolygon&&scene.table.entityPolygon.length>=3,'the actual table contour must be available');
  const boxes=scene.positions.map((p,i)=>({x:p.left/100*scene.width-scene.cardWidth/2,y:p.top/100*scene.height-scene.cardHeights[i]!/2,width:scene.cardWidth,height:scene.cardHeights[i]!,right:p.left/100*scene.width+scene.cardWidth/2,bottom:p.top/100*scene.height+scene.cardHeights[i]!/2}));
  const cardRegions=boxes.map((box,index)=>(scene.cardRegions?.[index]??[{x:0,y:0,width:box.width,height:box.height}]).map(region=>({x:box.x+region.x,y:box.y+region.y,width:region.width,height:region.height})));
  for(const [i,box]of boxes.entries()){
    assert.ok(box.x>=-.0001&&box.y>=-.0001&&box.right<=scene.width+.0001&&box.bottom<=scene.height+.0001,`seat ${i+1} must stay in its arena`);
    const position=scene.positions[i]!,angle=scene.ellipse.rotation*Math.PI/180;
    const dx=position.cx-scene.ellipse.centerX,dy=position.cy-scene.ellipse.centerY;
    const x=dx*Math.cos(angle)+dy*Math.sin(angle),y=-dx*Math.sin(angle)+dy*Math.cos(angle);
    assert.ok(Math.abs((x/scene.ellipse.radiusX)**2+(y/scene.ellipse.radiusY)**2-1)<1e-7,'all unrotated cards remain centred on the returned responsive ellipse');
    for(const region of cardRegions[i]!){
      assert.equal(convexPolygonIntersectsRect(scene.table.entityPolygon,region),false,`seat ${i+1} must stay outside the opaque table; transparent PNG corners may overlap`);
      for(const other of cardRegions.slice(i+1).flat())assert.ok(region.x+region.width<=other.x||region.x>=other.x+other.width||region.y+region.height<=other.y||region.y>=other.y+other.height,'horizontal name/role/status and avatar footprints cannot overlap');
    }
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

test('approved A fits horizontal cards around one tilted orbit without covering the perspective table',()=>{
  for(const [viewportWidth,viewportHeight,width]of [[320,568,280],[393,650,353],[393,844,353],[430,932,390],[1280,800,620]]){
    for(let count=5;count<=12;count++)for(const ended of [false,true]){
      const fitted=assertScene(count,metrics(viewportWidth!,viewportHeight!,width!,ended));
      assert.ok(fitted.avatarSize>=(width!<300?36:44),'never shrink real avatars to fit the removed fifth');
    }
  }
});

test('phase changes and resize choose a deterministic profile without feeding child dimensions back into the next fit',()=>{
  const base=metrics(393,844,353),scene=assertScene(12,base);
  const warning=assertScene(12,{...base,reservedBelow:180});
  assert.ok(warning.scene.height<=Math.floor((844-180-120-12)*.8));
  assertScene(12,{...base,ended:true});
  assertScene(12,metrics(320,568,280));
  assert.deepEqual(fitWebArenaScene(12,base),scene,'resizing back restores the same scene');
});

test('captain, selection and vote labels are included in each complete card footprint',()=>{
  const base=metrics(393,844,353);
  const fitted=assertScene(12,{...base,statusRows:[3,2,1,1,1,1,0,0,0,0,0,0]});
  assert.equal(fitted.scene.cardHeights[0],fitted.avatarSize+20+3*18);
  assert.equal(fitted.scene.cardHeights[6],fitted.avatarSize+20);
});

test('all viewports load the approved pure perspective artwork without portrait substitution',()=>{
  assert.deepEqual(roundTableArtwork(),{webp:'/art/scenes/pantao_table_perspective.webp?v=softlight-20261202',png:'/art/scenes/pantao_table_perspective.png?v=softlight-20261202'});
});
