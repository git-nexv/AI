import { useEffect, useRef, useState } from 'react';
import {
  ApiKeyEntry,
  ChatMessage,
  ChatSession,
  Language,
  ModelSelection,
  ThemeMode,
} from './types';
import {
  loadApiKeys,
  loadChats,
  loadLanguage,
  loadTheme,
  saveApiKeys,
  saveChats,
  saveLanguage,
  saveTheme,
} from './utils/storage';
import { streamChatCompletion } from './utils/providers';
import { t } from './i18n';
import { Sidebar } from './components/Sidebar';
import { ChatHeader } from './components/ChatHeader';
import { MessageList } from './components/MessageList';
import { ChatInput } from './components/ChatInput';
import { SettingsModal } from './components/SettingsModal';

export default function App() {
  const [apiKeys, setApiKeys] = useState<ApiKeyEntry[]>(() => loadApiKeys());
  const [chats, setChats] = useState<ChatSession[]>(() => loadChats());
  const [activeChatId, setActiveChatId] = useState<string | null>(() => {
    const initial = loadChats();
    return initial.length > 0 ? initial[0].id : null;
  });
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [lang, setLang] = useState<Language>(() => loadLanguage());
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // Sync theme to document
  useEffect(() => {
    const applyTheme = () => {
      const resolved =
        theme === 'system'
          ? window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light'
          : theme;
      document.documentElement.setAttribute('data-theme', resolved);
    };
    applyTheme();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', applyTheme);
    return () => mq.removeEventListener('change', applyTheme);
  }, [theme]);

  // Sync language and RTL direction
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
  }, [lang]);

  // Persist chats & keys
  useEffect(() => saveChats(chats), [chats]);
  useEffect(() => saveApiKeys(apiKeys), [apiKeys]);

  const activeChat = chats.find((c) => c.id === activeChatId) || null;

  const createNewChat = (initialSelection?: ModelSelection) => {
    const newChat: ChatSession = {
      id: crypto.randomUUID(),
      title: t(lang, 'untitledChat'),
      messages: [],
      modelSelection: initialSelection || activeChat?.modelSelection,
      updatedAt: Date.now(),
    };
    setChats((prev) => [newChat, ...prev]);
    setActiveChatId(newChat.id);
    return newChat;
  };

  const handleSelectModel = (sel: ModelSelection) => {
    if (!activeChat) {
      createNewChat(sel);
      return;
    }
    setChats((prev) =>
      prev.map((c) => (c.id === activeChat.id ? { ...c, modelSelection: sel } : c))
    );
  };

  const handleRenameChat = (id: string, title: string) => {
    setChats((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
  };

  const handleDeleteChat = (id: string) => {
    setChats((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (activeChatId === id) {
        setActiveChatId(next.length > 0 ? next[0].id : null);
      }
      return next;
    });
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
  };

  const handleSend = async (text: string) => {
    let targetChat = activeChat;
    if (!targetChat) {
      targetChat = createNewChat();
    }

    const selection = targetChat.modelSelection;
    const keyEntry = apiKeys.find((k) => k.id === selection?.keyId);

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      createdAt: Date.now(),
    };

    const assistantMsgId = crypto.randomUUID();
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
    };

    const updatedMessages = [...targetChat.messages, userMsg];
    const autoTitle =
      targetChat.messages.length === 0 ? text.slice(0, 36) : targetChat.title;

    setChats((prev) =>
      prev.map((c) =>
        c.id === targetChat!.id
          ? {
              ...c,
              title: autoTitle,
              messages: [...updatedMessages, assistantMsg],
              updatedAt: Date.now(),
            }
          : c
      )
    );

    if (!selection || !keyEntry) {
      setChats((prev) =>
        prev.map((c) =>
          c.id === targetChat!.id
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, error: t(lang, 'noKeysYet') }
                    : m
                ),
              }
            : c
        )
      );
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);

    try {
      await streamChatCompletion({
        keyEntry,
        model: selection.model,
        messages: updatedMessages,
        signal: controller.signal,
        onToken: (chunk) => {
          setChats((prev) =>
            prev.map((c) =>
              c.id === targetChat!.id
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, content: m.content + chunk }
                        : m
                    ),
                  }
                : c
            )
          );
        },
      });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        setChats((prev) =>
          prev.map((c) =>
            c.id === targetChat!.id
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, error: errorMsg } : m
                  ),
                }
              : c
          )
        );
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const cycleTheme = () => {
    const order: ThemeMode[] = ['system', 'light', 'dark'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
    saveTheme(next);
  };

  const toggleLanguage = () => {
    const next: Language = lang === 'en' ? 'fa' : 'en';
    setLang(next);
    saveLanguage(next);
  };

  return (
    <>
      <div className="liquid-bg" />
      <div className="app-shell">
        <Sidebar
          chats={chats}
          activeChatId={activeChatId}
          lang={lang}
          isOpen={sidebarOpen}
          onCloseMobile={() => setSidebarOpen(false)}
          onNewChat={() => createNewChat()}
          onSelectChat={setActiveChatId}
          onRenameChat={handleRenameChat}
          onDeleteChat={handleDeleteChat}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <main className="main-area">
          <ChatHeader
            apiKeys={apiKeys}
            selection={activeChat?.modelSelection}
            lang={lang}
            theme={theme}
            onSelectModel={handleSelectModel}
            onToggleSidebar={() => setSidebarOpen((v) => !v)}
            onToggleTheme={cycleTheme}
            onToggleLanguage={toggleLanguage}
            onOpenSettings={() => setSettingsOpen(true)}
          />

          <MessageList messages={activeChat?.messages || []} lang={lang} />

          <ChatInput
            lang={lang}
            isStreaming={isStreaming}
            disabled={false}
            onSend={handleSend}
            onStop={handleStop}
          />
        </main>
      </div>

      <SettingsModal
        isOpen={settingsOpen}
        lang={lang}
        apiKeys={apiKeys}
        onClose={() => setSettingsOpen(false)}
        onSaveKeys={setApiKeys}
      />
    </>
  );
}
