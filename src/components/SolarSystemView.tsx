import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Orbit, RotateCcw, Search } from 'lucide-react';
import type { ArtTheme, NotePage } from '../types';
import { extractWikiLinks } from '../lib/rag';

interface SolarSystemViewProps {
  notes: NotePage[];
  activeNoteId: string;
  theme: ArtTheme;
  profileName: string;
  onSelectNote: (noteId: string) => void;
}

interface OrbitPlanet {
  id: string;
  tag: string;
  orbitRadius: number;
  baseAngle: number;
  speed: number;
  color: string;
  moons: { note: NotePage; moonRadius: number; moonAngle: number; size: number }[];
}

export const SolarSystemView: React.FC<SolarSystemViewProps> = ({
  notes,
  activeNoteId,
  theme,
  profileName,
  onSelectNote,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [filter, setFilter] = useState('');
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [resetTick, setResetTick] = useState(0);

  // Organize arbitrary scale of knowledge blobs into Keplerian planets (tag clusters / hubs) & moons (notes)
  const planets = useMemo<OrbitPlanet[]>(() => {
    const clusterMap = new Map<string, NotePage[]>();
    for (const n of notes) {
      const primaryTag = n.tags[0]?.trim().toLowerCase() || 'общие';
      const list = clusterMap.get(primaryTag) ?? [];
      list.push(n);
      clusterMap.set(primaryTag, list);
    }

    const clusters = Array.from(clusterMap.entries()).sort((a, b) => b[1].length - a[1].length);
    const palette = theme.palettePreview;

    return clusters.map(([tag, group], idx) => {
      const orbitRadius = 92 + idx * 62;
      const baseAngle = ((idx * 137.5) % 360) * (Math.PI / 180);
      const speed = 0.08 / Math.sqrt(idx + 1);
      const moons = group.map((note, mIdx) => {
        const links = extractWikiLinks(note).length;
        const blocksCount = note.blocks.length;
        return {
          note,
          moonRadius: 24 + Math.floor(mIdx / 6) * 18 + (mIdx % 2) * 5,
          moonAngle: (mIdx / Math.max(1, group.length)) * Math.PI * 2,
          size: Math.min(13, 6 + Math.floor((links + blocksCount) / 3)),
        };
      });

      return {
        id: `planet_${tag}`,
        tag,
        orbitRadius,
        baseAngle,
        speed,
        color: palette[idx % palette.length],
        moons,
      };
    });
  }, [notes, theme.palettePreview, resetTick]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let camX = 0;
    let camY = 0;
    let zoom = notes.length > 18 ? 0.72 : 0.95;
    let panning = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;
    let t = 0;
    let raf = 0;
    let hitNodes: { x: number; y: number; r: number; noteId: string; title: string }[] = [];
    let hoveredId = '';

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
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, rect.width, rect.height);

      ctx.translate(rect.width / 2, rect.height / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(camX, camY);

      // Subtle background starlight dust (0 allocation static deterministic dots)
      ctx.fillStyle = muted;
      for (let s = 0; s < 36; s++) {
        const sx = Math.sin(s * 91.7) * 520;
        const sy = Math.cos(s * 53.3) * 420;
        ctx.globalAlpha = 0.14;
        ctx.beginPath();
        ctx.arc(sx, sy, (s % 3) * 0.6 + 0.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw orbits first
      for (const p of planets) {
        ctx.beginPath();
        ctx.arc(0, 0, p.orbitRadius, 0, Math.PI * 2);
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = 1.2 / Math.max(0.5, zoom);
        ctx.setLineDash([4, 6]);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Draw Central Sun (User Core)
      const sunGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, 44);
      sunGrad.addColorStop(0, '#fff7dc');
      sunGrad.addColorStop(0.45, accent);
      sunGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.font = '700 11.5px Manrope, system-ui, sans-serif';
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.fillText(profileName || 'Ядро', 0, 34);

      // Draw Planets (tag clusters) & Moons (individual knowledge blobs)
      for (const p of planets) {
        const ang = p.baseAngle + t * p.speed;
        const px = Math.cos(ang) * p.orbitRadius;
        const py = Math.sin(ang) * p.orbitRadius;

        // Planet core
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(px, py, 11, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.strokeStyle = surface;
        ctx.lineWidth = 2;
        ctx.stroke();

        if (zoom >= 0.52) {
          ctx.globalAlpha = 0.78;
          ctx.font = '700 11px Manrope, system-ui, sans-serif';
          ctx.fillStyle = ink;
          ctx.fillText(`#${p.tag}`, px, py - 16);
        }

        // Moons (notes) orbiting this planet
        for (let mIdx = 0; mIdx < p.moons.length; mIdx++) {
          const m = p.moons[mIdx];
          const mang = m.moonAngle + t * (0.28 + (mIdx % 3) * 0.05);
          const mx = px + Math.cos(mang) * m.moonRadius;
          const my = py + Math.sin(mang) * m.moonRadius;

          const match =
            !q ||
            m.note.title.toLowerCase().includes(q) ||
            m.note.tags.some((tg) => tg.toLowerCase().includes(q));
          const isActive = m.note.id === activeNoteId;
          const isHover = m.note.id === hoveredId;

          // Tether
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(mx, my);
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = match ? 0.25 : 0.06;
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.globalAlpha = match ? 1 : 0.2;
          if (isActive || isHover) {
            ctx.beginPath();
            ctx.arc(mx, my, m.size + 6, 0, Math.PI * 2);
            ctx.fillStyle = accent;
            ctx.globalAlpha = 0.28;
            ctx.fill();
            ctx.globalAlpha = match ? 1 : 0.2;
          }

          ctx.beginPath();
          ctx.arc(mx, my, m.size, 0, Math.PI * 2);
          ctx.fillStyle = isActive ? accent : surface;
          ctx.fill();
          ctx.lineWidth = isActive || isHover ? 2.2 : 1.4;
          ctx.strokeStyle = p.color;
          ctx.stroke();

          // LOD: show labels cleanly when zoomed in, hovered, active, or small note count
          const showLabel =
            isActive || isHover || (match && (notes.length <= 16 || zoom >= 0.92));
          if (showLabel) {
            ctx.font = '600 11px Manrope, system-ui, sans-serif';
            ctx.fillStyle = ink;
            const label =
              m.note.title.length > 22 ? m.note.title.slice(0, 20) + '…' : m.note.title;
            ctx.fillText(`${m.note.icon} ${label}`, mx, my + m.size + 13);
          }

          hitNodes.push({
            x: mx,
            y: my,
            r: m.size + 6,
            noteId: m.note.id,
            title: m.note.title,
          });
        }
      }

      ctx.restore();
    };

    const tick = () => {
      t += 0.014;
      draw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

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

    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      const rect = canvas.getBoundingClientRect();
      lastX = e.clientX - rect.left;
      lastY = e.clientY - rect.top;
      moved = false;
      panning = true;
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const dx = sx - lastX;
      const dy = sy - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;

      if (panning) {
        camX += dx / zoom;
        camY += dy / zoom;
      } else {
        const h = hitTest(sx, sy);
        hoveredId = h?.noteId ?? '';
        setHoveredLabel(h ? h.title : null);
        canvas.style.cursor = h ? 'pointer' : 'grab';
      }
      lastX = sx;
      lastY = sy;
    };

    const onUp = (e: PointerEvent) => {
      if (!moved) {
        const rect = canvas.getBoundingClientRect();
        const h = hitTest(e.clientX - rect.left, e.clientY - rect.top);
        if (h) onSelectNote(h.noteId);
      }
      panning = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {}
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom = Math.max(0.32, Math.min(2.6, zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
    };

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [planets, activeNoteId, theme, filter, profileName, notes.length, onSelectNote]);

  return (
    <div
      className="note-sheet"
      style={{ height: 'calc(100dvh - 120px)', display: 'flex', flexDirection: 'column' }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '14px 20px',
          borderBottom: '1px solid var(--border-soft)',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Orbit size={20} style={{ color: 'var(--accent)' }} />
          <div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700, lineHeight: 1.1 }}>
              Солнечная система знаний
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              {hoveredLabel
                ? `Открыть заметку: «${hoveredLabel}»`
                : `Планеты — #теги (${planets.length}), спутники — заметки (${notes.length}). Крути масштаб или перетаскивай.`}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '0 10px',
              height: 36,
              borderRadius: 12,
              border: '1px solid var(--border-soft)',
              background: 'var(--surface-primary)',
            }}
          >
            <Search size={14} style={{ color: 'var(--ink-muted)' }} />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Найти планету / заметку…"
              style={{ border: 0, background: 'transparent', outline: 'none', fontSize: 13, width: 170 }}
            />
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setResetTick((v) => v + 1)}
            title="Сбросить центр орбит"
          >
            <RotateCcw size={14} />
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
