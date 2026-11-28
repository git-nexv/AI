import React, { useRef, useState } from 'react';
import { Language } from '../types';
import { t } from '../i18n';

interface ChatInputProps {
  lang: Language;
  isStreaming: boolean;
  disabled: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}

export const ChatInput: React.FC<ChatInputProps> = ({
  lang,
  isStreaming,
  disabled,
  onSend,
  onStop,
}) => {
  const [text, setText] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSend = () => {
    const trimmed = text.trim();
    if (!trimmed || disabled || isStreaming) return;
    onSend(trimmed);
    setText('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  };

  return (
    <div className="input-container glass-panel">
      <textarea
        ref={textareaRef}
        className="chat-textarea"
        rows={1}
        value={text}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={t(lang, 'inputPlaceholder')}
      />
      {isStreaming ? (
        <button className="send-btn stop" onClick={onStop}>
          {t(lang, 'stop')}
        </button>
      ) : (
        <button
          className="send-btn"
          disabled={!text.trim() || disabled}
          onClick={handleSend}
        >
          {t(lang, 'send')}
        </button>
      )}
    </div>
  );
};
