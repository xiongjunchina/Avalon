import type { FemaleDemon, GameView, LoyalGuardian, Team } from '@avalon/contracts';
import { BRAWL_ROLE_REGISTRY, teamOf } from '@avalon/game-core';
import { formatRoleName, getRoleGalleryItem, roleNames } from './roles.js';

export interface AssassinationResult {
  actor: string;
  verb: '命中' | '误刺';
  target: string;
  targetId: string;
  targetTeam?: Team;
  targetRoleName?: string;
}

/** Use the public reveal, never a player's pending selection or private identity. */
export function assassinationResult(
  game: GameView,
  guardians: Record<string, LoyalGuardian>,
  demons: Record<string, FemaleDemon>,
): AssassinationResult | undefined {
  const { result, revealedRoles } = game;
  if (game.phase !== 'finished' || !result?.targetId) return;
  const hit = result.reason === 'merlin_found' || result.reason === 'early_merlin_found';
  if (!hit && result.reason !== 'merlin_survived' && result.reason !== 'early_merlin_survived') return;

  const target = game.players.find(player => player.id === result.targetId);
  if (!target) return;
  const brawlId = (id: string) => game.revealedBrawlRoles?.[id] ?? game.brawl?.playerStates?.[id]?.roleId;
  // assassinId is only sent while the assassin is choosing a target.
  const actor = game.players.find(p => brawlId(p.id) === 'hong_haier')
    ?? game.players.find(p => revealedRoles?.[p.id] === 'assassin');
  if (actor?.id === target.id) return;
  const id = target.id;
  const brawlRole = BRAWL_ROLE_REGISTRY[brawlId(id) ?? ''];
  const role = revealedRoles?.[id];
  const shortName = brawlRole?.name ?? (role ? getRoleGalleryItem(role, guardians[id], demons[id]).name : '');
  return {
    actor: actor ? `${actor.seat}号${roleNames.assassin}` : roleNames.assassin,
    verb: hit ? '命中' : '误刺',
    target: `${target.seat}号${shortName}`,
    targetId: id,
    targetTeam: brawlRole?.camp ?? (role ? teamOf(role) : undefined),
    targetRoleName: brawlRole?.name ?? (role ? formatRoleName(role, guardians[id], demons[id]) : undefined),
  };
}
