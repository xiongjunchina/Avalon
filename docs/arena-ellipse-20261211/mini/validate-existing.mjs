// Acceptance of existing production-Canvas captures; never launches a browser.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const root=process.cwd(),dir=join(root,'docs/arena-ellipse-20261211/mini');
const rows=JSON.parse(await readFile(join(dir,'canvas-results.json'),'utf8')),manifest=JSON.parse(await readFile(join(dir,'run-manifest.json'),'utf8'));
assert.equal(rows.length,11);assert.equal(manifest.browserClosed,true);assert.deepEqual(manifest.errors,[]);assert.deepEqual(manifest.externalRequests,[]);
for(const ids of Object.values(manifest.resources))assert.deepEqual(ids,[]);
for(const[path,expected]of Object.entries(manifest.sourceSha256)){const data=await readFile(join(root,path));assert.equal(createHash('sha256').update(data).digest('hex'),expected,path+' matches captured source');}
const baselines=new Map();let actors=0;
for(const row of rows){
 assert.equal(row.fontStatus,'loaded');
 if(row.state.phase==='mission_modal'){
  assert.equal(row.modal.kind,'mission');assert.equal(row.modal.choices.length,3);assert.ok(row.modal.choices.every(n=>n.height===48));assert.equal(row.modal.choices.find(n=>n.id==='mission-choice:success').selected,true);assert.equal(row.modal.choices.find(n=>n.id==='submitMission').disabled,false);continue;
 }
 if(row.state.width===393)assert.equal(row.allPlayersFirst,true);assert.equal(row.menusFirst,true);
 assert.notEqual(row.ellipseGeometry.orbitShape,'rounded-perimeter');assert.ok(row.ellipseError<.00001&&row.avatarEllipseError<.00001);if(row.state.width===393){assert.equal(row.ellipseGeometry.ellipse.rotation,35);assert.equal(row.footprint.table[4],-10);}
 if(row.state.phase!=='finished')assert.equal(row.menus.length,5);
 if(row.state.width===393){
  assert.ok(row.action.y+row.action.height<=row.contentBottom,'48px context action is fully in the first screen');
  const current=JSON.stringify(row.footprint),previous=baselines.get(row.state.count);if(previous)assert.equal(current,previous,'same count/width match geometry is stable');else baselines.set(row.state.count,current);
 }
 if(row.actor){actors++;assert.ok(row.phase.text.includes(row.actor.seat+'号 '+row.actor.nickname));assert.equal(row.phase.lines.join(''),row.phase.text);assert.ok(row.phase.lines.length*row.phase.lineHeight<=row.phase.height);}
 if(row.metadataGesture){const g=row.metadataGesture;assert.equal(g.offset,g.max);assert.ok(g.offset>0);assert.equal(g.verticalDuringHorizontal,0);assert.equal(g.taps,0);assert.equal(g.coordinatesUnchanged,true);assert.ok(g.verticalDragCalls>0);}
}
assert.equal(actors,4);assert.equal(baselines.size,3);assert.ok(manifest.flows.every(f=>f.missionFunctionRetested===false));
const small=rows.find(r=>r.state.width===320),report={status:'passed',runId:manifest.runId,captures:rows.length,firstScreen393:{counts:[9,11,12],allPlayers:true,contextActions:true,fiveMenus:true},actorRows:actors,metadataGesture:'horizontal reaches end without vertical scroll/tap; vertical remains available; geometry unchanged',sameMatchGeometry:true,missionModal:'unchanged and not retested',mathematicalEllipse:true,sourceHashesMatch:true,persistedResources:manifest.resources,smallViewport:{width:320,height:568,allPlayers:small.allPlayersFirst,fiveMenus:true,overflowPlayers:small.below,contextActionBottom:small.action.y+small.action.height,bodyBottom:small.contentBottom,extraScrollRequired:small.action.y+small.action.height-small.contentBottom,note:'The genuine readable ellipse needs scrolling on 320x568; all five menus remain fixed. No rectangular fallback or size reduction.'}};
await writeFile(join(dir,'acceptance.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
