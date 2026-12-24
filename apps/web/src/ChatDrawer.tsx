import { useEffect, useRef, useState } from 'react';
import { ROOM_CHAT_PHRASES, type RoomChatMessage } from '@avalon/contracts';
import { api, describe } from './api';
import { CHAT_CONTENT_SAFETY_NOTICE } from './content-safety-copy';
import './chat.css';

interface ChatDrawerProps {
  roomId: string;
  messages: RoomChatMessage[];
  onClose: () => void;
  onSent?: (text: string) => void;
}

export function ChatDrawer({ roomId, messages, onClose, onSent }: ChatDrawerProps) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState('');
  const [sendError, setSendError] = useState('');
  const streamEndRef = useRef<HTMLDivElement | null>(null);
  const previousMessageCount = useRef(messages.length);
  const recognitionRef = useRef<any>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    // Opening starts at the shortcuts; only incoming messages move to the stream.
    if (messages.length > previousMessageCount.current) {
      streamEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
    previousMessageCount.current = messages.length;
  }, [messages.length]);

  // Setup Web Speech Recognition if available
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.lang = 'zh-CN';
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => {
        setIsRecording(true);
        setVoiceNotice('正在聆听中，请对着麦克风说话…');
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0]?.[0]?.transcript;
        if (transcript) {
          setText(prev => (prev ? `${prev} ${transcript}` : transcript));
        }
        setIsRecording(false);
        setVoiceNotice('');
      };

      recognition.onerror = () => {
        setIsRecording(false);
        setVoiceNotice('未捕获到清晰语音，建议使用键盘自带语音键输入');
        setTimeout(() => setVoiceNotice(''), 3000);
      };

      recognition.onend = () => {
        setIsRecording(false);
        setVoiceNotice('');
      };

      recognitionRef.current = recognition;
    }
  }, []);

  const handleToggleVoice = () => {
    if (!recognitionRef.current) {
      // Browser doesn't expose native speech API (common on mobile WeChat webview / iOS Safari)
      // Focus input to invoke native keyboard dictation and show toast
      inputRef.current?.focus();
      setVoiceNotice('💡 当前浏览器未开放录音API，已为您激活键盘，可直接点击手机键盘上的【🎙️语音】键进行说话识别');
      setTimeout(() => setVoiceNotice(''), 4500);
      return;
    }
    if (isRecording) {
      recognitionRef.current.stop();
      setIsRecording(false);
    } else {
      try {
        recognitionRef.current.start();
      } catch {
        recognitionRef.current.stop();
        setIsRecording(false);
      }
    }
  };

  const handleSend = async (contentToSend?: string) => {
    const content = (contentToSend ?? text).trim();
    if (!content || busy) return;
    setBusy(true);
    setSendError('');
    try {
      await api(`/rooms/${roomId}/chat`, { text: content });
      onSent?.(content);
      setText('');
      // Auto close drawer after sending so view returns immediately to game table
      onClose();
    } catch (err) {
      setSendError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="chat-drawer-backdrop" onClick={onClose}>
      <div className="chat-drawer-sheet" onClick={e => e.stopPropagation()}>
        {/* Top Drag Handle for quick tap-to-dismiss */}
        <div className="chat-drawer-handle-bar" onClick={onClose} title="点击收起" />

        {/* Header */}
        <div className="chat-drawer-header">
          <div className="chat-drawer-title-group">
            <span className="chat-drawer-title">💬 法坛传音</span>
            <span className="chat-drawer-hint">（实时全场冒泡）</span>
          </div>
          <button
            type="button"
            className="chat-drawer-close-btn"
            onClick={onClose}
            aria-label="关闭传音并返回房间"
          >
            ✕ 关闭
          </button>
        </div>

        <div className="chat-drawer-content">
          {/* Tactical Quick Phrases */}
          <div className="chat-tactical-section">
            <div className="chat-tactical-label">⚡ 常用密语（点击直接发送）：</div>
            <div className="chat-tactical-grid">
              {ROOM_CHAT_PHRASES.map(phrase => (
                <button
                  key={phrase}
                  type="button"
                  className="chat-tactical-chip"
                  onClick={() => void handleSend(phrase)}
                >
                  {phrase}
                </button>
              ))}
            </div>
          </div>

          {/* Chat Stream History */}
          <div className="chat-drawer-stream">
            {messages.length === 0 ? (
              <div style={{ textAlign: 'center', color: '#64748b', fontSize: '12px', padding: '16px' }}>
                暂无法坛发言，点击上方密语或输入打字传音
              </div>
            ) : (
              messages.map(m => (
                <div key={m.messageId} className="chat-stream-item">
                  <span className="chat-stream-seat">{m.seat > 0 ? `${m.seat}号` : '旁观'}</span>
                  <span className="chat-stream-name">{m.nickname}：</span>
                  <span className="chat-stream-text">{m.text}</span>
                </div>
              ))
            )}
            <div ref={streamEndRef} />
          </div>
        </div>

        {/* Voice recording notice */}
        {voiceNotice && (
          <div className="chat-drawer-voice-notice">
            {voiceNotice}
          </div>
        )}

        {sendError && (
          <div role="alert" className="chat-drawer-voice-notice" style={{ color: '#b91c1c' }}>
            {sendError}
          </div>
        )}
        <p className="chat-content-safety-notice">{CHAT_CONTENT_SAFETY_NOTICE}</p>
        {/* Input Bar */}
        <form
          className="chat-drawer-input-bar"
          onSubmit={e => {
            e.preventDefault();
            void handleSend();
          }}
        >
          <button
            type="button"
            className={`chat-voice-btn ${isRecording ? 'is-recording' : ''}`}
            onClick={handleToggleVoice}
            title="语音转文字输入"
            aria-label="语音转文字输入"
          >
            🎙️
          </button>
          <input
            ref={inputRef}
            type="text"
            className="chat-text-input" enterKeyHint="send"
            placeholder="输入传音，或用手机键盘语音输入…"
            value={text}
            onChange={e => setText(e.target.value)}
            maxLength={100}
            autoFocus
          />
          <button
            type="submit"
            disabled={busy || !text.trim()}
            className="chat-send-btn"
          >
            发送
          </button>
        </form>
      </div>
    </div>
  );
}
