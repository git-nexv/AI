import { ApiKeyEntry, ChatSession, Language, ThemeMode } from '../types';

const KEYS_STORAGE = 'liquid_chat_api_keys';
const CHATS_STORAGE = 'liquid_chat_sessions';
const THEME_STORAGE = 'liquid_chat_theme';
const LANG_STORAGE = 'liquid_chat_lang';

export function loadApiKeys(): ApiKeyEntry[] {
  try {
    const raw = localStorage.getItem(KEYS_STORAGE);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveApiKeys(keys: ApiKeyEntry[]): void {
  localStorage.setItem(KEYS_STORAGE, JSON.stringify(keys));
}

export function loadChats(): ChatSession[] {
  try {
    const raw = localStorage.getItem(CHATS_STORAGE);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveChats(chats: ChatSession[]): void {
  localStorage.setItem(CHATS_STORAGE, JSON.stringify(chats));
}

export function loadTheme(): ThemeMode {
  const val = localStorage.getItem(THEME_STORAGE);
  if (val === 'light' || val === 'dark' || val === 'system') return val;
  return 'system';
}

export function saveTheme(theme: ThemeMode): void {
  localStorage.setItem(THEME_STORAGE, theme);
}

export function loadLanguage(): Language {
  const val = localStorage.getItem(LANG_STORAGE);
  if (val === 'fa' || val === 'en') return val;
  if (typeof document !== 'undefined' && document.documentElement.lang?.startsWith('fa')) {
    return 'fa';
  }
  return 'en';
}

export function saveLanguage(lang: Language): void {
  localStorage.setItem(LANG_STORAGE, lang);
}

export function maskToken(token: string): string {
  if (!token) return '';
  if (token.length <= 4) return '••••';
  return `••••••••${token.slice(-4)}`;
}
