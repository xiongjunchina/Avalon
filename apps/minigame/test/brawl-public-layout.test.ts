import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { defaultSettings, normalizeBrawlSettings, type RoomView } from '@avalon/contracts';
import { BRAWL_ROLE_REGISTRY, createGame, projectGame, transition } from '@avalon/game-core';
import { entryScreen } from '../src/screens/entry.js';
import { gameScreen } from '../src/screens/game.js';
import * as guide from '../src/screens/guide.js';
import { createArtwork } from '../src/ui/assets.js';
import { layoutWebScreen } from '../src/ui/web-layout.js';
import type { WxImage, WxRuntime } from '../src/platform/wechat.js';

function fixture(count = 11, mission = 5) {
  const players = Array.from({ length: count }, (_, i) => ({ id: 'p' + i, nickname: '仙友' + (i + 1), seat: i + 1 }));
  const settings = normalizeBrawlSettings({ ...defaultSettings, brawlModeEnabled: true, playerCount: count });
  const state = createGame('brawl-layout', players, settings, values => [...values], { randomBelow: () => 0n });
  state.phase = 'proposing'; state.mission = mission; state.captainIndex = 0;
  const user = players[0]!;
  const room = (): RoomView => ({ id: 'room', code: '123456', version: 7, hostId: user.id, phase: 'playing', acceptingNewMembers: false, settings, members: players.map(p => ({ ...p, ready: true, online: true })), game: projectGame(state, user.id) });
  return { state, user, room };
}

test('home exposes both gameplay modes without moving the existing room controls offscreen', () => {
  for (const width of [320, 393, 430]) {
    const model = entryScreen({ id: 'me', nickname: '行者' });
    model.web!.settings = { ...defaultSettings, brawlModeEnabled: true };
    const { nodes } = layoutWebScreen(model, { width, height: 760, top: 24, bottom: 24 });
    const modes = nodes.filter(n => n.id.startsWith('gameMode:'));
    assert.equal(modes.length, 2);
    assert.equal(modes.find(n => n.id === 'gameMode:brawl')?.selected, true);
    assert.ok(modes.every(n => n.x >= 0 && n.x + n.width <= width && n.height >= 30));
    assert.ok(nodes.find(n => n.id === 'create')!.y + nodes.find(n => n.id === 'create')!.height <= 736);
  }
});

test('brawl public table uses expanded team limits and keeps skill entry available', () => {
  const { state, user, room } = fixture();
  state.brawl!.extraSeatLimit = 1;
  const r = room();
  const model = gameScreen(r, user, { privateRoleVisible: false, ballotVisible: false, selectedIds: r.game!.players.slice(0, 7).map(p => p.id) });
  const { nodes } = layoutWebScreen(model, { width: 393, height: 844, top: 24, bottom: 24 });
  assert.match(nodes.find(n => n.id === 'current-round')!.text, /6[–—~-]7|7 人/);
  assert.equal(nodes.find(n => n.id === 'propose')?.disabled, false);
  assert.equal(nodes.find(n => n.id === 'treasures')?.disabled, false);
  assert.doesNotMatch(nodes.find(n => n.id === 'score')!.text, /流局.*\/5/);
  const partial=gameScreen(r,user,{privateRoleVisible:false,ballotVisible:false,selectedIds:r.game!.players.slice(0,6).map(p=>p.id)});
  assert.equal(layoutWebScreen(partial,{width:393,height:844,top:24,bottom:24}).nodes.find(n=>n.id==='propose')?.disabled,false,'Longma permits but does not require the extra seat');
});

test('brawl public prompts and wager control become real layout nodes and remain scroll reachable', () => {
  const { user, room } = fixture(9, 2);
  const model = gameScreen(room(), user, { privateRoleVisible: false, ballotVisible: false });
  model.rows.push({ id: 'brawl-public:ordeal', text: '当前奇劫：无私队长，本轮队长不得出征' }, { id: 'brawl-private-prompt', text: '有待处理的私密信息，点击真身查看' }, { id: 'brawl:wager:toggle', text: '立军令状 · 本轮亲征' });
  for (const width of [320, 393, 430]) {
    const viewport = { width, height: 700, top: 24, bottom: 24 };
    const initial = layoutWebScreen(model, viewport);
    for (const id of ['brawl-public:ordeal', 'brawl-private-prompt', 'brawl:wager:toggle']) {
      const n = initial.nodes.find(n => n.id === id);
      assert.ok(n, id + ' must be rendered');
      assert.ok(n.x >= 0 && n.x + n.width <= width, id);
      assert.ok(n.y + n.height <= viewport.height - viewport.bottom + initial.maxScroll, id + ' scroll range');
    }
    assert.equal(initial.nodes.find(n => n.id === 'brawl:wager:toggle')!.kind, 'button');
    assert.equal(initial.nodes.find(n => n.id === 'brawl-private-prompt')!.kind, 'button');
  }
});

test('discussion can start voting with a valid locked team after a later extra seat effect',()=>{
  const {state,user,room}=fixture(9,2),base=4;
  state.phase='discussion';state.rounds=[{number:1,mission:2,captainId:user.id,team:state.players.slice(0,base).map(p=>p.id),direction:'clockwise'}];
  state.brawl!.extraSeatLimit=1;
  state.brawl!.ordeals={enabled:true,deck:[],currentOrdealId:'celestial_swap',lastSwap:{roundNumber:1,mission:2,removedId:'p6',removedSeat:7,removedNickname:'仙友7',addedId:'p0',addedSeat:1,addedNickname:'仙友1'}};
  const next=transition(state,user.id,{type:'startTeamVote',payload:{}} as import('@avalon/contracts').Command,state.players.map(p=>p.id));
  assert.equal(next.phase,'team_vote');
  const model=gameScreen(room(),user,{privateRoleVisible:false,ballotVisible:false});
  const {nodes}=layoutWebScreen(model,{width:393,height:844,top:24,bottom:24});
  assert.equal(nodes.find(n=>n.id==='startTeamVote')?.disabled,false,'Canvas should allow the same valid lock-in as the shared engine');
});

test('nine player brawl score uses its actual five blue and four red configuration',()=>{
  const {user,room}=fixture(9,1),model=gameScreen(room(),user,{privateRoleVisible:false,ballotVisible:false});
  const score=layoutWebScreen(model,{width:393,height:844,top:24,bottom:24}).nodes.find(n=>n.id==='score')!;
  assert.match(score.text,/仙5 妖4/);
});

test('ended brawl table shows the actual revealed role and portrait', () => {
  const { state, user, room } = fixture(9, 3);
  state.phase = 'finished'; state.result = { winner: 'blue', reason: 'merlin_survived' };
  const roleId = state.brawlRoles![user.id]!;
  const role = BRAWL_ROLE_REGISTRY[roleId]!;
  const model = gameScreen(room(), user, { privateRoleVisible: false, ballotVisible: false });
  const { nodes } = layoutWebScreen(model, { width: 393, height: 844, top: 0, bottom: 0 });
  assert.match(nodes.find(n => n.id === 'result-hero')!.detail!, new RegExp(role.name));
  assert.equal(nodes.find(n => n.id === 'player:' + user.id)!.image, 'roles/' + role.artPrefix + '-160.webp');
});

test('brawl guide lists all 30 roles and explains forced departure rather than classic rejection defeat', () => {
  const model = guide.guideScreen(undefined, 'rules', false, false, 0, true);
  const rules = layoutWebScreen(model, { width: 393, height: 844, top: 24, bottom: 24 });
  assert.match(JSON.stringify(rules.nodes), /两流必发/);
  assert.doesNotMatch(JSON.stringify(rules.nodes), /让流局次数达到五次/);
  const gallery = guide.guideScreen(undefined, 'roles', false, false, 0, true);
  const nodes = layoutWebScreen(gallery, { width: 393, height: 844, top: 24, bottom: 24 }).nodes;
  assert.equal(nodes.filter(n => n.id.startsWith('guide-role:')).length, 30);
  for (const role of Object.values(BRAWL_ROLE_REGISTRY)) {
    const detail = guide.guideScreen('brawl:' + role.id, 'roles', false, false, 0, true);
    const layout = layoutWebScreen(detail, { width: 320, height: 568, top: 24, bottom: 24 });
    assert.match(JSON.stringify(layout.nodes), new RegExp(role.skill.skillName));
    assert.ok(layout.nodes.some(n => n.image === 'roles/' + role.artPrefix + '-160.webp'));
  }
});

test('every brawl portrait has a small packaged JPEG', async () => {
  let addedBytes = 0;
  for (const role of Object.values(BRAWL_ROLE_REGISTRY)) {
    const path = 'apps/minigame/assets/compatible/roles/' + role.artPrefix + '-160.jpg';
    const bytes = await readFile(path);
    assert.deepEqual([...bytes.subarray(0, 3)], [255, 216, 255], path);
    if (role.artPrefix.startsWith('brawl-')) addedBytes += (await stat(path)).size;
  }
  assert.ok(addedBytes < 250_000, 'new portraits should remain compact');
});

test('new brawl artwork requests remote 640px webp while falling back instantly to local preview', () => {
  const images: WxImage[] = []; let subpackages = 0;
  const runtime = { loadSubpackage: () => { subpackages++; }, createImage: () => { const image = { width: 160, height: 160, src: '', onload: null, onerror: null } as WxImage; images.push(image); return image; } } as unknown as WxRuntime;
  const artwork = createArtwork(runtime, () => {}, 'https://offline.invalid/avalon');
  artwork.get('roles/brawl-erlang-640.webp');
  const srcs = images.map(i => i.src);
  assert.ok(srcs.includes('https://offline.invalid/avalon/art/roles/brawl-erlang-640.webp'));
  const local = images.find(i => i.src === 'art/roles/brawl-erlang-160.jpg');
  assert.ok(local);
  local.onload?.();
  assert.equal(artwork.get('roles/brawl-erlang-160.webp'), local);
  assert.equal(subpackages, 0);
});
