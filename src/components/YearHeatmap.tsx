import { useRef, useEffect, useState, useCallback } from 'react';

interface YearHeatmapProps {
  data: Record<string, number>;
  year?: number;
  onDateClick?: (date: string, count: number) => void;
}

const CELL_SIZE = 12;
const CELL_GAP = 3;
const WEEKS = 53;
const DAYS = 7;
const LABEL_WIDTH = 30;
const LABEL_HEIGHT = 20;

const MONTH_LABELS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
const DAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

const COLOR_LEVELS = [
  { min: 0, color: '#161b22' },
  { min: 1, color: '#0e4429' },
  { min: 3, color: '#006d32' },
  { min: 5, color: '#26a641' },
  { min: 8, color: '#39d353' },
];

function getColor(count: number): string {
  for (let i = COLOR_LEVELS.length - 1; i >= 0; i--) {
    if (count >= COLOR_LEVELS[i].min) return COLOR_LEVELS[i].color;
  }
  return COLOR_LEVELS[0].color;
}

function getDateFromWeekDay(year: number, week: number, day: number): Date {
  const jan1 = new Date(year, 0, 1);
  const jan1Day = jan1.getDay();
  const firstSunday = new Date(year, 0, 1 + (7 - jan1Day) % 7);
  const targetDate = new Date(firstSunday.getTime() + (week * 7 + day) * 24 * 60 * 60 * 1000);
  return targetDate;
}

function formatDate(date: Date): string {
  return date.toISOString().split('T')[0];
}

interface TooltipData {
  date: string;
  count: number;
  x: number;
  y: number;
}

export function YearHeatmap({ data, year = new Date().getFullYear(), onDateClick }: YearHeatmapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{ week: number; day: number } | null>(null);
  const [scale, setScale] = useState(1);

  const canvasWidth = LABEL_WIDTH + WEEKS * (CELL_SIZE + CELL_GAP) + 20;
  const canvasHeight = LABEL_HEIGHT + DAYS * (CELL_SIZE + CELL_GAP) + 20;

  useEffect(() => {
    const updateScale = () => {
      if (scrollContainerRef.current) {
        const containerWidth = scrollContainerRef.current.clientWidth - 32;
        const newScale = Math.min(1, containerWidth / canvasWidth);
        setScale(newScale);
      }
    };

    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [canvasWidth]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.font = '10px "Courier New", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    DAY_LABELS.forEach((label, i) => {
      if (i % 2 === 1) {
        ctx.fillText(label, LABEL_WIDTH - 8, LABEL_HEIGHT + i * (CELL_SIZE + CELL_GAP) + CELL_SIZE / 2);
      }
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    
    let lastMonth = -1;
    for (let week = 0; week < WEEKS; week++) {
      const date = getDateFromWeekDay(year, week, 0);
      const month = date.getMonth();
      if (month !== lastMonth && date.getFullYear() === year) {
        ctx.fillText(MONTH_LABELS[month], LABEL_WIDTH + week * (CELL_SIZE + CELL_GAP) + CELL_SIZE / 2, LABEL_HEIGHT - 4);
        lastMonth = month;
      }
    }

    for (let week = 0; week < WEEKS; week++) {
      for (let day = 0; day < DAYS; day++) {
        const date = getDateFromWeekDay(year, week, day);
        const dateStr = formatDate(date);
        const count = data[dateStr] || 0;
        
        const x = LABEL_WIDTH + week * (CELL_SIZE + CELL_GAP);
        const y = LABEL_HEIGHT + day * (CELL_SIZE + CELL_GAP);

        ctx.fillStyle = getColor(count);
        
        const radius = 2;
        ctx.beginPath();
        ctx.roundRect(x, y, CELL_SIZE, CELL_SIZE, radius);
        ctx.fill();

        if (hoveredCell && hoveredCell.week === week && hoveredCell.day === day) {
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    }

    const legendX = canvasWidth - 120;
    const legendY = canvasHeight - 15;
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '10px "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('少', legendX, legendY);

    COLOR_LEVELS.forEach((level, i) => {
      const x = legendX + 20 + i * (CELL_SIZE + 4);
      ctx.fillStyle = level.color;
      ctx.beginPath();
      ctx.roundRect(x, legendY - CELL_SIZE / 2, CELL_SIZE, CELL_SIZE, 2);
      ctx.fill();
    });

    ctx.fillText('多', legendX + 20 + COLOR_LEVELS.length * (CELL_SIZE + 4) + 4, legendY);
  }, [data, year, hoveredCell]);

  useEffect(() => {
    draw();
  }, [draw]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / scale;
    const y = (e.clientY - rect.top) / scale;

    const week = Math.floor((x - LABEL_WIDTH) / (CELL_SIZE + CELL_GAP));
    const day = Math.floor((y - LABEL_HEIGHT) / (CELL_SIZE + CELL_GAP));

    if (week >= 0 && week < WEEKS && day >= 0 && day < DAYS) {
      const date = getDateFromWeekDay(year, week, day);
      const dateStr = formatDate(date);
      const count = data[dateStr] || 0;

      setHoveredCell({ week, day });
      setTooltip({
        date: dateStr,
        count,
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
    } else {
      setHoveredCell(null);
      setTooltip(null);
    }
  };

  const handleMouseLeave = () => {
    setHoveredCell(null);
    setTooltip(null);
  };

  const handleClick = () => {
    if (hoveredCell && onDateClick) {
      const date = getDateFromWeekDay(year, hoveredCell.week, hoveredCell.day);
      const dateStr = formatDate(date);
      const count = data[dateStr] || 0;
      onDateClick(dateStr, count);
    }
  };

  const totalDays = Object.values(data).filter(v => v > 0).length;
  const totalCheckIns = Object.values(data).reduce((a, b) => a + b, 0);
  const maxStreak = calculateMaxStreak(data);

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '16px',
        flexWrap: 'wrap',
        gap: '12px',
      }}>
        <div style={{ fontSize: '16px', fontWeight: '600', color: '#fff' }}>
          📅 {year} 年度打卡热力图
        </div>
        <div style={{
          display: 'flex',
          gap: '12px',
          fontSize: '11px',
          color: 'rgba(255,255,255,0.6)',
          fontFamily: "'Courier New', monospace",
          flexWrap: 'wrap',
        }}>
          <span>🔥 <b style={{ color: '#00ff88' }}>{maxStreak}</b> 天</span>
          <span>📊 <b style={{ color: '#00ff88' }}>{totalDays}</b> 天</span>
          <span>✅ <b style={{ color: '#00ff88' }}>{totalCheckIns}</b> 次</span>
        </div>
      </div>

      <div
        ref={scrollContainerRef}
        style={{
          background: 'rgba(255,255,255,0.02)',
          borderRadius: '12px',
          padding: '16px',
          overflow: 'hidden',
        }}
      >
        <canvas
          ref={canvasRef}
          width={canvasWidth}
          height={canvasHeight}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          onClick={handleClick}
          style={{
            cursor: 'pointer',
            display: 'block',
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            width: canvasWidth,
            height: canvasHeight,
          }}
        />
      </div>

      {tooltip && (
        <div style={{
          position: 'absolute',
          left: tooltip.x + 10,
          top: tooltip.y - 40,
          background: 'rgba(0,0,0,0.9)',
          border: '1px solid rgba(255,255,255,0.2)',
          borderRadius: '8px',
          padding: '8px 12px',
          fontSize: '12px',
          color: '#fff',
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
          zIndex: 100,
          fontFamily: "'Courier New', monospace",
        }}>
          <div style={{ fontWeight: 'bold', marginBottom: '2px' }}>{tooltip.date}</div>
          <div style={{ color: tooltip.count > 0 ? '#00ff88' : 'rgba(255,255,255,0.5)' }}>
            {tooltip.count > 0 ? `${tooltip.count} 次打卡` : '无打卡记录'}
          </div>
        </div>
      )}
    </div>
  );
}

function calculateMaxStreak(data: Record<string, number>): number {
  const dates = Object.keys(data)
    .filter(d => data[d] > 0)
    .sort();

  if (dates.length === 0) return 0;

  let maxStreak = 1;
  let currentStreak = 1;

  for (let i = 1; i < dates.length; i++) {
    const prev = new Date(dates[i - 1]);
    const curr = new Date(dates[i]);
    const diffDays = Math.floor((curr.getTime() - prev.getTime()) / (24 * 60 * 60 * 1000));

    if (diffDays === 1) {
      currentStreak++;
      maxStreak = Math.max(maxStreak, currentStreak);
    } else {
      currentStreak = 1;
    }
  }

  return maxStreak;
}
