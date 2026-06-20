import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import authRouter from './routes/auth.js';
import userRouter from './routes/user.js';
import checkInRouter from './routes/checkIn.js';
import noteRouter from './routes/note.js';
import rewardRouter from './routes/reward.js';
import reviewRouter from './routes/review.js';
import trainingRouter from './routes/training.js';
import blogRouter from './routes/blog.js';
import cmsRouter from './routes/cms.js';
import visitorRouter from './routes/visitor.js';
import notificationRouter from './routes/notifications.js';
import followRouter from './routes/follows.js';
import goalRouter from './routes/goal.js';
import skillRouter from './routes/skills.js';
import pushRouter from './routes/push.js';
import { errorHandler } from './middleware/errorHandler.js';
import { resolveIP } from './services/ipGeo.js';
import knowledgeRouter from './routes/knowledge.js';
import quoteRouter from './routes/quote.js';
import { startScheduler } from './services/pushScheduler.js';

import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const app = express();
const prisma = new PrismaClient();

function color(code: number): string {
  if (code < 300) return '\x1b[32m';
  if (code < 400) return '\x1b[33m';
  return '\x1b[31m';
}
function methodColor(m: string): string {
  if (m === 'GET') return '\x1b[36m';
  if (m === 'POST') return '\x1b[34m';
  if (m === 'PUT') return '\x1b[33m';
  if (m === 'DELETE') return '\x1b[31m';
  return '\x1b[35m';
}
function dim(s: string): string { return `\x1b[2m${s}\x1b[22m`; }
function bold(s: string): string { return `\x1b[1m${s}\x1b[22m`; }
function R(): string { return '\x1b[0m'; }

app.use((req, res, next) => {
  const start = Date.now();
  const ts = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const method = req.method.padEnd(7);
  const path = req.path;
  const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim()
    || (req.headers['x-real-ip'] as string)
    || req.socket?.remoteAddress
    || '-';
  const ua = (req.headers['user-agent'] as string) || '';

  let bodySummary = '';
  if (['POST', 'PUT', 'PATCH'].includes(req.method) && req.body) {
    try {
      const bodyStr = JSON.stringify(req.body);
      bodySummary = bodyStr.length > 120 ? bodyStr.slice(0, 117) + '...' : bodyStr;
    } catch { bodySummary = '(unparseable)'; }
  }

  let userInfo = '';
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const jwt = require('jsonwebtoken');
      const decoded = jwt.verify(authHeader.substring(7), process.env.JWT_SECRET || 'your-secret-key');
      if (decoded.userId) userInfo = dim(` user=${decoded.userId}`);
      else if (decoded.adminId) userInfo = dim(` admin=${decoded.adminId}`);
    } catch { /* invalid token */ }
  }

  const browser = ua.includes('Chrome') ? 'Chrome' : ua.includes('Firefox') ? 'Firefox' : ua.includes('Safari') ? 'Safari' : '';

  res.on('finish', () => {
    const ms = Date.now() - start;
    const statusColor = color(res.statusCode);
    const mColor = methodColor(req.method);
    const slowMarker = ms > 1000 ? bold('\x1b[31m ⚠ SLOW') : '';
    const icon = res.statusCode < 300 ? '✓' : res.statusCode < 400 ? '↪' : '✗';

    console.log(
      `${dim(ts)} ${mColor}${method}${R()} ${bold(path)}${R()} ` +
      `${statusColor}${res.statusCode}${R()} ${dim(String(ms).padStart(5) + 'ms')}` +
      `${slowMarker}${R()} ` +
      `${dim(ip)}${userInfo}` +
      (bodySummary ? ` ${dim('body=' + bodySummary)}` : '') +
      (browser ? ` ${dim('[' + browser + ']')}` : '') +
      ` ${icon}`
    );
  });

  next();
});
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

// CORS 配置：从环境变量读取允许的来源列表
const CORS_ORIGINS = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map(origin => origin.trim())
  : ['http://localhost:5173', 'http://localhost:3000'];

app.use(cors({
  origin: CORS_ORIGINS,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
}));

// 安全响应头中间件
app.use((req, res, next) => {
  // 防止 MIME 类型嗅探
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // 防止点击劫持
  res.setHeader('X-Frame-Options', 'DENY');
  // 启用 XSS 保护
  res.setHeader('X-XSS-Protection', '1; mode=block');
  // 强制 HTTPS（HSTS）
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  // 内容安全策略
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'");
  // 引用策略控制
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  // 权限策略（禁用敏感设备API）
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  next();
});
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (req as any).prisma = prisma;
  next();
});

app.use('/api/auth', authRouter);
app.use('/api/users', userRouter);
app.use('/api/checkins', checkInRouter);
app.use('/api/notes', noteRouter);
app.use('/api/rewards', rewardRouter);
app.use('/api/reviews', reviewRouter);
app.use('/api/training', trainingRouter);
app.use('/api/blog', blogRouter);
app.use('/api/cms', cmsRouter);
app.use('/api/visitors', visitorRouter);
app.use('/api/notifications', notificationRouter);
app.use('/api/follows', followRouter);
app.use('/api/goals', goalRouter);
app.use('/api/skills', skillRouter);
app.use('/api/push', pushRouter);
app.use('/api/knowledge', knowledgeRouter);
app.use('/api/quotes', quoteRouter);

app.use(async (req, res, next) => {
  if (req.path.startsWith('/api/visitors')) {
    return next();
  }

  // 跳过健康检查、静态资源等自动请求，避免污染访问统计
  const skipPaths = ['/api/health', '/health', '/api/ready', '/api/live', '/readyz', '/livez', '/favicon.ico'];
  if (skipPaths.includes(req.path) || req.path.startsWith('/api/health')) {
    return next();
  }

  const clientIP = req.headers['x-forwarded-for']?.toString().split(',')[0] ||
                   req.headers['x-real-ip']?.toString() ||
                   req.socket?.remoteAddress ||
                   'unknown';

  const cleanIP = clientIP.replace('::ffff:', '');

  const userAgent = req.headers['user-agent']?.toString() || '';
  let browser = 'Unknown';
  let os = 'Unknown';
  let device = 'desktop';
  let country: string | null = null;
  let city: string | null = null;
  let region: string | null = null;
  let lat: number | null = null;
  let lng: number | null = null;

  if (userAgent.includes('Chrome') && !userAgent.includes('Edg')) browser = 'Chrome';
  else if (userAgent.includes('Firefox')) browser = 'Firefox';
  else if (userAgent.includes('Safari') && !userAgent.includes('Chrome')) browser = 'Safari';
  else if (userAgent.includes('Edg')) browser = 'Edge';
  else if (userAgent.includes('Opera') || userAgent.includes('OPR')) browser = 'Opera';

  if (userAgent.includes('Windows')) os = 'Windows';
  else if (userAgent.includes('Mac OS')) os = 'Mac OS';
  else if (userAgent.includes('Linux')) os = 'Linux';
  else if (userAgent.includes('Android')) { os = 'Android'; device = 'mobile'; }
  else if (userAgent.includes('iPhone') || userAgent.includes('iPad')) { os = 'iOS'; device = userAgent.includes('iPad') ? 'tablet' : 'mobile'; }

  // IP 地理位置解析（同步等待结果，确保写入完整数据）
  let geo = null;
  try {
    geo = await resolveIP(cleanIP);
    if (geo) {
      country = geo.country;
      city = geo.city || geo.regionName;
      region = geo.regionName;
      lat = geo.lat;
      lng = geo.lon;
    }
  } catch {
    // 解析失败时保持 null，后续用默认值
  }

  // 本地开发环境兜底
  if (!country && (cleanIP === '127.0.0.1' || cleanIP === '::1' || cleanIP === 'unknown')) {
    country = '本地';
    city = 'localhost';
    lat = 39.9042; lng = 116.4074; // 北京坐标作为默认
  }

  try {
    await prisma.visitor.create({
      data: {
        ip: cleanIP,
        path: req.path,
        browser,
        os,
        device,
        country: country || null,
        city: city || null,
        region: region || null,
        lat: lat || null,
        lng: lng || null,
      },
    });
    console.log(`[Visitor] 📍 ${cleanIP} → ${country || '?'} / ${city || '?'} (${lat?.toFixed(2)},${lng?.toFixed(2)}) ${req.path}`);
  } catch (e) {
    console.error('[Visitor] 记录失败:', e);
  }

  next();
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/', (req, res) => {
  res.json({ message: 'Growth Dashboard API', version: '1.0.0', endpoints: ['/api/auth/login', '/api/users', '/api/checkins'] });
});

app.use(errorHandler);

import os from 'os';

function getLocalIP(): string {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    const nets = interfaces[name];
    if (!nets) continue;
    for (const net of nets) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

const LOCAL_IP = getLocalIP();

app.listen(Number(PORT), HOST, () => {
  console.log('\n╔══════════════════════════════════════════════════╗');
  console.log(`║  🚀 GrowthDashboard API Server                  ║`);
  console.log(`║  ${new Date().toISOString().replace('T', ' ').slice(0, 19).padEnd(46)}║`);
  console.log('╠══════════════════════════════════════════════════╣');
  console.log(`║  🔗 Local:   http://localhost:${String(PORT).padEnd(28)}║`);
  console.log(`║  🔗 Network: http://${LOCAL_IP}:${PORT}${''.padEnd(32 - LOCAL_IP.length - String(PORT).length)}║`);
  console.log(`║  💚 Health:  http://localhost:${PORT}/api/health${''.padEnd(19)}║`);
  console.log(`║  📦 Env:     ${process.env.NODE_ENV || 'development'.padEnd(35)}║`);
  console.log(`║  🗄️  DB:      Prisma (SQLite)${''.padEnd(29)}║`);
  console.log('╠══════════════════════════════════════════════════╣');
  console.log('║  Endpoints:                                       ║');
  console.log('║    POST /api/auth/login          用户登录        ║');
  console.log('║    GET  /api/users/me             当前用户        ║');
  console.log('║    POST /api/checkins             打卡记录        ║');
  console.log('║    GET  /api/notes                 笔记管理        ║');
  console.log('║    GET  /api/blog                  博客文章        ║');
  console.log('║    GET  /api/goals                 目标管理        ║');
  console.log('║    GET  /api/rewards               积分商城        ║');
  console.log('║    GET  /api/knowledge              知识图谱        ║');
  console.log('║    POST /api/push/email            邮件推送        ║');
  console.log('║    POST /api/push/sms              短信推送        ║');
  console.log('║    POST /api/push/wechat           微信推送        ║');
  console.log('╚══════════════════════════════════════════════════╝\n');

  startScheduler();
});

process.on('SIGINT', async () => {
  await prisma.$disconnect();
  process.exit(0);
});

export { app, prisma };