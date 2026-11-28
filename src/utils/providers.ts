import { ApiKeyEntry, ChatMessage, ProviderId } from '../types';

export interface ProviderMeta {
  id: ProviderId;
  name: string;
  defaultBaseUrl: string;
  models: string[];
}

export const PROVIDERS: Record<ProviderId, ProviderMeta> = {
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic (Claude)',
    defaultBaseUrl: 'https://api.anthropic.com',
    models: [
      'claude-sonnet-4-20250514',
      'claude-3-7-sonnet-20250219',
      'claude-3-5-haiku-20241022',
    ],
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    defaultBaseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4o', 'gpt-4o-mini', 'o3-mini'],
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    models: ['deepseek-chat', 'deepseek-reasoner'],
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    models: [
      'anthropic/claude-sonnet-4',
      'openai/gpt-4o',
      'google/gemini-2.5-flash',
      'deepseek/deepseek-chat',
    ],
  },
  custom: {
    id: 'custom',
    name: 'Custom (OpenAI-compatible)',
    defaultBaseUrl: '',
    models: [],
  },
};

declare global {
  interface Window {
    LIQUID_CHAT_CONFIG?: {
      proxyUrl?: string;
    };
  }
}

function getProxyUrl(): string {
  if (typeof window !== 'undefined' && window.LIQUID_CHAT_CONFIG?.proxyUrl) {
    return window.LIQUID_CHAT_CONFIG.proxyUrl;
  }
  return '/api/proxy';
}

function cleanBaseUrl(url: string | undefined, fallback: string): string {
  const chosen = (url || fallback).trim();
  return chosen.replace(/\/+$/, '');
}

function buildRequestConfig(
  keyEntry: ApiKeyEntry,
  model: string,
  messages: ChatMessage[],
  stream: boolean
) {
  const { provider, token, baseUrl } = keyEntry;

  if (provider === 'anthropic') {
    const base = cleanBaseUrl(baseUrl, PROVIDERS.anthropic.defaultBaseUrl);
    return {
      url: `${base}/v1/messages`,
      headers: {
        'x-api-key': token,
        'anthropic-version': '2023-06-01',
      },
      body: {
        model,
        max_tokens: 4096,
        stream,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
      },
    };
  }

  if (provider === 'gemini') {
    const base = cleanBaseUrl(baseUrl, PROVIDERS.gemini.defaultBaseUrl);
    const action = stream ? 'streamGenerateContent?alt=sse&' : 'generateContent?';
    return {
      url: `${base}/models/${encodeURIComponent(model)}:${action}key=${encodeURIComponent(token)}`,
      headers: {},
      body: {
        contents: messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
      },
    };
  }

  // OpenAI, DeepSeek, OpenRouter, Custom (OpenAI-compatible)
  const base = cleanBaseUrl(baseUrl, PROVIDERS[provider].defaultBaseUrl);
  const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;

  return {
    url: endpoint,
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: {
      model,
      stream,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
    },
  };
}

function formatHttpError(status: number, rawText: string): string {
  let detail = '';
  try {
    const parsed = JSON.parse(rawText);
    detail = parsed?.error?.message || parsed?.message || rawText;
  } catch {
    detail = rawText;
  }

  if (status === 401 || status === 403) {
    return `Authentication error (${status}): Invalid or unauthorized API key. ${detail}`.trim();
  }
  if (status === 429) {
    return `Rate limit exceeded (429): Please wait and try again. ${detail}`.trim();
  }
  return `Request failed (${status}): ${detail || 'Unknown error'}`;
}

/**
 * Tests an API key by sending a tiny non-streaming request.
 */
export async function testApiKey(keyEntry: ApiKeyEntry): Promise<{ ok: boolean; message?: string }> {
  const testModel =
    keyEntry.provider === 'custom'
      ? 'gpt-3.5-turbo'
      : PROVIDERS[keyEntry.provider].models[0];

  const dummyMessages: ChatMessage[] = [
    { id: 'test', role: 'user', content: 'Hi', createdAt: Date.now() },
  ];

  const config = buildRequestConfig(keyEntry, testModel, dummyMessages, false);
  if (keyEntry.provider === 'anthropic') {
    (config.body as Record<string, unknown>).max_tokens = 1;
  } else if (keyEntry.provider !== 'gemini') {
    (config.body as Record<string, unknown>).max_tokens = 1;
  }

  try {
    const res = await fetch(getProxyUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...config, stream: false }),
    });

    if (!res.ok) {
      const text = await res.text();
      return { ok: false, message: formatHttpError(res.status, text) };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Network error',
    };
  }
}

/**
 * Streams a chat completion token-by-token through the local proxy.
 */
export async function streamChatCompletion(params: {
  keyEntry: ApiKeyEntry;
  model: string;
  messages: ChatMessage[];
  signal: AbortSignal;
  onToken: (chunk: string) => void;
}): Promise<void> {
  const { keyEntry, model, messages, signal, onToken } = params;
  const config = buildRequestConfig(keyEntry, model, messages, true);

  const res = await fetch(getProxyUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...config, stream: true }),
    signal,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(formatHttpError(res.status, text));
  }

  if (!res.body) {
    throw new Error('No response stream received from server.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || !line.startsWith('data:')) continue;

      const dataStr = line.slice(5).trim();
      if (dataStr === '[DONE]') return;

      try {
        const parsed = JSON.parse(dataStr);

        if (keyEntry.provider === 'anthropic') {
          if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
            onToken(parsed.delta.text);
          }
        } else if (keyEntry.provider === 'gemini') {
          const text = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) onToken(text);
        } else {
          // OpenAI-compatible
          const text = parsed.choices?.[0]?.delta?.content;
          if (text) onToken(text);
        }
      } catch {
        // Ignore partial or non-JSON SSE lines
      }
    }
  }
}
