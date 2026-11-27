import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Orbit, Pause, Play, Plus, RotateCcw, Search } from 'lucide-react';
import type { ArtTheme, Locale, NotePage } from '../types';
import { useStrings } from '../lib/i18n';
import { computeSemanticRelatedNotes, getNoteDisplayTitle } from '../lib/rag';

interface SolarSystemViewProps {
  notes: NotePage[];
  activeNoteId: string;
  theme: ArtTheme;
  locale: Locale;
  profileName: string;
  onSelectNote: (noteId: string) => void;
}

interface OrbitPlanet {
  id: string;
  label: string;
  orbitRadius: number;
  baseAngle: number;
  speed: number;
  color: string;
  todoDoneRatio: number;
  moons: { note: NotePage; title: string; moonRadius: number; moonAngle: number; size: number }[];
}

function hexToRgba(color: string, alpha: number): string {
  const m = color.trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return `rgba(194, 87, 54, ${alpha})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export const SolarSystemView: React.FC<SolarSystemViewProps> = ({
  notes,
  activeNoteId,
  theme,
  locale,
  profileName,
  onSelectNote,
}) => {
  const s = useStrings(locale);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const zoomActionRef = useRef<((factor: number) => void) | null>(null);
  const centerActionRef = useRef<(() => void) | null>(null);

  const [filter, setFilter] = useState('');
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [animateOrbits, setAnimateOrbits] = useState(false);

  const visibleNotes = useMemo(() => notes.filter((n) => !n.trashed), [notes]);

  // Precompute semantic bridges across notes automatically (MindCorpus layer)
  const semanticLinks = useMemo(() => {
    const pairs: Array<{ aId: string; bId: string; sim: number }> = [];
    const seen = new Set<string>();
    for (const n of visibleNotes) {
      const rel = computeSemanticRelatedNotes(n, visibleNotes, 2);
      for (const r of rel) {
        const key = [n.id, r.note.id].sort().join('::');
        if (!seen.has(key)) {
          seen.add(key);
          pairs.push({ aId: n.id, bId: r.note.id, sim: r.similarity });
        }
      }
    }
    return pairs;
  }, [visibleNotes]);

  const planets = useMemo<OrbitPlanet[]>(() => {
    const clusterMap = new Map<string, NotePage[]>();
    for (const n of visibleNotes) {
      const key =
        n.folder?.trim() ||
        n.tags[0]?.trim() ||
        (locale === 'en' ? 'Inbox' : 'Общее');
      const list = clusterMap.get(key) ?? [];
      list.push(n);
      clusterMap.set(key, list);
    }

    const clusters = Array.from(clusterMap.entries()).sort((a, b) => b[1].length - a[1].length);
    const palette = theme.palettePreview;

    return clusters.map(([groupLabel, group], idx) => {
      const orbitRadius = 115 + idx * 78;
      const baseAngle = ((idx * 137.5) % 360) * (Math.PI / 180);
      const speed = 0.045 / Math.sqrt(idx + 1);

      let todos = 0;
      let doneTodos = 0;
      const moons = group.map((note, mIdx) => {
        for (const b of note.blocks) {
          if (b.type === 'todo') {
            todos++;
            if (b.checked) doneTodos++;
          }
        }
        return {
          note,
          title: getNoteDisplayTitle(note, locale),
          moonRadius: 34 + Math.floor(mIdx / 6) * 24,
          moonAngle: (mIdx / Math.max(1, group.length)) * Math.PI * 2 + 0.3,
          size: Math.min(13, 7 + Math.floor(note.blocks.length / 3)),
        };
      });

      return {
        id: `planet_${groupLabel}`,
        label: groupLabel,
        orbitRadius,
        baseAngle,
        speed,
        color: palette[(idx + 1) % palette.length] || theme.cssVars['--accent'],
        todoDoneRatio: todos > 0 ? doneTodos / todos : 0,
        moons,
      };
    });
  }, [visibleNotes, locale, theme.palettePreview, theme.cssVars]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let camX = 0;
    let camY = 0;
    let zoom = visibleNotes.length > 16 ? 0.72 : 0.92;
    let time = 0;
    let raf = 0;
    let hoveredId = '';
    let hitNodes: { x: number; y: number; r: number; noteId: string; title: string }[] = [];

    // True multi-touch pointer tracker (prevents two-finger pinch sideways fling!)
    const pointers = new Map<number, { x: number; y: number }>();
    let prevSingle: { x: number; y: number } | null = null;
    let prevPinch: { midX: number; midY: number; dist: number } | null = null;
    let movedSinceDown = false;

    const accent = theme.cssVars['--accent'];
    const ink = theme.cssVars['--ink-primary'];
    const muted = theme.cssVars['--ink-muted'];
    const surface = theme.cssVars['--surface-elevated'];
    const q = filter.trim().toLowerCase();

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.floor(rect.width * dpr);
      const ch = Math.floor(rect.height * dpr);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      hitNodes = [];
      const moonPos = new Map<string, { x: number; y: number }>();
      const placedLabels: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

      const canPlaceLabel = (cx: number, cy: number, w: number, h: number) => {
        const x1 = cx - w / 2 - 4;
        const x2 = cx + w / 2 + 4;
        const y1 = cy - h / 2 - 2;
        const y2 = cy + h / 2 + 2;
        for (const b of placedLabels) {
          if (x1 < b.x2 && x2 > b.x1 && y1 < b.y2 && y2 > b.y1) return false;
        }
        placedLabels.push({ x1, y1, x2, y2 });
        return true;
      };

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, rect.width, rect.height);

      ctx.translate(rect.width / 2, rect.height / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(camX, camY);

      // Clean orbit rings
      for (const p of planets) {
        ctx.beginPath();
        ctx.arc(0, 0, p.orbitRadius, 0, Math.PI * 2);
        ctx.strokeStyle = hexToRgba(p.color, 0.24);
        ctx.lineWidth = 1.2 / Math.max(0.5, zoom);
        ctx.setLineDash([4, 6]);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Warm clean Central Sun (same-hue transparent falloff — zero muddy grey)
      const sunGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, 48);
      sunGrad.addColorStop(0, hexToRgba(accent, 0.42));
      sunGrad.addColorStop(0.6, hexToRgba(accent, 0.14));
      sunGrad.addColorStop(1, hexToRgba(accent, 0));
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.font = '700 12px Manrope, system-ui, sans-serif';
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.fillText(profileName || 'Atelion', 0, 36);
      placedLabels.push({ x1: -44, y1: -24, x2: 44, y2: 44 });

      // Compute moon coordinates first for semantic bridges
      const planetPos = planets.map((p) => {
        const ang = p.baseAngle + time * p.speed;
        const px = Math.cos(ang) * p.orbitRadius;
        const py = Math.sin(ang) * p.orbitRadius;
        const moonCoords = p.moons.map((m, idx) => {
          const mang = m.moonAngle + time * (0.14 + (idx % 3) * 0.03);
          const mx = px + Math.cos(mang) * m.moonRadius;
          const my = py + Math.sin(mang) * m.moonRadius;
          moonPos.set(m.note.id, { x: mx, y: my });
          return { m, mx, my, mang };
        });
        return { p, px, py, moonCoords };
      });

      // MindCorpus semantic bridges between moons across planets
      for (const link of semanticLinks) {
        const a = moonPos.get(link.aId);
        const b = moonPos.get(link.bId);
        if (!a || !b) continue;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = hexToRgba(accent, 0.12 + link.sim * 0.25);
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }

      // Draw Planets & Moons
      for (const { p, px, py, moonCoords } of planetPos) {
        // Planet
        ctx.beginPath();
        ctx.arc(px, py, 13, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.strokeStyle = surface;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Task progress arc around planet
        if (p.todoDoneRatio > 0) {
          ctx.beginPath();
          ctx.arc(px, py, 17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.todoDoneRatio);
          ctx.strokeStyle = accent;
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }

        if (zoom >= 0.45 && canPlaceLabel(px, py - 22, p.label.length * 7 + 14, 15)) {
          ctx.font = '700 11.5px Manrope, system-ui, sans-serif';
          ctx.fillStyle = ink;
          ctx.fillText(p.label, px, py - 21);
        }

        // Moons
        for (const { m, mx, my, mang } of moonCoords) {
          const match =
            !q ||
            m.title.toLowerCase().includes(q) ||
            m.note.tags.some((tg) => tg.toLowerCase().includes(q));
          const isActive = m.note.id === activeNoteId;
          const isHover = m.note.id === hoveredId;

          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(mx, my);
          ctx.strokeStyle = hexToRgba(muted, match ? 0.3 : 0.08);
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.globalAlpha = match ? 1 : 0.22;
          if (isActive || isHover) {
            ctx.beginPath();
            ctx.arc(mx, my, m.size + 6, 0, Math.PI * 2);
            ctx.fillStyle = hexToRgba(accent, 0.22);
            ctx.fill();
          }

          ctx.beginPath();
          ctx.arc(mx, my, m.size, 0, Math.PI * 2);
          ctx.fillStyle = isActive ? accent : surface;
          ctx.fill();
          ctx.lineWidth = isActive || isHover ? 2.2 : 1.5;
          ctx.strokeStyle = p.color;
          ctx.stroke();

          // Outward radial label placement with collision check
          const shouldLabel =
            isActive || isHover || (match && (visibleNotes.length <= 16 || zoom >= 0.95));
          if (shouldLabel) {
            const label = m.title.length > 20 ? `${m.title.slice(0, 18)}…` : m.title;
            const text = `${m.note.icon} ${label}`;
            const lx = mx + Math.cos(mang) * (m.size + 14);
            const ly = my + Math.sin(mang) * (m.size + 14) + 3;
            if (isActive || isHover || canPlaceLabel(lx, ly, text.length * 6.4, 14)) {
              ctx.font = '600 11px Manrope, system-ui, sans-serif';
              ctx.fillStyle = ink;
              ctx.fillText(text, lx, ly);
            }
          }
          ctx.globalAlpha = 1;

          hitNodes.push({
            x: mx,
            y: my,
            r: Math.max(20, m.size + 8),
            noteId: m.note.id,
            title: m.title,
          });
        }
      }

      ctx.restore();
    };

    const scheduleDraw = () => {
      draw();
      if (animateOrbits) {
        time += 0.014;
        raf = requestAnimationFrame(scheduleDraw);
      }
    };
    scheduleDraw();

    const toWorld = (sx: number, sy: number) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (sx - rect.width / 2) / zoom - camX,
        y: (sy - rect.height / 2) / zoom - camY,
      };
    };

    const hitTest = (sx: number, sy: number) => {
      const pt = toWorld(sx, sy);
      for (let i = hitNodes.length - 1; i >= 0; i--) {
        const h = hitNodes[i];
        if (Math.hypot(pt.x - h.x, pt.y - h.y) <= h.r) return h;
      }
      return null;
    };

    const zoomAtScreenPoint = (factor: number, sx: number, sy: number) => {
      const rect = canvas.getBoundingClientRect();
      const before = {
        x: (sx - rect.width / 2) / zoom - camX,
        y: (sy - rect.height / 2) / zoom - camY,
      };
      const nextZoom = Math.max(0.35, Math.min(2.6, zoom * factor));
      zoom = nextZoom;
      const after = {
        x: (sx - rect.width / 2) / zoom - camX,
        y: (sy - rect.height / 2) / zoom - camY,
      };
      camX += after.x - before.x;
      camY += after.y - before.y;
      if (!animateOrbits) draw();
    };

    zoomActionRef.current = (factor: number) => {
      const rect = canvas.getBoundingClientRect();
      zoomAtScreenPoint(factor, rect.width / 2, rect.height / 2);
    };
    centerActionRef.current = () => {
      camX = 0;
      camY = 0;
      zoom = visibleNotes.length > 16 ? 0.72 : 0.92;
      if (!animateOrbits) draw();
    };

    const getTwoPointers = () => {
      const arr = Array.from(pointers.values());
      const a = arr[0];
      const b = arr[1];
      return {
        midX: (a.x + b.x) / 2,
        midY: (a.y + b.y) / 2,
        dist: Math.max(10, Math.hypot(b.x - a.x, b.y - a.y)),
      };
    };

    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      const rect = canvas.getBoundingClientRect();
      const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      pointers.set(e.pointerId, pt);
      movedSinceDown = false;

      if (pointers.size === 1) {
        prevSingle = pt;
        prevPinch = null;
      } else if (pointers.size === 2) {
        prevSingle = null;
        prevPinch = getTwoPointers();
        movedSinceDown = true;
      }
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };

      if (pointers.has(e.pointerId)) {
        pointers.set(e.pointerId, pt);
      }

      if (pointers.size === 2) {
        const cur = getTwoPointers();
        if (prevPinch) {
          // Pure pinch zoom anchored at finger midpoint + smooth midpoint pan
          const dxMid = cur.midX - prevPinch.midX;
          const dyMid = cur.midY - prevPinch.midY;
          camX += dxMid / zoom;
          camY += dyMid / zoom;
          const scaleFactor = cur.dist / prevPinch.dist;
          zoomAtScreenPoint(scaleFactor, cur.midX, cur.midY);
        }
        prevPinch = cur;
        prevSingle = null;
        return;
      }

      if (pointers.size === 1 && prevSingle) {
        const dx = pt.x - prevSingle.x;
        const dy = pt.y - prevSingle.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) movedSinceDown = true;
        camX += dx / zoom;
        camY += dy / zoom;
        prevSingle = pt;
        if (!animateOrbits) draw();
        return;
      }

      // Desktop hover
      const h = hitTest(pt.x, pt.y);
      if ((h?.noteId ?? '') !== hoveredId) {
        hoveredId = h?.noteId ?? '';
        setHoveredLabel(h ? h.title : null);
        canvas.style.cursor = h ? 'pointer' : 'grab';
        if (!animateOrbits) draw();
      }
    };

    const onUp = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };

      if (!movedSinceDown && pointers.size === 1) {
        const h = hitTest(pt.x, pt.y);
        if (h) onSelectNote(h.noteId);
      }

      pointers.delete(e.pointerId);
      if (pointers.size === 1) {
        const rem = Array.from(pointers.values())[0];
        prevSingle = rem;
        prevPinch = null;
        movedSinceDown = true; // prevent accidental tap after pinch ends
      } else {
        prevSingle = null;
        prevPinch = null;
      }
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {}
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      zoomAtScreenPoint(e.deltaY > 0 ? 0.9 : 1.1, e.clientX - rect.left, e.clientY - rect.top);
    };

    const ro = new ResizeObserver(() => {
      if (!animateOrbits) draw();
    });
    ro.observe(canvas);

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [
    planets,
    semanticLinks,
    activeNoteId,
    theme,
    filter,
    profileName,
    visibleNotes.length,
    animateOrbits,
    onSelectNote,
  ]);

  return (
    <div
      className="note-sheet"
      style={{ height: 'calc(100dvh - 124px)', display: 'flex', flexDirection: 'column' }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '12px 18px',
          borderBottom: '1px solid var(--border-soft)',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Orbit size={20} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700, lineHeight: 1.1 }}>
              {s.orbitTitle}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
              {hoveredLabel || s.orbitHint}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '0 10px',
              height: 34,
              borderRadius: 11,
              border: '1px solid var(--border-soft)',
              background: 'var(--surface-primary)',
            }}
          >
            <Search size={13} style={{ color: 'var(--ink-muted)' }} />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={s.orbitSearch}
              style={{ border: 0, background: 'transparent', outline: 'none', fontSize: 12.5, width: 145 }}
            />
          </div>

          <button
            type="button"
            className="icon-btn"
            style={{ height: 34, minWidth: 34, padding: '0 8px' }}
            onClick={() => zoomActionRef.current?.(1.22)}
            aria-label="Zoom in"
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ height: 34, minWidth: 34, padding: '0 8px' }}
            onClick={() => zoomActionRef.current?.(0.82)}
            aria-label="Zoom out"
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            className={`icon-btn ${animateOrbits ? 'primary' : ''}`}
            style={{ height: 34, minWidth: 34, padding: '0 8px' }}
            onClick={() => setAnimateOrbits((a) => !a)}
            title={s.orbitPlay}
          >
            {animateOrbits ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ height: 34, minWidth: 34, padding: '0 8px' }}
            onClick={() => centerActionRef.current?.()}
            title={s.orbitReset}
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      <div style={{ flex: 1, position: 'relative', minHeight: 280 }}>
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none' }}
        />
      </div>
    </div>
  );
};
