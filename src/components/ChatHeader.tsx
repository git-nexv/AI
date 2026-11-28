import React, { useState, useRef, useEffect } from 'react';
import { ApiKeyEntry, Language, ModelSelection, ThemeMode } from '../types';
import { PROVIDERS } from '../utils/providers';
import { t } from '../i18n';

interface ChatHeaderProps {
  apiKeys: ApiKeyEntry[];
  selection?: ModelSelection;
  lang: Language;
  theme: ThemeMode;
  onSelectModel: (sel: ModelSelection) => void;
  onToggleSidebar: () => void;
  onToggleTheme: () => void;
  onToggleLanguage: () => void;
  onOpenSettings: () => void;
}

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  apiKeys,
  selection,
  lang,
  theme,
  onSelectModel,
  onToggleSidebar,
  onToggleTheme,
  onToggleLanguage,
  onOpenSettings,
}) => {
  const [open, setOpen] = useState(false);
  const [customModels, setCustomModels] = useState<Record<string, string>>({});
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedKey = apiKeys.find((k) => k.id === selection?.keyId);
  const triggerLabel = selection && selectedKey
    ? `${selection.model} (${selectedKey.title})`
    : t(lang, 'noModelSelected');

  const themeIcon = theme === 'dark' ? '🌙' : theme === 'light' ? '☀️' : '◐';

  return (
    <header className="chat-header glass-panel">
      <div className="header-left">
        <button className="icon-btn mobile-menu-btn" onClick={onToggleSidebar} aria-label="Menu">
          ☰
        </button>

        <div className="model-selector-wrap" ref={dropdownRef}>
          <button className="model-trigger" onClick={() => setOpen((v) => !v)}>
            <span>{triggerLabel}</span>
            <span style={{ fontSize: '0.7rem', opacity: 0.7 }}>▼</span>
          </button>

          {open && (
            <div className="model-dropdown glass-panel">
              {apiKeys.length === 0 ? (
                <div style={{ padding: '12px', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  {t(lang, 'noKeysYet')}
                </div>
              ) : (
                apiKeys.map((key) => {
                  const meta = PROVIDERS[key.provider];
                  return (
                    <div key={key.id}>
                      <div className="model-group-label">
                        {meta.name} — {key.title}
                      </div>
                      {key.provider === 'custom' ? (
                        <div className="custom-model-row">
                          <input
                            className="glass-input"
                            style={{ padding: '6px 10px', fontSize: '0.82rem' }}
                            placeholder={t(lang, 'customModelPlaceholder')}
                            value={customModels[key.id] ?? (selection?.keyId === key.id ? selection.model : '')}
                            onChange={(e) =>
                              setCustomModels((prev) => ({ ...prev, [key.id]: e.target.value }))
                            }
                          />
                          <button
                            className="btn-secondary"
                            style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                            onClick={() => {
                              const modelName = (customModels[key.id] || '').trim();
                              if (!modelName) return;
                              onSelectModel({ keyId: key.id, provider: key.provider, model: modelName });
                              setOpen(false);
                            }}
                          >
                            {t(lang, 'apply')}
                          </button>
                        </div>
                      ) : (
                        meta.models.map((model) => {
                          const isSelected =
                            selection?.keyId === key.id && selection?.model === model;
                          return (
                            <button
                              key={`${key.id}-${model}`}
                              className={`model-option ${isSelected ? 'selected' : ''}`}
                              onClick={() => {
                                onSelectModel({ keyId: key.id, provider: key.provider, model });
                                setOpen(false);
                              }}
                            >
                              <span>{model}</span>
                              {isSelected && <span>✓</span>}
                            </button>
                          );
                        })
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      <div className="header-actions">
        <button className="lang-btn" onClick={onToggleLanguage}>
          {lang === 'en' ? 'فارسی' : 'EN'}
        </button>
        <button className="icon-btn" onClick={onToggleTheme} title={t(lang, 'theme')}>
          {themeIcon}
        </button>
        <button className="icon-btn" onClick={onOpenSettings} title={t(lang, 'settings')}>
          ⚙
        </button>
      </div>
    </header>
  );
};
