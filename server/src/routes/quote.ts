import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = Router();

const getPrisma = (req: AuthRequest) => (req as AuthRequest & { prisma: PrismaClient }).prisma;

router.get('/my', authenticate, asyncHandler(async (req: AuthRequest, res) => {
  const prisma = getPrisma(req);
  const quotes = await prisma.customQuote.findMany({
    where: { userId: req.userId },
    orderBy: { createdAt: 'desc' },
  });
  res.json(quotes);
}));

router.post('/', authenticate, asyncHandler(async (req: AuthRequest, res) => {
  const prisma = getPrisma(req);
  const { text, author, category, tags, source } = req.body;

  if (!text || !text.trim()) {
    res.status(400).json({ error: '名言内容不能为空' });
    return;
  }

  const quote = await prisma.customQuote.create({
    data: {
      userId: req.userId!,
      text: text.trim(),
      author: author?.trim() || null,
      category: category || 'motivation',
      tags: JSON.stringify(tags || []),
      source: source?.trim() || null,
    },
  });

  res.json(quote);
}));

router.put('/:id', authenticate, asyncHandler(async (req: AuthRequest, res) => {
  const prisma = getPrisma(req);
  const { text, author, category, tags, source } = req.body;

  if (!text || !text.trim()) {
    res.status(400).json({ error: '名言内容不能为空' });
    return;
  }

  const quote = await prisma.customQuote.update({
    where: { id: String(req.params.id), userId: req.userId },
    data: {
      text: text.trim(),
      author: author?.trim() || null,
      category: category || 'motivation',
      tags: JSON.stringify(tags || []),
      source: source?.trim() || null,
    },
  });
  res.json(quote);
}));

router.delete('/:id', authenticate, asyncHandler(async (req: AuthRequest, res) => {
  const prisma = getPrisma(req);
  await prisma.customQuote.delete({
    where: { id: String(req.params.id), userId: req.userId },
  });
  res.json({ success: true });
}));

export default router;
