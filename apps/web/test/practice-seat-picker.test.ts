import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {PracticeSeatOptions,type PracticeSeatPickerProps} from '../src/PracticeSeatPicker.js';

const props:PracticeSeatPickerProps={gameId:'practice-picker-roles',players:[
  {id:'p1',seat:1,nickname:'很长但应当完整保留的玩家昵称'},
  {id:'p2',seat:2,nickname:'仙友2号'},
  {id:'p3',seat:3,nickname:'老熊'},
],roles:{p1:'loyal',p2:'minion',p3:'merlin'},value:'p1',onChange:()=>{}};
const render=(overrides:Partial<PracticeSeatPickerProps>={})=>renderToStaticMarkup(createElement(PracticeSeatOptions,{...props,...overrides}));

test('classic practice rows show actual short character names and preserve complete accessible nicknames',()=>{
  const html=render();
  assert.doesNotMatch(html,/取经护法\s*·|女妖精\s*·/);
  assert.match(html,/class="practice-view-role">(?:白龙|猪八戒|沙悟净|金刚)<\/span>/);
  assert.match(html,/class="practice-view-role">(?:玉兔精|白骨精|老鼠精|蜘蛛精)<\/span>/);
  assert.match(html,/class="practice-view-role">孙悟空<\/span>/);
  assert.match(html,/aria-label="1号 很长但应当完整保留的玩家昵称，[^"<>]+，当前视角"/);
  assert.equal((html.match(/class="practice-view-row"/g)??[]).length,3);
  assert.equal((html.match(/aria-pressed="true"/g)??[]).length,1);
});

test('brawl practice roles take precedence over their classic compatibility roles',()=>{
  const html=render({brawlRoles:{p1:'guanyin_pusa',p2:'qingmao_shizi',p3:'jinchi_dapeng'}});
  for(const name of ['观音菩萨','青毛狮子怪','金翅大鹏雕'])assert.ok(html.includes(`class="practice-view-role">${name}</span>`),name);
  assert.doesNotMatch(html,/class="practice-view-role">(?:孙悟空|取经护法|女妖精)<\/span>/);
});

test('an incomplete brawl role map does not invent a classic identity',()=>{
  const html=render({brawlRoles:{p1:'guanyin_pusa'}});
  assert.equal((html.match(/class="practice-view-role">身份待分配<\/span>/g)??[]).length,2);
  assert.doesNotMatch(html,/class="practice-view-role">孙悟空<\/span>/);
});
