import type { WxRuntime } from './wechat.js';
import { setWebFonts } from '../ui/web-render.js';

// Keep the entire UI on two font families: Noto Sans SC (ordinary UI, titles,
// numbers, bold) and Ma Shan Zheng (limited calligraphic accents).
export function installWebFonts(wx: Pick<WxRuntime, 'loadFont'|'loadSubpackage'>, redraw:()=>void=()=>{}, now:()=>number=Date.now): ()=>void {
  if (!wx.loadFont) return ()=>{};
  const loaded: Record<string, string> = {};
  let retryAt=0,packageReady=false,packagePending=false;
  const install=(names:string[],prefix:string)=>{
    let changed=false;
    for(const name of names){if(loaded[name])continue;try{const family=wx.loadFont!(prefix+name+'.ttf');if(family){loaded[name]=family;changed=true;}}catch{/* Retain a readable local fallback. */}}
    if(changed){setWebFonts({...loaded,display:loaded.sans,homeInterface:loaded.sans});redraw();}
  };
  const retry=()=>{
    if(now()<retryAt||loaded.calligraphy&&loaded.sans&&(!wx.loadSubpackage||packageReady&&loaded.sans700))return;
    install(['calligraphy','sans'],'art/fonts/');
    if(packageReady)install(['sans700'],'web-fonts/');
    retryAt=now()+30000;
    if(wx.loadSubpackage&&!packageReady&&!packagePending){
      packagePending=true;
      try{wx.loadSubpackage({name:'web-fonts',success(){packageReady=true;packagePending=false;install(['sans700'],'web-fonts/');},fail(){packagePending=false;}});}catch{packagePending=false;}
    }
  };
  retry();return retry;
}
