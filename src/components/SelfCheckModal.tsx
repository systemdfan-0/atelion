import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Eye, GraduationCap, RotateCcw, X } from 'lucide-react';
import type { Locale } from '../types';
import { useStrings } from '../lib/i18n';
import type { SelfCheckCard } from '../lib/selfCheck';

interface SelfCheckModalProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  noteTitle: string;
  cards: SelfCheckCard[];
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Самопроверка по заметке: карточки по одной, «Повторить» отправляет карточку в конец очереди. */
export const SelfCheckModal: React.FC<SelfCheckModalProps> = ({ open, onClose, locale, noteTitle, cards }) => {
  const s = useStrings(locale);
  const [queue, setQueue] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  // id карточек, которые хоть раз ушли на повтор
  const [repeated, setRepeated] = useState<Set<string>>(new Set());
  const [round, setRound] = useState(0);

  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  useEffect(() => {
    if (!open) return;
    setQueue(shuffle(cards.map((c) => c.id)));
    setRevealed(false);
    setRepeated(new Set());
  }, [open, cards, round]);

  const current = queue.length > 0 ? byId.get(queue[0]) : undefined;
  const finished = open && cards.length > 0 && queue.length === 0;
  const knownFirstTry = cards.length - repeated.size;

  const answerKnow = () => {
    setQueue((q) => q.slice(1));
    setRevealed(false);
  };
  const answerRepeat = () => {
    if (!current) return;
    setRepeated((prev) => new Set(prev).add(current.id));
    setQueue((q) => [...q.slice(1), q[0]]);
    setRevealed(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (finished || !current) return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed && (e.key === '1' || e.key === 'ArrowRight')) {
        answerKnow();
      } else if (revealed && (e.key === '2' || e.key === 'ArrowLeft')) {
        answerRepeat();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!open) return null;

  const doneCount = cards.length - new Set(queue).size;

  // Портал в body: иначе окно живёт внутри листа заметки и не перекрывает шапку и нижнюю панель.
  return createPortal(
    <div className="modal-backdrop" data-back-escape onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={s.selfCheckTitle}
        style={{ width: 'min(520px, 100%)', display: 'flex', flexDirection: 'column', gap: 14 }}
        onClick={(e) => e.stopPropagation()}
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
              flexShrink: 0,
            }}
          >
            <GraduationCap size={17} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: 15.5 }}>{s.selfCheckTitle}</div>
            <div
              style={{
                fontSize: 12,
                color: 'var(--ink-muted)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {noteTitle}
            </div>
          </div>
          <button type="button" className="icon-btn ghost" onClick={onClose} aria-label={s.selfCheckClose}>
            <X size={17} />
          </button>
        </div>

        {!finished && current && (
          <>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', display: 'flex', justifyContent: 'space-between' }}>
              <span>
                {s.selfCheckProgress} {Math.min(doneCount + 1, cards.length)} / {cards.length}
              </span>
              <span>{s[`selfCheckSource_${current.source}`]}</span>
            </div>
            <div style={{ height: 4, borderRadius: 99, background: 'var(--border-soft)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${(doneCount / Math.max(1, cards.length)) * 100}%`,
                  height: '100%',
                  background: 'var(--accent)',
                  transition: 'width 0.2s ease',
                }}
              />
            </div>

            <div
              style={{
                padding: '18px 18px',
                borderRadius: 16,
                border: '1px solid var(--border-soft)',
                background: 'var(--surface-primary)',
                minHeight: 150,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              {current.context && (
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{current.context}</div>
              )}
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 21,
                  fontWeight: 700,
                  lineHeight: 1.25,
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                }}
              >
                {current.question}
              </div>
              {revealed && (
                <div
                  style={{
                    borderTop: '1px dashed var(--border-soft)',
                    paddingTop: 12,
                    fontSize: 14.5,
                    lineHeight: 1.55,
                    color: 'var(--ink-secondary)',
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {current.answer}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {!revealed ? (
                <button
                  type="button"
                  className="icon-btn primary"
                  style={{ height: 40, flex: 1, justifyContent: 'center' }}
                  onClick={() => setRevealed(true)}
                >
                  <Eye size={15} /> <span>{s.selfCheckShow}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ height: 40, flex: 1, justifyContent: 'center' }}
                    onClick={answerRepeat}
                  >
                    <RotateCcw size={15} /> <span>{s.selfCheckRepeat}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn primary"
                    style={{ height: 40, flex: 1, justifyContent: 'center' }}
                    onClick={answerKnow}
                  >
                    <Check size={15} /> <span>{s.selfCheckKnow}</span>
                  </button>
                </>
              )}
            </div>
          </>
        )}

        {finished && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', padding: '10px 0 4px' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 30, fontWeight: 700 }}>
              {s.selfCheckResult.replace('{n}', String(knownFirstTry)).replace('{m}', String(cards.length))}
            </div>
            <div style={{ fontSize: 13, color: 'var(--ink-secondary)', textAlign: 'center' }}>
              {repeated.size > 0 ? `${s.selfCheckRepeatedCount} ${repeated.size}` : s.selfCheckPerfect}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              <button type="button" className="icon-btn" style={{ height: 38 }} onClick={() => setRound((r) => r + 1)}>
                <RotateCcw size={15} /> <span>{s.selfCheckAgain}</span>
              </button>
              <button type="button" className="icon-btn primary" style={{ height: 38 }} onClick={onClose}>
                <span>{s.selfCheckClose}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
