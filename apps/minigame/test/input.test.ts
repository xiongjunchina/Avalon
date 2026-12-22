import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askText, cancelTextInput, editingLayout, editingText, tapTextInput } from '../src/ui/input.js';
import type { WebLayout } from '../src/ui/web-layout.js';

test('closing the keyboard cancels input and removes both listeners', async () => {
  let close: (() => void) | undefined;
  const removed: string[] = [];
  const runtime = { showKeyboard() {}, onKeyboardConfirm() {},
    onKeyboardComplete(callback: () => void) { close = callback; },
    offKeyboardConfirm() { removed.push('confirm'); }, offKeyboardComplete() { removed.push('complete'); },
  } as any;
  const result = askText(runtime);
  assert.equal(typeof close, 'function');
  close!();
  assert.equal(await result, undefined);
  assert.deepEqual(removed, ['confirm', 'complete']);
});

test('join drafts survive keyboard dismissal and all input listeners are removed', async () => {
  let input: ((event: { value: string }) => void) | undefined;
  let complete: ((event?: { value?: string }) => void) | undefined;
  let confirm: ((event: { value: string }) => void) | undefined;
  const removed: string[] = [];
  const runtime = {
    showKeyboard() {}, hideKeyboard() {},
    onKeyboardInput(callback: typeof input) { input = callback; },
    onKeyboardComplete(callback: typeof complete) { complete = callback; },
    onKeyboardConfirm(callback: typeof confirm) { confirm = callback; },
    offKeyboardConfirm() { removed.push('confirm'); },
    offKeyboardComplete() { removed.push('complete'); },
    offKeyboardInput() { removed.push('input'); },
  } as any;
  const result = askText(runtime, '', 200, { retainOnComplete: true });
  input!({ value: ' 654321 ' });
  complete!();
  assert.equal(await result, '654321');
  assert.deepEqual(removed, ['confirm', 'complete', 'input']);
  confirm!({ value: 'late-event' });
  assert.equal(await result, '654321');
  const next = askText(runtime, '654321', 200, { retainOnComplete: true });
  complete!({ value: ' https://game.ccnepower.com/avalon/?invite=new-room ' });
  assert.equal(await next, 'https://game.ccnepower.com/avalon/?invite=new-room');
});

test('explicit cancellation and keyboard failure never accept a join draft', async () => {
  const runtime = { showKeyboard() {}, onKeyboardConfirm() {} } as any;
  const pending = askText(runtime, '654321', 200, { retainOnComplete: true });
  cancelTextInput();
  assert.equal(await pending, undefined);
  const failed = askText({ ...runtime, showKeyboard(options: any) { options.fail(new Error('unavailable')); } }, '654321', 200, { retainOnComplete: true });
  assert.equal(await failed, undefined);
});
test('private account phrases are not silently trimmed or prefilled from saved credentials',async()=>{
  let confirm:((event:{value:string})=>void)|undefined,options:any;
  const runtime={showKeyboard:(o:any)=>{options=o;},onKeyboardConfirm:(fn:typeof confirm)=>{confirm=fn;}} as any;
  const pending=askText(runtime,'',64,{secret:true});
  assert.equal(options.defaultValue,'');confirm!({value:' ASecret9 '});
  assert.equal(await pending,' ASecret9 ');
});


function keyboard(){
  const events:Record<string,Function>={};
  const calls:string[]=[];
  const runtime:any={
    showKeyboard(o:any){calls.push(o.confirmType);assert.equal(o.defaultValue,'');},
    hideKeyboard(){calls.push('hide');},
    updateKeyboard(o:any){assert.equal(o.value,'');}
  };
  for(const key of ['Confirm','Complete','Input','HeightChange']){
    runtime['onKeyboard'+key]=(callback:Function)=>{events[key]=callback;};
    runtime['offKeyboard'+key]=(callback:Function)=>{assert.equal(callback,events[key]);delete events[key];};
  }
  return {events,calls,runtime};
}

test('numeric pad edits in place without reading the clipboard and moves to credentials only on Next',async()=>{
  const {calls,runtime}=keyboard(),actions:string[]=[];
  const result=askText(runtime,'',6,{id:'input:switch',follow:key=>actions.push(key)});
  for(const key of ['4','delete','8','clear','1','2','3','4','5','6','7'])tapTextInput('edit:'+key);
  const v={width:320,height:568,top:88,bottom:34};
  const layout=editingLayout({nodes:[{id:'input:switch',text:'',x:16,y:450,width:288,height:42,kind:'button'}],contentTop:88,contentBottom:534,maxScroll:0},v);
  assert.equal(layout.nodes[0]!.text,'123456');
  const keys=layout.nodes.filter(n=>n.kind==='button'&&n.id.startsWith('edit:'));
  assert.equal(keys.length,13);
  assert.ok(keys.every(n=>n.y>=layout.nodes[0]!.y+42&&n.y+n.height<=534&&n.x>=16&&n.x+n.width<=304));
  assert.deepEqual(calls,[]);assert.deepEqual(actions,[]);
  tapTextInput('edit:done');
  assert.equal(await result,'123456');assert.deepEqual(actions,['input:recovery']);
});

test('masked confirmation tracks the keyboard and keeps Save fully visible and actionable',async()=>{
  const {events,runtime}=keyboard(),actions:string[]=[];
  const phrase=' A9密令🌟 !';
  const pending=askText(runtime,'',64,{id:'passphrase:confirm',mismatch:v=>v!==phrase,follow:key=>actions.push(key)});
  const base:WebLayout={nodes:[
    {id:'passphrase-confirm-label',kind:'label',x:20,y:329,width:280,height:20,text:'再次输入确认'},
    {id:'passphrase:confirm',kind:'button',x:20,y:359,width:280,height:48,text:'',clipBottom:505},
    {id:'passphrase:submit',kind:'button',x:20,y:469,width:280,height:48,disabled:true,text:'保存',clipBottom:505},
  ],contentTop:88,contentBottom:505,maxScroll:100};
  const layout=()=>editingLayout(base,{width:320,height:568,top:88,bottom:34});
  events.HeightChange!({height:216});events.Input!({value:'wrong'});
  assert.ok(layout().nodes[0]!.text.includes('不一致'));assert.ok(layout().nodes[2]!.disabled);
  events.Input!({value:phrase});
  const current=layout(),field=current.nodes[1]!,save=current.nodes[2]!;
  assert.equal(field.text,'•'.repeat(Array.from(phrase).length));
  assert.ok(!JSON.stringify(current).includes(phrase));
  assert.ok(!save.disabled&&save.y+save.height<=save.clipBottom!&&save.clipBottom!<=568-216-52);
  assert.equal(base.nodes[1]!.text,'');assert.equal(base.nodes[2]!.disabled,true);
  tapTextInput('passphrase:submit');
  assert.equal(await pending,phrase);assert.deepEqual(actions,['passphrase:submit']);
  assert.deepEqual(events,{});assert.equal(editingText(),false);
});

test('editing a short dialog omits clipped copy without mutating the original form',async()=>{
  const {events,runtime}=keyboard();
  const pending=askText(runtime,'',64,{id:'passphrase:input'});
  const base:WebLayout={nodes:[
    {id:'dialog-frame',kind:'panel',skin:'dialog-frame',x:10,y:60,width:300,height:480,text:''},
    {id:'help',kind:'label',x:20,y:200,width:280,height:48,text:'说明'},
    {id:'passphrase-label',kind:'label',x:20,y:253,width:280,height:24,text:'新口令'},
    {id:'passphrase:input',kind:'button',x:20,y:283,width:280,height:48,text:''},
    {id:'passphrase:confirm',kind:'button',x:20,y:375,width:280,height:48,text:''},
  ],contentTop:88,contentBottom:534,maxScroll:0};
  events.HeightChange!({height:216});
  const layout=editingLayout(base,{width:320,height:568,top:88,bottom:34});
  assert.deepEqual(layout.nodes.map(n=>n.id),['dialog-frame','passphrase-label','passphrase:input','passphrase:confirm']);
  assert.ok(layout.nodes.every(n=>n.y>=88&&n.y+n.height<=300));
  assert.equal(base.nodes[0]!.y,60);
  cancelTextInput();assert.equal(await pending,undefined);
});

test('a room password change requires a deliberate confirmation, even after typing',async()=>{
  const {events,runtime}=keyboard();
  const edit=()=>askText(runtime,'',8,{id:'roomPassword',label:'新密码'});
  const first=edit();events.Input!({value:'demo1'});events.Complete!({value:'demo1'});
  assert.equal(await first,undefined);
  const second=edit();events.Input!({value:'demo2'});
  const layout=editingLayout({nodes:[],contentTop:80,contentBottom:534,maxScroll:0},{width:320,height:568,top:80,bottom:34});
  assert.equal(layout.nodes.find(n=>n.id==='edit:prompt')!.text,'•••••');
  assert.ok(layout.nodes.some(n=>n.id==='edit:done'&&n.kind==='button'));
  tapTextInput('edit:done');assert.equal(await second,'demo2');
});

test('blur retains chat without sending, explicit Send occurs once and old callbacks cannot close the next editor',async()=>{
  const {runtime,events,calls}=keyboard(),actions:string[]=[];
  const edit=()=>askText(runtime,'',100,{id:'chat:input',send:'chat:sendroom',follow:key=>actions.push(key)});
  const first=edit(),stale=events.Complete!;
  events.Input!({value:'草稿'});tapTextInput('noop');
  assert.equal(await first,'草稿');assert.deepEqual(actions,[]);
  const second=edit();
  stale({value:'之前的草稿'});assert.equal(editingText(),true);
  const confirm=events.Confirm!;confirm({value:'发送一次'});confirm({value:'重复'});
  assert.equal(await second,'发送一次');assert.deepEqual(actions,['chat:sendroom']);
  assert.deepEqual(calls,['send','hide','send','hide']);
  const third=askText(runtime,'',8,{id:'roomPassword'});
  events.Input!({value:'abcd'});events.Complete!({value:'abcd'});
  assert.equal(await third,undefined,'dismissing a command never changes the room password');
});
