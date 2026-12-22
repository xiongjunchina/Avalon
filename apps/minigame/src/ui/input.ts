import type { WxRuntime } from '../platform/wechat.js';
import { textGraphemes, type SafeViewport } from './layout.js';
import type { WebLayout, WebNode } from './web-layout.js';

const numeric = new Set(['input:switch','input:join','special:code','special:managerCode','special:reserveCode',
  'codeEditor:input','codeDraft:count','codeDraft:days','reward:input']);
const fields = new Set([...numeric,'input:nickname','input:recovery','input:friend','profile:nickname','redeem:input',
  'passphrase:input','passphrase:confirm','privacy:verify','chat:input','preset:name','creationPassword',
  'special:name','special:password','special:reserveNote','search:input','broadcast:input','codeDraft:note']);
const secrets = new Set(['input:recovery','passphrase:input','passphrase:confirm','privacy:verify',
  'creationPassword','special:password','roomPassword','joinPassword','admin']);

interface InputOptions {
  id?:string;
  label?:string;
  retainOnComplete?:boolean;
  secret?:boolean;
  render?:()=>void;
  follow?:(id:string)=>void;
  send?:string;
  mismatch?:(value:string)=>boolean;
}
interface Editor {
  id:string;
  label:string;
  display:string;
  pad:boolean;
  height:number;
  next?:string;
  mismatch?:boolean;
  clearable:boolean;
  canConfirm:boolean;
  tap:(id:string)=>void;
  cancel:()=>void;
}
let active:Editor|undefined;
export function cancelTextInput(){ active?.cancel(); }
export function editingText(){ return !!active; }
export function tapTextInput(id:string){ active?.tap(id); }
export function maskInput(value:string){return '•'.repeat(textGraphemes(value).length);}

/** Only focusable fields retain a draft on blur. Immediate commands require confirmation. */
export function askText(runtime: WxRuntime, defaultValue = '', maxLength = 64, options: InputOptions = {}):Promise<string|undefined> {
  cancelTextInput();
  return new Promise(resolve=>{
    const {id='',label='',render,follow}=options;
    const retain=options.retainOnComplete??fields.has(id),secret=options.secret||secrets.has(id);
    const next=id==='passphrase:input'?'passphrase:confirm':id==='input:switch'?'input:recovery':undefined;
    const pad=(numeric.has(id)||id.startsWith('vip:'))&&/^\d*$/.test(defaultValue);
    let draft=secret?'':defaultValue,changed=false,native=false;
    const editor:Editor={id,label,next,pad,clearable:!!runtime.updateKeyboard,canConfirm:!!runtime.onKeyboardInput,
      height:0,display:draft,cancel:()=>finish(),tap};
    active=editor;
    function update(value:string){
      if(active!==editor)return;
      draft=value;changed=true;
      editor.mismatch=options.mismatch?.(draft);
      editor.display=secret?maskInput(draft):draft;
      render?.();
    }
    function finish(value?:string,after?:string){
      if(active!==editor)return;
      active=undefined;
      if(native){
        runtime.offKeyboardConfirm?.(confirm);
        runtime.offKeyboardComplete?.(complete);
        runtime.offKeyboardInput?.(input);
        runtime.offKeyboardHeightChange?.(height);
        runtime.hideKeyboard?.();
      }
      if(after)follow?.(after);
      resolve(value===undefined||secret?value:value.trim());
    }
    function height(event:{height:number}){
      if(active!==editor||!Number.isFinite(event.height)||event.height<=0)return;
      editor.height=event.height;render?.();
    }
    function input(event:{value:string}){update(event.value);}
    function confirm(event:{value:string}){finish(event.value,event.value.trim()?next??options.send:undefined);}
    function complete(event?:{value?:string}){
      const value=event?.value??draft;
      finish(retain&&(!secret||changed||value)?value:undefined);
    }
    function open(){
      if(!runtime.showKeyboard||!runtime.onKeyboardConfirm){finish();return;}
      native=true;editor.pad=false;
      runtime.onKeyboardConfirm(confirm);
      runtime.onKeyboardComplete?.(complete);
      runtime.onKeyboardInput?.(input);
      runtime.onKeyboardHeightChange?.(height);
      runtime.showKeyboard({defaultValue:draft,maxLength,confirmType:next?'next':options.send?'send':'done',fail:editor.cancel});
      render?.();
    }
    function tap(key:string){
      if(key===id)return;
      if(key==='edit:clear'){
        if(native&&!runtime.updateKeyboard)return;
        if(native)runtime.updateKeyboard?.({value:''});
        update('');return;
      }
      if(key==='edit:done'){if(next&&draft.length<6)return;confirm({value:draft});return;}
      if(editor.pad){
        if(key==='edit:link'){open();return;}
        if(key==='edit:delete'){update(draft.slice(0,-1));return;}
        if(/^edit:\d$/.test(key)){
          if(draft.length<Math.min(6,maxLength))update(draft+key.slice(-1));
          return;
        }
      }
      // Dispatch the tapped control only after the form has accepted its draft.
      finish(retain&&(!secret||changed)?draft:undefined,retain&&key!=='noop'?key:undefined);
    }
    if(pad)render?.();else open();
  });
}

const liveActions:Record<string,string[]>={
  'chat:input':['chat:send','chat:sendroom'],'input:join':['joinSubmit'],
  'input:recovery':['login'],'preset:name':['preset:save'],'privacy:verify':['privacy:submit'],
  'passphrase:confirm':['passphrase:submit'],'input:friend':['friend:add'],'redeem:input':['redeem:submit'],
};

/** Move just the edited form above the keyboard. Cached geometry and the table
 * behind a modal stay unchanged. No unmasked secret enters the drawing model. */
export function editingLayout(layout:WebLayout,v:SafeViewport):WebLayout{
  const e=active;
  if(!e)return layout;
  const field=layout.nodes.find(n=>n.id===e.id&&n.skin!=='chat-mic');
  const top=Math.max(v.top,v.menuButton?v.menuButton.bottom+4:0);
  const rowH=Math.min(54,Math.max(42,Math.floor((v.height-top-v.bottom)*.105)));
  const bottom=e.pad?v.height-v.bottom-4*rowH-16:
    Math.max(top+66,v.height-Math.max(v.bottom,(e.height||Math.round(v.height*.38))+52));
  const inline=field&&fields.has(e.id)&&field.width>=88;
  const width=Math.min(v.width-(v.left??0)-(v.right??0)-32,540);
  const left=(v.width-width+(v.left??0)-(v.right??0))/2;
  const adjacent=layout.nodes.find(n=>n.id===e.next||liveActions[e.id]?.includes(n.id));
  // Leave room for the next field or the submit button when it fits with
  // the focused row. Scroll offsets in the original document are untouched.
  const target=inline?Math.max(field.y+field.height,adjacent?adjacent.y+adjacent.height:0):0;
  const labelSpace=inline?Math.max(0,Math.min(30,bottom-top-field.height-8)):0;
  const shift=inline?Math.min(field.y-top-labelSpace,Math.max(0,target+8-bottom)):0;
  const clear=inline&&!e.pad&&e.display&&e.clearable;
  const modal=inline&&layout.nodes.some(n=>n.id==='dialog-frame'&&['dialog-frame','auth-frame'].includes(n.skin??''));
  const nodes:WebNode[]=[];
  for(const n of layout.nodes){
    // A tap outside the form dismisses the keyboard before the dialog.
    if(n.kind==='hitbox')continue;
    const y=n.y-shift;
    const clipTop=Math.max(top,(n.clipTop??top)-shift);
    // The old modal clipping boundary belongs to the closed keyboard.
    // Its new lower edge must include the action we've brought into view.
    const clipBottom=inline?bottom:bottom-58;
    const editing=inline&&n===field;
    const action=liveActions[e.id]?.includes(n.id);
    const warning=e.mismatch&&n.id==='passphrase-confirm-label';
    const frame=n.id==='dialog-frame';
    const clipped=y<clipTop||y+n.height>clipBottom;
    // Do not leave fragments of a scrolled title or previous input above the focused field.
    if(modal&&clipped&&!editing&&(n.kind==='label'||n.kind==='button'))continue;
    nodes.push({...n,y,height:frame?Math.max(n.height,bottom-y):n.height,
      clipTop:frame?v.top:clipTop,clipBottom,clipLeft:n.clipLeft??0,clipRight:n.clipRight??v.width,
      ...(editing?{skin:'editing',text:e.display,lines:undefined,selected:true,muted:false,textRightInset:clear?34:0}:{}),
      ...(warning?{text:'两次输入的口令不一致',lines:['两次输入的口令不一致'],fontSize:12,weight:'400',tone:'red' as const}:{}),
      ...(action?{disabled:!e.display.trim()||e.mismatch}:{}),
      ...(clipped?{disabled:true}:{})});
  }
  if(modal){
    const frame=nodes.find(n=>n.id==='dialog-frame')!;
    const content=nodes.filter(n=>n.kind==='label'||n.kind==='button');
    if(content.length){
      frame.y=Math.max(v.top,Math.min(...content.map(n=>n.y))-16);
      frame.height=Math.min(bottom,Math.max(...content.map(n=>n.y+n.height))+16)-frame.y;
    }
  }
  if(clear){
    nodes.push({kind:'button',id:'edit:clear',skin:'clear-input',text:'×',x:field.x+field.width-38,y:field.y-shift,
      width:38,height:field.height,fixed:true});
  }
  if(!inline){
    const confirm=!e.pad&&e.canConfirm;
    nodes.push({kind:'label',id:'edit:prompt',skin:'editing',text:e.display||e.label,muted:!e.display,
      x:left,y:bottom-54,width:confirm?width-70:width,fontSize:e.display?16:12,height:46,fixed:true});
    if(confirm)nodes.push({kind:'button',id:'edit:done',skin:'gold-button',text:'确认',
      x:left+width-64,y:bottom-54,width:64,height:46,fixed:true});
  }
  if(e.pad){
    const keyW=(width-12)/4;
    nodes.push({kind:'panel',id:'edit:pad',skin:'reading-sheet',text:'',x:left-8,y:bottom,width:width+16,height:rowH*4+12,fixed:true});
    const keys=['1','2','3','delete','4','5','6','clear','7','8','9','done',...(e.id==='input:join'?['link']:[]),'0'];
    for(const key of keys){
      const index=key==='0'?(e.id==='input:join'?13:12):keys.indexOf(key);
      const label=({delete:'退格',clear:'清空',done:e.next?'下一项':'完成',link:'粘贴链接'} as Record<string,string>)[key]??key;
      nodes.push({kind:'button',fixed:true,id:'edit:'+key,text:label,x:left+index%4*(keyW+4),y:bottom+8+Math.floor(index/4)*rowH,
        width:key==='0'?keyW*(e.id==='input:join'?2:3)+(e.id==='input:join'?4:8):keyW,
        height:(key==='done'?2:1)*rowH-4,disabled:key==='done'&&!!e.next&&e.display.length<6,fontSize:key.length===1?18:13,skin:key==='done'?'gold-button':'pill'});
    }
  }
  return {...layout,nodes,editing:true};
}
