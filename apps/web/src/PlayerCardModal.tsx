import { useEffect, useState, type ReactNode } from 'react';
import type { FriendSummary } from '@avalon/contracts';
import { api, describe } from './api';
import { transferPrompt } from '../../../packages/contracts/src/host-transfer';
import { Modal } from './Modal';

export interface PlayerCardMember {
  id: string;
  seat: number;
  nickname: string;
  online: boolean;
  ready?: boolean;
  playerCode?: string;
}

export function PlayerCardModal({
  member,
  selfId,
  isHost,
  inGame,
  allowFriendActions,
  canKick = false,
  isMuted = false,
  canToggleMute = false,
  onToggleMute,
  onKick,
  onTransferHost,
  onEditProfile,
  onClose,
  label = '仙友名片',
  extraContent,
}: {
  member: PlayerCardMember;
  selfId: string;
  isHost: boolean;
  inGame: boolean;
  allowFriendActions: boolean;
  canKick?: boolean;
  isMuted?: boolean;
  canToggleMute?: boolean;
  onToggleMute?: () => void;
  onKick?: () => void;
  onTransferHost?: () => void;
  onEditProfile?: () => void;
  onClose: () => void;
  label?: string;
  extraContent?: ReactNode;
}) {
  const isSelf = member.id === selfId;
  const code = member.playerCode && /^\d{6}$/.test(member.playerCode) ? member.playerCode : undefined;
  const [friend, setFriend] = useState<FriendSummary | undefined>();
  const [busy, setBusy] = useState(false);
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const eligible = !!onTransferHost;
  useEffect(() => { setConfirmTransfer(false); }, [member.id, member.seat, eligible]);

  useEffect(() => {
    setFeedback('');
    setError('');
    setFriend(undefined);
    if (!allowFriendActions || isSelf || !code) return;
    let active = true;
    void api<{ friends: FriendSummary[] }>('/friends')
      .then(res => {
        if (!active) return;
        setFriend(res.friends.find(item => item.id === member.id));
      })
      .catch(() => {});
    return () => { active = false; };
  }, [allowFriendActions, isSelf, code, member.id]);

  const statusText = [
    isHost ? '房主' : undefined,
    member.online ? (inGame ? '在线' : member.ready ? '已准备' : '未准备') : '暂时离线',
  ].filter(Boolean).join(' · ');

  const copyCode = async () => {
    if (!code) return;
    setError('');
    try {
      await navigator.clipboard.writeText(code);
      setFeedback(`已复制仙友 ID #${code}`);
    } catch {
      setError('复制失败，请长按或手动复制。');
    }
  };

  const addFriend = async () => {
    if (!code || busy) return;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const res = await api<{ success: boolean; status: 'pending' | 'accepted' }>('/friends/request', { query: code });
      setFeedback(res.status === 'accepted' ? '已成功结为仙友！' : '已发送仙友申请，等待对方确认。');
      const list = await api<{ friends: FriendSummary[] }>('/friends').catch(() => undefined);
      if (list) setFriend(list.friends.find(item => item.id === member.id));
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  const acceptFriend = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      await api(`/friends/${member.id}/accept`, {});
      setFeedback('已同意仙友申请！');
      const list = await api<{ friends: FriendSummary[] }>('/friends').catch(() => undefined);
      if (list) setFriend(list.friends.find(item => item.id === member.id));
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  if (confirmTransfer && onTransferHost) {
    return (
      <Modal label="转交房主" onClose={onClose}>
        <section className="table-modal-sheet player-card-sheet">
          <header className="table-modal-head">
            <strong>转交房主</strong>
            <button type="button" className="secondary tool-pill" onClick={onClose}>关闭</button>
          </header>
          <p className="player-card-transfer-prompt">{transferPrompt(member, inGame)}</p>
          <div className="player-card-actions">
            <button type="button" className="secondary" onClick={() => setConfirmTransfer(false)}>取消</button>
            <button type="button" onClick={onTransferHost}>确认转交</button>
          </div>
        </section>
      </Modal>
    );
  }

  return (
    <Modal label={label} onClose={onClose}>
      <section className="table-modal-sheet player-card-sheet">
        <header className="table-modal-head">
          <strong>{label}</strong>
          <button type="button" className="secondary tool-pill" onClick={onClose}>关闭</button>
        </header>
        <p className="player-card-identity">
          <span className="player-card-seat">{member.seat}号</span>
          <span className="player-card-nickname">{member.nickname}</span>
          {statusText && <span className="player-card-status"> · {statusText}</span>}
        </p>
        {code && (
          <div className="player-card-code-box">
            <span>仙友 ID：</span>
            <strong className="player-card-code-digits">#{code}</strong>
          </div>
        )}
        {extraContent}
        {feedback && <p className="player-card-feedback" role="status">{feedback}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="player-card-actions">
          {code && (
            <button type="button" className="secondary" onClick={() => void copyCode()}>
              复制仙友 ID
            </button>
          )}
          {isSelf && !inGame && onEditProfile && (
            <button type="button" onClick={onEditProfile}>
              修改昵称与头像
            </button>
          )}
          {allowFriendActions && !isSelf && code && (
            friend?.status === 'accepted' ? (
              <p className="player-card-friend-state">已是你的仙友</p>
            ) : friend?.status === 'pending' && friend.isSender ? (
              <p className="player-card-friend-state">已发送仙友申请</p>
            ) : friend?.status === 'pending' ? (
              <button type="button" disabled={busy} onClick={() => void acceptFriend()}>
                {busy ? '处理中…' : '同意仙友申请'}
              </button>
            ) : (
              <button type="button" disabled={busy} onClick={() => void addFriend()}>
                {busy ? '发送中…' : '添加为仙友'}
              </button>
            )
          )}
          {canToggleMute && !isSelf && onToggleMute && (
            <button type="button" className="player-card-mute-btn" onClick={onToggleMute}>
              {isMuted ? '🔊 解除闭麦' : '🔇 临时闭麦'}
            </button>
          )}
          {onTransferHost && (
            <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmTransfer(true)}>
              转交房主
            </button>
          )}
          {canKick && !isSelf && onKick && (
            <button type="button" className="player-card-kick-btn" onClick={onKick}>
              移出房间
            </button>
          )}
        </div>
        {isSelf && !inGame && onEditProfile ? (
          <p className="player-card-tip">可修改昵称与头像，或复制仙友 ID 分享给好友。</p>
        ) : !isSelf && code && allowFriendActions && !friend ? (
          <p className="player-card-tip">点击复制仙友 ID，或直接发送仙友申请。</p>
        ) : null}
      </section>
    </Modal>
  );
}
