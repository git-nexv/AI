import React, { useState } from 'react';
import { ChatSession, Language } from '../types';
import { t } from '../i18n';

interface SidebarProps {
  chats: ChatSession[];
  activeChatId: string | null;
  lang: Language;
  isOpen: boolean;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onRenameChat: (id: string, title: string) => void;
  onDeleteChat: (id: string) => void;
  onOpenSettings: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  chats,
  activeChatId,
  lang,
  isOpen,
  onCloseMobile,
  onNewChat,
  onSelectChat,
  onRenameChat,
  onDeleteChat,
  onOpenSettings,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const startRename = (chat: ChatSession, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(chat.id);
    setDraftTitle(chat.title);
  };

  const commitRename = (id: string) => {
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onRenameChat(id, trimmed);
    }
    setEditingId(null);
  };

  return (
    <aside className={`sidebar glass-panel ${isOpen ? 'open' : ''}`}>
      <div className="sidebar-header">
        <span className="brand-title">{t(lang, 'appName')}</span>
        <button
          className="icon-btn mobile-menu-btn"
          onClick={onCloseMobile}
          aria-label={t(lang, 'close')}
        >
          ✕
        </button>
      </div>

      <button className="new-chat-btn" onClick={() => { onNewChat(); onCloseMobile(); }}>
        <span>+</span>
        <span>{t(lang, 'newChat')}</span>
      </button>

      <div className="chat-list">
        {chats.length === 0 ? (
          <div style={{ padding: '12px', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            {t(lang, 'noChats')}
          </div>
        ) : (
          chats.map((chat) => (
            <div
              key={chat.id}
              className={`chat-item ${chat.id === activeChatId ? 'active' : ''}`}
              onClick={() => {
                onSelectChat(chat.id);
                onCloseMobile();
              }}
            >
              {editingId === chat.id ? (
                <input
                  className="chat-item-input"
                  value={draftTitle}
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  onBlur={() => commitRename(chat.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename(chat.id);
                    if (e.key === 'Escape') setEditingId(null);
                  }}
                />
              ) : (
                <span className="chat-item-title">{chat.title}</span>
              )}

              <div className="chat-item-actions">
                <button
                  className="icon-btn sm"
                  title={t(lang, 'rename')}
                  onClick={(e) => startRename(chat, e)}
                >
                  ✎
                </button>
                <button
                  className="icon-btn sm danger"
                  title={t(lang, 'delete')}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteChat(chat.id);
                  }}
                >
                  🗑
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="sidebar-footer">
        <button className="btn-secondary" style={{ width: '100%' }} onClick={onOpenSettings}>
          ⚙ {t(lang, 'settings')}
        </button>
      </div>
    </aside>
  );
};
