import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useUserStore } from '../stores/userStore';
import { usePomodoroStore } from '../stores/pomodoroStore';
import * as db from '../lib/db';
import { getRankByPoints, getNextRank, getProgressToNextRank, type RankInfo } from '../lib/ranks';
import { userApi, blogApi, checkInApi, visitorApi, notificationApi, type Goal } from '../lib/api';
import i18n, { getDateLocale } from '../i18n/config';
import { KasperskyGlobe } from '../components/KasperskyGlobe';
import { RadarChart } from '../components/RadarChart';
import { ActivityFeed } from '../components/ActivityFeed';
import { ContentRecommendations } from '../components/ContentRecommendations';
import { useMilestones } from '../components/MilestoneTracker';
import { SmartSuggestions } from '../components/SmartSuggestions';
import { showToast } from '../components/Toast';
import { motion, AnimatePresence } from 'framer-motion';

interface LeaderUser { id: string; name: string; avatar?: string; points: number; rank: RankInfo; }
interface VisitorRecord { id: string; ip: string; path: string; visitedAt: string; country?: string; city?: string; device?: string; browser?: string; os?: string; lat?: number | null; lng?: number | null; region?: string; }
interface CountryStat { country: string; count: number; }
interface HourlyStat { hour: number; count: number; }
interface VisitorStats { todayCount: number; weekCount: number; totalCount: number; uniqueIPs: number; topCountries: CountryStat[]; hourlyStats: HourlyStat[]; }
interface RawCheckInStats { streak: number; totalCheckIns?: number; totalPoints?: number; }

const CATEGORY_IDS = [
  { id: 'all', color: 'var(--matrix-green)' },
  { id: 'growth', color: 'var(--matrix-green)' },
  { id: 'tech', color: '#00f0ff' },
  { id: 'life', color: '#00ff88' },
  { id: 'reading', color: '#ffd93d' },
  { id: 'thinking', color: '#ff6b6b' },
];

const QUICK_RECORD_CATEGORY_KEYS: { key: 'HEALTH' | 'STUDY' | 'WORK' | 'DISCIPLINE' | 'REVIEW'; i18nKey: string; icon: string; color: string }[] = [
  { key: 'STUDY', i18nKey: 'checkin.categories.study', icon: '📚', color: '#00f0ff' },
  { key: 'HEALTH', i18nKey: 'checkin.categories.health', icon: '💪', color: '#00ff88' },
  { key: 'WORK', i18nKey: 'checkin.categories.work', icon: '💼', color: '#ffd93d' },
  { key: 'DISCIPLINE', i18nKey: 'checkin.categories.discipline', icon: '🎯', color: '#ff6b6b' },
  { key: 'REVIEW', i18nKey: 'checkin.categories.review', icon: '🔄', color: '#c084fc' },
];



// 动画变体定义
const staggerContainer = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.1,
    }
  }
};

const fadeInUp = {
  hidden: { opacity: 0, y: 30 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] as const } }
};

const scaleIn = {
  hidden: { opacity: 0, scale: 0.9 },
  show: { opacity: 1, scale: 1, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } }
};

// 数字滚动动画组件
function AnimatedNumber({ value, color = '#00f0ff', fontSize = 38 }: { value: number | string; color?: string; fontSize?: number }) {
  const [displayValue, setDisplayValue] = useState(0);
  const prevValue = useRef(0);

  useEffect(() => {
    const targetValue = typeof value === 'number' ? value : parseInt(value) || 0;
    const diff = targetValue - prevValue.current;
    if (diff === 0) return;

    let current = prevValue.current;
    const step = Math.ceil(Math.abs(diff) / 30);
    const increment = diff > 0 ? step : -step;

    const timer = setInterval(() => {
      current += increment;
      if ((diff > 0 && current >= targetValue) || (diff < 0 && current <= targetValue)) {
        setDisplayValue(targetValue);
        clearInterval(timer);
      } else {
        setDisplayValue(current);
      }
    }, 20);

    prevValue.current = targetValue;
    return () => clearInterval(timer);
  }, [value]);

  return (
    <span style={{
      fontSize: `${fontSize}px`,
      fontWeight: '900',
      color,
      fontFamily: "'Courier New', monospace",
      textShadow: `0 0 20px ${color}60`,
      display: 'inline-block',
      minWidth: '40px',
      textAlign: 'center'
    }}>
      {typeof value === 'string' && isNaN(Number(value)) ? value : displayValue}
    </span>
  );
}

// 玻璃态统计卡片组件
function GlassStatCard({ icon, label, value, unit, color, index = 0, onClick, compact = false }: {
  icon: string; label: string; value: number | string; unit: string; color: string; index?: number; onClick?: () => void; compact?: boolean;
}) {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <motion.div
      variants={fadeInUp}
      custom={index}
      style={{
        position: 'relative',
        background: 'linear-gradient(135deg, rgba(255,255,255,0.06), rgba(255,255,255,0.02))',
        backdropFilter: 'blur(20px)',
        border: `1px solid ${color}25`,
        borderRadius: compact ? '14px' : '20px',
        padding: compact ? '12px 14px' : '24px 20px',
        cursor: onClick ? 'pointer' : 'default',
        overflow: 'hidden',
        transition: 'all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
        transform: isHovered ? 'translateY(-8px) scale(1.02)' : 'translateY(0) scale(1)',
        boxShadow: isHovered
          ? `0 20px 50px ${color}35, inset 0 1px 0 rgba(255,255,255,0.1)`
          : `0 8px 24px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.05)`,
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={onClick}
    >
      {/* 左侧彩色竖条 */}
      <div style={{
        position: 'absolute',
        left: 0,
        top: compact ? '20%' : '15%',
        bottom: compact ? '20%' : '15%',
        width: compact ? '3px' : '4px',
        background: `linear-gradient(180deg, ${color}, ${color}66)`,
        borderRadius: '0 4px 4px 0',
        boxShadow: `0 0 12px ${color}80`,
        transition: 'height 0.3s ease'
      }} />

      {/* Shimmer 效果 */}
      <div style={{
        position: 'absolute',
        top: 0,
        left: '-100%',
        width: '100%',
        height: '100%',
        background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.08), transparent)',
        transition: 'left 0.6s ease',
        pointerEvents: 'none',
        ...(isHovered ? { left: '100%' } : {})
      }} />

      <div style={{ display: 'flex', alignItems: 'center', gap: compact ? '6px' : '10px', marginBottom: compact ? '6px' : '14px', paddingLeft: '8px' }}>
        {icon && (
          <motion.span
            animate={{ rotate: [0, 10, -10, 0], scale: [1, 1.2, 1] }}
            transition={{ duration: 2, repeat: Infinity, repeatDelay: 3 }}
            style={{ fontSize: compact ? '18px' : '26px', filter: `drop-shadow(0 0 8px ${color})` }}
          >{icon}</motion.span>
        )}
        <span style={{
          fontSize: compact ? '9px' : '11px',
          color: 'rgba(255,255,255,0.5)',
          fontFamily: "'Courier New', monospace",
          textTransform: 'uppercase',
          letterSpacing: compact ? '1px' : '1.5px',
          fontWeight: '600'
        }}>{label}</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', paddingLeft: '8px' }}>
        <AnimatedNumber value={value} color={color} fontSize={compact ? 24 : 36} />
        <span style={{
          fontSize: compact ? '11px' : '14px',
          color: color,
          fontWeight: '600',
          fontFamily: "'Courier New', monospace",
          opacity: 0.9
        }}>{unit}</span>
      </div>

      {/* 底部装饰线 */}
      <div style={{
        position: 'absolute',
        bottom: 0,
        left: '10%',
        right: '10%',
        height: '2px',
        background: `linear-gradient(90deg, transparent, ${color}, transparent)`,
        opacity: isHovered ? 0.6 : 0.2,
        transition: 'opacity 0.3s ease'
      }} />
    </motion.div>
  );
}

function SectionTitle({ icon, title, subtitle, color }: { icon: string; title: string; subtitle: string; color: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px', paddingBottom: '12px', borderBottom: `1px solid ${color}22` }}>
      <div style={{ width: '4px', height: '20px', background: color, borderRadius: '2px', boxShadow: `0 0 10px ${color}88` }} />
      <span style={{ fontSize: '15px', fontWeight: '700', color, fontFamily: "'Courier New', monospace", letterSpacing: '1px' }}>{icon} {title}</span>
      <div style={{ flex: 1, height: '1px', background: `linear-gradient(90deg, ${color}44, transparent)` }} />
      <span style={{ fontSize: '10px', color: `${color}66`, fontFamily: "'Courier New', monospace" }}>{subtitle}</span>
    </div>
  );
}

export function DashboardBlogPage() {
  const { t } = useTranslation();
  const { currentUser } = useUserStore();
  const navigate = useNavigate();
  const pomodoro = usePomodoroStore();
  const [points, setPoints] = useState(0);
  const [rankingUsers, setRankingUsers] = useState<LeaderUser[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [posts, setPosts] = useState<db.BlogPost[]>([]);
  const [feedbackVisible, setFeedbackVisible] = useState(false);
  const [feedbackPoints, setFeedbackPoints] = useState(0);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [weeklyData, setWeeklyData] = useState<{ date: string; points: number; count: number }[]>([]);
  const [streak, setStreak] = useState(0);
  const [activeGoals, setActiveGoals] = useState<Goal[]>([]);
  const [showQuickRecordModal, setShowQuickRecordModal] = useState(false);
  const [quickRecordContent, setQuickRecordContent] = useState('');
  const [quickRecordCategory, setQuickRecordCategory] = useState<'HEALTH' | 'STUDY' | 'WORK' | 'DISCIPLINE' | 'REVIEW'>('STUDY');
  const [tags, setTags] = useState<{ name: string; count: number }[]>([]);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [userStats, setUserStats] = useState({ totalUsers: 0, activeUsers: 0 });
  const [blogStats, setBlogStats] = useState({ totalPosts: 0, totalCategories: 0 });
  const [todayCheckInCount, setTodayCheckInCount] = useState(0);
  const [visitorStats, setVisitorStats] = useState<VisitorStats>({ todayCount: 0, weekCount: 0, totalCount: 0, uniqueIPs: 0, topCountries: [], hourlyStats: [] });
  const [recentVisitors, setRecentVisitors] = useState<VisitorRecord[]>([]);
  const visitLogRef = useRef<HTMLDivElement>(null);
  const visitLogPausedRef = useRef(false);
  const sortedRecentVisitors = useMemo(() => {
    return [...recentVisitors].sort((a, b) => new Date(b.visitedAt).getTime() - new Date(a.visitedAt).getTime());
  }, [recentVisitors]);
  const displayVisitors = useMemo(() => sortedRecentVisitors.filter(v => !(v.path || '/').startsWith('/api/')), [sortedRecentVisitors]);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [, setCheckInCategoryCounts] = useState<Record<string, number>>({});
  const [userCheckIns, setUserCheckIns] = useState<db.CheckIn[]>([]);
  const [userTrainingLogs, setUserTrainingLogs] = useState<db.TrainingLog[]>([]);
  const [userNotes, setUserNotes] = useState<db.Note[]>([]);
  const [showConfetti, setShowConfetti] = useState(false);
  const [checkedInToday, setCheckedInToday] = useState(false);

  // 获取个性化问候语
  const getGreeting = useCallback(() => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return t('dashboardBlog.goodMorning', '☀️ 早安');
    if (hour >= 12 && hour < 18) return t('dashboardBlog.goodAfternoon', '🌤️ 午安');
    if (hour >= 18 && hour < 23) return t('dashboardBlog.goodEvening', '🌙 晚安');
    return t('dashboardBlog.goodNight', '🌟 夜深了');
  }, [t]);

  useEffect(() => {
    if (!currentUser) return;
    let mounted = true;
    const fetchUserData = async () => {
      try {
        const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
        const monthAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;

        const [recentCheckIns, allCheckIns, trainingLogs, notes] = await Promise.all([
          checkInApi.getAll({ startTime: weekAgo, endTime: Date.now() }).catch(() => []),
          db.getCheckIns(currentUser.id, monthAgo).catch(() => []),
          db.getTrainingLogs(currentUser.id, monthAgo).catch(() => []),
          db.getNotes(currentUser.id).catch(() => []),
        ]);

        if (!mounted) return;

        const counts: Record<string, number> = {};
        for (const ci of recentCheckIns) {
          counts[ci.category] = (counts[ci.category] || 0) + 1;
        }
        setCheckInCategoryCounts(counts);
        setUserCheckIns(allCheckIns);
        setUserTrainingLogs(trainingLogs);
        setUserNotes(notes);
      } catch { /* ignore */ }
    };
    fetchUserData();
    return () => { mounted = false; };
  }, [currentUser]);

  useEffect(() => {
    // 后端中间件已自动记录每次访问（含真实IP地理位置解析）
    // 此处仅做页面级日志，不再重复发送 /api/visitors/record
    console.log('[Visitor] 🌐 博客页加载完成，访客记录由后端中间件自动处理');
  }, []);

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      try { await userApi.syncPoints(); } catch { /* ignore */ }

      const results = await Promise.all([
        userApi.getRankings().catch((e: unknown) => { console.warn('[Init] getRankings failed:', e); return null; }),
        blogApi.getTags().catch((e: unknown) => { console.warn('[Init] getTags failed:', e); return null; }),
        userApi.getStats().catch((e: unknown) => { console.warn('[Init] getUserStats failed:', e); return null; }),
        blogApi.getStats().catch((e: unknown) => { console.warn('[Init] getBlogStats failed:', e); return null; }),
        checkInApi.getTodayCount().catch((e: unknown) => { console.warn('[Init] getTodayCount failed:', e); return null; }),
        visitorApi.getStats().catch((e: unknown) => { console.warn('[Init] getVisitorStats failed:', e); return null; }),
        visitorApi.getRecent(10).catch((e: unknown) => { console.warn('[Init] getRecentVisitors failed:', e); return null; }),
        (currentUser ? checkInApi.getWeekly() : checkInApi.getWeeklyGlobal()).catch((e: unknown) => { console.warn('[Init] getWeekly failed:', e); return null; }),
        checkInApi.getStats().catch((e: unknown) => { console.warn('[Init] getCheckInStats failed:', e); return null; }),
        userApi.getActiveGoals().catch((e: unknown) => { console.warn('[Init] getActiveGoals failed:', e); return null; }),
        notificationApi.getUnreadCount().catch((e: unknown) => { console.warn('[Init] getUnreadCount failed:', e); return null; }),
      ]);

      if (!mounted) return;

      const [rankings, blogTags, userStats, blogStats, tc,
        visitorStats, recentVisitors, weekly, checkInStats, activeGoals] = results;

      if (rankings) setRankingUsers(rankings.sort((a: LeaderUser, b: LeaderUser) => b.points - a.points).slice(0, 5).map((u: LeaderUser) => ({ ...u, rank: getRankByPoints(u.points) })));
      if (blogTags) setTags(blogTags);
      if (userStats) setUserStats(userStats);
      if (blogStats) setBlogStats(blogStats);
      if (tc) setTodayCheckInCount(tc.todayCount);
      if (visitorStats) setVisitorStats(visitorStats);
      if (recentVisitors) setRecentVisitors(recentVisitors);
      if (weekly) {
        if (weekly.length > 0) setWeeklyData(weekly);
        else {
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          setWeeklyData(Array.from({ length: 7 }, (_, i) => {
            const d = new Date(today);
            d.setDate(d.getDate() - (6 - i));
            return { date: d.toLocaleDateString('en-CA'), points: 0, count: 0 };
          }));
        }
      }
      if (checkInStats) {
        const stats: RawCheckInStats = checkInStats;
        setStreak(stats.streak);
        if (stats.streak >= 7) {
          showToast({ type: 'achievement', title: t('home.stats.streak'), message: t('dashboardBlog.streakMsg', '你已经连续打卡') + ` ${stats.streak} ${t('common.days')}！${t('dashboardBlog.keepGoing', '继续保持！')}` });
        }
      }
      if (activeGoals) setActiveGoals(activeGoals);
    };

    init();
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => { mounted = false; clearInterval(timer); };
  }, [currentUser, t]);

  useEffect(() => {
    if (currentUser) {
      setPoints(typeof currentUser.points === 'number' ? currentUser.points : 0);
    }
  }, [currentUser]);

  // 实时访问日志自动滚动（悬停暂停）
  useEffect(() => {
    const el = visitLogRef.current;
    if (!el) return;
    let raf = 0;
    let scrollingDown = true;
    let lastTime = Date.now();
    const step = () => {
      const now = Date.now();
      const dt = now - lastTime;
      lastTime = now;
      if (!visitLogPausedRef.current && el.scrollHeight > el.clientHeight) {
        const speed = 35; // px/s
        if (scrollingDown) {
          el.scrollTop += (speed * dt) / 1000;
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) {
            scrollingDown = false;
          }
        } else {
          el.scrollTop -= (speed * dt) / 1000;
          if (el.scrollTop <= 0) {
            scrollingDown = true;
          }
        }
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [sortedRecentVisitors.length]);

  useEffect(() => {
    let mounted = true;
    const loadPosts = async () => {
      try {
        const rawPosts = selectedCategory === 'all' ? await blogApi.getAll() : await blogApi.getByCategory(selectedCategory);
        const apiPosts: Record<string, unknown>[] = Array.isArray(rawPosts) ? (rawPosts as unknown as Record<string, unknown>[]) : ((rawPosts as { posts?: Record<string, unknown>[] })?.posts || []);
        const posts = (apiPosts.slice(0, 6).map((post: Record<string, unknown>) => ({
          id: String(post.id || ''), title: String(post.title || ''), slug: String(post.slug || ''), excerpt: String(post.excerpt || ''), content: String(post.content || ''),
          coverImage: post.coverImage as string | undefined, category: String(post.category || ''),
          tags: Array.isArray(post.tags) ? post.tags as string[] : (typeof post.tags === 'string' ? (() => {
            try { const p: unknown = JSON.parse(post.tags); return Array.isArray(p) ? p as string[] : [post.tags]; }
            catch { return post.tags.split(',').map((t: string) => t.trim()).filter(Boolean); }
          })() : []),
          author: post.author as string | undefined,
          publishedAt: typeof post.publishedAt === 'number' ? post.publishedAt : new Date(String(post.publishedAt || 0)).getTime(),
          updatedAt: typeof post.updatedAt === 'number' ? post.updatedAt : new Date(String(post.updatedAt || 0)).getTime(),
          views: typeof post.views === 'number' ? post.views : Number(post.views) || 0,
          likes: typeof post.likes === 'number' ? post.likes : Number(post.likes) || 0,
          isPublished: post.isPublished,
        })) as db.BlogPost[]);
        if (mounted) setPosts(posts);
      } catch {
        if (mounted) {
          const bp = selectedCategory === 'all' ? await db.getAllBlogPosts() : await db.getBlogPostsByCategory(selectedCategory);
          setPosts(bp.slice(0, 6));
        }
      }
    };
    loadPosts();
    return () => { mounted = false; };
  }, [selectedCategory]);

  useEffect(() => {
    const timer = setInterval(async () => {
      try { setUserStats(await userApi.getStats()); } catch { /* ignore */ }
      try { const { todayCount } = await checkInApi.getTodayCount(); setTodayCheckInCount(todayCount); } catch { /* ignore */ }
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const rank = getRankByPoints(points);
  const nextRank = getNextRank(rank.tier);
  const rankProgress = getProgressToNextRank(points, rank, nextRank);

  // 一键签到处理函数
  const handleCheckIn = useCallback(async () => {
    if (!currentUser || checkedInToday) return;

    try {
      await checkInApi.create('STUDY');
      setStreak(prev => prev + 1);
      setCheckedInToday(true);
      setShowConfetti(true);

      showToast({
        type: 'achievement',
        title: t('dashboardBlog.checkInSuccess', '签到成功'),
        message: `+${streak + 1}${t('common.days')}`,
      });

      setTimeout(() => setShowConfetti(false), 3000);
    } catch (error) {
      console.error('签到失败:', error);
      showToast({ type: 'warning', title: t('dashboardBlog.checkInFailed', '签到失败'), message: t('dashboardBlog.tryAgain', '请稍后重试') });
    }
  }, [currentUser, checkedInToday, streak, t]);

  const handleQuickRecord = () => {
    if (!currentUser) return;
    setShowQuickRecordModal(true);
    setQuickRecordContent('');
    setQuickRecordCategory('STUDY');
  };

  const dismissFeedback = () => {
    if (feedbackTimerRef.current) { clearTimeout(feedbackTimerRef.current); feedbackTimerRef.current = null; }
    setFeedbackVisible(false);
  };

  const handleQuickRecordSubmit = async () => {
    if (!currentUser) return;
    if (!quickRecordContent.trim()) { alert(t('dashboardBlog.inputContent', '请输入学习内容')); return; }
    const pts = 5 + Math.floor(Math.random() * 6);
    setShowQuickRecordModal(false);
    setQuickRecordContent('');

    setFeedbackPoints(pts);
    setFeedbackVisible(true);

    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(dismissFeedback, 2000);

    await db.addCheckIn(currentUser.id, quickRecordCategory, quickRecordContent);
    setPoints(prev => prev + pts);
    showToast({
      type: 'success',
      title: t('dashboardBlog.recordSuccess', '记录成功'),
      message: t('dashboardBlog.recordedToCheckin', '已记录到 📝 每日打卡') + ` · +${pts}${t('common.points')}`,
      action: { label: t('nav.goals'), onClick: () => navigate('/checkin') },
    });
  };

  const getHeatColor = (val: number) => {
    if (val >= 80) return 'var(--matrix-green-dim)';
    if (val >= 60) return 'rgba(255,215,0,0.6)';
    if (val >= 40) return 'rgba(0,240,255,0.5)';
    return 'rgba(168,85,247,0.4)';
  };

  const formatTime = (date: Date) => date.toLocaleTimeString(getDateLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  const formatWeekday = (dateStr: string) => new Date(dateStr).toLocaleDateString(getDateLocale(), { weekday: 'narrow' });
  const getLocalizedRankName = (rankInfo: RankInfo | null | undefined) => rankInfo ? (i18n.language.startsWith('zh') ? rankInfo.nameCn : rankInfo.name) : '';

  useMilestones(points, blogStats.totalPosts || posts.length, todayCheckInCount * 7 /* approximate */, streak);

  const panelStyle: React.CSSProperties = {
    border: '1px solid var(--matrix-green-dim)',
    background: 'linear-gradient(135deg, rgba(255,255,255,0.05), rgba(255,255,255,0.01))',
    backdropFilter: 'blur(20px)',
    borderRadius: '20px',
    position: 'relative',
    overflow: 'hidden',
  };

  const cornerLines = (color = 'var(--matrix-green)'): React.CSSProperties => ({
    position: 'absolute', top: 0, left: 0, width: '12px', height: '12px',
    borderLeft: `2px solid ${color}`, borderTop: `2px solid ${color}`, pointerEvents: 'none',
  });

  const cornerLinesBR = (color = 'var(--matrix-green)'): React.CSSProperties => ({
    position: 'absolute', bottom: 0, right: 0, width: '12px', height: '12px',
    borderRight: `2px solid ${color}`, borderBottom: `2px solid ${color}`, pointerEvents: 'none',
  });

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(180deg, #0a0a0f 0%, #050510 50%, #0a0a0f 100%)' }}>
      {/* 全局样式和动画定义 */}
      <style>{`
        @keyframes float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-5px); }
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.6; }
        }
        @keyframes shimmer {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }
        @keyframes glow-pulse {
          0%, 100% { box-shadow: 0 0 20px rgba(0,240,255,0.4); }
          50% { box-shadow: 0 0 40px rgba(0,240,255,0.8), 0 0 60px rgba(0,240,255,0.4); }
        }
        @keyframes flame-flicker {
          0%, 100% { transform: scale(1) rotate(-2deg); opacity: 1; }
          25% { transform: scale(1.1) rotate(2deg); opacity: 0.9; }
          50% { transform: scale(0.95) rotate(-1deg); opacity: 1; }
          75% { transform: scale(1.05) rotate(1deg); opacity: 0.95; }
        }
        @keyframes confetti-fall {
          0% { transform: translateY(-100vh) rotate(0deg); opacity: 1; }
          100% { transform: translateY(100vh) rotate(720deg); opacity: 0; }
        }
        .leader-card {
          transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        }
        .leader-card:hover {
          transform: translateX(6px);
          box-shadow: 0 6px 20px rgba(255, 215, 0, 0.2);
        }
        .tag-button {
          transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
          position: relative;
          overflow: hidden;
        }
        .tag-button::before {
          content: '';
          position: absolute;
          top: 0;
          left: -100%;
          width: 100%;
          height: 100%;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,0.1), transparent);
          transition: left 0.5s;
        }
        .tag-button:hover::before {
          left: 100%;
        }
        .tag-button:hover {
          transform: scale(1.1);
          box-shadow: 0 4px 15px rgba(255, 107, 107, 0.3);
        }
        .blog-card {
          transition: all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);
          position: relative;
        }
        .blog-card::before {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3px;
          background: linear-gradient(90deg, #ff6b6b, #ff00aa, #00f0ff);
          opacity: 0;
          transition: opacity 0.3s;
        }
        .blog-card:hover::before {
          opacity: 1;
        }
        .blog-card:hover {
          transform: translateY(-6px) scale(1.01);
          box-shadow: 0 12px 40px rgba(255, 107, 107, 0.2);
        }
        .heat-cell {
          transition: all 0.3s ease;
        }
        .heat-cell:hover {
          transform: scale(1.2);
          box-shadow: 0 0 15px currentColor;
        }
        ::-webkit-scrollbar {
          width: 6px;
          height: 6px;
        }
        ::-webkit-scrollbar-track {
          background: rgba(255,255,255,0.03);
          border-radius: 3px;
        }
        ::-webkit-scrollbar-thumb {
          background: linear-gradient(180deg, var(--matrix-green), #00f0ff);
          border-radius: 3px;
        }
      `}</style>

      {/* Confetti 动画效果 */}
      <AnimatePresence>
        {showConfetti && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 9999, pointerEvents: 'none' }}>
            {[...Array(50)].map((_, i) => (
              <motion.div
                key={i}
                initial={{ y: -100, x: Math.random() * window.innerWidth, rotate: 0, opacity: 1 }}
                animate={{ y: window.innerHeight + 100, x: Math.random() * window.innerWidth, rotate: 720, opacity: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 2 + Math.random() * 2, delay: Math.random() * 0.5, ease: 'easeOut' }}
                style={{
                  position: 'absolute',
                  width: '10px',
                  height: '10px',
                  background: ['#FFD700', '#00f0ff', '#00ff88', '#ff6b6b', '#c084fc'][i % 5],
                  borderRadius: i % 2 === 0 ? '50%' : '2px',
                  boxShadow: `0 0 10px ${['#FFD700', '#00f0ff', '#00ff88', '#ff6b6b', '#c084fc'][i % 5]}`
                }}
              />
            ))}
          </div>
        )}
      </AnimatePresence>

      {/* 扫描线 */}
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, height: '2px', background: 'linear-gradient(90deg, transparent, var(--matrix-green), transparent)', animation: 'scanlineMove 5s linear infinite', opacity: 0.4, pointerEvents: 'none', zIndex: 1 }} />

      <div style={{ padding: '24px', maxWidth: '1920px', margin: '0 auto' }}>

        {/* ====== 🌟 Hero 欢迎区域 ====== */}
        <motion.header
          variants={scaleIn}
          initial="hidden"
          animate="show"
          style={{
            ...panelStyle,
            padding: '32px 36px',
            marginBottom: '28px',
            background: 'linear-gradient(135deg, rgba(0,240,255,0.08) 0%, rgba(0,255,136,0.04) 50%, rgba(255,215,0,0.06) 100%)',
            border: '1px solid rgba(0,240,255,0.2)',
            boxShadow: '0 8px 40px rgba(0,240,255,0.15), inset 0 1px 0 rgba(255,255,255,0.1)'
          }}
        >
          <div style={cornerLines('#00f0ff')} /><div style={cornerLinesBR('#00f0ff')} />

          {currentUser ? (
            /* ── 已登录用户：完整个人信息 + 统计卡片 ── */
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '24px' }}>
                {/* 左侧：用户信息 + 个性化问候 */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flex: 1, minWidth: '300px' }}>
                  {/* 用户头像 - 圆形发光效果 */}
                  <motion.div
                    whileHover={{ scale: 1.1 }}
                    style={{
                      position: 'relative',
                      width: '72px',
                      height: '72px',
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, var(--matrix-green), #00ff88, #00f0ff)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 0 40px rgba(0,240,255,0.6), 0 0 80px rgba(0,240,255,0.3)',
                      animation: 'glow-pulse 3s ease-in-out infinite'
                    }}
                  >
                    <span style={{ fontSize: '32px', fontWeight: '900', color: '#000', fontFamily: "'Courier New', monospace" }}>
                      {currentUser?.name?.charAt(0)?.toUpperCase() || 'U'}
                    </span>
                    {/* 等级徽章 */}
                    <div style={{
                      position: 'absolute',
                      bottom: '-4px',
                      right: '-4px',
                      width: '28px',
                      height: '28px',
                      borderRadius: '50%',
                      background: rank.bgGradient,
                      border: '3px solid #0a0a0f',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '14px',
                      boxShadow: `0 0 12px ${rank.color}`
                    }}>
                      {rank.icon}
                    </div>
                  </motion.div>

                  {/* 用户信息 */}
                  <div>
                    <motion.h1
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.2 }}
                      style={{
                        fontSize: '28px',
                        fontWeight: '800',
                        color: '#fff',
                        margin: 0,
                        fontFamily: "'Courier New', monospace",
                        letterSpacing: '2px',
                        textShadow: '0 0 20px rgba(0,240,255,0.5)'
                      }}
                    >
                      {getGreeting()}, {currentUser?.name || t('common.guest', '访客')}
                    </motion.h1>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '6px' }}>
                      <span style={{
                        padding: '4px 12px',
                        borderRadius: '12px',
                        background: `${rank.color}20`,
                        border: `1px solid ${rank.color}40`,
                        color: rank.color,
                        fontSize: '11px',
                        fontFamily: "'Courier New', monospace",
                        fontWeight: '600',
                        letterSpacing: '1px'
                      }}>
                        ⚡ {getLocalizedRankName(rank)}
                      </span>
                      <span style={{
                        fontSize: '11px',
                        color: 'rgba(255,255,255,0.45)',
                        fontFamily: "'Courier New', monospace"
                      }}>
                        {t('dashboardBlog.levelProgress', '等级进度')} {Math.round(rankProgress)}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* 右侧：时间显示 */}
                <div style={{ textAlign: 'right' }}>
                  <motion.div
                    animate={{ scale: [1, 1.02, 1] }}
                    transition={{ duration: 2, repeat: Infinity }}
                    style={{
                      fontSize: '42px',
                      fontWeight: '700',
                      color: '#00f0ff',
                      fontFamily: "'Courier New', monospace",
                      letterSpacing: '6px',
                      textShadow: '0 0 30px rgba(0,240,255,0.6)'
                    }}
                  >
                    {formatTime(currentTime)}
                  </motion.div>
                  <div style={{
                    fontSize: '12px',
                    color: 'rgba(255,255,255,0.4)',
                    fontFamily: "'Courier New', monospace",
                    marginTop: '4px',
                    letterSpacing: '1px'
                  }}>
                    {new Date().toLocaleDateString(getDateLocale(), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}
                  </div>
                </div>
              </div>

              {/* 今日概览卡片组 - 仅已登录用户可见 */}
              <motion.div
                variants={staggerContainer}
                initial="hidden"
                animate="show"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: '16px',
                  marginTop: '28px',
                  paddingTop: '24px',
                  borderTop: '1px solid rgba(0,240,255,0.15)'
                }}
              >
            {/* 连续签到天数 - 带火焰动画 */}
            <motion.div variants={fadeInUp} style={{
              background: 'linear-gradient(135deg, rgba(255,215,0,0.12), rgba(255,165,0,0.06))',
              border: '1px solid rgba(255,215,0,0.25)',
              borderRadius: '16px',
              padding: '18px 20px',
              position: 'relative',
              overflow: 'hidden'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                <motion.span
                  animate={{ scale: [1, 1.2, 1], rotate: [-5, 5, -5] }}
                  transition={{ duration: 1.5, repeat: Infinity }}
                  style={{ fontSize: '28px', filter: 'drop-shadow(0 0 8px #FFD700)' }}
                >🔥</motion.span>
                <span style={{ fontSize: '11px', color: 'rgba(255,215,0,0.7)', fontFamily: "'Courier New', monospace", textTransform: 'uppercase', letterSpacing: '1px' }}>
                  {t('home.stats.streak')}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <AnimatedNumber value={streak} color="#FFD700" fontSize={34} />
                <span style={{ fontSize: '13px', color: '#FFD700', fontWeight: '600', fontFamily: "'Courier New', monospace" }}>{t('home.stats.days')}</span>
              </div>
              <div style={{ fontSize: '10px', color: 'rgba(255,215,0,0.5)', fontFamily: "'Courier New', monospace", marginTop: '4px' }}>
                {streak >= 30 ? '🏆 ' + t('dashboardBlog.habitFormed', '已形成稳定习惯') : streak >= 7 ? '🔥 ' + t('dashboardBlog.greatMomentum', '势头不错') : '🚀 ' + t('dashboardBlog.buildingHabit', '新习惯养成中')}
              </div>
            </motion.div>

            {/* 总积分 - 数字滚动动画 */}
            <motion.div variants={fadeInUp} style={{
              background: 'linear-gradient(135deg, rgba(0,240,255,0.12), rgba(0,136,255,0.06))',
              border: '1px solid rgba(0,240,255,0.25)',
              borderRadius: '16px',
              padding: '18px 20px',
              position: 'relative',
              overflow: 'hidden'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                <motion.span
                  animate={{ rotate: [0, 360] }}
                  transition={{ duration: 4, repeat: Infinity, ease: 'linear' }}
                  style={{ fontSize: '28px', filter: 'drop-shadow(0 0 8px #00f0ff)' }}
                >⚡</motion.span>
                <span style={{ fontSize: '11px', color: 'rgba(0,240,255,0.7)', fontFamily: "'Courier New', monospace", textTransform: 'uppercase', letterSpacing: '1px' }}>
                  {t('dashboardBlog.totalPoints', '总积分')}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <AnimatedNumber value={points} color="#00f0ff" fontSize={34} />
                <span style={{ fontSize: '13px', color: '#00f0ff', fontWeight: '600', fontFamily: '"Courier New", monospace' }}>{t('common.points')}</span>
              </div>
              <div style={{ fontSize: '10px', color: 'rgba(0,240,255,0.5)', fontFamily: "'Courier New', monospace'", marginTop: '4px' }}>
                {t('dashboardBlog.pointsToNext', { points: Math.round((100 - rankProgress) * 5), unit: t('common.points'), nextRank: getLocalizedRankName(nextRank) || t('dashboardBlog.maxLevel') })}
              </div>
            </motion.div>

            {/* 本周排名 - 带趋势箭头 */}
            <motion.div variants={fadeInUp} style={{
              background: 'linear-gradient(135deg, rgba(0,255,136,0.12), rgba(0,200,100,0.06))',
              border: '1px solid rgba(0,255,136,0.25)',
              borderRadius: '16px',
              padding: '18px 20px',
              position: 'relative',
              overflow: 'hidden'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                <motion.span
                  animate={{ y: [0, -5, 0] }}
                  transition={{ duration: 2, repeat: Infinity }}
                  style={{ fontSize: '28px', filter: 'drop-shadow(0 0 8px #00ff88)' }}
                >📈</motion.span>
                <span style={{ fontSize: '11px', color: 'rgba(0,255,136,0.7)', fontFamily: "'Courier New', monospace", textTransform: 'uppercase', letterSpacing: '1px' }}>
                  {t('dashboardBlog.weeklyRanking', '本周排名')}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <AnimatedNumber value={rankingUsers.findIndex(u => u.id === currentUser?.id) + 1 || '-'} color="#00ff88" fontSize={34} />
                <motion.span
                  animate={{ y: [0, -3, 0] }}
                  transition={{ duration: 1.5, repeat: Infinity }}
                  style={{ fontSize: '18px' }}>⬆️</motion.span>
              </div>
              <div style={{ fontSize: '10px', color: 'rgba(0,255,136,0.5)', fontFamily: "'Courier New', monospace'", marginTop: '4px' }}>
                {t('dashboardBlog.topPerformers', { count: Math.min(rankingUsers.length, 5) })}
              </div>
            </motion.div>

            {/* 完成目标数 - 进度环 */}
            <motion.div variants={fadeInUp} style={{
              background: 'linear-gradient(135deg, rgba(255,107,107,0.12), rgba(255,68,68,0.06))',
              border: '1px solid rgba(255,107,107,0.25)',
              borderRadius: '16px',
              padding: '18px 20px',
              position: 'relative',
              overflow: 'hidden'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                <motion.span
                  animate={{ scale: [1, 1.15, 1] }}
                  transition={{ duration: 2, repeat: Infinity }}
                  style={{ fontSize: '28px', filter: 'drop-shadow(0 0 8px #ff6b6b)' }}
                >🎯</motion.span>
                <span style={{ fontSize: '11px', color: 'rgba(255,107,107,0.7)', fontFamily: "'Courier New', monospace", textTransform: 'uppercase', letterSpacing: '1px' }}>
                  {t('dashboardBlog.activeGoals', '活跃目标')}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <AnimatedNumber value={activeGoals.length} color="#ff6b6b" fontSize={34} />
                <span style={{ fontSize: '13px', color: '#ff6b6b', fontWeight: '600', fontFamily: "'Courier New', monospace" }}>{t('dashboardBlog.unit', '个')}</span>
              </div>
              <div style={{ fontSize: '10px', color: 'rgba(255,107,107,0.5)', fontFamily: "'Courier New', monospace'", marginTop: '4px' }}>
                {activeGoals.length > 0 ? activeGoals.slice(0, 2).map(g => g.title).join(' · ') : t('dashboardBlog.setNewGoal', '点击设定新目标 →')}
              </div>
            </motion.div>
          </motion.div>
            </>
          ) : (
            /* ── 访客模式：简洁欢迎界面（不含任何私有数据） ── */
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.5 }}
              >
                <div style={{
                  fontSize: '48px',
                  marginBottom: '16px',
                  filter: 'drop-shadow(0 0 20px rgba(0,240,255,0.5))'
                }}>⬡</div>
                <h1 style={{
                  fontSize: '26px',
                  fontWeight: '800',
                  color: '#fff',
                  margin: '0 0 8px',
                  fontFamily: "'Courier New', monospace",
                  letterSpacing: '3px',
                  textShadow: '0 0 20px rgba(0,240,255,0.4)'
                }}>
                  {t('dashboardBlog.welcomeTitle', 'GROWTH DASHBOARD')}
                </h1>
                <p style={{
                  fontSize: '13px',
                  color: 'rgba(255,255,255,0.5)',
                  margin: '0 0 24px',
                  fontFamily: "'Courier New', monospace",
                  letterSpacing: '1px'
                }}>
                  {t('dashboardBlog.guestWelcome', '探索个人成长轨迹，记录每一天的进步')}
                </p>
              </motion.div>

              {/* 时间显示 */}
              <div style={{ marginTop: '16px' }}>
                <motion.div
                  animate={{ scale: [1, 1.02, 1] }}
                  transition={{ duration: 2, repeat: Infinity }}
                  style={{
                    fontSize: '36px',
                    fontWeight: '700',
                    color: '#00f0ff',
                    fontFamily: "'Courier New', monospace",
                    letterSpacing: '6px',
                    textShadow: '0 0 30px rgba(0,240,255,0.6)'
                  }}
                >
                  {formatTime(currentTime)}
                </motion.div>
                <div style={{
                  fontSize: '12px',
                  color: 'rgba(255,255,255,0.4)',
                  fontFamily: "'Courier New', monospace",
                  marginTop: '4px',
                  letterSpacing: '1px'
                }}>
                  {new Date().toLocaleDateString(getDateLocale(), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}
                </div>
              </div>

              {/* 访客 CTA：引导登录 */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
                style={{ marginTop: '28px' }}
              >
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => navigate('/login')}
                  style={{
                    padding: '14px 40px',
                    borderRadius: '20px',
                    border: '1px solid rgba(57,255,20,0.4)',
                    background: 'linear-gradient(135deg, rgba(57,255,20,0.15), rgba(0,255,136,0.08))',
                    color: 'var(--matrix-green)',
                    fontSize: '14px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    fontFamily: "'Courier New', monospace",
                    letterSpacing: '2px',
                    boxShadow: '0 0 20px rgba(57,255,20,0.2), inset 0 0 20px rgba(57,255,20,0.05)',
                    transition: 'all 0.3s ease'
                  }}
                >
                  🔑 {t('dashboardBlog.loginToExplore', '登录以解锁完整体验')}
                </motion.button>
              </motion.div>
            </div>
          )}
        </motion.header>

        {/* ====== 快速操作浮动按钮组 ====== */}
        {currentUser && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '24px',
              flexWrap: 'wrap',
              gap: '16px'
            }}
          >
            {/* 左侧：一键签到 CTA 按钮 */}
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={handleCheckIn}
              disabled={checkedInToday}
              style={{
                padding: '16px 36px',
                borderRadius: '20px',
                border: 'none',
                background: checkedInToday
                  ? 'linear-gradient(135deg, rgba(0,255,136,0.3), rgba(0,200,100,0.2))'
                  : 'linear-gradient(135deg, #FFD700, #FFA500)',
                color: checkedInToday ? '#00ff88' : '#000',
                fontSize: '16px',
                fontWeight: '800',
                cursor: checkedInToday ? 'not-allowed' : 'pointer',
                fontFamily: "'Courier New', monospace",
                letterSpacing: '2px',
                boxShadow: checkedInToday
                  ? '0 4px 20px rgba(0,255,136,0.3)'
                  : '0 8px 32px rgba(255,215,0,0.5), 0 0 60px rgba(255,215,0,0.2)',
                transition: 'all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                position: 'relative',
                overflow: 'hidden'
              }}
            >
              {!checkedInToday && (
                <motion.span
                  animate={{ rotate: [0, 10, -10, 0] }}
                  transition={{ duration: 2, repeat: Infinity }}
                  style={{ fontSize: '24px' }}
                >✨</motion.span>
              )}
              {checkedInToday ? `✅ ${t('dashboardBlog.checkedIn', '今日已签到')}` : t('dashboardBlog.checkInNow', '立即签到')}
            </motion.button>

            {/* 右侧：快捷操作按钮组 */}
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <motion.button
                whileHover={{ scale: 1.05, y: -2 }}
                whileTap={{ scale: 0.95 }}
                onClick={handleQuickRecord}
                style={{
                  padding: '12px 24px',
                  borderRadius: '16px',
                  border: '2px solid rgba(255,215,0,0.4)',
                  background: 'linear-gradient(135deg, rgba(255,215,0,0.15), rgba(255,215,0,0.05))',
                  color: '#FFD700',
                  fontSize: '13px',
                  fontWeight: '700',
                  cursor: 'pointer',
                  fontFamily: "'Courier New', monospace",
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  boxShadow: '0 4px 16px rgba(255,215,0,0.15)',
                  transition: 'all 0.3s ease'
                }}
              >
                ⚡ {t('dashboardBlog.quickRecord', '快速记录')}
              </motion.button>

              <motion.button
                whileHover={{ scale: 1.05, y: -2 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => pomodoro.isRunning ? pomodoro.pauseTimer() : pomodoro.startTimer()}
                style={{
                  padding: '12px 24px',
                  borderRadius: '16px',
                  border: `2px solid ${pomodoro.isRunning ? 'rgba(255,107,107,0.6)' : 'rgba(255,107,107,0.3)'}`,
                  background: `linear-gradient(135deg, ${pomodoro.isRunning ? 'rgba(255,107,107,0.25)' : 'rgba(255,107,107,0.1)'}, ${pomodoro.isRunning ? 'rgba(255,107,107,0.1)' : 'rgba(255,107,107,0.03)'})`,
                  color: '#ff6b6b',
                  fontSize: '13px',
                  fontWeight: '700',
                  cursor: 'pointer',
                  fontFamily: "'Courier New', monospace",
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  boxShadow: pomodoro.isRunning ? '0 4px 20px rgba(255,107,107,0.3)' : '0 4px 16px rgba(255,107,107,0.1)',
                  transition: 'all 0.3s ease'
                }}
              >
                🍅 {pomodoro.isRunning ? t('dashboardBlog.running', '进行中') : t('dashboardBlog.startPomodoro', '启动番茄钟')}
              </motion.button>

              <motion.button
                whileHover={{ scale: 1.05, y: -2 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => navigate('/goals')}
                style={{
                  padding: '12px 24px',
                  borderRadius: '16px',
                  border: '2px solid rgba(0,240,255,0.3)',
                  background: 'linear-gradient(135deg, rgba(0,240,255,0.1), rgba(0,240,255,0.03))',
                  color: '#00f0ff',
                  fontSize: '13px',
                  fontWeight: '700',
                  cursor: 'pointer',
                  fontFamily: "'Courier New', monospace",
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  boxShadow: '0 4px 16px rgba(0,240,255,0.1)',
                  transition: 'all 0.3s ease'
                }}
              >
                🎯 {t('nav.goals')}
              </motion.button>
            </div>
          </motion.div>
        )}

        {/* ====== 🎨 Bento Grid 主布局 ====== */}
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="show"
          style={{
            display: 'grid',
            gridTemplateColumns: currentUser ? '2fr 1fr' : '1fr',
            gridTemplateRows: currentUser ? 'auto auto auto' : 'auto auto',
            gap: '20px',
            marginBottom: '24px'
          }}
        >
          {/* --- 左上大卡片：成长雷达图 --- */}
          {currentUser && (
            <motion.div
              variants={fadeInUp}
              style={{
                ...panelStyle,
                padding: '28px',
                gridColumn: '1 / 2',
                gridRow: '1 / 3',
                minHeight: '520px'
              }}
            >
              <div style={cornerLines('var(--matrix-green)')} /><div style={cornerLinesBR('var(--matrix-green)')} />
              <SectionTitle icon="🛰️" title={t('dashboardBlog.growthRadar', '成长雷达')} subtitle={t('dashboardBlog.radarSubtitle', '六维能力实时监测')} color="var(--matrix-green)" />

              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
                <RadarChart
                  dimensions={(() => {
                    // Date.now() is acceptable here: the radar is a snapshot at render time

                    const monthAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;

                    const healthCheckIns = userCheckIns.filter(c => c.category === 'HEALTH' && c.timestamp >= monthAgo);
                    const studyCheckIns = userCheckIns.filter(c => c.category === 'STUDY' && c.timestamp >= monthAgo);
                    const workCheckIns = userCheckIns.filter(c => c.category === 'WORK' && c.timestamp >= monthAgo);
                    const disciplineCheckIns = userCheckIns.filter(c => c.category === 'DISCIPLINE' && c.timestamp >= monthAgo);
                    const reviewCheckIns = userCheckIns.filter(c => c.category === 'REVIEW' && c.timestamp >= monthAgo);

                    const meditationTraining = userTrainingLogs.filter(t => t.type === 'meditation');
                    const cognitiveTraining = userTrainingLogs.filter(t => ['schulte', 'memory', 'stroop'].includes(t.type));

                    const healthScore = Math.min(Math.round((healthCheckIns.length * 8 + meditationTraining.length * 5) * 1.2), 100);

                    const studyScore = Math.min(Math.round((studyCheckIns.length * 8 + cognitiveTraining.length * 6 + userNotes.length * 3) * 1.2), 100);

                    const workScore = Math.min(Math.round(workCheckIns.length * 10 * 1.2), 100);

                    const disciplineScore = Math.min(Math.round((disciplineCheckIns.length * 10 + streak * 2) * 1.2), 100);

                    const reviewScore = Math.min(Math.round(reviewCheckIns.length * 10 * 1.2), 100);

                    const growthScore = Math.min(Math.round(points / 4 + activeGoals.length * 8 + blogStats.totalPosts * 2), 100);


                    return [
                      { label: t('lifeflow.dimensions.health'), value: healthScore || 15, maxValue: 100, color: '#00ff88' },
                      { label: t('lifeflow.dimensions.study'), value: studyScore || 20, maxValue: 100, color: '#00f0ff' },
                      { label: t('lifeflow.dimensions.work'), value: workScore || 12, maxValue: 100, color: '#ffd93d' },
                      { label: t('lifeflow.dimensions.discipline'), value: disciplineScore || 18, maxValue: 100, color: '#ff6b6b' },
                      { label: t('lifeflow.dimensions.review'), value: reviewScore || 10, maxValue: 100, color: '#c084fc' },
                      { label: t('lifeflow.dimensions.growth'), value: growthScore || 25, maxValue: 100, color: 'var(--matrix-green)' },
                    ];
                  })()}
                  width={520} height={380}
                  title={t('dashboardBlog.radarScan', '技能雷达扫描')}
                  subtitle={t('dashboardBlog.radarDist', '近30日能力分布')}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-around', paddingTop: '16px', borderTop: '1px solid var(--matrix-green-dim)', marginTop: '16px' }}>
                {[
                  { v: blogStats.totalPosts || posts.length, l: t('home.stats.totalArticles', '总文章'), c: '#00f0ff' },
                  { v: todayCheckInCount, l: t('home.stats.todayCheckins'), c: '#00ff88' },
                  { v: tags.length, l: t('home.stats.tagsCount', '标签数'), c: '#ff6b6b' },
                  { v: userStats.activeUsers || rankingUsers.length, l: t('home.stats.activeUsers'), c: '#ffd93d' },
                ].map((it, i) => (
                  <div key={i} style={{ textAlign: 'center' }}>
                    <AnimatedNumber value={it.v} color={it.c} fontSize={26} />
                    <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.35)', fontFamily: "'Courier New', monospace", marginTop: '4px' }}>{it.l}</div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {/* --- 右上中卡片：访问态势感知 Globe --- */}
          <motion.div
            variants={fadeInUp}
            style={{
              ...panelStyle,
              padding: '24px',
              gridColumn: currentUser ? '2 / 3' : '1 / -1',
              gridRow: '1 / 2',
              minHeight: currentUser ? '400px' : '480px'
            }}
          >
            <div style={cornerLines('#00f0ff')} /><div style={cornerLinesBR('#00f0ff')} />
            <SectionTitle icon="🌐" title={t('home.visitTitle')} subtitle={t('home.visitSubtitle')} color="#00f0ff" />

            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
              <KasperskyGlobe
                width={currentUser ? 480 : 900}
                height={280}
                visitors={recentVisitors.map(v => ({
                  id: v.id,
                  ip: v.ip,
                  country: v.country || null,
                  city: v.city || null,
                  lat: v.lat ?? null,
                  lng: v.lng ?? null,
                  path: v.path || null,
                  visitedAt: v.visitedAt,
                }))}
              />
            </div>

            {/* 访客核心指标 */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', marginBottom: '14px' }}>
              {[
                { v: visitorStats.todayCount, l: t('common.today'), cl: '#00f0ff' },
                { v: visitorStats.weekCount, l: t('common.thisWeek'), cl: '#00ff88' },
                { v: visitorStats.uniqueIPs, l: t('home.stats.uniqueIPs', '独立IP'), cl: '#ffd93d' },
                { v: visitorStats.totalCount, l: t('home.stats.totalVisitors', '累计'), cl: '#ff6b6b' },
              ].map((it, i) => (
                <GlassStatCard
                  key={i}
                  icon=""
                  label={it.l}
                  value={it.v}
                  unit=""
                  color={it.cl}
                  index={i}
                  compact
                />
              ))}
            </div>

            {/* 实时访问日志 */}
            <div style={{
              background: 'linear-gradient(180deg, rgba(0,30,40,0.55), rgba(0,12,18,0.4))',
              border: '1px solid rgba(0,240,255,0.14)',
              borderRadius: '14px',
              padding: '14px',
              overflow: 'hidden',
              boxShadow: 'inset 0 1px 0 rgba(0,240,255,0.06), 0 6px 24px rgba(0,0,0,0.22)'
            }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                marginBottom: '12px',
                paddingBottom: '10px',
                borderBottom: '1px solid rgba(0,240,255,0.1)'
              }}>
                <span style={{ fontSize: '16px' }}>🛰️</span>
                <span style={{
                  fontSize: '12px',
                  fontWeight: '700',
                  color: '#00f0ff',
                  fontFamily: "'Courier New', monospace",
                  letterSpacing: '1px'
                }}>{t('dashboardBlog.recentVisits', '实时访问日志')}</span>
                {displayVisitors.length === 0 ? (
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    fontSize: '9px',
                    color: 'rgba(255,255,255,0.35)',
                    fontFamily: "'Courier New', monospace"
                  }}>
                    <span style={{
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      background: '#888888',
                      boxShadow: '0 0 4px rgba(136,136,136,0.5)'
                    }} />
                    {t('dashboardBlog.standby', 'STANDBY')}
                  </span>
                ) : (
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    fontSize: '9px',
                    color: 'rgba(0,240,255,0.55)',
                    fontFamily: "'Courier New', monospace"
                  }}>
                    <span style={{
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      background: '#00f0ff',
                      boxShadow: '0 0 8px #00f0ff',
                      animation: 'pulseDot 1.6s ease-in-out infinite'
                    }} />
                    {t('dashboardBlog.liveFeed', 'LIVE FEED')}
                  </span>
                )}
                <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, rgba(0,240,255,0.25), transparent)' }} />
                <span style={{
                  fontSize: '10px',
                  color: '#00f0ff',
                  fontFamily: "'Courier New', monospace",
                  background: 'rgba(0,240,255,0.1)',
                  padding: '3px 10px',
                  borderRadius: '12px',
                  border: '1px solid rgba(0,240,255,0.15)'
                }}>{displayVisitors.length} {t('dashboardBlog.records', '条')}</span>
              </div>

              <div style={{
                display: 'grid',
                gridTemplateColumns: '74px 100px minmax(90px, 1.1fr) minmax(110px, 1.4fr) 78px',
                gap: '12px',
                padding: '0 8px 8px',
                fontSize: '10px',
                color: 'rgba(0,240,255,0.7)',
                fontFamily: "'Courier New', monospace",
                letterSpacing: '0.8px',
                borderBottom: '1px solid rgba(0,240,255,0.08)',
                marginBottom: '6px',
                fontWeight: '700',
                textTransform: 'uppercase'
              }}>
                <span>{t('common.time', '时间')}</span>
                <span>IP</span>
                <span>{t('dashboardBlog.location', '地区')}</span>
                <span>UA / OS</span>
                <span style={{ textAlign: 'right' }}>{t('dashboardBlog.path', '路径')}</span>
              </div>

              <div
                ref={visitLogRef}
                onMouseEnter={() => { visitLogPausedRef.current = true; }}
                onMouseLeave={() => { visitLogPausedRef.current = false; }}
                style={{
                  maxHeight: '160px',
                  overflowY: 'auto',
                  paddingRight: '6px',
                  scrollbarWidth: 'thin',
                  scrollbarColor: 'rgba(0,240,255,0.25) transparent'
                }}
              >
                {displayVisitors.length === 0 && (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    padding: '20px',
                    fontSize: '11px',
                    color: 'rgba(255,255,255,0.25)',
                    fontFamily: "'Courier New', monospace"
                  }}>
                    <span style={{ fontSize: '14px' }}>📡</span>
                    {t('dashboardBlog.noVisits', '暂无访问记录')}
                  </div>
                )}
                {displayVisitors.slice(0, 20).map((v, idx) => {
                  const visitedTime = new Date(v.visitedAt);
                  const timeStr = isNaN(visitedTime.getTime())
                    ? '--:--:--'
                    : visitedTime.toLocaleTimeString(getDateLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
                  const location = [v.country, v.city || v.region].filter(Boolean).join(' / ') || t('dashboardBlog.unknownLocation', '未知地区');
                  const knownUa = [v.device, v.browser, v.os].filter(x => x && x !== 'Unknown');
                  const ua = knownUa.length > 0 ? knownUa.join(' · ') : '—';
                  const path = v.path || '/';
                  const rowBg = idx % 2 === 0 ? 'rgba(0,240,255,0.04)' : 'rgba(255,255,255,0.02)';
                  return (
                    <div
                      key={v.id}
                      style={{
                        position: 'relative',
                        display: 'grid',
                        gridTemplateColumns: '74px 100px minmax(90px, 1.1fr) minmax(110px, 1.4fr) 78px',
                        gap: '12px',
                        alignItems: 'center',
                        padding: '8px 8px',
                        borderRadius: '8px',
                        background: rowBg,
                        fontSize: '12px',
                        fontFamily: "'Courier New', monospace",
                        color: 'rgba(255,255,255,0.85)',
                        transition: 'all 0.2s ease',
                        cursor: 'default',
                        marginBottom: '4px',
                        borderLeft: '3px solid #00f0ff',
                      }}
                      onMouseEnter={e => {
                        e.currentTarget.style.background = 'rgba(0,240,255,0.12)';
                        e.currentTarget.style.transform = 'translateX(4px)';
                      }}
                      onMouseLeave={e => {
                        e.currentTarget.style.background = rowBg;
                        e.currentTarget.style.transform = 'translateX(0)';
                      }}
                    >
                      <span style={{
                        color: '#00f0ff',
                        fontWeight: '700',
                        background: 'rgba(0,240,255,0.1)',
                        padding: '3px 6px',
                        borderRadius: '5px',
                        textAlign: 'center',
                        border: '1px solid rgba(0,240,255,0.18)',
                        fontSize: '11px'
                      }}>{timeStr}</span>
                      <span style={{ color: 'rgba(255,255,255,0.8)', letterSpacing: '0.3px', fontSize: '11px' }}>{v.ip}</span>
                      <span style={{ color: 'rgba(255,255,255,0.78)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{location}</span>
                      <span style={{ color: 'rgba(255,255,255,0.6)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '11px' }}>{ua}</span>
                      <span style={{
                        color: '#ffd93d',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        textAlign: 'right',
                        background: 'rgba(255,217,61,0.08)',
                        padding: '3px 8px',
                        borderRadius: '5px',
                        border: '1px solid rgba(255,217,61,0.15)',
                        fontSize: '11px'
                      }}>{path}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>

          {/* --- VIP 特权预览区（转化触点）--- */}
          {currentUser && (
            <motion.div
              variants={fadeInUp}
              whileHover={{ scale: 1.02, boxShadow: '0 20px 60px rgba(255,215,0,0.3)' }}
              style={{
                ...panelStyle,
                padding: '24px',
                gridColumn: '2 / 3',
                gridRow: '2 / 3',
                background: 'linear-gradient(135deg, rgba(255,215,0,0.1) 0%, rgba(255,165,0,0.05) 50%, rgba(255,215,0,0.08) 100%)',
                border: '2px solid rgba(255,215,0,0.3)',
                cursor: 'pointer',
                position: 'relative',
                overflow: 'hidden'
              }}
              onClick={() => navigate('/pricing')}
            >
              {/* 发光背景效果 */}
              <div style={{
                position: 'absolute',
                top: '-50%',
                right: '-50%',
                width: '100%',
                height: '100%',
                background: 'radial-gradient(circle, rgba(255,215,0,0.15) 0%, transparent 70%)',
                animation: 'pulse 3s ease-in-out infinite'
              }} />

              <div style={cornerLines('#FFD700')} /><div style={cornerLinesBR('#FFD700')} />

              <div style={{ position: 'relative', zIndex: 1 }}>
                <div style={{
                  fontSize: '18px',
                  fontWeight: '800',
                  color: '#FFD700',
                  marginBottom: '16px',
                  fontFamily: "'Courier New', monospace",
                  letterSpacing: '2px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px'
                }}>
                  <motion.span
                    animate={{ rotate: [0, 15, -15, 0] }}
                    transition={{ duration: 2, repeat: Infinity }}
                    style={{ fontSize: '28px' }}
                  >👑</motion.span>
                  {t('dashboardBlog.unlockMore', '解锁更多特权')}
                </div>

                {/* 锁定的高级功能图标列表 */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginBottom: '20px' }}>
                  {[
                    { icon: '📊', label: t('dashboardBlog.advancedAnalytics', '高级数据分析'), locked: true },
                    { icon: '🎨', label: t('dashboardBlog.customThemes', '自定义主题'), locked: true },
                    { icon: '⚡', label: t('dashboardBlog.prioritySupport', '优先支持'), locked: true },
                  ].map((feature, idx) => (
                    <motion.div
                      key={idx}
                      whileHover={{ scale: 1.05, y: -3 }}
                      style={{
                        background: 'rgba(0,0,0,0.3)',
                        border: '1px solid rgba(255,215,0,0.2)',
                        borderRadius: '12px',
                        padding: '14px 10px',
                        textAlign: 'center',
                        position: 'relative'
                      }}
                    >
                      <div style={{ fontSize: '28px', marginBottom: '6px' }}>{feature.icon}</div>
                      <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.6)', fontFamily: "'Courier New', monospace", lineHeight: 1.3 }}>
                        {feature.label}
                      </div>
                      {feature.locked && (
                        <div style={{
                          position: 'absolute',
                          top: '6px',
                          right: '6px',
                          fontSize: '14px'
                        }}>🔒</div>
                      )}
                    </motion.div>
                  ))}
                </div>

                {/* 升级到 Pro CTA 按钮 - 发光效果 */}
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  style={{
                    width: '100%',
                    padding: '14px',
                    borderRadius: '16px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #FFD700, #FFA500)',
                    color: '#000',
                    fontSize: '15px',
                    fontWeight: '800',
                    cursor: 'pointer',
                    fontFamily: "'Courier New', monospace",
                    letterSpacing: '2px',
                    boxShadow: '0 8px 32px rgba(255,215,0,0.5), 0 0 60px rgba(255,215,0,0.2), inset 0 1px 0 rgba(255,255,255,0.3)',
                    transition: 'all 0.3s ease',
                    position: 'relative',
                    overflow: 'hidden'
                  }}
                >
                  <motion.span
                    animate={{ boxShadow: ['0 0 20px rgba(255,215,0,0.8)', '0 0 40px rgba(255,215,0,1)', '0 0 20px rgba(255,215,0,0.8)'] }}
                    transition={{ duration: 2, repeat: Infinity }}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      borderRadius: '16px',
                      pointerEvents: 'none'
                    }}
                  />
                  ✨ {t('dashboardBlog.upgradeToPro', '升级到 Pro')}
                </motion.button>
              </div>
            </motion.div>
          )}

          {/* --- 底部全宽：排行榜 + 热力图 + 标签云 --- */}
          <motion.div
            variants={fadeInUp}
            style={{
              ...panelStyle,
              padding: '24px',
              gridColumn: '1 / -1',
              gridRow: currentUser ? '3 / 4' : '2 / 3'
            }}
          >
            <div style={cornerLines('#FFD700')} /><div style={cornerLinesBR('#FFD700')} />

            {/* 底部统计面板：登录 3 列 2 行，访客 2×2 均匀网格 */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: currentUser ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)',
              gridTemplateRows: 'repeat(2, 1fr)',
              gap: '20px',
              alignItems: 'stretch'
            }}>

              {/* 左：TOP排行榜 */}
              <div style={{ gridArea: currentUser ? '1 / 1 / 2 / 2' : '1 / 1 / 2 / 2', height: '100%', display: 'flex', flexDirection: 'column' }}>
                  <div style={{
                    fontSize: '14px',
                    fontWeight: '700',
                    color: '#FFD700',
                    marginBottom: '16px',
                    fontFamily: "'Courier New', monospace",
                    letterSpacing: '1px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px'
                  }}>
                    <span style={{ fontSize: '22px', animation: 'float 3s ease-in-out infinite' }}>🏆</span>
                    <span style={{ flex: 1 }}>{t('dashboardBlog.leaderboard', '用户排行榜')}</span>
                    <span style={{
                      fontSize: '10px',
                      color: 'rgba(255,215,0,0.5)',
                      fontWeight: '600',
                      background: 'rgba(255,215,0,0.1)',
                      padding: '3px 8px',
                      borderRadius: '12px'
                    }}>
                      TOP {rankingUsers.length}
                    </span>
                  </div>

                  {rankingUsers.map((u, i) => (
                  <div key={i} className="leader-card" style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '12px 14px',
                    background: i === 0
                      ? 'linear-gradient(135deg, rgba(255,215,0,0.15), rgba(255,215,0,0.05))'
                      : 'rgba(255,255,255,0.02)',
                    borderRadius: '12px',
                    marginBottom: '8px',
                    border: i < 3
                      ? `1px solid ${['rgba(255,215,0,0.3)','rgba(192,192,192,0.25)','rgba(205,127,50,0.25)'][i]}`
                      : '1px solid rgba(255,255,255,0.05)',
                    position: 'relative',
                    overflow: 'hidden'
                  }}>
                    {i === 0 && (
                      <div style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        height: '2px',
                        background: 'linear-gradient(90deg, #FFD700, #FFA500)',
                        boxShadow: '0 0 10px #FFD700'
                      }} />
                    )}
                    <div style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '50%',
                      background: i === 0
                        ? 'linear-gradient(135deg, #FFD700, #FFA500)'
                        : i === 1
                          ? 'linear-gradient(135deg, #C0C0C0, #A9A9A9)'
                          : i === 2
                            ? 'linear-gradient(135deg, #CD7F32, #B8860B)'
                            : 'rgba(255,255,255,0.1)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '16px',
                      fontWeight: 'bold',
                      color: i < 3 ? '#000' : '#fff',
                      fontFamily: "'Courier New', monospace",
                      boxShadow: i < 3 ? `0 0 18px ${['rgba(255,215,0,0.5)','rgba(192,192,192,0.4)','rgba(205,127,50,0.4)'][i]}` : 'none'
                    }}>
                      {i < 3 ? ['🥇','🥈','🥉'][i] : i + 1}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{
                        fontSize: '14px',
                        color: i === 0 ? '#FFD700' : '#fff',
                        fontFamily: "'Courier New', monospace",
                        fontWeight: i === 0 ? '700' : '500',
                        marginBottom: '2px'
                      }}>
                        {u.name}
                      </div>
                      <div style={{
                        fontSize: '11px',
                        color: 'rgba(255,255,255,0.4)',
                        fontFamily: "'Courier New', monospace",
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}>
                        <span>{u.rank.icon}</span>
                        <span>{getLocalizedRankName(u.rank)}</span>
                      </div>
                    </div>
                    <div style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-end'
                    }}>
                      <span style={{
                        fontSize: '18px',
                        fontWeight: '800',
                        color: i === 0 ? '#FFD700' : 'rgba(255,255,255,0.7)',
                        fontFamily: "'Courier New', monospace",
                        textShadow: i === 0 ? '0 0 12px rgba(255,215,0,0.5)' : 'none'
                      }}>
                        {u.points}
                      </span>
                      <span style={{
                        fontSize: '10px',
                        color: 'rgba(255,255,255,0.3)',
                        fontFamily: "'Courier New', monospace"
                      }}>
                        {t('common.points')}
                      </span>
                    </div>
                  </div>
                ))}
                {rankingUsers.length === 0 && (
                  <div style={{
                    textAlign: 'center',
                    padding: '24px 14px',
                    fontSize: '13px',
                    fontFamily: "'Courier New', monospace",
                    color: 'rgba(255,255,255,0.3)',
                    background: 'rgba(0,0,0,0.2)',
                    borderRadius: '12px'
                  }}>
                    <div style={{ fontSize: '28px', marginBottom: '10px', animation: 'float 3s ease-in-out infinite' }}>🎖️</div>
                    <div>{t('dashboardBlog.noRanking', '暂无排名数据')}</div>
                    <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.2)', marginTop: '4px' }}>{t('dashboardBlog.goGetPoints', '快去获取积分吧')}</div>
                  </div>
                )}
              </div>

              {/* 左下：本周热力图（登录用户看个人，访客看全站） */}
              <div style={{ gridArea: currentUser ? '2 / 1 / 3 / 2' : '2 / 1 / 3 / 2', height: '100%', display: 'flex', flexDirection: 'column' }}>
                  <div style={{
                    fontSize: '14px',
                    fontWeight: '700',
                    color: '#00f0ff',
                    marginBottom: '16px',
                    fontFamily: "'Courier New', monospace",
                    letterSpacing: '1px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px'
                  }}>
                    <span style={{ fontSize: '22px', animation: 'float 3s ease-in-out infinite' }}>🔥</span>
                    <span style={{ flex: 1 }}>{currentUser ? t('dashboardBlog.heatmap', '本周热力图') : t('dashboardBlog.globalHeatmap', '全站热力图')}</span>
                  </div>
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(7, 1fr)',
                    gap: '6px',
                    textAlign: 'center',
                    background: 'rgba(0,0,0,0.3)',
                    padding: '14px',
                    borderRadius: '12px'
                  }}>
                    {weeklyData.map((d, i) => (
                      <div key={i} style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '6px'
                      }}>
                        <div style={{
                          fontSize: '11px',
                          color: 'var(--matrix-green-dim)',
                          fontFamily: "'Courier New', monospace",
                          fontWeight: '600'
                        }}>
                          {formatWeekday(d.date)}
                        </div>
                        <div className="heat-cell" style={{
                          background: getHeatColor(d.points),
                          borderRadius: '8px',
                          height: '36px',
                          width: '100%',
                          boxShadow: d.points > 0 ? `0 0 10px ${getHeatColor(d.points)}` : 'none'
                        }} />
                        <div style={{
                          fontSize: '10px',
                          color: d.points > 0 ? '#FFD700' : 'rgba(255,255,255,0.3)',
                          fontFamily: "'Courier New', monospace",
                          fontWeight: d.points > 0 ? '700' : '400'
                        }}>
                          +{d.points}
                        </div>
                      </div>
                    ))}
                  </div>
              </div>

              {/* 中：段位进度 + 快速记录（仅登录用户，跨两行） */}
              {currentUser && (
                <div style={{ gridArea: '1 / 2 / 3 / 3', height: '100%', display: 'flex', flexDirection: 'column' }}>
                  <div style={cornerLines('#aa00ff')} /><div style={cornerLinesBR('#aa00ff')} />
                  <div style={{ fontSize: '13px', fontWeight: '700', color: '#aa00ff', marginBottom: '14px', fontFamily: "'Courier New', monospace", letterSpacing: '1px' }}>📊 {t('dashboardBlog.rankProgress', '段位进度')}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
                    <div style={{ width: '50px', height: '50px', borderRadius: '50%', background: rank.bgGradient, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '26px', border: `3px solid ${rank.color}`, boxShadow: `0 0 18px ${rank.color}55` }}>{rank.icon}</div>
                    <div>
                      <div style={{ fontSize: '18px', fontWeight: '800', color: rank.color, fontFamily: "'Courier New', monospace" }}>{getLocalizedRankName(rank)}</div>
                      {nextRank && <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.35)', fontFamily: "'Courier New', monospace" }}>{t('dashboardBlog.pointsToNext', { points: Math.round((100 - rankProgress) * 5), unit: t('common.points'), nextRank: getLocalizedRankName(nextRank) })}</div>}
                    </div>
                  </div>
                  <div style={{ height: '8px', background: 'rgba(255,255,255,0.06)', borderRadius: '4px', overflow: 'hidden', marginBottom: '6px', position: 'relative' }}>
                    <div style={{ width: `${rankProgress}%`, height: '100%', background: `linear-gradient(90deg, ${rank.color}, ${rank.color}88)`, borderRadius: '4px', boxShadow: `0 0 10px ${rank.color}66`, transition: 'width 0.8s ease' }} />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px', color: 'rgba(255,255,255,0.3)', fontFamily: "'Courier New', monospace", marginBottom: '16px' }}>
                    <span>{getLocalizedRankName(rank)}</span><span>{getLocalizedRankName(nextRank) || t('dashboardBlog.maxLevel')}</span>
                  </div>

                  {currentUser && (
                    <div style={{ marginTop: '8px', padding: '14px', background: 'linear-gradient(135deg, rgba(255,215,0,0.06), rgba(255,215,0,0.02))', borderRadius: '6px', border: '1px dashed rgba(255,215,0,0.25)', cursor: 'pointer' }}
                      onClick={handleQuickRecord}>
                      <div style={{ fontSize: '12px', fontWeight: '700', color: '#FFD700', fontFamily: "'Courier New', monospace", marginBottom: '4px' }}>⚡ {t('dashboardBlog.quickRecord', '快速记录学习')}</div>
                      <div style={{ fontSize: '10px', color: 'rgba(255,215,0,0.45)', fontFamily: "'Courier New', monospace" }}>{t('dashboardBlog.quickRecordHint', '点击记录 · +5-10积分奖励')}</div>
                    </div>
                  )}
                </div>
              )}

              {/* 右上：热门标签 */}
              <div style={{ gridArea: currentUser ? '1 / 3 / 2 / 4' : '1 / 2 / 2 / 3', height: '100%', display: 'flex', flexDirection: 'column' }}>
                <div style={cornerLines('#ff6b6b')} /><div style={cornerLinesBR('#ff6b6b')} />
                  <div style={{
                    fontSize: '14px',
                    fontWeight: '700',
                    color: '#ff6b6b',
                    marginBottom: '16px',
                    fontFamily: "'Courier New', monospace",
                    letterSpacing: '1px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px'
                  }}>
                    <span style={{ fontSize: '22px', animation: 'float 3s ease-in-out infinite' }}>🏷️</span>
                    <span style={{ flex: 1 }}>{t('dashboardBlog.hotTags', '热门标签')}</span>
                  <span style={{
                    fontSize: '10px',
                    color: 'rgba(255,107,107,0.5)',
                    fontWeight: '600',
                    background: 'rgba(255,107,107,0.1)',
                    padding: '3px 8px',
                    borderRadius: '12px'
                  }}>
                    {tags.length} {t('dashboardBlog.unit', '个')}
                  </span>
                </div>
                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '8px',
                  marginBottom: '18px',
                  background: 'rgba(0,0,0,0.2)',
                  padding: '14px',
                  borderRadius: '12px'
                }}>
                  {tags.map(tag => {
                    const maxCount = Math.max(...tags.map(t => t.count), 1);
                    const fs = Math.max(11, Math.min(15, 11 + (tag.count / maxCount) * 4));
                    const op = 0.6 + (tag.count / maxCount) * 0.4;
                    const isS = selectedTag === tag.name;
                    const colors = ['#ff6b6b', '#00f0ff', '#00ff88', '#ffd93d', '#ff00aa', '#aa00ff'];
                    const tagColor = colors[tags.indexOf(tag) % colors.length];
                    return (
                      <button
                        key={tag.name}
                        onClick={() => setSelectedTag(isS ? null : tag.name)}
                        className="tag-button"
                        style={{
                          fontSize: `${fs}px`,
                          padding: '6px 14px',
                          borderRadius: '16px',
                          border: `2px solid ${isS ? tagColor : 'rgba(255,255,255,0.08)'}`,
                          background: isS
                            ? `linear-gradient(135deg, ${tagColor}20, ${tagColor}08)`
                            : 'rgba(255,255,255,0.03)',
                          color: isS ? tagColor : `rgba(255,255,255,${op})`,
                          cursor: 'pointer',
                          fontFamily: "'Courier New', monospace",
                          fontWeight: isS ? '700' : '600',
                          boxShadow: isS ? `0 0 20px ${tagColor}33` : 'none'
                        }}>
                        #{tag.name}
                        <span style={{
                          fontSize: '10px',
                          marginLeft: '6px',
                          opacity: 0.6,
                          background: 'rgba(0,0,0,0.3)',
                          padding: '2px 6px',
                          borderRadius: '8px'
                        }}>
                          {tag.count}
                        </span>
                      </button>
                    );
                  })}
                  {tags.length === 0 && (
                    <div style={{
                      textAlign: 'center',
                      padding: '20px',
                      fontSize: '12px',
                      fontFamily: "'Courier New', monospace",
                      color: 'rgba(255,255,255,0.3)',
                      width: '100%'
                    }}>
                      <div style={{ fontSize: '24px', marginBottom: '8px' }}>📌</div>
                      <div>{t('dashboardBlog.noTags', '暂无标签')}</div>
                    </div>
                  )}
                </div>
              </div>

              {/* 右下：数据统计 */}
              <div style={{ gridArea: currentUser ? '2 / 3 / 3 / 4' : '2 / 2 / 3 / 3', height: '100%', display: 'flex', flexDirection: 'column' }}>
                <div style={{
                  fontSize: '14px',
                  fontWeight: '700',
                  color: '#00f0ff',
                  marginBottom: '16px',
                  fontFamily: "'Courier New', monospace",
                  letterSpacing: '1px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px'
                }}>
                  <span style={{ fontSize: '22px', animation: 'float 3s ease-in-out infinite' }}>📈</span>
                  <span style={{ flex: 1 }}>{t('dashboardBlog.dataStats', '数据统计')}</span>
                </div>
                  {[
                    ...(currentUser ? [
                      { l: t('dashboardBlog.totalPoints', '总积分'), v: points, c: '#FFD700' },
                      { l: t('home.stats.streak') + ` ${streak} ${t('home.stats.days')}`, v: '', c: '#00ff88' },
                    ] : [
                      { l: t('home.stats.totalUsers'), v: userStats.totalUsers, c: '#00f0ff' },
                      { l: t('home.stats.todayCheckins'), v: todayCheckInCount, c: '#00ff88' },
                    ]),
                    { l: t('home.stats.blogPosts'), v: blogStats.totalPosts || posts.length, c: '#ff6b6b' },
                  ].map((it, i) => (
                    <div key={i} style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '12px 14px',
                      background: i === 0
                        ? 'rgba(255,215,0,0.05)'
                        : 'rgba(255,255,255,0.02)',
                      borderRadius: '10px',
                      marginBottom: '8px',
                      border: `1px solid ${it.c}15`,
                      transition: 'all 0.3s ease'
                    }}>
                      <span style={{
                        fontSize: '12px',
                        color: 'rgba(255,255,255,0.6)',
                        fontFamily: "'Courier New', monospace",
                        fontWeight: '500'
                      }}>
                        {it.l}
                      </span>
                      <span style={{
                        fontSize: '18px',
                        fontWeight: '800',
                        color: it.c,
                        fontFamily: "'Courier New', monospace",
                        textShadow: `0 0 10px ${it.c}50`
                      }}>
                        {it.v}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
          </motion.div>
        </motion.div>

        {/* ====== 底部博客列表 ====== */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6, duration: 0.6 }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{
                width: '4px',
                height: '24px',
                background: 'linear-gradient(180deg, #ff6b6b, #ff00aa)',
                borderRadius: '2px',
                boxShadow: '0 0 15px rgba(255,107,107,0.5)',
                animation: 'pulse 2s ease-in-out infinite'
              }} />
              <h2 style={{
                fontSize: '20px',
                fontWeight: '700',
                color: '#fff',
                margin: 0,
                fontFamily: "'Courier New', monospace",
                letterSpacing: '1px'
              }}>
                📝 {t('dashboardBlog.latestBlog', '最新博客')}
              </h2>
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              {currentUser && (
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => navigate('/blog/new')}
                  style={{
                    padding: '10px 22px',
                    borderRadius: '16px',
                    border: '2px solid #ff6b6b',
                    background: 'linear-gradient(135deg, rgba(255,107,107,0.2), rgba(255,68,68,0.1))',
                    color: '#ff6b6b',
                    fontSize: '13px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    boxShadow: '0 4px 16px rgba(255,107,107,0.2)',
                    transition: 'all 0.3s ease',
                    fontFamily: "'Courier New', monospace",
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >✏️ {t('blog.writeArticle')}</motion.button>
              )}
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => navigate('/blog/posts')}
                style={{
                  padding: '10px 20px',
                  borderRadius: '16px',
                  border: '2px solid rgba(0,240,255,0.3)',
                  background: 'linear-gradient(135deg, rgba(0,240,255,0.08), rgba(0,240,255,0.03))',
                  color: '#00f0ff',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  fontFamily: "'Courier New', monospace",
                  transition: 'all 0.3s ease',
                }}
              >{t('dashboardBlog.viewAll', '查看全部')} →</motion.button>
            </div>
          </div>

          {/* 分类标签切换 - 带滑动指示器 */}
          <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', flexWrap: 'wrap', position: 'relative', padding: '4px', background: 'rgba(255,255,255,0.03)', borderRadius: '20px' }}>
            {CATEGORY_IDS.map(cat => (
              <motion.button
                key={cat.id}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setSelectedCategory(cat.id)}
                style={{
                  padding: '8px 18px',
                  borderRadius: '16px',
                  border: `2px solid ${selectedCategory === cat.id ? cat.color : 'transparent'}`,
                  background: selectedCategory === cat.id
                    ? `linear-gradient(135deg, ${cat.color}25, ${cat.color}10)`
                    : 'transparent',
                  color: selectedCategory === cat.id ? cat.color : 'rgba(255,255,255,0.6)',
                  fontSize: '12px',
                  cursor: 'pointer',
                  transition: 'all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
                  fontFamily: "'Courier New', monospace",
                  fontWeight: selectedCategory === cat.id ? '700' : '500',
                  boxShadow: selectedCategory === cat.id ? `0 4px 20px ${cat.color}33` : 'none',
                  position: 'relative',
                  zIndex: 1
                }}
              >
                {t(`blog.categories.${cat.id}`, cat.id === 'all' ? '全部' : cat.id === 'growth' ? '成长' : cat.id === 'tech' ? '技术' : cat.id === 'life' ? '生活' : cat.id === 'reading' ? '读书' : '思考')}
              </motion.button>
            ))}
          </div>

          <div className="blog-grid" style={{ display: 'grid', gridTemplateColumns: posts.length >= 3 ? 'repeat(3, 1fr)' : posts.length === 2 ? 'repeat(2, 1fr)' : '1fr', gap: '18px' }}>
            {posts.slice(0, 6).map((post, idx) => {
              const cardColor = CATEGORY_IDS.find(c => c.id === post.category)?.color || 'var(--matrix-green)';
              return (
                <motion.div
                  key={post.id || idx}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.7 + idx * 0.1 }}
                  className="blog-card"
                  style={{
                    ...panelStyle,
                    padding: '20px',
                    borderLeft: `4px solid ${cardColor}`,
                    background: `linear-gradient(135deg, ${cardColor}08 0%, rgba(255,255,255,0.04) 100%)`
                  }}
                  onClick={() => navigate(`/blog/${post.slug}`)}
                >
                  <div style={{ display: 'flex', gap: '14px', marginBottom: '14px' }}>
                    <div style={{
                      width: '64px',
                      height: '64px',
                      borderRadius: '12px',
                      flexShrink: 0,
                      background: `linear-gradient(135deg, ${cardColor}20, ${cardColor}08)`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '24px',
                      border: `2px solid ${cardColor}30`,
                      boxShadow: `0 0 20px ${cardColor}15`
                    }}>
                      📄
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{
                        fontSize: '15px',
                        fontWeight: '700',
                        color: '#fff',
                        fontFamily: "'Courier New', monospace",
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        marginBottom: '6px'
                      }}>
                        {post.title}
                      </div>
                      <div style={{
                        fontSize: '11px',
                        color: 'rgba(255,255,255,0.5)',
                        fontFamily: "'Courier New', monospace",
                        marginTop: '4px',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        lineHeight: 1.6
                      }}>
                        {post.excerpt || post.content}
                      </div>
                    </div>
                  </div>

                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '10px',
                    color: 'rgba(255,255,255,0.4)',
                    fontFamily: "'Courier New', monospace",
                    paddingTop: '12px',
                    borderTop: '1px solid rgba(255,255,255,0.06)'
                  }}>
                    <span style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontWeight: '500'
                    }}>
                      ✍️ {post.author}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        👁️ {post.views}
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        ❤️ {post.likes}
                      </span>
                    </div>
                  </div>

                  {post.tags && post.tags.length > 0 && (
                    <div style={{
                      display: 'flex',
                      gap: '6px',
                      paddingTop: '12px',
                      borderTop: '1px solid rgba(255,255,255,0.06)',
                      flexWrap: 'wrap',
                      marginTop: '12px'
                    }}>
                      {post.tags.slice(0, 3).map(tag => (
                        <span key={tag} style={{
                          padding: '3px 10px',
                          borderRadius: '10px',
                          fontSize: '10px',
                          background: `${cardColor}18`,
                          color: cardColor,
                          fontFamily: "'Courier New', monospace",
                          fontWeight: '600',
                          border: `1px solid ${cardColor}30`
                        }}>
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </motion.div>
              );
            })}
          </div>
        </motion.div>

        {/* ====== 社区动态 + 内容推荐 ====== */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.8, duration: 0.6 }}
          style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px', marginTop: '24px' }}
        >
          <SmartSuggestions />
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.9, duration: 0.6 }}
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginTop: '16px' }}
        >
          <ActivityFeed />
          <ContentRecommendations limit={4} />
        </motion.div>

      {/* ====== 积分反馈动画 ====== */}
      <AnimatePresence>
        {feedbackVisible && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={dismissFeedback}
            style={{
              position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 400,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'rgba(0,0,0,0.35)',
            }}
          >
            <motion.div
              initial={{ scale: 0.5, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.8, y: 10 }}
              transition={{ type: 'spring', damping: 20, stiffness: 300 }}
              onClick={e => e.stopPropagation()}
              style={{
                background: 'linear-gradient(135deg, rgba(20,20,30,0.98), rgba(10,10,20,0.98))',
                borderRadius: '18px', padding: '28px 40px', border: '2px solid #FFD700',
                boxShadow: '0 0 80px rgba(255,215,0,0.45), inset 0 0 30px rgba(255,215,0,0.08)',
                textAlign: 'center',
              }}
            >
              <motion.div
                animate={{ rotate: [0, 360] }}
                transition={{ duration: 1, ease: 'easeOut' }}
                style={{ fontSize: '44px', marginBottom: '10px' }}
              >🎉</motion.div>
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.2, type: 'spring', stiffness: 200 }}
                style={{ fontSize: '38px', fontWeight: '900', color: '#FFD700', fontFamily: "'Courier New', monospace", textShadow: '0 0 25px rgba(255,215,0,0.7)' }}
              >+{feedbackPoints}</motion.div>
              <div style={{ fontSize: '14px', color: 'rgba(255,255,255,0.55)', marginTop: '8px', fontFamily: "'Courier New', monospace" }}>{t('dashboardBlog.pointsReceived', '积分奖励已到账')}</div>
              <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.25)', marginTop: '10px' }}>{t('dashboardBlog.clickToClose', '点击任意处关闭')}</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ====== 快速记录弹窗 ====== */}
      <AnimatePresence>
        {showQuickRecordModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', backdropFilter: 'blur(8px)' }}
            onClick={() => setShowQuickRecordModal(false)}
          >
            <motion.div
              initial={{ scale: 0.8, y: 30 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.8, y: 30 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              style={{
                background: 'linear-gradient(135deg, rgba(15,15,25,0.99), rgba(10,10,18,0.99))',
                borderRadius: '20px', padding: '32px', border: '2px solid rgba(255,215,0,0.3)',
                maxWidth: '460px', width: '100%', boxShadow: '0 0 80px rgba(255,215,0,0.2)',
              }} onClick={e => e.stopPropagation()}>
              <h3 style={{ fontSize: '20px', fontWeight: '700', color: '#FFD700', marginBottom: '6px', textAlign: 'center', fontFamily: "'Courier New', monospace", letterSpacing: '2px' }}>⚡ {t('dashboardBlog.quickRecord', '快速记录')}</h3>
              <p style={{ fontSize: '11px', color: 'rgba(255,255,255,0.35)', textAlign: 'center', marginBottom: '20px', fontFamily: "'Courier New', monospace" }}>
                {t('dashboardBlog.recordWillSave', '记录将保存到')} 📝 <span style={{ color: 'var(--matrix-green)', cursor: 'pointer', textDecoration: 'underline' }} onClick={() => { setShowQuickRecordModal(false); navigate('/checkin'); }}>{t('nav.checkin')}</span>
              </p>

              <div style={{ display: 'flex', gap: '6px', marginBottom: '14px', flexWrap: 'wrap' }}>
                {QUICK_RECORD_CATEGORY_KEYS.map(cat => (
                  <motion.button
                    key={cat.key}
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setQuickRecordCategory(cat.key)}
                    style={{
                      padding: '7px 12px', borderRadius: '16px', border: quickRecordCategory === cat.key ? `1.5px solid ${cat.color}` : '1.5px solid rgba(255,255,255,0.08)',
                      background: quickRecordCategory === cat.key ? `${cat.color}15` : 'rgba(255,255,255,0.03)',
                      color: quickRecordCategory === cat.key ? cat.color : 'rgba(255,255,255,0.4)',
                      fontSize: '12px', cursor: 'pointer', fontWeight: quickRecordCategory === cat.key ? '700' : '400',
                      transition: 'all 0.2s', fontFamily: "'Courier New', monospace",
                    }}
                  >
                    {cat.icon} {t(cat.i18nKey)}
                  </motion.button>
                ))}
              </div>

              <textarea value={quickRecordContent} onChange={e => setQuickRecordContent(e.target.value)}
                placeholder={t('dashboardBlog.quickRecordPlaceholder', '今天做了什么？学到了什么？')}
                style={{ width: '100%', minHeight: '110px', padding: '14px', borderRadius: '10px', border: '1.5px solid rgba(255,215,0,0.2)', background: 'rgba(0,0,0,0.35)', color: '#fff', fontSize: '14px', resize: 'vertical', boxSizing: 'border-box', fontFamily: "'Courier New', monospace", outline: 'none', lineHeight: 1.6 }}
              />
              <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.2)', textAlign: 'right', marginTop: '4px' }}>
                {quickRecordContent.length} / 500
              </div>
              <div style={{ display: 'flex', gap: '12px', marginTop: '16px' }}>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setShowQuickRecordModal(false)}
                  style={{ flex: 1, padding: '12px', borderRadius: '10px', border: '1.5px solid rgba(255,255,255,0.12)', background: 'transparent', color: 'rgba(255,255,255,0.55)', fontSize: '13px', cursor: 'pointer', fontFamily: "'Courier New', monospace", fontWeight: '600' }}>{t('common.cancel')}</motion.button>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={handleQuickRecordSubmit}
                  disabled={!quickRecordContent.trim()}
                  style={{ flex: 1, padding: '12px', borderRadius: '10px', border: 'none', background: quickRecordContent.trim() ? 'linear-gradient(135deg, #FFD700, #FFA500)' : 'rgba(255,255,255,0.06)', color: quickRecordContent.trim() ? '#000' : 'rgba(255,255,255,0.2)', fontSize: '13px', fontWeight: '700', cursor: quickRecordContent.trim() ? 'pointer' : 'default', fontFamily: "'Courier New', monospace", boxShadow: quickRecordContent.trim() ? '0 3px 16px rgba(255,215,0,0.3)' : 'none', transition: 'all 0.2s' }}>{t('dashboardBlog.submitForPoints', '提交获得积分')}</motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 底部装饰线 */}
      <div style={{ position: 'fixed', bottom: 0, left: '8%', right: '8%', height: '1.5px', background: 'linear-gradient(90deg, transparent, var(--matrix-green), transparent)', opacity: 0.5, zIndex: 1 }} />
      </div>
    </div>
  );
}
