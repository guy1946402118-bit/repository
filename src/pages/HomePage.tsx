import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Line } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler } from 'chart.js';
import { motion, AnimatePresence } from 'framer-motion';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { useCheckInStore } from '../stores/checkInStore';
import { checkInApi, rewardApi, type CheckIn } from '../lib/api';
import { getRankByPoints } from '../lib/ranks';
import { getDailyQuote, getRandomQuote, setEnabledSources, getEnabledSources, mergeCustomQuotes, addLocalCustomQuote, removeLocalCustomQuote } from '../lib/quotes';
import type { Quote, BookSource } from '../lib/quotes';
import { quoteApi } from '../lib/api';
import { useUserStore } from '../stores/userStore';
import { useTranslation } from 'react-i18next';
import { getDateLocale } from '../i18n/config';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler);

/* ===== 动画变体定义 ===== */
// 卡片入场动画 - 交错出现
const cardVariants = {
  hidden: { opacity: 0, y: 30, scale: 0.95 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      delay: i * 0.1,
      duration: 0.5,
      ease: [0.25, 0.46, 0.45, 0.94] as const,
    },
  }),
};

// 子元素交错动画
const staggerContainer = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.2,
    },
  },
};

// 快速访问图标悬停效果
const iconHover = {
  rest: { scale: 1 },
  hover: {
    scale: 1.15,
    transition: { duration: 0.3, ease: 'easeOut' as const },
  },
};

// 获取问候语（根据时间段）
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getGreeting = (t: any): string => {
  const hour = new Date().getHours();
  if (hour < 6) return t('home.greeting.night', '夜深了，注意休息');
  if (hour < 12) return t('home.greeting.morning', '早上好，新的一天开始了');
  if (hour < 14) return t('home.greeting.noon', '中午好，适当休息一下');
  if (hour < 18) return t('home.greeting.afternoon', '下午好，继续加油');
  return t('home.greeting.evening', '晚上好，今天辛苦了');
};

// 获取激励语句
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getMotivationalQuote = (t: any): string => {
  const quotes = [
    t('home.motivation.q1', '每一天都是新的起点'),
    t('home.motivation.q2', '坚持就是胜利'),
    t('home.motivation.q3', '今天的努力是明天的收获'),
    t('home.motivation.q4', '小步快跑，持续进步'),
    t('home.motivation.q5', '你比自己想象的更强大'),
  ];
  return quotes[new Date().getDate() % quotes.length];
};

export function HomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const todayCheckIns = useCheckInStore(state => state.todayCheckIns);
  const loadTodayCheckIns = useCheckInStore(state => state.loadTodayCheckIns);
  const [totalPoints, setTotalPoints] = useState(0);
  const [streak, setStreak] = useState(0);
  const [rewards, setRewards] = useState<{ name: string; pointsCost: number }[]>([]);
  const [quote, setQuote] = useState<Quote>(getDailyQuote());
  const [activeSources, setActiveSources] = useState<BookSource[]>(() => getEnabledSources());
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingQuote, setEditingQuote] = useState<Quote | null>(null);
  const [newQuoteText, setNewQuoteText] = useState('');
  const [newQuoteAuthor, setNewQuoteAuthor] = useState('');
  const [newQuoteCategory, setNewQuoteCategory] = useState<string>('motivation');
  const currentUser = useUserStore(state => state.currentUser);
  const [weeklyData, setWeeklyData] = useState<number[]>([]);
  const [categoryData, setCategoryData] = useState<{ label: string; value: number; color: string; total: number }[]>([]);
  const [currentTime, setCurrentTime] = useState(new Date());
  const chartContainerRef = useRef<HTMLDivElement>(null);

  // 动画进度状态
  const [animatedProgress, setAnimatedProgress] = useState<{ [key: string]: number }>({});

  const categories = useMemo(() => [
    { key: 'HEALTH', label: t('lifeflow.dimensions.health', '健康'), icon: '❤️', points: 10, color: '#FF6B6B' },
    { key: 'STUDY', label: t('lifeflow.dimensions.study', '学习'), icon: '📚', points: 15, color: '#4ECDC4' },
    { key: 'WORK', label: t('lifeflow.dimensions.work', '工作'), icon: '💼', points: 15, color: '#45B7D1' },
    { key: 'DISCIPLINE', label: t('lifeflow.dimensions.discipline', '自律'), icon: '🎯', points: 20, color: '#96CEB4' },
    { key: 'REVIEW', label: t('lifeflow.dimensions.review', '复盘'), icon: '📝', points: 25, color: '#FFEAA7' },
  ], [t]);

  const [chartColors, setChartColors] = useState({
    accent: '#39ff14',
    accentDim: 'rgba(57, 255, 20, 0.1)',
    accentGlow: 'rgba(57, 255, 20, 0.3)',
    bgPrimary: '#0a0a0f',
  });

  // 更新图表颜色主题
  const updateChartColors = useCallback(() => {
    const root = document.documentElement;
    const style = getComputedStyle(root);
    setChartColors({
      accent: style.getPropertyValue('--matrix-green').trim() || '#39ff14',
      accentDim: style.getPropertyValue('--accent-dim').trim() || 'rgba(57, 255, 20, 0.1)',
      accentGlow: style.getPropertyValue('--matrix-green-dim').trim() || 'rgba(57, 255, 20, 0.3)',
      bgPrimary: style.getPropertyValue('--bg-primary').trim() || '#0a0a0f',
    });
  }, []);

  useEffect(() => {
    updateChartColors();
    const observer = new MutationObserver(updateChartColors);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, [updateChartColors]);

  // 随机切换名言
  const randomQuote = useCallback(() => {
    setQuote(getRandomQuote());
  }, []);

  // 切换书源
  const toggleSource = useCallback((source: BookSource) => {
    const next = activeSources.includes(source)
      ? activeSources.filter(s => s !== source)
      : [...activeSources, source];
    if (next.length === 0) return;
    setActiveSources(next);
    setEnabledSources(next);
    setQuote(getDailyQuote());
  }, [activeSources]);

  // 加载自定义名言
  const loadCustomQuotes = useCallback(async () => {
    if (!currentUser) return;
    try {
      const data = await quoteApi.getMyQuotes();
      mergeCustomQuotes(data);
      setQuote(getDailyQuote());
    } catch {
      // ignore
    }
  }, [currentUser]);

  // 打开添加弹窗
  const openAddModal = useCallback(() => {
    setEditingQuote(null);
    setNewQuoteText('');
    setNewQuoteAuthor('');
    setNewQuoteCategory('motivation');
    setShowAddModal(true);
  }, []);

  // 打开编辑弹窗
  const openEditModal = useCallback((q: Quote) => {
    setEditingQuote(q);
    setNewQuoteText(q.text);
    setNewQuoteAuthor(q.author === '我' ? '' : q.author);
    setNewQuoteCategory(q.category);
    setShowAddModal(true);
  }, []);

  // 保存名言
  const saveCustomQuote = useCallback(async () => {
    if (!newQuoteText.trim()) return;
    const quoteData = {
      text: newQuoteText.trim(),
      author: newQuoteAuthor.trim() || undefined,
      category: newQuoteCategory,
      tags: [],
    };
    try {
      if (editingQuote && String(editingQuote.id).length > 5) {
        await quoteApi.update(String(editingQuote.id), quoteData);
      } else {
        await quoteApi.create(quoteData);
      }
      await loadCustomQuotes();
    } catch {
      const localQ = addLocalCustomQuote({ ...quoteData, author: quoteData.author || '我', category: quoteData.category as Quote['category'], tags: [] });
      setQuote(localQ);
    }
    setShowAddModal(false);
  }, [newQuoteText, newQuoteAuthor, newQuoteCategory, editingQuote, loadCustomQuotes]);

  // 删除名言
  const deleteCustomQuote = useCallback(async (id: number) => {
    if (String(id).length > 5) {
      try {
        await quoteApi.delete(String(id));
      } catch {
        // ignore
      }
    }
    removeLocalCustomQuote(id);
    setQuote(getDailyQuote());
  }, []);


  // 加载统计数据
  const loadStats = useCallback(async () => {
    try {
      const stats = await checkInApi.getStats();
      setTotalPoints(stats.totalPoints);
      setStreak(stats.streak);
      const rewardData = await rewardApi.getAll();
      setRewards(rewardData.filter(r => !r.redeemed).slice(0, 4));

      const weekly = await checkInApi.getWeekly();
      if (weekly && weekly.length > 0) {
        setWeeklyData(weekly.map(d => d.count || 0));
      } else {
        setWeeklyData(Array(7).fill(0));
      }

      // 计算分类数据（含总数用于百分比）
      const catCounts: Record<string, number> = {};
      let totalCount = 0;
      const allCheckins = await checkInApi.getAll();
      if (Array.isArray(allCheckins) && allCheckins.length > 0) {
        allCheckins.forEach((c: CheckIn) => {
          catCounts[c.category] = (catCounts[c.category] || 0) + 1;
          totalCount++;
        });
      }
      setCategoryData(categories.map(c => ({
        label: c.label,
        value: catCounts[c.key] || 0,
        color: c.color,
        total: totalCount,
      })));

      // 触发分类进度条动画
      setTimeout(() => {
        const progressMap: { [key: string]: number } = {};
        categories.forEach(cat => {
          progressMap[cat.key] = totalCount > 0 ? (catCounts[cat.key] || 0) / totalCount : 0;
        });
        setAnimatedProgress(progressMap);
      }, 300);
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const init = async () => {
      await loadTodayCheckIns?.();
      await loadStats?.();
      await loadCustomQuotes?.();
    };
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 实时更新时间
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const rank = getRankByPoints(totalPoints);

  // 图表配置选项
  const lineChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: chartColors.bgPrimary,
        titleColor: chartColors.accent,
        bodyColor: 'rgba(255,255,255,0.9)',
        borderColor: chartColors.accent,
        borderWidth: 2,
        cornerRadius: 12,
        padding: 14,
        titleFont: { size: 14, weight: 'bold' as const },
        bodyFont: { size: 13 },
        displayColors: true,
        boxPadding: 8,
        callbacks: {
          title: (items: { label: string }[]) => items[0]?.label || '',
          label: (context: { parsed: { y: number } }) => `${t('home.checkinCount', '打卡次数')}: ${context.parsed.y}`,
        },
      },
    },
    scales: {
      x: {
        grid: { color: chartColors.accentDim, drawBorder: false },
        ticks: {
          color: chartColors.accentGlow,
          font: { size: 12, family: "'Courier New'" },
          padding: 8,
        },
      },
      y: {
        min: 0,
        max: Math.max(5, ...weeklyData) + 1,
        grid: { color: chartColors.accentDim, drawBorder: false },
        ticks: { color: chartColors.accentGlow, font: { size: 12, family: "'Courier New'" }, stepSize: 1 },
      },
    },
    interaction: { intersect: false, mode: 'index' as const },
  };

  // 时间格式化
  const formatTime = (date: Date) => {
    return date.toLocaleTimeString(getDateLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  // 日期格式化
  const formatDate = (date: Date) => {
    return date.toLocaleDateString(getDateLocale(), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
  };

  // 本周完成度百分比
  const weekProgress = Math.min((todayCheckIns.length / 5) * 100, 100);

  // 获取来源颜色配置
  const getSourceStyle = (source: string) => {
    const sourceConfig: Record<string, { bg: string; color: string; border: string }> = {
      '原子习惯': { bg: 'rgba(255,107,107,0.15)', color: '#FF6B6B', border: 'rgba(255,107,107,0.3)' },
      '纳瓦尔宝典': { bg: 'rgba(0,240,255,0.15)', color: '#00f0ff', border: 'rgba(0,240,255,0.3)' },
      '原则': { bg: 'rgba(255,215,0,0.15)', color: '#FFD700', border: 'rgba(255,215,0,0.3)' },
      '自定义': { bg: 'rgba(138,43,226,0.15)', color: '#da70d6', border: 'rgba(218,112,214,0.3)' },
    };
    return sourceConfig[source] || { bg: 'rgba(57,255,20,0.1)', color: '#39ff14', border: 'rgba(57,255,20,0.25)' };
  };

  // 涟漪效果处理
  const createRipple = (e: React.MouseEvent<HTMLButtonElement>) => {
    const button = e.currentTarget;
    const rect = button.getBoundingClientRect();
    const ripple = document.createElement('span');
    const size = Math.max(rect.width, rect.height);
    ripple.style.cssText = `
      position: absolute;
      width: ${size}px;
      height: ${size}px;
      left: ${e.clientX - rect.left - size / 2}px;
      top: ${e.clientY - rect.top - size / 2}px;
      background: rgba(255,255,255,0.3);
      border-radius: 50%;
      transform: scale(0);
      animation: rippleEffect 0.6s ease-out forwards;
      pointer-events: none;
    `;
    button.style.position = 'relative';
    button.style.overflow = 'hidden';
    button.appendChild(ripple);
    setTimeout(() => ripple.remove(), 600);
  };

  return (
    <div className="dashboard-container" style={{
      width: '100%',
      minHeight: '100vh',
      position: 'relative',
    }}>
      {/* 扫描线动画 */}
      <div style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: '3px',
        background: 'linear-gradient(90deg, transparent, var(--matrix-green), transparent)',
        animation: 'scanlineMove 4s linear infinite',
        opacity: 0.4,
        pointerEvents: 'none',
        zIndex: 10,
      }} />

      {/* 主容器 */}
      <div style={{
        padding: 'clamp(16px, 4vw, 32px)',
        maxWidth: '1600px',
        margin: '0 auto',
      }} className="container-padding">

        {/* ========== 1. Hero 区 - 顶部欢迎横幅 ========== */}
        <motion.div
          custom={0}
          variants={cardVariants}
          initial="hidden"
          animate="visible"
          className="glass-card-premium"
          style={{
            marginBottom: 'clamp(16px, 3vw, 28px)',
            padding: 'clamp(20px, 3vw, 32px) clamp(24px, 4vw, 40px)',
            borderRadius: 'var(--radius-xl)',
            background: 'linear-gradient(135deg, var(--glass-bg) 0%, rgba(57,255,20,0.05) 50%, var(--glass-bg) 100%)',
            border: '1px solid var(--glass-border)',
            boxShadow: 'var(--shadow-glow-md), inset 0 1px 0 rgba(255,255,255,0.05)',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {/* Hero 背景装饰 */}
          <div style={{
            position: 'absolute',
            top: '-50%',
            right: '-20%',
            width: '400px',
            height: '400px',
            background: 'radial-gradient(circle, var(--matrix-green) 0%, transparent 70%)',
            opacity: 0.04,
            pointerEvents: 'none',
          }} />
          <div style={{
            position: 'absolute',
            bottom: '-30%',
            left: '-10%',
            width: '300px',
            height: '300px',
            background: 'radial-gradient(circle, #00f0ff 0%, transparent 70%)',
            opacity: 0.03,
            pointerEvents: 'none',
          }} />

          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 'clamp(12px, 2vw, 24px)',
            position: 'relative',
            zIndex: 1,
          }}>
            {/* 左侧：欢迎语 + 激励语句 */}
            <div>
              {/* 问候语 */}
              <motion.h1
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.6, delay: 0.2 }}
                className="gradient-text"
                style={{
                  fontSize: 'clamp(22px, 4vw, 32px)',
                  fontWeight: '800',
                  margin: 0,
                  fontFamily: "'Courier New', monospace",
                  letterSpacing: '1px',
                  lineHeight: 1.2,
                  background: 'var(--gradient-hero)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text',
                }}
              >
                {getGreeting(t)} ✨
              </motion.h1>

              {/* 激励语句 */}
              <motion.p
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.6, delay: 0.35 }}
                style={{
                  fontSize: 'clamp(13px, 2vw, 16px)',
                  color: 'var(--text-secondary)',
                  marginTop: '8px',
                  fontFamily: "'Courier New', monospace",
                  letterSpacing: '0.5px',
                  fontStyle: 'italic',
                }}
              >
                "{getMotivationalQuote(t)}"
              </motion.p>

              {/* 副标题 */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.6, delay: 0.5 }}
                style={{
                  fontSize: 'clamp(11px, 1.5vw, 13px)',
                  color: 'var(--text-muted)',
                  marginTop: '6px',
                  fontFamily: "'Courier New', monospace",
                  letterSpacing: '1px',
                }}
              >
                {`${t('home.title')} · ${t('home.subtitle')} · ${t('home.realtimeMonitor', '实时监控')}`}
              </motion.div>
            </div>

            {/* 右侧：时间显示 + 小型名言 */}
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, delay: 0.3 }}
              style={{
                textAlign: 'right',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
                gap: '4px',
              }}
            >
              {/* 大号时间 */}
              <div className="time-display" style={{
                fontSize: 'clamp(28px, 5vw, 48px)',
                fontWeight: '700',
                color: '#00f0ff',
                fontFamily: "'Courier New', monospace",
                letterSpacing: 'clamp(2px, 0.5vw, 4px)',
                lineHeight: 1,
                textShadow: '0 0 20px rgba(0,240,255,0.4)',
              }}>
                {formatTime(currentTime)}
              </div>
              {/* 日期 */}
              <div style={{
                fontSize: 'clamp(11px, 1.5vw, 14px)',
                color: 'var(--text-muted)',
                fontFamily: "'Courier New', monospace",
                letterSpacing: '0.5px',
              }}>
                {formatDate(currentTime)}
              </div>
              {/* 小型励志语 */}
              <motion.div
                key={currentTime.getMinutes()}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                style={{
                  marginTop: '8px',
                  padding: '6px 14px',
                  background: 'var(--accent-dim)',
                  borderRadius: 'var(--radius-full)',
                  border: '1px solid var(--border-accent)',
                  fontSize: 'clamp(10px, 1.2vw, 12px)',
                  color: 'var(--matrix-green)',
                  fontFamily: "'Courier New', monospace",
                  maxWidth: '280px',
                }}
              >
                💡 {quote.text.length > 30 ? quote.text.slice(0, 30) + '...' : quote.text}
              </motion.div>
            </motion.div>
          </div>
        </motion.div>

        {/* ========== 统计卡片区 ========== */}
        <motion.div
          custom={1}
          variants={cardVariants}
          initial="hidden"
          animate="visible"
          className="stats-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))',
            gap: 'clamp(12px, 2vw, 18px)',
            marginBottom: 'clamp(16px, 3vw, 24px)',
          }}
        >
          {[
            { icon: '🔥', label: t('home.stats.streak'), value: streak, unit: t('home.stats.days', '天'), color: '#FF6B6B', glow: 'rgba(255,107,107,0.4)' },
            { icon: '⭐', label: t('home.stats.points'), value: totalPoints, unit: t('home.stats.pointsUnit', '分'), color: '#FFD700', glow: 'rgba(255,215,0,0.4)' },
            { icon: rank.icon, label: t('home.stats.rank'), value: rank.nameCn, unit: '', color: rank.color, glow: `${rank.color}40` },
            { icon: '✅', label: t('home.stats.checkins'), value: todayCheckIns.length, unit: '/5', color: '#00ff88', glow: 'rgba(0,255,136,0.4)' },
          ].map((stat, idx) => (
            <motion.div
              key={idx}
              whileHover={{ y: -4, boxShadow: `0 12px 32px ${stat.glow}` }}
              whileTap={{ scale: 0.97 }}
              className="cyber-border stat-card-hfish glass-card-premium"
              style={{
                padding: 'clamp(18px, 3vw, 24px) clamp(16px, 2vw, 20px)',
                textAlign: 'center',
                position: 'relative',
                overflow: 'hidden',
                borderRadius: 'var(--radius-lg)',
                background: 'var(--bg-card)',
                border: '1px solid var(--glass-border)',
                cursor: 'default',
                '--hover-color': stat.glow,
              } as React.CSSProperties}
            >
              {/* 背景光效 */}
              <div style={{
                position: 'absolute',
                top: '-50%',
                left: '-50%',
                width: '200%',
                height: '200%',
                background: `radial-gradient(circle, ${stat.glow} 0%, transparent 70%)`,
                opacity: 0.12,
                pointerEvents: 'none',
                transition: 'opacity 0.3s ease',
              }} />

              {/* 图标 */}
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 200, damping: 15, delay: 0.3 + idx * 0.1 }}
                style={{
                  fontSize: 'clamp(28px, 4vw, 38px)',
                  marginBottom: '8px',
                  filter: 'drop-shadow(0 0 8px currentColor)',
                }}
              >
                {typeof stat.value === 'number' ? (
                  <span style={{ color: stat.color, fontSize: 'clamp(26px, 4vw, 38px)', fontWeight: '700', fontFamily: "'Courier New', monospace" }}>
                    <AnimatedNumber value={stat.value} />
                  </span>
                ) : (
                  <span style={{ color: stat.color, fontSize: 'clamp(20px, 3vw, 26px)', fontWeight: '700', fontFamily: "'Courier New', monospace" }}>
                    {stat.value}
                  </span>
                )}
              </motion.div>

              {/* 标签 */}
              <div style={{
                fontSize: 'clamp(12px, 1.5vw, 14px)',
                color: 'var(--text-secondary)',
                fontWeight: '500',
                fontFamily: "'Courier New', monospace",
                letterSpacing: '0.5px',
              }}>
                {stat.icon} {stat.label}
                {stat.unit && <span style={{ marginLeft: '4px', color: stat.color }}>{stat.unit}</span>}
              </div>
            </motion.div>
          ))}
        </motion.div>

        {/* ========== 主要内容区（三列布局） ========== */}
        <motion.div
          custom={2}
          variants={cardVariants}
          initial="hidden"
          animate="visible"
          className="main-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))',
            gap: 'clamp(14px, 2.5vw, 20px)',
            marginBottom: 'clamp(16px, 3vw, 24px)',
            alignItems: 'stretch',
          }}
          ref={chartContainerRef}
        >

          {/* ========== 左侧：趋势图卡片（升级版） ========== */}
          <motion.div
            whileHover={{ boxShadow: 'var(--shadow-glow-md)' }}
            className="glass-card-premium cyber-border"
            style={{
              padding: 'clamp(18px, 3vw, 24px)',
              minWidth: 0,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              borderRadius: 'var(--radius-xl)',
              position: 'relative',
            }}
          >
            {/* 渐变背景装饰 */}
            <div style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: '120px',
              background: 'linear-gradient(180deg, rgba(57,255,20,0.06) 0%, transparent 100%)',
              pointerEvents: 'none',
            }} />

            {/* 标题栏 */}
            <div style={{
              fontSize: 'clamp(14px, 2vw, 16px)',
              fontWeight: '600',
              color: 'var(--matrix-green)',
              marginBottom: 'clamp(14px, 2vw, 18px)',
              fontFamily: "'Courier New', monospace",
              letterSpacing: '1px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              flexShrink: 0,
              position: 'relative',
              zIndex: 1,
            }}>
              <motion.span
                animate={{ rotate: [0, 10, -10, 0] }}
                transition={{ duration: 2, repeat: Infinity, repeatDelay: 3 }}
                style={{ display: 'inline-block' }}
              >
                📈
              </motion.span>
              <span className="gradient-text" style={{
                background: 'var(--gradient-hero)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}>
                {t('home.weeklyTrend', '近 7 天打卡趋势')}
              </span>
              <span style={{
                fontSize: 'clamp(10px, 1.2vw, 11px)',
                color: 'var(--text-muted)',
                fontWeight: '400',
                padding: '2px 8px',
                background: 'var(--accent-dim)',
                borderRadius: 'var(--radius-full)',
              }}>{t('home.dataAnalysis', '数据分析')}</span>
            </div>

            {/* 图表区域 */}
            <div style={{
              flex: 1,
              minHeight: 0,
              position: 'relative',
              zIndex: 1,
            }}>
              <Line data={{
                labels: [
                  t('home.mon','周一'),
                  t('home.tue','周二'),
                  t('home.wed','周三'),
                  t('home.thu','周四'),
                  t('home.fri','周五'),
                  t('home.sat','周六'),
                  t('home.sun','周日')
                ],
                datasets: [{
                  data: weeklyData.length ? weeklyData : Array(7).fill(0),
                  borderColor: chartColors.accent,
                  backgroundColor: (ctx: { chart: { ctx: CanvasRenderingContext2D; chartArea?: { bottom: number; top: number; left: number; right: number } } }) => {
                    const gradient = ctx.chart.ctx.createLinearGradient(0, ctx.chart.chartArea?.top || 0, 0, ctx.chart.chartArea?.bottom || 300);
                    gradient.addColorStop(0, 'rgba(57,255,20,0.25)');
                    gradient.addColorStop(0.5, 'rgba(57,255,20,0.08)');
                    gradient.addColorStop(1, 'rgba(57,255,20,0)');
                    return gradient;
                  },
                  borderWidth: 3,
                  fill: true,
                  tension: 0.4,
                  pointBackgroundColor: chartColors.accent,
                  pointBorderColor: chartColors.bgPrimary,
                  pointBorderWidth: 3,
                  pointRadius: 5,
                  pointHoverRadius: 8,
                  pointHoverBackgroundColor: '#fff',
                  pointHoverBorderColor: chartColors.accent,
                  pointHoverBorderWidth: 3,
                }],
              }} options={lineChartOptions} />
            </div>

            {/* 底部统计摘要 */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-around',
              marginTop: '16px',
              paddingTop: '14px',
              borderTop: '1px solid var(--border-light)',
              position: 'relative',
              zIndex: 1,
            }}>
              {[
                { label: t('home.weekTotal', '本周总计'), value: weeklyData.reduce((a, b) => a + b, 0), color: 'var(--matrix-green)' },
                { label: t('home.avgDaily', '日均'), value: (weeklyData.reduce((a, b) => a + b, 0) / 7).toFixed(1), color: '#00f0ff' },
                { label: t('home.peakDay', '峰值'), value: Math.max(...weeklyData), color: '#ffd93d' },
              ].map((item, idx) => (
                <div key={idx} style={{ textAlign: 'center' }}>
                  <div className="stat-number" style={{
                    fontSize: 'clamp(16px, 2.5vw, 22px)',
                    fontWeight: '700',
                    color: item.color,
                    fontFamily: "'Courier New', monospace",
                  }}>
                    {item.value}
                  </div>
                  <div style={{
                    fontSize: 'clamp(10px, 1.2vw, 11px)',
                    color: 'var(--text-muted)',
                    fontFamily: "'Courier New', monospace",
                    marginTop: '2px',
                  }}>
                    {item.label}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>

          {/* ========== 中间：分类分布可视化（水平进度条组） ========== */}
          <motion.div
            whileHover={{ boxShadow: 'var(--shadow-glow-md)' }}
            className="glass-card-premium cyber-border"
            style={{
              padding: 'clamp(18px, 3vw, 24px)',
              minWidth: 0,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              borderRadius: 'var(--radius-xl)',
            }}
          >
            {/* 标题栏 */}
            <div style={{
              fontSize: 'clamp(14px, 2vw, 16px)',
              fontWeight: '600',
              color: 'var(--matrix-green)',
              marginBottom: 'clamp(14px, 2vw, 18px)',
              fontFamily: "'Courier New', monospace",
              letterSpacing: '1px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              flexShrink: 0,
            }}>
              <motion.span
                animate={{ rotate: [0, 15, -15, 0] }}
                transition={{ duration: 2.5, repeat: Infinity, repeatDelay: 4 }}
                style={{ display: 'inline-block' }}
              >
                📊
              </motion.span>
              <span className="gradient-text" style={{
                background: 'var(--gradient-cool)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}>
                {t('home.categoryDist', '分类占比')}
              </span>
              <span style={{
                fontSize: 'clamp(10px, 1.2vw, 11px)',
                color: 'var(--text-muted)',
                fontWeight: '400',
                padding: '2px 8px',
                background: 'var(--accent-dim)',
                borderRadius: 'var(--radius-full)',
              }}>{t('home.categoryTag', '分类')}</span>
            </div>

            {/* 进度条列表 */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 'clamp(12px, 2vw, 16px)' }}>
              {categoryData.every(d => d.value === 0) ? (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  style={{ color: 'var(--text-muted)', fontFamily: "'Courier New'", fontSize: 'clamp(12px, 1.5vw, 14px)', textAlign: 'center', padding: '20px' }}
                >
                  <div style={{ fontSize: 'clamp(32px, 5vw, 48px)', marginBottom: '12px' }}>📭</div>
                  {t('home.noCategoryData', '暂无分类数据')}
                  <br />
                  <span style={{ fontSize: 'clamp(11px, 1.3vw, 13px)', color: 'var(--text-muted)', opacity: 0.7 }}>
                    {t('home.goToCheckin', '去打卡页面开始记录')}
                  </span>
                </motion.div>
              ) : (
                categoryData.map((cat, idx) => {
                  const percentage = cat.total > 0 ? ((cat.value / cat.total) * 100).toFixed(1) : '0.0';
                  const animPercent = animatedProgress[categories[idx]?.key] || 0;

                  return (
                    <motion.div
                      key={cat.label}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.4 + idx * 0.1, duration: 0.4 }}
                      style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}
                    >
                      {/* 分类标签行 */}
                      <div style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 'clamp(12px, 1.5vw, 13px)',
                      }}>
                        <span style={{
                          color: 'var(--text-primary)',
                          fontWeight: '500',
                          fontFamily: "'Courier New', monospace",
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}>
                          <span style={{
                            width: '10px',
                            height: '10px',
                            borderRadius: '50%',
                            background: cat.color,
                            boxShadow: `0 0 8px ${cat.color}60`,
                            display: 'inline-block',
                          }} />
                          {cat.label}
                        </span>
                        <motion.span
                          key={`percent-${idx}-${percentage}`}
                          initial={{ opacity: 0, scale: 0.8 }}
                          animate={{ opacity: 1, scale: 1 }}
                          style={{
                            color: cat.color,
                            fontWeight: '700',
                            fontFamily: "'Courier New', monospace",
                            fontSize: 'clamp(13px, 1.6vw, 15px)',
                          }}
                        >
                          {cat.value} <span style={{ fontSize: '0.85em', opacity: 0.7 }}>({percentage}%)</span>
                        </motion.span>
                      </div>

                      {/* 进度条 */}
                      <div style={{
                        width: '100%',
                        height: 'clamp(8px, 1vw, 10px)',
                        background: 'var(--bg-tertiary)',
                        borderRadius: 'var(--radius-full)',
                        overflow: 'hidden',
                        position: 'relative',
                      }}>
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${animPercent * 100}%` }}
                          transition={{ duration: 1, delay: 0.5 + idx * 0.1, ease: [0.25, 0.46, 0.45, 0.94] }}
                          style={{
                            height: '100%',
                            background: `linear-gradient(90deg, ${cat.color}, ${cat.color}cc)`,
                            borderRadius: 'var(--radius-full)',
                            boxShadow: `0 0 10px ${cat.color}50`,
                            position: 'relative',
                          }}
                        >
                          {/* 进度条光泽 */}
                          <div style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            right: 0,
                            bottom: 0,
                            background: 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.25) 50%, transparent 100%)',
                            animation: 'shimmer 2s infinite',
                          }} />
                        </motion.div>
                      </div>
                    </motion.div>
                  );
                })
              )}
            </div>
          </motion.div>

          {/* ========== 右侧：快速访问区（图标网格） ========== */}
          <motion.div
            whileHover={{ boxShadow: 'var(--shadow-glow-md)' }}
            className="glass-card-premium cyber-border"
            style={{
              padding: 'clamp(18px, 3vw, 24px)',
              minWidth: 0,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              borderRadius: 'var(--radius-xl)',
            }}
          >
            {/* 标题栏 */}
            <div style={{
              fontSize: 'clamp(14px, 2vw, 16px)',
              fontWeight: '600',
              color: 'var(--matrix-green)',
              marginBottom: 'clamp(14px, 2vw, 18px)',
              fontFamily: "'Courier New', monospace",
              letterSpacing: '1px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              flexShrink: 0,
            }}>
              <motion.span
                animate={{ rotate: [0, -10, 10, 0] }}
                transition={{ duration: 2, repeat: Infinity, repeatDelay: 3.5 }}
                style={{ display: 'inline-block' }}
              >
                ⚡
              </motion.span>
              <span className="gradient-text" style={{
                background: 'var(--gradient-warm)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}>
                {t('home.quickAccess', '快捷入口')}
              </span>
              <span style={{
                fontSize: 'clamp(10px, 1.2vw, 11px)',
                color: 'var(--text-muted)',
                fontWeight: '400',
                padding: '2px 8px',
                background: 'var(--accent-dim)',
                borderRadius: 'var(--radius-full)',
              }}>{t('home.quickAccessTag', '快捷入口')}</span>
            </div>

            {/* 图标网格 2x3 / 3x2 */}
            <motion.div
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
              style={{
                flex: 1,
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: 'clamp(12px, 2vw, 16px)',
                placeContent: 'center',
              }}
            >
              {[
                { label: t('home.quickCheckin', '立即打卡'), icon: '✅', path: '/checkin', color: '#00ff88', bgColor: 'rgba(0,255,136,0.1)' },
                { label: t('home.viewGoals', '查看目标'), icon: '🎯', path: '/goals', color: '#00f0ff', bgColor: 'rgba(0,240,255,0.1)' },
                { label: t('home.rewardsShop', '积分商城'), icon: '🛒', path: '/rewards', color: '#ffd93d', bgColor: 'rgba(255,217,61,0.1)' },
                { label: t('home.leaderboard', '排行榜'), icon: '🏆', path: '/leaderboard', color: '#ff6b6b', bgColor: 'rgba(255,107,107,0.1)' },
                { label: t('home.statsDetail', '数据统计'), icon: '📊', path: '/stats', color: '#c084fc', bgColor: 'rgba(192,132,252,0.1)' },
                { label: t('home.settings', '设置'), icon: '⚙️', path: '/settings', color: '#88ffcc', bgColor: 'rgba(136,255,204,0.1)' },
              ].map((item, idx) => (
                <motion.button
                  key={idx}
                  variants={iconHover}
                  initial="rest"
                  whileHover="hover"
                  whileTap={{ scale: 0.92 }}
                  onClick={(e) => { createRipple(e); navigate(item.path); }}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '10px',
                    padding: 'clamp(16px, 3vw, 24px) clamp(12px, 2vw, 20px)',
                    borderRadius: 'var(--radius-lg)',
                    border: `1.5px solid ${item.color}25`,
                    background: item.bgColor,
                    cursor: 'pointer',
                    transition: 'all var(--duration-normal) var(--ease-smooth)',
                    position: 'relative',
                    overflow: 'hidden',
                    outline: 'none',
                    minHeight: '44px', // 触摸友好最小尺寸
                    WebkitTapHighlightColor: 'transparent',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = item.color;
                    e.currentTarget.style.boxShadow = `0 0 24px ${item.color}30, 0 0 48px ${item.color}15`;
                    e.currentTarget.style.background = `${item.color}18`;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = `${item.color}25`;
                    e.currentTarget.style.boxShadow = 'none';
                    e.currentTarget.style.background = item.bgColor;
                  }}
                >
                  {/* 光晕背景 */}
                  <div style={{
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    width: '80px',
                    height: '80px',
                    borderRadius: '50%',
                    background: `radial-gradient(circle, ${item.color}20 0%, transparent 70%)`,
                    transform: 'translate(-50%, -50%) scale(0)',
                    transition: 'transform 0.4s var(--ease-spring)',
                    pointerEvents: 'none',
                  }} className="glow-bg" />

                  {/* 圆形图标背景 */}
                  <motion.div
                    layoutId={`icon-bg-${idx}`}
                    style={{
                      width: 'clamp(44px, 7vw, 56px)',
                      height: 'clamp(44px, 7vw, 56px)',
                      borderRadius: '50%',
                      background: `linear-gradient(135deg, ${item.color}30, ${item.color}10)`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 'clamp(22px, 4vw, 28px)',
                      boxShadow: `0 4px 16px ${item.color}25`,
                      position: 'relative',
                      zIndex: 1,
                    }}
                  >
                    {item.icon}
                  </motion.div>

                  {/* 标签文字 */}
                  <span style={{
                    fontSize: 'clamp(11px, 1.5vw, 13px)',
                    fontWeight: '600',
                    color: item.color,
                    fontFamily: "'Courier New', monospace",
                    letterSpacing: '0.5px',
                    position: 'relative',
                    zIndex: 1,
                  }}>
                    {item.label}
                  </span>
                </motion.button>
              ))}
            </motion.div>
          </motion.div>
        </motion.div>

        {/* ========== 每日金句区域（升级版） ========== */}
        <motion.div
          custom={3}
          variants={cardVariants}
          initial="hidden"
          animate="visible"
          className="glass-card-premium cyber-border quote-section"
          style={{
            padding: 'clamp(20px, 4vw, 32px) clamp(24px, 4vw, 36px)',
            marginBottom: 'clamp(16px, 3vw, 24px)',
            position: 'relative',
            overflow: 'hidden',
            borderRadius: 'var(--radius-xl)',
          }}
        >
          {/* 顶部渐变线 */}
          <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: '3px',
            background: 'linear-gradient(90deg, var(--matrix-green), #00f0ff, #ff6b6b, #c084fc, var(--matrix-green))',
            backgroundSize: '200% 100%',
            animation: 'gradientShift 4s ease infinite',
          }} />

          {/* 左侧大引号装饰 */}
          <div style={{
            position: 'absolute',
            top: '20px',
            left: '20px',
            fontSize: 'clamp(80px, 12vw, 140px)',
            color: 'var(--matrix-green)',
            opacity: 0.06,
            fontFamily: 'Georgia, serif',
            lineHeight: 1,
            userSelect: 'none',
            pointerEvents: 'none',
          }}>
            "
          </div>

          {/* 头部操作栏 */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 'clamp(14px, 2vw, 20px)',
            flexWrap: 'wrap',
            gap: '10px',
            position: 'relative',
            zIndex: 1,
          }}>
            <div style={{
              fontSize: 'clamp(14px, 2vw, 16px)',
              fontWeight: '600',
              color: 'var(--matrix-green)',
              fontFamily: "'Courier New', monospace",
              letterSpacing: '1px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}>
              <motion.span
                animate={{ rotate: [0, 15, -15, 0] }}
                transition={{ duration: 3, repeat: Infinity, repeatDelay: 5 }}
                style={{ display: 'inline-block' }}
              >
                💡
              </motion.span>
              <span>{t('home.dailyQuote', '每日金句')}</span>
              <span style={{
                fontSize: 'clamp(10px, 1.2vw, 11px)',
                color: 'var(--text-muted)',
                fontWeight: '400',
                padding: '2px 8px',
                background: 'var(--accent-dim)',
                borderRadius: 'var(--radius-full)',
              }}>{t('home.dailyQuoteTag', '每日激励')}</span>
            </div>

            {/* 操作按钮组 */}
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
              {/* 书源选择按钮 */}
              {([
                { key: '经典' as BookSource, label: t('quote.sourceClassic', '经典') },
                { key: '原子习惯' as BookSource, label: t('quote.sourceAtomic', '原子习惯') },
                { key: '纳瓦尔宝典' as BookSource, label: t('quote.sourceNaval', '纳瓦尔宝典') },
                { key: '原则' as BookSource, label: t('quote.sourcePrinciples', '原则') },
                { key: '自定义' as BookSource, label: t('quote.sourceCustom', '自定义') },
              ]).map(item => (
                <button
                  key={item.key}
                  onClick={() => toggleSource(item.key)}
                  style={{
                    padding: 'clamp(3px, 0.5vw, 5px) clamp(8px, 1.5vw, 10px)',
                    borderRadius: 'var(--radius-full)',
                    border: `1.5px solid ${activeSources.includes(item.key) ? 'var(--matrix-green)' : 'var(--border-light)'}`,
                    background: activeSources.includes(item.key) ? 'rgba(57,255,20,0.12)' : 'transparent',
                    color: activeSources.includes(item.key) ? 'var(--matrix-green)' : 'var(--text-muted)',
                    fontSize: 'clamp(10px, 1.2vw, 11px)',
                    fontWeight: activeSources.includes(item.key) ? '700' : '400',
                    cursor: 'pointer',
                    fontFamily: "'Courier New', monospace",
                    transition: 'all var(--duration-fast) var(--ease-smooth)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.key === '自定义' ? '✏️' + item.label : item.label}
                </button>
              ))}

              {/* 添加名言按钮 */}
              {currentUser && (
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={openAddModal}
                  style={{
                    padding: 'clamp(3px, 0.5vw, 5px) clamp(8px, 1.5vw, 12px)',
                    borderRadius: 'var(--radius-full)',
                    border: '1.5px solid rgba(255,107,107,0.3)',
                    background: 'rgba(255,107,107,0.08)',
                    color: '#ff6b6b',
                    fontSize: 'clamp(10px, 1.2vw, 11px)',
                    fontWeight: '600',
                    cursor: 'pointer',
                    fontFamily: "'Courier New', monospace",
                    transition: 'all var(--duration-fast) var(--ease-smooth)',
                  }}
                >
                  ✚
                </motion.button>
              )}

              {/* 名言切换按钮组 */}
              <div style={{ display: 'flex', gap: '4px' }}>
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => { randomQuote(); }}
                  title={t('home.prevQuote', '上一条')}
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    border: '1.5px solid var(--border-light)',
                    background: 'var(--accent-dim)',
                    color: 'var(--matrix-green)',
                    fontSize: '14px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all var(--duration-fast) var(--ease-smooth)',
                  }}
                >
                  ←
                </motion.button>
                <motion.button
                  whileHover={{ scale: 1.05, boxShadow: 'var(--shadow-glow-sm)' }}
                  whileTap={{ scale: 0.95 }}
                  onClick={randomQuote}
                  title={t('home.nextQuote', '下一条')}
                  className="btn-glow"
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    border: '1.5px solid var(--border-accent)',
                    background: 'var(--accent-dim)',
                    color: 'var(--matrix-green)',
                    fontSize: '14px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all var(--duration-normal) var(--ease-spring)',
                  }}
                >
                  ⟳
                </motion.button>
              </div>
            </div>
          </div>

          {/* 名言内容区 */}
          <AnimatePresence mode="wait">
            <motion.blockquote
              key={quote.id || quote.text}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] }}
              style={{
                fontSize: 'clamp(17px, 3vw, 22px)',
                color: 'rgba(255,255,255,0.92)',
                lineHeight: 1.75,
                fontStyle: 'italic',
                paddingLeft: 'clamp(20px, 4vw, 32px)',
                borderLeft: '3px solid var(--matrix-green)',
                margin: 0,
                position: 'relative',
                zIndex: 1,
              }}
            >
              {quote.text}
            </motion.blockquote>
          </AnimatePresence>

          {/* 底部信息栏 */}
          <motion.div
            key={`meta-${quote.id}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2, duration: 0.4 }}
            style={{
              marginTop: 'clamp(14px, 2vw, 18px)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              flexWrap: 'wrap',
              gap: '8px',
              position: 'relative',
              zIndex: 1,
            }}
          >
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              {/* 来源胶囊标签 */}
              <motion.span
                whileHover={{ scale: 1.05 }}
                style={{
                  padding: 'clamp(3px, 0.5vw, 5px) clamp(10px, 2vw, 14px)',
                  borderRadius: 'var(--radius-full)',
                  background: getSourceStyle(quote.source).bg,
                  color: getSourceStyle(quote.source).color,
                  fontSize: 'clamp(10px, 1.2vw, 12px)',
                  fontWeight: '600',
                  fontFamily: "'Courier New', monospace",
                  letterSpacing: '0.5px',
                  border: `1px solid ${getSourceStyle(quote.source).border}`,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <span style={{
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: getSourceStyle(quote.source).color,
                  boxShadow: `0 0 6px ${getSourceStyle(quote.source).color}`,
                }} />
                {quote.source}
              </motion.span>

              {/* 自定义名言编辑/删除按钮（悬浮显现） */}
              {quote.source === '自定义' && (
                <motion.div
                  initial={{ opacity: 0, width: 0 }}
                  animate={{ opacity: 1, width: 'auto' }}
                  style={{ display: 'flex', gap: '4px', overflow: 'hidden' }}
                >
                  <motion.button
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={() => openEditModal(quote)}
                    style={{
                      padding: '2px 8px',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid rgba(255,107,107,0.3)',
                      background: 'rgba(255,107,107,0.08)',
                      color: '#ff6b6b',
                      fontSize: 'clamp(9px, 1.1vw, 11px)',
                      cursor: 'pointer',
                      fontFamily: "'Courier New', monospace",
                      transition: 'all var(--duration-fast) var(--ease-smooth)',
                    }}
                  >
                    ✎ {t('home.edit', '编辑')}
                  </motion.button>
                  <motion.button
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={() => deleteCustomQuote(quote.id)}
                    style={{
                      padding: '2px 8px',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid rgba(255,107,107,0.3)',
                      background: 'rgba(255,107,107,0.08)',
                      color: '#ff6b6b',
                      fontSize: 'clamp(9px, 1.1vw, 11px)',
                      cursor: 'pointer',
                      fontFamily: "'Courier New', monospace",
                      transition: 'all var(--duration-fast) var(--ease-smooth)',
                    }}
                  >
                    ✕ {t('home.delete', '删除')}
                  </motion.button>
                </motion.div>
              )}

              {/* 分类标签 */}
              <span style={{
                padding: 'clamp(2px, 0.4vw, 4px) clamp(8px, 1.5vw, 10px)',
                borderRadius: 'var(--radius-full)',
                background: 'var(--accent-dim)',
                color: 'var(--text-muted)',
                fontSize: 'clamp(9px, 1.1vw, 11px)',
                fontFamily: "'Courier New', monospace",
                border: '1px solid var(--border-light)',
              }}>
                #{quote.category}
              </span>
            </div>

            {/* 作者署名 */}
            <div style={{
              fontSize: 'clamp(12px, 1.5vw, 14px)',
              color: 'var(--text-muted)',
              textAlign: 'right',
              fontFamily: "'Courier New', monospace",
              fontStyle: 'italic',
            }}>
              —— {quote.author}
            </div>
          </motion.div>
        </motion.div>

        {/* ========== 今日打卡状态区（升级版） ========== */}
        <motion.div
          custom={4}
          variants={cardVariants}
          initial="hidden"
          animate="visible"
          className="glass-card-premium cyber-border"
          style={{
            padding: 'clamp(20px, 4vw, 28px) clamp(24px, 4vw, 32px)',
            marginBottom: 'clamp(16px, 3vw, 24px)',
            borderRadius: 'var(--radius-xl)',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {/* 标题栏 */}
          <div style={{
            fontSize: 'clamp(14px, 2vw, 16px)',
            fontWeight: '600',
            color: 'var(--matrix-green)',
            marginBottom: 'clamp(14px, 2vw, 18px)',
            fontFamily: "'Courier New', monospace",
            letterSpacing: '1px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
          }}>
            <motion.span
              animate={{ scale: [1, 1.2, 1] }}
              transition={{ duration: 2, repeat: Infinity, repeatDelay: 3 }}
              style={{ display: 'inline-block' }}
            >
              ✅
            </motion.span>
            <span>{t('home.todayDone', '今日已完成')}</span>
            <span style={{
              fontSize: 'clamp(10px, 1.2vw, 11px)',
              color: 'var(--text-muted)',
              fontWeight: '400',
              padding: '2px 8px',
              background: 'var(--accent-dim)',
              borderRadius: 'var(--radius-full)',
            }}>{t('home.todayProgressEn', "TODAY'S PROGRESS")}</span>
          </div>

          {/* 进度环 + 进度条组合展示 */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 'clamp(16px, 3vw, 24px)',
            marginBottom: 'clamp(16px, 3vw, 24px)',
            flexWrap: 'wrap',
          }}>
            {/* 环形进度指示器 */}
            <motion.div
              initial={{ rotate: -90 }}
              animate={{ rotate: 0 }}
              transition={{ duration: 1.5, ease: [0.25, 0.46, 0.45, 0.94] }}
              style={{
                width: 'clamp(80px, 12vw, 110px)',
                height: 'clamp(80px, 12vw, 110px)',
                position: 'relative',
                flexShrink: 0,
              }}
            >
              <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%' }}>
                {/* 背景圆环 */}
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="var(--bg-tertiary)"
                  strokeWidth="8"
                />
                {/* 进度圆环 */}
                <motion.circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="url(#progressGradient)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={`${weekProgress * 2.64} 264`}
                  initial={{ strokeDasharray: '0 264' }}
                  animate={{ strokeDasharray: `${weekProgress * 2.64} 264` }}
                  transition={{ duration: 1.2, delay: 0.5, ease: [0.25, 0.46, 0.45, 0.94] }}
                  style={{
                    transformOrigin: 'center',
                    transform: 'rotate(-90deg)',
                  }}
                />
                <defs>
                  <linearGradient id="progressGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#39ff14" />
                    <stop offset="100%" stopColor="#00f0ff" />
                  </linearGradient>
                </defs>
              </svg>
              {/* 中心数字 */}
              <div style={{
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                textAlign: 'center',
              }}>
                <div className="stat-number" style={{
                  fontSize: 'clamp(22px, 4vw, 32px)',
                  fontWeight: '800',
                  color: 'var(--matrix-green)',
                  fontFamily: "'Courier New', monospace",
                  lineHeight: 1,
                }}>
                  {todayCheckIns.length}/5
                </div>
                <div style={{
                  fontSize: 'clamp(9px, 1.2vw, 11px)',
                  color: 'var(--text-muted)',
                  fontFamily: "'Courier New', monospace",
                }}>
                  {weekProgress >= 100 ? t('home.completed', '完成!') : t('home.inProgress', '进行中')}
                </div>
              </div>
            </motion.div>

            {/* 右侧信息区 */}
            <div style={{ flex: 1, minWidth: '200px' }}>
              {/* 线性进度条 */}
              <div style={{
                width: '100%',
                height: 'clamp(10px, 1.5vw, 14px)',
                background: 'var(--bg-tertiary)',
                borderRadius: 'var(--radius-full)',
                overflow: 'hidden',
                position: 'relative',
                marginBottom: '12px',
              }}>
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${weekProgress}%` }}
                  transition={{ duration: 1.2, delay: 0.3, ease: [0.25, 0.46, 0.45, 0.94] }}
                  style={{
                    height: '100%',
                    background: 'linear-gradient(90deg, var(--matrix-green), #00f0ff, #39ff14)',
                    borderRadius: 'var(--radius-full)',
                    boxShadow: '0 0 20px var(--matrix-green-dim), inset 0 0 10px rgba(255,255,255,0.2)',
                    position: 'relative',
                  }}
                >
                  {/* 进度条头部光点 */}
                  <div style={{
                    position: 'absolute',
                    right: 0,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: 'clamp(6px, 1vw, 8px)',
                    height: 'clamp(14px, 2vw, 18px)',
                    background: '#fff',
                    borderRadius: '4px',
                    boxShadow: '0 0 12px rgba(255,255,255,0.9)',
                  }} />
                  {/* 光泽效果 */}
                  <div style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    background: 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.3) 50%, transparent 100%)',
                    animation: 'shimmer 2s infinite',
                  }} />
                </motion.div>
              </div>

              {/* 连续签到火焰动画 */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
              }}>
                {streak > 0 && (
                  <>
                    <motion.div
                      animate={{
                        scale: [1, 1.15, 1],
                        rotate: [0, 5, -5, 0],
                      }}
                      transition={{
                        duration: 1.5,
                        repeat: Infinity,
                        ease: 'easeInOut',
                      }}
                      style={{
                        fontSize: 'clamp(24px, 4vw, 32px)',
                        filter: 'drop-shadow(0 0 8px #ff6b6b)',
                      }}
                    >
                      🔥
                    </motion.div>
                    <div>
                      <div style={{
                        fontSize: 'clamp(14px, 2vw, 18px)',
                        fontWeight: '700',
                        color: '#FF6B6B',
                        fontFamily: "'Courier New', monospace",
                      }}>
                        {streak} {t('home.daysStreak', '天连续')}
                      </div>
                      <div style={{
                        fontSize: 'clamp(10px, 1.2vw, 12px)',
                        color: 'var(--text-muted)',
                        fontFamily: "'Courier New', monospace",
                      }}>
                        {t('home.keepGoing', '继续保持！')}
                      </div>
                    </div>
                  </>
                )}
                {!streak && (
                  <div style={{
                    fontSize: 'clamp(13px, 1.8vw, 15px)',
                    color: 'var(--text-muted)',
                    fontFamily: "'Courier New', monospace",
                  }}>
                    {t('home.startStreak', '开始你的连续打卡之旅吧！')}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 打卡分类网格 */}
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
            className="checkin-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(140px, 100%), 1fr))',
              gap: 'clamp(10px, 2vw, 14px)',
            }}
          >
            {categories.map((cat) => {
              const isDone = (Array.isArray(todayCheckIns) ? todayCheckIns : []).some(c => c.category === cat.key);
              return (
                <motion.div
                  key={cat.key}
                  whileHover={{ y: -4, boxShadow: isDone ? `0 8px 24px ${cat.color}30` : undefined }}
                  whileTap={{ scale: 0.96 }}
                  className="checkin-item cyber-border glass-card-premium"
                  style={{
                    textAlign: 'center',
                    padding: 'clamp(14px, 3vw, 20px) clamp(10px, 2vw, 14px)',
                    borderRadius: 'var(--radius-lg)',
                    background: isDone ? `${cat.color}12` : 'var(--bg-tertiary)',
                    border: `1.5px solid ${isDone ? `${cat.color}45` : 'var(--border-light)'}`,
                    cursor: 'default',
                    position: 'relative',
                    overflow: 'hidden',
                    '--hover-color': isDone ? cat.color : 'var(--matrix-green-dim)',
                  } as React.CSSProperties}
                >
                  {/* 已完成时的背景光效 */}
                  {isDone && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      style={{
                        position: 'absolute',
                        top: '-30%',
                        left: '-30%',
                        width: '160%',
                        height: '160%',
                        background: `radial-gradient(circle, ${cat.color}15 0%, transparent 65%)`,
                        pointerEvents: 'none',
                      }}
                    />
                  )}

                  {/* 图标 */}
                  <motion.div
                    animate={isDone ? {
                      scale: [1, 1.15, 1],
                      y: [0, -4, 0],
                    } : {}}
                    transition={
                      isDone ? {
                        duration: 2,
                        repeat: Infinity,
                        ease: 'easeInOut',
                      } : {}
                    }
                    style={{
                      fontSize: 'clamp(26px, 4vw, 34px)',
                      marginBottom: '8px',
                      opacity: isDone ? 1 : 0.3,
                      filter: isDone ? `drop-shadow(0 0 8px ${cat.color})` : 'grayscale(1)',
                      position: 'relative',
                      zIndex: 1,
                    }}
                  >
                    {cat.icon}
                  </motion.div>

                  {/* 标签 */}
                  <div style={{
                    fontSize: 'clamp(11px, 1.4vw, 13px)',
                    fontWeight: '600',
                    color: isDone ? cat.color : 'var(--text-muted)',
                    fontFamily: "'Courier New', monospace",
                    letterSpacing: '0.5px',
                    position: 'relative',
                    zIndex: 1,
                  }}>
                    {cat.label}
                  </div>

                  {/* 完成标记 */}
                  {isDone && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ type: 'spring', stiffness: 300, damping: 15 }}
                      style={{
                        fontSize: 'clamp(10px, 1.2vw, 12px)',
                        color: '#00ff88',
                        marginTop: '6px',
                        fontWeight: '600',
                        fontFamily: "'Courier New', monospace",
                        position: 'relative',
                        zIndex: 1,
                      }}
                    >
                      ✓ {t('home.doneMark', '已完成')}
                    </motion.div>
                  )}
                </motion.div>
              );
            })}
          </motion.div>

          {/* 底部导航提示 */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.8 }}
            style={{
              textAlign: 'center',
              marginTop: 'clamp(14px, 2vw, 18px)',
              fontSize: 'clamp(12px, 1.5vw, 14px)',
              color: 'var(--text-muted)',
              fontFamily: "'Courier New', monospace",
            }}
          >
            {t('home.goTo', '前往 ')}{' '}
            <motion.span
              onClick={() => navigate('/checkin')}
              whileHover={{ color: 'var(--matrix-green)' }}
              style={{
                color: '#00f0ff',
                cursor: 'pointer',
                textDecoration: 'underline',
                textDecorationStyle: 'dashed',
                textDecorationColor: 'rgba(0,240,255,0.4)',
                transition: 'all var(--duration-normal) var(--ease-smooth)',
                display: 'inline-block',
              }}
            >
              {t('home.checkinPage', '打卡页面')}
            </motion.span>
            {' '}{t('home.finishTodayCheckin', '完成今日打卡')}
          </motion.div>
        </motion.div>

        {/* ========== 可兑换奖励区 ========== */}
        {rewards.length > 0 && (
          <motion.div
            custom={5}
            variants={cardVariants}
            initial="hidden"
            animate="visible"
            className="glass-card-premium cyber-border"
            style={{
              padding: 'clamp(20px, 4vw, 28px) clamp(24px, 4vw, 32px)',
              marginBottom: 'clamp(16px, 3vw, 24px)',
              borderRadius: 'var(--radius-xl)',
            }}
          >
            <div style={{
              fontSize: 'clamp(14px, 2vw, 16px)',
              fontWeight: '600',
              color: 'var(--matrix-green)',
              marginBottom: 'clamp(14px, 2vw, 18px)',
              fontFamily: "'Courier New', monospace",
              letterSpacing: '1px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
            }}>
              <motion.span
                animate={{ rotate: [0, 10, -10, 0] }}
                transition={{ duration: 2.5, repeat: Infinity, repeatDelay: 4 }}
                style={{ display: 'inline-block' }}
              >
                🎁
              </motion.span>
              <span className="gradient-text" style={{
                background: 'var(--premium-gradient)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}>
                {t('home.redeemableRewards', '可兑换奖励')}
              </span>
              <span style={{
                fontSize: 'clamp(10px, 1.2vw, 11px)',
                color: 'var(--text-muted)',
                fontWeight: '400',
                padding: '2px 8px',
                background: 'var(--accent-dim)',
                borderRadius: 'var(--radius-full)',
              }}>{t('home.rewardsTag', '奖励')}</span>
            </div>

            <motion.div
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
              className="rewards-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))',
                gap: 'clamp(12px, 2vw, 14px)',
              }}
            >
              {rewards.map((r, i) => (
                <motion.div
                  key={i}
                  whileHover={{ y: -6, boxShadow: '0 12px 32px rgba(0,240,255,0.2)' }}
                  whileTap={{ scale: 0.97 }}
                  className="cyber-border glass-card-premium"
                  style={{
                    padding: 'clamp(16px, 3vw, 20px)',
                    borderRadius: 'var(--radius-lg)',
                    textAlign: 'center',
                    cursor: 'pointer',
                    position: 'relative',
                    overflow: 'hidden',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--glass-border)',
                  }}
                >
                  {/* 奖励图标装饰 */}
                  <div style={{
                    fontSize: 'clamp(28px, 4vw, 36px)',
                    marginBottom: '8px',
                  }}>🎉</div>

                  <div style={{
                    fontSize: 'clamp(14px, 2vw, 16px)',
                    fontWeight: '600',
                    color: 'var(--text-primary)',
                    marginBottom: '6px',
                    fontFamily: "'Courier New', monospace",
                  }}>
                    {r.name}
                  </div>
                  <div style={{
                    fontSize: 'clamp(13px, 1.8vw, 15px)',
                    color: 'var(--vip-gold)',
                    fontWeight: '700',
                    fontFamily: "'Courier New', monospace",
                    textShadow: '0 0 10px rgba(255,215,0,0.3)',
                  }}>
                    {r.pointsCost} {t('common.points')}
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </motion.div>
        )}

        {/* ========== 底部版权信息 ========== */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1, duration: 0.6 }}
          style={{
            marginTop: 'clamp(24px, 4vw, 40px)',
            paddingTop: '20px',
            borderTop: '1px solid var(--border-light)',
            textAlign: 'center',
            fontSize: 'clamp(10px, 1.2vw, 12px)',
            color: 'var(--text-muted)',
            fontFamily: "'Courier New', monospace",
            letterSpacing: '1px',
          }}
        >
          Growth Dashboard v3.0 · Matrix Terminal Edition · Powered by React & Chart.js & Framer Motion
        </motion.div>
      </div>

      {/* ========== 添加/编辑名言弹窗（增强版） ========== */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowAddModal(false)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.8)',
              backdropFilter: 'blur(8px)',
              zIndex: 9999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: 'spring', stiffness: 300, damping: 25 }}
              onClick={e => e.stopPropagation()}
              className="glass-card-premium"
              style={{
                width: '100%',
                maxWidth: '520px',
                background: 'var(--bg-primary)',
                border: '1.5px solid var(--border-accent)',
                borderRadius: 'var(--radius-xl)',
                padding: 'clamp(24px, 4vw, 32px)',
                boxShadow: 'var(--shadow-glow-strong), var(--shadow-float)',
              }}
            >
              {/* 弹窗标题 */}
              <div style={{
                fontSize: 'clamp(16px, 2.5vw, 18px)',
                fontWeight: '700',
                color: 'var(--matrix-green)',
                fontFamily: "'Courier New'",
                marginBottom: 'clamp(16px, 3vw, 24px)',
                letterSpacing: '1px',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}>
                {editingQuote ? (
                  <>✏️ {t('home.editQuote', '编辑金句')}</>
                ) : (
                  <motion.span
                    animate={{ rotate: [0, 10, -10, 0] }}
                    transition={{ duration: 2, repeat: Infinity }}
                    style={{ display: 'inline-block' }}
                  >
                    ✨ {t('home.addQuote', '添加我的金句')}
                  </motion.span>
                )}
              </div>

              {/* 输入框：名言内容 */}
              <textarea
                value={newQuoteText}
                onChange={e => setNewQuoteText(e.target.value)}
                placeholder={t('home.quotePlaceholder', '写下你喜欢的句子...')}
                autoFocus
                rows={3}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: 'clamp(12px, 2vw, 16px)',
                  borderRadius: 'var(--radius-lg)',
                  border: '1.5px solid var(--border-light)',
                  background: 'rgba(0,0,0,0.4)',
                  color: '#fff',
                  fontSize: 'clamp(14px, 2vw, 15px)',
                  lineHeight: 1.6,
                  resize: 'vertical',
                  fontFamily: 'inherit',
                  outline: 'none',
                  marginBottom: 'clamp(12px, 2vw, 16px)',
                  transition: 'border-color var(--duration-fast) var(--ease-smooth)',
                }}
                onFocus={(e) => e.currentTarget.style.borderColor = 'var(--matrix-green)'}
                onBlur={(e) => e.currentTarget.style.borderColor = 'var(--border-light)'}
              />

              {/* 输入框：作者 */}
              <input
                value={newQuoteAuthor}
                onChange={e => setNewQuoteAuthor(e.target.value)}
                placeholder={t('home.authorPlaceholder', '作者（可选）')}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: 'clamp(10px, 2vw, 14px) clamp(14px, 2vw, 16px)',
                  borderRadius: 'var(--radius-lg)',
                  border: '1.5px solid var(--border-light)',
                  background: 'rgba(0,0,0,0.4)',
                  color: '#fff',
                  fontSize: 'clamp(13px, 1.8vw, 14px)',
                  outline: 'none',
                  marginBottom: 'clamp(12px, 2vw, 16px)',
                  fontFamily: "'Courier New'",
                  transition: 'border-color var(--duration-fast) var(--ease-smooth)',
                }}
                onFocus={(e) => e.currentTarget.style.borderColor = 'var(--matrix-green)'}
                onBlur={(e) => e.currentTarget.style.borderColor = 'var(--border-light)'}
              />

              {/* 选择框：分类 */}
              <select value={newQuoteCategory} onChange={e => setNewQuoteCategory(e.target.value)} style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: 'clamp(10px, 2vw, 14px) clamp(14px, 2vw, 16px)',
                borderRadius: 'var(--radius-lg)',
                border: '1.5px solid var(--border-light)',
                background: 'rgba(0,0,0,0.4)',
                color: '#fff',
                fontSize: 'clamp(13px, 1.8vw, 14px)',
                outline: 'none',
                marginBottom: 'clamp(20px, 3vw, 28px)',
                fontFamily: "'Courier New'",
                cursor: 'pointer',
                transition: 'border-color var(--duration-fast) var(--ease-smooth)',
              }}
              onFocus={(e) => e.currentTarget.style.borderColor = 'var(--matrix-green)'}
              onBlur={(e) => e.currentTarget.style.borderColor = 'var(--border-light)'}
              >
                <option value="motivation">{t('home.catMotivation', 'motivation - 励志激励')}</option>
                <option value="wisdom">{t('home.catWisdom', 'wisdom - 人生智慧')}</option>
                <option value="success">{t('home.catSuccess', 'success - 成功法则')}</option>
                <option value="growth">{t('home.catGrowth', 'growth - 成长蜕变')}</option>
                <option value="discipline">{t('home.catDiscipline', 'discipline - 自律坚持')}</option>
              </select>

              {/* 按钮组 */}
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setShowAddModal(false)}
                  style={{
                    padding: 'clamp(10px, 2vw, 12px) clamp(20px, 4vw, 28px)',
                    borderRadius: 'var(--radius-lg)',
                    border: '1.5px solid var(--border-light)',
                    background: 'transparent',
                    color: 'var(--text-muted)',
                    fontSize: 'clamp(13px, 1.8vw, 14px)',
                    cursor: 'pointer',
                    fontFamily: "'Courier New'",
                    transition: 'all var(--duration-fast) var(--ease-smooth)',
                  }}
                >
                  {t('common.cancel', '取消')}
                </motion.button>
                <motion.button
                  whileHover={newQuoteText.trim() ? { scale: 1.02, boxShadow: 'var(--shadow-glow-sm)' } : {}}
                  whileTap={{ scale: 0.98 }}
                  onClick={saveCustomQuote}
                  disabled={!newQuoteText.trim()}
                  className="btn-glow"
                  style={{
                    padding: 'clamp(10px, 2vw, 12px) clamp(20px, 4vw, 28px)',
                    borderRadius: 'var(--radius-lg)',
                    border: 'none',
                    background: newQuoteText.trim() ? 'var(--matrix-green)' : 'var(--bg-tertiary)',
                    color: newQuoteText.trim() ? '#000' : 'var(--text-muted)',
                    fontSize: 'clamp(13px, 1.8vw, 14px)',
                    fontWeight: '700',
                    cursor: newQuoteText.trim() ? 'pointer' : 'not-allowed',
                    fontFamily: "'Courier New'",
                    opacity: newQuoteText.trim() ? 1 : 0.5,
                    transition: 'all var(--duration-fast) var(--ease-smooth)',
                  }}
                >
                  {editingQuote ? t('common.update', '更新') : t('common.save', '保存')}
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
