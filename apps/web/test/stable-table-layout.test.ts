import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fitStableTableScene} from '../src/stable-table-layout';
import {convexPolygonIntersectsRect} from '../src/round-table-layout';

test('compact phone tables keep readable fixed seats, one metadata row and room for nearby actions',()=>{
  for(const width of [312,344,377])for(const count of [5,8,9,11,12]){
    const fit=fitStableTableScene(count,{width});assert.ok(fit,`${count} seats at ${width}px`);
    const {scene}=fit;assert.equal(fit.avatarSize,44);assert.equal(fit.wellHeight,18);
    assert.ok(scene.height<=352,`${count} seats at ${width}px must leave room for phone actions`);
    assert.equal(scene.positions.length,count);assert.equal(scene.table.rotation,-10);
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

test('desktop tables retain the existing tilted solver and readable natural table',()=>{
  const fit=fitStableTableScene(12,{width:620});assert.ok(fit);
  assert.equal(fit.avatarSize,52);assert.equal(fit.wellHeight,18);
  assert.equal(fit.scene.positions.length,12);
  assert.ok(fit.scene.height<=510,'desktop actions need a bounded readable arena');
  assert.equal(fit.scene.orbit.rotation,35);assert.equal(fit.scene.table.rotation,-10);
});
