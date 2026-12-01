import type { WxRuntime } from './wechat.js';
import { setWebFonts } from '../ui/web-render.js';

// Two licensed local families cover ordinary UI without downloading font packages.
export function installWebFonts(wx: Pick<WxRuntime, 'loadFont'|'loadSubpackage'>, redraw:()=>void=()=>{}, now:()=>number=Date.now): ()=>void {
  if (!wx.loadFont) return ()=>{};
  const loaded: Record<string, string> = {};
  let retryAt=0;
  const retry=()=>{
    if(now()<retryAt||loaded.calligraphy&&loaded.sans)return;
    let changed=false;
    for(const name of ['calligraphy','sans']){
      if(loaded[name])continue;
      try{const family=wx.loadFont!('art/fonts/'+name+'.ttf');if(family){loaded[name]=family;changed=true;}}catch{/* Preserve the platform fallback. */}
    }
    retryAt=now()+30000;
    if(changed){setWebFonts({...loaded,display:loaded.calligraphy,homeInterface:loaded.sans});redraw();}
  };
  retry();return retry;
}
