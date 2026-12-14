import type { BrawlPeekedRole, BrawlPlayerState, BrawlSecretState, Player } from '@avalon/contracts';
import { BRAWL_ROLE_REGISTRY, BRAWL_SKILL_PROBS } from './brawl-registry.js';

type Random = () => number;
type Letter = NonNullable<BrawlSecretState['letters']>[number];
const pick = <T>(items: T[], rng: Random) => items[Math.floor(rng() * items.length)];
const supreme = new Set(['rulai_fozu','yuhuang_dadi','guanyin_pusa','taishang_laojun','wangmu_niangniang','zhenyuan_daxian','puti_zhushi']);

function category(id: string) {
  if (['bai_gujing','jinjiao_dawang','yutu_jing','baiyan_mojun'].includes(id)) return '任务干扰';
  if (['huangfeng_guai','tieshan_gongzhu','laoshu_jing','huangmei_laoguai'].includes(id)) return '情报';
  if (['niu_mowang','yinjiao_dawang'].includes(id)) return '表决';
  return '组队或终局';
}

// A sole non-core slot would reveal the entire roster. Never leak its ID through a category clue.
export function erlangClue(players: BrawlPlayerState[], rng: Random): BrawlPeekedRole | undefined {
  const reds = players.filter(p => p.camp === 'red');
  const pool = reds.filter(p => !['hong_haier','liuer_mihou'].includes(p.roleId)
    && (players.length < 9 || p.roleId !== 'huangmei_laoguai'));
  if (pool.length > 1) {
    const { roleId } = pick(pool, rng);
    return { roleId, roleName: BRAWL_ROLE_REGISTRY[roleId].name, camp: 'red' };
  }
  const id = pool[0]?.roleId ?? pick(reds.filter(p => p.bonusRoleId), rng)?.bonusRoleId;
  if (id) return { roleId: 'skill_category', roleName: (pool.length ? '浮动妖魔' : '妖方副法宝') + ' · ' + category(id), camp: 'red' };
}

export function windClue(players: BrawlPlayerState[], rng: Random) {
  const pool = players.filter(p => p.camp === 'blue' && !['sun_wukong','tang_seng'].includes(p.roleId)
    && (players.length < 9 || p.roleId !== 'guanyin_pusa'));
  // Do not name the entire non-core blue lineup when there is a single flex seat.
  if (pool.length <= 1) {
    const id=pool[0]?.roleId ?? pick(players.filter(p=>p.camp==='blue' && p.bonusRoleId),rng)?.bonusRoleId;
    if (!id) return '🍃 本局没有额外仙位。';
    const group = ['guanyin_pusa','puti_zhushi','erlang_shen','li_tianwang'].includes(id) ? '情报'
      : ['yuhuang_dadi','wangmu_niangniang','taishang_laojun'].includes(id) ? '救援或拦截'
      : '组队或表决';
    return '🍃 ' + (pool.length ? '浮动仙位' : '仙方副法宝') + ' · ' + group;
  }
  const hasSupreme = pool.some(p => supreme.has(p.roleId));
  const bonus = rng() < BRAWL_SKILL_PROBS.TIESHAN_BONUS_ROLE;
  return '🍃 除必出角色外，蓝方' + (hasSupreme ? '还有至尊大能。' : '没有至尊大能。')
    + (bonus ? '探得其中一位为【' + BRAWL_ROLE_REGISTRY[pick(pool, rng).roleId].name + '】。' : '');
}

export function sendLetter(
  secrets: BrawlSecretState, players: Player[], states: Record<string, BrawlPlayerState>,
  rng: Random, suspect?: Player,
) {
  const recipient = pick(players.filter(p => states[p.id]?.camp === 'blue'
    && states[p.id].roleId !== 'sun_wukong' && p.id !== suspect?.id), rng);
  if (!recipient) return;
  const first = suspect ?? pick(players.filter(p => states[p.id]?.camp === 'red'), rng);
  if (!first) return;
  // Huangmei frames the chosen seat alongside an innocent player. A chosen red may make the claim true.
  const other = pick(players.filter(p => p !== first && p !== recipient
    && (!suspect || states[p.id]?.camp === 'blue')), rng);
  if (!other) return;
  const letter: Letter = {
    author: suspect ? 'huangmei' : 'puti', recipient: recipient.id,
    seats: first.seat < other.seat ? [first.seat, other.seat] : [other.seat, first.seat],
  };
  (secrets.letters ??= []).push(letter);
  return { recipient, text: letterText(letter) };
}

export function letterText({seats}: Letter) {
  return '🔮 密信 · ' + seats[0] + '号与' + seats[1] + '号中，至少一人属妖。';
}
