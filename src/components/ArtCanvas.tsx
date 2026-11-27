import React, { useEffect, useRef } from 'react';
import type { ThemeId } from '../types';

interface ArtCanvasProps {
  themeId: ThemeId;
  variant: 'backdrop' | 'cover' | 'thumb';
  className?: string;
}

function seededRand(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function drawPicasso(ctx: CanvasRenderingContext2D, w: number, h: number, isBackdrop: boolean) {
  const rand = seededRand(42);
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#F7F0E4');
  bg.addColorStop(0.55, '#EFE3CF');
  bg.addColorStop(1, '#E7D4BA');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalAlpha = isBackdrop ? 0.38 : 0.92;

  // Cubist intersecting planes
  const shapes: Array<{ pts: [number, number][]; fill: string; alpha: number }> = [
    {
      pts: [
        [0.05, 0.08],
        [0.42, 0.02],
        [0.32, 0.72],
        [0.02, 0.58],
      ],
      fill: '#D8B178',
      alpha: 0.45,
    },
    {
      pts: [
        [0.24, 0.14],
        [0.64, 0.05],
        [0.54, 0.92],
        [0.18, 0.84],
      ],
      fill: '#C65D3B',
      alpha: 0.34,
    },
    {
      pts: [
        [0.55, 0.04],
        [0.98, 0.15],
        [0.88, 0.95],
        [0.44, 0.78],
      ],
      fill: '#2E547D',
      alpha: 0.38,
    },
    {
      pts: [
        [0.68, 0.25],
        [0.96, 0.08],
        [0.99, 0.68],
        [0.64, 0.62],
      ],
      fill: '#E5B254',
      alpha: 0.46,
    },
    {
      pts: [
        [0.1, 0.6],
        [0.52, 0.46],
        [0.46, 0.98],
        [0.04, 0.95],
      ],
      fill: '#5E7C6D',
      alpha: 0.3,
    },
  ];

  for (const sh of shapes) {
    ctx.beginPath();
    sh.pts.forEach(([px, py], i) => {
      const x = px * w;
      const y = py * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = sh.fill;
    ctx.globalAlpha = (isBackdrop ? 0.35 : 0.88) * sh.alpha * 1.4;
    ctx.fill();
  }

  // Soft cubist sun / guitar sound hole
  const cx = w * 0.74;
  const cy = h * 0.42;
  const r = Math.min(w, h) * 0.22;
  ctx.globalAlpha = isBackdrop ? 0.22 : 0.78;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#E8BE67';
  ctx.fill();

  // Overlapping crescent in cobalt
  ctx.beginPath();
  ctx.arc(cx - r * 0.35, cy + r * 0.15, r * 0.72, Math.PI * 0.2, Math.PI * 1.45);
  ctx.fillStyle = '#2B4C70';
  ctx.fill();

  // Cubist guitar strings & continuous Picasso line-art profile
  ctx.globalAlpha = isBackdrop ? 0.28 : 0.76;
  ctx.strokeStyle = '#2A1F1A';
  ctx.lineWidth = Math.max(1.4, Math.min(w, h) * 0.008);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Continuous line profile on right/center
  const lx = w * 0.46;
  const ly = h * 0.18;
  const scale = Math.min(w, h) * 0.58;
  ctx.beginPath();
  ctx.moveTo(lx, ly);
  ctx.bezierCurveTo(lx + scale * 0.35, ly - scale * 0.06, lx + scale * 0.42, ly + scale * 0.3, lx + scale * 0.22, ly + scale * 0.44);
  ctx.lineTo(lx + scale * 0.34, ly + scale * 0.62);
  ctx.lineTo(lx + scale * 0.18, ly + scale * 0.68);
  ctx.bezierCurveTo(lx + scale * 0.24, ly + scale * 0.88, lx + scale * 0.02, ly + scale * 1.02, lx - scale * 0.16, ly + scale * 0.82);
  ctx.bezierCurveTo(lx - scale * 0.3, ly + scale * 0.62, lx - scale * 0.25, ly + scale * 0.18, lx, ly);
  ctx.stroke();

  // Eye stroke
  ctx.beginPath();
  ctx.ellipse(lx + scale * 0.08, ly + scale * 0.38, scale * 0.08, scale * 0.045, -0.1, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(lx + scale * 0.09, ly + scale * 0.38, scale * 0.022, 0, Math.PI * 2);
  ctx.fillStyle = '#2A1F1A';
  ctx.fill();

  // Fine cubist construction lines
  ctx.globalAlpha = isBackdrop ? 0.12 : 0.26;
  ctx.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(rand() * w, rand() * h);
    ctx.lineTo(rand() * w, rand() * h);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPastoral(ctx: CanvasRenderingContext2D, w: number, h: number, isBackdrop: boolean) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#DFCEB4');
  sky.addColorStop(0.42, '#F7DFBA');
  sky.addColorStop(0.75, '#F6ECD8');
  sky.addColorStop(1, '#DCE2CF');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalAlpha = isBackdrop ? 0.45 : 0.95;

  // Warm sun glow
  const sx = w * 0.72;
  const sy = h * 0.3;
  const sunR = Math.min(w, h) * 0.22;
  const halo = ctx.createRadialGradient(sx, sy, sunR * 0.1, sx, sy, sunR * 2.2);
  halo.addColorStop(0, 'rgba(255, 245, 214, 0.95)');
  halo.addColorStop(0.35, 'rgba(246, 200, 130, 0.45)');
  halo.addColorStop(1, 'rgba(246, 200, 130, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  ctx.beginPath();
  ctx.arc(sx, sy, sunR * 0.36, 0, Math.PI * 2);
  ctx.fillStyle = '#FFF5DB';
  ctx.fill();

  // Atmospheric rolling hills
  const hills = [
    { y: 0.56, amp: 0.08, freq: 2.2, phase: 0.4, color: '#BAC5A6' },
    { y: 0.65, amp: 0.09, freq: 1.8, phase: 1.9, color: '#9DAE89' },
    { y: 0.75, amp: 0.07, freq: 2.5, phase: 3.1, color: '#7A9269' },
    { y: 0.86, amp: 0.06, freq: 2.1, phase: 0.9, color: '#58714B' },
  ];

  hills.forEach((hill) => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += Math.max(4, w / 80)) {
      const t = x / w;
      const y =
        h *
        (hill.y +
          Math.sin(t * Math.PI * hill.freq + hill.phase) * hill.amp +
          Math.cos(t * Math.PI * 1.1 + hill.phase) * hill.amp * 0.4);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = hill.color;
    ctx.fill();
  });

  // Slender Tuscan cypress silhouettes
  const cypresses = [
    { x: 0.18, y: 0.78, s: 1.0 },
    { x: 0.22, y: 0.81, s: 0.78 },
    { x: 0.83, y: 0.72, s: 0.85 },
    { x: 0.86, y: 0.75, s: 0.65 },
  ];
  ctx.fillStyle = '#3B5133';
  for (const c of cypresses) {
    const cx = c.x * w;
    const cy = c.y * h;
    const ch = Math.min(w, h) * 0.24 * c.s;
    const cw = ch * 0.19;
    ctx.beginPath();
    ctx.moveTo(cx, cy - ch);
    ctx.bezierCurveTo(cx + cw, cy - ch * 0.55, cx + cw * 1.15, cy - ch * 0.1, cx, cy);
    ctx.bezierCurveTo(cx - cw * 1.15, cy - ch * 0.1, cx - cw, cy - ch * 0.55, cx, cy - ch);
    ctx.fill();
  }
  ctx.restore();
}

function drawStarry(ctx: CanvasRenderingContext2D, w: number, h: number, isBackdrop: boolean) {
  const rand = seededRand(1889);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#091124');
  bg.addColorStop(0.55, '#132752');
  bg.addColorStop(1, '#1C396C');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalAlpha = isBackdrop ? 0.52 : 0.96;

  // Flowing Van Gogh brush strokes along curl-like wave field
  const strokeCount = isBackdrop ? 260 : 210;
  const strokeColors = ['#1F427D', '#2D599B', '#4B7EC2', '#82AEE3', '#355A94'];
  ctx.lineCap = 'round';
  for (let i = 0; i < strokeCount; i++) {
    const x = rand() * w;
    const y = rand() * h * 0.78;
    const angle =
      Math.sin((x / w) * Math.PI * 3.0 + (y / h) * 2.2) * 0.9 +
      Math.cos((y / h) * Math.PI * 4.0) * 0.5;
    const len = (10 + rand() * 18) * (Math.min(w, h) / 400 + 0.5);
    ctx.strokeStyle = strokeColors[i % strokeColors.length];
    ctx.globalAlpha = (isBackdrop ? 0.28 : 0.65) * (0.4 + rand() * 0.6);
    ctx.lineWidth = Math.max(1.5, len * 0.22);
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(angle) * len * 0.5, y - Math.sin(angle) * len * 0.5);
    ctx.quadraticCurveTo(
      x + Math.sin(angle) * 3,
      y - Math.cos(angle) * 3,
      x + Math.cos(angle) * len * 0.5,
      y + Math.sin(angle) * len * 0.5
    );
    ctx.stroke();
  }

  // Luminous stars & crescent moon
  const stars = [
    { x: 0.22, y: 0.26, r: 0.045 },
    { x: 0.48, y: 0.18, r: 0.036 },
    { x: 0.66, y: 0.34, r: 0.03 },
    { x: 0.34, y: 0.44, r: 0.024 },
  ];

  for (const st of stars) {
    const sx = st.x * w;
    const sy = st.y * h;
    const sr = Math.min(w, h) * st.r;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr * 2.8);
    g.addColorStop(0, 'rgba(255, 240, 172, 0.95)');
    g.addColorStop(0.45, 'rgba(241, 198, 91, 0.35)');
    g.addColorStop(1, 'rgba(241, 198, 91, 0)');
    ctx.globalAlpha = isBackdrop ? 0.6 : 0.95;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(sx, sy, sr * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = '#FFF5C4';
    ctx.fill();
  }

  // Crescent moon top right
  const mx = w * 0.84;
  const my = h * 0.24;
  const mr = Math.min(w, h) * 0.085;
  const mg = ctx.createRadialGradient(mx, my, mr * 0.2, mx, my, mr * 2.4);
  mg.addColorStop(0, 'rgba(255, 224, 128, 0.55)');
  mg.addColorStop(1, 'rgba(255, 224, 128, 0)');
  ctx.fillStyle = mg;
  ctx.beginPath();
  ctx.arc(mx, my, mr * 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = isBackdrop ? 0.72 : 0.98;
  ctx.fillStyle = '#F7D26A';
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#132752';
  ctx.beginPath();
  ctx.arc(mx - mr * 0.38, my - mr * 0.14, mr * 0.86, 0, Math.PI * 2);
  ctx.fill();

  // Rolling indigo hills & dark flame cypress
  ctx.globalAlpha = isBackdrop ? 0.65 : 0.98;
  ctx.fillStyle = '#0B1630';
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += Math.max(4, w / 60)) {
    const t = x / w;
    ctx.lineTo(x, h * (0.78 + Math.sin(t * Math.PI * 2.4) * 0.06));
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // Cypress silhouette
  ctx.fillStyle = '#070D1C';
  const cx = w * 0.14;
  ctx.beginPath();
  ctx.moveTo(cx, h);
  ctx.bezierCurveTo(cx - w * 0.04, h * 0.7, cx - w * 0.01, h * 0.4, cx + w * 0.02, h * 0.26);
  ctx.bezierCurveTo(cx + w * 0.05, h * 0.42, cx + w * 0.06, h * 0.72, cx + w * 0.04, h);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawUkiyoe(ctx: CanvasRenderingContext2D, w: number, h: number, isBackdrop: boolean) {
  const rand = seededRand(77);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#E8DFD2');
  bg.addColorStop(0.45, '#F3E5D5');
  bg.addColorStop(0.75, '#E9C5B1');
  bg.addColorStop(1, '#CFD8DE');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalAlpha = isBackdrop ? 0.42 : 0.94;

  // Vermilion sun seal
  const sunX = w * 0.28;
  const sunY = h * 0.28;
  const sunR = Math.min(w, h) * 0.11;
  ctx.fillStyle = '#C95446';
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.fill();

  // Mt Fuji silhouette
  const fx = w * 0.62;
  const fy = h * 0.72;
  const fw = w * 0.54;
  const fh = h * 0.48;
  ctx.fillStyle = '#4B677C';
  ctx.beginPath();
  ctx.moveTo(fx - fw * 0.55, fy);
  ctx.quadraticCurveTo(fx - fw * 0.16, fy - fh * 0.5, fx - fw * 0.07, fy - fh);
  ctx.lineTo(fx + fw * 0.07, fy - fh);
  ctx.quadraticCurveTo(fx + fw * 0.16, fy - fh * 0.5, fx + fw * 0.55, fy);
  ctx.closePath();
  ctx.fill();

  // Snow cap
  ctx.fillStyle = '#FAF6EF';
  ctx.beginPath();
  ctx.moveTo(fx - fw * 0.07, fy - fh);
  ctx.lineTo(fx + fw * 0.07, fy - fh);
  ctx.lineTo(fx + fw * 0.16, fy - fh * 0.68);
  ctx.lineTo(fx + fw * 0.08, fy - fh * 0.74);
  ctx.lineTo(fx, fy - fh * 0.64);
  ctx.lineTo(fx - fw * 0.09, fy - fh * 0.74);
  ctx.lineTo(fx - fw * 0.16, fy - fh * 0.68);
  ctx.closePath();
  ctx.fill();

  // Mist band
  const mist = ctx.createLinearGradient(0, fy - fh * 0.25, 0, fy + h * 0.08);
  mist.addColorStop(0, 'rgba(245, 237, 226, 0)');
  mist.addColorStop(0.5, 'rgba(245, 237, 226, 0.75)');
  mist.addColorStop(1, 'rgba(245, 237, 226, 0)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, fy - fh * 0.25, w, fh * 0.4);

  // Calm lake & ripples
  ctx.fillStyle = '#6D889B';
  ctx.fillRect(0, fy, w, h - fy);
  ctx.strokeStyle = 'rgba(255, 250, 242, 0.45)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 16; i++) {
    const ry = fy + (h - fy) * (0.12 + rand() * 0.78);
    const rx = rand() * w * 0.85;
    const rw = 24 + rand() * 70;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx + rw, ry);
    ctx.stroke();
  }

  // Drifting sakura petals
  ctx.fillStyle = '#E8A4A0';
  for (let i = 0; i < 18; i++) {
    const px = rand() * w;
    const py = rand() * h * 0.8;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rand() * Math.PI);
    ctx.beginPath();
    ctx.ellipse(0, 0, 4.5, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawMatisse(ctx: CanvasRenderingContext2D, w: number, h: number, isBackdrop: boolean) {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#FBF5EC');
  bg.addColorStop(1, '#F3E9D8');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalAlpha = isBackdrop ? 0.34 : 0.9;

  // Soft cobalt arch
  ctx.fillStyle = '#386CB0';
  ctx.beginPath();
  ctx.ellipse(w * 0.82, h * 0.65, w * 0.19, h * 0.55, -0.18, 0, Math.PI * 2);
  ctx.fill();

  // Warm coral paper cutout
  ctx.fillStyle = '#DF6D51';
  ctx.beginPath();
  ctx.ellipse(w * 0.16, h * 0.32, w * 0.15, h * 0.38, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Botanical leaf cutout
  const drawLeaf = (cx: number, cy: number, s: number, rot: number, col: string) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, -s);
    for (let i = 0; i < 5; i++) {
      const y = -s + (i / 5) * s * 1.8;
      ctx.quadraticCurveTo(s * 0.55, y, s * 0.15, y + s * 0.25);
    }
    ctx.lineTo(0, s);
    for (let i = 4; i >= 0; i--) {
      const y = -s + (i / 5) * s * 1.8;
      ctx.quadraticCurveTo(-s * 0.55, y, -s * 0.15, y + s * 0.25);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const leafScale = Math.min(w, h) * 0.34;
  drawLeaf(w * 0.52, h * 0.52, leafScale, -0.35, '#5E9E7B');
  drawLeaf(w * 0.72, h * 0.36, leafScale * 0.72, 0.45, '#E5B454');
  ctx.restore();
}

function drawNordic(ctx: CanvasRenderingContext2D, w: number, h: number, isBackdrop: boolean) {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0C1418');
  bg.addColorStop(0.55, '#172A31');
  bg.addColorStop(1, '#101D22');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalAlpha = isBackdrop ? 0.55 : 0.95;

  // Soft aurora ribbon
  const aur = ctx.createLinearGradient(w * 0.1, h * 0.1, w * 0.9, h * 0.45);
  aur.addColorStop(0, 'rgba(108, 196, 161, 0)');
  aur.addColorStop(0.35, 'rgba(108, 196, 161, 0.42)');
  aur.addColorStop(0.65, 'rgba(92, 166, 188, 0.35)');
  aur.addColorStop(1, 'rgba(108, 196, 161, 0)');
  ctx.fillStyle = aur;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.36);
  ctx.bezierCurveTo(w * 0.3, h * 0.1, w * 0.65, h * 0.45, w, h * 0.18);
  ctx.lineTo(w, h * 0.48);
  ctx.bezierCurveTo(w * 0.65, h * 0.6, w * 0.3, h * 0.25, 0, h * 0.52);
  ctx.closePath();
  ctx.fill();

  // Mountain ridges
  const drawRidge = (pts: [number, number][], color: string) => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    pts.forEach(([x, y]) => ctx.lineTo(x * w, y * h));
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  drawRidge(
    [
      [0, 0.65],
      [0.2, 0.44],
      [0.42, 0.62],
      [0.7, 0.38],
      [1, 0.6],
    ],
    '#1A2F36'
  );
  drawRidge(
    [
      [0, 0.72],
      [0.3, 0.56],
      [0.54, 0.74],
      [0.84, 0.5],
      [1, 0.68],
    ],
    '#112026'
  );

  // Mirror fjord water
  ctx.fillStyle = '#0D191E';
  ctx.fillRect(0, h * 0.74, w, h * 0.26);

  // Warm cabin light on the shore
  const lx = w * 0.62;
  const ly = h * 0.74;
  const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, Math.min(w, h) * 0.08);
  lg.addColorStop(0, 'rgba(245, 185, 110, 0.95)');
  lg.addColorStop(1, 'rgba(245, 185, 110, 0)');
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.arc(lx, ly, Math.min(w, h) * 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFE2B0';
  ctx.fillRect(lx - 2, ly - 3, 4, 4);

  ctx.restore();
}

export const ArtCanvas: React.FC<ArtCanvasProps> = ({ themeId, variant, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let rafId = 0;
    let resizeTimer: number | undefined;

    const paint = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, variant === 'backdrop' ? 1.25 : 2);
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      const isBackdrop = variant === 'backdrop';
      switch (themeId) {
        case 'picasso':
          drawPicasso(ctx, rect.width, rect.height, isBackdrop);
          break;
        case 'pastoral':
          drawPastoral(ctx, rect.width, rect.height, isBackdrop);
          break;
        case 'starry':
          drawStarry(ctx, rect.width, rect.height, isBackdrop);
          break;
        case 'ukiyoe':
          drawUkiyoe(ctx, rect.width, rect.height, isBackdrop);
          break;
        case 'matisse':
          drawMatisse(ctx, rect.width, rect.height, isBackdrop);
          break;
        case 'nordic':
          drawNordic(ctx, rect.width, rect.height, isBackdrop);
          break;
      }

      ctx.restore();
    };

    const schedulePaint = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(paint);
    };

    schedulePaint();

    const ro = new ResizeObserver(() => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(schedulePaint, 120);
    });
    ro.observe(canvas);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(resizeTimer);
      ro.disconnect();
    };
  }, [themeId, variant]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      aria-hidden="true"
      style={{ display: 'block', width: '100%', height: '100%' }}
    />
  );
};
