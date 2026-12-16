import type { GameView } from '@avalon/contracts';
import { ROLE_CONFIG } from '@avalon/game-core';
import { treasureRestriction } from './treasure-access';

export function identityKnowledge(self: NonNullable<GameView['self']>, count: number) {
  const candidates = self.merlinCandidates.length ? self.merlinCandidates
    : self.guinevereCandidates?.length ? self.guinevereCandidates
    : self.guardianClue?.targetIds?.length ? self.guardianClue.targetIds
    : self.evilIds;
  const title = self.merlinCandidates.length ? '两位大圣 · 真假待辨'
    : self.guinevereCandidates?.length ? '两道天机 · 尚待查证'
    : self.guardianClue ? self.guardianClue.title
    : self.role === 'merlin' ? '你火眼金睛识破的群妖' : self.evilIds.length ? '与你相认的同伙群妖' : '取经漫漫 · 静观其变';
  const description = self.merlinCandidates.length ? '一位是真大圣孙悟空，一位是假大圣六耳猕猴，无法分辨对应身份。'
    : self.guinevereCandidates?.length ? '一位是假扮佛祖的黄眉老怪，一位是取经正果同伴，无法分辨对应身份。'
    : self.guardianClue ? self.guardianClue.description
    : self.role === 'merlin' ? (ROLE_CONFIG[count]?.includes('mordred') ? '本局含黄眉老怪（假扮如来设小雷音寺），他不在你的火眼金睛视野中；所见成员仅知阵营，不知角色。' : '以上是本局全部群妖成员，仅知阵营，不知具体角色。')
    : self.evilIds.length ? (ROLE_CONFIG[count]?.includes('oberon') ? '本局牛魔王独霸一方不参与相认；同伙仅知阵营，不知角色。' : '以上是与你相认的群妖同伙，仅知阵营，不知具体角色。')
    : '没有其他初始身份线索，请从发言与取经战况中判断。';

  return { candidates, title, description };
}

/** Only the activating guardian receives activatedBy. Never infer a seat from used alone. */
export function guardianSealReceipt(activatedBy?: string, viewerId?: string) {
  return activatedBy && activatedBy === viewerId
    ? { title: '【佛印已传达】', summary: '紧箍信物（你已亮明）', body: '你已向唐三藏亮明护法真身。', hint: '唐三藏已私下获知你的座次。' }
    : { title: '【信物已使用】', summary: '紧箍信物（本局已使用）', body: '本局紧箍信物已使用。', hint: '所有护法每局共用一次。' };
}

/** Saved games can have different Guanyin treasures. Use only the private capability sent by the engine. */
export function guanyinTreasureSummary(treasures: NonNullable<GameView['self']>['treasures']) {
  const {bambooLots: lots, savingHair: hair, guanyinMirror: mirror} = treasures ?? {};
  if (lots) return lots.used ? '紫竹灵签（已使用）'
    : lots.available ? '紫竹灵签（可随机更换队长）' : '紫竹灵签（第2难起点将或论道时可用）';
  if (hair) return hair.used ? (hair.armed ? '救命毫毛（本轮已祭起）' : '救命毫毛（已使用）')
    : hair.available ? '✨ 可祭起庇护本轮出征车队！' : '救命毫毛（发车后可用）';
  if (mirror) return mirror.used ? '慈航照妖镜（已照耀）'
    : mirror.available ? '✨ 正在审视车队（5秒专属期）！' : '慈航照妖镜（发车表决后开启）';
  return '本局暂无可用法宝';
}

export function identityTreasure(self: NonNullable<GameView['self']>, count: number, treasuresEnabled: boolean, game?: GameView, userId?: string) {
  const restriction = treasureRestriction(self);
  if (restriction) return { enabled: false, description: restriction.reason };
  const is8Plus = count >= 8;
  const isTreasureModeActive = Boolean(treasuresEnabled && is8Plus && self.treasures?.enabled);
  const canClickTreasure = isTreasureModeActive || self.role === 'assassin';

  let treasureSub = '';
  if (!isTreasureModeActive) {
    if (self.role === 'assassin') {
      if (game?.phase === 'assassination') {
        treasureSub = '🔥 终局刺杀 · 点击祭出火尖枪！';
      } else if (self.canDecideEarly) {
        treasureSub = '🗡️ 提前刺杀窗口已解锁';
      } else {
        treasureSub = '火尖枪（刺客专属神兵）';
      }
    } else {
      treasureSub = '未开启法宝模式（仅刺客可用神兵）';
    }
  } else {
    if (self.role === 'percival') {
      treasureSub = self.treasures?.tinStaff?.used
        ? '九环锡杖（已显灵）'
        : self.treasures?.tinStaff?.available
          ? '✨ 可私密查验盲区仙友！'
          : '九环锡杖（第2轮任务后解锁）';
    } else if (self.role === 'guinevere') {
      treasureSub = guanyinTreasureSummary(self.treasures);
    } else if (self.role === 'mordred') {
      treasureSub = self.treasures?.humanBag?.used
        ? '后天人种袋（已收人）'
        : self.treasures?.humanBag?.available
          ? '✨ 可禁选1人上车！'
          : '后天人种袋（第3/4轮提名前解锁）';
    } else if (self.role === 'loyal') {
      treasureSub = self.treasures?.jinguSeal?.used
        ? guardianSealReceipt(self.treasures.jinguSeal.activatedBy, userId).summary
        : self.treasures?.jinguSeal?.available
          ? '✨ 绝境信物已激活！'
          : '紧箍信物（好人绝境时激活）';
    } else if (self.role === 'oberon') {
      treasureSub = self.treasures?.bananaFan?.used
        ? '芭蕉神扇（已施法）'
        : self.treasures?.bananaFan?.armed
          ? '🌪️ 聚风待发（通过则吹飞换人）'
          : '芭蕉神扇（点击预设吹飞）';
    } else if (self.role === 'assassin') {
      treasureSub = game?.phase === 'assassination'
        ? '🔥 终局刺杀 · 祭出火尖枪！'
        : '火尖枪（刺客专属神兵）';
    } else if (self.role === 'merlin') {
      treasureSub = '齐天大圣 · 无为而治（大隐潜行）';
    } else if (self.role === 'morgana') {
      treasureSub = '假美猴王 · 随心机变';
    } else {
      treasureSub = '混世妖仙 · 待机而动';
    }
  }

  return { enabled: canClickTreasure, description: treasureSub };
}
