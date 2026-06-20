import { useEffect, useState, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useUserStore } from '../stores/userStore';
import { useTranslation } from 'react-i18next';

/* ===== 类型定义 ===== */
interface Badge {
  id: string;
  code: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  requirement: number;
  points: number;
  earned: boolean;
  earnedAt?: string;
  progress?: number; // 当前进度（用于未解锁成就）
  isVip?: boolean; // 是否为VIP专属
}

/* ===== 稀有度配置 ===== */
type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

const RARITY_CONFIG: Record<Rarity, {
  label: string;
  stars: number;
  color: string;
  glowColor: string;
  borderStyle: React.CSSProperties['border'];
  effectClass?: string;
}> = {
  common: {
    label: '普通',
    stars: 1,
    color: '#9ca3af',
    glowColor: 'rgba(156,163,175,0.3)',
    borderStyle: '2px solid #9ca3af40',
  },
  rare: {
    label: '稀有',
    stars: 2,
    color: '#3b82f6',
    glowColor: 'rgba(59,130,246,0.4)',
    borderStyle: '2px solid #3b82f660',
  },
  epic: {
    label: '史诗',
    stars: 3,
    color: '#a855f7',
    glowColor: 'rgba(168,85,247,0.5)',
    borderStyle: '2px solid #a855f780',
  },
  legendary: {
    label: '传说',
    stars: 4,
    color: '#fbbf24',
    glowColor: 'rgba(251,191,36,0.6)',
    borderStyle: '2px solid #fbbf24a0',
  },
  mythic: {
    label: '传奇',
    stars: 5,
    color: 'transparent',
    glowColor: 'rgba(255,255,255,0.3)',
    borderStyle: '2px solid transparent',
  },
};

// 根据积分计算稀有度
const getRarityByPoints = (points: number): Rarity => {
  if (points >= 500) return 'mythic';
  if (points >= 300) return 'legendary';
  if (points >= 150) return 'epic';
  if (points >= 50) return 'rare';
  return 'common';
};

/* ===== 成就分类配置 ===== */
const BADGE_CATEGORIES = {
  CHECKIN: { icon: '✅', label: '打卡', color: '#00f0ff', key: 'checkin' as const },
  STREAK: { icon: '🔥', label: '连续', color: '#ff6b6b', key: 'streak' as const },
  TRAINING: { icon: '🧠', label: '训练', color: '#00ff88', key: 'training' as const },
  NOTES: { icon: '📝', label: '笔记', color: '#ffaa00', key: 'notes' as const },
  BLOG: { icon: '📄', label: '博客', color: '#ff00aa', key: 'blog' as const },
  GOALS: { icon: '🎯', label: '目标', color: '#4ecdc4', key: 'goals' as const },
  LEARNING: { icon: '📖', label: '学习', color: '#45b7d1', key: 'learning' as const },
  SOCIAL: { icon: '👥', label: '社交', color: '#aa00ff', key: 'social' as const },
  RANK: { icon: '⬆️', label: '段位', color: '#ffd700', key: 'rank' as const },
  SPECIAL: { icon: '🌟', label: '特殊', color: '#ffd700', key: 'special' as const },
};

/* ===== 全部成就数据（含VIP标记和进度） ===== */
const ALL_BADGES: Omit<Badge, 'earned' | 'earnedAt'>[] = [
  // 打卡类
  { id: '1', code: 'FIRST_CHECKIN', name: '初次打卡', description: '完成第一次打卡', icon: '🎯', category: 'CHECKIN', requirement: 1, points: 10, isVip: false },
  { id: '2', code: 'CHECKIN_7', name: '习惯达人', description: '累计打卡7天', icon: '🌱', category: 'CHECKIN', requirement: 7, points: 30, isVip: false },
  { id: '3', code: 'CHECKIN_30', name: '百年树人', description: '累计打卡30天', icon: '🌳', category: 'CHECKIN', requirement: 30, points: 100, isVip: false },
  { id: '4', code: 'CHECKIN_100', name: '坚持不懈', description: '累计打卡100天', icon: '🏆', category: 'CHECKIN', requirement: 100, points: 300, isVip: true },

  // 连续类
  { id: '5', code: 'STREAK_7', name: '连续7天', description: '连续打卡7天', icon: '🔥', category: 'STREAK', requirement: 7, points: 50, isVip: false },
  { id: '6', code: 'STREAK_30', name: '火焰勋章', description: '连续打卡30天', icon: '💎', category: 'STREAK', requirement: 30, points: 150, isVip: false },
  { id: '28', code: 'STREAK_14', name: '两周连击', description: '连续打卡14天', icon: '⚡', category: 'STREAK', requirement: 14, points: 80, isVip: false },
  { id: '29', code: 'STREAK_60', name: '双月霸主', description: '连续打卡60天', icon: '👑', category: 'STREAK', requirement: 60, points: 300, isVip: true },
  { id: '30', code: 'STREAK_100', name: '百日奇迹', description: '连续打卡100天', icon: '🌟', category: 'STREAK', requirement: 100, points: 500, isVip: true },
  { id: '40', code: 'WEEKEND_WARRIOR', name: '周末战士', description: '连续4个周末都完成打卡', icon: '⚔️', category: 'STREAK', requirement: 8, points: 60, isVip: false },

  // 训练类
  { id: '7', code: 'TRAINING_10', name: '训练新手', description: '完成10次训练', icon: '🧠', category: 'TRAINING', requirement: 10, points: 20, isVip: false },
  { id: '8', code: 'TRAINING_50', name: '训练大师', description: '完成50次训练', icon: '🎓', category: 'TRAINING', requirement: 50, points: 100, isVip: false },
  { id: '31', code: 'TRAINING_100', name: '训练将军', description: '完成100次训练', icon: '🎖️', category: 'TRAINING', requirement: 100, points: 200, isVip: true },

  // 笔记类
  { id: '9', code: 'NOTES_10', name: '笔记达人', description: '创建10篇笔记', icon: '📒', category: 'NOTES', requirement: 10, points: 30, isVip: false },
  { id: '10', code: 'NOTES_50', name: '知识库主', description: '创建50篇笔记', icon: '📚', category: 'NOTES', requirement: 50, points: 150, isVip: false },
  { id: '26', code: 'NOTES_100', name: '百科全书', description: '创建100篇笔记', icon: '📔', category: 'NOTES', requirement: 100, points: 300, isVip: true },

  // 博客类
  { id: '11', code: 'BLOG_1', name: '初次创作', description: '发布第一篇文章', icon: '✍️', category: 'BLOG', requirement: 1, points: 20, isVip: false },
  { id: '12', code: 'BLOG_10', name: '内容创作者', description: '发布10篇文章', icon: '📝', category: 'BLOG', requirement: 10, points: 100, isVip: false },
  { id: '27', code: 'BLOG_50', name: '专栏作家', description: '发布50篇文章', icon: '📰', category: 'BLOG', requirement: 50, points: 300, isVip: true },

  // 目标类
  { id: '16', code: 'GOAL_FIRST', name: '目标起航', description: '创建第一个目标', icon: '🚀', category: 'GOALS', requirement: 1, points: 15, isVip: false },
  { id: '17', code: 'GOAL_COMPLETE_1', name: '初次达成', description: '完成第一个目标', icon: '🎉', category: 'GOALS', requirement: 1, points: 50, isVip: false },
  { id: '18', code: 'GOAL_COMPLETE_5', name: '目标猎人', description: '完成5个目标', icon: '🏹', category: 'GOALS', requirement: 5, points: 150, isVip: false },
  { id: '19', code: 'GOAL_COMPLETE_10', name: '目标收割者', description: '完成10个目标', icon: '⚔️', category: 'GOALS', requirement: 10, points: 300, isVip: true },
  { id: '20', code: 'GOAL_POINTS_500', name: '积分积累者', description: '通过目标获得500积分', icon: '💰', category: 'GOALS', requirement: 500, points: 50, isVip: false },
  { id: '21', code: 'GOAL_POINTS_2000', name: '积分大亨', description: '通过目标获得2000积分', icon: '💎', category: 'GOALS', requirement: 2000, points: 150, isVip: false },
  { id: '22', code: 'QUADRANT_MASTER', name: '四象限大师', description: '使用四象限管理10个任务', icon: '⏰', category: 'GOALS', requirement: 10, points: 100, isVip: false },

  // 学习类
  { id: '23', code: 'LEARN_1H', name: '学习初体验', description: '累计学习1小时', icon: '📖', category: 'LEARNING', requirement: 60, points: 20, isVip: false },
  { id: '24', code: 'LEARN_10H', name: '求知若渴', description: '累计学习10小时', icon: '📚', category: 'LEARNING', requirement: 600, points: 80, isVip: false },
  { id: '25', code: 'LEARN_50H', name: '学霸模式', description: '累计学习50小时', icon: '🎓', category: 'LEARNING', requirement: 3000, points: 200, isVip: true },

  // 段位类
  { id: '32', code: 'RANK_SILVER', name: '初露锋芒', description: '达到白银段位', icon: '🥈', category: 'RANK', requirement: 500, points: 50, isVip: false },
  { id: '33', code: 'RANK_GOLD', name: '金榜题名', description: '达到黄金段位', icon: '🥇', category: 'RANK', requirement: 1200, points: 100, isVip: false },
  { id: '34', code: 'RANK_DIAMOND', name: '钻石会员', description: '达到钻石段位', icon: '💎', category: 'RANK', requirement: 4500, points: 200, isVip: true },
  { id: '35', code: 'RANK_MASTER', name: '一代宗师', description: '达到大师段位', icon: '⭐', category: 'RANK', requirement: 8000, points: 500, isVip: true },
  { id: '36', code: 'RANK_KING', name: '荣耀加冕', description: '达到王者段位', icon: '👑', category: 'RANK', requirement: 20000, points: 1000, isVip: true },

  // 特殊类
  { id: '13', code: 'PERFECT_DAY', name: '完美一天', description: '一天内完成所有分类打卡', icon: '⭐', category: 'SPECIAL', requirement: 1, points: 50, isVip: false },
  { id: '14', code: 'ALL_CATEGORIES', name: '全能选手', description: '完成所有分类打卡各10次', icon: '🎖️', category: 'SPECIAL', requirement: 50, points: 200, isVip: true },
  { id: '15', code: 'EARLY_BIRD', name: '早起鸟', description: '早晨6点前完成打卡', icon: '🐦', category: 'SPECIAL', requirement: 1, points: 30, isVip: false },
  { id: '37', code: 'LIFE_BALANCE', name: '生命均衡', description: '生命之花8个维度均≥50%', icon: '🌸', category: 'SPECIAL', requirement: 8, points: 100, isVip: false },
  { id: '38', code: 'LIFE_MASTERY', name: '生命大师', description: '生命之花8个维度均≥80%', icon: '🌺', category: 'SPECIAL', requirement: 8, points: 300, isVip: true },
  { id: '39', code: 'NIGHT_OWL', name: '夜猫子', description: '凌晨0点后完成打卡', icon: '🦉', category: 'SPECIAL', requirement: 1, points: 20, isVip: false },
];

/* ===== 用户等级配置 ===== */
const LEVEL_CONFIG = [
  { level: 1, title: '新手探索者', minPoints: 0, maxPoints: 100, icon: '🌱' },
  { level: 2, title: '勤奋学徒', minPoints: 100, maxPoints: 300, icon: '🌿' },
  { level: 3, title: '进阶达人', minPoints: 300, maxPoints: 600, icon: '🌳' },
  { level: 4, title: '精英战士', minPoints: 600, maxPoints: 1200, icon: '⚔️' },
  { level: 5, title: '荣耀先锋', minPoints: 1200, maxPoints: 2500, icon: '🛡️' },
  { level: 6, title: '传奇英雄', minPoints: 2500, maxPoints: 5000, icon: '👑' },
  { level: 7, title: '不朽王者', minPoints: 5000, maxPoints: Infinity, icon: '🏆' },
];

// 根据总积分获取用户等级信息
const getUserLevel = (totalPoints: number) => {
  for (let i = LEVEL_CONFIG.length - 1; i >= 0; i--) {
    if (totalPoints >= LEVEL_CONFIG[i].minPoints) {
      const current = LEVEL_CONFIG[i];
      const next = LEVEL_CONFIG[i + 1];
      const progress = next
        ? ((totalPoints - current.minPoints) / (next.minPoints - current.minPoints)) * 100
        : 100;
      return { ...current, progress: Math.min(progress, 100), nextLevel: next };
    }
  }
  return { ...LEVEL_CONFIG[0], progress: 0, nextLevel: LEVEL_CONFIG[1] };
};

/* ===== 激励语句配置 ===== */
const MOTIVATIONAL_MESSAGES = [
  { threshold: 0, message: '开始你的成就之旅吧！' },
  { threshold: 5, message: '再解锁5个成就即可获得"勤奋学徒"称号！' },
  { threshold: 15, message: '你已经是进阶达人了，继续加油！' },
  { threshold: 25, message: '距离"荣耀先锋"只差一步之遥！' },
  { threshold: 32, message: '传奇之路即将开启，坚持就是胜利！' },
  { threshold: 40, message: '不朽王者正在向你招手！' },
];

/* ===== Framer Motion 动画变体 ===== */
// 页面容器入场动画
const pageVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.1 },
  },
};

// 卡片交错入场动画
const cardVariants = {
  hidden: { opacity: 0, y: 30, scale: 0.92 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      delay: i * 0.06,
      duration: 0.45,
      ease: [0.25, 0.46, 0.45, 0.94] as const,
    },
  }),
};

// 筛选按钮动画
const filterButtonVariants = {
  rest: { scale: 1 },
  hover: { scale: 1.05, y: -2 },
  tap: { scale: 0.97 },
};

// 成就卡片悬停动画
const badgeCardHover = {
  rest: { y: 0, boxShadow: '0 0 0 rgba(0,0,0,0)' },
  hover: {
    y: -6,
    transition: { duration: 0.25, ease: 'easeOut' as const },
  },
};

// 最近成就弹出动画
const recentBadgeVariants = {
  hidden: { opacity: 0, x: 40, scale: 0.8 },
  visible: (i: number) => ({
    opacity: 1,
    x: 0,
    scale: 1,
    transition: {
      delay: i * 0.2,
      duration: 0.5,
      ease: [0.34, 1.56, 0.64, 1] as const,
    },
  }),
};

// 模态框动画
const modalVariants = {
  hidden: { opacity: 0, scale: 0.85 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { duration: 0.35, ease: [0.34, 1.56, 0.64, 1] as const },
  },
  exit: {
    opacity: 0,
    scale: 0.9,
    transition: { duration: 0.2 },
  },
};

// 背景遮罩动画
const overlayVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.25 } },
  exit: { opacity: 0, transition: { duration: 0.2 } },
};

/* ===== SVG 圆环进度组件 ===== */
const CircularProgress = ({
  size = 140,
  strokeWidth = 8,
  percentage = 0,
  color = '#ffd700',
  bgColor = 'rgba(255,255,255,0.1)',
  children,
}: {
  size?: number;
  strokeWidth?: number;
  percentage?: number;
  color?: string;
  bgColor?: string;
  children?: React.ReactNode;
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (percentage / 100) * circumference;

  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={bgColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{
            transition: 'stroke-dashoffset 0.8s cubic-bezier(0.4, 0, 0.2, 1)',
            filter: `drop-shadow(0 0 ${strokeWidth}px ${color}60)`,
          }}
        />
      </svg>
      <div style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
      }}>
        {children}
      </div>
    </div>
  );
};

/* ===== 星级渲染 ===== */
const renderStars = (count: number, activeColor: string) => (
  <div style={{ display: 'flex', gap: '2px', alignItems: 'center' }}>
    {[...Array(count)].map((_, i) => (
      <span key={i} style={{ color: activeColor, fontSize: '12px' }}>★</span>
    ))}
  </div>
);

/* ===== 主组件 ===== */
export function AchievementsPage() {
  const { t } = useTranslation();
  const { _currentUser } = useUserStore();
  const [badges, setBadges] = useState<Badge[]>([]);
  const [filter, setFilter] = useState<string>('ALL');
  const [selectedBadge, setSelectedBadge] = useState<Badge | null>(null);
  const [recentBadges, setRecentBadges] = useState<Badge[]>([]);

  // 加载成就数据（模拟）
  useEffect(() => {
    loadBadges();
  }, []);

  const loadBadges = useCallback(() => {
    const earnedBadges = ['1', '2', '5', '13', '16', '17', '28', '32']; // 已解锁的成就ID
    const badgesWithStatus: Badge[] = ALL_BADGES.map(badge => {
      const isEarned = earnedBadges.includes(badge.id);
      return {
        ...badge,
        earned: isEarned,
        earnedAt: isEarned ? new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000).toISOString() : undefined,
        // 未解锁成就的模拟进度
        progress: isEarned ? undefined : Math.floor(Math.random() * badge.requirement * 0.8),
      };
    });
    setBadges(badgesWithStatus);
    // 设置最近解锁的成就（取最后3个）
    const recent = badgesWithStatus.filter(b => b.earned).slice(-3).reverse();
    setRecentBadges(recent);
  }, []);

  /* ===== 计算属性 ===== */
  const earnedCount = useMemo(() => badges.filter(b => b.earned).length, [badges]);
  const totalCount = badges.length;
  const totalPoints = useMemo(() =>
    badges.filter(b => b.earned).reduce((sum, b) => sum + b.points, 0),
    [badges]
  );
  const completionPercentage = totalCount > 0 ? Math.round((earnedCount / totalCount) * 100) : 0;

  // 用户等级信息
  const userLevel = getUserLevel(totalPoints);

  // 激励语句
  const motivationalMessage = useMemo(() => {
    let msg = MOTIVATIONAL_MESSAGES[0].message;
    for (let i = MOTIVATIONAL_MESSAGES.length - 1; i >= 0; i--) {
      if (earnedCount >= MOTIVATIONAL_MESSAGES[i].threshold) {
        msg = MOTIVATIONAL_MESSAGES[i].message;
        break;
      }
    }
    return msg;
  }, [earnedCount]);

  // 筛选后的成就列表
  const filteredBadges = useMemo(() => {
    if (filter === 'ALL') return badges;
    if (filter === 'EARNED') return badges.filter(b => b.earned);
    return badges.filter(b => b.category === filter);
  }, [badges, filter]);

  // 各分类统计
  const categoryStats = useMemo(() => {
    const stats: Record<string, { earned: number; total: number }> = {};
    Object.keys(BADGE_CATEGORIES).forEach(key => {
      stats[key] = {
        earned: badges.filter(b => b.category === key && b.earned).length,
        total: badges.filter(b => b.category === key).length,
      };
    });
    return stats;
  }, [badges]);

  /* ===== 事件处理 ===== */
  const handleBadgeClick = (badge: Badge) => {
    setSelectedBadge(badge);
  };

  const handleShare = async (badge: Badge) => {
    // 模拟分享功能：生成成就卡片文本
    const text = `🏆 ${badge.name}\n${badge.description}\n\n✨ 在「成就中心」解锁了${RARITY_CONFIG[getRarityByPoints(badge.points)].label}成就！`;
    try {
      await navigator.clipboard.writeText(text);
      alert(t('achievements.share_copied', '成就卡片已复制到剪贴板！'));
    } catch {
      console.log('复制失败');
    }
  };

  /* ===== 渲染 ===== */
  return (
    <motion.div
      variants={pageVariants}
      initial="hidden"
      animate="visible"
      style={{ padding: '24px', maxWidth: '1280px', margin: '0 auto', minHeight: '100vh' }}
    >
      {/* ========== 页面头部 ========== */}
      <motion.div variants={cardVariants} custom={0}>
        <div style={{
          background: 'linear-gradient(135deg, rgba(0,240,255,0.08) 0%, rgba(255,215,0,0.06) 50%, rgba(170,0,255,0.08) 100%)',
          borderRadius: '24px',
          padding: '32px',
          marginBottom: '28px',
          border: '1px solid rgba(255,255,255,0.08)',
          position: 'relative',
          overflow: 'hidden',
        }}>
          {/* 背景装饰 */}
          <div style={{
            position: 'absolute',
            top: '-50%',
            right: '-20%',
            width: '400px',
            height: '400px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(255,215,0,0.08) 0%, transparent 70%)',
            pointerEvents: 'none',
          }} />

          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '36px',
            flexWrap: 'wrap',
            position: 'relative',
            zIndex: 1,
          }}>
            {/* 左侧：等级徽章 + 进度环 */}
            <CircularProgress
              size={150}
              strokeWidth={10}
              percentage={userLevel.progress}
              color="var(--vip-gold, #ffd700)"
              bgColor="rgba(255,215,0,0.12)"
            >
              <>
                <div style={{ fontSize: '42px', lineHeight: 1 }}>{userLevel.icon}</div>
                <div style={{
                  fontSize: '22px',
                  fontWeight: 'bold',
                  color: 'var(--vip-gold, #ffd700)',
                  marginTop: '2px',
                }}>Lv.{userLevel.level}</div>
                <div style={{
                  fontSize: '11px',
                  color: 'var(--text-secondary, rgba(255,255,255,0.5))',
                }}>{userLevel.title}</div>
              </>
            </CircularProgress>

            {/* 右侧：统计信息 */}
            <div style={{ flex: 1, minWidth: '280px' }}>
              <h1 style={{
                fontSize: '28px',
                fontWeight: 'bold',
                marginBottom: '6px',
                background: 'linear-gradient(135deg, var(--gradient-hero, #fff), var(--vip-gold, #ffd700))',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}>
                🏆 {t('achievements.title', '成就中心')}
              </h1>

              {/* 总成就数 + 完成百分比 */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '20px', marginTop: '14px', flexWrap: 'wrap' }}>
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: '13px', color: 'var(--text-secondary, rgba(255,255,255,0.5))', marginBottom: '2px' }}>
                    {t('achievements.unlocked', '已解锁')}
                  </div>
                  <div style={{ fontSize: '26px', fontWeight: 'bold', color: 'var(--vip-gold, #ffd700)' }}>
                    {earnedCount}<span style={{ fontSize: '16px', color: 'var(--text-secondary, rgba(255,255,255,0.4))' }}>/ {totalCount}</span>
                  </div>
                </div>

                <div style={{ width: '1px', height: '40px', background: 'rgba(255,255,255,0.1)' }} />

                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: '13px', color: 'var(--text-secondary, rgba(255,255,255,0.5))', marginBottom: '2px' }}>
                    {t('achievements.completion', '完成度')}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <CircularProgress
                      size={44}
                      strokeWidth={4}
                      percentage={completionPercentage}
                      color="#00ff88"
                      bgColor="rgba(0,255,136,0.15)"
                    >
                      <span style={{ fontSize: '13px', fontWeight: 'bold', color: '#00ff88' }}>{completionPercentage}%</span>
                    </CircularProgress>
                  </div>
                </div>

                <div style={{ width: '1px', height: '40px', background: 'rgba(255,255,255,0.1)' }} />

                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: '13px', color: 'var(--text-secondary, rgba(255,255,255,0.5))', marginBottom: '2px' }}>
                    {t('achievements.total_points', '总积分')}
                  </div>
                  <div style={{ fontSize: '26px', fontWeight: 'bold', color: '#00f0ff' }}>{totalPoints.toLocaleString()}</div>
                </div>
              </div>

              {/* 激励语句 */}
              <motion.div
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.5, duration: 0.4 }}
                style={{
                  marginTop: '14px',
                  padding: '10px 16px',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, rgba(255,215,0,0.1) 0%, rgba(0,255,136,0.08) 100%)',
                  borderLeft: '3px solid var(--vip-gold, #ffd700)',
                  display: 'inline-block',
                  maxWidth: 'fit-content',
                }}
              >
                <span style={{ fontSize: '13px', color: 'var(--text-primary, #fff)', fontStyle: 'italic' }}>
                  💡 {motivationalMessage}
                </span>
              </motion.div>
            </div>
          </div>
        </div>
      </motion.div>

      {/* ========== 最近成就通知栏 ========== */}
      {recentBadges.length > 0 && (
        <motion.div
          variants={cardVariants}
          custom={1}
          style={{
            marginBottom: '24px',
            overflowX: 'auto',
            overflowY: 'hidden',
            WebkitOverflowScrolling: 'touch',
            scrollbarWidth: 'none',
            msOverflowStyle: 'none',
          }}
        >
          <style>{`::-webkit-scrollbar { display: none; }`}</style>
          <div style={{
            display: 'flex',
            gap: '16px',
            paddingBottom: '4px',
            minWidth: 'min-content',
          }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              fontSize: '13px',
              color: 'var(--text-secondary, rgba(255,255,255,0.5))',
              whiteSpace: 'nowrap',
              marginRight: '4px',
            }}>
              ✨ {t('achievements.recent', '最近解锁')}:
            </div>
            {recentBadges.map((badge, idx) => {
              const rarity = getRarityByPoints(badge.points);
              const config = RARITY_CONFIG[rarity];
              return (
                <motion.div
                  key={badge.id}
                  custom={idx}
                  variants={recentBadgeVariants}
                  initial="hidden"
                  animate="visible"
                  whileHover={{ scale: 1.03, y: -2 }}
                  onClick={() => handleBadgeClick(badge)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px 18px',
                    borderRadius: '16px',
                    background: `linear-gradient(135deg, ${config.color}18 0%, rgba(255,255,255,0.04) 100%)`,
                    border: `1px solid ${config.glowColor}`,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    boxShadow: `0 0 16px ${config.glowColor}20`,
                    minWidth: '160px',
                  }}
                >
                  <span style={{ fontSize: '26px' }}>{badge.icon}</span>
                  <div>
                    <div style={{
                      fontSize: '13px',
                      fontWeight: 'bold',
                      color: config.color,
                    }}>{badge.name}</div>
                    <div style={{
                      fontSize: '11px',
                      color: 'var(--text-muted, rgba(255,255,255,0.35))',
                    }}>
                      {badge.earnedAt ? new Date(badge.earnedAt).toLocaleDateString('zh-CN') : ''}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </motion.div>
      )}

      {/* ========== 分类筛选标签 ========== */}
      <motion.div
        variants={cardVariants}
        custom={2}
        style={{
          display: 'flex',
          gap: '10px',
          marginBottom: '24px',
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        {[
          { key: 'ALL', label: t('achievements.all', '全部'), count: totalCount, color: '#00f0ff' },
          { key: 'EARNED', label: t('achievements.earned', '已获得'), count: earnedCount, color: '#00ff88' },
          ...Object.entries(BADGE_CATEGORIES).map(([key, val]) => ({
            key,
            label: `${val.icon} ${val.label}`,
            count: categoryStats[key]?.total || 0,
            earned: categoryStats[key]?.earned || 0,
            color: val.color,
          })),
        ].map(item => {
          const isActive = filter === item.key;
          return (
            <motion.button
              key={item.key}
              variants={filterButtonVariants}
              whileHover="hover"
              whileTap="tap"
              onClick={() => setFilter(item.key)}
              style={{
                padding: '8px 16px',
                borderRadius: '20px',
                border: isActive
                  ? `2px solid ${item.color}`
                  : '2px solid rgba(255,255,255,0.08)',
                background: isActive
                  ? `${item.color}22`
                  : 'rgba(255,255,255,0.04)',
                color: isActive ? item.color : 'rgba(255,255,255,0.55)',
                fontSize: '13px',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                whiteSpace: 'nowrap',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              {item.label}
              {'earned' in item ? (
                <span style={{
                  marginLeft: '6px',
                  fontSize: '11px',
                  opacity: 0.7,
                }}>
                  ({item.earned}/{item.count})
                </span>
              ) : (
                <span style={{
                  marginLeft: '6px',
                  fontSize: '11px',
                  opacity: 0.7,
                }}>({item.count})</span>
              )}
              {isActive && (
                <motion.div
                  layoutId="activeIndicator"
                  style={{
                    position: 'absolute',
                    bottom: 0,
                    left: '10%',
                    right: '10%',
                    height: '2px',
                    borderRadius: '1px',
                    background: item.color,
                    boxShadow: `0 0 8px ${item.color}`,
                  }}
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                />
              )}
            </motion.button>
          );
        })}
      </motion.div>

      {/* ========== 成就网格 ========== */}
      <AnimatePresence mode="popLayout">
        {filteredBadges.length === 0 ? (
          /* ===== 空状态设计 ===== */
          <motion.div
            key="empty-state"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            style={{
              textAlign: 'center',
              padding: '80px 20px',
              borderRadius: '24px',
              background: 'rgba(255,255,255,0.02)',
              border: '1px dashed rgba(255,255,255,0.1)',
            }}
          >
            <motion.div
              animate={{ y: [0, -10, 0] }}
              transition={{ repeat: Infinity, duration: 2.5, ease: 'easeInOut' as const }}
              style={{ fontSize: '72px', marginBottom: '20px' }}
            >
              🏅
            </motion.div>
            <h3 style={{
              fontSize: '20px',
              color: 'var(--text-primary, #fff)',
              marginBottom: '10px',
            }}>
              {t('achievements.empty_title', '还没有成就呢')}
            </h3>
            <p style={{
              fontSize: '14px',
              color: 'var(--text-secondary, rgba(255,255,255,0.4))',
              marginBottom: '24px',
            }}>
              {t('achievements.empty_desc', '开始你的成就之旅吧！完成各种任务来解锁徽章。')}
            </p>
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.97 }}
              className="btn-glow"
              style={{
                padding: '12px 28px',
                borderRadius: '14px',
                border: 'none',
                background: 'linear-gradient(135deg, var(--matrix-green, #00ff41), #00cc33)',
                color: '#000',
                fontSize: '14px',
                fontWeight: 'bold',
                cursor: 'pointer',
              }}
            >
              🚀 {t('achievements.start_journey', '去签到')}
            </motion.button>
          </motion.div>
        ) : (
          /* ===== 成就卡片网格 ===== */
          <motion.div
            key="badge-grid"
            layout
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))',
              gap: '18px',
            }}
          >
            <AnimatePresence mode="popLayout">
              {filteredBadges.map((badge, idx) => {
                const rarity = getRarityByPoints(badge.points);
                const rarityConfig = RARITY_CONFIG[rarity];
                const catConfig = BADGE_CATEGORIES[badge.category as keyof typeof BADGE_CATEGORIES]
                  || BADGE_CATEGORIES.SPECIAL;
                const isEarned = badge.earned;
                const progressPercent = badge.progress && badge.requirement > 0
                  ? Math.round((badge.progress / badge.requirement) * 100)
                  : 0;

                return (
                  <motion.div
                    key={badge.id}
                    layout
                    custom={idx}
                    variants={cardVariants}
                    initial="hidden"
                    animate="visible"
                    exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.2 } }}
                    whileHover="hover"
                    variants_hover={badgeCardHover}
                    onClick={() => handleBadgeClick(badge)}
                    style={{
                      background: isEarned
                        ? `linear-gradient(145deg, ${catConfig.color}12 0%, rgba(255,255,255,0.04) 100%)`
                        : 'rgba(255,255,255,0.02)',
                      borderRadius: '18px',
                      padding: '20px 16px',
                      border: isEarned
                        ? rarityConfig.borderStyle
                        : (badge.isVip
                          ? '2px dashed rgba(168,85,247,0.35)'
                          : '2px solid rgba(255,255,255,0.06)'),
                      textAlign: 'center',
                      cursor: 'pointer',
                      position: 'relative',
                      overflow: 'hidden',
                      opacity: isEarned ? 1 : 0.55,
                      filter: isEarned ? 'none' : 'grayscale(70%)',
                      transition: 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
                      // 稀有度特效层
                      ...(isEarned && rarity === 'legendary' && {
                        boxShadow: `0 0 24px ${rarityConfig.glowColor}, inset 0 0 20px ${rarityConfig.glowColor}15`,
                      }),
                      ...(isEarned && rarity === 'mythic' && {
                        borderColor: 'transparent',
                        background: `linear-gradient(145deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.02) 100%) padding-box,
                                   linear-gradient(135deg, #ff0000, #ff7f00, #ffff00, #00ff00, #0000ff, #8b00ff) border-box`,
                        backgroundClip: 'padding-box, border-box',
                        animation: 'mythicBorderRotate 3s linear infinite',
                      }),
                    }}
                  >
                    {/* VIP专属标签 */}
                    {!isEarned && badge.isVip && (
                      <div style={{
                        position: 'absolute',
                        top: '8px',
                        left: '8px',
                        padding: '3px 8px',
                        borderRadius: '8px',
                        background: 'linear-gradient(135deg, rgba(168,85,247,0.3), rgba(139,0,255,0.2))',
                        border: '1px solid rgba(168,85,247,0.4)',
                        fontSize: '10px',
                        color: '#c084fc',
                        fontWeight: 'bold',
                        zIndex: 2,
                      }}>
                        👑 VIP
                      </div>
                    )}

                    {/* 锁定图标 */}
                    {!isEarned && (
                      <div style={{
                        position: 'absolute',
                        top: '8px',
                        right: '8px',
                        fontSize: '16px',
                        zIndex: 2,
                        opacity: 0.6,
                      }}>
                        🔒
                      </div>
                    )}

                    {/* 史诗/传说脉冲光环效果 */}
                    {isEarned && (rarity === 'epic' || rarity === 'legendary') && (
                      <div style={{
                        position: 'absolute',
                        top: '50%',
                        left: '50%',
                        transform: 'translate(-50%, -50%)',
                        width: '90px',
                        height: '90px',
                        borderRadius: '50%',
                        background: `radial-gradient(circle, ${rarityConfig.glowColor}15 0%, transparent 70%)`,
                        pointerEvents: 'none',
                        animation: rarity === 'legendary'
                          ? 'pulseGlow 2s ease-in-out infinite, rotateGlow 4s linear infinite'
                          : 'pulseGlow 3s ease-in-out infinite',
                      }} />
                    )}

                    {/* 成就图标 */}
                    <div style={{
                      fontSize: '52px',
                      marginBottom: '12px',
                      filter: isEarned
                        ? `drop-shadow(0 0 12px ${rarityConfig.glowColor})`
                        : 'blur(3px)',
                      transition: 'filter 0.3s ease',
                      position: 'relative',
                      zIndex: 1,
                    }}>
                      {isEarned ? badge.icon : '❓'}
                    </div>

                    {/* 成就名称 */}
                    <div style={{
                      fontSize: '14px',
                      fontWeight: 'bold',
                      color: isEarned
                        ? (rarity === 'mythic'
                          ? 'transparent'
                          : rarityConfig.color)
                        : 'var(--text-muted, rgba(255,255,255,0.35))',
                      marginBottom: '4px',
                      position: 'relative',
                      zIndex: 1,
                      ...(rarity === 'mythic' && isEarned && {
                        background: 'linear-gradient(90deg, #ff0000, #ff7f00, #ffff00, #00ff00, #0000ff, #8b00ff, #ff0000)',
                        backgroundSize: '200% auto',
                        WebkitBackgroundClip: 'text',
                        WebkitTextFillColor: 'transparent',
                        backgroundClip: 'text',
                        animation: 'mythicGradientShift 3s linear infinite',
                      }),
                    }}>
                      {isEarned ? badge.name : '???'}
                    </div>

                    {/* 描述或提示 */}
                    <div style={{
                      fontSize: '11px',
                      color: isEarned
                        ? 'var(--text-secondary, rgba(255,255,255,0.5))'
                        : 'var(--text-muted, rgba(255,255,255,0.25))',
                      marginBottom: '10px',
                      minHeight: '28px',
                      lineHeight: 1.4,
                      position: 'relative',
                      zIndex: 1,
                    }}>
                      {isEarned ? badge.description : '继续努力解锁...'}
                    </div>

                    {/* 稀有度星级 */}
                    <div style={{ marginBottom: '8px', position: 'relative', zIndex: 1 }}>
                      {renderStars(rarityConfig.stars, isEarned ? rarityConfig.color : 'rgba(255,255,255,0.2)')}
                    </div>

                    {/* 积分显示 */}
                    <div style={{
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '12px',
                      color: isEarned ? rarityConfig.color : 'rgba(255,255,255,0.2)',
                      marginBottom: isEarned ? 6 : 0,
                      position: 'relative',
                      zIndex: 1,
                    }}>
                      <span>+</span><span>{badge.points}</span>
                      <span style={{ fontSize: '10px', opacity: 0.7 }}>{t('achievements.points', '积分')}</span>
                    </div>

                    {/* 解锁日期 */}
                    {isEarned && badge.earnedAt && (
                      <div style={{
                        fontSize: '10px',
                        color: 'rgba(255,255,255,0.25)',
                        position: 'relative',
                        zIndex: 1,
                      }}>
                        📅 {new Date(badge.earnedAt).toLocaleDateString('zh-CN')}
                      </div>
                    )}

                    {/* 未解锁：进度条 */}
                    {!isEarned && badge.progress !== undefined && badge.requirement > 0 && (
                      <div style={{
                        position: 'relative',
                        zIndex: 1,
                        marginTop: '4px',
                      }}>
                        <div style={{
                          height: '4px',
                          borderRadius: '2px',
                          background: 'rgba(255,255,255,0.08)',
                          overflow: 'hidden',
                          marginBottom: '4px',
                        }}>
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${progressPercent}%` }}
                            transition={{ duration: 0.8, delay: idx * 0.05, ease: 'easeOut' as const }}
                            style={{
                              height: '100%',
                              borderRadius: '2px',
                              background: `linear-gradient(90deg, ${catConfig.color}, ${rarityConfig.color})`,
                            }}
                          />
                        </div>
                        <div style={{
                          fontSize: '10px',
                          color: 'rgba(255,255,255,0.3)',
                        }}>
                          {badge.progress}/{badge.requirement}
                        </div>
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ========== 成就详情模态框 ========== */}
      <AnimatePresence>
        {selectedBadge && (() => {
          const rarity = getRarityByPoints(selectedBadge.points);
          const rarityConfig = RARITY_CONFIG[rarity];
          const catConfig = BADGE_CATEGORIES[selectedBadge.category as keyof typeof BADGE_CATEGORIES]
            || BADGE_CATEGORIES.SPECIAL;
          const progressPercent = selectedBadge.progress && selectedBadge.requirement > 0
            ? Math.round((selectedBadge.progress / selectedBadge.requirement) * 100)
            : 0;

          // 相关成就推荐
          const relatedBadges = badges
            .filter(b => b.category === selectedBadge.category && b.id !== selectedBadge.id)
            .slice(0, 3);

          return (
            <motion.div
              key="modal-overlay"
              variants={overlayVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={() => setSelectedBadge(null)}
              style={{
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: 'rgba(0,0,0,0.85)',
                backdropFilter: 'blur(8px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 1000,
                padding: '20px',
              }}
            >
              <motion.div
                key="modal-content"
                variants={modalVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                onClick={(e) => e.stopPropagation()}
                style={{
                  background: 'linear-gradient(145deg, rgba(26,31,58,0.98) 0%, rgba(10,14,39,0.98) 100%)',
                  borderRadius: '28px',
                  padding: '36px',
                  maxWidth: '420px',
                  width: '100%',
                  textAlign: 'center',
                  border: selectedBadge.earned
                    ? `2px solid ${rarityConfig.color}60`
                    : '2px solid rgba(255,255,255,0.08)',
                  boxShadow: selectedBadge.earned
                    ? `0 0 48px ${rarityConfig.glowColor}, 0 24px 64px rgba(0,0,0,0.5)`
                    : '0 24px 64px rgba(0,0,0,0.4)',
                  position: 'relative',
                  overflow: 'hidden',
                }}
              >
                {/* 背景光效 */}
                {selectedBadge.earned && (
                  <div style={{
                    position: 'absolute',
                    top: '-100px',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    width: '300px',
                    height: '300px',
                    borderRadius: '50%',
                    background: `radial-gradient(circle, ${rarityConfig.glowColor}25 0%, transparent 70%)`,
                    pointerEvents: 'none',
                  }} />
                )}

                {/* 关闭按钮 */}
                <button
                  onClick={() => setSelectedBadge(null)}
                  style={{
                    position: 'absolute',
                    top: '16px',
                    right: '16px',
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    border: '1px solid rgba(255,255,255,0.15)',
                    background: 'rgba(255,255,255,0.05)',
                    color: 'rgba(255,255,255,0.5)',
                    fontSize: '16px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 0.2s',
                  }}
                >
                  ✕
                </button>

                {/* 大图标 */}
                <motion.div
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 20, delay: 0.1 }}
                  style={{
                    fontSize: '86px',
                    marginBottom: '16px',
                    filter: selectedBadge.earned
                      ? `drop-shadow(0 0 24px ${rarityConfig.glowColor})`
                      : 'blur(2px)',
                    position: 'relative',
                    zIndex: 1,
                  }}
                >
                  {selectedBadge.earned ? selectedBadge.icon : '❓'}
                </motion.div>

                {/* 稀有度标签 */}
                <div style={{ marginBottom: '8px', position: 'relative', zIndex: 1 }}>
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '4px 12px',
                    borderRadius: '20px',
                    fontSize: '11px',
                    fontWeight: 'bold',
                    color: rarityConfig.color,
                    background: `${rarityConfig.color}18`,
                    border: `1px solid ${rarityConfig.color}35`,
                  }}>
                    {renderStars(rarityConfig.stars, rarityConfig.color)}
                    <span style={{ marginLeft: '4px' }}>{rarityConfig.label}</span>
                  </span>
                </div>

                {/* 名称 */}
                <h2 style={{
                  fontSize: '26px',
                  fontWeight: 'bold',
                  color: selectedBadge.earned
                    ? rarityConfig.color
                    : 'var(--text-muted, rgba(255,255,255,0.35))',
                  marginBottom: '8px',
                  position: 'relative',
                  zIndex: 1,
                }}>
                  {selectedBadge.earned ? selectedBadge.name : '???'}
                </h2>

                {/* 描述 */}
                <p style={{
                  fontSize: '14px',
                  color: 'var(--text-secondary, rgba(255,255,255,0.55))',
                  lineHeight: 1.6,
                  marginBottom: '20px',
                  position: 'relative',
                  zIndex: 1,
                }}>
                  {selectedBadge.description}
                </p>

                {/* 数据面板 */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: '16px',
                  marginBottom: '20px',
                  padding: '16px',
                  borderRadius: '16px',
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.06)',
                  position: 'relative',
                  zIndex: 1,
                }}>
                  <div>
                    <div style={{ fontSize: '22px', fontWeight: 'bold', color: rarityConfig.color }}>
                      +{selectedBadge.points}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted, rgba(255,255,255,0.35))' }}>
                      {t('achievements.points', '积分')}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '22px', fontWeight: 'bold', color: catConfig.color }}>
                      {catConfig.icon}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted, rgba(255,255,255,0.35))' }}>
                      {catConfig.label}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '22px', fontWeight: 'bold', color: selectedBadge.earned ? '#00ff88' : '#ff6b6b' }}>
                      {selectedBadge.earned ? '✓' : '🔒'}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted, rgba(255,255,255,0.35))' }}>
                      {selectedBadge.earned ? t('achievements.unlocked', '已解锁') : t('achievements.locked', '未解锁')}
                    </div>
                  </div>
                </div>

                {/* 进度追踪（未解锁时） */}
                {!selectedBadge.earned && selectedBadge.progress !== undefined && (
                  <div style={{
                    marginBottom: '20px',
                    padding: '14px',
                    borderRadius: '14px',
                    background: 'rgba(255,255,255,0.02)',
                    border: '1px solid rgba(255,255,255,0.06)',
                    position: 'relative',
                    zIndex: 1,
                  }}>
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '12px',
                      color: 'var(--text-secondary, rgba(255,255,255,0.5))',
                      marginBottom: '8px',
                    }}>
                      <span>{t('achievements.progress', '进度')}</span>
                      <span>{selectedBadge.progress}/{selectedBadge.requirement}</span>
                    </div>
                    <div style={{
                      height: '8px',
                      borderRadius: '4px',
                      background: 'rgba(255,255,255,0.08)',
                      overflow: 'hidden',
                    }}>
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${progressPercent}%` }}
                        transition={{ duration: 0.6, ease: 'easeOut' as const }}
                        style={{
                          height: '100%',
                          borderRadius: '4px',
                          background: `linear-gradient(90deg, ${catConfig.color}, ${rarityConfig.color})`,
                          boxShadow: `0 0 8px ${rarityConfig.glowColor}`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* 解锁时间 */}
                {selectedBadge.earnedAt && (
                  <div style={{
                    fontSize: '12px',
                    color: 'var(--text-muted, rgba(255,255,255,0.3))',
                    marginBottom: '16px',
                    position: 'relative',
                    zIndex: 1,
                  }}>
                    📅 {t('achievements.earned_at', '解锁于')}{' '}
                    {new Date(selectedBadge.earnedAt).toLocaleDateString('zh-CN', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                    })}
                  </div>
                )}

                {/* 相关成就推荐 */}
                {relatedBadges.length > 0 && (
                  <div style={{
                    marginBottom: '20px',
                    position: 'relative',
                    zIndex: 1,
                  }}>
                    <div style={{
                      fontSize: '12px',
                      color: 'var(--text-muted, rgba(255,255,255,0.35))',
                      marginBottom: '10px',
                    }}>
                      {t('achievements.related', '相关成就')}
                    </div>
                    <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                      {relatedBadges.map(rb => (
                        <motion.div
                          key={rb.id}
                          whileHover={{ scale: 1.1 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedBadge(rb);
                          }}
                          style={{
                            width: '44px',
                            height: '44px',
                            borderRadius: '12px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '22px',
                            background: rb.earned
                              ? `${catConfig.color}18`
                              : 'rgba(255,255,255,0.04)',
                            border: rb.earned
                              ? `1px solid ${catConfig.color}40`
                              : '1px solid rgba(255,255,255,0.08)',
                            cursor: 'pointer',
                            opacity: rb.earned ? 1 : 0.4,
                          }}
                        >
                          {rb.earned ? rb.icon : '❓'}
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 操作按钮区 */}
                <div style={{
                  display: 'flex',
                  gap: '12px',
                  justifyContent: 'center',
                  position: 'relative',
                  zIndex: 1,
                }}>
                  {selectedBadge.earned && (
                    <motion.button
                      whileHover={{ scale: 1.04 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => handleShare(selectedBadge)}
                      style={{
                        padding: '12px 24px',
                        borderRadius: '14px',
                        border: `1px solid ${rarityConfig.color}40`,
                        background: `${rarityConfig.color}12`,
                        color: rarityConfig.color,
                        fontSize: '13px',
                        fontWeight: 'bold',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      📤 {t('achievements.share', '分享成就')}
                    </motion.button>
                  )}
                  <motion.button
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => setSelectedBadge(null)}
                    style={{
                      padding: '12px 28px',
                      borderRadius: '14px',
                      border: 'none',
                      background: selectedBadge.earned
                        ? 'linear-gradient(135deg, var(--vip-gold, #ffd700), var(--vip-purple, #a855f7))'
                        : 'linear-gradient(135deg, rgba(255,255,255,0.1), rgba(255,255,255,0.05))',
                      color: selectedBadge.earned ? '#000' : 'rgba(255,255,255,0.6)',
                      fontSize: '13px',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                    }}
                  >
                    {selectedBadge.earned ? '🎉 太棒了！' : '继续加油'}
                  </motion.button>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* ========== 关键帧动画样式注入 ========== */}
      <style>{`
        @keyframes pulseGlow {
          0%, 100% { opacity: 0.5; transform: translate(-50%, -50%) scale(1); }
          50% { opacity: 1; transform: translate(-50%, -50%) scale(1.15); }
        }

        @keyframes rotateGlow {
          from { transform: translate(-50%, -50%) rotate(0deg); }
          to { transform: translate(-50%, -50%) rotate(360deg); }
        }

        @keyframes mythicBorderRotate {
          from { --angle: 0deg; }
          to { --angle: 360deg; }
        }

        @keyframes mythicGradientShift {
          from { background-position: 0% center; }
          to { background-position: 200% center; }
        }

        @keyframes fadeSlideIn {
          from { opacity: 0; transform: translateY(16px); }
          to { opacity: 1; transform: translateY(0); }
        }

        @keyframes fadeScaleIn {
          from { opacity: 0; transform: scale(0.92); }
          to { opacity: 1; transform: scale(1); }
        }
      `}</style>
    </motion.div>
  );
}
