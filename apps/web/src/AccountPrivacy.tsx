import {finishField,usePrivateDraft} from './field-editing';
import {useRef, useState} from 'react';
import type {User} from '@avalon/contracts';
import {api, describe} from './api';
import {Modal} from './Modal';

const choices = [
  {
    action: 'profile', confirm: '删除资料', title: '删除个人资料',
    effect: '重置头像和昵称，清除游戏保存的微信头像、常用设置和选角偏好。历史对局改用默认昵称，保留账号、战绩和消息。',
    success: '个人资料已删除，请重新登录。',
  },
  {
    action: 'messages', confirm: '删除消息', title: '删除已发消息',
    effect: '从服务器删除你发出的私信，保留其他玩家发送的消息、你的账号和战绩。',
    success: '已删除你发出的私信，请重新登录。',
  },
  {
    action: 'account', confirm: '注销账号', title: '注销账号',
    effect: '永久删除账号、资料、好友关系和关联私信。历史战绩按局匿名保留，你将无法再登录该账号。',
    success: '账号已注销，历史战绩已匿名化。',
  },
] as const;
type Choice = typeof choices[number];

const privacyErrors: Record<string,string> = {
  PRIVACY_VERIFICATION_REQUIRED: '请先在个人中心设置账号口令，再验证身份。',
  INVALID_CREDENTIALS: '账号口令不正确，请重新输入。',
  USER_IN_ACTIVE_ROOM: '你还在房间中，请先退出房间再试。',
  MANAGES_DEDICATED_ROOMS: '请先联系管理员转移专属房管理权。',
  PASSPHRASE_CHANGE_REQUIRED: '请先重新登录并更改临时口令。',
};

export function AccountPrivacy({user, onClose, onSetup, onSuccess}: {
  user: User;
  onClose: () => void;
  onSetup: () => void;
  onSuccess: (notice: string) => void;
}) {
  const [choice, setChoice] = useState<Choice | null>(null);
  const [passphrase, setPassphrase] = useState('');
  usePrivateDraft(setPassphrase);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  async function confirmChoice() {
    if (!choice || !user.hasPassphrase || !passphrase || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await api<{ok: boolean}>('/me/privacy', {
        action: choice.action, confirm: choice.confirm, expectedUserId: user.id, passphrase,
      }, 'POST', {expectedUserId: user.id});
      if (result?.ok !== true) throw Error('NETWORK');
    } catch (reason) {
      pending.current = false;
      setBusy(false);
      setPassphrase('');
      setError((reason instanceof Error && privacyErrors[reason.message]) || describe(reason));
      return;
    }
    onSuccess(choice.success);
  }

  const title = choice?.title ?? '隐私与注销';
  return <Modal label={title} scene="dawn" onClose={() => {if (!pending.current) onClose();}}>
    <section className="table-modal-sheet flow-editor-sheet account-editor privacy-sheet" aria-busy={busy}>
      <header className="table-modal-head">
        <strong>{title}</strong>
        <button type="button" className="secondary tool-pill" disabled={busy} onClick={onClose}>关闭</button>
      </header>
      <div className="flow-scroll-body" key={title}>
        <p className="privacy-owner"><bdi>{user.nickname}</bdi><span>玩家 ID {user.playerCode || user.id}</span></p>
        {!choice ? <>
          <div className="privacy-choices">{choices.map(item =>
            <button type="button" key={item.action} className="secondary" data-action={item.action}
              onClick={() => setChoice(item)}>{item.title}<span aria-hidden="true">›</span></button>
          )}</div>
          <p className="hint">选择一项查看影响范围，确认后才会执行。</p>
          <p className="hint">如需帮助，可在微信小游戏《隐私保护指引》中查看开发者联系方式。</p>
        </> : <>
          <p>{choice.effect}{choice.action !== 'profile' && '房间消息仅实时转发，无法撤回他人设备已收到的内容。'}</p>
          <p className="privacy-warning">操作不可撤销，所有设备将退出登录。</p>
          {user.hasPassphrase ? <div className="account-passphrase-form">
            <label htmlFor="privacy-passphrase">当前账号口令</label>
            <input id="privacy-passphrase" type="password" enterKeyHint="done" onKeyDown={event=>finishField(event)} autoComplete="current-password" maxLength={64}
              disabled={busy} value={passphrase} onChange={event => {setPassphrase(event.target.value); setError('');}}/>
          </div> : <p>网页版需要先设置账号口令，再返回这里验证身份。</p>}
        </>}
      </div>
      {choice && <footer className="flow-fixed-actions">
        {error && <p role="alert" className="error">{error}</p>}
        <div className="privacy-actions">
          <button type="button" className="secondary" disabled={busy}
            onClick={() => {setChoice(null); setPassphrase(''); setError('');}}>取消</button>
          {user.hasPassphrase
            ? <button type="button" className="privacy-confirm" disabled={!passphrase || busy}
                onClick={() => void confirmChoice()}>{busy ? '正在处理…' : '确认' + choice.confirm}</button>
            : <button type="button" onClick={onSetup}>去设置口令</button>}
        </div>
      </footer>}
    </section>
  </Modal>;
}
