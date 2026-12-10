import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PassphraseForm} from '../src/screens/passphrase.js';
import {KnownAccounts} from '../src/net/known-accounts.js';
import {MiniGameApi} from '../src/net/api.js';
import {AdminPanel} from '../src/screens/admin/panel.js';
import {layoutWebScreen} from '../src/ui/web-layout.js';

const user={id:'owner',nickname:'本人',playerCode:'123456',avatar:'leaf' as const};
test('temporary credentials require a new private phrase and never expose drafts in the screen model',async()=>{
  const form=new PassphraseForm(user,'self',true),sent:string[]=[];
  const input=async(label:string,_max?:number,options?:{secret?:boolean})=>{assert.equal(options?.secret,true);return label.startsWith('再次')?'Chosen987':'Chosen987';};
  await form.handle('passphrase:input',input,async p=>{sent.push(p);});
  await form.handle('passphrase:confirm',input,async p=>{sent.push(p);});
  assert.ok(!JSON.stringify(form.model()).includes('Chosen987'));
  assert.equal(form.model().web?.backId,undefined);
  assert.equal(await form.handle('passphrase:cancel',input,async()=>{}),undefined);
  assert.equal(await form.handle('passphrase:submit',input,async p=>{sent.push(p);}), 'saved');
  assert.deepEqual(sent,['Chosen987']);
  assert.equal(form.model().web?.document?.passphrase?.hasInput,false);
});
test('confirmation mismatch and invalid lengths make no credential request; cancel clears drafts',async()=>{
  const form=new PassphraseForm(user,'admin'),values=['short','different99'];let calls=0;
  await form.handle('passphrase:input',async()=>values.shift(),async()=>{calls++;});
  await form.handle('passphrase:confirm',async()=>values.shift(),async()=>{calls++;});
  await assert.rejects(form.handle('passphrase:submit',async()=>'',async()=>{calls++;}),/口令≥8位，须含字母和数字/);
  assert.equal(calls,0);
  assert.equal(await form.handle('passphrase:cancel',async()=>'',async()=>{}),'cancel');
  assert.equal(form.model().web?.document?.passphrase?.hasConfirmation,false);
});
test('new private and temporary phrases preserve symbols, spaces and Unicode when ASCII letters and digits are present',async()=>{
  for(const mode of ['self','admin'] as const)for(const phrase of [' Abcd1! 中文🙂 ','Ab1! 🙂x','A1!'+'🙂'.repeat(30)+'x']){
    const form=new PassphraseForm(user,mode),sent:string[]=[];
    await form.handle('passphrase:input',async()=>phrase,async()=>{});
    await form.handle('passphrase:confirm',async()=>phrase,async()=>{});
    assert.equal(await form.handle('passphrase:submit',async()=>'',async p=>{sent.push(p);}), 'saved');
    assert.deepEqual(sent,[phrase]);
  }
});
test('new phrases require both ASCII letters and digits, use JS length, and reject Unicode Cc controls',async()=>{
  for(const phrase of ['abcdefgh','12345678','纯中文１２３四五六','Abcd!１２３','中文!12345','Abc12!','A1'+ '🙂'.repeat(32),'Abcd1!x\u0000','Abcd1!x\u0085','Abcd1!x\u009f']){
    const form=new PassphraseForm(user),sent:string[]=[];
    await form.handle('passphrase:input',async()=>phrase,async()=>{});await form.handle('passphrase:confirm',async()=>phrase,async()=>{});
    await assert.rejects(form.handle('passphrase:submit',async()=>'',async p=>{sent.push(p);}),/口令≥8位|口令过长|控制/);
    assert.deepEqual(sent,[]);
  }
});
test('setting a private phrase removes the obsolete saved recovery credential for only its owner',()=>{
  const data=new Map<string,unknown>(),known=new KnownAccounts({get:k=>data.get(k),set:(k,v)=>{data.set(k,v);}});
  known.remember(user,'old-private-recovery-code-123456');
  known.remember({...user,id:'other',playerCode:'654321'},'other-private-recovery-code-1234');
  known.clearRecovery(user);
  assert.equal(known.list().find(a=>a.id===user.id)?.recoveryCode,undefined);
  assert.equal(known.list().find(a=>a.id==='other')?.recoveryCode,'other-private-recovery-code-1234');
});
test('phrase login uses the passphrase field and persists only the bearer session',async()=>{
  const stored=new Map<string,unknown>([['avalon_minigame_session','old-token']]),calls:any[]=[];
  const api=new MiniGameApi({get:(key:string)=>stored.get(key),set:(key:string,value:unknown)=>stored.set(key,value),request:(options:any)=>{calls.push(options);options.success({statusCode:200,data:{user:{...user,mustChangePassphrase:true},token:'temporary-session'}});}} as any,'https://fixture.invalid');
  const result=await api.loginWithPassphrase('123456','Chosen987');
  assert.equal(result.mustChangePassphrase,true);
  assert.deepEqual(calls[0].data,{playerCode:'123456',passphrase:'Chosen987'});
  assert.equal(stored.get('avalon_minigame_session'),'temporary-session');
  assert.ok(!JSON.stringify([...stored.values()]).includes('Chosen987'));
});
test('admin recovery targets the selected UUID and code, confirms twice, and clears secret state after success',async()=>{
  const calls:unknown[]=[];
  const api={users:async()=>({users:[{...user,gamesCount:7,friendsCount:2,isBanned:false,isVip:false,createdAt:'2026-12-01'}],total:1}),resetPassphrase:async(...args:unknown[])=>{calls.push(args);return {ok:true};}} as any;
  const panel=new AdminPanel(api);await panel.load('users');
  await panel.handle('userAction:passphrase:owner',async()=>undefined);
  assert.equal(panel.model().web?.document?.kind,'passphrase');
  await panel.handle('passphrase:input',async()=> 'Chosen987');
  await panel.handle('passphrase:confirm',async()=> 'Chosen987');
  assert.ok(!JSON.stringify(panel.model()).includes('Chosen987'));
  await panel.handle('passphrase:submit',async()=>undefined);
  assert.deepEqual(calls,[['owner','123456','Chosen987']]);
  assert.equal(panel.model().web?.document?.passphrase,undefined);
  assert.ok(panel.model().rows.some(r=>r.text.includes('临时口令已重置')));
});
for(const [width,height] of [[393,844],[1280,844]])test(`private and temporary passphrase controls remain reachable at ${width}`,()=>{
  for(const [mode,forced] of [['self',true],['self',false],['admin',false]] as const){
    const form=new PassphraseForm(user,mode,forced),model=form.model(),viewport={width,height,top:88,bottom:34};
    const initial=layoutWebScreen(model,viewport),layout=layoutWebScreen({...model,scroll:initial.maxScroll},viewport);
    const submit=layout.nodes.find(n=>n.id==='passphrase:submit')!;
    assert.ok(submit.y+submit.height<=layout.contentBottom+.5);
    for(const node of layout.nodes)assert.ok(node.x>=-.5&&node.x+node.width<=width+.5,node.id);
    if(forced)assert.ok(!layout.nodes.some(n=>['back','passphrase:cancel','admin','practice'].includes(n.id)));
  }
});
