import { useEffect, useRef, useCallback, useMemo } from 'react';

/* ═══════════════════════════════════════════════════════════════
   态势感知球体 — 真实 3D 地球仪渲染
   Phong 光照模型 / 精细大陆轮廓 / 国家标注 / 大气散射 / 访客链路
   ═══════════════════════════════════════════════════════════════ */

export interface VisitorDot {
  id: string; ip: string; country: string | null; city: string | null;
  lat: number | null; lng: number | null; path: string | null; visitedAt: string;
}

interface Dot { lat: number; lng: number; color: string; label: string; size: number; }
interface Arc { from: { lat: number; lng: number }; to: { lat: number; lng: number }; color: string; }

const SERVER_HUB = { lat: 39.9042, lng: 116.4074, label: 'SERVER' };

// ── 国家颜色 ──
const COUNTRY_COLORS: Record<string, string> = {
  '中国': '#39ff14', 'CN': '#39ff14',
  'United States': '#00f0ff', 'US': '#00f0ff', '美国': '#00f0ff',
  '日本': '#ff6b6b', 'JP': '#ff6b6b',
  '韩国': '#ffd93d', 'KR': '#ffd93d',
  '英国': '#00ff88', 'GB': '#00ff88',
  '德国': '#aa00ff', 'DE': '#aa00ff',
  '法国': '#ff9500', 'FR': '#ff9500',
  '俄罗斯': '#ff4757', 'RU': '#ff4757',
  '巴西': '#1dd1a1', 'BR': '#1dd1a1',
  '澳大利亚': '#54a0ff', 'AU': '#54a0ff',
  '印度': '#f368e0', 'IN': '#f368e0',
  '新加坡': '#00d2d3', 'SG': '#00d2d3',
  '加拿大': '#ff6348', 'CA': '#ff6348',
  '本地': '#888888', '未知': '#555555', '--': '#444444',
};

function getCountryColor(c: string | null): string {
  if (!c) return '#666666';
  if (COUNTRY_COLORS[c]) return COUNTRY_COLORS[c];
  for (const [k, v] of Object.entries(COUNTRY_COLORS)) if (c.includes(k) || k.includes(c)) return v;
  let h = 0;
  for (let i = 0; i < c.length; i++) h = ((h << 5) - h + c.charCodeAt(i)) | 0;
  return `hsl(${Math.abs(h) % 360}, 80%, 60%)`;
}

// ═══════════════════════════════════════════════════════════════
//  大陆轮廓数据 — [lng, lat] 格式，每个大洲 30-60 个关键点
// ═══════════════════════════════════════════════════════════════

const CONTINENTS: { name: string; fill: string; stroke: string; path: [number, number][] }[] = [
  {
    name: 'N.AMERICA', fill: '#2d8a4e', stroke: '#39ff14',
    path: [[-168,65],[-165,62],[-160,58],[-155,56],[-150,57],[-145,59],[-140,61],[-135,58],[-130,55],[-125,48],[-120,46],[-117,33],[-112,32],[-107,26],[-103,22],[-97,18],[-94,19],[-88,21],[-82,24],[-81,25],[-79,28],[-81,31],[-85,29],[-89,28],[-86,32],[-83,35],[-78,37],[-76,35],[-73,34],[-71,38],[-68,42],[-66,44],[-63,45],[-58,44],[-55,50],[-58,54],[-64,56],[-70,58],[-76,60],[-82,62],[-90,64],[-98,66],[-108,68],[-120,68],[-132,66],[-142,64],[-152,62],[-160,62],[-168,65]],
  },
  {
    name: 'S.AMERICA', fill: '#1e9a5a', stroke: '#00ff88',
    path: [[-81,12],[-77,8],[-74,10],[-71,11],[-69,10],[-67,7],[-62,4],[-58,2],[-55,3],[-51,1],[-47,-2],[-43,-4],[-39,-5],[-35,-8],[-33,-13],[-35,-18],[-38,-23],[-43,-27],[-48,-29],[-52,-32],[-56,-34],[-60,-37],[-64,-41],[-69,-45],[-72,-49],[-70,-53],[-66,-54],[-62,-52],[-57,-50],[-52,-47],[-47,-43],[-42,-39],[-37,-34],[-32,-29],[-28,-24],[-27,-18],[-30,-14],[-33,-10],[-36,-5],[-38,-1],[-41,2],[-44,4],[-48,5],[-52,6],[-56,7],[-60,8],[-64,8],[-68,7],[-72,8],[-76,10],[-79,11],[-81,12]],
  },
  {
    name: 'EUROPE', fill: '#2a6a8a', stroke: '#00f0ff',
    path: [[-10,36],[-8,38],[-6,42],[-4,44],[-2,46],[0,48],[2,50],[4,52],[6,54],[8,56],[10,57],[12,56],[14,55],[16,54],[18,53],[20,52],[22,51],[24,50],[26,49],[28,48],[30,47],[28,45],[26,43],[24,41],[22,39],[20,37],[18,36],[16,35],[14,36],[12,37],[10,38],[8,39],[6,40],[4,41],[2,42],[0,43],[-2,44],[-4,45],[-6,44],[-8,42],[-10,40],[-10,38],[-10,36]],
  },
  {
    name: 'AFRICA', fill: '#8a6a2a', stroke: '#ffd93d',
    path: [[-17,32],[-15,34],[-12,36],[-9,36],[-6,35],[-3,33],[0,33],[3,34],[6,34],[9,33],[12,31],[13,28],[12,25],[11,21],[10,17],[8,12],[7,7],[5,3],[4,-2],[2,-7],[0,-12],[-2,-17],[-3,-22],[-4,-27],[-5,-31],[-7,-34],[-10,-34],[-13,-33],[-16,-31],[-19,-29],[-22,-27],[-25,-25],[-28,-22],[-31,-19],[-34,-16],[-35,-13],[-34,-11],[-33,-8],[-31,-5],[-29,-2],[-27,1],[-25,4],[-23,7],[-21,10],[-20,14],[-19,18],[-18,21],[-17,24],[-16,27],[-15,29],[-14,31],[-16,32]],
  },
  {
    name: 'ASIA', fill: '#8a3a3a', stroke: '#ff6b6b',
    path: [[26,42],[30,42],[34,40],[38,38],[42,36],[46,34],[50,32],[54,30],[58,28],[62,26],[66,24],[70,22],[74,20],[78,18],[82,16],[86,14],[90,12],[94,10],[98,8],[102,7],[106,8],[110,10],[114,12],[118,14],[122,16],[126,18],[130,20],[134,22],[138,24],[142,26],[146,28],[144,32],[142,36],[138,40],[134,44],[130,48],[126,52],[122,56],[118,58],[114,56],[110,54],[106,50],[102,46],[98,42],[94,38],[90,34],[86,30],[82,26],[78,24],[74,26],[70,28],[66,30],[62,34],[58,38],[54,42],[50,46],[46,44],[42,42],[38,42],[34,42],[30,42],[26,42]],
  },
  {
    name: 'AUSTRALIA', fill: '#5a3a8a', stroke: '#aa00ff',
    path: [[113,-22],[116,-19],[119,-16],[123,-14],[127,-12],[131,-13],[135,-15],[139,-18],[143,-22],[147,-26],[151,-30],[153,-34],[151,-37],[147,-38],[143,-37],[139,-35],[135,-32],[131,-29],[127,-26],[123,-23],[119,-22],[115,-22],[113,-22]],
  },
];

// ── 主要城市坐标（用于标注）──
const MAJOR_CITIES: { name: string; lat: number; lng: number; region: string }[] = [
  { name: '北京', lat: 39.9, lng: 116.4, region: 'ASIA' },
  { name: '东京', lat: 35.7, lng: 139.7, region: 'ASIA' },
  { name: '纽约', lat: 40.7, lng: -74.0, region: 'N.AMERICA' },
  { name: '伦敦', lat: 51.5, lng: -0.1, region: 'EUROPE' },
  { name: '巴黎', lat: 48.9, lng: 2.3, region: 'EUROPE' },
  { name: '悉尼', lat: -33.9, lng: 151.2, region: 'AUSTRALIA' },
  { name: '新加坡', lat: 1.3, lng: 103.8, region: 'ASIA' },
  { name: '莫斯科', lat: 55.8, lng: 37.6, region: 'EUROPE' },
  { name: '迪拜', lat: 25.2, lng: 55.3, region: 'ASIA' },
  { name: '开罗', lat: 30.0, lng: 31.2, region: 'AFRICA' },
  { name: '洛杉矶', lat: 34.1, lng: -118.2, region: 'N.AMERICA' },
  { name: '圣保罗', lat: -23.5, lng: -46.6, region: 'S.AMERICA' },
];

// ── 几何投影 ──
interface P3D { x: number; y: number; z: number; front: boolean }

function project(lat: number, lng: number, rotY: number, cx: number, cy: number, r: number): P3D {
  const phi = (lat * Math.PI) / 180;
  const theta = ((lng + rotY) * Math.PI) / 180;
  const cosP = Math.cos(phi);
  const sx = r * cosP * Math.sin(theta);
  const sy = -r * Math.sin(phi);
  const sz = r * cosP * Math.cos(theta);
  // front 判定更严格：只有真正在球面前半部分的点才标记为 front（修复背面穿透）
  return { x: cx + sx * 0.92, y: cy + sy * 0.92, z: sz, front: sz > r * 0.02 };
}

function hexToRgba(hex: string, a: number): string {
  if (hex.startsWith('var(') || hex.startsWith('rgb') || hex.startsWith('hsl')) {
    return `rgba(57,255,20,${a})`;
  }
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  if (isNaN(r)) return `rgba(128,128,128,${a})`;
  return `rgba(${r},${g},${b},${a})`;
}

function palette() {
  const cs = getComputedStyle(document.documentElement);
  const bg = cs.getPropertyValue('--bg-primary').trim() || '#0a0a0a';
  const isLight = bg === '#f5f0e6' || bg.startsWith('#f5') || bg.startsWith('#fff');
  return {
    // 海洋：3 层渐变差异拉大，增强球面曲率感（中心亮→边缘暗，模拟球体受光）
    ocean0: isLight ? '#e8f4fc' : '#143a58',
    ocean1: isLight ? '#b8d8ec' : '#0c2840',
    ocean2: isLight ? '#78a8c8' : '#061820',
    // 陆地：填充色已提亮，alpha 相应提高让板块更清晰
    landAmbient: isLight ? 0.55 : 0.35,
    landDiffuse: isLight ? 0.85 : 0.65,
    landSpecular: isLight ? 0.55 : 0.35,
    // 网格线：清晰可见
    gridColor: isLight ? 'rgba(60,120,160,0.22)' : 'rgba(57,255,20,0.15)',
    hudTitle: isLight ? 'rgba(60,80,100,0.55)' : 'rgba(57,255,20,0.48)',
    hudInfo: isLight ? 'rgba(60,80,100,0.35)' : 'rgba(0,240,255,0.35)',
    // 海洋高光：左上角太阳反射
    seaHighlight: isLight ? 0.28 : 0.18,
    isLight,
  };
}

/* ═══════════════════════════════════════════════════════════════
   主组件
   ═══════════════════════════════════════════════════════════════ */

export function KasperskyGlobe({
  width = 600, height = 380, visitors = [],
}: { width?: number; height?: number; visitors?: VisitorDot[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tickRef = useRef(0);
  const startRef = useRef(Date.now());
  const rafRef = useRef(0);

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const cw = Math.floor(width * dpr);
  const ch = Math.floor(height * dpr);

  // 从访客数据生成动态点和弧线
  const { dots, arcs } = useMemo(() => {
    const d: Dot[] = [];
    const a: Arc[] = [];

    // 服务器中心点
    d.push({ lat: SERVER_HUB.lat, lng: SERVER_HUB.lng, color: '#ffffff', label: 'SERVER', size: 7 });

    // 去重访客
    const seen = new Set<string>();
    for (const v of visitors) {
      if (!v.lat || !v.lng) continue;
      if (seen.has(v.ip)) continue;
      seen.add(v.ip);
      const c = getCountryColor(v.country);
      const lbl = v.city && v.country ? `${v.country}·${v.city}` : v.country || v.ip.slice(0, 8);
      d.push({ lat: v.lat, lng: v.lng, color: c, label: lbl, size: 4 });
      a.push({ from: { lat: v.lat, lng: v.lng }, to: { lat: SERVER_HUB.lat, lng: SERVER_HUB.lng }, color: c });
    }

    // 无真实数据时显示示例城市
    if (!visitors.length) {
      const fallback: Dot[] = [
        { lat: 35.7, lng: 139.7, color: '#ff6b6b', label: '东京', size: 4 },
        { lat: 40.7, lng: -74.0, color: '#00f0ff', label: '纽约', size: 4 },
        { lat: 51.5, lng: -0.1, color: '#00ff88', label: '伦敦', size: 3 },
        { lat: 1.3, lng: 103.8, color: '#ffd93d', label: '新加坡', size: 3 },
        { lat: -33.9, lng: 151.2, color: '#54a0ff', label: '悉尼', size: 3 },
      ];
      d.push(...fallback);
      for (const f of fallback) a.push({ from: { lat: f.lat, lng: f.lng }, to: { lat: SERVER_HUB.lat, lng: SERVER_HUB.lng }, color: f.color });
    }

    return { dots: d, arcs: a };
  }, [visitors]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const t = (Date.now() - startRef.current) / 1000;
    const ry = t * 20; // 自转速度（度/秒）
    const tick = tickRef.current;
    const pal = palette();
    const cx = width / 2;
    const cy = height / 2;
    const R = Math.min(height - 30, width - 20) / 2 * 0.95;
    const bump = R * 0.10; // 板块凸起高度（从 4% 提升到 10%，立体感显著增强）

    ctx.clearRect(0, 0, cw, ch);

    // ══ 大气光晕（外层） ══
    for (let layer = 0; layer < 3; layer++) {
      const rad = R + 18 + layer * 8 + Math.sin(tick * 0.02 + layer) * 2;
      const grad = ctx.createRadialGradient(cx * dpr, cy * dpr, R * dpr * 0.9, cx * dpr, cy * dpr, rad * dpr);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.6, pal.isLight ? `rgba(100,140,180,${0.03 - layer * 0.01})` : `rgba(57,255,20,${0.035 - layer * 0.012})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, cw, ch);
    }

    // ══ 球体基底（海洋渐变 — 模拟地球曲率） ══
    const seaGrad = ctx.createRadialGradient(
      (cx - R * 0.2) * dpr, (cy - R * 0.25) * dpr, 0,
      cx * dpr, cy * dpr, (R + 2) * dpr
    );
    seaGrad.addColorStop(0, pal.ocean0);
    seaGrad.addColorStop(0.5, pal.ocean1);
    seaGrad.addColorStop(1, pal.ocean2);

    ctx.beginPath();
    ctx.arc(cx * dpr, cy * dpr, R * dpr, 0, Math.PI * 2);
    ctx.fillStyle = seaGrad;
    ctx.fill();

    // 海洋高光（左上角模拟太阳反射）
    const hlGrad = ctx.createRadialGradient(
      (cx - R * 0.4) * dpr, (cy - R * 0.4) * dpr, 0,
      (cx - R * 0.4) * dpr, (cy - R * 0.4) * dpr, R * 0.7 * dpr
    );
    hlGrad.addColorStop(0, pal.isLight ? `rgba(255,255,255,${pal.seaHighlight})` : `rgba(57,255,20,${pal.seaHighlight})`);
    hlGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hlGrad;
    ctx.fill();

    // 裁剪到球内
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx * dpr, cy * dpr, (R + bump + 4) * dpr, 0, Math.PI * 2);
    ctx.clip();

    // ══ 经纬网格（更精细 + 可见） ══
    ctx.strokeStyle = pal.gridColor;
    ctx.lineWidth = 0.6 * dpr;

    // 纬线
    for (const lat of [-66, -45, -23, 0, 23, 45, 66]) {
      const cl = Math.cos((lat * Math.PI) / 180);
      const sl = Math.sin((lat * Math.PI) / 180);
      const rLat = (R + bump) * cl;
      ctx.beginPath();
      ctx.ellipse(cx * dpr, (cy + (R + bump) * sl) * dpr, rLat * dpr, (R + bump) * 0.03 * dpr, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // 经线
    for (let lng = -165; lng <= 180; lng += 30) {
      ctx.beginPath();
      for (let lat = -85; lat <= 85; lat += 3) {
        const p = project(lat, lng, ry, cx, cy, R + bump);
        if (lat === -85) ctx.moveTo(p.x * dpr, p.y * dpr);
        else ctx.lineTo(p.x * dpr, p.y * dpr);
      }
      ctx.stroke();
    }

    // ══ 大陆板块（Phong 光照 3D 渲染）══
    // 光源方向：左上方（模拟太阳）
    const lightDir = { x: -0.5, y: -0.4, z: 0.75 };

    for (const cont of CONTINENTS) {
      // 投影基础点和凸起点
      const basePts = cont.path.map(([lng, lat]) => project(lat, lng, ry, cx, cy, R));
      const topPts = cont.path.map(([lng, lat]) => project(lat, lng, ry, cx, cy, R + bump));

      const frontCount = basePts.filter(p => p.front).length;
      if (frontCount < 2) continue;

      // === 侧面墙（3D厚度效果）===
      for (let i = 0; i < basePts.length; i++) {
        const j = (i + 1) % basePts.length;
        const b0 = basePts[i], b1 = basePts[j];
        const t0 = topPts[i], t1 = topPts[j];
        if (!b0.front && !b1.front) continue;

        // 法线 → 光照强度（使用边缘垂线作为墙面朝向的2D近似）
        // 墙面垂直于底边方向，用(dy, -dx)作为朝外法线
        const dx = b1.x - b0.x;
        const dy = b1.y - b0.y;
        const nx = dy;
        const ny = -dx;
        const nl = Math.sqrt(nx * nx + ny * ny) || 1;
        let diffuse = (nx * lightDir.x + ny * lightDir.y) / nl;
        diffuse = Math.max(0.12, Math.min(0.85, 0.5 + diffuse * 0.5));

        ctx.beginPath();
        ctx.moveTo(b0.x * dpr, b0.y * dpr);
        ctx.lineTo(b1.x * dpr, b1.y * dpr);
        ctx.lineTo(t1.x * dpr, t1.y * dpr);
        ctx.lineTo(t0.x * dpr, t0.y * dpr);
        ctx.closePath();
        // 侧面墙：提高 alpha，让 3D 厚度清晰可见
        ctx.fillStyle = hexToRgba(cont.fill, diffuse * 0.85);
        ctx.fill();
        ctx.strokeStyle = hexToRgba(cont.stroke, 0.30);
        ctx.lineWidth = 0.6 * dpr;
        ctx.stroke();
      }

      // === 顶部面（带光照渐变 + 轮廓裁剪）===
      // 关键修复：不再跳过背面点，而是将穿越球体轮廓的边插值到地平线上，
      // 避免多边形边缘出现断裂和锯齿
      ctx.beginPath();
      let pathStarted = false;
      for (let i = 0; i < topPts.length; i++) {
        const j = (i + 1) % topPts.length;
        const curr = topPts[i];
        const next = topPts[j];

        if (curr.front && next.front) {
          // 两点都在正面：正常连线
          if (!pathStarted) { ctx.moveTo(curr.x * dpr, curr.y * dpr); pathStarted = true; }
          ctx.lineTo(next.x * dpr, next.y * dpr);
        } else if (curr.front && !next.front) {
          // 正面→背面：插值到球体轮廓线(z=0处)
          const t = curr.z / (curr.z - next.z + 1e-9);
          const ix = curr.x + (next.x - curr.x) * t;
          const iy = curr.y + (next.y - curr.y) * t;
          if (!pathStarted) { ctx.moveTo(curr.x * dpr, curr.y * dpr); pathStarted = true; }
          ctx.lineTo(ix * dpr, iy * dpr);
        } else if (!curr.front && next.front) {
          // 背面→正面：从轮廓线开始
          const t = next.z / (next.z - curr.z + 1e-9);
          const ix = next.x + (curr.x - next.x) * t;
          const iy = next.y + (curr.y - next.y) * t;
          if (!pathStarted) { ctx.moveTo(ix * dpr, iy * dpr); pathStarted = true; }
          ctx.lineTo(next.x * dpr, next.y * dpr);
        }
        // 两点都在背面：整段跳过
      }
      if (pathStarted) ctx.closePath();

      // 顶面填充：环境光 + 漫反射
      const centerTop = topPts.filter(p => p.front);
      if (centerTop.length > 0) {
        const ax = centerTop.reduce((s, p) => s + p.x, 0) / centerTop.length;
        const ay = centerTop.reduce((s, p) => s + p.y, 0) / centerTop.length;

        const faceGrad = ctx.createRadialGradient(
          (ax - R * 0.1) * dpr, (ay - R * 0.1) * dpr, 0,
          ax * dpr, ay * dpr, R * 0.6 * dpr
        );
        faceGrad.addColorStop(0, hexToRgba(cont.fill, pal.landDiffuse + 0.2));
        faceGrad.addColorStop(0.5, hexToRgba(cont.fill, pal.landDiffuse));
        // 高光带（模拟镜面反射）
        faceGrad.addColorStop(0.75, `rgba(255,255,255,${pal.landSpecular * 0.4})`);
        faceGrad.addColorStop(1, hexToRgba(cont.fill, pal.landAmbient));
        ctx.fillStyle = faceGrad;
      } else {
        ctx.fillStyle = hexToRgba(cont.fill, pal.landAmbient);
      }
      ctx.fill();

      // 顶面边框（朝向光源的边更亮）
      for (let i = 0; i < topPts.length; i++) {
        const j = (i + 1) % topPts.length;
        const t0 = topPts[i], t1 = topPts[j];
        if (!t0.front || !t1.front) continue;

        const dx = t1.x - t0.x;
        const dy = t1.y - t0.y;
        const edgeAngle = Math.atan2(dy, dx);
        const lightDot = Math.cos(edgeAngle + Math.PI / 4);

        ctx.beginPath();
        ctx.moveTo(t0.x * dpr, t0.y * dpr);
        ctx.lineTo(t1.x * dpr, t1.y * dpr);
        ctx.strokeStyle = hexToRgba(cont.stroke, lightDot > 0.1 ? lightDot * 0.8 + 0.25 : 0.28);
        ctx.lineWidth = (lightDot > 0.1 ? lightDot * 2.5 + 0.8 : 0.6) * dpr; // 加粗描边，增强轮廓可见度
        ctx.stroke();
      }

      // 大洲名称标签
      if (centerTop.length > 0) {
        const ax = centerTop.reduce((s, p) => s + p.x, 0) / centerTop.length;
        const ay = centerTop.reduce((s, p) => s + p.y, 0) / centerTop.length;
        ctx.fillStyle = hexToRgba(cont.stroke, 0.35);
        ctx.font = `${7 * dpr}px "Courier New", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cont.name, ax * dpr, ay * dpr);
      }
    }

    // ══ 动态连接弧线（访客→服务器） ══
    for (let ai = 0; ai < arcs.length; ai++) {
      const arc = arcs[ai];
      const fp = project(arc.from.lat, arc.from.lng, ry, cx, cy, R + bump);
      const tp = project(arc.to.lat, arc.to.lng, ry, cx, cy, R + bump);
      if (!fp.front && !tp.front) continue;

      const mx = (fp.x + tp.x) / 2;
      const my = (fp.y + tp.y) / 2 - Math.abs(tp.x - fp.x) * 0.35;

      // 流动动画
      const phase = Math.abs(Math.sin(tick * 0.045 + ai * 0.8));
      const alpha = phase * 0.65 + 0.12;

      ctx.beginPath();
      ctx.moveTo(fp.x * dpr, fp.y * dpr);
      ctx.quadraticCurveTo(mx * dpr, my * dpr, tp.x * dpr, tp.y * dpr);
      ctx.strokeStyle = hexToRgba(arc.color, alpha);
      ctx.lineWidth = 1.4 * dpr;
      ctx.setLineDash([5 * dpr, 5 * dpr]);
      ctx.lineDashOffset = -(tick * 3.5 + ai * 6) % 20;
      ctx.stroke();
      ctx.setLineDash([]);

      // 数据包光点
      if (phase > 0.72) {
        ctx.beginPath();
        ctx.arc(mx * dpr, my * dpr, 2.2 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = hexToRgba(arc.color, (phase - 0.72) / 0.28 * 0.9);
        ctx.fill();
      }
    }

    // ══ 动态数据点 ══
    for (let di = 0; di < dots.length; di++) {
      const d = dots[di];
      const p = project(d.lat, d.lng, ry, cx, cy, R + bump);
      const isServer = di === 0;
      const dr = d.size;

      if (p.front) {
        // 外层光晕
        const glowR = isServer ? dr * 4 : dr * 2.5;
        const pulse = 1 + (isServer ? 0.18 : 0.1) * Math.sin(tick * (isServer ? 0.06 : 0.9) + di);
        ctx.beginPath();
        ctx.arc(p.x * dpr, p.y * dpr, glowR * pulse * dpr, 0, Math.PI * 2);
        ctx.fillStyle = hexToRgba(d.color, isServer ? 0.1 : 0.05);
        ctx.fill();

        if (isServer) {
          ctx.beginPath();
          ctx.arc(p.x * dpr, p.y * dpr, (dr * 5) * dpr, 0, Math.PI * 2);
          ctx.strokeStyle = hexToRgba(d.color, 0.06 + 0.03 * Math.sin(tick * 0.03));
          ctx.lineWidth = 0.8 * dpr;
          ctx.stroke();
        }
      }

      // 核心点
      const breath = 1 + (isServer ? 0.07 : 0.12) * Math.sin(tick * (isServer ? 0.06 : 0.9) + di);
      const coreR = isServer ? dr * 1.15 : dr;
      const fa = p.front ? 0.9 : 0.06;

      ctx.beginPath();
      ctx.arc(p.x * dpr, p.y * dpr, coreR * breath * dpr, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(d.color, fa);
      ctx.fill();

      // 服务器内部高亮点
      if (isServer && p.front) {
        ctx.beginPath();
        ctx.arc(p.x * dpr, p.y * dpr, dr * 0.45 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fill();
      }

      // 标签
      if (p.front && !isServer && d.label) {
        ctx.fillStyle = hexToRgba(d.color, 0.8);
        ctx.font = `${7.5 * dpr}px "Courier New", monospace`;
        ctx.textAlign = 'start';
        ctx.textBaseline = 'middle';
        ctx.fillText(d.label, (p.x + dr + 3) * dpr, (p.y + dr * 0.3) * dpr);
      } else if (p.front && isServer) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = `bold ${8.5 * dpr}px "Courier New", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(d.label, p.x * dpr, (p.y + dr + 5) * dpr);
      }
    }

    // ══ 地平环（赤道+子午线光环） ══
    ctx.beginPath();
    ctx.ellipse(cx * dpr, cy * dpr, (R + bump + 5) * dpr, 3.5 * dpr, 0, 0, Math.PI * 2);
    ctx.strokeStyle = pal.isLight ? 'rgba(100,140,160,0.2)' : 'rgba(57,255,20,0.2)';
    ctx.lineWidth = 0.7 * dpr;
    ctx.setLineDash([3 * dpr, 7 * dpr]);
    ctx.lineDashOffset = -(tick * 4) % 20;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.ellipse(cx * dpr, cy * dpr, 3.5 * dpr, (R + bump + 5) * dpr, 0, 0, Math.PI * 2);
    ctx.strokeStyle = pal.isLight ? 'rgba(80,120,160,0.12)' : 'rgba(0,240,255,0.1)';
    ctx.lineWidth = 0.5 * dpr;
    ctx.setLineDash([3 * dpr, 9 * dpr]);
    ctx.lineDashOffset = -(tick * 4) % 24;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore(); // 结束裁剪

    // ══ 球体边缘描边 + 内阴影（增强立体轮廓） ══
    // 外圈亮边
    ctx.beginPath();
    ctx.arc(cx * dpr, cy * dpr, R * dpr, 0, Math.PI * 2);
    ctx.strokeStyle = pal.isLight ? 'rgba(100,160,200,0.35)' : 'rgba(57,255,20,0.25)';
    ctx.lineWidth = 1.8 * dpr;
    ctx.stroke();

    // 内侧暗边（模拟球体厚度/内阴影）
    ctx.beginPath();
    ctx.arc(cx * dpr, cy * dpr, (R - 1.5) * dpr, 0, Math.PI * 2);
    ctx.strokeStyle = pal.isLight ? 'rgba(40,60,80,0.15)' : 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 2.5 * dpr;
    ctx.stroke();

    // ══ HUD 信息面板 ══
    const liveCount = Math.max(0, visitors.length);
    const uniqueCountries = new Set(visitors.map(v => v.country).filter(Boolean)).size;

    ctx.fillStyle = pal.hudTitle;
    ctx.font = `bold ${9 * dpr}px "Courier New", monospace`;
    ctx.textAlign = 'start';
    ctx.fillText('SITUATIONAL AWARENESS', 16 * dpr, 22 * dpr);

    ctx.textAlign = 'end';
    ctx.fillText('GLOBAL THREAT MONITOR', (width - 16) * dpr, 22 * dpr);

    ctx.fillStyle = pal.hudInfo;
    ctx.font = `${7.5 * dpr}px "Courier New", monospace`;
    ctx.textAlign = 'start';
    ctx.fillText(`LIVE:${liveCount} · COUNTRIES:${uniqueCountries} · ARCS:${arcs.length} · LAT:${Math.round(t * 100)}ms`, 16 * dpr, (height - 6) * dpr);

    ctx.textAlign = 'end';
    ctx.fillStyle = pal.isLight ? 'rgba(60,80,100,0.25)' : 'rgba(57,255,20,0.2)';
    ctx.fillText(liveCount > 0 ? 'STATUS: ACTIVE LINKS' : 'STATUS: STANDBY', (width - 16) * dpr, (height - 6) * dpr);

    tickRef.current++;
  }, [width, height, dpr, cw, ch, dots, arcs, visitors.length]);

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
    return () => { running = false; cancelAnimationFrame(rafRef.current); };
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

export default KasperskyGlobe;
