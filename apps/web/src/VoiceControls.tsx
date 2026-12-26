import React from 'react';
import type { VoiceState } from './agora-voice';
import type { VoiceWakeLockState } from './voice-wake-lock';

export interface VoiceControlsProps {
  micMode?:import('@avalon/contracts').MicMode;
  inGame?: boolean;
  voiceState: VoiceState;
  onJoin: () => void;
  onLeave: () => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onReconnect?: () => void;
  wakeLock?: VoiceWakeLockState;
}

export function VoiceControls({
  micMode='open',inGame = false,
  voiceState,
  onJoin,
  onLeave,
  onToggleMute,
  onToggleDeafen,
  onReconnect,
  wakeLock,
}: VoiceControlsProps) {
  const isSpeaking = voiceState.speakingUids.has(voiceState.uid ?? 0);
  const isConnecting = voiceState.status === 'connecting';
  const isError = voiceState.status === 'error';
  const isDisconnected = voiceState.status === 'disconnected';
  const needsRecovery = Boolean(voiceState.recoveryNeeded);
  const recovering = Boolean(voiceState.recovering);
  const showRecovery = !isConnecting && (needsRecovery || recovering || voiceState.recoveryMessage);
  const leaveButton = (
    <button type="button" className={inGame ? 'round-voice-leave' : 'voice-btn leave-voice-btn'}
      onClick={onLeave} aria-label={isConnecting ? '取消语音连接' : isError ? '取消' : '退出语音'}
      title={isConnecting ? '取消语音连接' : isError ? '取消并关闭语音' : '关闭并退出实时语音'}>
      {inGame ? (isConnecting || isError ? '取消' : '退出') : <span className="voice-icon-inner">✕</span>}
    </button>
  );
  const withOptions = (controls: React.ReactNode) => <div className={inGame ? 'round-voice' : 'voice-controls-block'}
    role="group" aria-label="实时语音控制">
    {controls}
    {(wakeLock || showRecovery) && <div className={inGame ? 'round-voice-options' : 'voice-options-row'}>
      {showRecovery && (recovering ? <span className="voice-recovery-note" role="status">{inGame ? '恢复中' : '恢复中…'}</span>
        : needsRecovery ? <button type="button" className="voice-recovery-action" onClick={onReconnect || onJoin}
          aria-label="点击恢复语音" title={voiceState.recoveryMessage || '恢复当前语音'}>{inGame ? '恢复' : '点击恢复语音'}</button>
        : voiceState.recoveryMessage ? <span className={inGame ? 'sr-only' : 'voice-recovery-note'} role="status">{voiceState.recoveryMessage}</span> : null)}
      {wakeLock && <>
        <button type="button" className="voice-wake-toggle" aria-pressed={wakeLock.enabled} aria-label="保持亮屏"
          disabled={!wakeLock.supported} onClick={wakeLock.toggle}
          title={wakeLock.notice || (!wakeLock.supported ? '当前浏览器不支持保持亮屏' : wakeLock.active ? '关闭保持亮屏' : '语音期间保持屏幕亮起')}>
          {inGame ? (wakeLock.pending ? '等待' : wakeLock.supported && wakeLock.notice ? '失败' : '亮屏') : `保持亮屏${wakeLock.pending ? '…' : ''}`}
        </button>
        {wakeLock.notice && <span className={inGame ? 'sr-only' : 'voice-wake-notice'} role="status">{wakeLock.notice}</span>}
      </>}
    </div>}
  </div>;

  if (isDisconnected) {
    return (
      <button
        type="button"
        className={inGame ? 'round-voice-join' : 'voice-join-btn'}
        aria-label="开启语音"
        onClick={onJoin}
        title="点击开启声网高清实时语音"
      >
        {inGame ? <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6" />
        </svg> : <span className="voice-icon-inner">🎙️</span>}
        <span className="voice-join-label">开启语音</span>
      </button>
    );
  }

  if (isConnecting) {
    return withOptions(
      <div className={inGame ? 'round-voice-actions' : 'voice-connecting-box'}>
        <span className="voice-status-dot connecting" />
        <span className="voice-connecting-label">{recovering ? '恢复中…' : '连接中…'}</span>
        {leaveButton}
      </div>
    );
  }

  if (isError) {
    return withOptions(
      <div className="voice-error-cluster">
        <span className="voice-status-dot is-error" title={voiceState.error} />
        <span role="alert" className="voice-recovery-note">{voiceState.error||'语音异常'}</span>
        {!needsRecovery && !recovering && <button
          type="button"
          className={inGame ? 'round-voice-retry' : 'voice-retry-btn'}
          onClick={onReconnect || onJoin}
          title="重新连接语音"
        >
          重试
        </button>}
        {leaveButton}
      </div>
    );
  }

  return withOptions(
    <div className={inGame ? 'round-voice-actions' : 'voice-controls-cluster'}>
      {/* Voice Connection Status Light */}
      <span
        className={`voice-status-dot ${needsRecovery || recovering ? 'connecting' : 'connected'}`}
        title={needsRecovery || recovering ? '语音需要恢复' : '声网实时语音已连接 (极低延迟)'}
      />

      {/* Mic Button */}
      <button
        type="button"
        className={`${inGame ? 'round-voice-mic' : 'voice-btn mic-btn'} ${voiceState.muted ? 'is-muted' : 'is-live'} ${isSpeaking ? 'is-speaking' : ''}`}
        onClick={onToggleMute}
        disabled={micMode!=='open'||voiceState.deafened || (recovering && voiceState.muted)}
        title={micMode==='listen'?'当前仅可收听':micMode==='hold'?'请使用下方按住发言按钮':
          voiceState.deafened
            ? '静音全员中，解除静音后可开麦'
            : voiceState.muted
            ? '麦克风已静音 · 点击开麦'
            : isSpeaking
            ? '正在说话 · 点击静音'
            : '麦克风开 · 点击静音'
        }
        aria-label={micMode!=='open'?'麦克风受控':voiceState.muted ? '开启麦克风' : '静音麦克风'}
      >
        {inGame ? micMode!=='open'?(voiceState.muted?'静听':'发言'):(voiceState.muted ? '开麦' : '闭麦') : <span className="voice-icon-inner">{voiceState.muted ? '🔇' : '🎙️'}</span>}
        {!inGame && isSpeaking && !voiceState.muted && (
          <span className="voice-speaking-pulse" aria-hidden="true" />
        )}
      </button>

      {/* Deafen Button */}
      <button
        type="button"
        className={`${inGame ? 'round-voice-listen' : 'voice-btn deafen-btn'} ${voiceState.deafened ? 'is-deafened' : 'is-hearing'}`}
        onClick={onToggleDeafen}
        disabled={recovering && voiceState.deafened}
        title={
          voiceState.deafened
            ? '已静音全房声音 · 点击恢复收听'
            : '收听中 · 点击静音全房'
        }
        aria-label={voiceState.deafened ? '取消静音全房' : '静音房间声音'}
      >
        {inGame ? (voiceState.deafened ? '收听' : '停听') : <span className="voice-icon-inner">{voiceState.deafened ? '🔕' : '🔊'}</span>}
      </button>

      {/* Leave Voice Button */}
      {leaveButton}
    </div>
  );
}
