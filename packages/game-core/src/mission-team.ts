import type { Command, GameView } from '@avalon/contracts';
import { captain, teamSizeRange, type GameState } from './brawl-types.js';
import { canCaptainStakeWager, collectMissionBannedPlayerIds } from './brawl-ordeals.js';

/** Shared by both clients and local practice. The engine still validates every submitted command. */
export function missionTeamRules(game: GameState | GameView) {
  const { min, max } = teamSizeRange(game);
  const captainId = 'captainId' in game ? game.captainId : captain(game);
  const banned = collectMissionBannedPlayerIds({ ...game.brawl, mission: game.mission, captainId });
  if ('captainId' in game) {
    if (game.humanBagBannedPlayerId) banned.add(game.humanBagBannedPlayerId);
  } else {
    const bag = game.treasuresState?.humanBag;
    if (bag?.activeBannedMission === game.mission && bag.targetId) banned.add(bag.targetId);
  }
  const eligible = (id: string) => !banned.has(id) && game.players.some(player => player.id === id);
  const round = game.phase === 'discussion' ? game.rounds.at(-1) : undefined;
  const locked = Boolean(round && game.brawl?.ordeals?.lastSwap?.roundNumber === round.number);
  // A rejected proposal never obliges the same captain on their next turn.
  const wager = game.brawl?.wager;
  const pledged = round && wager?.activeRoundNumber === round.number
    ? wager.activeCaptainId ?? (round.militaryWager ? round.captainId : undefined) : undefined;
  const requiredId = pledged && eligible(pledged) ? pledged : undefined;
  const valid = (ids: readonly string[]) => ids.length >= min && ids.length <= max
    && new Set(ids).size === ids.length && ids.every(eligible) && (!requiredId || ids.includes(requiredId));
  return { min, max, eligible, requiredId, locked, valid };
}

/** Keep a legal draft, including the choice not to use Longma. Fill missing seats in seat order. */
export function practiceTeamCommands(game: GameState): Pick<Command, 'type' | 'payload'>[] {
  if (game.phase !== 'proposing' && game.phase !== 'discussion') return [];
  const { max, eligible, requiredId, locked, valid } = missionTeamRules(game);
  const round = game.phase === 'discussion' ? game.rounds.at(-1) : undefined;
  const preferred = round?.team ?? game.draftTeam?.playerIds ?? [];
  const direction = round?.direction ?? game.draftTeam?.direction ?? 'clockwise';
  const startVote = { type: 'startTeamVote', payload: {} } as const;
  if (round && valid(preferred)) return [startVote];
  if (locked) return [];
  const playerIds = valid(preferred) ? [...preferred] : [...new Set([
    ...(requiredId ? [requiredId] : []), ...preferred, ...game.players.map(player => player.id),
  ])].filter(eligible).slice(0, max);
  if (!valid(playerIds)) return [];
  if (round) return [{ type: 'updateTeamDraft', payload: { playerIds, direction } }, startVote];
  const militaryWager = playerIds.includes(captain(game)) && canCaptainStakeWager({
    brawlEnabled: Boolean(game.brawl), mission: game.mission, ordeals: game.brawl?.ordeals, wager: game.brawl?.wager,
  });
  return [{ type: 'proposeTeam', payload: { playerIds, direction, ...(militaryWager ? { militaryWager } : {}) } }];
}
