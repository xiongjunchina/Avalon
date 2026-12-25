import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {defaultSettings,defaultBrawlSettings} from '@avalon/contracts';
import {SetupPage,type SetupPageProps} from '../src/SetupPage';

const noop=()=>{};
function render(overrides:Partial<SetupPageProps>={}){
  return renderToStaticMarkup(createElement(SetupPage,{
    settings:{...defaultSettings,playerCount:11},busy:false,access:{},tab:'rules',soundControl:null,
    onTabChange:noop,onChange:noop,onReplaceSettings:noop,onAccessChange:noop,onCreate:noop,onPractice:noop,onBack:noop,onGuide:noop,...overrides,
  }));
}
test('setup C rules tab exposes current-mode rules without appending portraits or repeated mode/count fields',()=>{
  const classic=render();
  assert.match(classic,/role="tablist"/);assert.match(classic,/规则设置/);assert.match(classic,/阵容配置/);
  assert.doesNotMatch(classic,/更多设置与角色配置|setup-role-item|待分配角色/);
  for(const text of ['队长分配','流局计数','匿名组队投票','提前刺杀','倒计时后亮明真身','专属法宝'])assert.ok(classic.includes(text),text);
  const brawl=render({settings:{...defaultBrawlSettings,playerCount:11}});
  for(const text of ['八十一难奇劫','两流必发','提前刺杀'])assert.ok(brawl.includes(text),text);
  assert.doesNotMatch(brawl,/心仪选角|画皮惑眼/);
  assert.doesNotMatch(brawl,/专属法宝（8|流局计数/);
});
test('setup C roster replaces the rules with grouped classic roles or fixed brawl cores and unassigned places',()=>{
  const classic=render({tab:'roster'});
  assert.match(classic,/取经护法/);assert.match(classic,/×3/);assert.match(classic,/id="setup-c-rules"[^>]*hidden=""/);
  const brawl=render({settings:{...defaultBrawlSettings,playerCount:11},tab:'roster'});
  for(const text of ['孙悟空','唐三藏','观音菩萨','红孩儿','六耳猕猴','黄眉老怪','待分配'])assert.ok(brawl.includes(text),text);
  assert.match(brawl,/×3/);assert.match(brawl,/×2/);assert.doesNotMatch(brawl,/取经护法|女妖精/);
});
test('setup C explains the nine-player minion and the five-player ordeal exception in the matching mode',()=>{
  const classic=render({settings:{...defaultSettings,playerCount:9,treasuresEnabled:true}});
  assert.match(classic,/9人局的?女妖精没有专属法宝/);
  const brawl=render({settings:{...defaultBrawlSettings,playerCount:5,brawlOrdealsEnabled:true}});
  assert.match(brawl,/前四难各抽1张奇劫.*第五难无奇劫.*不抽狮驼死战/);
  assert.doesNotMatch(brawl,/副法宝|没有专属法宝/);
});
test('hidden password drafts still prevent creation while valid or absent passwords remain allowed',()=>{
  for(const [password,disabled] of [['',true],['abc',true],['123456789',true],['aB12',false],[null,false],[undefined,false]] as const){
    const html=render({access:{password},tab:'roster'});
    const button=html.match(/<button[^>]*class="setup-c-create"[^>]*>.*?<\/button>/s)?.[0];
    assert.ok(button);assert.equal(button.includes('disabled=""'),disabled,String(password));
  }
});
