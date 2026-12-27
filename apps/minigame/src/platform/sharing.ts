import { shareRoomKey } from '../../../../packages/contracts/src/room-join.js';
import type { RoomView } from '@avalon/contracts';
import type { WxRuntime } from './wechat.js';

type ShareRuntime = Pick<WxRuntime, 'onShareAppMessage' | 'onShareTimeline' | 'showShareMenu' | 'shareAppMessage'>;

// Never use a screenshot of the current canvas. It can contain private roles or chat.
export function gameCard(brawl = false) {
  return {
    title: '嘻游 · 谁是真悟空｜一起来玩西游身份推理',
    imageUrl: brawl ? 'art/home/brawl-duel-mobile.jpg' : 'art/home/duel-mobile.jpg',
  };
}

export function inviteCard(room: RoomView) {
  if (room.phase !== 'waiting' || !room.acceptingNewMembers || room.members.length >= room.settings.playerCount) return;
  const mode = room.settings.brawlModeEnabled ? '仙魔大乱斗' : '经典推理';
  return {
    ...gameCard(room.settings.brawlModeEnabled),
    title: `嘻游 · 谁是真悟空｜${mode} ${room.settings.playerCount}人局，邀你加入房间 ${room.code}`,
    query: 'invite=' + encodeURIComponent(shareRoomKey(room)),
  };
}

export function enableSharing(wx: ShareRuntime, current: () => { lobby?: RoomView; brawl?: boolean }) {
  wx.onShareAppMessage?.(() => {
    const { lobby, brawl } = current();
    return (lobby && inviteCard(lobby)) || gameCard(brawl);
  });
  // Moments is public. Do not forward a room token, even from a waiting room.
  const friendsOnly = () => {
    try { wx.showShareMenu?.({ menus: ['shareAppMessage'] }); }
    catch { /* Explicit in-room sharing remains available on older clients. */ }
  };
  if (!wx.onShareTimeline) return friendsOnly();
  try {
    wx.onShareTimeline(() => gameCard(current().brawl));
    wx.showShareMenu?.({ menus: ['shareAppMessage', 'shareTimeline'], fail: friendsOnly });
  } catch { friendsOnly(); }
}
