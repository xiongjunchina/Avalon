import {test} from 'node:test';
import assert from 'node:assert/strict';
import {KnownAccounts} from '../src/net/known-accounts';
test('mini-game recovery proof stays with its owner after profile edits and renumbering',()=>{
  const values=new Map<string,unknown>();
  const accounts=new KnownAccounts({get:(k:string)=>values.get(k),set:(k:string,v:unknown)=>{values.set(k,v);}});
  const user={id:'owner',nickname:'原玩家',playerCode:'999999',avatar:'leaf' as const};
  accounts.remember(user,'private-recovery-key-with-entropy');
  accounts.remember({...user,nickname:'改名',playerCode:'888888'});
  assert.equal(accounts.list()[0].recoveryCode,'private-recovery-key-with-entropy');
  accounts.remember({...user,id:'other-owner',playerCode:'888888'});
  assert.equal(accounts.list()[0].recoveryCode,undefined);
});
