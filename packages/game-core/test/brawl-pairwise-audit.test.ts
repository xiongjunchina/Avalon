import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultBrawlSettings, type Command } from '@avalon/contracts';
import { BRAWL_ROLE_REGISTRY, captain, collectMissionBannedPlayerIds, createGame, missionSizesFor, projectGame, transition, type GameState } from '../src/index.js';
import { createBrawlGameState } from '../src/brawl-engine.js';

const passive = new Set(['sun_wukong', 'tang_seng', 'erlang_shen', 'hong_haier', 'liuer_mihou', 'laoshu_jing']);
const active = Object.values(BRAWL_ROLE_REGISTRY).filter(role => !passive.has(role.id));
const players = Array.from({ length: 12 }, (_, i) => ({ id: `p${i + 1}`, seat: i + 1, nickname: `仙友${i + 1}` }));
const online = players.map(player => player.id);
const act = (game: GameState, actor: string, type: Command['type'], payload: Command['payload'] = {}) => transition(game, actor, { type, payload }, online);

function roster(game: GameState, avoidIds: Set<string> = new Set()): string[] {
  const bans = collectMissionBannedPlayerIds({ ...game.brawl, mission: game.mission, captainId: captain(game) });
  const size = missionSizesFor(12, true)[game.mission - 1] + (game.brawl?.extraSeatLimit ?? 0);
  const eligible = online.filter(id => !bans.has(id));
  const ids = [...eligible.filter(id => !avoidIds.has(id)), ...eligible.filter(id => avoidIds.has(id))].slice(0, size);
  assert.equal(ids.length, size, 'a legally available pair must leave enough eligible seats');
  return ids;
}

function fixture(first: string, second: string): GameState {
  let game = createGame(`pair-${first}-${second}`, players, {
    ...defaultBrawlSettings, playerCount: 12, captainMode: 'seat_order', brawlOrdealsEnabled: false, earlyAssassinationEnabled: false,
  }, values => values, { randomBelow: () => 0n });
  const chosen = [first, second];
  const pool = (camp: 'blue' | 'red', cores: string[], count: number) => [...cores,
    ...chosen.filter(id => BRAWL_ROLE_REGISTRY[id].camp === camp),
    ...active.filter(role => role.camp === camp && !chosen.includes(role.id)).map(role => role.id),
  ].slice(0, count);
  const blue = pool('blue', ['sun_wukong', 'tang_seng'], 7), red = pool('red', ['hong_haier', 'liuer_mihou'], 5);
  const layout = [...blue, ...red];
  assert.equal(new Set(layout).size, 12);
  const states = Object.fromEntries(players.map((player, index) => {
    const roleId = layout[index], role = BRAWL_ROLE_REGISTRY[roleId];
    game.roles[player.id] = roleId === 'sun_wukong' ? 'merlin' : roleId === 'tang_seng' ? 'percival'
      : roleId === 'hong_haier' ? 'assassin' : roleId === 'liuer_mihou' ? 'morgana' : role.camp === 'blue' ? 'loyal' : 'minion';
    return [player.id, { userId: player.id, seat: player.seat, roleId, camp: role.camp, skillUsed: false }];
  }));
  game.brawlRoles = Object.fromEntries(players.map((player, index) => [player.id, layout[index]]));
  game.brawl = createBrawlGameState(states, blue, red);
  for (const id of online) game = act(game, id, 'confirmRole');
  game = act(game, captain(game), 'proposeTeam', { playerIds: roster(game), direction: 'clockwise' });
  game = act(game, captain(game), 'startTeamVote');
  for (const id of online) game = act(game, id, 'teamVote', { approve: true });
  for (const id of game.rounds.at(-1)!.team) game = act(game, id, 'missionVote', { success: true });
  assert.equal(game.mission, 2);
  return game;
}

for (let first = 0; first < active.length; first++) for (let second = first + 1; second < active.length; second++) {
  const pair = [active[first], active[second]];
  test(`pairwise continuation: ${pair[0].id} + ${pair[1].id} at hit/miss probability branches`, () => {
    const originalRandom = Math.random;
    try {
      for (const random of [0.1, 0.9]) {
        Math.random = () => random;
        let game = fixture(pair[0].id, pair[1].id);
        const attempted = new Set<string>();
        const actors = pair.map(role => ({ role, id: game.players.find(player => game.brawlRoles![player.id] === role.id)!.id }));
        const avoidFor = () => new Set(actors.filter(a => a.role.id === 'bai_longma' && !attempted.has(a.id)).map(a => a.id));
        for (let step = 0; game.mission === 2 && step < 80; step++) {
          if (game.phase === 'proposing' && !game.draftTeam) game = act(game, captain(game), 'updateTeamDraft', { playerIds: roster(game, avoidFor()), direction: 'counterclockwise' });
          for (const actor of actors) {
            if (attempted.has(actor.id)) continue;
            const control = projectGame(game, actor.id).selfBrawl?.skillControl;
            if (!control?.canCast) continue;
            const target = control.requiresTarget ? control.targetOptions?.find(option => !option.disabled)?.playerId : undefined;
            if (control.requiresTarget && !target) continue;
            game = act(game, actor.id, 'brawlCommand', { action: 'useSkill', skillId: actor.role.skill.skillId, ...(target ? { targetPlayerId: target } : {}) });
            attempted.add(actor.id);
          }
          const view = projectGame(game);
          assert.equal(view.brawl?.secrets, undefined);
          assert.equal(view.brawl?.playerStates, undefined);
          assert.equal(view.brawl?.replayTimeline, undefined);
          if (game.phase === 'proposing') game = act(game, captain(game), 'proposeTeam', { playerIds: roster(game, avoidFor()), direction: 'counterclockwise' });
          else if (game.phase === 'discussion') game = act(game, captain(game), 'startTeamVote');
          else if (game.phase === 'team_vote') {
            const id = online.find(id => !(id in game.teamVotes));
            assert.ok(id);
            game = act(game, id, 'teamVote', { approve: true });
          } else if (game.phase === 'mission') {
            const id = game.rounds.at(-1)!.team.find(id => !(id in game.missionVotes));
            assert.ok(id);
            game = act(game, id, 'missionVote', { success: true });
          } else assert.fail(`unexpected phase ${game.phase}`);
        }
        assert.equal(game.mission, 3, `pair must leave mission 2 at random=${random}`);
        assert.equal(attempted.size, 2, 'each advertised role must receive its reachable activation opportunity');
        const round = game.rounds.filter(round => round.mission === 2 && round.result).at(-1)!;
        assert.equal(new Set(round.team).size, round.team.length);
        assert.ok(round.result!.successes >= 0 && round.result!.failures >= 0);
        assert.equal(round.result!.successes + round.result!.failures, round.team.length);
      }
    } finally { Math.random = originalRandom; }
  });
}
