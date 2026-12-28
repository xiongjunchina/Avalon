import {parityFixture} from '../scripts/parity-fixture.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings } from '@avalon/contracts';
import { entryScreen } from '../src/screens/entry.js';
import { lobbyScreen } from '../src/screens/lobby.js';
import { layoutWebScreen } from '../src/ui/web-layout.js';

test('home preserves latest web duel artwork, paired room actions and compact account tools', () => {
  const model = entryScreen({ id: 'u', nickname: '行者', playerCode: '123456' });
  assert.equal(model.web?.page, 'home');
  const nodes = layoutWebScreen(model, { width: 390, height: 844, top: 44, bottom: 34 }).nodes;
  assert.ok(nodes.some(node => node.id === 'home-duel' && node.image === 'home/duel-mobile.jpg'));
  assert.equal(nodes.find(node => node.id === 'create')?.y, nodes.find(node => node.id === 'join')?.y);
  assert.ok(nodes.find(node=>node.id==='brand')!.y>nodes.find(node=>node.id==='account')!.y);
  assert.ok(nodes.some(n=>n.id==='home-headline'&&/两个悟空/.test(n.text)));
  assert.ok(nodes.some(n=>n.id==='home-description'));
  assert.ok(nodes.find(n=>n.id==='home-subtitle')!.y+nodes.find(n=>n.id==='home-subtitle')!.height<nodes.find(n=>n.id==='mode-frame')!.y);
  assert.ok(nodes.find(node=>node.id==='home-subtitle')!.y>nodes.find(node=>node.id==='account')!.y+nodes.find(node=>node.id==='account')!.height);
});

test('waiting table directly shows mission configuration and preserves vacant seats', () => {
  const room = { id: 'r', code: '123456', hostId: 'u', settings: defaultSettings, acceptingNewMembers: true, members: [{ id: 'u', nickname: '行者', seat: 1, online: true, ready: false }] } as any;
  const model = lobbyScreen(room, room.members[0]);
  const result = layoutWebScreen(model, { width: 390, height: 844, top: 44, bottom: 34 });
  assert.equal(result.nodes.filter(node => node.kind === 'quest').length, 5);
  const expanded=layoutWebScreen({...model,web:{...model.web!,waitingMissionsExpanded:true}},{width:390,height:844,top:44,bottom:34});
  assert.equal(expanded.nodes.filter(node=>node.kind==='quest').length,5);
  assert.equal(result.nodes.filter(node => node.kind === 'seat').length, defaultSettings.playerCount);
  assert.equal(result.nodes.some(node => node.id === 'altar'), false);
  assert.ok(result.nodes.some(node => node.id === 'ready' && node.y > result.nodes.find(n => n.skin === 'waiting-seat')!.y));
});


test('390px home keeps the brand above the portraits and the headline above primary actions', () => {
  const model = entryScreen({ id: 'u', nickname: '行者', playerCode: '123456' });
  const { nodes } = layoutWebScreen(model, { width: 390, height: 844, top: 0, bottom: 0 });
  const role = nodes.find(n => n.id === 'home-duel')!;
  assert.ok(Math.abs(role.width - 390) < 1);
  assert.ok(Math.abs(role.y - 0) < 1);
  assert.ok(nodes.find(n=>n.id==='brand')!.y<280);
  assert.ok(nodes.find(n=>n.id==='home-headline')!.y<nodes.find(n=>n.id==='create')!.y);
  assert.ok(nodes.find(n=>n.id==='create')!.y+nodes.find(n=>n.id==='create')!.height<=844);
});

test('active round, surrounding seats and actions precede the full mission history', async () => {
  const { parityFixture } = await import('../scripts/parity-fixture.js');
  const { gameScreen } = await import('../src/screens/game.js');
  const { user, room } = parityFixture();
  assert.equal(room.game.phase, 'proposing');
  const model = gameScreen(room, user, { privateRoleVisible: false, ballotVisible: false, selectedIds: [] });
  const { nodes, maxScroll } = layoutWebScreen(model, { width: 390, height: 844, top: 0, bottom: 0 });
  const arena = nodes.find(n => n.id === 'arena-frame')!;
  const current=nodes.find(n=>n.id==='current-round')!;
  const dock=nodes.find(n=>n.id==='action-dock')!;
  const quests=nodes.filter(n=>n.kind==='quest');
  assert.ok(current.y<arena.y && arena.y+arena.height<=dock.y);
  assert.ok(dock.y+dock.height<quests[0]!.y);
  assert.ok(dock.y+dock.height<=844, 'main actions fit in the first screen');
  assert.equal(quests.length,5);
  const table=nodes.find(n=>n.id==='pantao-table')!,seats=nodes.filter(n=>n.kind==='seat');
  assert.ok(table,'the illustrated table remains part of the main scene');
  // R13: the frame is rounded to contain the cards. Its bounding-box centre
  // can differ from the centre of the actual tilted ellipse.
  const {ellipse,stable}=JSON.parse(arena.detail!);
  assert.equal(stable,true);
  const centerX=arena.x+ellipse.centerX,centerY=arena.y+ellipse.centerY;
  const angle=ellipse.rotation*Math.PI/180;
  assert.ok(Math.abs((table.x+table.width/2)-centerX)<.001&&Math.abs((table.y+table.height/2)-centerY)<.001,'table and surrounding seat groups share one centre');
  assert.ok(ellipse.radiusX>0&&ellipse.radiusY>0);
  assert.equal(ellipse.rotation,35);
  assert.equal(table.rotation,ellipse.rotation-45);
  assert.ok(Math.abs(table.width/table.height-1.5)<.001,'contain the perspective painting in its natural proportions');
  const {convexPolygonIntersectsRect}=await import('../../web/src/round-table-layout.js');
  const polygon=JSON.parse(table.detail!).entityPolygon.map((p:{x:number;y:number})=>({x:p.x+arena.x,y:p.y+arena.y}));
  for(const seat of seats){
    const dx=seat.x+seat.width/2-centerX,dy=seat.y+seat.height/2-centerY;
    const nx=(dx*Math.cos(angle)+dy*Math.sin(angle))/ellipse.radiusX;
    const ny=(-dx*Math.sin(angle)+dy*Math.cos(angle))/ellipse.radiusY;
    assert.ok(Math.abs(nx*nx+ny*ny-1)<.001,'every player group follows the shared ellipse');
    assert.equal(seat.rotation,undefined);
    assert.ok(seat.collisionRegions&&seat.collisionRegions.length>=3);
    for(const region of seat.collisionRegions){
      const part={...region,x:seat.x+region.x,y:seat.y+region.y};
      assert.ok(!convexPolygonIntersectsRect(polygon,part,2.99),'portrait, nameplate and status stay outside the opaque table');
    }
    assert.ok(seat.width>=48&&seat.height>=44,'readable horizontal nameplates and avatar footprints remain reserved');
  }
  assert.ok(seats.every(n=>n.skin==='orbit-seat'));
  assert.equal(nodes.filter(n => n.kind === 'seat').length, 6);
  assert.ok(nodes.some(n => n.id === 'endGame'));
  assert.equal(nodes.find(n => n.id === 'propose')!.disabled, true);
  assert.ok(maxScroll >= 0);
});


test('small safe-area screens expose primary actions immediately and preserve scrollable history', async () => {
  const { PracticeSession }=await import('../src/screens/practice.js');
  const { gameScreen }=await import('../src/screens/game.js');
  for(const width of [320,390,430]) for(const count of [5,6,7,8,9,10,11,12]) {
    const practice=new PracticeSession({...defaultSettings,playerCount:count},'行者');
    const model=gameScreen(practice.view(),practice.user,{privateRoleVisible:false,ballotVisible:false});
    const viewport={width,height:width===320?568:844,top:44,bottom:34};
    const first=layoutWebScreen(model,viewport);
    const last=layoutWebScreen({...model,scroll:first.maxScroll},viewport);
    assert.equal(last.nodes.filter(n=>n.kind==='seat').length,count);
    for(const node of last.nodes.filter(n=>n.kind==='button'||n.kind==='seat')) {
      assert.ok(node.x>=0 && node.x+node.width<=width+.1,`${width}/${count}: ${node.id} offscreen horizontally`);
    }
    const action=first.nodes.find(n=>n.id==='confirmRole');
    assert.ok(action && action.y>=viewport.top && action.y+action.height<=viewport.height-viewport.bottom);
  }
});

test('selected captains keep both public badges and mission teammates show departure status', async () => {
  const { parityFixture }=await import('../scripts/parity-fixture.js');
  const { gameScreen }=await import('../src/screens/game.js');
  const { user,room }=parityFixture();
  const selected=room.members.slice(0,2).map(p=>p.id);
  const ui={privateRoleVisible:false,ballotVisible:false,selectedIds:selected};
  let nodes=layoutWebScreen(gameScreen(room,user,ui),{width:390,height:844,top:0,bottom:0}).nodes;
  const captain=nodes.find(n=>n.id==='player:'+user.id)!;
  assert.equal(captain.badge,'👑 队长');
  assert.equal(captain.teamStatus,'已选');
  room.game.phase='mission';
  room.game.rounds=[{number:1,mission:1,captainId:user.id,team:selected,direction:'clockwise'}];
  nodes=layoutWebScreen(gameScreen(room,user,ui),{width:390,height:844,top:0,bottom:0}).nodes;
  assert.equal(nodes.filter(n=>n.teamStatus==='出征').length,2);
});

test('home invitation is part of the footer and preserves the invitation action',()=>{
 const m=entryScreen();m.rows.push({id:'invitation',text:'朋友邀请你加入'});
 const {nodes}=layoutWebScreen(m,{width:390,height:844,top:44,bottom:34});
 assert.equal(nodes.filter(n=>n.id==='invitation').length,1);
 assert.equal(nodes.find(n=>n.id==='invitation')!.text,'加入邀请房间');
 assert.ok(nodes.find(n=>n.id==='home-invite-hint')!.y<nodes.find(n=>n.id==='invitation')!.y);
});

test('home background remains unclipped behind the safe area while controls stay inside it',()=>{
 const {nodes}=layoutWebScreen(entryScreen({id:'u',nickname:'行者',playerCode:'123456'}),{width:390,height:844,top:44,bottom:34});
 const bg=nodes.find(n=>n.id==='home-duel')!;assert.equal(bg.clipTop,0);assert.equal(bg.clipBottom,844);
 assert.ok(nodes.find(n=>n.id==='create')!.y>=44);
});

test('narrow live docks keep five core actions in one row and move chat out of the toolbar', async()=>{
 const {parityFixture}=await import('../scripts/parity-fixture.js');const {gameScreen}=await import('../src/screens/game.js');
 const {room,user}=parityFixture();const model=gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false,selectedIds:[]});
 for(const width of [320,360,393]){const layout=layoutWebScreen(model,{width,height:568,top:0,bottom:0}),buttons=layout.nodes.filter(n=>n.badge==='utility');assert.equal(buttons.length,5);assert.equal(new Set(buttons.map(n=>n.y)).size,1);for(const b of buttons)assert.ok(b.width>=50);const chat=layout.nodes.find(n=>n.id==='chat')!;const overview=layout.nodes.find(n=>n.id==='mission-overview-heading')!;assert.ok(chat&&chat.badge!=='table-toolbar');assert.equal(chat.y,overview.y);assert.ok(chat.x>=overview.x+overview.width);}
});

test('waiting rooms use the web four-column layout and center incomplete final rows',()=>{
 const viewport={width:390,height:844,top:0,bottom:0};
 for(const count of [5,6,7,8,9,10,11,12]){
 const {room,user}=parityFixture('lobby',count),nodes=layoutWebScreen(lobbyScreen({...room,game:undefined},user),viewport).nodes,seats=nodes.filter(n=>n.kind==='seat'),columns=count>=7?4:3;
 assert.equal(seats.filter(n=>n.y===seats[0]!.y).length,columns);
 const last=seats.filter(n=>n.y===seats.at(-1)!.y);assert.ok(Math.abs((last[0]!.x+last.at(-1)!.x+last.at(-1)!.width)/2-viewport.width/2)<.01);
 if(count>=9)assert.ok(seats[4]!.y-seats[0]!.y>=74);
 }
});


test('compact results place all revealed players before rematch without repeating verdicts',async()=>{
 const {gameScreen}=await import('../src/screens/game.js');
 const {room,user}=parityFixture('result',6),model=gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false});
 for(const width of [320,390]){const nodes=layoutWebScreen(model,{width,height:width===320?568:844,top:0,bottom:0}).nodes;
  const hero=nodes.find(n=>n.id==='result-hero')!,seats=nodes.filter(n=>n.kind==='seat'),replay=nodes.find(n=>n.id==='openReplay')!;
  assert.ok(hero.height<=64);assert.ok(seats.every(n=>n.roleText));assert.ok(seats.every(n=>n.y+n.height<=replay.y));
  assert.equal(nodes.find(n=>n.id==='treasures')!.disabled,true);assert.ok(!nodes.some(n=>n.id==='result-summary'));
 }
});

test('home sound control is muted only when both music and effects are off',()=>{
 for(const [music,effects,label] of [
  [false,false,'已静音'],
  [true,false,'声音已开'],
  [false,true,'声音已开'],
  [true,true,'声音已开'],
 ] as const){
  const model=entryScreen({id:'u',nickname:'行者',playerCode:'123456'});
  model.web!.soundPreferences={music,effects};
  const sound=layoutWebScreen(model,{width:390,height:844,top:88,bottom:34}).nodes.find(n=>n.id==='sound')!;
  assert.equal(sound.text,label,`music=${music}, effects=${effects}`);
 }
});
