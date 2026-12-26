import { reconstructDeal } from '../src/index.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultBrawlSettings, type BrawlSecretState } from '@avalon/contracts';
import { BRAWL_ROLE_REGISTRY, createGame, drawBrawlRoles, isBrawlRoleEligible, projectGame, transition } from '../src/index.js';
import { erlangClue, sendLetter, windClue } from '../src/brawl-intel.js';

const players = Array.from({length:12}, (_,i)=>({ id:'p'+(i+1), seat:i+1, nickname:'仙友'+(i+1) }));
const ids = players.slice(0,10).map(p=>p.id);
function game(n=10, mode:'friends'|'deduction'='friends', wish?:string) {
  return reconstructDeal('fixture', players.slice(0,n), {...defaultBrawlSettings, playerCount:n,
    brawlOrdealsEnabled:false, preferenceMode:mode, rolePreferenceEnabled:true},
    a=>a, {rolePreferences:wish ? {p10:[wish]} : {}}, ()=>0.45);
}

test('deduction assigns camps independently of wishes and still matches within the camp',()=>{
  const none = game(10,'deduction');
  const camp = (g:ReturnType<typeof game>)=>ids.map(id=>g.brawl!.playerStates![id].camp);
  const blue = game(10,'deduction','sun_wukong');
  assert.deepEqual(camp(game(10,'deduction','hong_haier')),camp(none));
  assert.deepEqual(camp(blue),camp(none));
  assert.equal(blue.brawlRoles!.p10,'sun_wukong');
  assert.equal(game(10,'friends','hong_haier').brawlRoles!.p10,'hong_haier');
});
for (const scout of ['laoshu_jing', 'baiyan_mojun']) {
  test(scout + ' sees only a dealt non-mandatory blue role, privately and consistently', () => {
    for (let n = 7; n <= 12; n++) {
      for (const preferenceMode of ['friends', 'deduction'] as const) {
        for (const roll of [0, 0.25, 0.5, 0.999]) {
          const g = reconstructDeal('private-peek', players.slice(0, n), {
            ...defaultBrawlSettings, playerCount: n, brawlOrdealsEnabled: false,
            rolePreferenceEnabled: true, preferenceMode,
          }, a => a, { rolePreferences: { p1: [scout], ['p' + n]: ['guanyin_pusa'] } }, () => roll);
          const pool = g.brawl!.blindBox!.bluePoolRoles;
          assert.equal(g.brawlRoles!.p1, scout);
          assert.equal(pool.includes('guanyin_pusa'), n < 9);
          assert.ok(!pool.includes('sun_wukong') && !pool.includes('tang_seng'));
          const view = projectGame(g, 'p1');
          const clues = view.selfBrawl!.peekedRoles!;
          assert.equal(clues.length, 1);
          const [{ roleId, roleName, camp }] = clues;
          assert.ok(pool.includes(roleId), n + ' seats, unexpected clue: ' + roleId);
          assert.equal(camp, 'blue');
          assert.equal(roleName, BRAWL_ROLE_REGISTRY[roleId].name);
          if (n < 9 && roll === 0) assert.equal(roleId, 'guanyin_pusa');
          assert.deepEqual(projectGame(g, 'p1').selfBrawl!.peekedRoles, clues);
          assert.equal(projectGame(g, 'p' + n).selfBrawl!.peekedRoles, undefined);
          assert.equal(view.brawl?.secrets, undefined);
          assert.equal(view.brawl?.blindBox, undefined);
        }
      }
    }
  });
}

test('both opening scouts get a clue when seated together, a borrowed poison skill grants none', () => {
  const g = reconstructDeal('paired-scouts', players, {
    ...defaultBrawlSettings, playerCount: 12, rolePreferenceEnabled: true,
  }, a => a, { rolePreferences: { p1: ['laoshu_jing'], p2: ['baiyan_mojun'] } }, () => 0);
  for (const id of ['p1', 'p2']) {
    const clue = projectGame(g, id).selfBrawl!.peekedRoles![0];
    assert.ok(g.brawl!.blindBox!.bluePoolRoles.includes(clue.roleId));
  }
  const small = game(5);
  const red = Object.values(small.brawl!.playerStates!).find(p => p.camp === 'red')!;
  red.bonusRoleId = 'baiyan_mojun';
  assert.equal(projectGame(small, red.userId).selfBrawl!.peekedRoles, undefined);
});

test('Huangfeng only names a dealt blue blind-box role, including when cast as a bonus skill', () => {
  for (const n of [5, 8, 9, 12]) {
    const g = reconstructDeal('wind', players.slice(0, n), {
      ...defaultBrawlSettings, playerCount: n, rolePreferenceEnabled: true, brawlOrdealsEnabled: false,
    }, a => a, { rolePreferences: { p1: ['huangfeng_guai'] } }, () => 0);
    g.phase = 'proposing';
    const caster = g.brawl!.playerStates!.p1;
    if (n === 5) caster.bonusRoleId = 'huangfeng_guai';
    else assert.equal(caster.roleId, 'huangfeng_guai');
    const pool = g.brawl!.blindBox!.bluePoolRoles;
    for (const roll of [0, 0.25, 0.999]) {
      const rolls = [0, roll];
      const after = transition(g, 'p1', {
        type: 'brawlCommand', payload: { action: 'useSkill', skillId: 'sanmei_shenfeng' },
      }, g.players.map(p => p.id), undefined, () => rolls.shift() ?? 0);
      const secret = projectGame(after, 'p1').selfBrawl!.huangfengSecret!;
      assert.ok(pool.some(id => secret.includes('【' + BRAWL_ROLE_REGISTRY[id].name + '】')), secret);
      assert.equal(projectGame(after, 'p' + n).selfBrawl!.huangfengSecret, undefined);
    }
  }
});

test('registry draws never substitute a mandatory identity for an empty blind box', () => {
  for (let n = 5; n <= 12; n++) {
    for (const scout of ['laoshu_jing', 'baiyan_mojun']) {
      const { peekedMap, blindBox } = drawBrawlRoles(n, BRAWL_ROLE_REGISTRY, () => 0, { a: ['erlang_shen'], b: [scout] });
      assert.equal(blindBox.bluePoolRoles.includes('erlang_shen'), n >= 7);
      if (n <= 6) assert.equal(peekedMap.erlang_shen, undefined);
      else assert.ok(blindBox.bluePoolRoles.includes(peekedMap[scout][0].roleId));
    }
  }
});

test('ineligible Erlang wishes never affect camps, eligible ranks or protected seats', () => {
  for (const n of [5, 6, 7]) {
    assert.equal(isBrawlRoleEligible('erlang_shen', n), n >= 7);
    for (const preferenceMode of ['friends', 'deduction'] as const) {
      const last = 'p' + n;
      const deal = (rolePreferences: Record<string, string[]>) => reconstructDeal('wishes', players.slice(0, n), {
        ...defaultBrawlSettings, playerCount: n, rolePreferenceEnabled: true, preferenceMode,
      }, a => a, { rolePreferences, blueGuaranteedUserIds: [last] }, () => 0.45);
      if (n <= 6) {
        const g = deal({ p1: ['erlang_shen'], [last]: ['erlang_shen', 'nezha'] });
        assert.deepEqual(g.brawlRoles, deal({ [last]: ['nezha'] }).brawlRoles);
        assert.equal(g.brawl!.secrets!.peekedMap!.erlang_shen, undefined);
        assert.equal(g.brawlRoles![last], 'nezha');
        assert.equal(g.brawl!.playerStates![last].wishRank, 1);
      } else {
        const eligible = deal({ [last]: ['erlang_shen'] });
        assert.equal(eligible.brawlRoles![last], 'erlang_shen');
        assert.equal(projectGame(eligible, last).selfBrawl!.peekedRoles![0].roleId, 'skill_category');
      }
    }
  }
});

test('intel excludes mandatory roles without disclosing a sole flex identity',()=>{
  for (let n=5;n<=10;n++) {
    const g=game(n);
    const states=Object.values(g.brawl!.playerStates!);
    const intel=erlangClue(states,()=>0)!;
    if (n <= 6) assert.equal(intel, undefined);
    else {
      assert.equal(intel.roleId,'skill_category');
      assert.match(intel.roleName,/浮动妖魔/);
    }
    const extra = states.map(p=>p.camp==='blue' && !['sun_wukong','tang_seng',...(n>=9?['guanyin_pusa']:[])].includes(p.roleId)
      ? {...p,roleId:'nezha'} : p);
    if(n===5)assert.equal(windClue(extra,()=>0),'🍃 浮动仙位 · 组队或表决');
    if(n>=9)assert.match(windClue(extra,()=>0),/没有至尊大能.*哪吒/);
  }
});
test('11 and 12 seat intel reveals one of the two non-core reds only',()=>{
  for(const n of [11,12]){
    const states=Object.values(game(n).brawl!.playerStates!);
    const clues=[0,.99].map(value=>erlangClue(states,()=>value)!.roleId);
    assert.equal(new Set(clues).size,2);
    for(const id of clues)assert.ok(!['hong_haier','liuer_mihou','huangmei_laoguai','skill_category'].includes(id));
  }
});
test('both private letters use the same format, only the recipient sees them, sender appears only at end',()=>{
  const g=game();
  const states=g.brawl!.playerStates!;
  const secrets:BrawlSecretState=g.brawl!.secrets!;
  for (const suspect of [undefined,players[7]]) {
    const msg=sendLetter(secrets,g.players,states,()=>0,suspect)!;
    const letter=secrets.letters!.at(-1)!;
    assert.notEqual(states[letter.recipient].roleId,'sun_wukong');
    assert.equal(states[letter.recipient].camp,'blue');
    assert.ok(!letter.seats.includes(msg.recipient.seat));
    assert.match(msg.text,/^🔮 密信 · \d+号与\d+号中，至少一人属妖。$/);
    assert.equal(letter.seats.some(seat=>states['p'+seat].camp==='red'),!suspect);
    if(suspect)assert.ok(letter.seats.includes(suspect.seat));
  }
  g.phase='proposing';
  for(const id of ids){
    const v=projectGame(g,id);
    assert.equal(v.brawl?.secrets,undefined);
    assert.equal(Boolean(v.selfBrawl?.putiDianhuaNotice),secrets.letters?.some(l=>l.recipient===id));
    assert.doesNotMatch(v.selfBrawl?.putiDianhuaNotice??'',/菩提|黄眉/);
  }
});

for(const rescue of ['taoshouActive','yuhuangYuzhiArmed'] as const) {
  test('a cosmetic report never interferes with '+rescue+' while old games keep their old settlement',()=>{
    for(const version of ['brawl-v2','brawl-v3']){
      let g=game();
      g.rulesetVersion=version;
      g.phase='mission';
      g.rounds=[{number:1,mission:1,team:['p1','p5','p6'],captainId:'p1',direction:'clockwise'}];
      g.brawl![rescue]=true;
      g.brawl!.secrets!.baiguLijianArmed=true;
      for(const id of ['p1','p5','p6'])g=transition(g,id,{type:'missionVote',payload:{success:id!=='p1'}},ids,undefined,()=>.45);
      const result=g.rounds[0].result!;
      assert.equal(result.passed,version==='brawl-v3');
      if(version==='brawl-v3'){
        assert.deepEqual(result.settlement,{rawFailures:1,afterSkills:0,effectiveFailures:0,reportedFailures:0});
        const live=projectGame(g,'p5').rounds[0].result!;
        assert.ok(!('settlement' in live) && !('cards' in live));
      }
    }
  });
}
