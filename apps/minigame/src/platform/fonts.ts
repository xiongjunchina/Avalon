import type { WxRuntime } from './wechat.js';
import { setWebFonts } from '../ui/web-render.js';

// Keep first paint local, then install the actual web display face and bold
// weight from the existing font subpackage rather than aliasing every title to brush script.
export function installWebFonts(wx: Pick<WxRuntime, 'loadFont'|'loadSubpackage'>, redraw:()=>void=()=>{}, now:()=>number=Date.now): ()=>void {
  if (!wx.loadFont) return ()=>{};
  const loaded: Record<string, string> = {};
  let retryAt=0,packageReady=false,packagePending=false;
  const install=(names:string[],prefix:string)=>{
    let changed=false;
    for(const name of names){if(loaded[name])continue;try{const family=wx.loadFont!(prefix+name+'.ttf');if(family){loaded[name]=family;changed=true;}}catch{/* Retain a readable local fallback. */}}
    if(changed){setWebFonts({...loaded,display:loaded.display??loaded.sans,homeInterface:loaded.homeInterface??loaded.sans});redraw();}
  };
  const retry=()=>{
    if(now()<retryAt||loaded.calligraphy&&loaded.sans&&(!wx.loadSubpackage||packageReady&&loaded.display&&loaded.sans700&&loaded.homeInterface))return;
    install(['calligraphy','sans'],'art/fonts/');
    if(packageReady)install(['display','sans700','homeInterface'],'web-fonts/');
    retryAt=now()+30000;
    if(wx.loadSubpackage&&!packageReady&&!packagePending){
      packagePending=true;
      try{wx.loadSubpackage({name:'web-fonts',success(){packageReady=true;packagePending=false;install(['display','sans700','homeInterface'],'web-fonts/');},fail(){packagePending=false;}});}catch{packagePending=false;}
    }
  };
  retry();return retry;
}
