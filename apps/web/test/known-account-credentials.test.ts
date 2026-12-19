import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clearPrivateAccountData,rememberAccount,knownAccountsList} from '../src/known-accounts';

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

test('privacy cleanup follows the verified ID, including orphaned keys, and preserves the new owner of a reassigned code',()=>{
  const values=new Map<string,string>();
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    get length(){return values.size;},
    key:(i:number)=>[...values.keys()][i], removeItem:(k:string)=>values.delete(k),
    getItem:(k:string)=>values.get(k)??null, setItem:(k:string,v:string)=>values.set(k,v),
  }});
  try{
    rememberAccount({id:'new',nickname:'同名玩家',playerCode:'123456'},'n'.repeat(30));
    values.set('avalon_account_recovery_keys',JSON.stringify({new:'n'.repeat(30),old:'o'.repeat(30)}));
    values.set('avalon:heart-bell-read:game:old','read');
    values.set('avalon:guanyin-read:game:old','read');
    values.set('avalon:guanyin-read:game:new','read');
    values.set('other:game:old','retained');
    assert.equal(clearPrivateAccountData('old'),true);
    assert.deepEqual(JSON.parse(values.get('avalon_account_recovery_keys')!),{new:'n'.repeat(30)});
    assert.equal(knownAccountsList()[0].id,'new');
    assert.equal(values.has('avalon:heart-bell-read:game:old'),false);
    assert.equal(values.has('avalon:guanyin-read:game:old'),false);
    assert.equal(values.get('avalon:guanyin-read:game:new'),'read');
    assert.equal(values.get('other:game:old'),'retained');
    assert.equal(clearPrivateAccountData('old'),true);
    Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('storage disabled');}});
    assert.equal(clearPrivateAccountData('old'),false);
  }finally{
    if(previous)Object.defineProperty(globalThis,'localStorage',previous);else Reflect.deleteProperty(globalThis,'localStorage');
  }
});
