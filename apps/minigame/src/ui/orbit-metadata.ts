import type {ScreenModel} from './widgets.js';

export type OrbitMetadataPages=Record<string,{key:string;page:number}>;

const criticalOrder=['避嫌','镇压','禁选','结茧','吞天','流沙','罚禁'];
export function orbitCriticalCaption(seat:{criticalStatuses?:string[]}){
  const labels=[...new Set(seat.criticalStatuses??[])].sort((a,b)=>criticalOrder.indexOf(a)-criticalOrder.indexOf(b));
  if(!labels.length)return undefined;
  return labels.length>1?labels[0]+' +'+(labels.length-1):labels[0];
}

export function describePublicStatus(text:string){
  const details:Record<string,string>={避嫌:'舍己为公，本难队长不可自选上车',镇压:'五行山镇压，当轮禁选、禁投',禁选:'后天人种袋，本轮禁止入选',结茧:'盘丝结茧，当轮禁止入选',吞天:'大口吞天，本难禁止入选',流沙:'弱水流沙，本难禁止入选',罚禁:'军令状受罚，本难禁止上车'};
  return details[text]?text+'：'+details[text]:text;
}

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
