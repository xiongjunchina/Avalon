import type {ScreenModel} from './widgets.js';

export type OrbitMetadataPages=Record<string,{key:string;page:number}>;

export function metadataPageAfterDrag(page:number,delta:number,width:number,count:number){
  return Math.max(0,Math.min(count-1,Math.round(page+delta/width)));
}

export function syncMetadataPages(pages:OrbitMetadataPages,seats:{id:string;metadataKey?:string}[]){
  const present=new Set(seats.map(seat=>seat.id));
  for(const id of Object.keys(pages))if(!present.has(id))delete pages[id];
  for(const seat of seats)if(pages[seat.id]?.key!==seat.metadataKey)pages[seat.id]={key:seat.metadataKey??'',page:0};
}

/** Only the labels already drawn on the public table enter this sheet. */
export function publicPlayerStatusScreen(player:{count?:number;text:string;labels:string[]},underlay:ScreenModel):ScreenModel{
  return {title:'仙友公开状态',rows:[
    {id:'summary:player',text:`${player.count}号 ${player.text}`},
    {id:'notice:metadata',text:player.labels.join(' · ')||'暂无额外公开状态'},
    {id:'guide:metadata',text:'这里只展示本局已公开的信息。'},
  ],web:{page:'sheet',backId:'auxiliaryClose',background:'sword',underlay,document:{kind:'public-status',modal:true}}};
}
