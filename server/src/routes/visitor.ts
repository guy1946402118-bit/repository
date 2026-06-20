import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = Router();
const prisma = new PrismaClient();

router.post('/record', asyncHandler(async (req, res) => {
  const { ip, country, city, device, browser, os, path, lat, lng } = req.body;

  // 如果前端传了 IP，尝试解析地理位置（优先使用前端已解析的数据）
  let finalCountry = country || null;
  let finalCity = city || null;
  let finalLat: number | null = lat || null;
  let finalLng: number | null = lng || null;

  if (!finalLat && ip && ip !== 'localhost' && ip !== 'unknown') {
    try {
      const { resolveIP } = await import('../services/ipGeo.js');
      const geo = await resolveIP(ip);
      if (geo) {
        finalCountry = geo.country;
        finalCity = geo.city || geo.regionName;
        finalLat = geo.lat;
        finalLng = geo.lon;
      }
    } catch { /* ignore */ }
  }

  const visitor = await prisma.visitor.create({
    data: {
      ip: ip || 'unknown',
      country: finalCountry,
      city: finalCity,
      lat: finalLat,
      lng: finalLng,
      device: device || null,
      browser: browser || null,
      os: os || null,
      path: path || '/',
    },
  });

  res.json({ success: true, id: visitor.id });
}));

router.get('/recent', asyncHandler(async (req, res) => {
  const { limit = '20' } = req.query;
  const take = parseInt(limit as string, 10);

  const visitors = await prisma.visitor.findMany({
    where: { path: { not: { startsWith: '/api/health' } } },
    orderBy: { visitedAt: 'desc' },
    take,
  });

  res.json(visitors);
}));

router.get('/stats', asyncHandler(async (req, res) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);

  const notHealthCheck = { path: { not: { startsWith: '/api/health' } } };

  const todayCount = await prisma.visitor.count({
    where: { visitedAt: { gte: today }, ...notHealthCheck },
  });

  const weekCount = await prisma.visitor.count({
    where: { visitedAt: { gte: weekAgo }, ...notHealthCheck },
  });

  const totalCount = await prisma.visitor.count({ where: notHealthCheck });

  const allVisitors = await prisma.visitor.findMany({
    where: notHealthCheck,
    select: { ip: true },
  });
  const uniqueIPs = new Set(allVisitors.map(v => v.ip)).size;

  const topCountries = await prisma.visitor.groupBy({
    by: ['country'],
    where: notHealthCheck,
    _count: { ip: true },
    orderBy: { _count: { ip: 'desc' } },
    take: 5,
  });

  res.json({
    todayCount,
    weekCount,
    totalCount,
    uniqueIPs,
    topCountries,
  });
}));

router.delete('/clear', asyncHandler(async (req, res) => {
  await prisma.visitor.deleteMany({});
  res.json({ success: true, message: 'All visitor records cleared' });
}));

export default router;