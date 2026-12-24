import type { Role } from './index.js';

export const roleDescriptions: Record<Role, { ability: string; visibility: string; tip: string }> = {
  merlin: { ability: '开局能看到除黄眉老怪外的所有红方（不知具体角色）。', visibility: '唐三藏会把你和六耳猕猴一起看到，分不清真假。', tip: '暗中带好人赢，藏好自己别被红孩儿刺中。' },
  percival: { ability: '开局能看到孙悟空和六耳猕猴，但分不清真假；看不到其他红方。', visibility: '别人开局看不到你的身份。', tip: '听发言分辨真大圣，带好人过任务。' },
  guinevere: { ability: '开局能看到一好一坏（一蓝一红），其中红方是黄眉老怪。任务只能出成功牌。', visibility: '别人开局看不到你的身份。', tip: '听发言判断两人里谁是黄眉老怪。' },
  loyal: { ability: '没有额外视野，任务只能出成功牌。（随机分配白龙/猪八戒/沙悟净/金刚法相。）', visibility: '别人开局看不到你的身份。', tip: '看组队和投票找好人，必要时帮孙悟空打掩护。' },
  morgana: { ability: '能看到除牛魔王外的红方队友；在唐三藏眼中与孙悟空一样。任务可出成功或失败。', visibility: '孙悟空能看到你是红方；唐三藏会把你和孙悟空看成候选。', tip: '装成孙悟空误导唐三藏，把红方带上车。' },
  assassin: { ability: '能看到除牛魔王外的红方队友。蓝方赢三次任务后，刺中孙悟空即红方翻盘。', visibility: '孙悟空能看到你是红方；互认红方知道你是队友，不知具体角色。', tip: '留意谁像知道红方名单。开提前刺杀后赢两难就能动手。' },
  mordred: { ability: '能看到除牛魔王外的红方队友；孙悟空看不到你（隐身红方）。任务可出成功或失败。', visibility: '除牛魔王外的红方队友知道你是队友。', tip: '利用孙悟空看不见你的优势伪装好人，混上车破坏任务。' },
  oberon: { ability: '独行红方：能看到所有红方队友，但他们看不到你。任务可出成功或失败。', visibility: '孙悟空能看到你是红方；其他红方队友看不到你。', tip: '暗中帮队友投票保车，别误伤同阵营。' },
  minion: { ability: '能看到除牛魔王外的红方队友（不知具体角色）。任务可出成功或失败。（随机女妖法相。）', visibility: '孙悟空和除牛魔王外的红方队友能看到你是红方。', tip: '争取上车，配合队友破坏任务。' },
};

export const classicNineMinionNote = '9人局女妖精没有专属法宝。';
const heartBellDescription = '【同心铃】（11–12人法宝局，限1次）在1败即失败的任务中，可悄悄给同车且互认的1名队友发「建议护经」或「建议作祟」（不含牛魔王，双方都须未出牌；不露座位，不改出牌）。';

export const roleTreasures: Record<Role, string> = {
  merlin: '无专属法宝。低调带队，别暴露自己。',
  percival: '【九环锡杖】（第2难后，限1次）私查1名盲区玩家阵营（排除自己与真假猴王；验黄眉仍显蓝方）。',
  guinevere: '【紫竹灵签】（第2难起表决前，限1次）随机换1名未当过队长的玩家接任队长（全员当过则排除当前队长）。',
  loyal: '【紧箍信物】（败2难后，护法共用1次）仅唐三藏会看到是谁发动的。',
  morgana: '无专属法宝。靠假扮孙悟空带节奏。',
  assassin: '【火尖枪】终局或提前刺杀时选定目标刺杀真大圣。',
  mordred: '【后天人种袋】（第3/4难提名前，限1次）禁选1名非队长玩家，本难不能上车。',
  oberon: '【芭蕉神扇】（表决通过后，限1次）吹走车上1名指定队员，并随机拉1名场下玩家替补出征。',
  minion: classicNineMinionNote + heartBellDescription,
};

export function classicTreasureDescription(role: Role, playerCount: number): string {
  if (role !== 'minion') return roleTreasures[role];
  return playerCount === 9 ? classicNineMinionNote : heartBellDescription;
}
