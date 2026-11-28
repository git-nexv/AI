import React, { useState } from 'react';
import { ApiKeyEntry, Language, ProviderId } from '../types';
import { PROVIDERS, testApiKey } from '../utils/providers';
import { maskToken } from '../utils/storage';
import { t } from '../i18n';

interface SettingsModalProps {
  isOpen: boolean;
  lang: Language;
  apiKeys: ApiKeyEntry[];
  onClose: () => void;
  onSaveKeys: (keys: ApiKeyEntry[]) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  lang,
  apiKeys,
  onClose,
  onSaveKeys,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [provider, setProvider] = useState<ProviderId>('anthropic');
  const [token, setToken] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [testStatus, setTestStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);

  if (!isOpen) return null;

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setProvider('anthropic');
    setToken('');
    setBaseUrl('');
    setShowToken(false);
    setTestStatus(null);
  };

  const handleEdit = (entry: ApiKeyEntry) => {
    setEditingId(entry.id);
    setTitle(entry.title);
    setProvider(entry.provider);
    setToken(entry.token);
    setBaseUrl(entry.baseUrl || '');
    setTestStatus(null);
  };

  const handleDelete = (id: string) => {
    onSaveKeys(apiKeys.filter((k) => k.id !== id));
    if (editingId === id) resetForm();
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !token.trim()) return;
    if (provider === 'custom' && !baseUrl.trim()) return;

    const entry: ApiKeyEntry = {
      id: editingId || crypto.randomUUID(),
      title: title.trim(),
      provider,
      token: token.trim(),
      baseUrl: baseUrl.trim() || undefined,
    };

    if (editingId) {
      onSaveKeys(apiKeys.map((k) => (k.id === editingId ? entry : k)));
    } else {
      onSaveKeys([...apiKeys, entry]);
    }
    resetForm();
  };

  const handleTest = async () => {
    if (!token.trim()) return;
    setTesting(true);
    setTestStatus(null);
    const res = await testApiKey({
      id: 'test',
      title: title || 'Test',
      provider,
      token: token.trim(),
      baseUrl: baseUrl.trim() || undefined,
    });
    setTesting(false);
    setTestStatus({
      ok: res.ok,
      msg: res.ok ? t(lang, 'testSuccess') : res.message || t(lang, 'testFailed'),
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel glass-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{t(lang, 'settings')} — {t(lang, 'apiKeys')}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t(lang, 'close')}>
            ✕
          </button>
        </div>

        <div style={{ marginBottom: '20px' }}>
          {apiKeys.map((k) => (
            <div key={k.id} className="key-card">
              <div className="key-card-info">
                <div className="key-card-title">{k.title}</div>
                <div className="key-card-meta">
                  {PROVIDERS[k.provider].name} • {maskToken(k.token)}
                </div>
              </div>
              <div className="key-card-actions">
                <button className="btn-secondary" onClick={() => handleEdit(k)}>
                  ✎
                </button>
                <button className="icon-btn danger" onClick={() => handleDelete(k.id)}>
                  🗑
                </button>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleSave}>
          <h3 style={{ fontSize: '1rem', marginBottom: '12px' }}>
            {editingId ? t(lang, 'editKey') : t(lang, 'addKey')}
          </h3>

          <div className="form-group">
            <label>{t(lang, 'keyTitle')}</label>
            <input
              className="glass-input"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t(lang, 'keyTitlePlaceholder')}
            />
          </div>

          <div className="form-group">
            <label>{t(lang, 'provider')}</label>
            <select
              className="glass-input"
              value={provider}
              onChange={(e) => setProvider(e.target.value as ProviderId)}
            >
              {Object.values(PROVIDERS).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label>{t(lang, 'apiToken')}</label>
            <div className="input-with-btn">
              <input
                className="glass-input"
                type={showToken ? 'text' : 'password'}
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={t(lang, 'apiTokenPlaceholder')}
              />
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowToken((v) => !v)}
              >
                {showToken ? t(lang, 'hide') : t(lang, 'show')}
              </button>
            </div>
          </div>

          <div className="form-group">
            <label>
              {provider === 'custom' ? t(lang, 'baseUrlRequired') : t(lang, 'baseUrl')}
            </label>
            <input
              className="glass-input"
              type="url"
              required={provider === 'custom'}
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder={PROVIDERS[provider].defaultBaseUrl || t(lang, 'baseUrlPlaceholder')}
            />
          </div>

          {testStatus && (
            <div className={`status-badge ${testStatus.ok ? 'ok' : 'err'}`}>
              {testStatus.msg}
            </div>
          )}

          <div style={{ display: 'flex', gap: '8px', marginTop: '16px', flexWrap: 'wrap' }}>
            <button type="submit" className="send-btn">
              {t(lang, 'save')}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={!token.trim() || testing}
              onClick={handleTest}
            >
              {testing ? t(lang, 'testing') : t(lang, 'testKey')}
            </button>
            {editingId && (
              <button type="button" className="btn-secondary" onClick={resetForm}>
                {t(lang, 'cancel')}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
