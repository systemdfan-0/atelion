import React, { useEffect, useState } from 'react';
import { FilePlus2, Link2 } from 'lucide-react';
import type { NotePage } from '../types';

interface WikiLinkPopupProps {
  query: string;
  notes: NotePage[];
  currentNoteId: string;
  position: { top: number; left: number };
  onSelectNote: (title: string) => void;
  onCreateNote: (title: string) => void;
  onClose: () => void;
}

export const WikiLinkPopup: React.FC<WikiLinkPopupProps> = ({
  query,
  notes,
  currentNoteId,
  position,
  onSelectNote,
  onCreateNote,
  onClose,
}) => {
  const [idx, setIdx] = useState(0);
  const q = query.trim().toLowerCase();
  const matches = notes.filter(
    (n) => n.id !== currentNoteId && (!q || n.title.toLowerCase().includes(q))
  );
  const canCreate =
    query.trim().length > 0 &&
    !notes.some((n) => n.title.toLowerCase() === q);

  const totalCount = matches.length + (canCreate ? 1 : 0);

  useEffect(() => {
    setIdx(0);
  }, [q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (totalCount === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setIdx((i) => (i + 1) % totalCount);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setIdx((i) => (i - 1 + totalCount) % totalCount);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (idx < matches.length) {
          onSelectNote(matches[idx].title);
        } else if (canCreate) {
          onCreateNote(query.trim());
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [totalCount, idx, matches, canCreate, query, onSelectNote, onCreateNote, onClose]);

  const clampedTop = Math.min(position.top, window.innerHeight - 280);
  const clampedLeft = Math.max(12, Math.min(position.left, window.innerWidth - 300));

  return (
    <div
      className="floating-menu"
      data-back-escape
      style={{ top: Math.max(12, clampedTop), left: clampedLeft }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div
        style={{
          padding: '4px 8px 6px',
          fontSize: 11,
          fontWeight: 700,
          color: 'var(--ink-muted)',
          textTransform: 'uppercase',
          letterSpacing: '0.07em',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <Link2 size={13} /> Связать с заметкой
      </div>
      {matches.map((n, i) => (
        <button
          key={n.id}
          type="button"
          className={`menu-item ${i === idx ? 'active' : ''}`}
          onClick={() => onSelectNote(n.title)}
        >
          <span>{n.icon}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {n.title}
          </span>
        </button>
      ))}
      {canCreate && (
        <button
          type="button"
          className={`menu-item ${idx === matches.length ? 'active' : ''}`}
          onClick={() => onCreateNote(query.trim())}
        >
          <FilePlus2 size={15} />
          <span>Создать «{query.trim()}»</span>
        </button>
      )}
      {totalCount === 0 && (
        <div style={{ padding: 10, fontSize: 13, color: 'var(--ink-muted)' }}>
          Введи название новой или существующей заметки
        </div>
      )}
    </div>
  );
};
