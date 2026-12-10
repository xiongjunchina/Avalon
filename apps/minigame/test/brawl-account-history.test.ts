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
