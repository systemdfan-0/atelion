import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpenText,
  Check,
  Cloud,
  Copy,
  HardDrive,
  Download,
  FilePlus2,
  PanelTop,
  Send,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { AIMessage, Locale, ModelDownloadState, NotePage } from '../types';
import { createId } from '../lib/storage';
import { useStrings } from '../lib/i18n';
import { getNoteDisplayTitle } from '../lib/rag';
import { tryParseMarkdownTable } from '../lib/share';
import {
  askAtelier,
  cancelModelDownload,
  removeInstalledModel,
  startModelDownload,
  subscribeModelState,
} from '../lib/aiClient';
import {
  CLOUD_PROVIDERS,
  checkOllamaUrl,
  describeCloudError,
  getActiveModel,
  isCloudConfigured,
  loadCloudSettings,
  streamCloudCompletion,
  subscribeCloudSettings,
  updateCloudSettings,
  type CloudSettings,
} from '../lib/cloudAI';

interface AIDrawerProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  currentNote: NotePage;
  allNotes: NotePage[];
  onInsertMarkdownBlocks: (markdown: string) => void;
  onPinToAiLayer: (markdown: string) => void;
  onSelectNote: (noteId: string) => void;
  pendingPrompt?: string | null;
  onConsumePendingPrompt?: () => void;
  onOpenAiSettings?: () => void;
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

export function renderAIMarkdown(text: string) {
  const lines = text.split('\n');
  const out: React.ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const table = tryParseMarkdownTable(lines, i);
    if (table) {
      out.push(
        <div key={`t${i}`} className="ai-table">
          <table>
            <thead>
              <tr>{table.rows[0].map((c, ci) => <th key={ci}>{renderFormattedLine(c, ci)}</th>)}</tr>
            </thead>
            <tbody>
              {table.rows.slice(1).map((r, ri) => (
                <tr key={ri}>{r.map((c, ci) => <td key={ci}>{renderFormattedLine(c, ci)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      i = table.next - 1;
      continue;
    }
    out.push(renderAIMarkdownLine(lines[i], i));
  }
  return out;
}

function renderAIMarkdownLine(line: string, i: number): React.ReactNode {
  {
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
            fontSize: 18.5,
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
  }
}

function formatMB(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

export const AIDrawer: React.FC<AIDrawerProps> = ({
  open,
  onClose,
  locale,
  currentNote,
  allNotes,
  onInsertMarkdownBlocks,
  onPinToAiLayer,
  onSelectNote,
  pendingPrompt,
  onConsumePendingPrompt,
  onOpenAiSettings,
}) => {
  const s = useStrings(locale);
  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [input, setInput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [insertedId, setInsertedId] = useState<string | null>(null);
  const [modelState, setModelState] = useState<ModelDownloadState | null>(null);
  const [cloud, setCloud] = useState<CloudSettings>(() => loadCloudSettings());
  const [consentPrompt, setConsentPrompt] = useState<string | null>(null);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => subscribeCloudSettings(setCloud), []);
  useEffect(() => () => abortRef.current?.abort(), []);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    return subscribeModelState(setModelState);
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isGenerating]);

  const runCloud = async (clean: string, settings: CloudSettings) => {
    const provider = settings.provider;
    const providerLabel = CLOUD_PROVIDERS[provider].label;
    const replyId = createId('msg');
    setMessages((prev) => [
      ...prev,
      { id: createId('msg'), role: 'user', content: clean, createdAt: Date.now() },
      { id: replyId, role: 'assistant', content: '', provider: providerLabel, createdAt: Date.now() },
    ]);
    // Чистим поле, только если отправлен именно его текст (быстрые кнопки не трут черновик).
    setInput((cur) => {
      if (cur.trim() !== clean) return cur;
      if (inputRef.current) inputRef.current.style.height = '40px';
      return '';
    });
    setIsGenerating(true);
    setStreamingId(replyId);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const patchReply = (fn: (m: AIMessage) => AIMessage) =>
      setMessages((prev) => prev.map((m) => (m.id === replyId ? fn(m) : m)));

    try {
      await streamCloudCompletion({
        prompt: clean,
        note: currentNote,
        locale,
        settings,
        signal: ctrl.signal,
        onDelta: (chunk) => patchReply((m) => ({ ...m, content: m.content + chunk })),
      });
      if (ctrl.signal.aborted) {
        patchReply((m) => ({ ...m, content: `${m.content}\n\n${s.aiCloudStopped}`.trim() }));
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || ctrl.signal.aborted) {
        patchReply((m) => ({ ...m, content: `${m.content}\n\n${s.aiCloudStopped}`.trim() }));
      } else {
        patchReply((m) => ({
          ...m,
          content: describeCloudError(err, provider, locale),
          capabilityLimited: true,
          cloudError: true,
          suggestCloudSettings: true,
          fallbackPrompt: clean,
        }));
        // Не теряем введённый запрос: возвращаем его в поле ввода.
        setInput((cur) => cur || clean);
      }
    } finally {
      abortRef.current = null;
      setStreamingId(null);
      setIsGenerating(false);
    }
  };

  const sendPrompt = async (
    text: string,
    mode: 'auto' | 'terms' = 'auto',
    forceOffline = false
  ) => {
    const clean = text.trim();
    if (!clean || isGenerating) return;

    const settings = loadCloudSettings();
    const useCloud = !forceOffline && mode !== 'terms' && settings.mode === 'cloud';
    if (useCloud) {
      if (!isCloudConfigured(settings)) {
        setInput(clean);
        setMessages((prev) => [
          ...prev,
          {
            id: createId('msg'),
            role: 'assistant',
            content: s.aiCloudNotConfigured,
            capabilityLimited: true,
            suggestCloudSettings: true,
            cloudError: true,
            fallbackPrompt: clean,
            createdAt: Date.now(),
          },
        ]);
        return;
      }
      if (settings.provider === 'ollama') {
        const st = checkOllamaUrl(settings.ollamaUrl);
        if (st === 'mixedContent' || st === 'invalid') {
          // Не отправляем заведомо заблокированный запрос — сразу объясняем почему.
          setInput(clean);
          setMessages((prev) => [
            ...prev,
            {
              id: createId('msg'),
              role: 'assistant',
              content: st === 'mixedContent' ? s.ollamaWarnMixed : s.ollamaWarnInvalid,
              capabilityLimited: true,
              suggestCloudSettings: true,
              cloudError: true,
              fallbackPrompt: clean,
              createdAt: Date.now(),
            },
          ]);
          return;
        }
      }
      if (!settings.consented.includes(settings.provider)) {
        setInput(clean);
        setConsentPrompt(clean);
        return;
      }
      await runCloud(clean, settings);
      return;
    }

    const userMsg: AIMessage = {
      id: createId('msg'),
      role: 'user',
      content: clean,
      createdAt: Date.now(),
    };
    setMessages((prev) => [...prev, userMsg]);
    // Чистим поле, только если отправлен именно его текст (быстрые кнопки не трут черновик).
    setInput((cur) => {
      if (cur.trim() !== clean) return cur;
      if (inputRef.current) inputRef.current.style.height = '40px';
      return '';
    });
    setIsGenerating(true);

    try {
      const res = await askAtelier({
        prompt: clean,
        locale,
        currentNote,
        allNotes,
        mode,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: createId('msg'),
          role: 'assistant',
          content: res.text,
          sources: res.sources,
          capabilityLimited: res.capabilityLimited,
          suggestCloudSettings: res.suggestCloud,
          fallbackPrompt: res.suggestCloud ? clean : undefined,
          createdAt: Date.now(),
        },
      ]);
    } catch (err) {
      const errText = err instanceof Error ? err.message : String(err);
      setMessages((prev) => [
        ...prev,
        {
          id: createId('msg'),
          role: 'assistant',
          content:
            locale === 'en'
              ? `Could not run Atelier model: ${errText}`
              : `Не удалось запустить модель Ательер: ${errText}`,
          capabilityLimited: true,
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
  const cloudMode = cloud.mode === 'cloud';
  const isDownloading = st?.status === 'downloading';
  const isReady = st?.status === 'ready';

  const displayTitle = getNoteDisplayTitle(currentNote, locale);
  const hasRealTopic =
    displayTitle !== s.untitledNote &&
    displayTitle.toLowerCase() !== 'первая заметка' &&
    displayTitle.toLowerCase() !== 'first note' &&
    displayTitle.toLowerCase() !== 'новая заметка' &&
    displayTitle.toLowerCase() !== 'new note';

  const quickChips = hasRealTopic
    ? [
        `${s.promptOutlineSelected} «${displayTitle}»`,
        s.promptSummary,
        s.promptPlan,
      ]
    : [
        locale === 'en' ? 'Make study notes on Neural Networks' : 'Сделай конспект про нейросети',
        locale === 'en' ? 'Make study notes on Ancient Rome' : 'Сделай конспект про Древний Рим',
        s.promptSummary,
      ];

  return (
    <aside className="ai-drawer" aria-label={s.atelierTab}>
      {/* Header with mobile safe-area inset */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: 'calc(12px + env(safe-area-inset-top)) 16px 12px',
          borderBottom: '1px solid var(--border-soft)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <div
            style={{
              flexShrink: 0,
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
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 15.5, lineHeight: 1.15 }}>
              {s.atelierTab}
            </div>
            <div
              style={{
                fontSize: 11.5,
                color: 'var(--ink-muted)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {cloudMode
                ? `${CLOUD_PROVIDERS[cloud.provider].label} · ${getActiveModel(cloud)}`
                : s.atelierSubtitle}
            </div>
          </div>
        </div>

        <div
          role="group"
          aria-label={`${s.aiModeOffline} / ${s.aiModeCloud}`}
          style={{
            display: 'flex',
            marginLeft: 'auto',
            marginRight: 6,
            padding: 2,
            borderRadius: 11,
            border: '1px solid var(--border-soft)',
            background: 'var(--surface-primary)',
          }}
        >
          {(['offline', 'cloud'] as const).map((md) => {
            const active = cloud.mode === md;
            return (
              <button
                key={md}
                type="button"
                aria-pressed={active}
                disabled={isGenerating}
                onClick={() => updateCloudSettings({ mode: md })}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  height: 26,
                  padding: '0 8px',
                  borderRadius: 9,
                  border: 0,
                  fontSize: 11.5,
                  fontWeight: 600,
                  background: active ? 'var(--accent)' : 'transparent',
                  color: active ? 'var(--accent-contrast)' : 'var(--ink-secondary)',
                  cursor: 'pointer',
                }}
              >
                {md === 'offline' ? <HardDrive size={11} /> : <Cloud size={11} />}
                {md === 'offline' ? s.aiModeOffline : s.aiModeCloud}
              </button>
            );
          })}
        </div>

        <button type="button" className="icon-btn ghost" onClick={onClose} aria-label="Close">
          <X size={17} />
        </button>
      </div>

      {/* Model Card (offline model; hidden in cloud mode) */}
      {!cloudMode && (
      <div
        style={{
          padding: '11px 14px',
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
                ? s.modelReady
                : isDownloading
                ? `${s.modelDownloading} ${st?.progress ?? 0}%`
                : s.modelNotInstalled}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
              {isReady
                ? `${s.modelReadyHint} (${formatMB(st?.sizeBytes || 3700000)} MB)`
                : isDownloading
                ? `${formatMB(st?.downloadedBytes || 0)} MB${
                    st?.totalBytes ? ` / ${formatMB(st.totalBytes)} MB` : ''
                  } · ${s.modelDownloadingHint}`
                : s.modelIdleHint}
            </div>
          </div>

          {isReady && (
            <button
              type="button"
              className="icon-btn ghost"
              style={{ height: 32, padding: '0 8px' }}
              onClick={removeInstalledModel}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>

        {isDownloading && (
          <div style={{ height: 6, borderRadius: 99, background: 'var(--border-soft)', overflow: 'hidden' }}>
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
          <div style={{ fontSize: 12, color: '#c43e33', fontWeight: 600 }}>{st.error}</div>
        )}

        {!isReady && !isDownloading && (
          <button
            type="button"
            className="icon-btn primary"
            style={{ height: 36, fontSize: 13 }}
            onClick={startModelDownload}
          >
            <Download size={15} />
            <span>{s.installModel}</span>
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
            <span>{s.stopInstall}</span>
          </button>
        )}
      </div>
      )}

      {/* Chat Thread */}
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
          <div style={{ padding: '8px 2px' }}>
            <p style={{ fontSize: 13.5, color: 'var(--ink-secondary)', marginTop: 0 }}>
              {s.atelierEmptyPrompt}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 10 }}>
              {quickChips.map((q) => (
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
              <button
                type="button"
                onClick={() => sendPrompt(s.promptTerms, 'terms')}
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
                ✦ {s.promptTerms}
              </button>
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
                background: m.role === 'user' ? 'var(--accent)' : 'var(--surface-primary)',
                color: m.role === 'user' ? 'var(--accent-contrast)' : 'var(--ink-primary)',
                border: m.role === 'user' ? 'none' : '1px solid var(--border-soft)',
                fontSize: 13.5,
                whiteSpace: 'pre-wrap',
                lineHeight: 1.55,
              }}
            >
              <div>{m.role === 'assistant' ? renderAIMarkdown(m.content) : m.content}</div>

              {m.role === 'assistant' && (m.suggestCloudSettings || m.cloudError) && (
                <div style={{ marginTop: 10, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {m.cloudError && m.fallbackPrompt && (
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ height: 30, fontSize: 12 }}
                      disabled={isGenerating}
                      onClick={() => {
                        const fp = m.fallbackPrompt!;
                        setInput('');
                        sendPrompt(fp, 'auto', true);
                      }}
                    >
                      <HardDrive size={13} style={{ color: 'var(--accent)' }} />
                      <span>{s.aiTryOffline}</span>
                    </button>
                  )}
                  {onOpenAiSettings && (
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ height: 30, fontSize: 12 }}
                    onClick={onOpenAiSettings}
                  >
                    <Settings2 size={13} style={{ color: 'var(--accent)' }} />
                    <span>{s.openAiSettingsBtn}</span>
                  </button>
                  )}
                </div>
              )}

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
                  {m.sources.map((src) => (
                    <button
                      key={src.id}
                      type="button"
                      className="tag-pill"
                      style={{ border: 0, cursor: 'pointer' }}
                      onClick={() => onSelectNote(src.id)}
                    >
                      {src.icon} {src.title}
                    </button>
                  ))}
                </div>
              )}

              {m.role === 'assistant' && m.id === streamingId && m.content && (
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 6 }}>
                  ✦ {m.provider} {s.aiCloudWriting}
                </div>
              )}

              {m.role === 'assistant' && !m.capabilityLimited && m.id !== streamingId && m.content && (
                <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ height: 30, fontSize: 12 }}
                    onClick={() => {
                      onPinToAiLayer(m.content);
                      setPinnedId(m.id);
                      setTimeout(() => setPinnedId(null), 1600);
                    }}
                  >
                    <PanelTop size={13} style={{ color: 'var(--accent)' }} />
                    <span>{pinnedId === m.id ? s.pinnedToAiLayer : s.pinToAiLayer}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ height: 30, fontSize: 12 }}
                    onClick={() => {
                      onInsertMarkdownBlocks(m.content);
                      setInsertedId(m.id);
                      setTimeout(() => setInsertedId(null), 1600);
                    }}
                  >
                    <FilePlus2 size={13} />
                    <span>{insertedId === m.id ? s.inserted : s.insertIntoNote}</span>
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
                    <span>{copiedId === m.id ? s.copied : s.copy}</span>
                  </button>
                </div>
              )}
            </div>
          ))
        )}

        {consentPrompt && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 16,
              border: '1px solid var(--accent)',
              background: 'var(--surface-primary)',
              fontSize: 13,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontWeight: 700 }}>{s.aiConsentTitle}</div>
            <div style={{ color: 'var(--ink-secondary)' }}>
              {s.aiConsentBody.replace('{provider}', CLOUD_PROVIDERS[cloud.provider].label)}
            </div>
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="icon-btn primary"
                style={{ height: 32, fontSize: 12.5 }}
                onClick={() => {
                  const cur = loadCloudSettings();
                  const next = updateCloudSettings({
                    consented: Array.from(new Set([...cur.consented, cur.provider])),
                  });
                  const p = consentPrompt;
                  setConsentPrompt(null);
                  runCloud(p, next);
                }}
              >
                <Cloud size={13} />
                <span>{s.aiConsentAccept}</span>
              </button>
              <button
                type="button"
                className="icon-btn ghost"
                style={{ height: 32, fontSize: 12.5 }}
                onClick={() => setConsentPrompt(null)}
              >
                {s.backupCancel}
              </button>
            </div>
          </div>
        )}

        {isGenerating && !messages.some((m) => m.id === streamingId && m.content) && (
          <div
            style={{
              alignSelf: 'flex-start',
              padding: '9px 14px',
              borderRadius: 14,
              background: 'var(--surface-primary)',
              border: '1px solid var(--border-soft)',
              fontSize: 13,
              color: 'var(--ink-muted)',
            }}
          >
            ✦ {s.atelierThinking}
          </div>
        )}
      </div>

      {/* Quick offline modes: summary & terms (work on the current note) */}
      {messages.length > 0 && (
        <div
          style={{
            display: 'flex',
            gap: 6,
            padding: '8px 14px 0',
            borderTop: '1px solid var(--border-soft)',
            background: 'var(--surface-elevated)',
          }}
        >
          <button
            type="button"
            className="icon-btn ghost"
            style={{ height: 28, fontSize: 12 }}
            disabled={isGenerating}
            onClick={() => sendPrompt(s.promptSummary)}
          >
            <Sparkles size={12} style={{ color: 'var(--accent)' }} />
            <span>{s.summaryModeBtn}</span>
          </button>
          <button
            type="button"
            className="icon-btn ghost"
            style={{ height: 28, fontSize: 12 }}
            disabled={isGenerating}
            onClick={() => sendPrompt(s.promptTerms, 'terms')}
          >
            <BookOpenText size={12} style={{ color: 'var(--accent)' }} />
            <span>{s.termsModeBtn}</span>
          </button>
        </div>
      )}

      {/* Crisp single-line auto-growing Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendPrompt(input);
        }}
        style={{
          padding: '10px 14px calc(12px + env(safe-area-inset-bottom))',
          borderTop: '1px solid var(--border-soft)',
          display: 'flex',
          gap: 8,
          alignItems: 'flex-end',
          background: 'var(--surface-elevated)',
        }}
      >
        <textarea
          ref={inputRef}
          rows={1}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            e.target.style.height = '40px';
            e.target.style.height = `${Math.min(110, Math.max(40, e.target.scrollHeight))}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              sendPrompt(input);
            }
          }}
          placeholder={s.composerPlaceholder}
          style={{
            flex: 1,
            height: 40,
            minHeight: 40,
            maxHeight: 110,
            padding: '10px 13px',
            borderRadius: 14,
            border: '1px solid var(--border-soft)',
            background: 'var(--surface-primary)',
            fontSize: 14,
            lineHeight: '20px',
            resize: 'none',
            outline: 'none',
            overflowY: 'auto',
          }}
        />
        {streamingId ? (
          <button
            type="button"
            className="icon-btn"
            style={{ height: 40, width: 42, padding: 0, flexShrink: 0, borderColor: 'rgba(196, 62, 51, 0.45)', color: '#b8372d' }}
            onClick={() => abortRef.current?.abort()}
            aria-label={s.aiCloudStop}
            title={s.aiCloudStop}
          >
            <Square size={14} fill="currentColor" />
          </button>
        ) : (
          <button
            type="submit"
            className="icon-btn primary"
            style={{ height: 40, width: 42, padding: 0, flexShrink: 0 }}
            disabled={isGenerating || !input.trim()}
            aria-label="Send"
          >
            <Send size={16} />
          </button>
        )}
      </form>
    </aside>
  );
};
