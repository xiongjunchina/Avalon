import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rememberAccount,knownAccountsList} from '../src/known-accounts';

test('private recovery key survives profile edits and renumbering but never transfers to a different user',()=>{
  const values=new Map<string,string>();
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)}});
  try{
    const user={id:'owner',nickname:'老玩家',playerCode:'999999',avatar:'leaf' as const};
    rememberAccount(user,'private-recovery-key-with-entropy');
    rememberAccount({...user,nickname:'改名',playerCode:'888888'});
    assert.equal(knownAccountsList()[0].recoveryCode,'private-recovery-key-with-entropy');
    rememberAccount({...user,id:'different-owner',nickname:'另一人',playerCode:'888888'});
    assert.equal(knownAccountsList()[0].recoveryCode,undefined);
  }finally{
    if(previous)Object.defineProperty(globalThis,'localStorage',previous);else Reflect.deleteProperty(globalThis,'localStorage');
  }
});
