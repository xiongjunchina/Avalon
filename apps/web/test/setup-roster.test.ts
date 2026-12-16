import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings} from '@avalon/contracts';
import {classicTreasureDescription} from '../../../packages/contracts/src/role-descriptions.js';
import {brawlOrdealNote,buildSetupRoster} from '../src/setup-roster';

test('classic eleven-player preview keeps public categories, counts and the correct art',()=>{
  const roster=buildSetupRoster({...defaultSettings,playerCount:11,brawlModeEnabled:false});
  assert.deepEqual(roster.blue.items.map(i=>[i.name,i.count]),[['孙悟空',1],['唐三藏',1],['观音菩萨',1],['取经护法',3]]);
  assert.deepEqual(roster.red.items.map(i=>[i.name,i.count]),[['六耳猕猴',1],['红孩儿',1],['黄眉老怪',1],['女妖精',1],['牛魔王',1]]);
  assert.equal(roster.blue.total,6);assert.equal(roster.red.total,5);
  assert.equal(roster.blue.items.find(i=>i.role==='loyal')!.artPrefix,'bailong-loyal');
  assert.equal(roster.red.items.find(i=>i.role==='minion')!.artPrefix,'minion-yutu');
});

test('classic nine-player setup has two guardians and a minion without a treasure',()=>{
  const roster=buildSetupRoster({...defaultSettings,playerCount:9,brawlModeEnabled:false});
  assert.deepEqual(roster.blue.items.map(i=>[i.name,i.count]),[['孙悟空',1],['唐三藏',1],['观音菩萨',1],['取经护法',2]]);
  assert.deepEqual(roster.red.items.map(i=>i.name),['六耳猕猴','红孩儿','黄眉老怪','女妖精']);
  assert.match(roster.note,/9人局的女妖精没有专属法宝/);
  const treasure=classicTreasureDescription('minion',9);
  assert.match(treasure,/没有专属法宝/);
  assert.doesNotMatch(treasure,/同心铃|建议护经/);
  for(const count of [11,12])assert.match(classicTreasureDescription('minion',count),/^【同心铃】/);
});

test('all supported classic counts preserve complete faction totals without random placeholders',()=>{
  const totals=[[3,2],[4,2],[4,3],[5,3],[5,4],[6,4],[6,5],[7,5]];
  for(let n=5;n<=12;n++){
    const roster=buildSetupRoster({...defaultSettings,playerCount:n,brawlModeEnabled:false});
    assert.deepEqual([roster.blue.total,roster.red.total],totals[n-5]);
    for(const group of [roster.blue,roster.red]){
      assert.equal(group.items.reduce((sum,item)=>sum+item.count,0),group.total);
      assert.ok(group.items.every(item=>item.role&&!item.pending&&!item.brawlRoleId));
    }
  }
});

test('brawl preview follows the nine-player core boundary and exposes only fixed cores and pending slots',()=>{
  const expected=[[3,2,1,0],[4,2,2,0],[4,3,2,1],[5,3,3,1],[5,4,2,1],[6,4,3,1],[6,5,3,2],[7,5,4,2]];
  for(let n=5;n<=12;n++){
    const roster=buildSetupRoster({...defaultSettings,playerCount:n,brawlModeEnabled:true});
    const [blue,red,bluePending,redPending]=expected[n-5];
    assert.deepEqual([roster.blue.total,roster.red.total],[blue,red]);
    assert.deepEqual(roster.blue.items.filter(i=>!i.pending).map(i=>i.brawlRoleId),n<9?['sun_wukong','tang_seng']:['sun_wukong','tang_seng','guanyin_pusa']);
    assert.deepEqual(roster.red.items.filter(i=>!i.pending).map(i=>i.brawlRoleId),n<9?['hong_haier','liuer_mihou']:['hong_haier','liuer_mihou','huangmei_laoguai']);
    assert.equal(roster.blue.items.find(i=>i.pending)?.count??0,bluePending);
    assert.equal(roster.red.items.find(i=>i.pending)?.count??0,redPending);
    for(const group of [roster.blue,roster.red]){
      assert.equal(group.items.reduce((sum,item)=>sum+item.count,0),group.total);
      assert.ok(group.items.every(item=>!item.role));
      for(const item of group.items.filter(i=>i.pending)){assert.equal(item.artPrefix,undefined);assert.equal(item.brawlRoleId,undefined);}
    }
    assert.ok(!('bonusNote' in roster));
    assert.equal(roster.note.includes('不抽二郎神'),n<=6);
    const ordeals=brawlOrdealNote(n);
    assert.match(ordeals,/不重复.*弱水流沙不首发/);
    if(n<=6)assert.match(ordeals,/前四难各抽1张奇劫.*第五难无奇劫.*不抽狮驼死战/);
    else assert.match(ordeals,/^每难各抽1张奇劫/);
  }
});

test('preference copy describes matching rather than guaranteed picks and preview does not mutate settings',()=>{
  const settings={...defaultSettings,playerCount:11,brawlModeEnabled:true,rolePreferenceEnabled:true};
  const before=JSON.stringify(settings),roster=buildSetupRoster(settings);
  assert.match(roster.note,/好友欢乐局.*概率.*按顺序匹配角色/);
  assert.match(buildSetupRoster({...settings,preferenceMode:'deduction'}).note,/认真推理局.*先随机分阵营.*仅在同阵营内匹配/);
  assert.equal(roster.blue.items.find(i=>i.brawlRoleId==='guanyin_pusa')!.name,'观音菩萨');
  assert.equal(roster.blue.items.find(i=>i.brawlRoleId==='guanyin_pusa')!.artPrefix,'brawl-guanyin');
  assert.equal(JSON.stringify(settings),before);
});
