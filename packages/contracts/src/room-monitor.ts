import type { AdminRoomSummary } from './index.js';

export const roomFilters = {active:'活跃房间',pending:'待回收',playing:'进行中'} as const;

function duration(seconds:number) {
  const value=Math.max(0,seconds);
  return Math.floor(value/60)+'分'+String(value%60).padStart(2,'0')+'秒';
}

export function roomTiming(room:AdminRoomSummary, now:number) {
  if (!room.offlineSince || !room.recycleAt) return [];
  const end=new Date(room.recycleAt);
  const left=Math.ceil((end.getTime()-now)/1000);
  const clock=[end.getHours(),end.getMinutes(),end.getSeconds()].map(n=>String(n).padStart(2,'0')).join(':');
  return [
    '已离线 '+duration(Math.floor((now-Date.parse(room.offlineSince))/1000)),
    '预计 '+clock+' 回收',
    left>0 ? '剩余 '+duration(left) : '已到期，等待服务器确认',
  ];
}
