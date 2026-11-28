import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import hljs from 'highlight.js/lib/common';
import 'highlight.js/styles/github-dark.css';
import { ChatMessage, Language } from '../types';
import { t } from '../i18n';

interface MessageListProps {
  messages: ChatMessage[];
  lang: Language;
}

const CodeBlock: React.FC<{ className?: string; children: React.ReactNode; lang: Language }> = ({
  className,
  children,
  lang,
}) => {
  const [copied, setCopied] = useState(false);
  const match = /language-(\w+)/.exec(className || '');
  const language = match ? match[1] : '';
  const codeText = String(children).replace(/\n$/, '');

  let highlighted = codeText;
  try {
    highlighted = language && hljs.getLanguage(language)
      ? hljs.highlight(codeText, { language }).value
      : hljs.highlightAuto(codeText).value;
  } catch {
    // Fallback to plain text
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(codeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="code-block-wrap">
      <div className="code-block-header">
        <span>{language || 'code'}</span>
        <button className="copy-code-btn" onClick={handleCopy}>
          {copied ? t(lang, 'copied') : t(lang, 'copy')}
        </button>
      </div>
      <pre>
        <code
          className={`hljs ${language ? `language-${language}` : ''}`}
          dangerouslySetInnerHTML={{ __html: highlighted }}
        />
      </pre>
    </div>
  );
};

export const MessageList: React.FC<MessageListProps> = ({ messages, lang }) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div className="messages-container">
        <div className="empty-state glass-panel">
          <h2>{t(lang, 'welcomeTitle')}</h2>
          <p>{t(lang, 'welcomeSubtitle')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="messages-container">
      {messages.map((msg) => (
        <div key={msg.id} className={`message-row ${msg.role}`}>
          <div className="message-bubble">
            {msg.role === 'user' ? (
              msg.content
            ) : (
              <div className="markdown-body">
                {msg.content && (
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      code({ className, children, ...props }) {
                        const isInline = !className && !String(children).includes('\n');
                        if (isInline) {
                          return <code {...props}>{children}</code>;
                        }
                        return (
                          <CodeBlock className={className} lang={lang}>
                            {children}
                          </CodeBlock>
                        );
                      },
                    }}
                  >
                    {msg.content}
                  </ReactMarkdown>
                )}
                {msg.error && <div className="message-error">{msg.error}</div>}
              </div>
            )}
          </div>
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
};
