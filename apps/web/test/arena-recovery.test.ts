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
