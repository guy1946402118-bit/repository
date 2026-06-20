import { useEffect, useRef, useCallback, useMemo } from 'react';
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext';

export interface RadarDimension {
  label: string;
  value: number;
  maxValue: number;
  color: string;
}

interface RadarChartProps {
  dimensions: RadarDimension[];
  width?: number;
  height?: number;
  title?: string;
  subtitle?: string;
}

const LABEL_FONT = '"Courier New", monospace';
const LABEL_SIZE = 11;
const LABEL_LINE_HEIGHT = 14;
const LABEL_MAX_WIDTH = 120;

/** 从当前主题读取颜色，生成雷达图调色板 */
function getRadarPalette() {
  const cs = getComputedStyle(document.documentElement);
  const accent = cs.getPropertyValue('--accent').trim() || '#39ff14';
  const bgPrimary = cs.getPropertyValue('--bg-primary').trim() || '#0a0a0a';

  // 判断是否为亮色主题
  const isLight = bgPrimary === '#f5f0e6' || bgPrimary.startsWith('#f5') || bgPrimary.startsWith('#fff');

  return {
    /** 主色（数据线/点/得分） */
    accent,
    /** 网格线 */
    gridLight: isLight ? 'rgba(100,80,40,0.12)' : `${accent.replace(')', ',0.04)').replace('rgb', 'rgba').replace('#', 'rgba(')}`,
    gridMedium: isLight ? 'rgba(100,80,40,0.20)' : `${accent.replace(')', ',0.08)').replace('rgb', 'rgba')}`,
    gridHeavy: isLight ? 'rgba(100,80,40,0.35)' : `${accent.replace(')', ',0.15)').replace('rgb', 'rgba')}`,
    /** 数据填充 */
    fillInner: isLight ? 'rgba(196,136,56,0.15)' : `${accent.replace(')', ',0.18)').replace('rgb', 'rgba')}`,
    fillMid: isLight ? 'rgba(196,136,56,0.08)' : `${accent.replace(')', ',0.08)').replace('rgb', 'rgba')}`,
    fillOuter: isLight ? 'rgba(196,136,56,0.02)' : `${accent.replace(')', ',0.02)').replace('rgb', 'rgba')}`,
    /** 数据描边 */
    stroke: isLight ? 'rgba(180,120,40,0.7)' : `${accent.replace(')', ',0.55)').replace('rgb', 'rgba')}`,
    glow: isLight ? 'rgba(196,136,56,0.4)' : `${accent.replace(')', ',0.6)').replace('rgb', 'rgba')}`,
    /** 标签文字 */
    labelBg: isLight ? 'rgba(44,36,22,0.6)' : 'rgba(0,0,0,0.5)',
    labelBorder: isLight ? 'rgba(196,136,56,0.3)' : `${accent.replace(')', ',0.3)').replace('rgb', 'rgba')}`,
    labelFg: isLight ? 'rgba(100,70,30,0.8)' : `${accent.replace(')', ',0.7)').replace('rgb', 'rgba')}`,
    /** 得分文字 */
    scoreFg: isLight ? '#a06828' : accent,
    scoreBg: isLight ? 'rgba(196,136,56,0.1)' : `${accent.replace(')', ',0.15)').replace('rgb', 'rgba')}`,
    scoreBorder: isLight ? 'rgba(196,136,56,0.25)' : `${accent.replace(')', ',0.3)').replace('rgb', 'rgba')}`,
    /** HUD 文字 */
    hudFg: isLight ? 'rgba(150,110,50,0.5)' : `${accent.replace(')', ',0.5)').replace('rgb', 'rgba')}`,
    hudDim: isLight ? 'rgba(150,110,50,0.3)' : `${accent.replace(')', ',0.3)').replace('rgb', 'rgba')}`,
    /** 背景渐变 */
    bgGrad0: isLight ? 'rgba(196,136,56,0.04)' : `${accent.replace(')', ',0.03)').replace('rgb', 'rgba')}`,
    bgGrad1: isLight ? 'rgba(196,136,56,0.01)' : `${accent.replace(')', ',0.01)').replace('rgb', 'rgba')}`,
    /** 背景光晕 */
    dotFill: isLight ? 'rgba(196,136,56,0.2)' : undefined, // undefined = use dimension color
    isLight,
  };
}

/** 将 #rrggbb 或 rgb(...) 转为 rgba(r,g,b,a) */
function hexToRgba(hex: string, alpha: number): string {
  if (hex.startsWith('rgba')) return hex;
  if (hex.startsWith('rgb')) {
    return hex.replace('rgb', 'rgba').replace(')', `,${alpha})`);
  }
  // #rrggbb
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function RadarChart({ dimensions, width = 500, height = 380, title, subtitle }: RadarChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef(0);
  const tickRef = useRef(0);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = Math.floor(width * dpr);
  const ch = Math.floor(height * dpr);

  const fontShort = useMemo(() => `${LABEL_SIZE}px ${LABEL_FONT}`, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const tick = tickRef.current;
    const n = dimensions.length;
    if (n < 3) return;

    const pal = getRadarPalette();

    const cx = width / 2;
    const cy = height / 2;
    const topOffset = title ? 30 : 10;
    const R = Math.min(width, height - topOffset - 25) / 2 - 10;
    const centerY = cy + topOffset / 2;

    ctx.clearRect(0, 0, cw, ch);

    const bgGrad = ctx.createRadialGradient(cx * dpr, centerY * dpr, 0, cx * dpr, centerY * dpr, (R + 20) * dpr);
    bgGrad.addColorStop(0, pal.bgGrad0);
    bgGrad.addColorStop(0.7, pal.bgGrad1);
    bgGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cw, ch);

    const getPoint = (i: number, r: number) => {
      const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
      return { x: cx + r * Math.cos(angle), y: centerY + r * Math.sin(angle) };
    };

    const gridLevels = [0.25, 0.5, 0.75, 1.0];
    for (const level of gridLevels) {
      const gr = R * level;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const p = getPoint(i, gr);
        if (i === 0) ctx.moveTo(p.x * dpr, p.y * dpr);
        else ctx.lineTo(p.x * dpr, p.y * dpr);
      }
      ctx.closePath();
      ctx.strokeStyle = level < 0.4 ? pal.gridLight : level < 0.7 ? pal.gridMedium : pal.gridHeavy;
      ctx.lineWidth = (level === 1.0 ? 1.0 : 0.4) * dpr;
      ctx.setLineDash([]);
      ctx.stroke();
    }

    for (let i = 0; i < n; i++) {
      const p = getPoint(i, R);
      ctx.beginPath();
      ctx.moveTo(cx * dpr, centerY * dpr);
      ctx.lineTo(p.x * dpr, p.y * dpr);
      ctx.strokeStyle = pal.gridHeavy;
      ctx.lineWidth = 0.5 * dpr;
      ctx.stroke();
    }

    const minVisibleRatio = 0.08;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      let ratio = Math.min(Math.max(dimensions[i].value / dimensions[i].maxValue, 0), 1);
      if (ratio < minVisibleRatio && ratio > 0) ratio = minVisibleRatio;
      const p = getPoint(i, R * ratio);
      if (i === 0) ctx.moveTo(p.x * dpr, p.y * dpr);
      else ctx.lineTo(p.x * dpr, p.y * dpr);
    }
    ctx.closePath();

    const fillGrad = ctx.createRadialGradient(cx * dpr, centerY * dpr, 0, cx * dpr, centerY * dpr, R * 0.8 * dpr);
    fillGrad.addColorStop(0, pal.fillInner);
    fillGrad.addColorStop(0.5, pal.fillMid);
    fillGrad.addColorStop(1, pal.fillOuter);
    ctx.fillStyle = fillGrad;
    ctx.fill();

    const pulse = 1 + 0.03 * Math.sin(tick * 0.04);
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      let ratio = Math.min(Math.max(dimensions[i].value / dimensions[i].maxValue, 0), 1);
      if (ratio < minVisibleRatio && ratio > 0) ratio = minVisibleRatio;
      const p = getPoint(i, R * ratio);
      if (i === 0) ctx.moveTo(p.x * dpr, p.y * dpr);
      else ctx.lineTo(p.x * dpr, p.y * dpr);
    }
    ctx.closePath();
    ctx.strokeStyle = hexToRgba(pal.accent, 0.55 * pulse);
    ctx.lineWidth = 1.8 * dpr;
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = 10 * dpr;
    ctx.stroke();
    ctx.shadowBlur = 0;

    for (let i = 0; i < n; i++) {
      let ratio = Math.min(Math.max(dimensions[i].value / dimensions[i].maxValue, 0), 1);
      if (ratio < minVisibleRatio && ratio > 0) ratio = minVisibleRatio;
      const p = getPoint(i, R * ratio);
      const dColor = dimensions[i].color || pal.accent;
      const dpulse = 1 + 0.15 * Math.sin(tick * 0.06 + i);

      ctx.beginPath();
      ctx.arc(p.x * dpr, p.y * dpr, 5 * dpulse * dpr, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(dColor, 0.18);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(p.x * dpr, p.y * dpr, 3 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(dColor, 0.9);
      ctx.fill();
    }

    // 使用 Pretext 计算多行标签的精确尺寸
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < n; i++) {
      const p = getPoint(i, R + 22);
      const label = dimensions[i].label;

      const prepared = prepareWithSegments(label, fontShort, { whiteSpace: 'pre-wrap', wordBreak: 'keep-all' });
      const labelResult = layoutWithLines(prepared, LABEL_MAX_WIDTH, LABEL_LINE_HEIGHT);
      const lines = labelResult.lines;

      const maxTextWidth = Math.max(...lines.map(l => l.width), 0);
      const boxH = lines.length * LABEL_LINE_HEIGHT + 4;
      const boxW = maxTextWidth + 12;
      const boxX = p.x - boxW / 2;
      const boxY = p.y - boxH / 2;

      ctx.fillStyle = pal.labelBg;
      ctx.fillRect(boxX * dpr, boxY * dpr, boxW * dpr, boxH * dpr);
      ctx.strokeStyle = pal.labelBorder;
      ctx.lineWidth = 0.5 * dpr;
      ctx.strokeRect(boxX * dpr, boxY * dpr, boxW * dpr, boxH * dpr);

      ctx.font = `${LABEL_SIZE * dpr}px ${LABEL_FONT}`;
      ctx.fillStyle = pal.labelFg;
      for (let li = 0; li < lines.length; li++) {
        const lineY = p.y - ((lines.length - 1) * LABEL_LINE_HEIGHT) / 2 + li * LABEL_LINE_HEIGHT;
        ctx.fillText(lines[li].text, p.x * dpr, lineY * dpr);
      }
    }

    // 中心得分
    const avgScore = Math.round(
      dimensions.reduce((sum, d) => sum + (d.value / d.maxValue) * 100, 0) / n
    );
    ctx.fillStyle = pal.scoreBg;
    ctx.beginPath();
    ctx.arc(cx * dpr, centerY * dpr, 18 * dpr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = pal.scoreBorder;
    ctx.lineWidth = 0.8 * dpr;
    ctx.stroke();

    ctx.fillStyle = pal.scoreFg;
    ctx.font = `bold ${13 * dpr}px ${LABEL_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${avgScore}`, cx * dpr, centerY * dpr - 3 * dpr);

    ctx.fillStyle = pal.hudDim;
    ctx.font = `${7 * dpr}px ${LABEL_FONT}`;
    ctx.fillText('得分', cx * dpr, centerY * dpr + 8 * dpr);

    // 四角数值标注
    for (let i = 0; i < n; i++) {
      let ratio = Math.min(Math.max(dimensions[i].value / dimensions[i].maxValue, 0), 1);
      if (ratio < minVisibleRatio && ratio > 0) ratio = minVisibleRatio;
      const p = getPoint(i, R * ratio);
      const score = Math.round(dimensions[i].value);
      const dColor = dimensions[i].color || pal.accent;

      ctx.fillStyle = hexToRgba(dColor, 0.75);
      ctx.font = `bold ${8 * dpr}px ${LABEL_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${score}`, p.x * dpr, (p.y - 4) * dpr);
    }

    // HUD
    if (title) {
      ctx.fillStyle = pal.hudFg;
      ctx.font = `bold ${9 * dpr}px ${LABEL_FONT}`;
      ctx.textAlign = 'start';
      ctx.fillText(title, 12 * dpr, 16 * dpr);
    }
    if (subtitle) {
      ctx.fillStyle = pal.hudDim;
      ctx.font = `${7 * dpr}px ${LABEL_FONT}`;
      ctx.textAlign = 'end';
      ctx.fillText(subtitle, (width - 12) * dpr, 16 * dpr);
    }

    ctx.fillStyle = pal.hudDim;
    ctx.font = `${8 * dpr}px ${LABEL_FONT}`;
    ctx.textAlign = 'start';
    ctx.fillText(`${n} DIMENSIONS · ${avgScore}%`, 12 * dpr, (height - 6) * dpr);

    ctx.textAlign = 'end';
    ctx.fillText('RADAR.ACTIVE.SCAN', (width - 12) * dpr, (height - 6) * dpr);

    tickRef.current++;
  }, [dimensions, width, height, title, subtitle, dpr, cw, ch]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let running = true;
    const loop = () => {
      if (!running) return;
      draw();
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      running = false;
      cancelAnimationFrame(rafRef.current);
    };
  }, [draw]);

  return (
    <canvas
      ref={canvasRef}
      width={cw}
      height={ch}
      style={{ width: `${width}px`, height: `${height}px`, display: 'block' }}
    />
  );
}