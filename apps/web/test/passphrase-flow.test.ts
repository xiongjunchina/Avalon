import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {PassphraseForm, ForcedPassphraseScreen} from '../src/AccountRecovery';
import {AdminPassphraseReset} from '../src/AdminPassphraseReset';
import {passphraseDraftError} from '../src/account-passphrase';
import {clearKnownRecoveryCode,knownAccountsList,rememberAccount} from '../src/known-accounts';

const user={id:'00000000-0000-4000-8000-000000000001',nickname:'旧玩家',playerCode:'123456',avatar:'leaf' as const};
test('private passphrase confirmation preserves exact input and accepts eight digits without requiring a mixed alphabet',()=>{
  assert.equal(passphraseDraftError('42715839','42715839'),'');
  assert.match(passphraseDraftError('a123456','a123456'),/8/);
  assert.match(passphraseDraftError('CloudMoon28','CloudMoon29'),/一致/);
  assert.match(passphraseDraftError(' CloudMoon28',' CloudMoon28'),/字母或数字/);
});
test('own and forced passphrase forms mask both inputs and forced flow offers only save and logout',()=>{
  const own=renderToStaticMarkup(createElement(PassphraseForm,{user,onSaved:()=>{}}));
  assert.equal((own.match(/type="password"/g)||[]).length,2);
  assert.match(own,/autoComplete="new-password"/);assert.doesNotMatch(own,/复制密钥|生成找回密钥/);
  const forced=renderToStaticMarkup(createElement(ForcedPassphraseScreen,{user:{...user,mustChangePassphrase:true},onSaved:()=>{},onLogout:()=>{}}));
  assert.match(forced,/临时口令/);assert.match(forced,/先设置自己的私密口令/);assert.match(forced,/退出登录/);
  assert.doesNotMatch(forced,/加入房间|开始试玩|关闭|返回大厅/);
});
test('administrator reset names the precise account and never asks for the old private passphrase',()=>{
  const html=renderToStaticMarkup(createElement(AdminPassphraseReset,{user:{...user,isBanned:false,isVip:false,vipUntil:null,gamesCount:2,friendsCount:0,createdAt:'2026-12-10T00:00:00Z'},request:async<T>()=>({}) as T,onClose:()=>{}}));
  assert.match(html,/玩家 ID 123456/);assert.match(html,/旧玩家/);assert.match(html,/临时口令/);assert.match(html,/所有设备/);
  assert.equal((html.match(/type="password"/g)||[]).length,2);assert.doesNotMatch(html,/原口令|旧口令/);
});
test('changing to a private passphrase removes only that account legacy credential from local storage',()=>{
  const values=new Map<string,string>();const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)}});
  try{
    rememberAccount(user,'old-private-recovery-key-with-entropy');
    rememberAccount({...user,id:'other',playerCode:'654321'},'other-private-recovery-key-with-entropy');
    clearKnownRecoveryCode(user.id);
    assert.equal(knownAccountsList().find(a=>a.id===user.id)?.recoveryCode,undefined);
    assert.equal(knownAccountsList().find(a=>a.id==='other')?.recoveryCode,'other-private-recovery-key-with-entropy');
  }finally{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else Reflect.deleteProperty(globalThis,'localStorage');}
});
