import test from 'node:test';
import assert from 'node:assert/strict';
import {fitWebArenaScene} from '../src/web-arena-layout.js';

test('11/12-player scrollbar widths retain a measured A scene without a seconds-long search',()=>{
  for(const count of [11,12])for(const width of [344,329]){
    const statusRows=count===11?[3,2,2,2,2,1,1,1,1,1,1]:[2,1,1,1,1,0,0,0,0,0,0,0];
    const start=process.cpuUsage();
    const fit=fitWebArenaScene(count,{width,viewportWidth:360,viewportHeight:720,arenaTop:103,reservedBelow:count===11?98:113,ended:false,statusRows});
    const cpu=process.cpuUsage(start),elapsed=(cpu.user+cpu.system)/1000;
    assert.ok(elapsed<250,`${count} players, ${width}px used ${Math.round(elapsed)}ms of CPU`);
    if(width===344){
      assert.ok(fit,`${count} players must keep a measured scene at the stable game width`);
      assert.equal(fit.scene.ellipse.rotation,35);
      assert.equal(fit.scene.positions.length,count);
    }
  }
});

test('an impossible card width returns promptly and caches its result',()=>{
  const input={width:80,viewportWidth:96,viewportHeight:650,arenaTop:103,reservedBelow:120,ended:false,statusRows:Array(12).fill(3)};
  const start=process.cpuUsage();
  const first=fitWebArenaScene(12,input);
  assert.equal(first,undefined);
  const cpu=process.cpuUsage(start);
  assert.ok((cpu.user+cpu.system)/1000<250,'an impossible fit must not monopolize the UI thread');
  assert.equal(fitWebArenaScene(12,input),first);
});

test('360px phone mission and final identity footprints never fall back to the legacy overlapping ring',()=>{
  for(const ended of [false,true]){
    const fit=fitWebArenaScene(12,{width:344,viewportWidth:360,viewportHeight:650,arenaTop:ended?171:103,reservedBelow:ended?43:171,ended,statusRows:ended?Array(12).fill(0):[2,2,2,2,2,2,1,1,1,1,1,1]});
    assert.ok(fit,`${ended?'final roles':'public mission ballots'} need a measured scene at the actual 344px arena width`);
    assert.equal(fit.scene.ellipse.rotation,35);
    assert.equal(fit.scene.table.rotation,-10);
    assert.equal(fit.avatarSize,44);
    assert.equal(fit.scene.positions.length,12);
    const regions=fit.scene.positions.map((p,i)=>(fit.scene.cardRegions?.[i]??[]).map(r=>({x:p.cx-fit.scene.cardWidth/2+r.x,y:p.cy-fit.scene.cardHeights[i]!/2+r.y,width:r.width,height:r.height})));
    for(let i=0;i<regions.length;i++)for(const a of regions[i]!)for(const b of regions.slice(i+1).flat())assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y,'visible avatar, name, role and badge regions remain separate');
  }
});

test('exhausted first-screen space grows a readable arena rather than treating its budget as an invalid viewport',()=>{
  const fit=fitWebArenaScene(12,{width:344,viewportWidth:360,viewportHeight:300,arenaTop:171,reservedBelow:171,ended:true});
  assert.ok(fit,'a short visual viewport still has enough horizontal room for readable seats');
  assert.equal(fit.scene.overflow,true);
  assert.equal(fit.avatarSize,44);
});
