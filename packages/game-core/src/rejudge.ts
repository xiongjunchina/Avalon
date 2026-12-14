import { BRAWL_MISSION_SIZES, MISSION_SIZES } from './brawl-types.js';

// Fictional training positions, deliberately independent of rooms, accounts and replay storage.
const cases = [
  {
    name: '谁改了口', count: 5, mission: 2, mode: '经典',
    prompt: '首难 1、2 号出征，任务成功。3 号投了反对票，现在却说自己当时赞成。你会带谁？',
    clue: '你是 1 号取经护法。你首难出了成功牌。',
    original: [1, 2, 3], vote: true,
    record: '3 票赞成，2 票反对。1、2 号出成功牌，3 号出失败牌，任务失败。',
    explain: '3 号的说法与公开投票矛盾，值得追问。但投过反对票并不能证明身份，首难成功也无法证明两人都是蓝方。',
  },
  {
    name: '领队的代价', count: 6, mission: 2, mode: '乱斗',
    prompt: '首难 1、4 号出征，出现 1 张失败牌。2 号领队要立军令状，必须亲征。你支持哪支队伍？',
    clue: '你是蓝方 1 号，首难出了成功牌。战报可能受法宝影响。',
    captain: 2, original: [1, 2, 4], vote: false,
    record: '4 票赞成，2 票反对。1、2 号出成功牌，4 号出失败牌，任务失败。2 号下一难禁上车。',
    explain: '军令状成功能换来一次私密查验，但失败会让领队失去下一难的出征资格。4 号的风险值得再核实。',
  },
  {
    name: '疑云与救援', count: 6, mission: 2, mode: '乱斗',
    prompt: '首难 1、2 号出征成功。5 号主动请缨，声称自己有办法救场。你愿意让谁同行？',
    clue: '你是 1 号玉皇大帝，已决定使用天尊玉旨。若只有 1 败，有六成机会救回。',
    original: [1, 2, 5], vote: true,
    record: '4 票赞成，2 票反对。1、2 号出成功牌，5 号出失败牌。玉旨救回了这 1 败，任务成功。',
    explain: '白骨精也发动了画皮离间。先结算救援，再决定是否修改战报。这次已成功，战报仍为 0 败。换一局，救援可能落空。',
  },
] as const;

export interface DrillState {
  index: number;
  team: number[];
  approve?: boolean;
  submitted: boolean;
}
function position(index: number): DrillState {
  const c=cases[index]!;
  return {index,team:'captain' in c ? [c.captain] : [],submitted:false};
}
export function startDrill(): DrillState { return position(0); }

function teamSize(c: typeof cases[number]) {
  return (c.mode === '乱斗' ? BRAWL_MISSION_SIZES : MISSION_SIZES)[c.count]![c.mission - 1]!;
}
const vote = (approved: boolean) => approved ? '赞成' : '反对';

export function drillView(s: DrillState) {
  const c = cases[s.index]!;
  const size = teamSize(c);
  const locked = 'captain' in c ? c.captain : undefined;
  const same = c.original.every(n => s.team.includes(n));
  const list = (seats:readonly number[]) => seats.join('、') + ' 号';
  return {
    title: (s.index + 1) + ' / ' + cases.length + '　' + c.name,
    meta: c.mode + ' · ' + c.count + ' 人局 · 第 ' + c.mission + ' 难',
    prompt: c.prompt, clue: c.clue,
    seats: Array.from({length:c.count}, (_,i) => {
      const n = i+1, selected = s.team.includes(n);
      return { id: 'drill:seat:'+n, label: n===locked?'队长 '+n:n===1?'我 · 1':n+'号', selected,
        disabled: n===locked || (!selected && s.team.length===size) };
    }),
    progress: '选出征队员　'+s.team.length+' / '+size,
    votes: [true,false].map(v=>({id:'drill:vote:'+v,label:vote(v),selected:s.approve===v})),
    ready: s.team.length === size && s.approve !== undefined,
    reveal: s.submitted ? [
      '你的选择　'+list(s.team)+' · '+vote(s.approve!),
      '原局队伍　'+list(c.original)+' · 1 号投了'+vote(c.vote)+'票',
      c.record, c.explain,
      same ? (s.approve === c.vote ? '你与原局的选择一致。' : '你的投票与原局不同，以上仅展示原局经过。')
        : '你更换了队员。未出征者的牌未知，无法判定新队伍的输赢。',
    ] : undefined,
    nextLabel: s.index + 1 === cases.length ? '从头再练' : '下一题',
  };
}

export function chooseDrill(s: DrillState, id: string): DrillState {
  if (s.submitted) {
    if (id==='drill:next') {
      const index = (s.index + 1) % cases.length;
      return position(index);
    }
    if (id==='drill:retry') return {...s, approve:undefined, submitted:false};
    return s;
  }
  const view = drillView(s);
  if (id==='drill:submit' && view.ready) return {...s,submitted:true};
  if (view.votes.some(v=>v.id===id)) return {...s,approve:id==='drill:vote:true'};
  const index = view.seats.findIndex(v=>v.id===id && !v.disabled);
  if (index<0) return s;
  const n = index+1;
  return {...s,team:s.team.includes(n)?s.team.filter(p=>p!==n):[...s.team,n].sort((a,b)=>a-b)};
}

// Keep the small decision board proportional in both native Canvas and the browser.
export function drillSeatPosition(index: number, count: number) {
  const angle = index * 2 * Math.PI / count - Math.PI/2;
  return {x:50 + 37*Math.cos(angle), y:50 + 36*Math.sin(angle)};
}
