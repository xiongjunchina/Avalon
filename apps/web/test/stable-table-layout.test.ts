import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fitStableTableScene} from '../src/stable-table-layout';
import {convexPolygonIntersectsRect} from '../src/round-table-layout';

test('the whole match reserves readable name, identity and three status rows on a single fixed orbit',()=>{
  for(const width of [312,329,344,377,620])for(const count of [5,8,12]){
    const fit=fitStableTableScene(count,{width});assert.ok(fit,`${count} seats at ${width}px`);
    const {scene}=fit;assert.ok(fit.avatarSize>=44);assert.equal(fit.wellHeight,52);
    assert.equal(scene.positions.length,count);assert.equal(scene.table.rotation,scene.ellipse.rotation-45);
    const regions=scene.positions.map((p,i)=>scene.cardRegions![i]!.map(r=>({x:p.cx-scene.cardWidth/2+r.x,y:p.cy-scene.cardHeights[i]!/2+r.y,width:r.width,height:r.height})));
    for(let i=0;i<count;i++)for(const a of regions[i]!){
      assert.ok(a.x>=-.001&&a.y>=-.001&&a.x+a.width<=width+.001&&a.y+a.height<=scene.height+.001);
      assert.equal(convexPolygonIntersectsRect(scene.table.entityPolygon,a),false);
      for(const b of regions.slice(i+1).flat())assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);
    }
    assert.equal(fitStableTableScene(count,{width})?.scene,scene,'identical width/count reuses exactly the same immutable scene');
  }
});
