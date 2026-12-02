import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {convexPolygonIntersectsRect,fitReadableRoundTableScene,TABLE_ENTITY_FOOTPRINT} from '../src/round-table-layout.js';

test('the generated opaque footprint identifies the current artwork and contains a convex native-aspect contour',()=>{
 const source=readFileSync(new URL('../../../'+TABLE_ENTITY_FOOTPRINT.source,import.meta.url));
 assert.equal(createHash('sha256').update(source).digest('hex'),TABLE_ENTITY_FOOTPRINT.sourceSha256,'art changes require footprint regeneration');
 assert.equal(TABLE_ENTITY_FOOTPRINT.alphaThreshold,192);
 assert.equal(TABLE_ENTITY_FOOTPRINT.aspectRatio,TABLE_ENTITY_FOOTPRINT.width/TABLE_ENTITY_FOOTPRINT.height);
 const p=TABLE_ENTITY_FOOTPRINT.polygon;
 const minX=Math.min(...p.map(point=>point.x)),maxX=Math.max(...p.map(point=>point.x)),minY=Math.min(...p.map(point=>point.y)),maxY=Math.max(...p.map(point=>point.y));
 assert.ok(minX>0&&maxX<1&&minY>0&&maxY<1,'the current soft-edge artwork retains transparent margins around its solid table');
 assert.ok(Math.abs(TABLE_ENTITY_FOOTPRINT.visibleWidthFraction-(maxX-minX))<1e-9,'the reported physical width comes from the regenerated current-art contour');
 assert.ok(p.length>=16);
 for(let i=0;i<p.length;i++){
  const a=p[i]!,b=p[(i+1)%p.length]!,c=p[(i+2)%p.length]!;
  assert.ok(a.x>=0&&a.x<=1&&a.y>=0&&a.y<=1);
  assert.ok((b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x)>-1e-9,'SAT requires a convex clockwise source hull');
 }
});

test('opaque polygon collision distinguishes the transparent image corners from the physical table',()=>{
 const triangle=[{x:50,y:0},{x:100,y:100},{x:0,y:100}];
 assert.equal(convexPolygonIntersectsRect(triangle,{x:1,y:1,width:10,height:10}),false);
 assert.equal(convexPolygonIntersectsRect(triangle,{x:45,y:45,width:10,height:10}),true);
 assert.equal(convexPolygonIntersectsRect(triangle,{x:102,y:99,width:10,height:10},3),true,'reserve the real card clearance');
 assert.equal(convexPolygonIntersectsRect(triangle,{x:102,y:99,width:10,height:10}),false);
});

test('transparent PNG bounds may overlap while the full player card clears the physical table',()=>{
 const scene=fitReadableRoundTableScene(12,{width:369,maxHeight:480,ended:false})!;
 const t=scene.table,boxes=scene.positions.map(p=>({x:p.left/100*scene.width-scene.cardWidth/2,y:p.top/100*scene.height-scene.cardHeight/2,width:scene.cardWidth,height:scene.cardHeight}));
 assert.ok(boxes.some(b=>b.x<t.x+t.width&&b.x+b.width>t.x&&b.y<t.y+t.height&&b.y+b.height>t.y),'this regression must exercise the old over-conservative PNG rectangle limit');
 assert.ok(boxes.every(b=>!convexPolygonIntersectsRect(t.entityPolygon!,b,2.99)));
 assert.ok(t.entityWidthRatio!>=.55&&t.entityWidthRatio!<=.600001);
});

test('unchanged real-time redraws reuse a bounded scene while changed geometry is recomputed',()=>{
 const options={width:368.5,maxHeight:480,ended:false};
 const scene=fitReadableRoundTableScene(12,options)!;
 for(let i=0;i<1000;i++)assert.equal(fitReadableRoundTableScene(12,options),scene,'touch and voice redraws should not repeat the geometry search');
 const resized=fitReadableRoundTableScene(12,{...options,width:390.5})!;
 assert.notEqual(resized,scene);assert.equal(resized.width,390.5);
 for(let i=0;i<129;i++)fitReadableRoundTableScene(5,{width:600+i/10,maxHeight:500,ended:false});
 assert.notEqual(fitReadableRoundTableScene(12,options),scene,'old geometries are evicted instead of retaining an unbounded resize history');
});
