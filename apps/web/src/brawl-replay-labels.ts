import type { BrawlReplayAction } from '@avalon/contracts';
import { BRAWL_ROLE_REGISTRY } from '@avalon/game-core';

/** Older games may have granted a second skill. Never infer a grant from room size. */
export function brawlReplaySkills(roleId?: string, bonusRoleId?: string): string[] {
  const role = roleId && BRAWL_ROLE_REGISTRY[roleId];
  const bonus = bonusRoleId && BRAWL_ROLE_REGISTRY[bonusRoleId];
  const lines: string[] = [];
  if (role) lines.push(`本命技能：${role.skill.skillName}`);
  if (bonus) lines.push(`旧局副法宝：${bonus.skill.skillName}（源自${bonus.name}）`);
  return lines;
}

/** Legacy casts stored the skill source as roleId. Keep the recorded skill and actor distinct. */
export function brawlActionLabel(action: BrawlReplayAction, actualRoleId?: string, bonusRoleId?: string) {
  const actor = actualRoleId && BRAWL_ROLE_REGISTRY[actualRoleId];
  if (actor && bonusRoleId && action.roleId === bonusRoleId && actualRoleId !== bonusRoleId) {
    return { roleName: actor.name, skillName: `${action.skillName}（源自${action.roleName}）` };
  }
  return { roleName: action.roleName, skillName: action.skillName };
}
