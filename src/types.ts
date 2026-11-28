export type ProviderId =
  | 'anthropic'
  | 'openai'
  | 'gemini'
  | 'deepseek'
  | 'openrouter'
  | 'custom';

export interface ApiKeyEntry {
  id: string;
  title: string;
  provider: ProviderId;
  token: string;
  baseUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  error?: string;
  createdAt: number;
}

export interface ModelSelection {
  keyId: string;
  provider: ProviderId;
  model: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  modelSelection?: ModelSelection;
  updatedAt: number;
}

export type ThemeMode = 'system' | 'light' | 'dark';
export type Language = 'en' | 'fa';
