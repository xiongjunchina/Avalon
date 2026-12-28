import type {FriendSummary, Member} from '@avalon/contracts';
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

export function publicPlayerCardScreen(input:{
  member: Member;
  selfId: string;
  isHost: boolean;
  canKick: boolean;
  canTransfer?: boolean;
  inGame: boolean;
  isMuted?: boolean;
  canToggleMute?: boolean;
  labels?: string[];
  brawlSkills?: string[];
  friend?: FriendSummary;
  feedback?: string;
}, underlay: ScreenModel): ScreenModel {
  const { member, selfId, isHost, canKick, inGame, isMuted, canToggleMute, labels = [], brawlSkills = [], friend, feedback } = input;
  const isSelf = member.id === selfId;
  const code = member.playerCode && /^\d{6}$/.test(member.playerCode) ? member.playerCode : undefined;
  const statusBits = [
    isHost ? '房主' : undefined,
    member.online ? (inGame ? '在线' : member.ready ? '已准备' : '未准备') : '暂时离线',
  ].filter(Boolean).join(' · ');
  const rows: ScreenModel['rows'] = [
    { id: 'summary:player', text: `${member.seat}号 ${member.nickname}${isSelf ? '（你）' : ''}${statusBits ? ' · ' + statusBits : ''}` },
    { id: 'summary:playerCode', text: code ? `仙友 ID：#${code}` : '仙友 ID：暂无' },
    ...(feedback ? [{ id: 'notice:feedback', text: feedback }] : []),
    ...(labels.length ? [{ id: 'notice:metadata', text: labels.join(' · ') }] : []),
    ...brawlSkills.map((skill, idx) => ({ id: 'notice:brawlSkill:' + idx, text: skill })),
    ...(code ? [{ id: `memberCode:copy:${code}`, text: '复制仙友 ID' }] : []),
    ...(isSelf && !inGame ? [{ id: 'editMyProfile', text: '修改昵称与头像' }] : []),
    ...(!isSelf && code ? (
      friend?.status === 'accepted'
        ? [{ id: 'guide:friendState', text: '✓ 你们已经是仙友了' }]
        : friend?.status === 'pending' && friend.isSender
          ? [{ id: 'guide:friendState', text: '已发送仙友申请，等待对方确认' }]
          : friend?.status === 'pending'
            ? [{ id: `memberFriend:accept:${member.id}`, text: '同意对方仙友申请' }]
            : [{ id: `memberFriend:add:${member.id}`, text: '添加为仙友' }]
    ) : []),
    ...(canToggleMute && !isSelf ? [{ id: `playerMute:toggle:${member.id}`, text: isMuted ? '🔊 解除闭麦' : '🔇 临时闭麦' }] : []),
    ...(input.canTransfer && !isSelf && member.online ? [{ id: `memberTransfer:${member.id}`, text: '转交房主' }] : []),
    ...(canKick && !isSelf ? [{ id: `memberKick:${member.id}`, text: '移出房间' }] : []),
    { id: 'guide:metadata', text: isSelf ? (inGame ? '仅展示你的公开状态与仙友 ID。' : '可修改昵称与头像，或复制仙友 ID 分享给好友。') : inGame ? '仅展示公开信息与仙友 ID；添加后可私聊或邀请入房。' : '点击复制仙友 ID，或直接发送仙友申请。' },
  ];
  return {
    title: inGame ? '仙友公开状态' : '仙友名片',
    rows,
    web: { page: 'sheet', backId: 'auxiliaryClose', background: inGame ? 'sword' : 'pavilion', underlay, document: { kind: 'public-status', modal: true } },
  };
}
