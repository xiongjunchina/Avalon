import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultBrawlSettings, type Replay, type Score, type Statistics } from '@avalon/contracts';
import { HistoryGameCard, ReplayView, StatisticsView } from '../src/AccountPanel.js';

const game: Replay = {
  id: 'synthetic-guanyin-history', startedAt: '2026-12-09T14:00:00Z', endedAt: '2026-12-09T14:34:00Z', rulesetVersion: 'v2', playerCount: 10,
  self: { nickname: '老X', seat: 7, role: 'loyal', team: 'blue', brawlRoleId: 'guanyin_pusa', brawlRoleName: '观音菩萨' },
  result: { winner: 'blue', reason: 'merlin_survived' }, favorite: false, settings: defaultBrawlSettings,
  players: [{ id: 'synthetic-self', nickname: '老X', seat: 7 }], roles: { 'synthetic-self': 'loyal' }, brawlRoles: { 'synthetic-self': 'guanyin_pusa' },
  rounds: [], inspections: [], earlyWindows: [],
};

test('history card and replay summary agree with the recorded brawl roster role and portrait', () => {
  const history = renderToStaticMarkup(createElement(HistoryGameCard, { game, onReplay() {} }));
  const replay = renderToStaticMarkup(createElement(ReplayView, { replay: game }));
  assert.match(history, /观音菩萨/);
  assert.match(replay, /观音菩萨/);
  assert.match(replay, /brawl-guanyin-160.webp/);
  assert.doesNotMatch(history + replay, /取经护法/);
});

test('statistics show recorded brawl role names and portraits apart from classic role statistics', () => {
  const empty = (): Score => ({ completed: 0, wins: 0, losses: 0, aborted: 0, winRate: null });
  const score = { ...empty(), completed: 1, wins: 1, winRate: 1 };
  const byRole = Object.fromEntries(['merlin', 'percival', 'guinevere', 'loyal', 'morgana', 'assassin', 'mordred', 'oberon', 'minion'].map(role => [role, empty()])) as Statistics['byRole'];
  const stats: Statistics = { ...score, byRole, byBrawlRole: { guanyin_pusa: score }, byTeam: { blue: score, red: empty() } };
  const html = renderToStaticMarkup(createElement(StatisticsView, { stats }));
  assert.match(html, /经典角色战绩/);
  assert.match(html, /乱斗角色战绩/);
  assert.match(html, /观音菩萨战绩/);
  assert.match(html, /brawl-guanyin-160.webp/);
});
