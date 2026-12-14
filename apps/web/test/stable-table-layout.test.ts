import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fitStableTableScene} from '../src/stable-table-layout';
import {convexPolygonIntersectsRect} from '../src/round-table-layout';

test('compact phone tables keep every fixed seat on a mathematical tilted ellipse',()=>{
  for(const width of [344,377])for(const count of [5,8,9,11,12]){
    const fit=fitStableTableScene(count,{width});assert.ok(fit,`${count} seats at ${width}px`);
    const {scene}=fit;assert.equal(fit.avatarSize,44);assert.equal(fit.wellHeight,18);
    assert.ok(scene.height<=380,`${count} seats at ${width}px must leave room for phone actions`);
    assert.equal(scene.positions.length,count);assert.equal(scene.table.rotation,-10);assert.equal(scene.ellipse.rotation,35);
    const {ellipse}=scene,rotation=ellipse.rotation*Math.PI/180;
    for(const p of scene.positions){
      const dx=p.cx-ellipse.centerX,dy=p.cy-ellipse.centerY,x=dx*Math.cos(rotation)+dy*Math.sin(rotation),y=-dx*Math.sin(rotation)+dy*Math.cos(rotation);
      assert.ok(Math.abs((x/ellipse.radiusX)**2+(y/ellipse.radiusY)**2-1)<1e-8,'every seat must lie on the real ellipse, not a rectangular perimeter');
    }
    assert.ok(ellipse.radiusX/ellipse.radiusY<=.8+1e-8,'the portrait ellipse remains aligned with the perspective table');
    const regions=scene.positions.map((p,i)=>scene.cardRegions![i]!.map(r=>({x:p.cx-scene.cardWidth/2+r.x,y:p.cy-scene.cardHeights[i]!/2+r.y,width:r.width,height:r.height})));
    for(let i=0;i<count;i++)for(const a of regions[i]!){
      assert.ok(a.x>=-.001&&a.y>=-.001&&a.x+a.width<=width+.001&&a.y+a.height<=scene.height+.001);
      assert.equal(convexPolygonIntersectsRect(scene.table.entityPolygon,a),false);
      for(const b of regions.slice(i+1).flat())assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);
    }
    assert.equal(fitStableTableScene(count,{width})?.scene,scene,'identical width/count reuses exactly the same immutable scene');
    const twiceArea=scene.positions.reduce((sum,p,i)=>{const next=scene.positions[(i+1)%count]!;return sum+p.cx*next.cy-next.cx*p.cy;},0);
    assert.ok(twiceArea>0,'seat numbers run continuously clockwise around the table');
    const entityWidth=Math.max(...scene.table.entityPolygon.map(p=>p.x))-Math.min(...scene.table.entityPolygon.map(p=>p.x));
    if(count>=9)assert.ok(entityWidth>=width*.45,'the compact dense table remains a substantial centrepiece');
    assert.ok(Math.abs(scene.table.width/scene.table.height-1.5)<1e-8,'the source artwork keeps its natural aspect ratio');
  }
});

test('the dense phone ellipse and natural table keep the same proportions across measured phone widths',()=>{
  const scenes=[344,377].map(width=>fitStableTableScene(12,{width})!.scene);
  for(const scene of scenes){assert.equal(scene.cardWidth,56);assert.equal(scene.height,380);}
  const [a,b]=scenes;
  assert.ok(Math.abs(a!.ellipse.radiusX/a!.ellipse.radiusY-b!.ellipse.radiusX/b!.ellipse.radiusY)<1e-8);
  assert.ok(Math.abs(a!.table.width/a!.orbit.width-b!.table.width/b!.orbit.width)<1e-8);
});

test('desktop tables retain the existing tilted solver and readable natural table',()=>{
  const fit=fitStableTableScene(12,{width:620});assert.ok(fit);
  assert.equal(fit.avatarSize,52);assert.equal(fit.wellHeight,18);
  assert.equal(fit.scene.positions.length,12);
  assert.ok(fit.scene.height<=510,'desktop actions need a bounded readable arena');
  assert.equal(fit.scene.orbit.rotation,35);assert.equal(fit.scene.table.rotation,-10);
});

test('narrow phones keep a real readable ellipse and report overflow instead of losing the table',()=>{
  for(const width of [296,312,320,324,328,329]){
    const fit=fitStableTableScene(12,{width});assert.ok(fit);
    const {scene}=fit;assert.equal(fit.avatarSize,44);assert.equal(scene.positions.length,12);
    if(width===329)assert.equal(scene.ellipse.rotation,35);
    assert.equal(fitStableTableScene(12,{width})!.scene,scene);
    assert.equal(scene.table.rotation,scene.ellipse.rotation-45);
    assert.equal(scene.overflow,scene.height>380);
    const angle=scene.ellipse.rotation*Math.PI/180;
    for(const p of scene.positions){
      const dx=p.cx-scene.ellipse.centerX,dy=p.cy-scene.ellipse.centerY,x=dx*Math.cos(angle)+dy*Math.sin(angle),y=-dx*Math.sin(angle)+dy*Math.cos(angle);
      assert.ok(Math.abs((x/scene.ellipse.radiusX)**2+(y/scene.ellipse.radiusY)**2-1)<1e-8);
    }
    const regions=scene.positions.map((p,i)=>scene.cardRegions![i]!.map(r=>({x:p.cx-scene.cardWidth/2+r.x,y:p.cy-scene.cardHeights[i]!/2+r.y,width:r.width,height:r.height})));
    for(let i=0;i<regions.length;i++)for(const a of regions[i]!){
      assert.ok(a.x>=-.001&&a.y>=-.001&&a.x+a.width<=width+.001&&a.y+a.height<=scene.height+.001);
      assert.equal(convexPolygonIntersectsRect(scene.table.entityPolygon,a),false);
      for(const b of regions.slice(i+1).flat())assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);
    }
  }
});
