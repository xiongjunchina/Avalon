import type {ScreenModel} from './widgets.js';
import {compactSeatRestrictions} from '../../../web/src/seat-status-layout.js';

export function orbitCriticalCaption(seat:{criticalStatuses?:string[]}){
  const labels=compactSeatRestrictions(seat.criticalStatuses??[]);
  if(!labels.length)return undefined;
  return labels.join(' · ');
}

export function describePublicStatus(text:string){
  const details:Record<string,string>={避嫌:'舍己为公，本难队长不可自选上车',镇压:'五行山镇压，当轮禁选、禁投',禁投:'本轮禁止组队投票',禁选:'后天人种袋，本轮禁止入选',结茧:'盘丝结茧，当轮禁止入选',吞天:'大口吞天，本难禁止入选',流沙:'弱水流沙，本难禁止入选',罚禁:'军令状受罚，本难禁止上车'};
  return details[text]?text+'：'+details[text]:text;
}

/** Only the labels already drawn on the public table enter this sheet. */
export function publicPlayerStatusScreen(player:{count?:number;text:string;labels:string[]},underlay:ScreenModel):ScreenModel{
  return {title:'仙友公开状态',rows:[
    {id:'summary:player',text:`${player.count}号 ${player.text}`},
    {id:'notice:metadata',text:player.labels.join(' · ')||'暂无额外公开状态'},
    {id:'guide:metadata',text:'这里只展示本局已公开的信息。'},
  ],web:{page:'sheet',backId:'auxiliaryClose',background:'sword',underlay,document:{kind:'public-status',modal:true}}};
}
