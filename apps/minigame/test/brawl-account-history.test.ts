import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultBrawlSettings, type Replay, type Score, type Statistics } from '@avalon/contracts';
import { PlayerPanel } from '../src/screens/player-panel.js';
import { PlayerExtras } from '../src/screens/player-extras.js';
import { replayScreen } from '../src/screens/replay.js';
import { layoutDocument } from '../src/ui/web-document-layout.js';

const replay: Replay = {
  id: 'synthetic-guanyin-history', startedAt: '2026-12-09T14:00:00Z', endedAt: '2026-12-09T14:34:00Z', rulesetVersion: 'v2', playerCount: 10,
  self: { nickname: '老X', seat: 7, role: 'loyal', team: 'blue', brawlRoleId: 'guanyin_pusa', brawlRoleName: '观音菩萨' },
  result: { winner: 'blue', reason: 'merlin_survived' }, favorite: false, settings: defaultBrawlSettings,
  players: [{ id: 'synthetic-self', nickname: '老X', seat: 7 }], roles: { 'synthetic-self': 'loyal' }, brawlRoles: { 'synthetic-self': 'guanyin_pusa' },
  rounds: [], inspections: [], earlyWindows: [],
};

test('mini-game history rows and replay rows use the recorded brawl role, including Canvas history text', async () => {
  const api = { request: async () => ({ games: [replay], nextCursor: null }) } as any;
  const panel = new PlayerPanel(new PlayerExtras(api), { id: 'synthetic-self', nickname: '老X' });
  await panel.open('history');
  const model = panel.model();
  assert.match(model.rows.find(row => row.id === `game:${replay.id}`)!.text, /观音菩萨/);
  assert.match(replayScreen(replay, 'back').rows.find(row => row.id === 'replay:player:synthetic-self')!.text, /观音菩萨/);
  for (const width of [393, 1280]) {
    const nodes = layoutDocument(model, { width, height: 844, top: 88, bottom: 34 }).nodes;
    assert.match(nodes.find(node => node.id === `history-role:${replay.id}`)!.text, /观音菩萨/);
  }
});

test('mini-game role statistics retain actual brawl role names and artwork in rows and Canvas', async () => {
  const empty = (): Score => ({ completed: 0, wins: 0, losses: 0, aborted: 0, winRate: null });
  const score = { ...empty(), completed: 1, wins: 1, winRate: 1 };
  const byRole = Object.fromEntries(['merlin', 'percival', 'guinevere', 'loyal', 'morgana', 'assassin', 'mordred', 'oberon', 'minion'].map(role => [role, empty()])) as Statistics['byRole'];
  const stats: Statistics = { ...score, byRole, byBrawlRole: { guanyin_pusa: score }, byTeam: { blue: score, red: empty() } };
  const panel = new PlayerPanel(new PlayerExtras({ request: async () => stats } as any), { id: 'synthetic-self', nickname: '老X' });
  await panel.open('stats');
  const model = panel.model();
  assert.match(model.rows.find(row => row.id === 'brawlRole:guanyin_pusa')!.text, /观音菩萨/);
  const nodes = layoutDocument(model, { width: 393, height: 844, top: 88, bottom: 34 }).nodes;
  assert.ok(nodes.some(node => node.text === '乱斗角色战绩'));
  assert.ok(nodes.some(node => node.image === 'roles/brawl-guanyin-160.webp'));
});

test('opening brawl history details loads only that replay, reuses it, and distinguishes legacy skill sources', async () => {
  const legacy = {
    ...replay, players:[...replay.players,{id:'opponent',seat:1,nickname:'老熊'}],
    brawlRoles:{...replay.brawlRoles,opponent:'hong_haier'},brawlBonusRoles:{opponent:'zhizhu_jing'},
  };
  const classic = {...replay,id:'other', self:{...replay.self,brawlRoleId:undefined,brawlRoleName:undefined}};
  const calls:string[]=[];
  const api = { request: async (url:string) => {
    calls.push(url);
    return url.endsWith('/replay') ? legacy : {games:[replay,classic],nextCursor:null};
  } } as any;
  const panel = new PlayerPanel(new PlayerExtras(api), { id: 'synthetic-self', nickname: '老X' });
  const select=(id:string)=>panel.handle(id,async()=>undefined);
  await panel.open('history');
  await select('details:other');
  assert.equal(calls.length,1);
  await select('details:'+replay.id);
  assert.equal(calls[1],'/games/'+replay.id+'/replay');
  for (const prefix of ['history:'+replay.id,'replay']) {
    if(prefix==='replay')await select('game:'+replay.id);
    assert.equal(calls.length,2);
    for(const width of [320,393,1280]){
      const nodes=layoutDocument(panel.model(),{width,height:844,top:88,bottom:34}).nodes;
      assert.equal(nodes.find(n=>n.id===prefix+'-skills:synthetic-self')?.text,'本命技能：净瓶甘露');
      const skill=nodes.find(n=>n.id===prefix+'-skills:opponent')!;
      assert.match(skill.text,/本命技能：.+\n旧局副法宝：盘丝结茧（源自蜘蛛精）/);
      assert.ok(skill.lines?.some(line=>line.includes('（源自蜘蛛精）')));
      assert.ok(skill.y+skill.height<nodes.find(n=>n.id===prefix+'-divider:opponent')!.y);
    }
  }
});
