import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Menu, Minus, Orbit, Pause, Play, Plus, RotateCcw, Search, X } from 'lucide-react';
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
  onOpenSidebar?: () => void;
}

interface OrbitMoon {
  note: NotePage;
  title: string;
  moonRadius: number;
  moonAngle: number;
  size: number;
}

interface OrbitPlanet {
  id: string;
  label: string;
  count: number;
  radius: number;
  /** радиус планеты вместе с кольцами спутников */
  extent: number;
  orbitRadius: number;
  baseAngle: number;
  speed: number;
  color: string;
  todoDoneRatio: number;
  moons: OrbitMoon[];
}

/* Палитра ночного неба: одинаковая для всех тем, оттенок фона подмешивается из акцента темы. */
const SKY_TEXT = '#EEF1F8';
const SKY_MUTED = '#9AA4BC';
const SKY_LABEL_BG = 'rgba(10, 14, 28, 0.72)';

function hexToRgb(color: string): [number, number, number] {
  const m = color.trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return [194, 87, 54];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(color: string, alpha: number): string {
  if (color.startsWith('hsl(')) return color.replace('hsl(', 'hsla(').replace(')', `, ${alpha})`);
  const [r, g, b] = hexToRgb(color);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Стабильный цвет папки по её имени: один и тот же в любой теме и после перезапуска. */
export function folderColor(name: string): string {
  const hue = hashString(name.trim().toLowerCase()) % 360;
  return `hsl(${hue}, 68%, 64%)`;
}

/** Детерминированный «шум» для звёзд, чтобы небо не прыгало между перерисовками. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Star {
  x: number;
  y: number;
  r: number;
  a: number;
  depth: number;
  tw: number;
}

const STARS: Star[] = (() => {
  const rnd = mulberry32(0xa7e110);
  return Array.from({ length: 260 }, () => ({
    x: rnd(),
    y: rnd(),
    r: 0.35 + rnd() * rnd() * 1.6,
    a: 0.25 + rnd() * 0.7,
    depth: 0.02 + rnd() * 0.08,
    tw: rnd() * Math.PI * 2,
  }));
})();

interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const overlaps = (a: Box, b: Box) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;

export const SolarSystemView: React.FC<SolarSystemViewProps> = ({
  notes,
  activeNoteId,
  theme,
  locale,
  profileName,
  onSelectNote,
  onOpenSidebar,
}) => {
  const s = useStrings(locale);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const zoomActionRef = useRef<((factor: number) => void) | null>(null);
  const centerActionRef = useRef<(() => void) | null>(null);

  const [filter, setFilter] = useState('');
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [animateOrbits, setAnimateOrbits] = useState(false);

  const visibleNotes = useMemo(() => notes.filter((n) => !n.trashed), [notes]);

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
      const key = n.folder?.trim() || n.tags[0]?.trim() || s.orbitInbox;
      const list = clusterMap.get(key) ?? [];
      list.push(n);
      clusterMap.set(key, list);
    }

    const clusters = Array.from(clusterMap.entries()).sort((a, b) => b[1].length - a[1].length);

    // Орбиты раскладываются по реальному «размаху» планеты со спутниками,
    // чтобы соседние системы не налезали друг на друга.
    let prevOuter = 54; // радиус «солнца» с подписью
    return clusters.map(([groupLabel, group], idx) => {
      const count = group.length;
      const radius = Math.min(30, 9 + 4 * Math.sqrt(count));
      const perRing = 7;
      const rings = Math.max(1, Math.ceil(count / perRing));
      const firstRing = radius + 20;
      const ringGap = 24;
      const extent = firstRing + (rings - 1) * ringGap + 12;
      const orbitRadius = prevOuter + extent + 14;
      prevOuter = orbitRadius + extent;

      let todos = 0;
      let doneTodos = 0;
      const moons: OrbitMoon[] = group.map((note, mIdx) => {
        for (const b of note.blocks) {
          if (b.type === 'todo') {
            todos++;
            if (b.checked) doneTodos++;
          }
        }
        const ring = Math.floor(mIdx / perRing);
        const inRing = Math.min(perRing, count - ring * perRing);
        return {
          note,
          title: getNoteDisplayTitle(note, locale),
          moonRadius: firstRing + ring * ringGap,
          moonAngle: ((mIdx % perRing) / inRing) * Math.PI * 2 + 0.3 + ring * 0.45,
          size: Math.min(9, 5 + Math.floor(note.blocks.length / 4)),
        };
      });

      return {
        id: `planet_${groupLabel}`,
        label: groupLabel,
        count,
        radius,
        extent,
        orbitRadius,
        baseAngle: ((idx * 137.5) % 360) * (Math.PI / 180),
        speed: 0.045 / Math.sqrt(idx + 1),
        color: folderColor(groupLabel),
        todoDoneRatio: todos > 0 ? doneTodos / todos : 0,
        moons,
      };
    });
  }, [visibleNotes, locale, s.orbitInbox]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Край системы — дальняя точка самой внешней планеты вместе со спутниками и подписью.
    const outer =
      planets.length > 0 ? Math.max(...planets.map((p) => p.orbitRadius + p.extent)) + 22 : 200;
    const fitZoom = () => {
      const rect = canvas.getBoundingClientRect();
      const half = Math.max(110, Math.min(rect.width, rect.height) / 2 - 16);
      return Math.max(0.3, Math.min(1.1, half / outer));
    };

    let camX = 0;
    let camY = 0;
    let zoom = fitZoom();
    let time = 0;
    let raf = 0;
    let hoveredId = '';
    let hitNodes: { x: number; y: number; r: number; noteId: string; title: string }[] = [];

    const pointers = new Map<number, { x: number; y: number }>();
    let prevSingle: { x: number; y: number } | null = null;
    let prevPinch: { midX: number; midY: number; dist: number } | null = null;
    let movedSinceDown = false;

    const accent = theme.cssVars['--accent'];
    const [ar, ag, ab] = hexToRgb(accent);
    const skyTop = `rgb(${Math.round(8 + ar * 0.06)}, ${Math.round(11 + ag * 0.06)}, ${Math.round(24 + ab * 0.08)})`;
    const skyBottom = `rgb(${Math.round(3 + ar * 0.03)}, ${Math.round(5 + ag * 0.03)}, ${Math.round(14 + ab * 0.05)})`;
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

      const W = rect.width;
      const H = rect.height;
      const toScreen = (wx: number, wy: number) => ({
        x: W / 2 + (wx + camX) * zoom,
        y: H / 2 + (wy + camY) * zoom,
      });

      hitNodes = [];
      const moonPos = new Map<string, { x: number; y: number }>();

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // ---- Звёздное небо (экранные координаты, лёгкий параллакс) ----
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, skyTop);
      sky.addColorStop(1, skyBottom);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      const nebula = ctx.createRadialGradient(W * 0.72, H * 0.28, 10, W * 0.72, H * 0.28, Math.max(W, H) * 0.7);
      nebula.addColorStop(0, rgba(accent, 0.16));
      nebula.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = nebula;
      ctx.fillRect(0, 0, W, H);

      for (const st of STARS) {
        const sx = (((st.x * W + camX * zoom * st.depth) % W) + W) % W;
        const sy = (((st.y * H + camY * zoom * st.depth) % H) + H) % H;
        const tw = animateOrbits ? 0.75 + 0.25 * Math.sin(time * 3 + st.tw) : 1;
        ctx.globalAlpha = st.a * tw;
        ctx.beginPath();
        ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // ---- Мир ----
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(camX, camY);

      for (const p of planets) {
        ctx.beginPath();
        ctx.arc(0, 0, p.orbitRadius, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(p.color, 0.22);
        ctx.lineWidth = 1 / zoom;
        ctx.setLineDash([4 / zoom, 7 / zoom]);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Солнце
      const sunGlow = ctx.createRadialGradient(0, 0, 6, 0, 0, 58);
      sunGlow.addColorStop(0, rgba(accent, 0.55));
      sunGlow.addColorStop(0.55, rgba(accent, 0.16));
      sunGlow.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(0, 0, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();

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

      for (const link of semanticLinks) {
        const a = moonPos.get(link.aId);
        const b = moonPos.get(link.bId);
        if (!a || !b) continue;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = rgba(accent, 0.14 + link.sim * 0.3);
        ctx.lineWidth = 1 / zoom;
        ctx.stroke();
      }

      type LabelReq = {
        text: string;
        wx: number;
        wy: number;
        /** экранный радиус тела, вокруг которого ставим подпись */
        bodyR: number;
        dir: number;
        priority: number;
        bold: boolean;
        color: string;
        dim: boolean;
      };
      const labels: LabelReq[] = [];
      const obstacles: Box[] = [];
      const addBodyObstacle = (wx: number, wy: number, r: number) => {
        const c = toScreen(wx, wy);
        const sr = r * zoom + 2;
        obstacles.push({ x1: c.x - sr, y1: c.y - sr, x2: c.x + sr, y2: c.y + sr });
      };
      addBodyObstacle(0, 0, 22);

      labels.push({
        text: profileName || 'Atelion',
        wx: 0,
        wy: 0,
        bodyR: 22,
        dir: Math.PI / 2,
        priority: 100,
        bold: true,
        color: SKY_TEXT,
        dim: false,
      });

      for (const { p, px, py, moonCoords } of planetPos) {
        const planetMatch = !q || p.label.toLowerCase().includes(q);
        const anyMoonMatch = moonCoords.some(
          ({ m }) => m.title.toLowerCase().includes(q) || m.note.tags.some((t) => t.toLowerCase().includes(q))
        );
        const planetDim = Boolean(q) && !planetMatch && !anyMoonMatch;

        ctx.globalAlpha = planetDim ? 0.3 : 1;
        // Ореол планеты
        const glow = ctx.createRadialGradient(px, py, p.radius * 0.6, px, py, p.radius * 2.2);
        glow.addColorStop(0, rgba(p.color, 0.35));
        glow.addColorStop(1, rgba(p.color, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(px, py, p.radius * 2.2, 0, Math.PI * 2);
        ctx.fill();

        const body = ctx.createRadialGradient(
          px - p.radius * 0.35,
          py - p.radius * 0.35,
          p.radius * 0.1,
          px,
          py,
          p.radius
        );
        body.addColorStop(0, '#ffffff');
        body.addColorStop(0.18, p.color);
        body.addColorStop(1, rgba(p.color, 0.75));
        ctx.beginPath();
        ctx.arc(px, py, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = body;
        ctx.fill();

        if (p.todoDoneRatio > 0) {
          ctx.beginPath();
          ctx.arc(px, py, p.radius + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.todoDoneRatio);
          ctx.strokeStyle = accent;
          ctx.lineWidth = 2.2 / zoom;
          ctx.stroke();
        }
        addBodyObstacle(px, py, p.radius + 4);
        ctx.globalAlpha = 1;

        labels.push({
          text: `${p.label} · ${p.count}`,
          wx: px,
          wy: py,
          // подпись планеты — за кольцом её спутников
          bodyR: p.extent - 6,
          dir: Math.atan2(py, px) || -Math.PI / 2,
          priority: 50 + p.count,
          bold: true,
          color: SKY_TEXT,
          dim: planetDim,
        });

        for (const { m, mx, my, mang } of moonCoords) {
          const match =
            !q || m.title.toLowerCase().includes(q) || m.note.tags.some((tg) => tg.toLowerCase().includes(q));
          const isActive = m.note.id === activeNoteId;
          const isHover = m.note.id === hoveredId;

          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(mx, my);
          ctx.strokeStyle = rgba(p.color, match ? 0.28 : 0.08);
          ctx.lineWidth = 1 / zoom;
          ctx.stroke();

          ctx.globalAlpha = match ? 1 : 0.25;
          if (isActive || isHover) {
            ctx.beginPath();
            ctx.arc(mx, my, m.size + 6, 0, Math.PI * 2);
            ctx.fillStyle = rgba(accent, 0.3);
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(mx, my, m.size, 0, Math.PI * 2);
          ctx.fillStyle = isActive ? accent : '#1b2236';
          ctx.fill();
          ctx.lineWidth = (isActive || isHover ? 2.4 : 1.6) / zoom;
          ctx.strokeStyle = p.color;
          ctx.stroke();
          ctx.globalAlpha = 1;
          addBodyObstacle(mx, my, m.size + 2);

          const short = m.title.length > 22 ? `${m.title.slice(0, 20)}…` : m.title;
          labels.push({
            text: `${m.note.icon} ${short}`,
            wx: mx,
            wy: my,
            bodyR: m.size + 2,
            dir: mang,
            priority: isActive || isHover ? 90 : match && q ? 40 : 10,
            bold: false,
            color: match ? SKY_TEXT : SKY_MUTED,
            dim: !match,
          });

          hitNodes.push({ x: mx, y: my, r: Math.max(18 / zoom, m.size + 8), noteId: m.note.id, title: m.title });
        }
      }
      ctx.restore();

      // ---- Подписи: экранные координаты, без наложений ----
      const placed: Box[] = [];
      // Плавающая панель поверх карты — тоже препятствие для подписей.
      const panel = canvas.parentElement?.querySelector('.orbit-panel')?.getBoundingClientRect();
      if (panel) {
        placed.push({
          x1: panel.left - rect.left - 4,
          y1: panel.top - rect.top - 4,
          x2: panel.right - rect.left + 4,
          y2: panel.bottom - rect.top + 4,
        });
      }
      labels.sort((a, b) => b.priority - a.priority);
      // Имена спутников показываем всегда, когда для них есть место (коллизии решают сами).
      const showMoonLabels = zoom >= 0.3;
      for (const l of labels) {
        const important = l.priority >= 90 || l.bold;
        if (!important && (!showMoonLabels || l.dim)) continue;
        ctx.font = l.bold ? '700 12.5px Manrope, system-ui, sans-serif' : '600 11.5px Manrope, system-ui, sans-serif';
        const w = ctx.measureText(l.text).width + 12;
        const h = l.bold ? 20 : 18;
        const c = toScreen(l.wx, l.wy);
        const gap = l.bodyR * zoom + 6;
        // Кандидаты: наружу по радиусу, затем снизу/сверху/справа/слева.
        const dirs = [l.dir, Math.PI / 2, -Math.PI / 2, 0, Math.PI, l.dir + 0.6, l.dir - 0.6];
        // Важные подписи (планеты, солнце, активная заметка) пробуют и дальние позиции.
        const distances = important ? [0, 10, 24] : [0];
        let chosen: Box | null = null;
        outer: for (const extra of distances) {
          for (const d of dirs) {
            const ox = Math.cos(d);
            const oy = Math.sin(d);
            const cx = c.x + ox * (gap + extra + (w / 2) * Math.abs(ox));
            const cy = c.y + oy * (gap + extra + (h / 2) * Math.abs(oy));
            const box = { x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2 };
            if (box.x1 < 4 || box.x2 > W - 4 || box.y1 < 4 || box.y2 > H - 4) continue;
            if (placed.some((b) => overlaps(b, box))) continue;
            if (obstacles.some((b) => overlaps(b, box))) continue;
            chosen = box;
            break outer;
          }
        }
        if (!chosen) continue;
        placed.push(chosen);
        ctx.globalAlpha = l.dim ? 0.55 : 1;
        ctx.fillStyle = SKY_LABEL_BG;
        ctx.beginPath();
        ctx.roundRect(chosen.x1, chosen.y1, w, h, 7);
        ctx.fill();
        ctx.fillStyle = l.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(l.text, (chosen.x1 + chosen.x2) / 2, (chosen.y1 + chosen.y2) / 2 + 0.5);
        ctx.globalAlpha = 1;
      }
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
      const before = toWorld(sx, sy);
      zoom = Math.max(0.3, Math.min(2.6, zoom * factor));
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
      zoom = fitZoom();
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
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, pt);

      if (pointers.size === 2) {
        const cur = getTwoPointers();
        if (prevPinch) {
          camX += (cur.midX - prevPinch.midX) / zoom;
          camY += (cur.midY - prevPinch.midY) / zoom;
          zoomAtScreenPoint(cur.dist / prevPinch.dist, cur.midX, cur.midY);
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
        prevSingle = Array.from(pointers.values())[0];
        prevPinch = null;
        movedSinceDown = true;
      } else {
        prevSingle = null;
        prevPinch = null;
      }
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      zoomAtScreenPoint(e.deltaY > 0 ? 0.9 : 1.1, e.clientX - rect.left, e.clientY - rect.top);
    };

    let sized = false;
    const ro = new ResizeObserver(() => {
      // Первый реальный размер холста: вписываем всю систему в экран.
      if (!sized && canvas.getBoundingClientRect().width > 0) {
        sized = true;
        zoom = fitZoom();
      }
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
  }, [planets, semanticLinks, activeNoteId, theme, filter, profileName, visibleNotes.length, animateOrbits, onSelectNote]);

  return (
    <div className="orbit-stage">
      <canvas ref={canvasRef} className="orbit-canvas" />

      <div className="orbit-panel">
        <div className="orbit-panel-row">
          {onOpenSidebar && (
            <button
              type="button"
              className="orbit-btn mobile-only"
              onClick={onOpenSidebar}
              aria-label={s.orbitMenu}
            >
              <Menu size={16} />
            </button>
          )}
          <Orbit size={18} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="orbit-title">{s.orbitTitle}</div>
            <div className="orbit-hint">{hoveredLabel || s.orbitHint}</div>
          </div>
        </div>

        <div className="orbit-panel-row">
          <div className="orbit-search">
            <Search size={13} />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={s.orbitSearch}
              aria-label={s.orbitSearch}
            />
            {filter && (
              <button type="button" onClick={() => setFilter('')} aria-label={s.orbitClearSearch}>
                <X size={12} />
              </button>
            )}
          </div>
          <button type="button" className="orbit-btn" onClick={() => zoomActionRef.current?.(1.22)} aria-label={s.orbitZoomIn} title={s.orbitZoomIn}>
            <Plus size={15} />
          </button>
          <button type="button" className="orbit-btn" onClick={() => zoomActionRef.current?.(0.82)} aria-label={s.orbitZoomOut} title={s.orbitZoomOut}>
            <Minus size={15} />
          </button>
          <button
            type="button"
            className={`orbit-btn ${animateOrbits ? 'active' : ''}`}
            onClick={() => setAnimateOrbits((a) => !a)}
            aria-pressed={animateOrbits}
            aria-label={s.orbitPlay}
            title={s.orbitPlay}
          >
            {animateOrbits ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button type="button" className="orbit-btn" onClick={() => centerActionRef.current?.()} aria-label={s.orbitReset} title={s.orbitReset}>
            <RotateCcw size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
