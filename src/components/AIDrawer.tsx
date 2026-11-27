import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FilePlus2,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { AIMessage, ModelDownloadState, NotePage } from '../types';
import { createId } from '../lib/storage';
import {
  askAtelier,
  cancelModelDownload,
  removeInstalledModel,
  startModelDownload,
  subscribeModelState,
} from '../lib/aiClient';

interface AIDrawerProps {
  open: boolean;
  onClose: () => void;
  currentNote: NotePage;
  allNotes: NotePage[];
  onInsertMarkdownBlocks: (markdown: string) => void;
  onSelectNote: (noteId: string) => void;
  pendingPrompt?: string | null;
  onConsumePendingPrompt?: () => void;
}

function renderFormattedLine(line: string, keyPrefix: number) {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return <strong key={`${keyPrefix}-${i}`}>{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code key={`${keyPrefix}-${i}`} className="inline-code">
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={`${keyPrefix}-${i}`}>{tok}</React.Fragment>;
  });
}

function renderAIMarkdown(text: string) {
  return text.split('\n').map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} style={{ height: 6 }} />;
    if (trimmed.startsWith('### ')) {
      return (
        <div key={i} style={{ fontWeight: 700, fontSize: 14.5, marginTop: 6 }}>
          {renderFormattedLine(trimmed.slice(4), i)}
        </div>
      );
    }
    if (trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
      const clean = trimmed.replace(/^#+\s*/, '');
      return (
        <div
          key={i}
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 18,
            marginTop: 4,
          }}
        >
          {renderFormattedLine(clean, i)}
        </div>
      );
    }
    if (trimmed.startsWith('> ')) {
      return (
        <div
          key={i}
          style={{
            borderLeft: '2.5px solid var(--accent)',
            paddingLeft: 10,
            fontStyle: 'italic',
            color: 'var(--ink-secondary)',
            marginTop: 4,
          }}
        >
          {renderFormattedLine(trimmed.slice(2), i)}
        </div>
      );
    }
    if (trimmed.startsWith('- ')) {
      return (
        <div key={i} style={{ display: 'flex', gap: 7, paddingLeft: 2 }}>
          <span style={{ color: 'var(--accent)' }}>•</span>
          <span>{renderFormattedLine(trimmed.slice(2), i)}</span>
        </div>
      );
    }
    return <div key={i}>{renderFormattedLine(line, i)}</div>;
  });
}

function formatMB(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

export const AIDrawer: React.FC<AIDrawerProps> = ({
  open,
  onClose,
  currentNote,
  allNotes,
  onInsertMarkdownBlocks,
  onSelectNote,
  pendingPrompt,
  onConsumePendingPrompt,
}) => {
  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [input, setInput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [modelState, setModelState] = useState<ModelDownloadState | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribeModelState(setModelState);
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isGenerating]);

  const sendPrompt = async (text: string) => {
    const clean = text.trim();
    if (!clean || isGenerating) return;

    const userMsg: AIMessage = {
      id: createId('msg'),
      role: 'user',
      content: clean,
      createdAt: Date.now(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsGenerating(true);

    try {
      const res = await askAtelier({
        prompt: clean,
        currentNote,
        allNotes,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: createId('msg'),
          role: 'assistant',
          content: res.text,
          sources: res.sources,
          capabilityLimited: res.capabilityLimited,
          createdAt: Date.now(),
        },
      ]);
    } finally {
      setIsGenerating(false);
    }
  };

  useEffect(() => {
    if (open && pendingPrompt) {
      onConsumePendingPrompt?.();
      sendPrompt(pendingPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pendingPrompt]);

  if (!open) return null;

  const st = modelState;
  const isDownloading = st?.status === 'downloading';
  const isReady = st?.status === 'ready';

  return (
    <aside className="ai-drawer" aria-label="Помощник Ательер">
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '14px 16px',
          borderBottom: '1px solid var(--border-soft)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 12,
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <Sparkles size={17} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15.5, lineHeight: 1.15 }}>Ательер</div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
              Свой локальный ИИ · для конспектов и идей
            </div>
          </div>
        </div>

        <button type="button" className="icon-btn ghost" onClick={onClose} title="Закрыть">
          <X size={17} />
        </button>
      </div>

      {/* Model Lifecycle Card (Background Download + Cancel Button) */}
      <div
        style={{
          padding: '12px 14px',
          borderBottom: '1px solid var(--border-soft)',
          background: 'var(--surface-primary)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700 }}>
              {isReady
                ? 'Модель Ательер v1 установлена'
                : isDownloading
                ? `Фоновая установка… ${st?.progress ?? 0}%`
                : 'Модель Ательер v1 (~3.6 МБ)'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
              {isReady
                ? `Офлайн · без нагрузки на телефон (${formatMB(st?.sizeBytes || 3800000)} МБ)`
                : isDownloading
                ? `${formatMB(st?.downloadedBytes || 0)} МБ${
                    st?.totalBytes ? ` / ${formatMB(st.totalBytes)} МБ` : ''
                  } · не прервётся при сворачивании`
                : 'Обучена специально для конспектов и выжимок'}
            </div>
          </div>

          {isReady && (
            <button
              type="button"
              className="icon-btn ghost"
              style={{ height: 32, padding: '0 8px' }}
              title="Удалить файл модели"
              onClick={removeInstalledModel}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>

        {isDownloading && (
          <div
            style={{
              height: 6,
              borderRadius: 99,
              background: 'var(--border-soft)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${Math.max(6, st?.progress ?? 0)}%`,
                height: '100%',
                background: 'var(--accent)',
                transition: 'width 0.2s ease',
              }}
            />
          </div>
        )}

        {st?.status === 'error' && st.error && (
          <div style={{ fontSize: 12, color: '#c43e33', fontWeight: 600 }}>
            Ошибка загрузки: {st.error}
          </div>
        )}

        {!isReady && !isDownloading && (
          <button
            type="button"
            className="icon-btn primary"
            style={{ height: 36, fontSize: 13 }}
            onClick={startModelDownload}
          >
            <Download size={15} />
            <span>Установить модель Ательер</span>
          </button>
        )}

        {isDownloading && (
          <button
            type="button"
            className="icon-btn"
            style={{
              height: 36,
              fontSize: 13,
              borderColor: 'rgba(196, 62, 51, 0.45)',
              color: '#b8372d',
            }}
            onClick={cancelModelDownload}
          >
            <Square size={14} fill="currentColor" />
            <span>Остановить установку</span>
          </button>
        )}
      </div>

      {/* Messages */}
      <div
        ref={scrollRef}
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {messages.length === 0 ? (
          <div style={{ padding: '12px 4px' }}>
            <p style={{ fontSize: 13.5, color: 'var(--ink-secondary)', marginTop: 0 }}>
              Помогу по заметке <b>«{currentNote.title}»</b>: соберу конспект, сделаю выжимку или
              структурирую идею.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 10 }}>
              {[
                `Сделай конспект по теме «${currentNote.title}»`,
                'Сделай краткую выжимку этой заметки',
                `Оформи структуру доклада по идее «${currentNote.title}»`,
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendPrompt(q)}
                  style={{
                    textAlign: 'left',
                    padding: '9px 12px',
                    borderRadius: 13,
                    border: '1px solid var(--border-soft)',
                    background: 'var(--surface-primary)',
                    fontSize: 13,
                    color: 'var(--ink-primary)',
                  }}
                >
                  ✦ {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              style={{
                alignSelf: m.role === 'user' ? 'flex-end' : 'stretch',
                maxWidth: m.role === 'user' ? '85%' : '100%',
                padding: '11px 14px',
                borderRadius: 16,
                background:
                  m.role === 'user' ? 'var(--accent)' : 'var(--surface-primary)',
                color:
                  m.role === 'user' ? 'var(--accent-contrast)' : 'var(--ink-primary)',
                border: m.role === 'user' ? 'none' : '1px solid var(--border-soft)',
                fontSize: 13.5,
                whiteSpace: 'pre-wrap',
                lineHeight: 1.55,
              }}
            >
              <div>{m.role === 'assistant' ? renderAIMarkdown(m.content) : m.content}</div>

              {m.role === 'assistant' && m.sources && m.sources.length > 0 && !m.capabilityLimited && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 6,
                    marginTop: 10,
                    paddingTop: 8,
                    borderTop: '1px dashed var(--border-soft)',
                  }}
                >
                  {m.sources.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="tag-pill"
                      style={{ border: 0, cursor: 'pointer' }}
                      onClick={() => onSelectNote(s.id)}
                    >
                      {s.icon} {s.title}
                    </button>
                  ))}
                </div>
              )}

              {m.role === 'assistant' && !m.capabilityLimited && (
                <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ height: 30, fontSize: 12 }}
                    onClick={() => onInsertMarkdownBlocks(m.content)}
                  >
                    <FilePlus2 size={13} />
                    <span>Вставить в заметку</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn ghost"
                    style={{ height: 30, fontSize: 12 }}
                    onClick={() => {
                      navigator.clipboard?.writeText(m.content);
                      setCopiedId(m.id);
                      setTimeout(() => setCopiedId(null), 1500);
                    }}
                  >
                    {copiedId === m.id ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedId === m.id ? 'Скопировано' : 'Копировать'}</span>
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendPrompt(input);
        }}
        style={{
          padding: '12px 14px calc(12px + env(safe-area-inset-bottom))',
          borderTop: '1px solid var(--border-soft)',
          display: 'flex',
          gap: 8,
          alignItems: 'flex-end',
        }}
      >
        <textarea
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              sendPrompt(input);
            }
          }}
          placeholder="Спросить Ательер или дать тему конспекта…"
          style={{
            flex: 1,
            padding: '10px 12px',
            borderRadius: 14,
            border: '1px solid var(--border-soft)',
            background: 'var(--surface-primary)',
            fontSize: 13.5,
            resize: 'none',
            maxHeight: 110,
            outline: 'none',
          }}
        />
        <button
          type="submit"
          className="icon-btn primary"
          style={{ height: 40, width: 42, padding: 0 }}
          disabled={isGenerating || !input.trim()}
          aria-label="Отправить"
        >
          <Send size={16} />
        </button>
      </form>
    </aside>
  );
};
