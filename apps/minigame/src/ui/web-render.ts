import { dealCard, paintDealCard } from '../../../web/src/deal-card.js';
import { soundEnabled } from '../../../web/src/audio-catalog.js';
import {CORE_ACTION_STYLE as actionStyle} from '../../../web/src/core-action-style.js';
import {paintAssassinationSword} from '../../../web/src/assassination-sword.js';
import {compactSeatRestrictions,seatCornerBadgeLayout} from '../../../web/src/seat-status-layout.js';
import {theme, paper, blueCard, redCard, greenCard, goldButton} from './theme.js';
import {ScrollRasterCache} from './scroll-raster-cache.js';
import {hasLinearScrollGeometry} from './scroll-layout-cache.js';
import {sceneMotion} from './motion.js';
export function strokeFrame(ctx:CanvasRenderingContext2D){ctx.stroke();}
import {blurBackdrop} from './backdrop.js';
import {setDocumentTextMeasurer,measureWebText} from './web-document-layout.js';
import type { Artwork } from './assets.js';
import { hitTest, wrapText, textGraphemes, type HitRegion, type SafeViewport } from './layout.js';
import { paintVoteStamp, stampBox } from '../../../web/src/vote-stamp.js';
import { resultHeroGeometry, layoutWebScreen, type WebNode, type WebLayout } from './web-layout.js';
import type { ScreenModel } from './widgets.js';

// Scheme B1 font system: Noto Sans SC (UI, titles, numbers) + Ma Shan Zheng (limited calligraphic accents)
// + native system monospace (codes/IDs only) + native system sans 400 (player UGC nicknames for uniform weight).
const systemSans = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,-apple-system,sans-serif';
const monoFont = '"SF Mono","Menlo","Consolas",ui-monospace,monospace';
const cnSans = '"Noto Sans SC",' + systemSans;
const cnKaiti = '"Ma Shan Zheng","STKaiti","Kaiti SC",' + cnSans;
const documentWidths=new Map<string,number>();
let backdropFactory:(()=>HTMLCanvasElement)|undefined,fontRevision=0;
const disabledTreasureButtons=new Map<string,HTMLCanvasElement>();
const backdrops=new WeakMap<HTMLCanvasElement,{key:string;canvas:HTMLCanvasElement}>();
export function setBackdropCanvasFactory(factory:()=>HTMLCanvasElement){backdropFactory=factory;}
function drawBlurredBackdrop(canvas:HTMLCanvasElement,ctx:CanvasRenderingContext2D,v:SafeViewport,underlay:ScreenModel,artwork?:Artwork,reuseOnly=false){
  const factory=backdropFactory??(canvas.ownerDocument?()=>canvas.ownerDocument.createElement('canvas'):undefined);if(!factory)return;
  const key=JSON.stringify([underlay,v.width,v.height,v.top,v.bottom,artwork?.revision??0,fontRevision]);let cached=backdrops.get(canvas);
  if(cached?.key!==key&&reuseOnly)return false;
  if(cached?.key!==key){const buffer=cached?.canvas??factory();buffer.width=Math.max(1,Math.round(v.width*.4));buffer.height=Math.max(1,Math.round(v.height*.4));const bc=buffer.getContext('2d');if(!bc||!bc.getImageData||!bc.putImageData)return;
    try{bc.drawImage(canvas,0,0,canvas.width,canvas.height,0,0,buffer.width,buffer.height);const pixels=bc.getImageData(0,0,buffer.width,buffer.height);if(!pixels?.data)return;blurBackdrop(pixels.data,buffer.width,buffer.height);bc.putImageData(pixels,0,0);}catch{return;}cached={key,canvas:buffer};backdrops.set(canvas,cached);}
  ctx.drawImage(cached.canvas,0,0,v.width,v.height);return true;
}
let sans = cnSans;
let homeInterface = cnSans;
let nativeSans=false;
const sansWeights:Record<string,string>={};
let display = cnSans;
let calligraphy = '"Ma Shan Zheng",' + cnKaiti;
export function webFontRevision(){return fontRevision;}
export function setWebFonts(fonts: { homeInterface?:string;sans500?:string;sans600?:string;sans700?:string;sans?: string; display?: string; calligraphy?: string }) {
  documentWidths.clear();disabledTreasureButtons.clear();fontRevision++;
  if(fonts.sans){sans=JSON.stringify(fonts.sans)+','+cnSans;nativeSans=true;}
  for(const key of ['sans500','sans600','sans700'] as const)if(fonts[key])sansWeights[key.slice(4)]=JSON.stringify(fonts[key])+','+cnSans;
  // Unify display & homeInterface onto sans so the entire app renders in at most 2 font families.
  homeInterface = sans;
  display = sans;
  if (fonts.calligraphy) calligraphy = JSON.stringify(fonts.calligraphy) + ',' + cnKaiti;
}
function familyForFace(face:WebNode['fontFace']='sans'){
  if(face==='calligraphy')return calligraphy;
  if(face==='system')return systemSans;
  if(face==='mono')return monoFont;
  return sans;
}
function resolvedFont(family:string,size:number,weight:string){
  if(family===systemSans||family===monoFont)return {font:weight+' '+size+'px '+family,narrowDot:false};
  const sansWeight=String(Math.min(700,Math.max(400,Math.round(Number(weight)/100)*100)));
  const useFamily=family===sans&&nativeSans?(sansWeights[sansWeight]??sans):family;
  const useWeight=family===sans&&!nativeSans?sansWeight:'400';
  return {font:useWeight+' '+size+'px '+useFamily,narrowDot:family===sans};
}
const clamp = (a: number, value: number, b: number) => Math.max(a, Math.min(value,b));

function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 14) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.arc(x+w-r,y+r,r,-Math.PI/2,0);
  ctx.lineTo(x+w,y+h-r);ctx.arc(x+w-r,y+h-r,r,0,Math.PI/2);
  ctx.lineTo(x+r,y+h);ctx.arc(x+r,y+h-r,r,Math.PI/2,Math.PI);
  ctx.lineTo(x,y+r);ctx.arc(x+r,y+r,r,Math.PI,Math.PI*1.5);ctx.closePath();
}
function cornerRect(ctx:CanvasRenderingContext2D,n:WebNode,tl:number,tr:number,br:number,bl:number) {
  const {x,y,width:w,height:h}=n;
  ctx.beginPath();ctx.moveTo(x+tl,y);ctx.lineTo(x+w-tr,y);ctx.quadraticCurveTo(x+w,y,x+w,y+tr);
  ctx.lineTo(x+w,y+h-br);ctx.quadraticCurveTo(x+w,y+h,x+w-br,y+h);ctx.lineTo(x+bl,y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-bl);
  ctx.lineTo(x,y+tl);ctx.quadraticCurveTo(x,y,x+tl,y);ctx.closePath();
}
function fill(ctx: CanvasRenderingContext2D, n: WebNode, color: string | CanvasGradient, radius = 14, border = theme.border) {
  rect(ctx, n.x, n.y, n.width, n.height, radius); ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = border; ctx.lineWidth = n.selected ? 2 : 1; strokeFrame(ctx);
  if(radius>=10&&n.width>=60&&n.height>=32&&['button','choice','tab','panel'].includes(n.kind)){ctx.save();ctx.shadowBlur=0;ctx.shadowOffsetY=0;rect(ctx,n.x,n.y,n.width,n.height,radius);ctx.clip();ctx.fillStyle='rgba(255,255,255,.075)';ctx.fillRect(n.x+radius*.6,n.y+1,n.width-radius*1.2,1);ctx.fillStyle='#6b4b1f16';ctx.fillRect(n.x+radius*.5,n.y+n.height-3,n.width-radius,2);ctx.restore();}
}
const gradientCache=new WeakMap<CanvasRenderingContext2D,Map<string,CanvasGradient>>();
function gradient(ctx: CanvasRenderingContext2D, n: WebNode, colors: string[],angle=155) {
  let cache=gradientCache.get(ctx);if(!cache){cache=new Map();gradientCache.set(ctx,cache);}const key=JSON.stringify([n.x,n.y,n.width,n.height,colors,angle]);const cached=cache.get(key);if(cached)return cached;
  const rad=angle*Math.PI/180,dx=Math.sin(rad),dy=-Math.cos(rad),length=Math.abs(n.width*dx)+Math.abs(n.height*dy),cx=n.x+n.width/2,cy=n.y+n.height/2;
  const value = ctx.createLinearGradient(cx-dx*length/2,cy-dy*length/2,cx+dx*length/2,cy+dy*length/2);
  colors.forEach((color, index) => value.addColorStop(index / (colors.length - 1), color));if(cache.size>=256)cache.clear();cache.set(key,value); return value;
}
function inlineWidth(ctx:CanvasRenderingContext2D,value:string,size:number,narrowDot=false){return ctx.measureText(value).width-(narrowDot?(value.match(/·/g)?.length??0)*(ctx.measureText('·').width-size*.24072):0);}
function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, width: number, size = 14, color = theme.text, align: CanvasTextAlign = 'center', family = sans, weight = '400', spacing = 0, preserveFamily=false) {
  value=value.replace(/[\ufe0e\ufe0f]/g,'');
  // Respect the caller's display/calligraphy choice; packaged fonts provide a local fallback.
  ctx.textAlign=align;ctx.textBaseline='middle';const resolved=resolvedFont(family,size,weight);
  ctx.font=resolved.font;ctx.fillStyle=color;
  let glyphs = textGraphemes(value);
  const narrowDot=resolved.narrowDot,displayDot=family===display||family===calligraphy;
  const measure = () => inlineWidth(ctx,glyphs.join(''),size,narrowDot) + Math.max(0,glyphs.length-1)*spacing;
  if(measure()>width){
    const ellipsisWidth=inlineWidth(ctx,'…',size,narrowDot);
    while(glyphs.length&&measure()+ellipsisWidth+(glyphs.length?spacing:0)>width)glyphs.pop();
    if(ellipsisWidth<=width)glyphs.push('…');
  }
  if(spacing||(narrowDot||displayDot)&&glyphs.includes('·')) {
    let px=x-(align==='center'?measure()/2:align==='right'?measure():0);
    ctx.textAlign='left';for(const char of glyphs){if(displayDot&&char==='·'){const advance=ctx.measureText(char).width;ctx.save();ctx.font='400 '+size+'px Arial, sans-serif';ctx.textAlign='center';ctx.fillText(char,px+advance/2,y);ctx.restore();}else if(narrowDot&&char==='·'){ctx.fillText(char,px,y,size*.24072);}else ctx.fillText(char,px,y);px+=inlineWidth(ctx,char,size,narrowDot)+spacing;}
  } else ctx.fillText(glyphs.join(''),x,y);

}
function outlinedText(ctx:CanvasRenderingContext2D,value:string,x:number,y:number,width:number,size:number,color:string,family:string,spacing=0){
  ctx.save();ctx.shadowBlur=0;ctx.shadowOffsetY=0;
  const halo=size>=24?1.2:.85;
  for(const [dx,dy] of [[-halo,0],[halo,0],[0,-halo],[0,halo],[-halo,-halo],[halo,halo]])text(ctx,value,x+dx!,y+dy!,width,size,'#fff6db','center',family,'400',spacing,true);
  text(ctx,value,x,y,width,size,color,'center',family,'400',spacing,true);ctx.restore();
}
function circle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string | CanvasGradient, line = theme.border) {
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = line; ctx.lineWidth = 1.5; strokeFrame(ctx);
}
function paperAvatar(path: string) {
  return path === 'emblems/cards.png' ? 'symbols/cards-ink.png' : path;
}
function portrait(ctx: CanvasRenderingContext2D, n: WebNode, artwork?: Artwork, round = false) {
  const x = n.x, y = n.y, width = n.width, height = n.height;
  ctx.save();
  if (round) { circle(ctx, x + width / 2, y + height / 2, width / 2, theme.background,n.team==='blue'?'#38bdf8':n.team==='red'?'#f87171':theme.border); ctx.clip(); }
  else { rect(ctx, x, y, width, height, 12); ctx.clip(); }
  const img = n.image ? artwork?.get(paperAvatar(n.image)) : undefined;
  if (img?.width && img.height) {
    const scale = Math.max(width / img.width, height / img.height);
    ctx.drawImage(img as CanvasImageSource, x + (width - img.width * scale) / 2, y + (height - img.height * scale) / 2, img.width * scale, img.height * scale);
  } else { ctx.fillStyle = theme.background; ctx.fillRect(x, y, width, height); text(ctx, '☯', x + width / 2, y + height / 2, width, Math.min(42, width / 2), theme.accent); }
  ctx.restore();
  if (round && n.kind==='seat') {
    ctx.beginPath();ctx.arc(x+width/2,y+height/2,width/2,0,Math.PI*2);ctx.strokeStyle=n.team==='blue'?'#38bdf8':n.team==='red'?'#f87171':theme.border;ctx.lineWidth=1;strokeFrame(ctx);
  } else if (round) {
    for (const inset of [0, 5, -5]) { ctx.beginPath(); ctx.arc(x + width / 2, y + height / 2, width / 2 + inset, 0, Math.PI * 2); ctx.strokeStyle = inset === 0 ? theme.accent : theme.rule; ctx.lineWidth = inset === 0 ? 3 : 1; strokeFrame(ctx); }
  } else { rect(ctx, x, y, width, height, 12); ctx.strokeStyle = n.team === 'blue' ? '#5ef2ff88' : '#ef444488'; strokeFrame(ctx); }
}
function art(ctx: CanvasRenderingContext2D, artwork: Artwork | undefined, name: string, x: number, y: number, w: number, h: number) {
  const img = artwork?.get('symbols/' + name + '.png');
  if (img) ctx.drawImage(img as CanvasImageSource,x,y,w,h);
}
function shadow(ctx: CanvasRenderingContext2D, color = theme.shadow, blur = 12, dy = 4) { ctx.shadowColor=color; ctx.shadowBlur=Math.min(blur,5); ctx.shadowOffsetY=Math.min(dy,2); }
function edge(ctx: CanvasRenderingContext2D, n: WebNode, r=14) {
  rect(ctx,n.x+1.5,n.y+1.5,n.width-3,n.height-3,r);ctx.strokeStyle='rgba(255,230,160,.24)';ctx.lineWidth=1;strokeFrame(ctx);
}
function arenaFill(ctx: CanvasRenderingContext2D,n:WebNode) {
  rect(ctx,n.x,n.y,n.width,n.height,20);ctx.save();ctx.clip();
  ctx.translate(n.x+n.width/2,n.y+n.height/2);ctx.scale(n.width/2,n.height/2);
  const value=ctx.createRadialGradient?.(0,0,0,0,0,Math.SQRT2);
  if(value?.addColorStop){value.addColorStop(0,theme.background);value.addColorStop(.6,theme.panel);value.addColorStop(1,theme.inset);ctx.fillStyle=value;}
  else ctx.fillStyle=theme.background;
  ctx.fillRect(-1,-1,2,2);ctx.restore();
  rect(ctx,n.x,n.y,n.width,n.height,20);ctx.strokeStyle=theme.rule;ctx.lineWidth=1;strokeFrame(ctx);
}
function utilityFill(ctx:CanvasRenderingContext2D,n:WebNode) {
  const {x,y,width:w,height:h}=n;
  ctx.save();ctx.beginPath();ctx.moveTo(x+4,y);ctx.lineTo(x+w-4,y);ctx.lineTo(x+w,y+h/2);ctx.lineTo(x+w-4,y+h);ctx.lineTo(x+4,y+h);ctx.lineTo(x,y+h/2);ctx.closePath();ctx.clip();
  // CSS clips the rectangular border to this hexagon; it does not stroke its diagonals.
  fill(ctx,n,gradient(ctx,n,[theme.panel,theme.background]),6,'#e5b567');ctx.restore();
}
function rule(ctx: CanvasRenderingContext2D,n:WebNode,color='rgba(212,163,89,.4)') {ctx.beginPath();ctx.moveTo(n.x,n.y);ctx.lineTo(n.x+n.width,n.y);ctx.strokeStyle=color;ctx.lineWidth=1;strokeFrame(ctx);}

/** Preserve the full portrait width and its proportions on tall native screens.
 * Extra height belongs to the sky/cloud bands, never to a horizontal crop of the faces. */
function drawHomeArtwork(ctx:CanvasRenderingContext2D,img:CanvasImageSource & {width:number;height:number},x:number,y:number,width:number,height:number){
 const sky=img.height*.15,portraits=img.height*.5,portraitHeight=Math.min(height,portraits*width/img.width);
 const skyHeight=(height-portraitHeight)*.3,cloudHeight=height-skyHeight-portraitHeight;
 if(skyHeight>0)ctx.drawImage(img,0,0,img.width,sky,x,y,width,skyHeight);
 ctx.drawImage(img,0,sky,img.width,portraits,x,y+skyHeight,width,portraitHeight);
 if(cloudHeight>0)ctx.drawImage(img,0,sky+portraits,img.width,img.height-sky-portraits,x,y+skyHeight+portraitHeight,width,cloudHeight);
}
function homeControl(ctx:CanvasRenderingContext2D,n:WebNode,radius:number,active=false){
  const join = n.id === 'join' || n.id === 'invitation';
  const colors = join ? ['#0ea5e9', '#0284c7', '#075985']
    : n.id === 'create' ? ['#f59e0b', '#b45309', '#92400e']
    : active || n.selected ? goldButton : paper;
  fill(ctx,n,gradient(ctx,n,colors,180),radius,join ? '#bae6fd' : theme.border);
}
function soundIcon(ctx: CanvasRenderingContext2D, x:number,y:number,muted=true,color=theme.goldInk) {
  ctx.save();ctx.strokeStyle=color;ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x-6,y-3);ctx.lineTo(x-3,y-3);ctx.lineTo(x+1,y-6);ctx.lineTo(x+1,y+6);ctx.lineTo(x-3,y+3);ctx.lineTo(x-6,y+3);ctx.closePath();ctx.stroke();ctx.beginPath();if(muted){ctx.moveTo(x+4,y-3);ctx.lineTo(x+9,y+3);ctx.moveTo(x+9,y-3);ctx.lineTo(x+4,y+3);}else{ctx.arc(x+1,y,5,-.8,.8);ctx.moveTo(x+7.27,y-6.46);ctx.arc(x+1,y,9,-.8,.8);}ctx.stroke();ctx.restore();
}
function drawSeatMicBadge(ctx: CanvasRenderingContext2D, x: number, y: number, state: 'live'|'speaking'|'muted'|'unjoined') {
  const r = 9, cx = x + r, cy = y + r;
  ctx.save();
  if (state === 'speaking') {
    ctx.beginPath(); ctx.arc(cx, cy, r + 2.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.6)'; ctx.lineWidth = 1.5; strokeFrame(ctx);
    shadow(ctx, 'rgba(74, 222, 128, 0.8)', 8, 0);
  } else if (state === 'live') {
    shadow(ctx, 'rgba(34, 197, 94, 0.5)', 6, 0);
  } else if (state === 'muted') {
    shadow(ctx, 'rgba(239, 68, 68, 0.4)', 5, 0);
  } else {
    shadow(ctx, theme.shadow, 3, 1);
  }
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  if (state === 'speaking') { ctx.fillStyle = theme.greenWash; ctx.strokeStyle = '#4ade80'; }
  else if (state === 'live') { ctx.fillStyle = theme.greenWash; ctx.strokeStyle = '#22c55e'; }
  else if (state === 'muted') { ctx.fillStyle = theme.redWash; ctx.strokeStyle = '#ef4444'; }
  else { ctx.fillStyle = theme.panel; ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)'; }
  ctx.fill(); ctx.lineWidth = 1.3;
  if (state === 'unjoined') ctx.setLineDash([2, 2]);
  strokeFrame(ctx); ctx.setLineDash([]); ctx.restore();

  ctx.save();
  const iconColor = state === 'speaking' || state === 'live' ? theme.success : state === 'muted' ? theme.danger : theme.muted;
  ctx.strokeStyle = iconColor; ctx.fillStyle = iconColor; ctx.lineWidth = 1.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.rect(cx - 1.8, cy - 4.2, 3.6, 5.5);
  if (state === 'live' || state === 'speaking') ctx.fill(); else strokeFrame(ctx);
  ctx.beginPath(); ctx.arc(cx, cy - 1, 3.5, 0, Math.PI, false); strokeFrame(ctx);
  ctx.beginPath(); ctx.moveTo(cx, cy + 2.5); ctx.lineTo(cx, cy + 4.5);
  ctx.moveTo(cx - 2.5, cy + 4.5); ctx.lineTo(cx + 2.5, cy + 4.5); strokeFrame(ctx);
  if (state === 'muted' || state === 'unjoined') {
    ctx.beginPath(); ctx.moveTo(cx - 4.5, cy - 4.5); ctx.lineTo(cx + 4.5, cy + 4.5);
    ctx.lineWidth = 1.4; ctx.strokeStyle = state === 'muted' ? '#ef4444' : '#64748b'; strokeFrame(ctx);
  }
  ctx.restore();
}
// CSS filters and opacity apply to the completed button (including text), not each paint operation.
function drawDisabledTreasure(ctx:CanvasRenderingContext2D,n:WebNode){
  const factory=backdropFactory??(ctx.canvas?.ownerDocument?()=>ctx.canvas.ownerDocument.createElement('canvas'):undefined);if(!factory)return false;
  const pad=24,scale=2,key=JSON.stringify([fontRevision,n.text,n.width,n.height,n.fontSize]);let buffer=disabledTreasureButtons.get(key);
  if(!buffer){try{buffer=factory();buffer.width=Math.ceil((n.width+pad*2)*scale);buffer.height=Math.ceil((n.height+pad*2)*scale);const bc=buffer.getContext('2d');if(!bc?.getImageData||!bc.putImageData)return false;
    bc.scale(scale,scale);const node={...n,x:pad,y:pad};shadow(bc,'#f5a62373',16,4);fill(bc,node,gradient(bc,node,goldButton,135),10,'#ffe599');bc.shadowColor='transparent';text(bc,n.text,pad+n.width/2,pad+n.height/2,n.width-12,n.fontSize??14,'#240a08','center',sans,'700');
    const pixels=bc.getImageData(0,0,buffer.width,buffer.height);if(!pixels?.data)return false;for(let i=0;i<pixels.data.length;i+=4){const gray=pixels.data[i]!*.2126+pixels.data[i+1]!*.7152+pixels.data[i+2]!*.0722;for(let c=0;c<3;c++)pixels.data[i+c]=pixels.data[i+c]!*.4+gray*.6;}bc.putImageData(pixels,0,0);
    if(disabledTreasureButtons.size>=8)disabledTreasureButtons.delete(disabledTreasureButtons.keys().next().value!);disabledTreasureButtons.set(key,buffer);
    }catch{return false;}
  }
  ctx.save();ctx.globalAlpha*=.45;ctx.drawImage(buffer,n.x-pad,n.y-pad,buffer.width/scale,buffer.height/scale);ctx.restore();return true;
}
const skinSurfaces: Record<string, string[]> = {
  'social-primary': goldButton, 'gold-button': goldButton, 'dragon-button': goldButton,
  'cyan-button': blueCard, 'social-chat': blueCard, 'captain-banner': blueCard,
  'social-remove': redCard, 'warning': redCard, 'failure-hero': redCard,
  'success-hero': greenCard, 'submitted': greenCard, 'input': [theme.field, theme.background],
  'setting': paper, 'dialog-frame': paper, 'card': paper, 'sound-frame': paper,
};

function registrationIcon(ctx:CanvasRenderingContext2D,id:string,x:number,y:number) {
  ctx.save();ctx.translate(x,y);
  ctx.lineWidth=1.9;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=theme.goldInk;
  if(id==='registration:wechat'){
    for(const [dx,dy,scale] of [[-3,-2,1],[5,3,.82]] as const){
      ctx.save();ctx.translate(dx,dy);ctx.scale(scale,scale);
      ctx.fillStyle='#09ad16';ctx.beginPath();
      ctx.moveTo(-9,0);ctx.bezierCurveTo(-9,-10,9,-10,9,0);
      ctx.bezierCurveTo(9,5,4,8,-2,7);ctx.lineTo(-6,9);ctx.lineTo(-5,6);
      ctx.quadraticCurveTo(-9,4,-9,0);ctx.closePath();
      ctx.strokeStyle='#fffdf8';ctx.stroke();ctx.fill();
      for(const eye of [-3,3]){ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(eye,-1.5,1.1,0,Math.PI*2);ctx.fill();}
      ctx.restore();
    }
  }else if(id==='registration:custom'){
    ctx.beginPath();ctx.moveTo(-9,9);ctx.lineTo(-8,4);ctx.lineTo(4,-8);
    ctx.quadraticCurveTo(6,-10,8,-8);ctx.quadraticCurveTo(10,-6,8,-4);
    ctx.lineTo(-4,8);ctx.closePath();ctx.stroke();
    ctx.strokeStyle=theme.rule;ctx.beginPath();ctx.moveTo(-2,9);ctx.lineTo(9,9);ctx.stroke();
  }else{
    ctx.strokeStyle='#b45309';ctx.lineWidth=2.2;
    for(const flip of [1,-1]){
      ctx.save();ctx.scale(1,flip);ctx.beginPath();
      ctx.moveTo(-9,5);ctx.lineTo(-6,5);ctx.bezierCurveTo(-3,5,2,-5,5,-5);
      ctx.lineTo(10,-5);ctx.moveTo(7,-8);ctx.lineTo(10,-5);ctx.lineTo(7,-2);
      ctx.stroke();ctx.restore();
    }
  }
  ctx.restore();
}

function drawDocumentNode(ctx:CanvasRenderingContext2D,n:WebNode,model:ScreenModel,artwork?:Artwork) {
  if(n.kind==='hitbox'||n.skin==='hitbox')return;
  if(n.skin==='table-toolbar-frame'){ctx.save();shadow(ctx,theme.shadow,16,4);fill(ctx,n,gradient(ctx,n,paper,160),n.height/2,theme.border);ctx.restore();edge(ctx,n,n.height/2);return;}
  const cx=n.x+n.width/2,cy=n.y+n.height/2;
  const family=familyForFace(n.fontFace);

  const heading = n.skin === 'section-title' || n.skin === 'page-heading' || n.id.endsWith('-title');
  const color = n.tone === 'red' ? theme.danger : n.tone === 'green' ? theme.success
    : n.tone === 'blue' ? theme.blue : n.tone === 'muted' ? theme.muted
    : heading ? theme.heading : n.tone === 'gold' ? theme.goldInk : theme.text;
  const write=(value:string,x:number,y:number,w:number,size=n.fontSize??13,align:CanvasTextAlign=n.align??'center',font=family,weight=n.weight??'400',c=color)=>text(ctx,value,x,y,w,size,c,align,font,weight,n.letterSpacing??0);
  if(n.skin==='account-version'){
    const lines=n.lines??[n.text];
    lines.forEach((line,i)=>write(line,cx,cy+14*(i-(lines.length-1)/2),n.width-2,11,'center',sans));
    return;
  }
  const setupSurface=model.web?.page==='setup';
  if(setupSurface&&n.id==='setup-title')fill(ctx,n,'#fefcf5f5',8,'transparent');
  if(setupSurface&&['setup-roster-note','setup-roster-bonus'].includes(n.id))fill(ctx,n,'#fefcf5ed',8,'transparent');
  if(setupSurface&&n.id==='setup-brawl-blind')fill(ctx,n,'#fefcf5ed',8,'transparent');
  if(setupSurface&&n.id==='setup-role-preview'){const width=Math.min(n.width,measureWebText(n.text,n.fontSize??14,n.fontFace??'sans')+16);fill(ctx,{...n,width},'#fefcf5ed',8,'#d6bd7e99');}
  if(n.skin==='reading-sheet'){fill(ctx,n,'#fefcf5f5',14,'#d8bc70');return;}
  if(n.skin==='match-id'){
    circle(ctx,n.x+4,cy-7,3.5,'#22b76c','#22b76c');
    write(n.text,n.x+11,cy-7,n.width-11,n.width<94?12:13,'left',/^房号/.test(n.text)?monoFont:sans,'700','#78350f');
    write(n.detail??'',n.x,cy+8,n.width,10,'left',sans,'500','#6a4629');
    return;
  }
  if(n.skin==='match-tool'){
    fill(ctx,n,'#fffaf0',8,'#cf9f34');
    write(n.text,cx,cy,n.width-4,n.fontSize,'center',sans,'700','#4a2510');
    if(n.count){
      circle(ctx,n.x+n.width-3,n.y+3,7,'#b71c36','#fffaf0');
      write(String(Math.min(99,n.count)),n.x+n.width-3,n.y+3,13,9,'center',sans,'700','#fff');
    }
    return;
  }
  if(n.skin==='table-compact-room'){
    const raw=n.text.replace(/^房号\s*/,''),isPractice=raw==='幻境演练';
    fill(ctx,n,'#fefcf5f5',5,theme.border);write(isPractice?'试玩':raw,cx,n.y+9,n.width,10,'center',isPractice?sans:monoFont,isPractice?'600':'700',theme.text);
    write(String(model.web?.room?.settings.playerCount??'')+'人',cx,n.y+22,n.width,8,'center',sans,'400',theme.muted);return;
  }
  if(n.skin==='practice-seats-header'){fill(ctx,n,'#fefcf5',12,'transparent');return;}
  if(n.skin==='practice-seat-row'){
    const p=n.practiceSeat!,ink=n.selected?'#fffaf0':'#382713';
    fill(ctx,n,n.selected?gradient(ctx,n,['#b45309','#78350f'],180):'#fffaf0',8,n.selected?'#d4af37':'#d7c18a');
    write(p.seat+'号',n.x+8,cy,28,11,'left',sans,'600',ink);
    write(p.nickname,n.x+44,cy,p.nicknameWidth,13,'left',systemSans,'400',ink);
    if(!p.bonusRoleName)write(p.roleName,n.x+p.roleX,cy,p.roleWidth,13,'left',sans,'600',ink);
    if(n.selected)write('当前',n.x+p.markX,cy,30,11,'left',sans,'700',ink);return;
  }
  if(n.skin==='practice-seat-info'){
    const ink=n.selected?'#fffaf0':'#78350f';write(n.text,n.x,cy,n.width-12,13,'left',sans,'600',ink);write('◇',n.x+n.width-10,cy,10,11,'left',sans,'700',ink);return;
  }
  if(n.skin==='orbit-metadata-hitbox')return;
  if(n.skin==='phase-summary'){
    fill(ctx,n,'#fefcf5ed',8,'#d8bc70');const lines=n.lines??[n.text],lh=n.lineHeight??18;
    lines.forEach((line,i)=>write(line,cx,cy+(i-(lines.length-1)/2)*lh,n.width-8,12,'center',sans,n.weight??'600',n.tone==='red'?theme.danger:theme.text));return;
  }
  if(n.skin==='tool-action'){
    ctx.save();if(n.disabled)ctx.globalAlpha=.55;
    const status=n.detail==='status';
    fill(ctx,n,status?'#fefcf580':n.tone==='red'?'#fff1f2':n.primary?gradient(ctx,n,goldButton,180):theme.background,status?8:10,n.tone==='red'?'#e7a3a8':status?'transparent':theme.rule);
    const lines=n.lines??[n.text],lh=n.lineHeight??20;
    lines.forEach((line,i)=>write(line,cx,cy+(i-(lines.length-1)/2)*lh,n.width-20,n.fontSize??14,'center',family,n.weight??'600',n.tone==='red'?theme.danger:theme.text));ctx.restore();return;
  }
  if(n.skin==='setup-c-frame'){fill(ctx,n,gradient(ctx,n,['#fffdf6f5','#f7eedaf5'],160),14,'#d1b76e');return;}
  if(n.skin==='setup-c-select'){
    fill(ctx,n,n.selected?gradient(ctx,n,['#b45309','#78350f'],180):'#fffaf0ed',10,n.selected?'#fde68a':'transparent');
    write(n.text,cx,cy,n.width-12,n.fontSize??14,'center',sans,'700',n.selected?'#fffbeb':'#5b3619');return;
  }
  if(n.skin==='setup-c-tab'){
    fill(ctx,n,n.selected?gradient(ctx,n,['#b45309','#78350f'],180):'#fefbf2',10,n.selected?'#fde68a':'#b99b55');
    write(n.text,cx,cy,n.width-14,n.fontSize??14,'center',sans,'700',n.selected?'#fffbeb':'#633c1a');return;
  }
  if(n.skin==='setup-c-submit'||n.skin==='setup-c-practice'){
    const main=n.skin==='setup-c-submit';fill(ctx,n,main?gradient(ctx,n,['#f2a50f','#be6507'],180):'#fffaf0f5',14,main?'#ffe9a4':'#c9ac65');
    write(n.text,cx,cy,n.width-16,n.fontSize??16,'center',sans,'700',main?'#351b08':'#795024');return;
  }
  if(n.skin==='setup-c-count'){
    circle(ctx,cx,cy,n.width/2-.75,n.selected?gradient(ctx,n,['#b45309','#78350f'],180):'#fffaf0',n.selected?'#fde68a':'#b99b4c');
    write(n.text,cx,cy,n.width-5,n.fontSize??18,'center',display,'600',n.selected?'#fffbeb':'#4c2e14');return;
  }
  if(n.skin==='setup-c-field'){
    const size=n.fontSize??13,value=n.detail??'',labelW=measureWebText(n.text,size,'sans','600'),fieldW=Math.min(246,n.width-labelW-8),fieldX=n.x+n.width-fieldW,fieldH=36,fieldY=cy-fieldH/2,arrowW=30,arrowX=fieldX+fieldW-arrowW;
    write(n.text,n.x,cy,labelW+.2,size,'left',sans,'600','#382713');
    ctx.save();rect(ctx,fieldX,fieldY,fieldW,fieldH,9);ctx.fillStyle='#fffdf6';ctx.fill();ctx.clip();
    ctx.fillStyle=gradient(ctx,{...n,x:arrowX,y:fieldY,width:arrowW,height:fieldH},['#b45309','#78350f'],180);ctx.fillRect(arrowX,fieldY,arrowW,fieldH);ctx.restore();
    ctx.save();rect(ctx,fieldX,fieldY,fieldW,fieldH,9);ctx.strokeStyle='#967337';ctx.lineWidth=1.5;strokeFrame(ctx);
    ctx.beginPath();ctx.moveTo(arrowX+10,cy-2.5);ctx.lineTo(arrowX+15,cy+2.5);ctx.lineTo(arrowX+20,cy-2.5);ctx.strokeStyle='#fffbeb';ctx.lineWidth=2.2;ctx.lineCap='round';ctx.lineJoin='round';strokeFrame(ctx);ctx.restore();
    write(value,fieldX+10,cy,fieldW-arrowW-20,size,'left',sans,'600','#382713');return;
  }
  if(n.skin==='setup-c-toggle'){
    ctx.save();if(n.disabled)ctx.globalAlpha=.6;
    const critical=n.tone==='red';
    write(n.text,n.x,n.detail?n.y+16:cy,n.width-42,n.fontSize??13,'left',sans,critical?'700':n.weight??'500',critical?theme.danger:'#382713');
    if(n.detail)write(n.detail,n.x,n.y+33,n.width-42,11,'left',sans,'400','#8a6b43');
    const sw=34,sh=20,sx=n.x+n.width-sw;fill(ctx,{...n,x:sx,y:cy-sh/2,width:sw,height:sh},n.selected?'#176b7b':'#969a90',10,'transparent');
    circle(ctx,sx+(n.selected?sw-sh/2:sh/2),cy,8,'#fffdf5','transparent');ctx.restore();return;
  }
  if(n.skin==='setup-c-access'){
    fill(ctx,n,gradient(ctx,n,['#fffdf6f5','#f7eedaf5'],160),14,'#d1b76e');write(n.text,n.x+12,n.y+20,n.width-85,13,'left',sans,'600','#382713');
    write(n.detail??'',n.x+12,n.y+44,n.width-90,12,'left',sans,'400','#886b44');
    fill(ctx,{...n,x:n.x+n.width-66,y:n.y+18,width:54,height:30},'#f3e5c1',8,'#d5bb79');write('更改 ›',n.x+n.width-39,n.y+33,48,12,'center',sans,'600','#7e4b14');return;
  }
  if(n.skin==='setup-select'){
    fill(ctx,n,n.selected?gradient(ctx,n,['#e1f0f6','#cce7f0'],180):'#fefcf5f2',12,n.selected?'#b89d45':'#d6bd7e');
    write(n.text,cx,cy,n.width-20,n.fontSize??14,'center',sans,'600',n.selected?'#163f50':theme.text);return;
  }
  if(n.skin==='setup-submit'){fill(ctx,n,gradient(ctx,n,['#078da4','#006a80'],180),12,'#f6d77e');write(n.text,cx,cy,n.width-24,n.fontSize??16,'center',sans,'700','#fff7dc');return;}
  if(n.skin==='setup-link'){const width=Math.min(n.width,measureWebText(n.text,n.fontSize??12.5,'sans','600')+24);fill(ctx,{...n,x:cx-width/2,y:cy-13,width,height:26},'#fefcf5ed',10,'#d6bd7e99');write(n.text,cx,cy,n.width-16,n.fontSize??12.5,'center',sans,'600',theme.goldInk);return;}
  if(n.skin==='setup-setting'){
    fill(ctx,n,'#fefcf5f0',10,theme.rule);
    write(n.text,n.x+12,n.y+17,n.width-78,n.fontSize??13,'left',sans,'600',theme.text);
    const lines=n.lines??[n.detail??''];lines.forEach((line,i)=>write(line,n.x+12,n.y+36+i*16,n.width-84,11,'left',sans,'400',theme.muted));
    const sw=42,sh=25,sx=n.x+n.width-sw-12,sy=cy-sh/2;fill(ctx,{...n,x:sx,y:sy,width:sw,height:sh},n.selected?'#0f766e':'#b2aaa0',13,'transparent');circle(ctx,sx+(n.selected?sw-sh/2:sh/2),cy,sh/2-2,'#fffdf7','transparent');return;
  }
  if(n.skin==='setup-caption'){const width=Math.min(n.width,measureWebText(n.text,n.fontSize??14,'display')+16);fill(ctx,{...n,width},'#fefcf5ed',8,'#d6bd7e99');write(n.text,n.x+8,cy,n.width-8,n.fontSize??14,'left',display,'600',theme.heading);return;}
  if(n.skin==='setup-note'){fill(ctx,n,'#fefcf5e8',10,'#d6bd7e99');return;}
  if(n.skin==='score-bar'){
    fill(ctx,n,'#fefcf5e8',10,'#d6bd7e99');
    const parsed=n.detail?JSON.parse(n.detail) as {parts:string[];widths:number[];rejections?:number;maxRejections?:number}:undefined;
    if(!parsed){write(n.text,cx,cy,n.width-12,11,'center',sans,'600',theme.muted);return;}
    const {parts,widths,rejections=0,maxRejections=5}=parsed;
    const gap=6,totalW=widths.reduce((s,v)=>s+v,0)+gap*(parts.length-1);
    let px=Math.max(n.x+8,cx-totalW/2);
    for(const [i,part] of parts.entries()){
      if(i===0){
        const m=/^(护经\s*)(\d+:\d+)(\s*群妖)$/.exec(part);
        if(m){
          const w1=measureWebText(m[1]!,11,'sans','700'),w2=measureWebText(m[2]!,11,'sans','700'),w3=measureWebText(m[3]!,11,'sans','700');
          write(m[1]!,px,cy,w1+1,11,'left',sans,'700',theme.blue);
          write(m[2]!,px+w1,cy,w2+1,11,'left',sans,'700',theme.text);
          write(m[3]!,px+w1+w2,cy,w3+1,11,'left',sans,'700',theme.danger);
        }else write(part,px,cy,widths[i]!+1,11,'left',sans,'600',theme.text);
      }else if(i===6){
        const camps=part.split(/\s+/);let cx2=px;
        camps.forEach((camp,j)=>{
          const cw=measureWebText(camp,11,'sans','700');
          write(camp,cx2,cy,cw+2,11,'left',sans,'700',j?theme.danger:theme.blue);
          cx2+=cw+5;
        });
      }else if(i===2){
        write(part,px,cy,widths[i]!+2,11,'left',sans,rejections>=maxRejections-1?'700':'600',rejections>=maxRejections-1?theme.danger:theme.muted);
      }else{
        write(part,px,cy,widths[i]!+2,11,'left',sans,'500',theme.muted);
      }
      px+=widths[i]!+gap;
    }
    return;
  }
  if(n.skin==='waiting-summary'){fill(ctx,n,'#fefcf5e8',10,'#d6bd7e99');write(n.text,cx,cy,n.width-14,n.fontSize??11,'center',sans,'500',theme.muted);return;}
  if(n.skin==='waiting-secondary'){fill(ctx,n,'#fefcf5ed',12,theme.rule);write(n.text,cx,cy,n.width-20,n.fontSize??14,'center',sans,'600',theme.goldInk);return;}
  if(n.skin==='consent-check'){
    const color=n.selected?'#00664f':theme.goldInk;
    fill(ctx,{...n,x:n.x+1,y:cy-8,width:16,height:16},n.selected?color:'#fffdf7',4,color);
    if(n.selected){
      ctx.save();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();
      ctx.moveTo(n.x+4,cy);ctx.lineTo(n.x+8,cy+4);ctx.lineTo(n.x+14,cy-4);ctx.stroke();ctx.restore();
    }
    write(n.text,n.x+22,cy,n.width-22,12,'left',sans,'500',theme.text);return;
  }
  if(n.skin==='consent-link'){
    write('《'+n.text+'》',cx,cy,n.width,12,'center',sans,'600','#075b88');return;
  }
  if(n.skin==='chat-inline-trigger'){
    fill(ctx,n,gradient(ctx,n,['#0891b2','#155e75'],135),Math.min(12,n.height/2),'#cffafe');
    write(n.text,cx,cy,n.width-10,n.fontSize??12,'center',sans,n.weight??'700','#ffffff');
    if(n.count&&n.count>0){circle(ctx,n.x+n.width-4,n.y+4,6,'#ef4444','#ffffff');}
    return;
  }
  if(n.skin==='compact-ballot-chip'||n.skin==='compact-task-chip'){
    const bg=n.tone==='green'?'#ecfdf5':n.tone==='red'?'#fef2f2':n.tone==='gold'?'#fffbeb':'#f5f0e6';
    const border=n.tone==='green'?'#6ee7b7':n.tone==='red'?'#fca5a5':n.tone==='gold'?'#fcd34d':theme.rule;
    const ink=n.tone==='green'?'#065f46':n.tone==='red'?'#991b1b':n.tone==='gold'?'#92400e':theme.muted;
    fill(ctx,n,bg,5,border);
    write(n.text,cx,cy,n.width-6,n.fontSize??11,'center',systemSans,'400',ink);return;
  }
  if(n.skin==='compact-state-pill'){
    const bg=n.tone==='green'?'#dcfce7':n.tone==='red'?'#fee2e2':'#fef3c7';
    const border=n.tone==='green'?'#86efac':n.tone==='red'?'#fca5a5':'#fcd34d';
    const ink=n.tone==='green'?'#166534':n.tone==='red'?'#991b1b':'#92400e';
    fill(ctx,n,bg,10,border);
    write(n.text,cx,cy,n.width-8,n.fontSize??11,'center',sans,'700',ink);return;
  }
  if(n.skin==='home-alert'){
    fill(ctx,n,'#fffaf0fa',12,theme.rule);
    const lines=n.lines??[n.text],rightPad=n.badge?88:44,avatarPad=n.image?36:0;
    if(n.image){
      circle(ctx,n.x+23,cy,15,theme.background,theme.border);
      const avatar=artwork?.get(paperAvatar(n.image));
      if(avatar?.width){
        ctx.save();ctx.beginPath();ctx.arc(n.x+23,cy,14,0,Math.PI*2);ctx.clip();
        ctx.drawImage(avatar as CanvasImageSource,n.x+9,cy-14,28,28);ctx.restore();
      }else write('友',n.x+23,cy,24,13,'center',sans,'500',theme.goldInk);
    }
    lines.forEach((line,i)=>write(line,n.x+11+avatarPad,cy+(i-(lines.length-1)/2)*19,n.width-rightPad-avatarPad,13,'left',systemSans,'400',n.id==='error'?theme.danger:theme.text));
    if(n.badge)write(n.badge+' ×',n.x+n.width-39,cy,70,11.5,'center',sans,'700',theme.goldInk);
    else write('×',n.x+n.width-17,cy,24,20,'center',sans,'700',theme.goldInk);
    return;
  }
  if(n.skin==='auth-tab'){ctx.save();shadow(ctx,theme.shadow,12,0);fill(ctx,n,n.selected?gradient(ctx,n,['#b45309','#78350f'],180):'#fdf8eb',8,n.selected?theme.border:theme.rule);ctx.shadowBlur=0;write(n.text,cx,cy,n.width-16,n.fontSize??13.5,'center',sans,n.weight??'700',n.selected?'#fffbeb':theme.goldInk);ctx.restore();return;}
  if(n.skin==='admin-audit-frame'||n.skin==='admin-audit-player'){fill(ctx,n,'transparent',n.skin==='admin-audit-frame'?8:6,theme.rule);return;}
  if(n.skin==='admin-replay-header'){ctx.save();cornerRect(ctx,n,13,13,0,0);ctx.fillStyle=theme.background;ctx.fill();rule(ctx,{...n,y:n.y+n.height,height:1},theme.rule);ctx.restore();return;}
  if(n.skin==='admin-replay-frame'||n.skin==='admin-replay-result'){fill(ctx,n,n.skin==='admin-replay-frame'?theme.panel:theme.background,n.skin==='admin-replay-frame'?14:10,theme.rule);return;}
  if(n.skin?.startsWith('chat-')){
    const skin=n.skin;
    if(skin==='chat-sheet'){ctx.save();shadow(ctx,theme.shadow,32,-8);fill(ctx,n,gradient(ctx,n,paper,180),20,theme.border);ctx.restore();return;}
    if(skin==='chat-handle'){fill(ctx,n,theme.rule,2,'transparent');return;}
    if(skin==='chat-tactical'||skin==='chat-input-bar'){fill(ctx,n,skin==='chat-tactical'?theme.inset:theme.background,0,'transparent');ctx.fillStyle=skin==='chat-tactical'?'#ffd87533':'#ffd87540';ctx.fillRect(n.x,n.y,n.width,1);return;}
    if(skin==='chat-copy'){const c=n.tone==='blue'?theme.blue:n.tone==='gold'?theme.goldInk:n.id==='chat-empty'?theme.muted:n.id==='chat-tactical-label'?theme.goldInk:theme.muted;(n.lines??[n.text]).forEach((line,i)=>write(line,n.align==='center'?cx:n.x,n.y+(n.lineHeight??18)/2+i*(n.lineHeight??18),n.width,n.fontSize,n.align??'left',sans,n.weight,c));return;}
    if(skin==='chat-bubble'){fill(ctx,n,theme.field,6,'transparent');(n.lines??[n.text]).forEach((line,i)=>write(line,n.x+8,n.y+12.1+i*18.2,n.width-16,13,'left',sans,'400',theme.text));return;}
    ctx.save();if(n.disabled)ctx.globalAlpha*=.58;
    const bg=skin==='chat-send'?(n.disabled?theme.inset:gradient(ctx,n,[theme.gold,'#e6a728'],135)):skin==='chat-quick'?'#ffd8751a':skin==='chat-input'?theme.field:theme.panel;
    fill(ctx,n,bg,skin==='chat-close'?15:skin==='chat-quick'?14:19,skin==='chat-send'?'transparent':theme.rule);
    if(skin==='chat-quick'&&n.lines){const lineHeight=n.lineHeight??18;n.lines.forEach((line,i)=>write(line,cx,cy+(i-(n.lines!.length-1)/2)*lineHeight,n.width-24,n.fontSize,'center',sans,n.weight,theme.goldInk));ctx.restore();return;}
    write(n.text,skin==='chat-input'?n.x+12:cx,cy,skin==='chat-input'?n.width-24:n.width-12,n.fontSize,skin==='chat-input'?'left':'center',sans,n.weight,skin==='chat-send'?(n.disabled?theme.muted:'#2b0e01'):n.muted?theme.muted:theme.goldInk);ctx.restore();return;
  }
  const playerCaption=(seat:number|undefined,name:string,px:number,py:number,pw:number,size:number)=>{
    const number=String(seat)+'号',value=number+' '+name,chars=textGraphemes(value),glyphWidth=(char:string,i:number)=>measureWebText(char,size,i<number.length?'sans':'system',i<number.length?'700':'400');
    let visible=chars.length,total=chars.reduce((sum,char,i)=>sum+glyphWidth(char,i),0),truncated=total>pw;
    if(truncated){total+=measureWebText('…',size,'system');while(visible&&total>pw){visible--;total-=glyphWidth(chars[visible]!,visible);}}
    let at=px-total/2;for(let i=0;i<visible;i++){const char=chars[i]!,cw=glyphWidth(char,i);write(char,at,py,cw+.1,size,'left',i<number.length?sans:systemSans,i<number.length?'700':'400',i<number.length?theme.goldInk:theme.text);at+=cw;}
    if(truncated)write('…',at,py,measureWebText('…',size,'system')+.1,size,'left',systemSans,'400',theme.text);
  };
  const box=(skin=n.skin)=>{
    let radius=skin==='vote-prompt'?999:skin==='profile-frame'?18:n.id==='overlayClose'&&model.web?.document?.kind==='identity'&&n.primary?10:skin==='treasure-frame'?18:skin==='preference-submit'?22:skin==='auth-frame'?24:skin==='auth-tab'?6:skin==='quiet-button'?24:skin==='sound-frame'?24:skin==='account-profile'?20:skin==='preset-card'||skin==='history-card'?18:skin==='social-tab'?10:skin==='social-code'?16:skin==='social-primary'?8:skin==='social-remove'?24:skin==='social-chat'?8:['dialog-frame'].includes(skin??'')?24:skin==='page-heading'?0:skin==='vote-frame'?18:['pill','tabs','button','gold-button','dragon-button'].includes(skin??'')?24:skin==='input'?14:skin==='voter-chip'?5:12;
    const colorsNow = skinSurfaces[skin ?? ''] ?? (n.primary || skin === 'social-tab' && n.selected ? goldButton : n.selected ? blueCard : paper);
    ctx.save();if(['profile-frame','sound-frame','auth-frame','dialog-frame','vote-frame','card','gold-button','pill','button','social-primary','social-chat','social-remove','social-tab'].includes(skin??''))shadow(ctx,skin==='gold-button'?'#f5a62373':theme.shadow,['profile-frame','dialog-frame','sound-frame','auth-frame'].includes(skin??'')?24:skin==='gold-button'?16:12,['profile-frame','dialog-frame','sound-frame','auth-frame'].includes(skin??'')?8:4);
    fill(ctx,skin==='vote-frame'?{...n,selected:true}:n,gradient(ctx,n,colorsNow,skin==='dialog-frame'?180:skin==='sound-frame'?145:skin==='vote-frame'?175:['gold-button','social-primary','social-tab','social-chat'].includes(skin??'')?135:155),skin==='guide-step'?6:radius,skin==='social-chat' || n.selected && colorsNow === blueCard ? theme.blue : skin==='social-remove' ? theme.danger : theme.border);ctx.restore();
    if(['profile-frame','dialog-frame','sound-frame','auth-frame'].includes(skin??'')){ctx.save();rect(ctx,n.x+1,n.y+1,n.width-2,n.height-2,radius-1);const edge=ctx.createLinearGradient(0,n.y,0,n.y+n.height);edge.addColorStop(0,'#e6f1fa26');edge.addColorStop(.2,'#c6d9e410');edge.addColorStop(1,'#c6d9e408');ctx.strokeStyle=edge;ctx.lineWidth=1;strokeFrame(ctx);ctx.restore();}
  };
  const image=(path:string|undefined,x:number,y:number,w:number,h:number,round=false)=>{
    const img=path?artwork?.get(paperAvatar(path)):undefined;
    ctx.save();if(round){ctx.beginPath();ctx.arc(x+w/2,y+h/2,w/2,0,Math.PI*2);ctx.clip();}
    if(img?.width&&img.height){const scale=Math.max(w/img.width,h/img.height);ctx.drawImage(img as CanvasImageSource,x+(w-img.width*scale)/2,y+(h-img.height*scale)/2,img.width*scale,img.height*scale);}else {ctx.fillStyle=theme.background;ctx.fillRect(x,y,w,h);art(ctx,artwork,'cards-ink',x+w*.2,y+h*.2,w*.6,h*.6);}
    ctx.restore();
  };
  if(n.skin==='registration-options'){fill(ctx,n,'#fffdf8',14,theme.border);return;}
  if(n.skin==='registration-option'){
    const tx=n.x+51,end=n.x+n.width-22,space=end-tx-16;
    if(n.id!=='registration:wechat'){
      ctx.fillStyle='#efdbb4';ctx.fillRect(n.x+1,n.y,n.width-2,.8);
    }
    if(n.image){
      image(n.image,n.x+10,cy-16,32,32,true);
      write(n.text,tx,cy-9,space,11,'left',sans,'500',theme.goldInk);
      write(n.detail??'',tx,cy+8,space,14,'left',systemSans,'400',theme.text);
    }else{
      registrationIcon(ctx,n.id,n.x+26,cy);
      const labelWidth=measureWebText(n.text,14,'sans','700');
      const next=tx+labelWidth+9;
      write(n.text,tx,cy,space,14,'left',sans,'700','#432508');
      if(n.badge){
        fill(ctx,{...n,x:next,y:cy-9,width:38,height:18},'#ffe09b',9,'transparent');
        write(n.badge,next+19,cy,35,11,'center',sans,'700',theme.goldInk);
      }else if(n.detail)write(n.detail,next,cy,space-labelWidth-9,12,'left',sans,'400',theme.muted);
    }
    ctx.save();ctx.lineWidth=1.7;ctx.lineCap='round';ctx.lineJoin='round';
    if(n.selected){
      circle(ctx,end,cy,9,'#00664f','transparent');
      ctx.strokeStyle='#fff';ctx.beginPath();ctx.moveTo(end-4,cy);ctx.lineTo(end-1,cy+3);ctx.lineTo(end+4,cy-3);
    }else{
      ctx.strokeStyle=theme.goldInk;ctx.beginPath();ctx.moveTo(end-2,cy-5);ctx.lineTo(end+2,cy);ctx.lineTo(end-2,cy+5);
    }
    ctx.stroke();ctx.restore();return;
  }
  if(n.skin==='orbit-canvas')return;
  if(n.skin==='pantao-table'){
    const img=artwork?.get(n.image!);
    if(img?.width&&img.height){
      const scale=Math.min(n.width/img.width,n.height/img.height);
      const width=img.width*scale,height=img.height*scale;
      ctx.save();ctx.translate(cx,cy);ctx.rotate((n.rotation??0)*Math.PI/180);
      ctx.drawImage(img as CanvasImageSource,-width/2,-height/2,width,height);ctx.restore();
    }
    return;
  }
  if(n.skin==='core-utility'){
    const colors=['role','rematch'].includes(n.id)?['#b45309','#78350f']:n.id==='treasures'?['#0369a1','#075985']:['history','openReplay'].includes(n.id)?['#0f766e','#115e59']:['guide','practiceSeats'].includes(n.id)?['#7e22ce','#4c1d95']:['#be123c','#881337'];
    ctx.save();if(n.disabled)ctx.globalAlpha=.6;shadow(ctx,theme.shadow,5,2);fill(ctx,n,gradient(ctx,n,colors,180),10,'#fde68a');ctx.fillStyle='#ffffff44';ctx.fillRect(n.x+8,n.y+2,n.width-16,1);write(n.text,cx,cy,n.width-8,n.fontSize??12,'center',display,'700','#fff7df');
    if(n.count&&n.count>0){circle(ctx,n.x+n.width-4,n.y+4,5,'#ef4444','#ffffff');}
    ctx.restore();return;
  }
  if(n.skin==='compact-result'){
    const info=JSON.parse(n.detail??'{}') as {won?:boolean;self?:string;reason?:string};
    fill(ctx,n,gradient(ctx,n,n.team==='red'?redCard:n.team==='blue'?greenCard:paper),14,theme.border);
    const tight=n.height<45;
    const detailChip=n.width>=210&&Boolean(info.self);
    const rightReserve=detailChip?Math.min(130,measureWebText(info.self!,10.5,'sans','700')+56):24;
    write(n.text,n.x+12,n.y+(tight?11:17),n.width-rightReserve,tight?16:20,'left',display,'700',info.won?theme.success:theme.danger);
    if(detailChip){
      const label=info.self!+' · 详情 ›',cw=Math.min(126,measureWebText(label,10.5,'sans','700')+14);
      fill(ctx,{...n,x:n.x+n.width-cw-8,y:n.y+(tight?4:7),width:cw,height:19},'#fffaf0eb',9,theme.border);
      write(label,n.x+n.width-cw/2-8,n.y+(tight?13.5:16.5),cw-8,10.5,'center',sans,'700',theme.goldInk);
    }
    if(n.assassination){
      const {actor,verb,target,targetTeam}=n.assassination;
      const targetInk=targetTeam==='blue'?'#075c91':targetTeam==='red'?'#a00e24':theme.text;
      const parts=[[actor,theme.text],[verb,'#773360'],[target,targetInk]] as const;
      ctx.save();
      ctx.font=resolvedFont(sans,n.height<40?11:12,'700').font;
      ctx.textAlign='left';ctx.textBaseline='middle';
      const widths=parts.map(([label])=>ctx.measureText(label).width);
      const total=widths.reduce((a,b)=>a+b,0),available=n.width-24;
      const gap=clamp(2,(available-total)/2,5);
      // Fit the whole sentence together so the target never gets an ellipsis.
      ctx.translate(n.x+12,n.y+(tight?27:42));
      if(total+2*gap>available)ctx.scale(available/(total+2*gap),1);
      let x=0;
      parts.forEach(([label,color],i)=>{ctx.fillStyle=color;ctx.fillText(label,x,0);x+=widths[i]!+gap;});
      ctx.restore();return;
    }
    write(info.reason??'',n.x+12,n.y+(tight?27:42),n.width-24,tight?10:12,'left',sans,'500',theme.text);return;
  }
  if(n.skin==='orbit-seat'){
    const d=n.avatarSize??44,py=n.y,nameH=18,nameSize=n.fontSize??12,roleSize=n.roleFontSize??11,wellY=py+d+22;
    const ink=n.team==='blue'?theme.blue:n.team==='red'?theme.danger:theme.text;
    if(n.roleText){
      fill(ctx,{...n,y:wellY,height:16},'#fefcf5ed',4,'transparent');write(n.roleText,cx,wellY+8,n.width,roleSize,'center',sans,'600',ink);
    }else{
      const restrictions=compactSeatRestrictions(n.criticalStatuses??[]),auxiliary=(n.auxiliaryStatuses??[]).filter(label=>label!=='×2'||!restrictions.includes('禁投'));
      const labels=[...restrictions,...auxiliary],widths=labels.map(label=>measureWebText(label,10,'sans','700')+6),gap=2;
      let x=cx-(widths.reduce((sum,width)=>sum+width,0)+Math.max(0,labels.length-1)*gap)/2;
      labels.forEach((label,index)=>{const width=widths[index]!,critical=restrictions.includes(label);fill(ctx,{...n,selected:false,x,y:wellY,width,height:15},critical?(label==='禁投'?'#6e345e':'#a91e43'):'#5c451e',4,'#fff0c9');write(label,x+width/2,wellY+7.5,width-6,10,'center',sans,'700','#fffaf0');x+=width+gap;});
    }
    if(n.micState==='speaking'){
      const t=(model.web?.animationTime??0)/220;
      const pulse1=1+0.5*(1+Math.sin(t));
      const pulse2=1+0.5*(1+Math.sin(t+Math.PI/2));
      ctx.save();
      ctx.beginPath();ctx.arc(cx,py+d/2,d/2+3+pulse1*3.5,0,Math.PI*2);ctx.strokeStyle='#22c55e';ctx.lineWidth=1.5;ctx.globalAlpha=Math.max(0.15,0.45*(1-pulse1/2.5));strokeFrame(ctx);
      ctx.beginPath();ctx.arc(cx,py+d/2,d/2+1.5+pulse2*1.5,0,Math.PI*2);ctx.strokeStyle='#16a34a';ctx.lineWidth=2.5;ctx.globalAlpha=0.85;strokeFrame(ctx);
      ctx.restore();
    }
    circle(ctx,cx,py+d/2,d/2,theme.background,n.selected?'#6d28d9':n.team==='blue'?'#2563eb':n.team==='red'?'#be123c':theme.border);
    if(n.online===false){ctx.save();ctx.globalAlpha=0.55;image(n.image,cx-d/2+1,py+1,d-2,d-2,true);ctx.restore();circle(ctx,cx+d/2-5,py+d-5,5,'#64748b','#ffffff');}
    else image(n.image,cx-d/2+1,py+1,d-2,d-2,true);
    if(n.selected){
      ctx.save();ctx.beginPath();ctx.arc(cx,py+d/2,d/2-2.5,0,Math.PI*2);ctx.strokeStyle='#fefcf5';ctx.lineWidth=2;strokeFrame(ctx);
      ctx.beginPath();ctx.arc(cx,py+d/2,d/2-1,0,Math.PI*2);ctx.strokeStyle='#6d28d9';ctx.lineWidth=3;strokeFrame(ctx);ctx.restore();
    }
    const corners=seatCornerBadgeLayout(d),avatarX=cx-d/2;
    if(n.assassinationTarget)paintAssassinationSword(ctx,avatarX,py,d);
    const corner=(kind:'captain'|'vote',symbol:string,surface:string,foreground:string)=>{
      const anchor=corners[kind],x=avatarX+anchor.x,y=py+anchor.y,size=corners.size;
      circle(ctx,x+size/2,y+size/2,size/2,surface,kind==='captain'?'#fefcf5':'#fff8df');
      if(kind==='captain'){
        ctx.save();ctx.strokeStyle=foreground;ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(x+3.5,y+5);ctx.lineTo(x+6,y+8);ctx.lineTo(x+8.5,y+3.5);ctx.lineTo(x+11,y+8);ctx.lineTo(x+13.5,y+5);ctx.lineTo(x+12,y+12.5);ctx.lineTo(x+5,y+12.5);ctx.closePath();strokeFrame(ctx);ctx.restore();
      }else write(symbol,x+size/2,y+size/2,size-3,12,'center',sans,'700',foreground);
    };
    if(n.badge?.includes('队长'))corner('captain','','#78350f','#fefcf5');
    if(n.badge==='房主'){
      fill(ctx,{...n,x:cx-15,y:py-2,width:30,height:15},'#78350f',7,'#eac568');
      write('房主',cx,py+5.5,26,10,'center',sans,'700','#fff8df');
    }
    const vote:Record<string,[string,string]>={'赞成':['✓','#146d42'],'反对':['×','#a11d3b'],'弃权':['−','#674c18'],'已投':['▣','#4f5268'],'已出牌':['▣','#4f5268']};
    if(n.detail&&vote[n.detail]){const [symbol,surface]=vote[n.detail]!;corner('vote',symbol,surface,'#ffffff');}
    const numberX=cx-d/2+10;
    const isSpeaking=n.micState==='speaking';
    fill(ctx,{...n,x:numberX-10,y:py+d-12,width:22,height:12},isSpeaking?'#15803d':theme.background,3,isSpeaking?'#4ade80':theme.rule);
    write(String(n.count)+'号',numberX+1,py+d-6,22,10,'center',sans,'700',isSpeaking?'#ffffff':theme.goldInk);
    if(n.micState)drawSeatMicBadge(ctx,Math.min(n.x+n.width-18,cx+d/2-9),py+d-16,n.micState);
    const captainName=n.badge?.includes('队长');
    fill(ctx,{...n,y:py+d+2,height:nameH},captainName?'#78350f':'#fefcf5ed',5,captainName?'#d4af37':'transparent');
    write(n.text,cx,py+d+2+nameH/2,n.width-4,nameSize,'center',systemSans,'400',captainName?'#fefcf5':n.selfPlayer?theme.blue:theme.text);
    return;
  }
  if(n.skin==='compact-captain'){fill(ctx,n,gradient(ctx,n,blueCard),12,theme.border);const d=Math.min(34,n.height-8);image(n.image,n.x+8,cy-d/2,d,d,true);write(n.text,n.x+d+18,cy,n.width-d-26,n.fontSize??13,'left',systemSans,'400',theme.goldInk);return;}
  if(n.skin==='compact-vote-token'){const d=Math.min(34,n.height-20);image(n.image,cx-d/2,n.y+1,d,d,true);write(String(n.count)+'号 '+n.text,cx,n.y+d+11,n.width-4,11,'center',systemSans,'400',n.selected?theme.blue:theme.text);return;}
  if(n.skin==='room-chat-bubble'){ctx.save();shadow(ctx,theme.shadow,16,4);fill(ctx,n,theme.background,8,theme.border);ctx.restore();ctx.beginPath();ctx.moveTo(cx-6,n.y+n.height);ctx.lineTo(cx+6,n.y+n.height);ctx.lineTo(cx,n.y+n.height+6);ctx.closePath();ctx.fillStyle=theme.gold;ctx.fill();(n.lines??[n.text]).forEach((line,i)=>write(line,cx,n.y+6.5+8.1+i*16.2,n.width-20,12,'center',sans,'600',theme.text));return;}
  if(n.skin==='select-menu'){fill(ctx,n,theme.background,4,theme.border);return;}
  if(n.skin==='select-option'){fill(ctx,{...n,selected:false},n.selected?theme.blueWash:theme.background,0,'transparent');write(n.text,n.x+10,cy,n.width-20,13,'left',sans,'400',theme.text);return;}
  if(n.skin==='admin-textarea'){fill(ctx,{...n,selected:false},theme.background,8,theme.rule);(n.lines??[n.text]).forEach((line,i)=>write(line,n.x+12,n.y+16+i*20,n.width-24,13.5,'left',family,'400',n.selected?theme.text:theme.muted));return;}
  if(n.skin==='admin-broadcast-check'){fill(ctx,{...n,selected:false,x:n.x+4,y:cy-6.5,width:13,height:13},n.selected?theme.blueSelected:theme.field,2,'#999');if(n.selected)write('✓',n.x+10.5,cy,12,11,'center',sans,'700',theme.text);const lines=n.lines??[n.text];lines.forEach((line,i)=>write(line,n.x+27,cy+(i-(lines.length-1)/2)*19.5,n.width-27,13,'left',family,'400',theme.text));return;}
  if(n.skin==='admin-select'||n.skin==='web-select'){const web=n.skin==='web-select';fill(ctx,n,theme.field,web?14:8,theme.rule);write(n.text,n.x+12,cy,n.width-32,web?16:13.5,'left',family,'400',theme.text);ctx.beginPath();ctx.moveTo(n.x+n.width-12,cy-2);ctx.lineTo(n.x+n.width-8,cy+2);ctx.lineTo(n.x+n.width-4,cy-2);ctx.strokeStyle=theme.muted;ctx.lineWidth=1.5;strokeFrame(ctx);return;}
  if(n.skin==='identity-return'){ctx.save();shadow(ctx,theme.shadow,10,3);fill(ctx,n,gradient(ctx,n,goldButton,135),10,'#ffe599');write(n.text,cx,cy,n.width-16,14,'center',sans,'700','#1e0908');ctx.restore();return;}
  if(n.skin==='admin-room-heading'){(n.lines??[n.text]).forEach((line,i)=>text(ctx,line,n.x,n.y+(i?29+(i-1)*16:11),n.width,16,theme.text,'left',display,'700',.5));return;}
  if(n.skin==='admin-special-card'){fill(ctx,n,'transparent',8,theme.rule);return;}
  if(n.skin==='dashed-rule'){ctx.save();ctx.setLineDash([3,3]);rule(ctx,n,theme.rule);ctx.restore();return;}
  if(n.skin==='admin-rule'){rule(ctx,n,theme.rule);return;}
  if(n.skin==='admin-password-frame'){fill(ctx,n,'transparent',12,theme.rule);return;}
  if(n.skin==='admin-radio'){circle(ctx,n.x+7,cy,6.5,n.selected?theme.blueSelected:theme.field,'#9b9b9b');if(n.selected)circle(ctx,n.x+7,cy,2.5,'#3b3b3b','transparent');write(n.text,n.x+20,cy,n.width-20,12.5,'left',family,'600',theme.muted);return;}
  if(n.skin==='admin-count'){ctx.save();ctx.lineWidth=1.5;circle(ctx,cx,cy,Math.min(16,n.width/2),n.selected?theme.blueWash:theme.background,n.selected?'#a5f3fc':theme.border);if(n.selected)circle(ctx,cx,cy,Math.min(16,n.width/2)+4,'transparent','#a5f3fc');ctx.restore();write(n.text,cx,cy,n.width,13,'center',family,'600');return;}
  if(n.skin==='admin-toggle'){rule(ctx,{...n,y:n.y+n.height+4},'#d6c29766');write(n.text,n.x,cy,n.width-56,13,'left',family,'600',theme.muted);fill(ctx,{...n,selected:false,x:n.x+n.width-40,y:cy-11,width:40,height:22},n.selected?theme.success:'#a99c88',11,n.selected?'#a5f3fc':'#b8c5cf');circle(ctx,n.x+n.width-(n.selected?12:28),cy,8,theme.field,'transparent');return;}
  if(n.skin==='admin-friend-row'){fill(ctx,n,theme.background,6,'transparent');return;}
  if(n.skin==='admin-web-input'){fill(ctx,n,theme.background,14,theme.rule);ctx.save();ctx.beginPath();ctx.rect(n.x+12,n.y+1,n.width-24,n.height-2);ctx.clip();write(n.text,n.x+12,cy,10000,13.5,'left',family,'400',n.detail==='placeholder'?theme.muted:theme.text);ctx.restore();return;}

  if(n.skin==='admin-table-head'||n.skin==='admin-table-cell'){const head=n.skin==='admin-table-head';ctx.fillStyle=head?theme.inset:theme.background;ctx.fillRect(n.x,n.y,n.width,n.height);rule(ctx,{...n,y:n.y+n.height},theme.rule);write(n.text,n.x+14,cy,n.width-28,n.fontSize??13,'left',family,n.weight??(head?'600':'400'),head?theme.muted:n.tone==='gold'?theme.goldInk:n.tone==='green'?theme.success:n.tone==='muted'?theme.muted:theme.text);return;}
  if(n.skin==='admin-user-code'){fill(ctx,n,'#ffd8751f',4,theme.rule);write(n.text,cx,cy,n.width-10,12,'center',monoFont,'400',theme.goldInk);return;}
  if(n.skin==='admin-ban-badge'){fill(ctx,n,'#f8717126',4,'#f8717166');write(n.text,cx,cy,n.width-12,11,'center',family,'600',theme.danger);return;}
  if(n.skin==='admin-membership'){fill(ctx,n,n.selected?'#d4a35926':'#38bdf81a',4,n.selected?theme.rule:'#38bdf833');write(n.text,cx,cy,n.width-6,11,'center',family,'600',n.selected?theme.goldInk:theme.blue);return;}
  if(n.skin?.startsWith('admin-')&&n.skin!=='admin-replay-identity'){
    const skin=n.skin,primary=skin==='admin-primary',banner=skin==='admin-banner',tab=skin==='admin-tab',header=skin==='admin-header',metric=skin==='admin-metric',status=skin==='admin-status';
    const bg=primary ? gradient(ctx,n,goldButton,135) : banner||status ? theme.greenWash
      : tab&&n.selected ? theme.gold : header ? theme.inset : skin==='admin-input' ? theme.field : theme.background;
    ctx.save();if(n.disabled)ctx.globalAlpha=primary?.6:.45;if(n.kind==='button'&&skin!=='admin-input'&&skin!=='admin-checkbox'){ctx.shadowColor=theme.shadow;ctx.shadowBlur=4;ctx.shadowOffsetY=2;}
    if(skin!=='admin-checkbox')fill(ctx,{...n,selected:false},bg,header||skin==='admin-nav'?0:skin==='admin-back'?8:skin==='admin-user-card'?10:status?999:primary||tab||skin==='admin-input'?8:metric||banner||skin==='admin-card'?12:6,banner?'#10b981':status?'#4ade804d':primary?'transparent':n.selected?theme.rule:n.tone==='red'?'#ef444459':header?theme.rule:tab?'transparent':skin==='admin-nav'?theme.rule:skin==='admin-user-card'?theme.rule:skin==='admin-card'?theme.rule:skin==='admin-input'?theme.rule:'#94a3b84d');
    ctx.shadowColor='transparent';
    if(metric){write(n.detail??'',n.x+16,n.y+24,n.width-32,12,'left',sans,'400',theme.muted);write(n.text,n.x+16,n.y+50,n.width-32,24,'left',display,'400',theme.goldInk);}
    else if(n.kind!=='panel'){const lines=n.lines??[n.text],lh=n.lineHeight??20;lines.forEach((line,i)=>{const ty=lines.length>1?n.y+14+i*lh:cy;if(ty<n.y+n.height-4)write(line,lines.length>1||skin==='admin-input'?n.x+12:cx,ty,n.width-(skin==='admin-input'?24:skin==='admin-tool'?5.5:8),n.fontSize??13,lines.length>1||skin==='admin-input'?'left':'center',family,n.weight??(skin==='admin-tool'||skin==='admin-back'||primary||tab?'700':'400'),primary?theme.text:status?theme.success:n.tone==='red'?theme.danger:n.selected?theme.goldInk:theme.muted);});}
    ctx.restore();return;
  }
  if(n.skin==='chapter-option'){fill(ctx,n,theme.background,0,theme.rule);write(n.text,n.x+12,cy,n.width-24,13,'left',sans,'400',theme.text);return;}
  if(n.skin==='plain-summary'){write(n.text,n.x,cy,n.width,13,'left',family,model.web?.document?.adminReplay?'600':'400',theme.goldInk);return;}
  if(n.skin==='battle-section'){fill(ctx,n,theme.background,14,'#c6c8b8a6');return;}
  if(n.skin==='vote-submitted-card'){fill(ctx,n,theme.greenWash,12,'#10b981');return;}
  if(n.skin==='battle-vote-totals'){fill(ctx,n,theme.blueWash,10,'#8dbaca88');return;}
  if(n.skin==='battle-heading'){image('symbols/chronicle-ink.png',n.x,n.y,18,18);write(n.text,n.x+24,n.y+9,n.width-24,15,'left',sans,'700',theme.goldInk);rule(ctx,{...n,y:n.y+n.height},'#d3c59b7a');return;}
  if(n.skin==='battle-card-counts'){const values=n.text.split('|'),labels=values.map((value,i)=>(i?'失败牌':'成功牌')+' × '+value),widths=labels.map(label=>28+measureWebText(label,14,n.fontFace??'sans')),total=widths[0]!+widths[1]!+16;let px=cx-total/2;values.forEach((_,i)=>{const icon={...n,x:px,y:n.y,width:22,height:26};fill(ctx,icon,i?'#602a3755':'#76654055',5,i?'#da8d84':'#d6c298');image('symbols/'+(i?'red-identity':'blue-identity')+'.png',px+3,n.y+3,16,20);write(labels[i]!,px+28,cy,widths[i]!-28+.1,14,'left',family,'400',theme.text);px+=widths[i]!+16;});return;}
  if(n.skin==='round-jump'){fill(ctx,{...n,selected:false},n.selected?theme.panel:theme.background,24,n.selected?theme.border:theme.border);write(n.text,cx,cy,n.width-20,12,'center',sans,'600',theme.muted);return;}
  if(n.skin==='round-navigation'){fill(ctx,n,theme.background,10,theme.rule);return;}
  if(n.skin==='replay-hero'){fill(ctx,n,theme.background,24,theme.border);return;}
  if(n.skin==='replay-captain'){circle(ctx,n.x+20,cy,21,theme.background,theme.border);image(n.image,n.x+1,cy-19,38,38,true);const title=(n.count??'')+'号 '+n.text;const tw=Math.min(n.width-52,measureWebText(title,14,'system','400')+12.1);fill(ctx,{...n,x:n.x+52,y:cy-11,width:tw,height:22},theme.background,999,theme.rule);write(title,n.x+58,cy,tw-12,14,'left',systemSans,'400',theme.goldInk);return;}
  if(n.skin==='replay-direction'){fill(ctx,{...n,width:68},'#f4d99c2e',999,'#f4d99c73');write('本轮领队',n.x+34,cy,50,12.5,'center',family,'700',theme.goldInk);write(n.text,n.x+76,cy,n.width-76,13.5,'left',family,'500',theme.blue);return;}
  if(n.skin==='guide-emblem'){
    if(n.image){
      const name = n.image.slice(8,-4);
      art(ctx,artwork,name==='crown'||name==='chronicle' ? name+'-ink' : name,n.x,n.y,n.width,n.height);
    }
    return;
  }
  if(n.skin==='guide-section'){ctx.save();shadow(ctx,theme.shadow,24,8);fill(ctx,n,gradient(ctx,n,paper,155),22,theme.rule);ctx.restore();edge(ctx,n,22);return;}
  if(n.skin==='guide-victory-blue'||n.skin==='guide-victory-red'){fill(ctx,n,n.skin.endsWith('blue')?theme.blueWash:theme.redWash,12,n.skin.endsWith('blue')?'#557f94':'#946653');return;}
  if(n.skin==='guide-config'){fill(ctx,n,theme.background,10,theme.rule);return;}
  if(n.skin==='guide-mission'){fill(ctx,n,theme.field,4,'transparent');rule(ctx,n,theme.rule);const lines=n.lines??[n.badge??''];lines.forEach((line,i)=>write(line,cx,n.y+3+17.390625*(i+.5),n.width-10,12,'center',sans,'400',theme.muted));write(n.detail??'',cx,n.y+n.height-2-16.671875/2,n.width-10,11.5,'center',sans,'700',theme.blue);return;}
  if(n.skin==='rule'){rule(ctx,n,theme.rule);return;}
  if(n.skin==='current-summary'){fill(ctx,n,theme.background,10,theme.rule);const parts=n.id==='current-round'?n.text.split('    '):n.id==='mission-overview-heading'?n.text.split(' · '):[n.text];if(parts.length>1){write(parts[0]!,n.x+10,cy,n.width-118,n.id==='mission-overview-heading'?16:12,'left',n.id==='mission-overview-heading'?display:sans,'400',theme.goldInk);write(parts[1]!,n.x+n.width-10,cy,112,n.id==='mission-overview-heading'?10.5:12,'right',sans,'400',theme.muted);}else write(n.text,cx,cy,n.width-16,12,'center',sans,'400',theme.goldInk);return;}
  if(n.skin==='text'||n.skin==='section-title'||n.skin==='page-heading') {
    if(n.skin==='page-heading')box('page-heading');
    // These labels sit directly on the illustrated scene, without a parent card.
    if(n.id==='guide-privacy' || n.id==='page-title' && model.web?.document?.brawlMode)
      fill(ctx,{...n,x:n.x-4,width:n.width+8},theme.background,8,theme.rule);
    if(n.skin==='section-title'){const g=ctx.createLinearGradient(n.x,n.y,n.x+n.width,n.y);g.addColorStop(0,theme.panel);g.addColorStop(.5,theme.background);g.addColorStop(1,theme.panel);fill(ctx,n,g,10,'#d9c39266');}
    const lines=n.lines??n.text.split('\n'),lh=n.lineHeight??(n.fontSize??13)*1.5;
    if(n.emphasis?.length){
      const spans=n.emphasis.flatMap(span=>{const start=n.text.indexOf(span.text);return start<0?[]:[{...span,start,end:start+span.text.length}];});let cursor=0;
      lines.forEach((line,i)=>{const start=n.text.indexOf(line,cursor);cursor=Math.max(cursor,start+line.length);const runs:{text:string;weight:string;color:string}[]=[];let offset=start;
        for(const char of line){const span=spans.find(s=>offset>=s.start&&offset<s.end),weight=span?.weight??n.weight??'400',c=span?.color??color,last=runs.at(-1);if(last?.weight===weight&&last.color===c)last.text+=char;else runs.push({text:char,weight,color:c});offset+=char.length;}
        const widths=runs.map(r=>measureWebText(r.text,n.fontSize??13,n.fontFace,r.weight));let px=n.align==='center'?cx-widths.reduce((a,b)=>a+b,0)/2:n.x;
        runs.forEach((r,j)=>{write(r.text,px,n.y+lh/2+i*lh,widths[j]!+.1,n.fontSize??13,'left',family,r.weight,r.color);px+=widths[j]!;});
      });
    }else lines.forEach((line,i)=>write(line,n.align==='left'?n.x:n.align==='right'?n.x+n.width:cx,n.y+lh/2+i*lh,n.width+(lines.length>1?4:0),n.fontSize??13,n.align??'center'));
    return;
  }
  if(n.skin==='result-hero') {
    const info=JSON.parse(n.detail??'{}') as {won?:boolean;self?:string;reason?:string;teams?:{team:string;players:string[]}[]};
    fill(ctx,{...n,selected:true},gradient(ctx,n,paper),22,info.won?'#f3c868':'#c95656');
    const reason=(info.reason??'')+'。',g=resultHeroGeometry(n.width,info.self??'',reason),inner=n.width-32,roleX=g.wrapped?n.x+16:n.x+n.width-16-g.roleW,roleY=n.y+(g.wrapped?74:17.625),titleW=g.wrapped?inner-60:inner-72-g.roleW;
    circle(ctx,n.x+40,n.y+38,24,'#e5b96422',theme.rule);write(info.won?'🏆':'⚖️',n.x+40,n.y+38,42,28);
    text(ctx,info.won?'VICTORY · 你的阵营获胜':'MATCH RESULT · 本局结算',n.x+76,n.y+24.84375,titleW,11,theme.goldInk,'left',sans,'800',.88);
    text(ctx,n.text,n.x+76,n.y+46.5,titleW,22,info.won?theme.goldInk:theme.danger,'left',display,'900',.66);
    const stripY=n.y+14+g.topH+8;
    fill(ctx,{...n,x:n.x+16,y:stripY,width:inner,height:g.verdictH},theme.background,9,theme.rule);
    const tag={...n,x:n.x+27,y:stripY+7,width:85.203125,height:23};
    fill(ctx,tag,n.team==='blue'?gradient(ctx,tag,[theme.field,theme.blueWash],135):n.team==='red'?gradient(ctx,tag,[theme.field,theme.redWash],135):theme.panel,999,n.team==='blue'?'#6cb4ff':n.team==='red'?'#ff8a8a':'transparent');
    write(n.team==='blue'?'🛡️ 蓝方获胜':n.team==='red'?'🗡️ 红方获胜':'⚖️ 未分胜负',tag.x+tag.width/2,tag.y+11.5,tag.width-16,12,'center',sans,'800',n.team==='red'?theme.danger:theme.blue);
    if(g.verdictWrapped)g.reasonLines.forEach((line,i)=>write(line,n.x+27,stripY+38+11.375+i*22.75,inner-22,13,'left',sans,'600',theme.text));
    else write(reason,tag.x+tag.width+8,stripY+18.5,inner-115.203125,13,'left',sans,'600',theme.text);
    fill(ctx,{...n,x:roleX,y:roleY,width:g.roleW,height:40.75},theme.blueWash,10,'#4f9be8');write('我的底牌',roleX+g.roleW-11,roleY+12.25,g.roleW-22,10,'right',sans,'400',theme.muted);write(info.self??'',roleX+g.roleW-11,roleY+26.625,g.roleW-22,13,'right',sans,'700',theme.blue);
    return;

  }
  if(n.skin==='brawl-skill-card'){
    ctx.save();shadow(ctx,'#b453091a',8,2);fill(ctx,n,gradient(ctx,n,['#ffffff','#fbf6e8'],155),12,'#d4af3799');ctx.restore();return;
  }
  if(n.skin==='brawl-skill-pill'){
    const used=n.tone==='muted';
    fill(ctx,n,used?'#f1f5f9':'#f59e0b22',6,used?'#cbd5e1':'#f59e0b59');
    write(n.text,cx,cy,n.width-6,n.fontSize??10.5,'center',sans,'700',used?'#64748b':theme.goldInk);return;
  }
  if(n.skin==='brawl-notice-card'||n.skin==='brawl-timeline-card'){
    const tone=n.tone;
    const bg=tone==='green'?'#ecfdf5':tone==='red'?'#fef2f2':tone==='blue'?'#f0f9ff':n.skin==='brawl-timeline-card'?'#fffcf4':'#fffbeb';
    const border=tone==='green'?'#10b98188':tone==='red'?'#ef444488':tone==='blue'?'#38bdf888':'#d9770677';
    fill(ctx,n,bg,9,border);
    if(n.skin==='brawl-timeline-card'){ctx.save();rect(ctx,n.x,n.y,n.width,n.height,9);ctx.clip();ctx.fillStyle='#d97706';ctx.fillRect(n.x,n.y,3.5,n.height);ctx.restore();}
    return;
  }
  if(n.skin==='brawl-private-cta'){
    ctx.save();shadow(ctx,'#d9770633',8,2);fill(ctx,n,gradient(ctx,n,['#fef3c7','#fde68a'],145),12,'#d97706');ctx.restore();
    const lines=n.lines??[n.text],lh=n.lineHeight??18;
    lines.forEach((line,i)=>write(line,n.x+14,n.y+8+lh/2+i*lh,n.width-38,n.fontSize??12,'left',sans,'700','#78350f'));
    write('›',n.x+n.width-14,cy,14,16,'center',sans,'700','#92400e');return;
  }
  if(n.skin==='brawl-banner-ordeal'||n.skin==='brawl-banner-alert'||n.skin==='brawl-event-card'){
    const alert=n.skin==='brawl-banner-alert',ordeal=n.skin==='brawl-banner-ordeal';
    const bg=alert?'#fff1f2f5':ordeal?'#fffbf0f8':'#fefcf5f2';
    const border=alert?'#f43f5e88':ordeal?'#d97706aa':'#d6bd7eaa';
    const accent=alert?'#be123c':ordeal?'#b45309':'#d97706';
    fill(ctx,n,bg,10,border);
    ctx.save();rect(ctx,n.x,n.y,n.width,n.height,10);ctx.clip();ctx.fillStyle=accent;ctx.fillRect(n.x,n.y,4,n.height);ctx.restore();
    const lines=n.lines??[n.text],lh=n.lineHeight??18;
    lines.forEach((line,i)=>write(line,n.x+14,n.y+7+lh/2+i*lh,n.width-24,n.fontSize??12,'left',sans,ordeal?'600':'400',alert?'#991b1b':ordeal?'#78350f':theme.text));
    return;
  }
  if(n.skin==='wager-toggle'){
    ctx.save();shadow(ctx,n.selected?'#b4530944':theme.shadow,6,2);
    fill(ctx,n,n.selected?gradient(ctx,n,['#d97706','#b45309'],135):'#fffbeb',13,n.selected?'#fde68a':'#d97706');ctx.restore();
    write((n.selected?'':'📜 ')+n.text,cx,cy,n.width-16,n.fontSize??11.5,'center',sans,'700',n.selected?'#ffffff':'#78350f');return;
  }
  if(n.skin==='early-assassination'){
    const r=12;
    ctx.save();shadow(ctx,'#dc262699',16,4);
    fill(ctx,n,gradient(ctx,n,['#dc2626','#991b1b','#450a0a'],150),r,'#fca5a5');ctx.restore();
    // Inner dark danger bevel + crimson corner fangs
    ctx.save();rect(ctx,n.x+2.5,n.y+2.5,n.width-5,n.height-5,r-2);ctx.strokeStyle='#fca5a555';ctx.lineWidth=1;ctx.stroke();ctx.restore();
    const tw=measureWebText(n.text,n.fontSize??15,'sans','700'),total=24+tw;
    const sx=cx-total/2;
    // Crimson spearhead / flame blade icon on left
    ctx.save();ctx.translate(sx+9,cy);
    ctx.fillStyle='#fecaca';ctx.beginPath();ctx.moveTo(0,-9);ctx.lineTo(5,1);ctx.lineTo(1.5,1);ctx.lineTo(1.5,9);ctx.lineTo(-1.5,9);ctx.lineTo(-1.5,1);ctx.lineTo(-5,1);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#ef4444';ctx.lineWidth=1;ctx.stroke();ctx.restore();
    // Subtle crimson flank accents
    for(const dir of [-1,1]){
      const ax=dir<0?n.x+14:n.x+n.width-14;
      ctx.save();ctx.strokeStyle='#fca5a566';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(ax,cy-6);ctx.lineTo(ax-dir*5,cy);ctx.lineTo(ax,cy+6);ctx.stroke();ctx.restore();
    }
    ctx.save();shadow(ctx,'#450a0a',4,1);
    write(n.text,sx+24+tw/2,cy,tw+6,n.fontSize??15,'center',sans,'700','#ffffff');
    ctx.restore();return;
  }
  if(n.skin==='brawl-spell-cta'){
    const red=n.team==='red',r=12;
    const colors=n.disabled?(red?['#ffe4e6','#fecdd3']:['#e0f2fe','#bae6fd']):(red?['#e11d48','#be123c','#881337']:['#0369a1','#1d4ed8','#1e3a8a']);
    const border=n.disabled?(red?'#fda4af':'#7dd3fc'):(red?'#fecdd3':'#bae6fd');
    const ink=n.disabled?(red?'#9f123988':'#475569'):'#ffffff';
    ctx.save();if(!n.disabled)shadow(ctx,red?'#e11d4877':'#0284c777',12,3);
    fill(ctx,n,gradient(ctx,n,colors,155),r,border);ctx.restore();
    if(!n.disabled){
      ctx.save();rect(ctx,n.x+2.5,n.y+2.5,n.width-5,n.height-5,r-2);ctx.strokeStyle='#ffffff44';ctx.lineWidth=1;ctx.stroke();ctx.restore();
      // Left and right celestial/demon star glyphs
      for(const sx of [n.x+14,n.x+n.width-14]){
        ctx.save();ctx.translate(sx,cy);ctx.fillStyle=red?'#fecdd3':'#e0f2fe';
        ctx.beginPath();ctx.moveTo(0,-5.5);ctx.lineTo(1.5,-1.5);ctx.lineTo(5.5,0);ctx.lineTo(1.5,1.5);ctx.lineTo(0,5.5);ctx.lineTo(-1.5,1.5);ctx.lineTo(-5.5,0);ctx.lineTo(-1.5,-1.5);ctx.closePath();ctx.fill();ctx.restore();
      }
    }
    write(n.text,cx,cy,n.width-44,n.fontSize??14.5,'center',sans,'700',ink);return;
  }
  if(n.skin==='ptt-pass-pill'){
    ctx.save();shadow(ctx,theme.shadow,5,2);
    fill(ctx,n,n.primary&&!n.disabled?gradient(ctx,n,goldButton,180):gradient(ctx,n,paper,180),n.height/2,n.disabled?theme.rule:theme.border);ctx.restore();
    write(n.text,cx,cy,n.width-16,n.fontSize??13.5,'center',sans,'700',n.disabled?theme.muted:theme.text);return;
  }
  if(n.skin==='ptt-jade-c'){
    const drawMic=(mx:number,my:number,s:number,ink:string)=>{
      ctx.save();ctx.translate(mx,my);ctx.strokeStyle=ink;ctx.fillStyle=ink;ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=1.8*s;
      ctx.beginPath();ctx.roundRect?.(-3.2*s,-7.5*s,6.4*s,10*s,3.2*s);
      if(!ctx.roundRect){rect(ctx,-3.2*s,-7.5*s,6.4*s,10*s,3.2*s);}
      ctx.fill();
      ctx.beginPath();ctx.arc(0,-1*s,6*s,0.15,Math.PI-0.15);ctx.stroke();
      ctx.beginPath();ctx.moveTo(0,5*s);ctx.lineTo(0,8.5*s);ctx.moveTo(-3.8*s,8.5*s);ctx.lineTo(3.8*s,8.5*s);ctx.stroke();
      ctx.restore();
    };
    const drawWaves=(wx:number,wy:number,s:number,ink:string,active:boolean)=>{
      const t=(model.web?.animationTime??0)/180;
      ctx.save();ctx.fillStyle=ink;
      for(let i=0;i<3;i++){
        const bh=(active?5+4*Math.abs(Math.sin(t+i*1.1)):5+i*2.5)*s;
        ctx.fillRect(wx+i*4.5*s,wy-bh/2,2.4*s,bh);
      }
      ctx.restore();
    };
    const active=!!n.selected,r=22;
    ctx.save();shadow(ctx,active?'#10b98177':'#065f4640',10,3);
    fill(ctx,n,gradient(ctx,n,active?['#047857','#064e3b']:['#0f766e','#115e59'],170),r,'#fde68a');ctx.restore();
    // Inner double bezel
    ctx.save();rect(ctx,n.x+3,n.y+3,n.width-6,n.height-6,r-3);ctx.strokeStyle='#fde68a55';ctx.lineWidth=1;ctx.stroke();ctx.restore();
    // Symmetrical sound wave lines inside bar
    const waveW=Math.min(24,(n.width-140)/2);
    if(waveW>=10){
      drawWaves(n.x+14,cy,0.8,'#99f6e455',active);
      drawWaves(n.x+n.width-14-12,cy,0.8,'#99f6e455',active);
    }
    const tw=measureWebText(n.text,n.fontSize??14.5,'sans','700'),total=20+tw;
    const sx=cx-total/2;
    drawMic(sx+8,cy,0.92,'#fef9c3');
    write(n.text,sx+20+tw/2,cy,tw+4,n.fontSize??14.5,'center',sans,'700','#ffffff');
    return;
  }
  if(['core-action','compact-mission-submit','mission-card','mission-inline-card','mission-inline-submit','vote-choice','vote-submit'].includes(n.skin??'') || n.skin==='dragon-button'&&n.id==='submitMission'){
    const inline=n.skin==='mission-inline-card'||n.skin==='mission-inline-submit',vote=n.skin==='vote-choice',choice=n.skin==='mission-card'||n.skin==='mission-inline-card'||vote,success=n.tone==='green',accent=success?theme.success:n.tone==='gold'?theme.goldInk:theme.danger;
    const colors=choice?(n.selected?[accent,accent]:success?[theme.greenWash,theme.field]:n.tone==='gold'?paper:[theme.redWash,theme.field]):n.primary&&!n.disabled?goldButton:paper;
    const ink=choice?(n.selected?theme.field:accent):n.disabled?theme.muted:theme.text;
    ctx.save();shadow(ctx,theme.shadow,5,2);
    fill(ctx,n,choice&&n.selected?accent:gradient(ctx,n,colors,180),actionStyle.radius,choice?accent:n.disabled?theme.rule:theme.border);ctx.shadowBlur=0;
    const size=inline?14:actionStyle.fontSize,available=n.width-(inline?12:actionStyle.paddingX*2);
    const mark=vote?n.badge??'':choice?(n.selected?'✓':inline?'':success?'＋':'×'):'';
    const titleWidth=measureWebText(n.text,size,'sans',actionStyle.fontWeight),markWidth=mark?measureWebText(mark,size,'sans',actionStyle.fontWeight):0;
    if(mark&&titleWidth+markWidth+6<=available){
      const left=cx-(titleWidth+markWidth+6)/2;
      write(mark,left+markWidth/2,cy,markWidth+1,size,'center',sans,actionStyle.fontWeight,ink);
      write(n.text,left+markWidth+6,cy,titleWidth+1,size,'left',sans,actionStyle.fontWeight,ink);
    }else write(n.text,cx,cy,available,size,'center',sans,actionStyle.fontWeight,ink);
    ctx.restore();return;
  }
  if(n.skin==='setup-count-frame'){fill(ctx,n,gradient(ctx,n,[theme.background+'e8',theme.inset+'e8'],160),20,'#d4af37');return;}
  if(n.skin==='setup-practice'){fill(ctx,n,'#fefcf5f2',12,theme.border);write(n.text,cx,cy,n.width-12,n.fontSize??13,'center',sans,'600',theme.goldInk);return;}
  if(n.skin==='count'){ctx.save();shadow(ctx,n.selected?'#5ce8f566':theme.shadow,n.selected?14:10,n.selected?0:3);circle(ctx,cx,cy,n.width/2-.75,'transparent',n.selected?'#5ef2ff':'#e3cea0');ctx.fillStyle=gradient(ctx,n,n.selected?blueCard:paper,n.selected?160:145);ctx.fill();strokeFrame(ctx);ctx.restore();if(n.selected){circle(ctx,cx,cy,n.width/2+3,'transparent','#aefff4');}write(n.text,cx,cy,n.width-5,n.fontSize??18,'center',display,'600',theme.text);return;}
  if(n.skin==='setup-mode') {ctx.save();if(n.selected)shadow(ctx,'#58c7d94d',12,0);fill(ctx,{...n,selected:false},n.selected?gradient(ctx,n,blueCard,180):theme.background,14,n.selected?'#ffd54f':theme.rule);ctx.restore();const [title,sub]=n.text.split('\n');write(n.id==='setup:offline'?'🏛️':'🎙️',n.x+28,cy,40,20);write(title??'',n.x+49,n.y+19,n.width-58,13.5,'left',sans,'700',n.selected?theme.text:theme.goldInk);write(sub??'',n.x+49,n.y+36,n.width-56,11,'left',sans,'400',n.selected?theme.blue:theme.muted);return;}
  if(n.skin==='faction-blue'||n.skin==='faction-red'){const blue=n.skin==='faction-blue';ctx.save();shadow(ctx,theme.shadow,24,8);fill(ctx,n,gradient(ctx,n,(blue?blueCard:redCard).map(color=>color+'e8'),165),20,blue?'#6ebaffb3':'#ff7e7eb3');ctx.restore();return;}
  if(n.skin==='setup-c-role'){
    const size=Math.min(58,n.width-2),px=cx-size/2;
    if(n.image){ctx.save();rect(ctx,px,n.y,size,size,9);ctx.clip();image(n.image,px,n.y,size,size);ctx.restore();}
    else{ctx.save();ctx.setLineDash([3,3]);fill(ctx,{...n,x:px,width:size,height:size},'#eee4cb',9,'#b99b5b');ctx.restore();write('?',cx,n.y+size/2,size,28,'center',sans,'500','#806a40');}
    if(n.badge){fill(ctx,{...n,x:px+size-23,y:n.y+size-18,width:24,height:17},n.team==='blue'?'#1f657d':'#943d45',4,'transparent');write(n.badge,px+size-11,n.y+size-9,22,10,'center',sans,'700','#fffdf5');}
    write(n.text,cx,n.y+size+15,n.width,12,'center',sans,'600','#382713');return;
  }
  if(n.skin==='setup-role'){
    const imgSize=n.width-2;
    ctx.save();shadow(ctx,theme.shadow,16,6);fill(ctx,n,n.team==='blue'?theme.blueWash:theme.redWash,12,n.team==='blue'?'#4d88ff':'#e04a4e');ctx.restore();
    ctx.save();rect(ctx,n.x+1,n.y+1,n.width-2,n.height-2,11);ctx.clip();image(n.image,n.x+1,n.y+1,imgSize,imgSize);ctx.restore();
    const labelY=n.y+2+imgSize;
    const nameSize=14;
    if(n.badge){fill(ctx,{...n,x:n.x+n.width-26,y:n.y+6,width:20,height:16},'#ffffff',3);text(ctx,n.badge,n.x+n.width-16,n.y+14,20,10,'#1a3878','center',sans,'700');}
    text(ctx,n.text,cx,labelY+18,n.width-6,nameSize,theme.text,'center',sans,'700');
    write(n.detail??'',cx,labelY+38,n.width-6,10,'center',sans,'400',theme.text);
    return;
  }
  if(n.skin==='guide-gallery'){ctx.save();ctx.setLineDash([3,3]);fill(ctx,n,theme.inset,12,theme.rule);ctx.restore();return;}
  if(n.skin==='guide-variant'){ctx.save();shadow(ctx,'#d4a35966',14,4);fill(ctx,n,theme.background,10,n.team==='blue'?'#5aa0f073':'#f05a5a73');ctx.restore();ctx.save();ctx.lineWidth=2;circle(ctx,cx,n.y+36,26,theme.background,theme.border);ctx.restore();image(n.image,cx-25,n.y+11,50,50,true);write(n.detail??'',cx,n.y+83,n.width-12,10.5,'center',sans,'700',n.team==='blue'?theme.blue:theme.danger);write(n.text,cx,n.y+110,n.width-12,13,'center',sans,'700');fill(ctx,{...n,x:cx-24,y:n.y+130,width:48,height:16},'#fbbf2426',8,'transparent');write('🔍 大图',cx,n.y+138,n.width-12,9.5,'center',sans,'700',theme.goldInk);return;}
  if(n.skin==='guide-role-detail'){fill(ctx,n,theme.background,6,theme.rule);return;}
  if(n.skin==='guide-role-blue'||n.skin==='guide-role-red'){ctx.save();shadow(ctx,theme.shadow,22,8);fill(ctx,n,n.skin==='guide-role-blue'?theme.blueWash:theme.redWash,14,n.skin==='guide-role-blue'?'#557f94':'#a16f65');ctx.restore();return;}
  if(n.skin==='guide-role-heading'&&n.guideHeading){
    const tx=n.x+66,tw=n.width-74,lines=n.lines??[n.text],{badges,nameY,motto}=n.guideHeading;
    const faction=n.team==='blue'?theme.blue:theme.danger;
    circle(ctx,n.x+32,cy-.5,24,theme.background,theme.border);
    image(n.image,n.x+9,cy-23.5,46,46,true);
    badges.forEach((b,i)=>{
      const x=tx+b.x,y=n.y+6+b.y;
      fill(ctx,{...n,x,y,width:b.width,height:17.640625},i===0?(n.team==='blue'?theme.blueWash:theme.redWash):'#dfbd7d24',9,i===0?'#557f94':'#dfbd7d66');
      text(ctx,b.text,x+b.width/2,y+8.8203125,b.width-12,10.5,i===0?faction:i===2?theme.danger:theme.goldInk,'center',sans,'600',.5);
    });
    const lh=n.lineHeight!;
    lines.forEach((line,i)=>write(line,tx,n.y+nameY+i*lh,tw,n.fontSize,'left',display,n.weight,theme.text));
    const mottoY=n.y+nameY+(lines.length-1)*lh+20.140625;
    motto.forEach((line,i)=>text(ctx,line,tx,mottoY+i*17,tw,12,theme.blue,'left',sans,'500'));
    text(ctx,'🔍 点击赏析完整法相大图 ›',tx,n.y+n.height-14.39125,tw,10,theme.goldInk,'left',sans,'400');
    rule(ctx,{...n,y:n.y+n.height-1,height:1},theme.rule);return;
  }
  if(n.skin==='identity-card') {
    fill(ctx,n,gradient(ctx,n,n.team==='red' ? redCard : blueCard,135),14,n.team==='blue'?'#52b0ff88':'#ff5e5788');
    const diameter=clamp(56,(n.width+54)*.14,68),px=n.x+12,py=cy-diameter/2;
    image(n.image,px,py,diameter,diameter,true);
    for(const extra of [0,4]){ctx.beginPath();ctx.arc(px+diameter/2,cy,diameter/2+extra,0,Math.PI*2);ctx.strokeStyle=n.team==='blue'?(extra?'#52b0ff':'#9cd4ff'):(extra?'#ff5e57':'#ff9e96');ctx.lineWidth=2;strokeFrame(ctx);}
    const tx=px+diameter+14,tw=n.x+n.width-tx-10,[title,motto]=n.detail?.split('|')??[];
    const allegiance=(n.badge??(n.team==='blue'?'蓝方 · 取经正果':'红方 · 群妖乱道'))+' · '+(title??'');const badgeW=Math.min(tw,measureWebText(allegiance,11,'sans','600')+42+textGraphemes(allegiance).length*2);
    fill(ctx,{...n,x:tx,y:n.y+10,width:badgeW,height:24},theme.inset,8,theme.rule);
    image('symbols/'+(n.team==='blue'?'blue':'red')+'-identity.png',tx+8,n.y+12,20,20);
    text(ctx,allegiance,tx+32,n.y+22,badgeW-40,11,theme.muted,'left',sans,'600',2);
    write(n.text,tx,n.y+52,tw,20,'left',display,'700',theme.heading);
    write(motto??'',tx,n.y+72,tw,11,'left',sans,'400',theme.muted);
    fill(ctx,{...n,x:tx,y:n.y+83,width:109,height:20},'#e5b96426',6,theme.rule);write('🔍 点击赏析高清大图',tx+6,n.y+93,97,10,'left',sans,'400',theme.goldInk);return;
  }
  if(n.skin==='waiting-seat') {
    const d=n.avatarSize!,py=n.y+8;
    if(n.micState==='speaking'){
      const t=(model.web?.animationTime??0)/220;
      const pulse1=1+0.5*(1+Math.sin(t));
      const pulse2=1+0.5*(1+Math.sin(t+Math.PI/2));
      ctx.save();
      ctx.beginPath();ctx.arc(cx,py+d/2,d/2+3+pulse1*3.5,0,Math.PI*2);ctx.strokeStyle='#22c55e';ctx.lineWidth=1.5;ctx.globalAlpha=Math.max(0.15,0.45*(1-pulse1/2.5));strokeFrame(ctx);
      ctx.beginPath();ctx.arc(cx,py+d/2,d/2+1.5+pulse2*1.5,0,Math.PI*2);ctx.strokeStyle='#16a34a';ctx.lineWidth=2.5;ctx.globalAlpha=0.85;strokeFrame(ctx);
      ctx.restore();
    }
    circle(ctx,cx,py+d/2,d/2+1,theme.background,n.selected?theme.success:theme.border);
    if(n.image)image(n.image,cx-d/2,py,d,d,true);else write('+',cx,py+d/2,d,22,'center',sans,'400',theme.goldInk);
    if(n.badge){const bw=Math.min(n.width-4,44);fill(ctx,{...n,x:cx-bw/2,y:n.y,width:bw,height:14},n.badge==='房主'?theme.gold:theme.redWash,7,theme.border);write(n.badge,cx,n.y+7,bw-4,9,'center',sans,'700',theme.text);}
    if(n.micState)drawSeatMicBadge(ctx,cx+d/2-11,py+d-12,n.micState);
    if(n.image)fill(ctx,{...n,x:n.x+2,y:py+d+2,width:n.width-4,height:18},'#fefcf5ed',8,'transparent');
    if(n.selfPlayer){
      const labelY=py+d+11;
      const nameW=Math.min(n.width-24,measureWebText(n.text,12,'system','400')+1);
      write(n.text,cx-8,labelY,nameW,12,'center',systemSans,'400',theme.blue);
      const px=cx+nameW/2+1;
      ctx.save();ctx.translate(px,labelY-5);ctx.lineWidth=1.25;ctx.lineJoin='round';ctx.strokeStyle=theme.blue;
      ctx.beginPath();ctx.moveTo(0,10);ctx.lineTo(1,7);ctx.lineTo(7.5,.5);ctx.lineTo(10,3);
      ctx.lineTo(3,9.5);ctx.closePath();ctx.moveTo(6,2);ctx.lineTo(8.5,4.5);ctx.stroke();ctx.restore();
    }else write(n.text,cx,py+d+11,n.width-4,12,'center',systemSans,'400',theme.text);
    write(n.detail??'',cx,py+d+28,n.width-4,11,'center',sans,'400',n.selected?theme.success:theme.muted);return;
  }
  if(n.skin==='waiting-kick'){
    ctx.save();shadow(ctx,theme.shadow,6,2);circle(ctx,cx,cy,10,'#fefcf5','#b45309');ctx.restore();
    write(n.text,cx,cy+.5,18,16,'center',systemSans,'700',theme.danger);return;
  }
  if(n.skin==='waiting-offline'){fill(ctx,n,theme.background,16,theme.rule);write(n.text,cx,cy,n.width-8,11,'center',sans,'400',theme.muted);return;}
  if(n.skin==='waiting-social'){
    const voicePalette=n.id.startsWith('voice:')?(
      n.id==='voice:join'?{colors:['#0f766e','#047857'],border:'#a7f3d0',ink:'#ffffff'}
      :n.id==='voice:leave'?{colors:['#dc2626','#991b1b'],border:'#fecaca',ink:'#ffffff'}
      :n.tone==='green'?{colors:['#16a34a','#15803d'],border:'#bbf7d0',ink:'#ffffff'}
      :n.tone==='blue'?{colors:['#0284c7','#0369a1'],border:'#bae6fd',ink:'#ffffff'}
      :n.id==='voice:microphone'?{colors:['#b45309','#92400e'],border:'#fde68a',ink:'#fffbeb'}
      :{colors:['#0e7490','#155e75'],border:'#a5f3fc',ink:'#ffffff'}
    ):undefined;
    if(voicePalette){ctx.save();shadow(ctx,theme.shadow,10,3);fill(ctx,n,gradient(ctx,n,voicePalette.colors,150),16,voicePalette.border);ctx.restore();write(n.text,cx-(n.count?8:0),cy,n.width-16,n.fontSize??13,'center',sans,'700',voicePalette.ink);return;}
    fill(ctx,n,gradient(ctx,n,paper,150),16,theme.rule);write(n.text,cx-(n.count?8:0),cy,n.width-16,12,'center',sans,'700',theme.goldInk);if(n.count){circle(ctx,n.x+n.width-19,cy,8,'#ff4d4f','transparent');write(String(n.count),n.x+n.width-19,cy,14,10,'center',sans,'700',theme.text);}return;
  }
  if(n.skin==='waiting-accordion'){fill(ctx,n,theme.background,12,theme.rule);write(n.text,n.x+12,n.y+21,n.width-24,13,'left',sans,'600',theme.goldInk);return;}
  if(n.skin==='waiting-option'){fill(ctx,n,theme.background,8,theme.rule);write(n.text,cx,n.y+14,n.width-8,12,'center',sans,'400',theme.text);write(n.detail??'',cx,n.y+32,n.width-8,10,'center',sans,'600',theme.goldInk);return;}
  if(n.skin==='waiting-primary'){ctx.save();if(n.disabled)ctx.globalAlpha=.45;shadow(ctx,theme.shadow,14,4);fill(ctx,{...n,selected:true},gradient(ctx,n,n.selected?blueCard:[theme.field,theme.blueWash],180),14,n.selected?'#5a7e8a':'#f5dfa8');ctx.shadowBlur=0;write(n.text,cx,cy,n.width-12,n.fontSize??15,'center',sans,'700',theme.text);ctx.restore();return;}
  if(n.skin==='sound-option'){
    rule(ctx,{...n,y:n.y+n.height-1,height:1},'#cdbb9438');write(n.text,n.x,n.y+26,n.width-60,16,'left',homeInterface,'700',theme.text);
    (n.lines??[]).forEach((line,i)=>{let px=n.x;const parts=line.split('·');ctx.font='400 12px '+sans;parts.forEach((part,j)=>{write(part,px,n.y+51+i*17,10000,12,'left',sans,'400',theme.muted);px+=ctx.measureText(part).width;if(j<parts.length-1){ctx.beginPath();ctx.arc(px+1.445,n.y+51+i*17,.65,0,Math.PI*2);ctx.fillStyle=theme.muted;ctx.fill();px+=2.89;}});});
    const sx=n.x+n.width-48;fill(ctx,{...n,x:sx,y:cy-14,width:48,height:28},n.selected?theme.success:'#a99c88',18,n.selected?'#a1e7cf':'#a6b9c5');circle(ctx,sx+(n.selected?34:14),cy,10,theme.field,'transparent');return;
  }
  if(n.skin==='abort-primary'||n.skin==='abort-secondary'){const primary=n.skin==='abort-primary';ctx.save();shadow(ctx,primary?'#f5a62373':theme.shadow,16,4);fill(ctx,n,gradient(ctx,n,primary?goldButton:paper,primary?135:150),24,primary?'#fff2b2':theme.border);ctx.restore();const lines=n.lines??[n.text];lines.forEach((line,i)=>write(line,cx,cy+(i-(lines.length-1)/2)*24,n.width-36,16,'center',sans,'700',primary?'#3b1402':theme.text));return;}
  if(n.skin==='mirror-aura'){const glow=ctx.createRadialGradient(cx,cy,0,cx,cy,32);glow.addColorStop(0,'#ffd87540');glow.addColorStop(.6,'#e0aa3e0d');glow.addColorStop(.8,'transparent');circle(ctx,cx,cy,32,glow,'transparent');write('🪞',cx,cy,48,32);write('✨',n.x+n.width-8,n.y+8,24,16);return;}
  if(n.skin==='mirror-lineup'){fill(ctx,n,theme.background,10,'#e0aa3e4d');return;}
  if(n.skin==='mirror-frame'){ctx.save();shadow(ctx,theme.shadow,48,16);fill(ctx,n,gradient(ctx,n,paper,165),20,'#e0aa3e');ctx.restore();return;}
  if(n.skin==='mirror-candidate'){ctx.save();shadow(ctx,'#f5a62373',16,4);fill(ctx,n,gradient(ctx,n,paper,145),14,'#e0aa3e80');ctx.restore();return;}
  if(n.skin==='mirror-track'||n.skin==='mirror-progress'){fill(ctx,n,n.skin==='mirror-track'?'#e0aa3e26':theme.gold,3,'transparent');return;}
  if(n.skin==='mirror-timer'||n.skin==='mirror-seat'||n.skin==='mirror-skip'){const seat=n.skin==='mirror-seat',skip=n.skin==='mirror-skip';fill(ctx,n,seat?theme.gold:skip?theme.background:'#e0aa3e26',seat?6:999,skip?'#e0aa3e66':theme.border);write(n.text,cx,cy,n.width-8,n.fontSize??13,'center',sans,seat||!skip?'700':'400',seat?'#2b0e0a':skip?theme.muted:theme.goldInk);return;}
  if(n.skin==='notice-frame'||n.skin==='jingu-frame'){ctx.save();shadow(ctx,n.skin==='jingu-frame'?'#d9770666':theme.shadow,25,10);fill(ctx,n,n.skin==='jingu-frame'?gradient(ctx,n,paper,180):theme.background,24,n.skin==='jingu-frame'?'#d97706':theme.border);ctx.restore();if(n.skin==='notice-frame'){ctx.save();rect(ctx,n.x+1,n.y+1,n.width-2,n.height-2,23);ctx.strokeStyle='#ffebb473';ctx.lineWidth=1;strokeFrame(ctx);ctx.restore();}return;}
  if(['notice-pure','notice-evil','bell-message','jingu-ally','jingu-proof'].includes(n.skin??'')){const pure=n.skin==='notice-pure',evil=n.skin==='notice-evil',ally=n.skin==='jingu-ally',proof=n.skin==='jingu-proof';fill(ctx,n,pure?theme.greenWash:evil?theme.redWash:ally?'#f59e0b1a':proof?theme.inset:theme.background,proof?10:12,pure?'#9bf4cf':evil?'#ffc1b6':ally?'#f59e0b59':proof?'transparent':theme.border);return;}
  if(n.skin==='jingu-confirm'){ctx.save();shadow(ctx,'#d9770666',12,4);fill(ctx,n,gradient(ctx,n,goldButton,135),8,'#fef3c7');write(n.text,cx,cy,n.width-20,14.5,'center',sans,'700',theme.text);ctx.restore();return;}
  if(n.skin==='vip-card'){fill(ctx,n,'#d4a35914',10,theme.rule);return;}
  if(n.skin==='vip-input'){fill(ctx,{...n,selected:false},theme.background,12,theme.rule);write(n.text,n.x+14,cy,n.width-28,n.selected?14:13,'left',sans,n.selected?'600':'400',n.selected?theme.goldInk:theme.muted);return;}
  if(n.skin==='vip-redeem'){ctx.save();if(n.disabled)ctx.globalAlpha=.4;else shadow(ctx,'#f5a62359',12,4);fill(ctx,n,n.disabled?theme.field:gradient(ctx,n,[theme.gold,'#e6a728','#c47c0b'],135),12,n.disabled?theme.rule:'#fff2b2');write(n.text,cx,cy,n.width-24,13.5,'center',sans,'700',n.disabled?theme.muted:'#2b0e01');ctx.restore();return;}
  if(n.skin==='profile-source'){ctx.font='700 11.5px '+sans;const lines=n.lines??[n.text],width=Math.min(n.width,Math.max(...lines.map(t=>ctx.measureText(t).width))+18);fill(ctx,{...n,width},theme.blueWash,999,'#6ef2ff73');lines.forEach((line,i)=>write(line,n.x+9,n.y+3+17.25*(i+.5),width-18,11.5,'left',sans,'700',theme.blue));return;}
  if(n.skin==='friend-code-card'){fill(ctx,n,gradient(ctx,n,paper,180),14,theme.rule);return;}
  if(n.skin==='friend-code-digits'){text(ctx,n.text,cx,cy,n.width,28,theme.goldInk,'center',monoFont,'700',3);return;}
  if(n.skin==='friend-input'){fill(ctx,{...n,selected:false},theme.panel,10,theme.rule);ctx.save();ctx.beginPath();ctx.rect(n.x+12,n.y,n.width-24,n.height);ctx.clip();write(n.text,n.x+12,cy,10000,13.5,'left',sans,'400',n.selected?theme.text:theme.muted);ctx.restore();return;}
  if(n.skin==='friend-submit'){ctx.save();if(n.disabled)ctx.globalAlpha=.4;fill(ctx,n,gradient(ctx,n,goldButton,135),10,'#ffe082');write(n.text,cx,cy,n.width-32,13,'center',sans,'700','#261004');ctx.restore();return;}
  if(n.skin==='social-copy'){ctx.save();shadow(ctx,'#f5a62373',16,4);fill(ctx,n,theme.background,8,theme.rule);write(n.text,cx,cy,n.width-16,12,'center',sans,'700',theme.text);ctx.restore();return;}
  if(n.skin==='preference-frame'){ctx.save();shadow(ctx,theme.shadow,48,16);fill(ctx,n,gradient(ctx,n,paper,175),16,theme.border);ctx.restore();return;}
  if(n.skin==='preference-submit'||n.skin==='preference-cancel'){const submit=n.skin==='preference-submit';ctx.save();ctx.globalAlpha=n.disabled?.5:1;shadow(ctx,submit?'#b8863b66':theme.shadow,submit?14:6,submit?4:2);fill(ctx,n,submit?gradient(ctx,n,goldButton,135):theme.background,20,submit?'#ffe5a3':theme.rule);write(n.text,cx,cy,n.width-16,13,'center',sans,submit?'700':'600',submit?'#1a0805':theme.text);ctx.restore();return;}
  if(n.skin==='preference-clear'){fill(ctx,n,theme.redWash,12,'#f8717199');write(n.text,cx,cy,n.width-12,10.5,'center',sans,'700',theme.danger);return;}
  if(n.skin==='preference-note'){ctx.save();ctx.setLineDash([3,2]);fill(ctx,n,theme.inset,8,theme.rule);ctx.restore();return;}
  if(n.skin==='guide-faction'){fill(ctx,n,n.team==='blue'?theme.blueWash:theme.redWash,8,theme.rule);art(ctx,artwork,(n.team??'blue')+'-faction',n.x,cy-20,40,40);text(ctx,n.text,n.x+48,cy,n.width-48,18,theme.goldInk,'left',display,'600',.5);return;}
  if(n.skin==='preference-slot'){
    const ranks=['① 志愿','② 志愿','③ 志愿','④ 志愿','⑤ 志愿'],rankColors=[theme.goldInk,theme.blue,theme.heading,'#0f766e','#9a3412'];
    const idx=Math.max(0,Math.min(4,(n.count??1)-1)),rank=ranks[idx]!,color=idx===2?'#c084fc':rankColors[idx]!;
    ctx.save();if(!n.selected)ctx.setLineDash([3,2]);fill(ctx,n,n.selected?theme.inset:theme.background,10,n.selected?color:theme.rule);ctx.restore();write(rank,n.x+7,cy,37,10.5,'left',sans,'700',rankColors[idx]!);
    if(n.image){const rankWidth=measureWebText(rank,10.5,'sans','700'),bodyX=n.x+11+rankWidth,bodyW=n.width-18-rankWidth,nameW=Math.max(0,bodyW-43);ctx.save();ctx.beginPath();ctx.rect(bodyX,n.y,bodyW,n.height);ctx.clip();image(n.image,bodyX,cy-11,22,22,true);if(nameW)write(nameW<23?Array.from(n.text)[0]??'':n.text,bodyX+26,cy,Math.max(11.5,nameW),11.5,'left',sans,'700',theme.text);write('✕',bodyX+30+nameW+6.5,cy,11,11,'center',sans,'700',theme.danger);ctx.restore();}else {const rankWidth=measureWebText(rank,10.5,'sans','700'),remaining=n.width-18-rankWidth;write(n.text,n.x+11+rankWidth+remaining/2,cy,Math.max(33,remaining),11,'center',sans,'400',theme.muted);}return;
  }
  if(n.skin==='preference-choice'){
    const tall=n.height>52,rowY=tall?n.y+19:cy,avatarY=tall?n.y+10:cy-17;
    const color=n.team==='blue'?theme.blue:theme.danger;ctx.save();shadow(ctx,n.selected?(n.team==='blue'?'#38bdf859':'#f8717159'):'#f5a62373',n.selected?14:16,n.selected?0:4);fill(ctx,n,n.selected?gradient(ctx,n,n.team==='blue'?blueCard:redCard):theme.background,12,n.selected?color:theme.rule);ctx.restore();circle(ctx,n.x+27,avatarY+17,18,theme.background,theme.rule);image(n.image,n.x+10,avatarY,34,34,true);
    const subtitle=n.detail?.split('|')[0]??'';const titleNatural=measureWebText(n.text,13,'sans','700'),subNatural=measureWebText(subtitle,10,'sans','700'),space=Math.max(0,n.width-66-(n.selected?48:0)),titleW=Math.min(titleNatural,space*titleNatural/(titleNatural+subNatural));const label=(value:string,px:number,width:number,size:number,color:string)=>{if(width<size*2){ctx.save();ctx.beginPath();ctx.rect(px,n.y,Math.max(0,width),n.height);ctx.clip();write(value,px,rowY,1000,size,'left',sans,'700',color);ctx.restore();}else write(value,px,rowY,width,size,'left',sans,'700',color);};label(n.text,n.x+51,titleW,13,theme.text);label(subtitle,n.x+57+titleW,space-titleW,10,theme.muted);
    if(n.badge){fill(ctx,{...n,x:n.x+n.width-54,y:n.y-6,width:48,height:17},n.team==='blue'?theme.blueSelected:theme.redSelected,8,color);write(n.badge,n.x+n.width-30,n.y+2,44,10,'center',sans,'400','#102033');}return;
  }
  if(n.skin==='battle-token'){
    const d=n.fontSize??38,px=cx-d/2,c=n.tone==='green'?theme.success:n.tone==='red'?theme.danger:theme.goldInk;
    ctx.save();shadow(ctx,theme.shadow,10,4);ctx.lineWidth=2;circle(ctx,cx,n.y+d/2,d/2-1,gradient(ctx,{...n,x:px,width:d,height:d},[theme.panel,theme.background],180),theme.border);ctx.restore();circle(ctx,cx,n.y+d/2,d/2-3,'transparent',theme.border);
    if(n.image==='emblems/cards.png')image('symbols/cards-ink.png',cx-(d-8)*.3,n.y+d/2-(d-8)*.3,(d-8)*.6,(d-8)*.6);else image(n.image,px+4,n.y+4,d-8,d-8,true);
    if(n.badge){ctx.save();ctx.lineWidth=2;circle(ctx,px+d-4,n.y+d-4,8,n.tone==='red'?theme.redWash:theme.greenWash,c);ctx.restore();write(n.badge,px+d-4,n.y+d-4,16,13,'center',sans,'700',c);}
    fill(ctx,{...n,selected:false,y:n.y+d+4,height:20.875},gradient(ctx,n,[theme.panel,theme.background],180),10,theme.rule);playerCaption(n.count,n.text,cx,n.y+d+14.4375,n.width-14,12.5);
    if(n.detail){const lines=wrapText(n.detail,Math.max(11,n.width-26),t=>measureWebText(t,11)),h=4+lines.length*11;fill(ctx,{...n,selected:false,y:n.y+d+28.875,height:h},'transparent',12,c);lines.forEach((line,i)=>write(line,cx,n.y+d+30.875+5.5+i*11,n.width-24,11,'center',sans,'400',c));}return;
  }
  if(n.skin==='avatar'&&(n.id==='notice-avatar'||n.id.startsWith('mirror-avatar:'))){
    const notice=n.id==='notice-avatar',jingu=model.web?.document?.noticeKind==='jingu',fallback=n.image==='emblems/cards.png';
    if(notice){ctx.save();if(jingu)shadow(ctx,'#f59e0b80',8,0);circle(ctx,cx,cy,n.width/2,'transparent',jingu?'#f59e0b':theme.border);ctx.restore();}
    image(fallback?'symbols/cards-ink.png':n.image,n.x+(notice?2:0),n.y+(notice?2:0),n.width-(notice?4:0),n.height-(notice?4:0),notice||!fallback);return;
  }
  if(n.skin==='token'&&n.detail==='replay'){
    const d=n.fontSize??38,caption=String(n.count)+'号 '+n.text;
    ctx.save();ctx.lineWidth=2;circle(ctx,cx,n.y+d/2,d/2-1,theme.background,'#d0be8d');ctx.restore();
    if(n.image==='emblems/cards.png')image('symbols/cards-ink.png',cx-9,n.y+d/2-9,18,18);else image(n.image,cx-d/2+3,n.y+3,d-6,d-6,true);
    const cw=Math.min(n.width,measureWebText(String(n.count)+'号',12.5,n.fontFace==='system'?'system':'sans','700')+measureWebText(' '+n.text,12.5,n.fontFace==='system'?'system':'sans')+14);
    fill(ctx,{...n,x:cx-cw/2,y:n.y+d+4,width:cw,height:20.875},theme.background,8,theme.rule);playerCaption(n.count,n.text,cx,n.y+d+14.4375,cw-14+.1,12.5);return;
  }
  if(n.skin==='token'||n.skin==='avatar'||n.skin==='avatar-choice') {
    if(n.skin==='avatar-choice'){fill(ctx,n,n.selected?theme.blueWash:theme.background,12,n.selected?'#79f2ff':theme.rule);const d=Math.min(52,n.width-8);image(n.image,cx-d/2,n.y+6,d,d,true);write(n.text,cx,n.y+n.height-13,n.width-6,12,'center',sans,'500');return;}
    const party=n.detail?.startsWith('出征'),diameter=n.skin==='avatar'?Math.min(n.width,n.height):party?38:n.detail==='vision'||n.detail==='replay'?(n.fontSize??38):Math.min(38,n.width-10),px=cx-diameter/2,py=party?n.y+14:n.y+1;
    if(party){const frame=artwork?.get('emblems/'+(n.detail?.includes('|我')?'ruyi-self':'ruyi')+'.png');if(frame){const scale=Math.min(n.width/frame.width,n.height/frame.height);ctx.save();shadow(ctx,n.detail?.includes('|我')?'#ffd700b3':theme.shadow,n.detail?.includes('|我')?10:8,4);ctx.drawImage(frame as CanvasImageSource,cx-frame.width*scale/2,n.y+(n.height-frame.height*scale)/2,frame.width*scale,frame.height*scale);ctx.restore();}else box('tip');}
    if(party){
      const self=n.detail?.includes('|我'),ay=n.y+10,ah=self?35.125:36.515625,aw=38,ax=cx-aw/2;
      ctx.save();shadow(ctx,self?'#ffd875cc':'#00f2fe80',self?10:8,0);fill(ctx,{...n,x:ax,y:ay,width:aw,height:ah},theme.panel,aw/2,self?theme.border:'#00f2fe');ctx.restore();
      ctx.save();rect(ctx,ax+1,ay+1,aw-2,ah-2,(aw-2)/2);ctx.clip();if(n.image==='emblems/cards.png')image('symbols/cards-ink.png',ax+1,ay+1,aw-2,ah-2);else image(n.image,ax+1,ay+1,aw-2,ah-2,true);
      fill(ctx,{...n,x:ax+17.484375,y:ay+ah-11.1875,width:19.515625,height:10.1875},theme.blueSelected,3);write(String(n.count)+'号',ax+27.2421875,ay+ah-6.09375,19.515625,8.5,'center',sans,'800',theme.text);ctx.restore();
      write(n.text+(self?'（你）':''),cx,n.y+(self?56.8671875:57.5625),Math.min(80,n.width-8),12,'center',systemSans,'400',theme.text);
      fill(ctx,{...n,x:cx-24.1015625,y:n.y+68.609375,width:48.203125,height:15.390625},'#0ea5e938',8,'#38bdf873');write('⚔️ 出征',cx,n.y+76.3046875,46.203125,9.5,'center',sans,'600',theme.blue);return;
    }
    circle(ctx,cx,py+diameter/2,diameter/2+(n.detail==='vision'?-1:2),theme.background,party?(n.detail?.includes('|我')?theme.border:'#00f2fe'):'#d0be8d');
    if((n.id.startsWith('vision:')||party)&&n.image==='emblems/cards.png'){ctx.save();shadow(ctx,'#5ef2ff80',8,0);ctx.lineWidth=2;circle(ctx,cx,py+diameter/2,diameter/2+(n.detail==='vision'?-1:1),theme.background,'#5ef2ff');ctx.lineWidth=1;circle(ctx,cx,py+diameter/2,diameter/2-3,'transparent',theme.border);ctx.restore();image('symbols/cards-ink.png',cx-(party?15:10),py+diameter/2-(party?15:10),party?30:20,party?30:20);}else image(n.image,px,py,diameter,diameter,true);
    if(n.skin!=='avatar'){const caption=party?n.text+(n.detail?.includes('|我')?'（你）':''):(n.count===undefined?'':String(n.count)+'号 ')+n.text;const replay=n.detail==='replay',captionSize=replay?12.5:10.5;ctx.font=`400 ${captionSize}px ${systemSans}`;const captionW=replay?Math.min(n.width,ctx.measureText(caption).width+14):n.width;if(!party)fill(ctx,{...n,x:cx-captionW/2,y:py+diameter+4,width:captionW,height:replay?20.875:n.detail==='vision'?17.640625:16},theme.background,8,theme.rule);write(caption,cx,party?n.y+60:py+diameter+(replay?14.4375:13),captionW-4,captionSize,'center',systemSans,'400',theme.goldInk);if(party){fill(ctx,{...n,x:cx+5,y:py+diameter-10,width:17,height:10},theme.blueSelected,3,'transparent');write(String(n.count)+'号',cx+13,py+diameter-5,17,8.5,'center',sans,'700',theme.text);fill(ctx,{...n,x:cx-24,y:n.y+71,width:48,height:15},'#0ea5e938',8,'#38bdf873');write('⚔️ 出征',cx,n.y+78.5,46,9.5,'center',sans,'600',theme.blue);}}
    return;
  }
  if(n.skin==='setup-access'){fill(ctx,n,theme.background,12,theme.rule);const lines=n.text.split('\n');write(lines[0]!,n.x+12,n.y+24,n.width-24,13,'left',sans,'700',theme.goldInk);write(lines[1]??'',n.x+12,n.y+46,n.width-24,12,'left',sans,'400',theme.muted);return;}
  if(n.skin==='replay-details'){fill(ctx,n,theme.background,12,theme.rule);return;}
  if(n.skin==='replay-notice'){fill(ctx,n,theme.background,4,'#9d875f');return;}
  if(n.skin==='admin-replay-identity'){fill(ctx,n,theme.field,6,'transparent');write(n.text,n.x+10,cy,n.width*.55-18,14,'left',systemSans,'400',theme.text);const tw=measureWebText(n.detail??'',14,'sans','500'),ix=n.x+n.width-10-tw-52;ctx.save();rect(ctx,ix,cy-24,48,48,4);ctx.clip();image(n.image,ix,cy-24,48,48);ctx.restore();write(n.detail??'',ix+52,cy,tw+.1,14,'left',sans,'500',n.team==='blue'?theme.blue:theme.danger);return;}
  if(n.skin==='replay-identity-compact'){
    const isBlue=n.team==='blue';
    fill(ctx,n,isBlue?'#f0f7ff':'#fff5f5',8,isBlue?'#93c5fd':'#fca5a5');
    const thumb=28,ix=n.x+6,iy=cy-thumb/2;
    ctx.save();rect(ctx,ix,iy,thumb,thumb,5);ctx.clip();image(n.image,ix,iy,thumb,thumb);ctx.restore();
    const tx=ix+thumb+6,tw=Math.max(20,n.x+n.width-tx-6);
    write(n.text,tx,n.y+13,tw,11.5,'left',systemSans,'400',theme.text);
    write(n.detail??'',tx,n.y+29,tw,11.5,'left',sans,'700',isBlue?theme.blue:theme.danger);
    return;
  }
  if(n.skin==='replay-identity'){rule(ctx,{...n,y:n.y+n.height},theme.rule);write(n.text,n.x,cy,n.width*.55-8,14,'left',systemSans,'400');const tw=measureWebText(n.detail??'',13,'sans','700'),ix=n.x+n.width-tw-54;ctx.save();rect(ctx,ix,cy-24,48,48,4);ctx.clip();fill(ctx,{...n,x:ix,y:cy-24,width:48,height:48},theme.background,4,n.team==='blue'?'#98c8e9':'#eea7a1');image(n.image,ix+1,cy-23,46,46);ctx.restore();write(n.detail??'',ix+54,cy,tw+.1,13,'left',sans,'700',n.team==='blue'?theme.blue:theme.danger);return;}
  if(n.skin==='report-ballot'){
    const d=n.fontSize??40,py=n.y,c=n.tone==='green'?theme.success:n.tone==='red'?theme.danger:theme.goldInk,edge=n.tone==='green'?'#059669':n.tone==='red'?'#dc2626':'#d97706';
    ctx.save();shadow(ctx,theme.shadow,10,4);const portraitBg=ctx.createRadialGradient(cx,py+d*.35,0,cx,py+d*.35,d*.7);portraitBg.addColorStop(0,theme.panel);portraitBg.addColorStop(1,theme.background);ctx.beginPath();ctx.arc(cx,py+d/2,d/2-1,0,Math.PI*2);ctx.fillStyle=portraitBg;ctx.fill();ctx.shadowBlur=0;ctx.shadowOffsetY=0;ctx.strokeStyle=theme.border;ctx.lineWidth=2;strokeFrame(ctx);ctx.beginPath();ctx.arc(cx,py+d/2,d/2-2.5,0,Math.PI*2);ctx.strokeStyle=theme.border;ctx.lineWidth=1;strokeFrame(ctx);ctx.restore();
    if(n.image==='emblems/cards.png')art(ctx,artwork,'cards-ink',cx-10,py+d/2-10,20,20);else image(n.image,cx-d/2+4,py+4,d-8,d-8,true);
    circle(ctx,cx+d/2-6.5,py+d-6.5,8.5,n.tone==='green'?theme.greenWash:n.tone==='red'?theme.redWash:theme.gold,c);write(n.badge??'?',cx+d/2-6.5,py+d-6.5,14,11,'center',sans,'700',c);
    ctx.save();shadow(ctx,theme.shadow,4,2);fill(ctx,{...n,selected:false,y:py+d+4,height:42},gradient(ctx,n,paper,180),8,theme.rule);ctx.restore();
    write(String(n.count)+'号'+(n.selected?'（你）':''),cx,py+d+17,n.width-4,11,'center',sans,'700',theme.goldInk);write(n.text,cx,py+d+32,n.width-4,Math.min(12,d/ .105*.029), 'center',systemSans,'400',theme.text);
    fill(ctx,{...n,x:cx-19,y:py+d+52,width:38,height:17},n.tone==='green'?theme.greenWash:n.tone==='red'?theme.redWash:'#f59e0b38',9,edge);write(n.detail??'',cx,py+d+60.5,34,11,'center',sans,'700',c);return;
  }
  if(n.skin==='report-person'){fill(ctx,n,theme.background,17,theme.rule);circle(ctx,n.x+17,cy,13,theme.background,theme.border);if(n.image==='emblems/cards.png')image('symbols/cards-ink.png',n.x+8,cy-9,18,18);else image(n.image,n.x+6,cy-11,22,22,true);write(n.text,n.x+36,cy,n.width-42,12,'left',systemSans,'400',theme.goldInk);return;}
  if(n.skin==='art-frame'){ctx.save();shadow(ctx,n.team==='red'?'#ff5e5720':'#3b9eff20',35,0);fill(ctx,{...n,selected:true},gradient(ctx,n,paper,180),24,n.team==='red'?'#ff7675':'#70baff');ctx.restore();return;}
  if(n.skin==='art-faction'){fill(ctx,n,theme.inset,20,theme.rule);image('symbols/'+(n.team??'blue')+'-identity.png',n.x+11,cy-9,18,18);const fw=measureWebText(n.text,12.5,'sans','600'),dw=measureWebText('·',12.5,'sans');write(n.text,n.x+35,cy,fw+.1,12.5,'left',sans,'600',theme.text);write('·',n.x+41+fw,cy,dw+.1,12.5,'left',sans,'400',theme.goldInk);write(n.detail??'',n.x+47+fw+dw,cy,n.width-58-fw-dw+.1,12.5,'left',sans,'700',theme.goldInk);return;}
  if(n.skin==='art-nav'){ctx.save();shadow(ctx,theme.shadow,14,4);fill(ctx,n,theme.background,22,theme.rule);write(n.text,cx,cy,n.width-4,22,'center',sans,'700',theme.goldInk);ctx.restore();return;}
  if(n.skin==='art-page'){fill(ctx,n,theme.background,14,'transparent');write(n.text,cx,cy,n.width-10,13,'center',sans,'400',theme.muted);return;}
  if(n.skin==='art-circle'){ctx.save();const color=n.team==='red'?theme.danger:theme.blue;shadow(ctx,n.team==='red'?'#ff475780':'#3b9eff80',35,0);circle(ctx,cx,cy,n.width/2+7,'transparent',n.team==='red'?'#ff5e57':'#52b0ff');circle(ctx,cx,cy,n.width/2,color,color);ctx.restore();image(n.image,n.x+5,n.y+5,n.width-10,n.height-10,true);return;}
  if(n.skin==='art-name'){const lh=n.lineHeight??33.6;(n.lines??[n.text]).forEach((line,i)=>text(ctx,line,cx,n.y+lh*(i+.5),n.width,n.fontSize??28,n.tone==='gold'?theme.goldInk:theme.text,'center',display,'400',3));return;}
  if(n.skin==='art-story-copy'){(n.lines??n.text.split('\n')).forEach((line,i)=>write(line,n.x,n.y+10.725+i*21.45,n.width,13,'left',sans,'400',theme.muted));return;}
  if(n.skin==='art-story'){fill(ctx,n,theme.inset,12,theme.rule);return;}
  if(n.skin==='preset-count'){ctx.save();ctx.lineWidth=1.5;circle(ctx,cx,cy,n.width/2,n.selected?theme.blueWash:theme.background,n.selected?'#a5f3fc':theme.border);if(n.selected)circle(ctx,cx,cy,n.width/2+4,'transparent','#a5f3fc');ctx.restore();write(n.text,cx,cy,n.width-8,18,'center',display,'400',theme.text);return;}
  if(n.skin==='preset-toggle'){if(setupSurface)fill(ctx,n,'#fefcf5f2',10,'#d4af3766');rule(ctx,{...n,y:n.y+n.height},'#d6c29766');const lines=n.lines??[n.text];lines.forEach((line,i)=>write(line,n.x,cy+(i-(lines.length-1)/2)*24,n.width-76,16,'left',sans,'400'));fill(ctx,{...n,x:n.x+n.width-60,y:cy-17,width:60,height:34},n.selected?theme.success:'#a99c88',24,n.selected?'#a5f3fc':'#b8c5cf');circle(ctx,n.x+n.width-(n.selected?19:43),cy,13,theme.field,'transparent');return;}
  if(n.skin==='treasure-result'){fill(ctx,n,theme.background,10,theme.rule);return;}
  if(n.skin==='treasure-card'){fill(ctx,n,theme.background,14,theme.rule);return;}
  if(n.skin==='treasure-badge'){fill(ctx,n,'#e5b96433',10,theme.rule);const lines=n.lines??[n.text],lh=n.lineHeight??17.05;lines.forEach((line,i)=>write(line,n.x+9,cy+(i-(lines.length-1)/2)*lh,n.width-18,11,'left',sans,'700',theme.goldInk));return;}
  if(n.skin==='treasure-action-box'){fill(ctx,n,theme.inset,10,theme.rule);return;}
  if(n.skin==='treasure-select'){fill(ctx,n,theme.background,8,theme.rule);write(n.text.replace(/ ▾$/,''),n.x+10,cy,n.width-34,13,'left',sans,'400',n.disabled?theme.muted:theme.goldInk);ctx.save();ctx.strokeStyle=theme.muted;ctx.lineWidth=2;ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(n.x+n.width-12,cy-2);ctx.lineTo(n.x+n.width-8,cy+2);ctx.lineTo(n.x+n.width-4,cy-2);strokeFrame(ctx);ctx.restore();return;}
  if(n.skin==='treasure-confirm'){if(n.disabled&&drawDisabledTreasure(ctx,n))return;ctx.save();shadow(ctx,'#f5a62359',10,4);if(n.disabled)ctx.globalAlpha*=.45;const colors=n.detail==='cancel-fan'?paper:goldButton;const border=n.detail==='gold'?'#fef08a':n.detail==='arm-fan'?'#fed7aa':n.detail==='cancel-fan'?theme.muted:theme.goldInk;fill(ctx,n,gradient(ctx,n,n.disabled?paper:colors,135),10,border);ctx.shadowColor='transparent';write(n.text,cx,cy,n.width-12,n.fontSize??14,'center',sans,'700',n.detail==='arm-fan'?theme.text:n.detail==='cancel-fan'?theme.text:n.detail==='gold'?'#1e0908':'#240a08');ctx.restore();return;}
  if(n.skin==='treasure-idle'){fill(ctx,n,theme.inset,8,'transparent');return;}
  if(n.skin==='direct-avatar'){image(n.image,n.x,n.y,n.width,n.height,true);return;}
  if(n.skin==='invite-person'){
    circle(ctx,n.x+23,cy,19,theme.background,theme.rule);
    image(n.image,n.x+4,cy-19,38,38,true);
    circle(ctx,n.x+37,cy+14,5,n.online?'#228357':'#98928b','#fffaf0');
    const left=n.x+53,space=n.width-53;
    write(n.text,left,cy-10,space,15,'left',systemSans,'400',theme.text);
    write(n.detail??'',left,cy+12,27,11.5,'left',sans,'500',n.online?'#196449':theme.muted);
    if(n.badge)write('#'+n.badge,left+33,cy+12,space-33,11.5,'left',monoFont,'400',theme.muted);
    return;
  }
  if(n.skin==='friend-message-icon'||n.skin==='friend-invite-icon'){
    const chat=n.skin==='friend-message-icon';
    ctx.save();ctx.translate(cx-12,cy-12);
    ctx.strokeStyle=n.disabled?'#337453':chat?'#215b83':'#934409';
    ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=1.85;
    ctx.beginPath();
    if(chat){
      ctx.moveTo(5,17);ctx.bezierCurveTo(-1,12,3,3,12,3);
      ctx.bezierCurveTo(25,3,25,20,12,20);
      ctx.lineTo(9,19.5);ctx.lineTo(4,21);ctx.closePath();
      ctx.moveTo(8,10);ctx.lineTo(16,10);ctx.moveTo(8,14);ctx.lineTo(13,14);
    }else if(n.disabled){
      ctx.arc(12,12,9,0,Math.PI*2);ctx.moveTo(8,12);ctx.lineTo(11,15);ctx.lineTo(16,9);
    }else{
      ctx.arc(9,7.5,4,0,Math.PI*2);ctx.moveTo(2,20);ctx.bezierCurveTo(2,12,16,12,16,20);
      ctx.moveTo(19,8);ctx.lineTo(19,14);ctx.moveTo(16,11);ctx.lineTo(22,11);
    }
    ctx.stroke();ctx.restore();return;
  }
  if(n.skin==='invite-copy'||n.skin==='invite-chat'||n.skin==='invite-accept'){
    const primary=n.skin==='invite-accept';
    if(n.skin!=='invite-copy')fill(ctx,n,primary?'#854012':'#fffcf4',11,primary?'#854012':'#cfaf76');
    write(n.text,cx,cy,n.width-8,13,'center',sans,'600',primary?'#fffaf0':theme.goldInk);return;
  }
  if(n.skin==='direct-refresh'){write(n.text,cx,cy,n.width-6,19,'center',sans,'500',theme.goldInk);return;}
  if(n.skin==='direct-input'){fill(ctx,n,'#fffef9',12,theme.rule);write(n.text,n.x+12,cy,n.width-24,14,'left',sans,'400',n.selected?theme.text:theme.muted);return;}
  if(n.skin==='direct-send'){fill(ctx,n,n.disabled?'#eee5cf':'#854012',12,'transparent');write(n.text,cx,cy,n.width-12,14,'center',sans,'700',n.disabled?theme.muted:'#fffaf0');return;}
  if(n.skin==='direct-message'){
    fill(ctx,n,n.selected?'#dfeeee':'#fffef9',13,n.selected?'#a6ceca':'#e4d8bc');
    (n.lines??[n.text]).forEach((line,i)=>write(line,n.x+12,n.y+19.5+i*21,n.width-24,14,'left',sans,'400',n.selected?'#174644':theme.text));return;
  }
  if(n.skin==='direct-quick'){fill(ctx,n,'#fffcf5',18,'#d6c19a');write(n.text,cx,cy,n.width-16,12,'center',sans,'400',theme.goldInk);return;}
  if(n.skin==='home-duel'){const img=artwork?.get(n.image!);if(img?.width&&img.height)drawHomeArtwork(ctx,img as CanvasImageSource & {width:number;height:number},n.x,n.y,n.width,n.height);return;}
  if(n.skin==='home-version'){
    ctx.save();shadow(ctx,'#291703',3,1);
    text(ctx,n.text,n.x+n.width,cy,n.width,10,'#ffedc7','right',sans,'400');ctx.restore();return;
  }
  if(n.skin==='home-copy'){ctx.save();const heading=n.id==='home-headline',promotion=n.id==='home-promotion';shadow(ctx,promotion?'#3b2a12':'#fff1c7',heading?6:4,1);const lines=n.text.split('\n'),lh=n.height/lines.length;lines.forEach((line,i)=>{if(!promotion)outlinedText(ctx,line,cx,n.y+lh*(i+.5),n.width,n.fontSize??13,heading?'#40190e':'#241208',heading?calligraphy:homeInterface);else text(ctx,line,cx,n.y+lh*(i+.5),n.width,n.fontSize??13,'#ffe7b2','center',homeInterface,'400',0,true);});ctx.restore();return;}
  if(n.skin==='art-image') {image(n.image,n.x,n.y,n.width,n.height);return;}
  if(n.skin==='expedition'){fill(ctx,{...n,selected:true},gradient(ctx,n,paper,180),18,theme.border);return;}
  if(n.skin==='captain-banner'){ctx.save();rect(ctx,n.x,n.y,n.width,n.height,16);ctx.clip();const g=ctx.createLinearGradient(n.x,0,n.x+n.width,0);for(const [stop,color] of [[0,theme.blueWash],[.45,theme.blueWash],[.85,theme.blueWash],[1,theme.blueWash]] as const)g.addColorStop(stop,color);ctx.fillStyle=g;ctx.fillRect(n.x,n.y,n.width,n.height);ctx.restore();ctx.fillStyle=g;ctx.fillRect(n.x,n.y+n.height/2,n.width,n.height/2);rule(ctx,{...n,y:n.y+n.height},'#e0aa3e');ctx.save();shadow(ctx,'#ffd875cc',12,0);circle(ctx,n.x+38,cy-1,24,theme.gold);ctx.restore();image(n.image,n.x+16,cy-23,44,44,true);art(ctx,artwork,'imperial-crown',n.x+27,n.y-2,22,16);const self=n.text.endsWith('（你）'),title=self?n.text.slice(0,-3):n.text,size=n.fontSize??19,selfW=self?measureWebText('（你）',13,'system'):0,titleW=n.width-84-selfW-(self?2:0);write(title,n.x+74,cy,titleW,size,'left',systemSans,'400',theme.goldInk);if(self){const tw=Math.min(titleW,measureWebText(title,size,'system'));write('（你）',n.x+76+tw,cy,selfW+1,13,'left',systemSans,'400',theme.goldInk);}return;}
  if(n.skin==='modal-return'){ctx.save();shadow(ctx,theme.shadow,8,3);fill(ctx,n,gradient(ctx,n,paper,150),8,theme.border);ctx.restore();write(n.text,cx,cy,n.width-12,12,'center',display,'400',theme.text);return;}
  if(n.skin==='report-vote-chip'){const c=n.tone==='green'?theme.success:n.tone==='red'?theme.danger:theme.goldInk;fill(ctx,n,c+'26',5,c+'66');write(n.text,cx,cy,n.width-6,12,'center',sans,'600',c);return;}
  if(n.skin==='report-section'){fill(ctx,n,theme.background,12,'#582420');return;}
  if(n.skin==='report-kicker'){ctx.save();ctx.globalAlpha*=.85;write(n.text,n.x,cy,n.width,10,'left',sans,'700',n.tone==='green'?theme.success:theme.danger);ctx.restore();return;}
  if(n.skin==='report-headline'){ctx.save();shadow(ctx,n.tone==='green'?'#10b981b3':'#ef4444b3',12,0);write(n.text,n.x,cy,n.width,17,'left',calligraphy,'400',n.tone==='green'?theme.success:theme.danger);ctx.restore();return;}
  if(n.skin==='report-stat-copy'){const c=n.tone==='green'?theme.success:theme.danger,label=n.tone==='green'?'成功牌':'失败牌',value=n.count+' 张',lw=measureWebText(label,11),vw=measureWebText(value,17,'display')+2,total=14+lw+vw+8,px=cx-total/2;write(n.tone==='green'?'🪷':'🔥',px,cy,30,14,'left',sans,'400',c);ctx.save();ctx.globalAlpha*=.9;write(label,px+18,cy,lw+1,11,'left',sans,'400',c);ctx.restore();write(value,px+22+lw,cy,vw+2,17,'left',display,'400',c);return;}
  if(n.skin==='report-stat-success'||n.skin==='report-stat-failure'){const success=n.skin.endsWith('success');fill(ctx,n,success?theme.greenWash:theme.redWash,10,success?'#10b98180':'#ef444480');return;}
  if(n.skin==='report-success-hero'||n.skin==='report-failure-hero'){const success=n.skin==='report-success-hero',edge=success?theme.success:theme.danger;ctx.save();shadow(ctx,success?'#10b98173':'#ef444473',24,0);const g=ctx.createRadialGradient(cx,n.y+n.height*.2,0,cx,n.y+n.height*.2,Math.hypot(n.width/2,n.height*.8));g.addColorStop(0,success?theme.greenWash:theme.redWash);g.addColorStop(.7,success?theme.greenSelected:theme.redSelected);g.addColorStop(1,success?theme.greenWash:theme.background);fill(ctx,{...n,selected:true},g,16,edge);ctx.restore();return;}
  if(n.skin==='report-ack'){
    ctx.save();shadow(ctx,'#f5a623cc',20,0);fill(ctx,{...n,selected:true},gradient(ctx,n,['#ffe885',theme.goldShade,theme.goldShade],180),24,'#fff3b0');ctx.shadowColor='transparent';
    ctx.save();rect(ctx,n.x+2,n.y+2,n.width-4,n.height-4,22);ctx.clip();ctx.translate(cx,n.y+n.height*.2);ctx.scale(n.width/2,n.height*.8);
    const radial=ctx.createRadialGradient?.(0,0,0,0,0,Math.SQRT2);if(radial?.addColorStop){radial.addColorStop(0,'#ffe885');radial.addColorStop(.55,theme.goldShade);radial.addColorStop(1,theme.goldShade);ctx.fillStyle=radial;ctx.fillRect(-2,-2,4,4);}ctx.restore();
    ctx.save();rect(ctx,n.x+2,n.y+2,n.width-4,n.height-4,22);ctx.clip();const inset=ctx.createLinearGradient(0,n.y+2,0,n.y+n.height-2);inset.addColorStop(0,'#ffffffd9');inset.addColorStop(.09,'#ffffff00');inset.addColorStop(.84,'#78350f00');inset.addColorStop(1,'#78350faa');ctx.fillStyle=inset;ctx.fillRect(n.x+2,n.y+2,n.width-4,n.height-4);ctx.restore();ctx.restore();
    const fontSize=Math.min(17,n.width*.038+1.5);art(ctx,artwork,'cloud-brown-left',n.x+62,cy-7,18,14);art(ctx,artwork,'cloud-brown-right',n.x+n.width-80,cy-7,18,14);write(n.text,cx,cy,n.width-96,fontSize,'center',calligraphy,'400','#3b1104');return;}
  if(n.skin==='code-badge'){ctx.save();shadow(ctx,'#d4a35940',8,0);fill(ctx,n,'#d4a35926',4,theme.rule);ctx.restore();const match=/^(#[\dA-Za-z-]+)(.*)$/.exec(n.text);if(match){const cw=measureWebText(match[1]!,11,'mono','400'),rw=measureWebText(match[2]!,11,'sans','600'),sx=cx-(cw+rw)/2;write(match[1]!,sx,cy,cw+2,11,'left',monoFont,'400',theme.goldInk);if(match[2])write(match[2]!,sx+cw,cy,rw+2,11,'left',sans,'600',theme.goldInk);}else write(n.text,cx,cy,n.width-8,11,'center',monoFont,'400',theme.goldInk);return;}
  if(n.skin==='member-code-value'){const match=/^(.*?)(#[\dA-Za-z-]+)$/.exec(n.text);if(match&&match[1]){const lw=measureWebText(match[1],15,'sans','600'),cw=measureWebText(match[2]!,16,'mono','700'),sx=cx-(lw+cw)/2;write(match[1],sx,cy,lw+2,15,'left',sans,'600',theme.goldInk);write(match[2]!,sx+lw,cy,cw+2,16,'left',monoFont,'700',theme.goldInk);}else write(n.text,cx,cy,n.width,16,'center',monoFont,'700',theme.goldInk);return;}
  if(n.skin==='history-card-victory'||n.skin==='history-card-defeat'||n.skin==='history-card-aborted'){
    const bg=n.skin==='history-card-victory'?'#eff6e9':n.skin==='history-card-defeat'?'#fdf8ef':'#f5f0e6';
    const border=n.skin==='history-card-victory'?'#9bbc9e':'#d4af37';
    const accent=n.skin==='history-card-victory'?'#177448':n.skin==='history-card-defeat'?'#a36365':'#b7a994';
    ctx.save();shadow(ctx,'rgba(0,0,0,0.08)',8,2);fill(ctx,n,bg,10,border);ctx.restore();
    ctx.save();rect(ctx,n.x,n.y,n.width,n.height,10);ctx.clip();ctx.fillStyle=accent;ctx.fillRect(n.x,n.y,4,n.height);ctx.restore();
    return;
  }
  if(n.skin==='history-replay-cta'){
    ctx.save();shadow(ctx,'rgba(2,132,199,0.28)',6,2);fill(ctx,n,gradient(ctx,n,['#0ea5e9','#0284c7','#075985'],180),6,'#bae6fd');ctx.restore();
    write(n.text,cx,cy,n.width-10,n.fontSize??12,'center',sans,n.weight??'700','#f0f9ff');return;
  }
  if(n.skin==='history-status'){fill(ctx,n,theme.field,2,theme.rule);write(n.text,cx,cy,n.width-8,12,'center',sans,'400',theme.muted);return;}
  if(n.skin==='voter-chip'){fill(ctx,n,theme.background,6,n.tone==='green'?'#10b981':theme.rule);const parts=/^(\d+号) (.*?)  (.*)$/.exec(n.text);if(parts){const natural=[measureWebText(parts[1]!,10,'sans','700'),Math.min(44,measureWebText(parts[2]!,11,'system','400')),measureWebText(parts[3]!,10)],total=natural.reduce((a,b)=>a+b,0),available=n.width-14,scale=Math.min(1,available/total),widths=natural.map(a=>a*scale),gap=Math.max(0,(available-total)/2);let tx=n.x+7;parts.slice(1).forEach((part,i)=>{const size=i===1?11:10,useFace=i===1?systemSans:sans,useW=i===0?'700':'400',lines=i===1?[part]:wrapText(part,widths[i]!,t=>measureWebText(t,size,'sans',useW));lines.forEach((line,j)=>write(line,tx,cy+(j-(lines.length-1)/2)*14,widths[i]!+.1,size,'left',useFace,useW,i===0?theme.goldInk:i===1?theme.text:n.tone==='green'?theme.success:theme.goldInk));tx+=widths[i]!+gap;});}else write(n.text,cx,cy,n.width-8,n.fontSize??10.5,'center',sans,'400');return;}
  if(n.skin==='badge'){box('tip');write(n.text,cx,cy,n.width-8,n.fontSize??10.5,'center',sans,'700');return;}
  if(n.skin==='treasure-entry'){ctx.save();ctx.globalAlpha=n.disabled&&n.tone!=='muted' ? .5 : 1;if(n.disabled)ctx.setLineDash([4,3]);box();ctx.setLineDash([]);write('📿',n.x+24,cy,32,23);write(n.text,n.x+46,n.y+13,n.width-70,12,'left',display,'700',theme.goldInk);write(n.detail??'',n.x+46,n.y+31,n.width-70,10,'left',sans,'400',theme.muted);write(n.disabled?'🔒':'❯',n.x+n.width-16,cy,20,13);ctx.restore();return;}
  if(n.skin==='metric'){if(n.id!=='metric:0')fill(ctx,{...n,y:n.y+8,width:1,height:n.height-16},'#d4a35988',0,'transparent');write(n.text,cx,n.y+20,n.width-4,20,'center',display,'400',theme.goldInk);write(n.detail??'',cx,n.y+42,n.width-4,11.5,'center',sans,'400',theme.muted);return;}
  if(n.skin==='score-card'){
    const isRole=n.image?.startsWith('roles/'),d=isRole?48:34,py=n.y+(isRole?12:11),ink=n.team==='blue'?theme.blue:theme.danger;
    ctx.save();shadow(ctx,theme.shadow,isRole?12:14,4);
    fill(ctx,n,isRole?gradient(ctx,n,paper):n.team==='blue'?theme.blueWash:theme.redWash,isRole?12:14,theme.rule);ctx.restore();
    if(!isRole)fill(ctx,{...n,x:n.x+4,y:n.y+4,width:n.width-8,height:n.height-8},'transparent',12,theme.rule);
    if(isRole){circle(ctx,cx,py+d/2,d/2,theme.background,theme.border);image(n.image,cx-d/2+1,py+1,d-2,d-2,true);fill(ctx,{...n,x:n.x+n.width-37,y:n.y+6,width:30,height:16},theme.inset,5,'transparent');write(n.team==='blue'?'蓝方':'红方',n.x+n.width-22,n.y+14,30,9.5,'center',sans,'400',ink);}
    else if(n.image){art(ctx,artwork,n.image.slice(8,-4),cx-d/2,py,d,d);write(n.team==='blue'?'取经正果':'群妖乱道',cx,n.y+52.5,n.width-18,11,'center',display,'400',ink);}
    write(n.text,cx,n.y+(isRole?70.5:67),n.width-14,isRole?13:14,'center',display,'700',isRole?theme.text:ink);
    const [rate,record,footer]=n.detail?.split('|')??[],rateSize=isRole?16:20,labelSize=isRole?10.5:11;
    const rw=measureWebText(rate??'—',rateSize,'display','700'),lw=measureWebText('胜率',labelSize,'sans','400'),total=rw+4+lw;
    write(rate??'—',cx-total/2,n.y+(isRole?88:88),rw+4,rateSize,'left',display,'700',isRole?theme.goldInk:ink);
    write('胜率',cx+total/2,n.y+(isRole?90:91),lw+2,labelSize,'right',sans,'400',theme.muted);
    const rule=(dy:number,alpha:string)=>fill(ctx,{...n,x:n.x+9,y:n.y+dy,width:n.width-18,height:1},alpha,0,'transparent');
    if(isRole)write((record??'').replace(' · ','    '),cx,n.y+111,n.width-14,11,'center',sans,'400',ink);
    else {rule(103,theme.rule);const counts=(record??'').match(/\d+/g)??['0','0'];counts.forEach((v,i)=>{write(v,cx+(i?18:-18),n.y+117,n.width/2-8,15,'center',display,'400',ink);write(i?'失败':'胜利',cx+(i?18:-18),n.y+137,n.width/2-8,11,'center',sans,'400',theme.muted);});}
    rule(isRole?123:149,theme.rule);write(footer??'',cx,n.y+(isRole?136:164),n.width-14,isRole?10:10.5,'center',sans,'400',theme.muted);return;
  }
  if(n.skin==='gallery-card'){fill(ctx,n,gradient(ctx,n,n.team==='blue'?blueCard:redCard),14,n.team==='blue'?'#488eff':'#d63249');image(n.image,n.x+8,n.y+8,n.width-16,n.height-77);write(n.text,cx,n.y+n.height-49,n.width-12,16,'center',display,'700');write(n.detail??'',cx,n.y+n.height-22,n.width-12,11,'center',sans,'400');return;}
  if(n.skin==='replay-copy'){
    fill(ctx,n,theme.inset,10,theme.rule);
    write('对局编号',n.x+12,n.y+18,n.width-108,13,'left',sans,'700',theme.text);
    write(n.text,n.x+n.width-12,n.y+18,78,13,'right',sans,'700','#1e548b');
    n.lines?.forEach((line,i)=>write(line,n.x+12,n.y+41+i*18,n.width-23,12,'left',monoFont,'400',theme.text));
    return;
  }
  if(n.skin==='account-contact'){
    const size=n.fontSize??13, labelWidth=measureWebText(n.text,size,'sans','500');
    const numberWidth=measureWebText(n.detail??'',size+1,'mono','600');
    const start=cx-(labelWidth+numberWidth+28)/2;
    fill(ctx,n,'#fffbf0ed',10,theme.rule);
    write(n.text,start,cy,labelWidth+1,size,'left',sans,'500',theme.text);
    write(n.detail??'',start+labelWidth+6,cy,numberWidth+1,size+1,'left',monoFont,'600','#814114');
    ctx.save();ctx.translate(start+labelWidth+numberWidth+12,cy-8);
    ctx.lineWidth=1.4;ctx.strokeStyle='#814114';ctx.lineJoin='round';ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(9,3);ctx.lineTo(9,1);ctx.lineTo(1,1);ctx.lineTo(1,10);ctx.lineTo(3,10);
    ctx.rect(5,5,9,10);strokeFrame(ctx);ctx.restore();return;
  }
  if(n.skin==='mission-tabs'){fill(ctx,n,'#f4ebd5',11,'#e7d5ac');return;}
  if(n.skin==='mission-tab'){
    if(n.selected)fill(ctx,n,'#224778',8,'#224778');
    write(n.text,cx,cy,n.width-6,n.fontSize,'center',sans,n.selected?'700':'500',n.selected?'#fff':'#56301b');
    return;
  }
  if(n.skin==='social-code-number'){
    if(n.id==='invite-room')text(ctx,n.text,cx,cy,n.width-4,n.width<158?23:28,theme.goldInk,'center',monoFont,'400',n.width<158?2:3);
    else text(ctx,n.text,cx,cy,n.width-20,32,theme.goldInk,'center',monoFont,'400',4);
    return;
  }
  if(n.skin==='social-status'){fill(ctx,n,theme.greenWash,6,theme.success);write(n.text||'已在房中',cx,cy,n.width-6,11,'center',sans,'500',theme.success);return;}
  if(n.skin==='friend-card'){fill(ctx,{...n,selected:false},n.selected?theme.inset:theme.background,12,n.selected?'#ff980066':theme.rule);circle(ctx,n.x+35,cy,20,theme.background,theme.rule);image(n.image,n.x+15,cy-20,40,40,true);if(n.online!==undefined)circle(ctx,n.x+51,cy+16,5.5,n.online?'#52c41a':'#8c8c8c','#1e0e12');const infoW=Math.max(0,n.width-67-(n.textRightInset??142));ctx.font='400 12px '+monoFont;const codeW=n.badge?ctx.measureText('#'+n.badge).width:0,tw=Math.max(0,Math.min(measureWebText(n.text,14.5,'system','400')+.1,infoW-codeW-6)),detailLines=wrapText(n.detail??'',infoW,t=>measureWebText(t,12)),infoH=23+detailLines.length*17,infoY=cy-infoH/2;
    if(infoW-codeW-6<28){const lines=detailLines.slice(0,2),top=cy-(38+lines.length*15)/2;write(n.text,n.x+67,top+9,infoW,13,'left',systemSans,'400');if(n.badge)write('#'+n.badge,n.x+67,top+27,infoW,9,'left',monoFont,'400',theme.muted);lines.forEach((line,i)=>write(line,n.x+67,top+45+i*15,infoW,11,'left',sans,'400',theme.muted));return;}
    if(tw>0)write(n.text,n.x+67,infoY+10.5,tw,14.5,'left',systemSans,'400');write('#'+(n.badge??''),n.x+73+tw,infoY+13,codeW+.1,12,'left',monoFont,'400',theme.goldInk);detailLines.forEach((line,i)=>write(line,n.x+67,infoY+23+8.5+i*17,infoW,12,'left',sans,'400',theme.muted));return;}
  if(n.skin==='message'){box(n.selected?'captain-banner':'message');write(n.detail??'',n.x+10,n.y+13,n.width-20,10,'left',sans,'400',theme.goldInk);(n.lines??[n.text]).forEach((line,i)=>write(line,n.x+10,n.y+34+i*20,n.width-20,13,'left',sans));return;}
  if(n.kind==='panel'){box();return;}
  if(n.kind==='button'||n.kind==='tab'||n.kind==='choice'){
    ctx.save();ctx.globalAlpha=n.disabled?.58:1;if(n.skin==='account-tab'){if(n.selected)fill(ctx,n,theme.blueWash,22,'transparent');}else box(n.skin==='tab'&&n.selected?'captain-banner':n.skin);
    if(n.skin==='setting'){write(n.text,n.x+12,cy,n.width-64,13,'left',sans);fill(ctx,{...n,x:n.x+n.width-40,y:cy-10,width:24,height:20},n.selected?theme.greenSelected:theme.field,4,n.selected?'#7dd3b4':theme.rule);if(n.selected)write('✓',n.x+n.width-28,cy,20,15,'center',sans,'700');}
    else if(n.id.startsWith('friendTab:')){write(n.text,cx,cy,n.width-8,13,'center',sans,'600');if(n.count){circle(ctx,n.x+n.width-2,cy,8,'#ff4d4f','transparent');write(String(n.count),n.x+n.width-2,cy,15,11,'center',sans,'700',theme.text);}}
    else if(n.skin==='profile-toggle'){write(n.text,n.x+14,cy,n.width-28,15,'left',sans,'400',theme.goldInk);}
    else if(n.skin==='account-tab'){write(n.text,cx,cy,n.width-8,14,'center',sans,'400',n.selected?theme.blue:theme.muted);}
    else if(n.skin==='accordion'){write(n.text,n.x+12,cy,n.width-30,12,'left',display,'700',theme.goldInk);if(n.detail)write(n.detail,n.x+n.width-8,n.y+n.height-12,n.width-20,10,'right',sans,'400',theme.goldInk);}
    else {
      const gold=n.skin==='gold-button'||n.skin==='cyan-button'||n.skin==='social-primary'||n.skin==='preference-submit',input=n.skin==='input';ctx.font=(n.weight??(input?'400':'500'))+' '+(n.fontSize??13)+'px '+family;const lines=n.lines??wrapText(n.text,n.width-(n.id==='rematch'?26:n.width<60?6:16),t=>ctx.measureText(t).width);
      if(n.skin==='dragon-button'){art(ctx,artwork,'cloud-left',n.x+8,cy-7,24,14);art(ctx,artwork,'cloud-right',n.x+n.width-32,cy-7,24,14);}
      lines.forEach((line,i)=>write(line,input?n.x+12:cx,cy+(i-(lines.length-1)/2)*(n.fontSize??13)*1.4,n.width-(input?24:n.width<60?6:16),n.fontSize??13,input?'left':'center',family,n.weight??(input?'400':'500'),gold?'#1e0908':input&&n.muted?theme.muted:color));
    }
    ctx.restore();return;
  }
  box();write(n.text,cx,cy,n.width-12);
}

export function isNavigationControl(n:WebNode){
  if(n.skin==='nav-back')return true;
  return n.kind==='button'&&/^(?:[‹←↶]|[✕×]\s*关闭|返回|关闭|取消$)/.test(n.text)&&!['chat-handle','core-utility'].includes(n.skin??'')&&(n.skin!=='tool-action'||n.text==='‹');
}
export function navigationHitArea(n:WebNode,v:SafeViewport):WebNode{
 if(!isNavigationControl(n))return n;const width=Math.max(44,n.width),height=Math.max(44,n.height);
 return {...n,x:Math.max(0,Math.min(v.width-width,n.x-(width-n.width)/2)),y:Math.max(v.top,n.y-(height-n.height)/2),width,height};
}
function drawNode(ctx: CanvasRenderingContext2D, n: WebNode, model: ScreenModel, viewportWidth:number, artwork?: Artwork) {
  if (n.skin === 'deal-card' && model.web?.deal) {
    const deal = model.web.deal;
    paintDealCard(ctx, n, dealCard(deal, deal.rulesetVersion), deal.remainingMs,
      (size, face) => face === '700' && nativeSans && !sansWeights['700']
        ? '700 ' + size + 'px ' + sans
        : resolvedFont(face === 'brush' ? calligraphy : sans, size, face === '700' ? '700' : '400').font,
      name => artwork?.get(name) as CanvasImageSource | undefined);
    return;
  }
  if(n.skin==='waiting-name-edit')return;
  if(n.skin==='clear-input'){
    text(ctx,'×',n.x+n.width/2,n.y+n.height/2,n.width,22,'#885011');return;
  }
  if(n.skin==='editing'){
    fill(ctx,n,'#fffdf5',12,'#ad6509');
    ctx.save();
    const size=n.fontSize??16,cy=n.y+n.height/2,available=n.width-(n.textRightInset??0);
    ctx.font=resolvedFont(sans,size,'400').font;
    ctx.textAlign='left';ctx.textBaseline='middle';
    ctx.beginPath();ctx.rect(n.x+10,n.y+2,available-20,n.height-4);ctx.clip();
    const width=ctx.measureText(n.text).width,x=n.x+12+Math.min(0,available-26-width);
    ctx.fillStyle=n.muted?'#7b654e':'#2b190e';
    ctx.fillText(n.text,x,cy);
    ctx.fillStyle='#a95700';ctx.fillRect(n.muted?n.x+11:x+width+1,cy-10,2,20);
    ctx.restore();return;
  }
  // Scheme C: controls carry their own border; no second frame underneath.
  if(n.id==='action-dock'&&model.web?.room?.game)return;
  if(n.skin==='nav-back'){
    const icon={...n,x:n.x+(n.width-32)/2,y:n.y+(n.height-32)/2,width:32,height:32};
    ctx.save();
    shadow(ctx,'#73390848',4,2);
    circle(ctx,icon.x+16,icon.y+16,15.5,gradient(ctx,icon,['#bc691c','#89440d'],180),'#e4b04f');
    ctx.shadowBlur=0;ctx.shadowOffsetY=0;
    ctx.translate(icon.x+4,icon.y+4);
    ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=2.5;ctx.strokeStyle='#fffdf2';
    ctx.beginPath();ctx.moveTo(11,5);ctx.lineTo(4,12);ctx.lineTo(11,19);ctx.moveTo(4,12);ctx.lineTo(20,12);
    strokeFrame(ctx);ctx.restore();return;
  }
  if(isNavigationControl(n)){ctx.save();shadow(ctx,theme.shadow,4,2);fill(ctx,n,gradient(ctx,n,paper,180),Math.min(12,n.height/2),theme.border);ctx.shadowBlur=0;const close=/关闭/.test(n.text),label=n.width<55?(close?'×':'‹'):(close?'× 关闭':n.text.startsWith('取消')?'取消':n.width<110?'‹ 返回':'‹ '+n.text.replace(/^[‹←]\s*/,''));text(ctx,label,n.x+n.width/2,n.y+n.height/2,n.width-10,n.width<55?Math.min(23,n.height*.75):13,theme.text,'center',sans,'700');ctx.restore();return;}
  if(n.skin){drawDocumentNode(ctx,n,model,artwork);return;}
  const cx = n.x + n.width / 2, cy = n.y + n.height / 2;
  if (n.kind === 'metric') {
    fill(ctx, n, theme.background, 12); const [value, label] = n.text.split('|');
    text(ctx, value!, cx, n.y + 28, n.width - 6, 24, theme.accent); text(ctx, label!, cx, n.y + 57, n.width - 6, 11, theme.muted);
  } else if (n.kind === 'portrait') {
    portrait(ctx, n, artwork, n.id === 'showcase');
    if (n.id === 'showcase') {
      const nameH=clamp(24,n.width/.34*.05+6.5,27), nameY=n.y+n.height+6;
      const nameW=n.text.length*clamp(16,n.width/.34*.046,21)+53.3;
      const mottoSize=clamp(11,model.web!.user ? n.width/.34*.031 :12,12.5);
      ctx.save();shadow(ctx);
      cornerRect(ctx,{...n,x:cx-nameW/2,y:nameY,width:nameW,height:nameH},6,20,6,20);ctx.fillStyle=gradient(ctx,n,paper);ctx.fill();ctx.strokeStyle=theme.border;ctx.lineWidth=1;strokeFrame(ctx);
      ctx.restore();
      text(ctx,n.text,cx,nameY+nameH/2,nameW-18,clamp(16,n.width/.34*.046,21),theme.text,'center',display,'700',2);
      if(n.detail) {
        ctx.font=mottoSize+'px '+sans;
        const mw=Math.min(n.width/.34-32,ctx.measureText(n.detail).width+20+Array.from(n.detail).length);
        fill(ctx,{...n,x:cx-mw/2,y:nameY+nameH+3,width:mw,height:mottoSize*1.75+4},theme.background,10,'transparent');
        text(ctx,n.detail,cx,nameY+nameH+3+(mottoSize*1.75+4)/2,mw-12,mottoSize,theme.text,'center',sans,'400',1);
      }
    } else {
      text(ctx,n.text,cx,n.y+n.height+26,n.width+100,16,theme.accent,'center',display,'700');
      if(n.detail) text(ctx,n.detail,cx,n.y+n.height+59,n.width+30,12,theme.muted);
    }
  } else if (n.kind === 'quest') {
    ctx.save();shadow(ctx);
    cornerRect(ctx,n,18,18,8,8);ctx.fillStyle=gradient(ctx,n,[theme.panel,theme.background]);ctx.fill();ctx.strokeStyle=theme.border;ctx.lineWidth=1.5;strokeFrame(ctx);ctx.restore();
    const diameter=Math.min(44,n.height-67.3),radius=diameter/2;
    text(ctx,n.text,cx,n.y+14,n.width+2,13,theme.accent,'center',calligraphy,'700',.8);
    const isSuccess = n.passed === true, isFailure = n.passed === false;
    ctx.save();
    if(n.selected) shadow(ctx,'rgba(255,215,100,1)',20,0);
    else if(isSuccess) shadow(ctx,'rgba(16,185,129,0.85)',14,0);
    else if(isFailure) shadow(ctx,'rgba(239,68,68,0.85)',14,0);
    const circleBg = isSuccess ? '#059669' : isFailure ? '#dc2626' : n.selected ? '#f5b545' : theme.background;
    const circleBorder = isSuccess ? theme.success : isFailure ? theme.danger : theme.border;
    const circleY=n.y+23.3+radius,radial=ctx.createRadialGradient(cx,circleY-(isSuccess||isFailure||n.selected?0:radius*.3),0,cx,circleY,radius);const stops=isSuccess?greenCard:isFailure?redCard:n.selected?goldButton:paper;stops.forEach((color,i)=>radial.addColorStop(i/(stops.length-1),color));circle(ctx,cx,circleY,radius,circleBg,circleBorder);ctx.fillStyle=radial;ctx.fill();ctx.lineWidth=2;strokeFrame(ctx);ctx.restore();
    if(n.selected) {ctx.beginPath();ctx.arc(cx,n.y+23.3+radius,radius+3,0,Math.PI*2);ctx.strokeStyle='#ffe082';ctx.lineWidth=2;strokeFrame(ctx);}
    if(n.passed===undefined)art(ctx,artwork,'quest-'+n.id.slice(8),cx-(diameter-4)*.82/2,n.y+23.3+radius-(diameter-4)*.82/2,(diameter-4)*.82,(diameter-4)*.82);
    if(n.passed!==undefined) {
      ctx.save();shadow(ctx,theme.shadow,4,2);
      text(ctx,n.passed?'✓':'×',cx,n.y+23.3+radius,n.width-8,24,isSuccess?theme.success:theme.danger,'center',sans,'900');
      ctx.restore();
    }
    const countY=n.y+n.height-42;
    fill(ctx,{...n,x:cx-16,y:countY,width:32,height:20},n.detail==='需2败'?'#fef2f2':theme.background,10,n.detail==='需2败'?'#fca5a5':theme.border);
    text(ctx,n.count+'人',cx,countY+10,30,11.5,'#b91c1c','center',sans,'700');
    if(n.detail==='需2败')text(ctx,n.detail,cx,n.y+n.height-10,n.width-3,10,'#dc2626','center',sans,'700');
  } else if (n.kind === 'seat') {
      const diameter = 40, left = n.x < viewportWidth / 2;
      const avatarX = left ? n.x : n.x + n.width - diameter;
      const avatarY = n.y + (n.height - diameter) / 2;
      const numberW=measureWebText(String(n.count)+'号',11,'sans','700'),separatorW=measureWebText('·',10,'sans','700'),nicknameW=measureWebText(n.text,11.5,'sans','600');
      const labelW=Math.min(n.width-diameter-5,numberW+separatorW+nicknameW+16.1+(n.selfPlayer?17.5:0));
      const labelX = left ? avatarX + diameter + 5 : avatarX-labelW-5;
      const labelH = n.lineHeight ?? 32;
      const nameY = n.y + (n.height - labelH) / 2;

      ctx.save();
      shadow(ctx, n.selected ? '#38bdf866' : n.badge ? '#ffd87566' : theme.shadow, 6, 2);
      fill(ctx, { ...n, x: labelX, y: nameY, width: labelW, height: labelH },
        n.teamStatus ? theme.blueSelected : gradient(ctx, n, n.team==='red'?redCard:n.selected||n.team==='blue' ? blueCard : paper),
        labelH / 2, n.badge?.includes('队长') ? theme.border : n.teamStatus ? '#7ef5dc' : n.team==='red'?'#f87171bf':n.selected||n.team==='blue' ? '#38bdf8bf' : n.badge ? theme.border : theme.rule);
      edge(ctx, { ...n, x: labelX, y: nameY, width: labelW, height: labelH }, labelH / 2);
      ctx.restore();

      ctx.save();
      if (n.selected) {
        shadow(ctx, 'rgba(56,189,248,0.7)', 10, 0);
        circle(ctx, avatarX + diameter / 2, avatarY + diameter / 2, diameter / 2 + 2, 'transparent', '#38bdf8');
      } else if (n.badge?.includes('队长')) {
        shadow(ctx, 'rgba(255,216,117,0.7)', 10, 0);
        circle(ctx, avatarX + diameter / 2, avatarY + diameter / 2, diameter / 2 + 2, 'transparent', theme.border);
      }
      circle(ctx, avatarX + diameter / 2, avatarY + diameter / 2, diameter / 2, theme.panel,n.team==='blue'?'#38bdf8':n.team==='red'?'#f87171':theme.border);
      ctx.restore();

      const img = n.image ? artwork?.get(paperAvatar(n.image)) : undefined;
      if (n.image?.startsWith('emblems/')&&!/^emblems\/(leaf|moon|sun|mountain|wave|star)\.png$/.test(n.image)) {
        if (img) ctx.drawImage(img as CanvasImageSource, avatarX + 8, avatarY + 8, diameter - 16, diameter - 16);
      } else if (img) {
        portrait(ctx, { ...n, x: avatarX + 2, y: avatarY + 2, width: diameter - 4, height: diameter - 4 }, artwork, true);
      } else {
        text(ctx, '◇', avatarX + diameter / 2, avatarY + diameter / 2, diameter, 20, theme.accent);
      }

      if (n.online === false) circle(ctx, avatarX + diameter - 3, avatarY + diameter - 3, 3.5, '#64748b', '#1c0808');


      if (n.micState) drawSeatMicBadge(ctx, avatarX + diameter - 16, avatarY + diameter - 16, n.micState);

      ctx.save();rect(ctx,labelX,nameY,labelW,labelH,labelH/2);ctx.clip();
      const textX=labelX+5, mid=nameY+labelH/2, meW=n.selfPlayer?17.5:0;
      text(ctx,String(n.count)+'号',textX,mid,numberW+1,11,n.teamStatus?theme.text:theme.goldInk,'left',sans,'700');
      text(ctx,'·',textX+numberW+3,mid,separatorW+1,10,n.teamStatus?theme.text:theme.goldInk,'left',sans,'700');
      const nickX=textX+numberW+separatorW+6,nickW=Math.max(0,labelW-(nickX-labelX)-5-meW);
      ctx.save();rect(ctx,nickX,nameY,nickW,labelH,0);ctx.clip();const shortName=nickW<measureWebText('…',11.5,'system','400')+11.5; text(ctx,n.text,nickX,mid,shortName?Math.max(nicknameW,nickW):nickW,11.5,theme.text,'left',systemSans,'400');ctx.restore();
      if(n.selfPlayer){const pillX=labelX+labelW-20.5;fill(ctx,{...n,x:pillX,y:mid-6.25,width:15.5,height:12.5},n.teamStatus?theme.blueWash:'#38bdf840',3,n.teamStatus?'#a3f9e6':'#38bdf899');text(ctx,'我',pillX+7.75,mid,12,8.5,n.teamStatus?theme.text:theme.blue,'center',sans,'700');}
      ctx.restore();

      if (n.badge) {
        const winner=n.badge.includes('胜'),bw=measureWebText(n.badge,9.5,'sans','700')+12,bh=14.5;
        ctx.save();shadow(ctx,theme.shadow,4,2);fill(ctx, { ...n, x: avatarX + diameter / 2 - bw / 2, y: avatarY - 8, width: bw, height: bh },
          gradient(ctx, n, winner?['#eab308','#ca8a04']:['#f59e0b', theme.goldShade],135), 7, winner?'#fef08a':'#fef3c7');ctx.restore();
        text(ctx, n.badge, avatarX + diameter / 2, avatarY - 8+bh/2, bw - 10, 9.5, winner?'#422006':theme.text, 'center', sans, '700');
      }
      if (n.teamStatus) {
        const bx = n.badge ? (left ? avatarX + 46 : avatarX - 34) : avatarX;
        fill(ctx,{...n,x:bx,y:avatarY-12,width:30,height:14},theme.blueSelected,7,'#7ef5dc');
        text(ctx,n.teamStatus,bx+15,avatarY-5,28,9.5,theme.text,'center',sans,'700');
      }

      if (n.detail) {
        if (model.web!.room?.game) {
          text(ctx, n.detail, avatarX + diameter / 2, avatarY + diameter - 5, 30, 12);
        } else {
          text(ctx, n.detail, labelX + labelW / 2, nameY + labelH + 10, labelW, 9, theme.muted);
        }
      }
  } else if (n.kind === 'altar') {
    const r=n.width/2;
    ctx.save();shadow(ctx,'rgba(255,216,117,0.35)',20,0);circle(ctx,cx,cy,r,theme.background,theme.border);ctx.restore();
    circle(ctx,cx,cy,r-3,theme.background,'rgba(212,163,89,0.6)');
    const compact=n.width<48, directionW=Math.min(n.width-4,measureWebText(n.detail??'',9,'sans','700')+textGraphemes(n.detail??'').length*.5+8);
    ctx.save();const symbolY=cy-(compact?5:14.5);ctx.translate(cx,symbolY);ctx.rotate(sceneMotion(model.web?.animationTime??0).angle*(n.detail?.includes('逆')?-1:1));shadow(ctx,'rgba(255,216,117,0.9)',12,0);text(ctx,n.text,0,0,n.width,clamp(18,viewportWidth*.054,28),theme.accent);ctx.restore();
    if(!compact){fill(ctx,{...n,x:cx-directionW/2,y:cy-2,width:directionW,height:15},theme.background,7,theme.rule);
    text(ctx,n.detail??'',cx,cy+5.5,directionW,9,theme.muted,'center',sans,'700',.5);}
    if(n.count===undefined&&model.web?.room?.game?.result)text(ctx,'胜负已分',cx,cy+(compact?9:20),n.width,10,theme.accent,'center',sans,'600',.5);
    if(n.count)text(ctx,'第 '+n.count+' 难',cx,cy+(compact?9:20),n.width,10,theme.accent,'center',sans,'600',.5);
  } else if (n.kind === 'panel') {
    ctx.save();
    if(n.id==='arena-frame') {
      arenaFill(ctx,n);
    } else if(n.id==='mode-frame') homeControl(ctx,n,24);
    else {shadow(ctx,theme.shadow,22,n.id==='action-dock'?-8:3);fill(ctx,n,gradient(ctx,n,paper),n.id==='action-dock'?26:18,n.id==='action-dock'?theme.border:theme.rule);}
    ctx.restore();
    if(n.id==='action-dock'&&model.web?.room?.game){
      edge(ctx,n,26);
      const dw=clamp(70,n.width*.18,105),dh=clamp(38,n.width*.1,58);
      art(ctx,artwork,'dragon-left',n.x-4,n.y+n.height-dh,dw,dh);art(ctx,artwork,'dragon-right',n.x+n.width-dw+4,n.y+n.height-dh,dw,dh);
    }
    if(n.text)text(ctx,n.text,cx,n.y+28,n.width-30,22,theme.accent,'center',display,'700');
  } else if (n.kind === 'label') {
    if (n.id === 'brand') {
      outlinedText(ctx,n.text,cx,cy,n.width-8,n.fontSize??30,'#842b18',calligraphy,.8);
    } else if (n.id === 'ribbon') {
      const g=ctx.createLinearGradient(n.x,n.y,n.x+n.width,n.y);for(const [p,c] of [[0,'transparent'],[.15,theme.panel],[.5,theme.panel],[.85,theme.panel],[1,'transparent']] as const)g.addColorStop(p,c);
      ctx.fillStyle=g;ctx.fillRect(n.x,n.y,n.width,n.height);rule(ctx,n,theme.border);rule(ctx,{...n,y:n.y+n.height},theme.border);
      if(model.web?.room&&!model.web.room.game){text(ctx,'〰',cx-132,cy,20,14,theme.goldInk);text(ctx,'〰',cx+132,cy,20,14,theme.goldInk);}else{art(ctx,artwork,'cloud-left',n.x+3,n.y+9,26,14);art(ctx,artwork,'cloud-right',n.x+n.width-29,n.y+9,26,14);}
      const lines=n.text.split('\n');lines.forEach((line,i)=>text(ctx,line,cx,cy+(i-(lines.length-1)/2)*19,n.width-48,model.web?.room&&!model.web.room.game?21:n.fontSize??clamp(12.5,(n.width+20)*.034,15),theme.text,'center',calligraphy,'700',n.letterSpacing??0));
    } else if(n.id==='free-access') {
      ctx.save();shadow(ctx,'#ffd87566',12,0);fill(ctx,n,gradient(ctx,n,paper),14,theme.border);ctx.restore();
      text(ctx,n.text,cx,cy,n.width-20,11,theme.text,'center',display,'400',.3);
    } else if(n.id==='footer-dot')text(ctx,'·',cx,cy,20,13,theme.muted);
    else if(['footer-rule','dock-divider'].includes(n.id)) rule(ctx,n);
    else if(n.id==='dock-rule'){ctx.font=`700 13px ${display}`;const lines=wrapText(n.text,n.width,t=>ctx.measureText(t).width+Math.max(0,textGraphemes(t).length-1));lines.forEach((line,i)=>text(ctx,line,cx,n.y+(i+.5)*16.890625,n.width,13,theme.accent,'center',display,'700',1));}
    else if(n.id==='dock-waiting') {
      const lines=n.text.split('\n');lines.forEach((line,index)=>text(ctx,line,cx,cy+(index-(lines.length-1)/2)*23,n.width-8,index?12:16,index?theme.muted:theme.accent,'center',index?sans:display,'700'));
    } else {
      if (n.id === 'score') {fill(ctx,n,gradient(ctx,n,[theme.background,theme.panel,theme.background],90),0,'transparent');rule(ctx,n,theme.rule);rule(ctx,{...n,y:n.y+n.height},theme.rule);const {parts,widths}=JSON.parse(n.detail!) as {parts:string[];widths:number[]};const rows:number[][]=[[]];let rowW=0;for(let i=0;i<parts.length;i++){if(rowW&&rowW+8+widths[i]!>n.width-12){rows.push([]);rowW=0;}rows.at(-1)!.push(i);rowW+=(rowW?8:0)+widths[i]!;}let py=n.y+4;for(const row of rows){const rh=row.some(i=>i%2)?16:11,total=row.reduce((sum,i)=>sum+widths[i]!,0)+8*(row.length-1);let px=cx-total/2;for(const i of row){if(i===6){const camps=parts[i]!.split(' ');let campX=px;for(const [j,camp]of camps.entries()){const cw=measureWebText(camp,11,'sans');text(ctx,camp,campX,py+rh/2,cw+1,11,j?theme.danger:theme.blue,'left',sans);campX+=cw+6;}}else if(i===2){const iw=measureWebText('♨',11,'sans');text(ctx,'♨',px,py+rh/2,iw+1,11,theme.muted,'left',sans);text(ctx,parts[i]!.slice(1),px+iw,py+rh/2,widths[i]!-iw+1,11,theme.muted,'left',sans);}else text(ctx,parts[i]!,px,py+rh/2,widths[i]!+1,11,i%2?theme.goldInk:theme.muted,'left',sans);px+=widths[i]!+8;}py+=rh+8;}return;}
      if (model.web?.page === 'sheet' && !['page-title'].includes(n.id)) fill(ctx, n, theme.background, 10, 'rgba(212,163,89,.26)');
      const lines = n.id === 'score' || n.id === 'page-title' ? [n.text] : n.lines ?? wrapText(n.text, n.width - 20);
      const fontSize = n.id === 'score' ? 10 : n.id === 'page-title' ? 16 : n.muted ? 11 : 13;
      lines.forEach((line, index) => text(ctx, line, cx, n.y + (n.height - lines.length * 22) / 2 + 11 + index * 22, n.width - 16, fontSize, n.team === 'blue' ? theme.blue : n.team === 'red' ? theme.danger : n.muted ? theme.muted : theme.text));
    }
  } else {
    const primary = n.primary, home=model.web!.page==='home', table=model.web!.page==='table';
    const isDirection=n.id==='direction',isCTA=n.id==='propose'||n.id==='startTeamVote';
    const color=n.kind==='input' ? theme.field : gradient(ctx,n,
      isCTA&&n.disabled ? paper : primary ? (isCTA ? goldButton : blueCard) : isDirection ? goldButton : paper);
    ctx.save();ctx.globalAlpha=n.disabled&&!isCTA ? .58 : 1;
    const radius=n.badge==='table-toolbar'&&!['sound','leave','exitPractice','bot'].includes(n.id)?4:home&&['create','join'].includes(n.id)?14:n.badge==='utility'?6:n.id==='copyRoom'?5:n.kind==='choice'?12:n.height/2;
    if(home&&!n.muted&&!n.id.startsWith('mode:'))homeControl(ctx,n,radius,!!primary);
    else if(n.badge==='utility')utilityFill(ctx,n);
    else if(!n.muted&&!(home&&n.id.startsWith('mode:'))){shadow(ctx);fill(ctx,n,color,radius,primary&&home?'#f5dfa8':n.selected?'#f5dfa8':theme.border);ctx.shadowBlur=0;ctx.shadowOffsetY=0;if(!n.fixed&&n.badge!=='table-toolbar')edge(ctx,n,radius);}
    if(home&&n.id.startsWith('mode:')&&n.selected){homeControl(ctx,n,16,true);}
    if(home&&n.id==='friends'&&n.count){const label=n.width<64?'仙友':'👥 仙友';text(ctx,label,cx-9,cy,n.width-26,n.fontSize??13,theme.text,'center',homeInterface,'400');circle(ctx,n.x+n.width-12,cy,8,'#dc2626','#f87171');text(ctx,String(Math.min(n.count,99)),n.x+n.width-12,cy,15,11,theme.text,'center',sans,'700');ctx.restore();return;}
    if(n.id==='sound'){
      const enabled=soundEnabled(model.web?.soundPreferences);
      fill(ctx,n,enabled?gradient(ctx,n,['#0f766e','#047857'],150):'#fef2f2',radius,enabled?'#99f6e4':'#dc2626');
      soundIcon(ctx,cx,cy,!enabled,enabled?'#ffffff':'#b91c1c');ctx.restore();return;
    }
    if(table&&n.badge==='table-toolbar'&&n.id.startsWith('voice:')){
      const vp=n.id==='voice:join'?{colors:['#0f766e','#047857'],border:'#a7f3d0',ink:'#ffffff'}
        :n.id==='voice:leave'?{colors:['#dc2626','#991b1b'],border:'#fecaca',ink:'#ffffff'}
        :n.tone==='green'?{colors:['#16a34a','#15803d'],border:'#bbf7d0',ink:'#ffffff'}
        :n.tone==='blue'?{colors:['#0284c7','#0369a1'],border:'#bae6fd',ink:'#ffffff'}
        :n.id==='voice:microphone'?{colors:['#b45309','#92400e'],border:'#fde68a',ink:'#fffbeb'}
        :{colors:['#0e7490','#155e75'],border:'#a5f3fc',ink:'#ffffff'};
      fill(ctx,n,gradient(ctx,n,vp.colors,150),radius,vp.border);
      text(ctx,n.text,cx,cy,n.width-4,n.fontSize??(n.width<45?10:11),vp.ink,'center',sans,'700');ctx.restore();return;
    }
    if(table&&(n.fixed||n.badge==='table-toolbar')&&['leave','exitPractice'].includes(n.id)){ctx.save();ctx.translate(n.x+1,n.y+1);ctx.strokeStyle=theme.goldInk;ctx.lineWidth=2;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(9,14);ctx.lineTo(5,10);ctx.lineTo(9,6);ctx.moveTo(5,10);ctx.lineTo(16,10);ctx.bezierCurveTo(22,10,22,18,16,18);strokeFrame(ctx);ctx.restore();ctx.restore();return;}
    if(n.id==='copyRoom'){
      circle(ctx,n.x+8,n.y+8,3,'#22c55e','#22c55e');
      const m=/^(房号\s*)(\d+)$/.exec(n.text);
      if(m){const lw=measureWebText(m[1]!,11,'sans','700');text(ctx,m[1]!,n.x+14,n.y+8,lw+1,11,theme.accent,'left',sans,'700');text(ctx,m[2]!,n.x+14+lw,n.y+8,Math.max(0,n.width-16-lw),11,theme.accent,'left',monoFont,'700');}
      else text(ctx,n.text,n.x+14,n.y+8,n.width-16,11,theme.accent,'left',sans,'700');
      text(ctx,n.detail??'',n.x+5,n.y+20,n.width-6,8,theme.muted,'left');ctx.restore();return;
    }
    if(home&&n.badge==='home-avatar'&&n.image){circle(ctx,n.x+17,cy,14,theme.background,theme.border);ctx.save();circle(ctx,n.x+17,cy,13,theme.background);ctx.clip();const avatar=artwork?.get(paperAvatar(n.image));if(avatar?.width)ctx.drawImage(avatar as CanvasImageSource,n.x+4,cy-13,26,26);ctx.restore();text(ctx,n.text,n.x+32+(n.width-37)/2,cy,n.width-36,12,theme.text,'center',systemSans,'400');ctx.restore();return;}
    if(isCTA&&!n.disabled){art(ctx,artwork,'cloud-left',n.x+5,cy-8,24,14);art(ctx,artwork,'cloud-right',n.x+n.width-29,cy-8,24,14);}
    if(home&&n.image){const icon=20,gap=8,available=n.width-28-icon-gap;let size=n.fontSize??16;ctx.font='400 '+size+'px '+homeInterface;while(size>11&&ctx.measureText(n.text).width>available){size-=.5;ctx.font='400 '+size+'px '+homeInterface;}const textWidth=Math.min(available,ctx.measureText(n.text).width),left=cx-(icon+gap+textWidth)/2;
      const inviter=n.badge==='inviter'?artwork?.get(paperAvatar(n.image)):undefined;
      if(inviter?.width){
        ctx.save();circle(ctx,left+icon/2,cy,icon/2,theme.background);ctx.clip();
        ctx.drawImage(inviter as CanvasImageSource,left,cy-icon/2,icon,icon);ctx.restore();
      }else art(ctx,artwork,n.badge==='inviter'?'crown':n.image.slice(8,-4),left,cy-icon/2,icon,icon);
      text(ctx,n.text,left+icon+gap,cy,textWidth+.5,size,['create','join','invitation'].includes(n.id)?theme.field:theme.text,'left',homeInterface,'400');ctx.restore();return;}
    if (n.id.startsWith('mission-choice:')) {
      const success = n.id.endsWith('success'), icon = artwork?.get('emblems/' + (success ? 'blue' : 'red') + '.png');
      if (icon) ctx.drawImage(icon as CanvasImageSource, cx - 30, n.y + 24, 60, 60);
      text(ctx, n.text, cx, n.y + 108, n.width - 20, 20, success ? theme.success : theme.danger);
      text(ctx, n.selected ? '✓ 已选中' : '点击选择', cx, n.y + 132, n.width - 20, 11, theme.muted);
      ctx.restore(); return;
    }
    const lines = home || isDirection || isCTA || n.height <= 38 || n.badge==='utility' ? [table && (n.fixed||n.badge==='table-toolbar') && n.width<45 ? n.text.replace(' ', '') : n.text] : n.lines ?? wrapText(n.text, n.width - 20);
    const fontFace = home ? homeInterface : n.kind === 'input' || n.kind === 'tab' ? sans : isDirection || isCTA ? calligraphy : home && n.height > 38 && n.kind !== 'button' ? display : sans;
    if(home&&n.muted)shadow(ctx,'#4a381e',4,1);
    const fontWt = home || n.kind === 'input' ? '400' : home && n.height <= 36 ? '500' : '700';
    lines.forEach((line, index) => text(ctx, line, cx+(home&&n.image&&n.badge!=='home-avatar'?12:0), n.y + (n.height - lines.length * 21) / 2 + 10 + index * 21, table ? n.width-4 : home&&n.muted?n.width-2:n.width-14, home ? n.fontSize??13 : n.badge==='utility'?clamp(12,viewportWidth*.034,14):table&&(n.fixed||n.badge==='table-toolbar')?(n.fontSize??(n.width<45?11:13)):isDirection?14.5:14, home&&n.muted?'#fff3cc':n.kind === 'input' ? theme.muted : n.id==='logout'?theme.danger:isCTA&&n.disabled?theme.muted:isDirection||isCTA?theme.accent:theme.text, 'center', fontFace, fontWt));
    ctx.restore();
  }
}

export function configureDocumentMetrics(canvas:HTMLCanvasElement){
 const ctx=canvas.getContext('2d');if(!ctx)return;
 setDocumentTextMeasurer((value,size,face='sans',weight='400')=>{
   value=value.replace(/[\ufe0e\ufe0f]/g,'');const resolved=resolvedFont(familyForFace(face),size,weight),key=resolved.font+'|'+value;
   const cached=documentWidths.get(key);if(cached!==undefined)return cached;
   ctx.save();ctx.font=resolved.font;const width=inlineWidth(ctx,value,size,resolved.narrowDot);ctx.restore();
   if(documentWidths.size>8192)documentWidths.clear();documentWidths.set(key,width);return width;
 });
}
const bodyRasters=new WeakMap<HTMLCanvasElement,{key:string;layers:ScrollRasterCache[]}>();
export function clearPlayerRenderCache(canvas:HTMLCanvasElement){
  backdrops.delete(canvas);
  bodyRasters.get(canvas)?.layers.forEach(layer=>layer.clear());
  bodyRasters.delete(canvas);
  documentWidths.clear();
}
function paintTeamVote(ctx: CanvasRenderingContext2D, layout: WebLayout,
  { stamp, age }: NonNullable<NonNullable<ScreenModel['web']>['voteFrame']>) {
  const arena = layout.nodes.find(n => n.id === 'arena-frame');
  if (!arena) return;
  const seats = layout.nodes.filter(n => n.skin === 'orbit-seat');
  const box = stampBox(arena, seats);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, layout.contentTop, arena.x * 2 + arena.width, layout.contentBottom - layout.contentTop);
  ctx.clip();
  if (box) paintVoteStamp(ctx, box, stamp, age, calligraphy, sans);
  if (stamp.captainId && age < 1200) {
    const score = layout.nodes.find(n => n.skin === 'score-bar');
    if (score?.detail) {
      const { widths } = JSON.parse(score.detail) as { widths: number[] };
      const total = widths.reduce((a, b) => a + b, 0) + (widths.length - 1) * 6;
      const x = Math.max(score.x + 8, score.x + (score.width - total) / 2) + widths[0]! + widths[1]! + 12;
      ctx.globalAlpha = Math.sin(Math.PI * age / 600) ** 2;
      ctx.strokeStyle = '#bf6912';
      ctx.lineWidth = 1.5;
      rect(ctx, x - 4, score.y + 4, widths[2]! + 8, score.height - 8, 6);
      ctx.stroke();
    }
  }
  const seat = seats.find(n => n.id === 'player:' + stamp.captainId && n.badge?.includes('队长'));
  if (seat && age >= 1200 && age < 2480) {
    const d = seat.avatarSize ?? 44, x = seat.x + seat.width / 2, y = seat.y + d / 2;
    const pulse = Math.sin(Math.PI * (age - 1200) / 640) ** 2;
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = '#ffce47';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, y, d / 2 + 2 + pulse, 0, Math.PI * 2); ctx.stroke();
    const { captain, size } = seatCornerBadgeLayout(d);
    ctx.beginPath();
    ctx.arc(x - d / 2 + captain.x + size / 2, seat.y + captain.y + size / 2, size / 2 + 1, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function renderWebScreen(model: ScreenModel, canvas: HTMLCanvasElement, v: SafeViewport, artwork?: Artwork, preparedLayout?: WebLayout): HitRegion[] {
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas 2D is unavailable');
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  configureDocumentMetrics(canvas);
  const modal = model.web!.document?.modal;
  if (modal) {
    const underlay=model.web!.underlay??{title:'',rows:[],web:{page:'home' as const,user:model.web!.document?.user,guestHome:!model.web!.document?.user}};
    if(model.web!.document?.kind==='auth'&&!model.web!.document.switchingAccount&&model.web!.authMode!=='switch'){
      const path=model.web!.settings?.brawlModeEnabled?'home/brawl-duel-mobile.jpg':'home/duel-mobile.jpg';
      const backdrop={title:path,rows:[]};
      if(!drawBlurredBackdrop(canvas,ctx,v,backdrop,artwork,true)){
        const img=artwork?.get(path);
        ctx.fillStyle=theme.panel;ctx.fillRect(0,0,v.width,v.height);
        if(img?.width&&img.height)drawHomeArtwork(ctx,img as CanvasImageSource & {width:number;height:number},0,0,v.width,v.height);
        drawBlurredBackdrop(canvas,ctx,v,backdrop,artwork);
      }
    }else if(model.web!.document?.kind==='admin-friends')renderWebScreen(underlay,canvas,v,artwork);
    else if(!drawBlurredBackdrop(canvas,ctx,v,underlay,artwork,true)){renderWebScreen(underlay,canvas,v,artwork);drawBlurredBackdrop(canvas,ctx,v,underlay,artwork);}
    ctx.fillStyle = model.web!.document?.adminReplay?'rgba(0,0,0,.82)':model.web!.document?.kind==='chat'&&model.web!.document?.activeTab!=='direct'?theme.shadow:model.web!.document?.kind==='art'?'rgba(4,9,16,.88)':model.web!.document?.kind==='admin-friends'?'rgba(0,0,0,.7)':'rgba(43,33,24,0.48)';
    ctx.fillRect(0, 0, v.width, v.height);
  }
  const scene = model.web!.background ?? (model.web!.page === 'home' ? 'gate' : model.web!.page === 'setup' ? 'library' : model.web!.page === 'table' ? model.web!.room?.game ? 'sword' : 'pavilion' : 'library');
  if (!modal) { ctx.fillStyle = theme.background; ctx.fillRect(0, 0, v.width, v.height); }
  const admin=model.web!.document?.kind==='admin';
  if(admin){const g=ctx.createRadialGradient(v.width/2,v.height*.1,0,v.width/2,v.height*.1,v.height);g.addColorStop(0,theme.background);g.addColorStop(1,theme.inset);ctx.fillStyle=g;ctx.fillRect(0,0,v.width,v.height);}
  const setup=!modal&&model.web!.page==='setup',setupSettings=model.web!.document?.settings??model.web!.settings;
  const backgroundKey=setup?(setupSettings?.brawlModeEnabled?'home/brawl-duel-mobile.jpg':'home/duel-mobile.jpg'):'scenes/'+scene+'.webp';
  const bg=admin?undefined:artwork?.get(backgroundKey);
  if(!modal&&bg?.width&&bg.height){
    if(setup){
      // Reuse the compressed mode artwork. Limit the portrait band rather than stretching faces on desktop.
      const artW=Math.min(v.width,v.height*bg.width/(bg.height*.5));
      drawHomeArtwork(ctx,bg as CanvasImageSource & {width:number;height:number},(v.width-artW)/2,0,artW,v.height);
    }else{
      const scale=Math.max(v.width/bg.width,v.height/bg.height);
      ctx.drawImage(bg as CanvasImageSource,(v.width-bg.width*scale)/2,(v.height-bg.height*scale)*(scene==='gate'?.46:scene==='sword'?.4:scene==='pavilion'?.55:.5),bg.width*scale,bg.height*scale);
    }
  }
  if (model.web?.sheet === 'dealing') {
    const shade = ctx.createLinearGradient(0, 0, 0, v.height);
    shade.addColorStop(0, '#18173a1f'); shade.addColorStop(.4, '#280e1717'); shade.addColorStop(1, '#441b1a29');
    ctx.fillStyle = shade; ctx.fillRect(0, 0, v.width, v.height);
  }
  const layout = preparedLayout ?? layoutWebScreen(model, v);
  const moving=layout.nodes.filter(n=>!n.fixed);
  const factory=backdropFactory??(canvas.ownerDocument?()=>canvas.ownerDocument.createElement('canvas'):undefined);
  // Preserve individual clipping and sticky headers on non-linear surfaces via direct painting.
  const cacheable=!layout.editing&&!!factory&&hasLinearScrollGeometry(model)&&moving.every(n=>(n.clipTop??layout.contentTop)===layout.contentTop&&(n.clipBottom??layout.contentBottom)===layout.contentBottom);
  let cached=bodyRasters.get(canvas);
  if(cacheable){
    const {scroll:_scroll,web,...content}=model;
    const {animationTime:_time,voteFrame:_vote,...webContent}=web!;
    const key=JSON.stringify([content,webContent,v,fontRevision,artwork?.revision??0]);
    if(!cached||cached.key!==key){cached?.layers.forEach(layer=>layer.clear());cached={key,layers:[]};bodyRasters.set(canvas,cached);}
  }else{cached?.layers.forEach(layer=>layer.clear());bodyRasters.delete(canvas);}
  const paintVisible=(node:WebNode)=>{
    // Clipping alone still issues all text/image draw calls for long documents.
    if (node.y + node.height < (node.clipTop ?? v.top) - 24 || node.y > (node.clipBottom ?? v.height-v.bottom) + 24) return;
    ctx.save();
    if (!node.fixed || node.clipLeft!==undefined || node.clipRight!==undefined) { ctx.beginPath(); ctx.rect(node.clipLeft??0, node.clipTop ?? (node.fixed?v.top:layout.contentTop), (node.clipRight??v.width)-(node.clipLeft??0), (node.clipBottom ?? (node.fixed?v.height-v.bottom:layout.contentBottom)) - (node.clipTop ?? (node.fixed?v.top:layout.contentTop))); ctx.clip(); }
    drawNode(ctx, node, model, v.width, artwork); ctx.restore();
  };
  // A modal or legacy sheet frame belongs behind its body; fixed headers/footers remain above the raster.
  const isBackdropPanel=(n:WebNode)=>n.id==='dialog-frame'||n.id==='sheet-frame';
  layout.nodes.filter(n=>n.fixed&&isBackdropPanel(n)).forEach(paintVisible);
  let layerIndex=0,pending:WebNode[]=[];
  const paintBody=()=>{
    if(!pending.length)return;
    let rasterized=false;
    if(cacheable&&cached){
      const layer=cached.layers[layerIndex]??(cached.layers[layerIndex]=new ScrollRasterCache());
      rasterized=layer.draw(ctx,{key:cached.key+'|'+layerIndex,width:v.width,ratio:Math.max(1,canvas.width/v.width),scroll:Math.max(0,Math.min(model.scroll??0,layout.maxScroll)),top:layout.contentTop,bottom:layout.contentBottom,nodes:pending,factory,paint:(c,n)=>{
        c.save();
        if(n.clipLeft!==undefined||n.clipRight!==undefined){c.beginPath();c.rect(n.clipLeft??0,n.y-24,(n.clipRight??v.width)-(n.clipLeft??0),n.height+48);c.clip();}
        drawNode(c,n,model,v.width,artwork);c.restore();
      }});
    }
    if(!rasterized)pending.forEach(paintVisible);
    pending=[];layerIndex++;
  };
  // Keep moving decorations outside the cached table and action layers.
  for(const node of moving){if(node.kind==='altar'){paintBody();paintVisible(node);}else pending.push(node);}
  paintBody();
  if (model.web?.voteFrame) paintTeamVote(ctx, layout, model.web.voteFrame);
  layout.nodes.filter(n=>n.fixed&&n.kind==='panel'&&!isBackdropPanel(n)).forEach(paintVisible);
  layout.nodes.filter(n=>n.fixed&&n.kind!=='panel').forEach(paintVisible);
  // Web mobile surfaces scroll by touch without a persistent decorative scrollbar.
  // Reverse paint order so a toast or fixed dock owns the tap instead of a covered seat.
  if(model.web!.document)return [...layout.nodes.filter(n=>!n.disabled&&['button','choice','tab'].includes(n.kind)&&n.y+n.height>(n.clipTop??v.top)&&n.y<(n.clipBottom??v.height-v.bottom)).reverse().sort((a,b)=>Number(Boolean(b.fixed))-Number(Boolean(a.fixed))),...layout.nodes.filter(n=>n.kind==='hitbox')].map(n=>navigationHitArea(n,v));
  const hitPriority=(n:WebNode)=>n.id==='dismiss:invitation'?3:['notice','error','announcement','invitation'].includes(n.id)?2:n.fixed?1:n.skin==='waiting-kick'||n.skin==='waiting-name-edit'?0.5:0;
  return [...layout.nodes].sort((a, b) => hitPriority(b) - hitPriority(a) || Number(b.skin==='orbit-metadata-hitbox')-Number(a.skin==='orbit-metadata-hitbox'))
    .filter(node => !node.disabled && !['label', 'panel', 'altar', 'metric'].includes(node.kind)
      && node.y + node.height > (node.clipTop ?? v.top) && node.y < (node.clipBottom ?? v.height - v.bottom)).map(n=>navigationHitArea(n,v));
}
