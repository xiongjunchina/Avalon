import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings} from '@avalon/contracts';
import {buildSetupRoster} from '../src/setup-roster';

test('classic eleven-player preview keeps public categories, counts and the correct art',()=>{
  const roster=buildSetupRoster({...defaultSettings,playerCount:11,brawlModeEnabled:false});
  assert.deepEqual(roster.blue.items.map(i=>[i.name,i.count]),[['孙悟空',1],['唐三藏',1],['观音菩萨',1],['取经护法',3]]);
  assert.deepEqual(roster.red.items.map(i=>[i.name,i.count]),[['六耳猕猴',1],['红孩儿',1],['黄眉老怪',1],['女妖精',1],['牛魔王',1]]);
  assert.equal(roster.blue.total,6);assert.equal(roster.red.total,5);
  assert.equal(roster.blue.items.find(i=>i.role==='loyal')!.artPrefix,'bailong-loyal');
  assert.equal(roster.red.items.find(i=>i.role==='minion')!.artPrefix,'minion-yutu');
});

test('all supported classic counts preserve complete faction totals without random placeholders',()=>{
  const totals=[[3,2],[4,2],[4,3],[5,3],[6,3],[6,4],[6,5],[7,5]];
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
    assert.equal(Boolean(roster.bonusNote),n<=8);
  }
});

test('preference copy describes matching rather than guaranteed picks and preview does not mutate settings',()=>{
  const settings={...defaultSettings,playerCount:11,brawlModeEnabled:true,rolePreferenceEnabled:true};
  const before=JSON.stringify(settings),roster=buildSetupRoster(settings);
  assert.match(roster.note,/偏好匹配/);assert.match(roster.note,/随机补足/);assert.match(roster.note,/开局/);
  assert.equal(roster.blue.items.find(i=>i.brawlRoleId==='guanyin_pusa')!.name,'观音菩萨');
  assert.equal(roster.blue.items.find(i=>i.brawlRoleId==='guanyin_pusa')!.artPrefix,'brawl-guanyin');
  assert.equal(JSON.stringify(settings),before);
});
