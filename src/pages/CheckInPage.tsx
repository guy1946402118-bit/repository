import { useEffect, useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import { useCheckInStore } from '../stores/checkInStore';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { Confetti } from '../components/Confetti';
import { RankBadge, RankProgressBar, RankUpAnimation } from '../components/RankBadge';
import { getRankByPoints, type RankInfo } from '../lib/ranks';
import { StreakCalendar } from '../components/StreakCalendar';
import { ProgressJournal } from '../components/ProgressJournal';
import { checkInApi, userApi } from '../lib/api';
import { showToast } from '../components/Toast';
import { getDateLocale } from '../i18n/config';

/* ==================== 样式工具函数 ==================== */

const getTabStyle = (isActive: boolean, activeColor: string, activeBg: string): React.CSSProperties => ({
  flex: 1,
  padding: '12px 18px',
  borderRadius: '10px',
  border: `2px solid ${isActive ? activeColor : 'rgba(255,255,255,0.1)'}`,
  background: isActive ? activeBg : 'rgba(255,255,255,0.03)',
  color: isActive ? activeColor : 'rgba(255,255,255,0.7)',
  fontSize: '14px',
  fontWeight: '600',
  cursor: 'pointer',
  fontFamily: "'Courier New', monospace",
  transition: 'all 0.2s',
});

// 玻璃态卡片基础样式
const glassCardStyle: React.CSSProperties = {
  background: 'linear-gradient(135deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.02) 100%)',
  backdropFilter: 'blur(20px)',
  WebkitBackdropFilter: 'blur(20px)',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: '16px',
  boxShadow: '0 8px 32px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.05)',
  transition: 'all var(--duration-normal) var(--ease-smooth)',
};

/* ==================== 主组件 ==================== */

export function CheckInPage() {
  const { todayCheckIns, checkIn, loadTodayCheckIns, getTotalPoints } = useCheckInStore();
  const { t } = useTranslation();

  // 分类定义
  const categories = useMemo(() => [
    { key: 'HEALTH', label: t('checkin.categories.health', '健康'), icon: '❤️', points: 10, color: '#FF6B6B' },
    { key: 'STUDY', label: t('checkin.categories.study', '学习'), icon: '📚', points: 15, color: '#4ECDC4' },
    { key: 'WORK', label: t('checkin.categories.work', '工作'), icon: '💼', points: 15, color: '#45B7D1' },
    { key: 'DISCIPLINE', label: t('checkin.categories.discipline', '自律'), icon: '🎯', points: 20, color: '#96CEB4' },
    { key: 'REVIEW', label: t('checkin.categories.review', '复盘'), icon: '📝', points: 25, color: '#FFEAA7' },
  ] as const, [t]);

  // 状态管理
  const [totalPoints, setTotalPoints] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [lastPoints, setLastPoints] = useState(0);
  const [currentRank, setCurrentRank] = useState<RankInfo>(getRankByPoints(0));
  const [showRankUp, setShowRankUp] = useState(false);
  const [newRank, setNewRank] = useState<RankInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingIn, setCheckingIn] = useState(false);
  const [showCalendar, setShowCalendar] = useState(true); // 默认显示日历
  const [calendarMonth, setCalendarMonth] = useState(new Date());
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [totalCheckIns, setTotalCheckIns] = useState(0);
  const [monthRate, setMonthRate] = useState(0);
  const [activeGoals, setActiveGoals] = useState<Array<{id?: string; title?: string; currentValue?: number; targetValue?: number; priority?: string}>>([]);
  const [heatmapData, setHeatmapData] = useState<Record<string, number>>({});
  const [activeTab, setActiveTab] = useState<'checkin' | 'journal'>('checkin');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null); // 快速选择分类
  const [filterMode, setFilterMode] = useState<'all' | 'high' | 'today'>('all'); // 优先级筛选
  const [calendarDirection, setCalendarDirection] = useState(0); // 月切换方向

  // 初始化数据加载
  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await loadTodayCheckIns?.();
      const points = await getTotalPoints();
      setTotalPoints(points);
      setCurrentRank(getRankByPoints(points));
      try {
        const stats = await checkInApi.getStats();
        setStreak(stats.streak || 0);
        setMaxStreak(stats.maxStreak || 0);
        setTotalCheckIns(stats.total || 0);
        setMonthRate(stats.monthRate || 0);
      } catch { /* ignore */ }
      try {
        const goals = await userApi.getActiveGoals();
        setActiveGoals((goals || []) as typeof activeGoals);
      } catch { /* ignore */ }
      try {
        const hd = await checkInApi.getHeatmap();
        setHeatmapData(hd || {});
      } catch { /* ignore */ }
      setLoading(false);
    };
    init();
  }, []);

  // 签到处理函数（带Confetti庆祝）
  const handleCheckIn = async (category: typeof categories[number]['key']) => {
    if (checkingIn) return;
    setCheckingIn(true);
    const oldRank = currentRank;
    const pts = categories.find(c => c.key === category)?.points || 0;
    setLastPoints(pts);
    try {
      await checkIn(category);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (err?.message?.includes('409') || err?.message?.includes('已打过')) {
        showToast({ type: 'warning', title: t('checkin.duplicateTitle', '重复打卡'), message: `「${categories.find(c=>c.key===category)?.label}」分类今天已打卡过`, duration: 2500 });
        await loadTodayCheckIns?.();
        setCheckingIn(false);
        return;
      }
      showToast({ type: 'warning', title: t('checkin.failTitle', '打卡失败'), message: t('checkin.failMessage', '请稍后再试'), duration: 2500 });
      setCheckingIn(false);
      return;
    }
    const newTotal = await getTotalPoints();
    setTotalPoints(newTotal);
    const newRankInfo = getRankByPoints(newTotal);
    setCurrentRank(newRankInfo);
    setShowConfetti(true); // 触发Confetti庆祝
    setCheckingIn(false);
    setSelectedCategory(null);

    if (newRankInfo.tier !== oldRank.tier) {
      setNewRank(newRankInfo);
      setShowRankUp(true);
      showToast({ type: 'achievement', title: t('checkin.rankUpTitle', '段位晋升！'), message: `${t('checkin.rankUpMsg', '恭喜升级为')} ${newRankInfo.nameCn}！`, duration: 5000 });
    } else {
      showToast({ type: 'success', title: t('checkin.successTitle', '打卡成功'), message: `+${pts} ${t('common.points')} · ${t('checkin.streakDays', '连续打卡')} ${streak + 1} ${t('common.days')}`, duration: 3000 });
    }

    if (newTotal % 100 === 0) {
      showToast({ type: 'achievement', title: t('checkin.milestoneTitle', '里程碑！'), message: `${t('checkin.milestoneMsg', '你已累计获得')} ${newTotal} ${t('common.points')}！`, duration: 5000 });
    }
  };

  // 已完成的分类列表
  const doneCategories = todayCheckIns.map(c => c.category);
  const isAllDoneToday = doneCategories.length === categories.length;

  /* ==================== 日历计算逻辑 ==================== */

  const getDaysInMonth = useCallback((date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startDayOfWeek = firstDay.getDay();

    const days: Array<{
      day: number;
      isCurrentMonth: boolean;
      isToday: boolean;
      hasCheckIn: boolean;
      isFuture: boolean;
      dateObj: Date;
    }> = [];

    const isCheckInDay = (d: Date) => {
      const key = d.toISOString().split('T')[0];
      return (heatmapData[key] || 0) > 0;
    };

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // 填充上月日期
    for (let i = startDayOfWeek - 1; i >= 0; i--) {
      const prevDate = new Date(year, month, -i);
      days.push({
        day: prevDate.getDate(),
        isCurrentMonth: false,
        isToday: false,
        hasCheckIn: isCheckInDay(prevDate),
        isFuture: false,
        dateObj: prevDate,
      });
    }

    // 填充当月日期
    for (let d = 1; d <= daysInMonth; d++) {
      const curDate = new Date(year, month, d);
      curDate.setHours(0, 0, 0, 0);
      const isToday = today.getTime() === curDate.getTime();
      const hasCheckIn = isToday ? todayCheckIns.length > 0 : isCheckInDay(curDate);
      const isFuture = curDate > today;

      days.push({
        day: d,
        isCurrentMonth: true,
        isToday,
        hasCheckIn,
        isFuture,
        dateObj: curDate,
      });
    }

    return days;
  }, [heatmapData, todayCheckIns]);

  // 计算连续签到天数用于高亮连线
  const getStreakDays = useCallback(() => {
    const streakDates: string[] = [];
    const checkDate = new Date();
    checkDate.setHours(0, 0, 0, 0);

    for (let i = 0; i < 30; i++) {
      const key = checkDate.toISOString().split('T')[0];
      if ((heatmapData[key] || 0) > 0 || (i === 0 && todayCheckIns.length > 0)) {
        streakDates.push(key);
      } else {
        break;
      }
      checkDate.setDate(checkDate.getDate() - 1);
    }
    return streakDates.reverse();
  }, [heatmapData, todayCheckIns]);

  // 月切换处理（带动画方向）
  const prevMonth = () => {
    setCalendarDirection(-1);
    setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1));
  };

  const nextMonth = () => {
    setCalendarDirection(1);
    setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1));
  };

  /* ==================== 相对时间格式化 ==================== */

  const formatRelativeTime = (dateStr: string) => {
    const now = new Date();
    const date = new Date(dateStr);
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return t('checkin.justNow', '刚刚');
    if (diffMins < 60) return `${diffMins}${t('checkin.minsAgo', '分钟前')}`;
    if (diffHours < 24) return `${diffHours}${t('checkin.hoursAgo', '小时前')}`;
    if (diffDays < 7) return `${diffDays}${t('checkin.daysAgo', '天前')}`;
    return date.toLocaleDateString(getDateLocale(), { month: 'short', day: 'numeric' });
  };

  /* ==================== 渲染 ==================== */

  return (
    <>
      {/* Confetti庆祝效果 */}
      <Confetti active={showConfetti} onComplete={() => setShowConfetti(false)} />
      <RankUpAnimation show={showRankUp} newRank={newRank} onComplete={() => setShowRankUp(false)} />

      <div style={{ padding: '0 0 120px' }}> {/* 底部留白给固定按钮 */}
        {/* ===== 页面标题区 ===== */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          style={{ marginBottom: '24px' }}
        >
          <h2 style={{ fontSize: '28px', fontWeight: '800', marginBottom: '8px', background: 'var(--gradient-hero)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text' }}>
            ✅ {t('checkin.title', '每日打卡')}
          </h2>
          <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.5)', margin: 0 }}>{t('checkin.subtitle', '坚持打卡，持续成长')}</p>
        </motion.div>

        {/* ===== 标签页切换 ===== */}
        <div style={{ display: 'flex', gap: '10px', marginBottom: '24px' }}>
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => setActiveTab('checkin')}
            style={getTabStyle(activeTab === 'checkin', '#00f0ff', 'rgba(0,240,255,0.12)')}
          >
            ✅ {t('checkin.tabCheckin', '每日打卡')}
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => setActiveTab('journal')}
            style={getTabStyle(activeTab === 'journal', 'var(--matrix-green)', 'var(--matrix-green-dim)')}
          >
            📖 {t('checkin.tabJournal', '进步本')}
          </motion.button>
        </div>

        {/* 进步本标签页 */}
        {activeTab === 'journal' ? (
          <ProgressJournal
            todayCheckIns={doneCategories}
            onPointsEarned={(points) => {
              setTotalPoints(prev => prev + points);
            }}
          />
        ) : (
        <>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px', color: 'rgba(255,255,255,0.5)' }}>
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
              style={{ display: 'inline-block', fontSize: '32px', marginBottom: '12px' }}
            >⏳</motion.div>
            <div>{t('common.loading', '加载中...')}</div>
          </div>
        ) : (
          <>
            {/* ===== 段位徽章展示 ===== */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4 }}
              style={{ marginBottom: '20px', textAlign: 'center' }}
            >
              <RankBadge rank={currentRank} size="large" showProgress currentPoints={totalPoints} />
            </motion.div>

            {/* ========== 统计概览卡片组 ========== */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1 }}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: '12px',
                marginBottom: '24px',
                '@media (max-width: 768px)': {
                  gridTemplateColumns: 'repeat(2, 1fr)',
                },
              }}
              className="stats-grid"
            >
              {/* 🔥 连续签到 */}
              <motion.div
                whileHover={{ y: -6, boxShadow: '0 20px 40px rgba(255,107,107,0.2)' }}
                className="glass-card-premium"
                style={{
                  padding: '20px 16px',
                  textAlign: 'center',
                  position: 'relative',
                  overflow: 'hidden',
                }}
              >
                <motion.div
                  animate={{ scale: [1, 1.2, 1], rotate: [0, 5, -5, 0] }}
                  transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                  style={{ fontSize: '28px', marginBottom: '8px' }}
                >🔥</motion.div>
                <div className="stat-number" style={{ fontSize: '28px', marginBottom: '4px' }}>
                  <AnimatedNumber value={streak} />
                </div>
                <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)', fontWeight: '600' }}>
                  {t('checkin.streakLabel', '连续签到')}
                </div>
                {/* 脉冲动画背景 */}
                {streak > 0 && (
                  <motion.div
                    animate={{ opacity: [0.3, 0.6, 0.3], scale: [1, 1.1, 1] }}
                    transition={{ duration: 2, repeat: Infinity }}
                    style={{
                      position: 'absolute',
                      top: '50%',
                      left: '50%',
                      transform: 'translate(-50%, -50%)',
                      width: '80px',
                      height: '80px',
                      borderRadius: '50%',
                      background: 'radial-gradient(circle, rgba(255,107,107,0.15) 0%, transparent 70%)',
                      zIndex: 0,
                    }}
                  />
                )}
              </motion.div>

              {/* 📊 总签到次数 */}
              <motion.div
                whileHover={{ y: -6, boxShadow: '0 20px 40px rgba(0,240,255,0.2)' }}
                className="glass-card-premium"
                style={{ padding: '20px 16px', textAlign: 'center' }}
              >
                <div style={{ fontSize: '28px', marginBottom: '8px' }}>📊</div>
                <div className="stat-number" style={{ fontSize: '28px', marginBottom: '4px' }}>
                  <AnimatedNumber value={totalCheckIns} />
                </div>
                <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)', fontWeight: '600' }}>
                  {t('checkin.totalCheckinsLabel', '总签到次数')}
                </div>
              </motion.div>

              {/* 🏆 最长连续 */}
              <motion.div
                whileHover={{ y: -6, boxShadow: '0 20px 40px rgba(255,215,0,0.2)' }}
                className="glass-card-premium"
                style={{ padding: '20px 16px', textAlign: 'center' }}
              >
                <motion.div
                  animate={{ rotate: [0, 10, -10, 0] }}
                  transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
                  style={{ fontSize: '28px', marginBottom: '8px' }}
                >🏆</motion.div>
                <div className="stat-number" style={{ fontSize: '28px', marginBottom: '4px', background: 'linear-gradient(135deg, #ffd700, #ff9500)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text' }}>
                  <AnimatedNumber value={maxStreak} />
                </div>
                <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)', fontWeight: '600' }}>
                  {t('checkin.maxStreakLabel', '最长连续')}
                </div>
              </motion.div>

              {/* 📈 本月签到率 - 环形进度 */}
              <motion.div
                whileHover={{ y: -6, boxShadow: '0 20px 40px rgba(0,255,136,0.2)' }}
                className="glass-card-premium"
                style={{ padding: '20px 16px', textAlign: 'center', position: 'relative' }}
              >
                <div style={{ fontSize: '28px', marginBottom: '8px' }}>📈</div>
                <div style={{ position: 'relative', width: '70px', height: '70px', margin: '0 auto 8px' }}>
                  <svg width="70" height="70" viewBox="0 0 70 70">
                    {/* 背景圆环 */}
                    <circle cx="35" cy="35" r="30" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
                    {/* 进度圆环 */}
                    <motion.circle
                      cx="35"
                      cy="35"
                      r="30"
                      fill="none"
                      stroke="url(#progressGradient)"
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={`${2 * Math.PI * 30}`}
                      initial={{ strokeDashoffset: 2 * Math.PI * 30 }}
                      animate={{ strokeDashoffset: 2 * Math.PI * 30 * (1 - monthRate / 100) }}
                      transition={{ duration: 1.5, delay: 0.5, ease: 'easeOut' }}
                      transform="rotate(-90 35 35)"
                    />
                    <defs>
                      <linearGradient id="progressGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#00ff88" />
                        <stop offset="100%" stopColor="#00f0ff" />
                      </linearGradient>
                    </defs>
                  </svg>
                  <div style={{
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    fontSize: '14px',
                    fontWeight: '800',
                    color: '#fff',
                  }}>
                    {Math.round(monthRate)}%
                  </div>
                </div>
                <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)', fontWeight: '600' }}>
                  {t('checkin.monthRateLabel', '本月签到率')}
                </div>
              </motion.div>
            </motion.div>

            {/* ========== 今日签到大按钮区 ========== */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              style={{ marginBottom: '24px' }}
            >
              {!isAllDoneToday ? (
                <div>
                  {/* 未签到状态：渐变CTA按钮 + 分类快速选择器 */}
                  <div className="glass-card-premium" style={{ padding: '24px', textAlign: 'center' }}>
                    <motion.div
                      animate={{ scale: [1, 1.03, 1] }}
                      transition={{ duration: 2, repeat: Infinity }}
                      style={{ marginBottom: '16px' }}
                    >
                      <span style={{ fontSize: '48px' }}>🎯</span>
                    </motion.div>
                    <h3 style={{ fontSize: '18px', fontWeight: '700', color: '#fff', marginBottom: '6px' }}>
                      {t('checkin.readyToCheckin', '准备好签到了吗？')}
                    </h3>
                    <p style={{ fontSize: '13px', color: 'rgba(255,255,255,0.5)', marginBottom: '20px' }}>
                      {t('checkin.selectCategoryHint', '选择一个分类开始今日打卡')}
                    </p>

                    {/* 分类快速选择器 */}
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                      gap: '10px',
                      marginBottom: '20px',
                    }}>
                      {categories.map((cat) => {
                        const isDone = doneCategories.includes(cat.key);
                        const isSelected = selectedCategory === cat.key;
                        return (
                          <motion.button
                            key={cat.key}
                            whileHover={!isDone ? { scale: 1.02, y: -2 } : {}}
                            whileTap={!isDone ? { scale: 0.98 } : {}}
                            onClick={() => !isDone && !checkingIn && setSelectedCategory(cat.key)}
                            disabled={isDone || checkingIn}
                            style={{
                              padding: '14px',
                              borderRadius: '12px',
                              border: `2px solid ${isSelected ? cat.color : isDone ? 'rgba(255,255,255,0.1)' : `${cat.color}30`}`,
                              background: isSelected
                                ? `${cat.color}18`
                                : isDone
                                  ? 'rgba(255,255,255,0.03)'
                                  : 'rgba(255,255,255,0.05)',
                              cursor: isDone ? 'default' : 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              transition: 'all 0.25s var(--ease-spring)',
                              opacity: isDone ? 0.5 : 1,
                              position: 'relative',
                              overflow: 'hidden',
                            }}
                          >
                            <span style={{ fontSize: '24px' }}>{cat.icon}</span>
                            <div style={{ flex: 1, textAlign: 'left' }}>
                              <div style={{ fontSize: '13px', fontWeight: '600', color: isDone ? 'rgba(255,255,255,0.4)' : '#fff' }}>
                                {cat.label}
                              </div>
                              <div style={{ fontSize: '11px', color: isDone ? 'rgba(255,255,255,0.3)' : cat.color, fontWeight: '700' }}>
                                {isDone ? '✓ 已完成' : `+${cat.points}分`}
                              </div>
                            </div>
                            {isSelected && (
                              <motion.div
                                layoutId="selectedIndicator"
                                style={{
                                  position: 'absolute',
                                  right: '8px',
                                  top: '50%',
                                  transform: 'translateY(-50%)',
                                  width: '8px',
                                  height: '8px',
                                  borderRadius: '50%',
                                  background: cat.color,
                                  boxShadow: `0 0 8px ${cat.color}`,
                                }}
                              />
                            )}
                          </motion.button>
                        );
                      })}
                    </div>

                    {/* 签到确认按钮 */}
                    <AnimatePresence mode="wait">
                      {selectedCategory ? (
                        <motion.button
                          key="confirmBtn"
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                          whileHover={{ scale: 1.03, boxShadow: '0 12px 35px rgba(57,255,20,0.4)' }}
                          whileTap={{ scale: 0.97 }}
                          onClick={() => handleCheckIn(selectedCategory as typeof categories[number]['key'])}
                          disabled={checkingIn}
                          className="btn-glow"
                          style={{
                            width: '100%',
                            padding: '16px 32px',
                            fontSize: '16px',
                            borderRadius: '14px',
                            letterSpacing: '2px',
                          }}
                        >
                          {checkingIn ? (
                            <motion.span
                              animate={{ rotate: 360 }}
                              transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                            >⏳</motion.span>
                          ) : (
                            <>✨ {t('checkin.confirmCheckin', '确认签到')} · +{categories.find(c => c.key === selectedCategory)?.points}{t('common.points')}</>
                          )}
                        </motion.button>
                      ) : (
                        <motion.div
                          key="hint"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          style={{
                            padding: '14px',
                            borderRadius: '12px',
                            border: '1px dashed rgba(255,255,255,0.15)',
                            color: 'rgba(255,255,255,0.4)',
                            fontSize: '13px',
                          }}
                        >
                          👆 {t('checkin.selectFirst', '请先选择一个分类')}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              ) : (
                /* 已全部签到：成就卡片 */
                <motion.div
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="glass-card-premium"
                  style={{
                    padding: '28px',
                    textAlign: 'center',
                    background: 'linear-gradient(135deg, rgba(0,255,136,0.1) 0%, rgba(0,240,255,0.05) 100%)',
                    borderColor: 'rgba(0,255,136,0.3)',
                  }}
                >
                  <motion.div
                    animate={{ scale: [1, 1.2, 1], rotate: [0, 10, -10, 0] }}
                    transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                    style={{ fontSize: '56px', marginBottom: '12px' }}
                  >🎉</motion.div>
                  <h3 style={{ fontSize: '22px', fontWeight: '800', color: '#00ff88', marginBottom: '8px' }}>
                    {t('checkin.allDoneTitle', '太棒了！今日全勤！')}
                  </h3>
                  <div style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '10px 20px',
                    borderRadius: '30px',
                    background: 'rgba(0,255,136,0.1)',
                    border: '1px solid rgba(0,255,136,0.3)',
                    marginTop: '8px',
                  }}>
                    <span style={{ fontSize: '20px' }}>🔥</span>
                    <span style={{ fontSize: '16px', fontWeight: '700', color: '#00ff88' }}>
                      {t('checkin.consecutiveDays', '连续')} {streak + 1} {t('common.days', '天')}
                    </span>
                  </div>
                  <div style={{ marginTop: '12px', fontSize: '13px', color: 'rgba(255,255,255,0.5)' }}>
                    {t('checkin.tomorrowHint', '明天继续，保持习惯！')}
                  </div>
                </motion.div>
              )}
            </motion.div>

            {/* ========== 优先级筛选器（分段控制器）========== */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.25 }}
              style={{ marginBottom: '20px' }}
            >
              <div style={{
                display: 'flex',
                padding: '4px',
                borderRadius: '14px',
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.08)',
                position: 'relative',
              }}>
                {/* 滑动指示器 */}
                <motion.div
                  layoutId="filterIndicator"
                  style={{
                    position: 'absolute',
                    top: '4px',
                    bottom: '4px',
                    width: `calc(33.333% - 4px)`,
                    borderRadius: '10px',
                    background: 'var(--gradient-hero)',
                    boxShadow: '0 2px 10px rgba(57,255,20,0.3)',
                    left: filterMode === 'all' ? '4px' : filterMode === 'high' ? 'calc(33.333% + 2px)' : 'calc(66.666% + 2px)',
                  }}
                  transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                />
                {[
                  { key: 'all' as const, icon: '📋', label: t('checkin.filterAll', '全部') },
                  { key: 'high' as const, icon: '🔥', label: t('checkin.filterHigh', '高优') },
                  { key: 'today' as const, icon: '⭐', label: t('checkin.filterToday', '今日') },
                ].map((option) => (
                  <button
                    key={option.key}
                    onClick={() => setFilterMode(option.key)}
                    style={{
                      flex: 1,
                      padding: '10px 16px',
                      borderRadius: '10px',
                      border: 'none',
                      background: 'transparent',
                      color: filterMode === option.key ? '#000' : 'rgba(255,255,255,0.6)',
                      fontSize: '13px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      fontFamily: "'Courier New', monospace",
                      position: 'relative',
                      zIndex: 1,
                      transition: 'color 0.2s',
                    }}
                  >
                    <span>{option.icon}</span>
                    <span>{option.label}</span>
                  </button>
                ))}
              </div>
            </motion.div>

            {/* ========== 分类签到网格 ========== */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.3 }}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px', marginBottom: '24px' }}
            >
              {categories.map((cat, index) => {
                const isDone = doneCategories.includes(cat.key);
                return (
                  <motion.div
                    key={cat.key}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: 0.35 + index * 0.05 }}
                    whileHover={!isDone ? { y: -4, boxShadow: `0 12px 28px ${cat.color}25` } : {}}
                    whileTap={!isDone ? { scale: 0.97 } : {}}
                  >
                    <button
                      onClick={() => !isDone && !checkingIn && handleCheckIn(cat.key)}
                      disabled={isDone || checkingIn}
                      className="glass-card"
                      style={{
                        padding: '20px',
                        border: `1px solid ${isDone ? 'rgba(255,255,255,0.1)' : `${cat.color}25`}`,
                        background: isDone
                          ? 'rgba(255,255,255,0.03)'
                          : `linear-gradient(135deg, ${cat.color}10 0%, ${cat.color}05 100%)`,
                        cursor: isDone ? 'default' : 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '8px',
                        position: 'relative',
                        overflow: 'hidden',
                        transition: 'all 0.25s cubic-bezier(0.34, 1.56, 0.64, 1)',
                        minHeight: '120px',
                        width: '100%',
                      }}
                    >
                      {isDone && (
                        <motion.div
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          transition={{ type: 'spring', stiffness: 500, damping: 15 }}
                          style={{
                            position: 'absolute',
                            top: '10px',
                            right: '10px',
                            width: '24px',
                            height: '24px',
                            borderRadius: '50%',
                            background: '#00ff88',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#000',
                            fontSize: '14px',
                            fontWeight: 'bold',
                            boxShadow: '0 2px 8px rgba(0,255,136,0.4)',
                          }}
                        >✓</motion.div>
                      )}
                      <motion.span
                        whileHover={{ scale: 1.1, rotate: [0, -10, 10, 0] }}
                        style={{ fontSize: '36px' }}
                      >{cat.icon}</motion.span>
                      <span style={{ fontSize: '14px', color: '#fff', fontWeight: '500' }}>{cat.label}</span>
                      <span style={{ fontSize: '13px', fontWeight: '600', color: isDone ? '#00ff88' : cat.color }}>
                        {isDone ? t('checkin.done', '已完成 ✓') : `+${cat.points}${t('checkin.pointsShort', '分')}`}
                      </span>
                    </button>
                  </motion.div>
                );
              })}
            </motion.div>

            {/* ========== 成就/里程碑预览区 ========== */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.4 }}
              style={{ marginBottom: '24px' }}
            >
              <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#fff', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <motion.span
                  animate={{ rotate: [0, 15, -15, 0] }}
                  transition={{ duration: 2, repeat: Infinity }}
                >🏅</motion.span>
                {t('checkin.achievements', '成就里程碑')}
              </h3>

              <div style={{ display: 'grid', gap: '12px' }}>
                {/* 进行中的里程碑 */}
                {[
                  { days: 7, name: t('checkin.achievementWeek', '周常达人'), icon: '🌟', unlocked: streak >= 6 },
                  { days: 30, name: t('checkin.achievementMonth', '月度之星'), icon: '⭐', unlocked: streak >= 29 },
                  { days: 100, name: t('checkin.achievementCentury', '百日传奇'), icon: '💎', unlocked: streak >= 99 },
                ].map((milestone, idx) => {
                  const progress = Math.min((streak / milestone.days) * 100, 100);
                  const remaining = milestone.days - streak;

                  return (
                    <motion.div
                      key={milestone.days}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.4, delay: 0.45 + idx * 0.08 }}
                      className={`glass-card-premium ${!milestone.unlocked ? '' : ''}`}
                      style={{
                        padding: '16px 20px',
                        position: 'relative',
                        overflow: 'hidden',
                        ...(milestone.unlocked ? {
                          background: 'linear-gradient(135deg, rgba(255,215,0,0.12) 0%, rgba(255,215,0,0.04) 100%)',
                          borderColor: 'rgba(255,215,0,0.3)',
                        } : {}),
                      }}
                    >
                      {/* 锁定遮罩效果 */}
                      {!milestone.unlocked && (
                        <div className="lock-overlay" style={{
                          position: 'absolute',
                          top: 0,
                          right: 0,
                          padding: '8px 12px',
                          fontSize: '16px',
                          borderBottomLeftRadius: '12px',
                          background: 'rgba(0,0,0,0.3)',
                        }}>🔒</div>
                      )}

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <motion.span
                            animate={milestone.unlocked ? { scale: [1, 1.2, 1], rotate: [0, 10, -10, 0] } : {}}
                            transition={{ duration: 2, repeat: milestone.unlocked ? Infinity : 0 }}
                            style={{ fontSize: '24px', opacity: milestone.unlocked ? 1 : 0.5 }}
                          >{milestone.icon}</motion.span>
                          <div>
                            <div style={{
                              fontSize: '14px',
                              fontWeight: '700',
                              color: milestone.unlocked ? '#ffd700' : 'rgba(255,255,255,0.8)',
                            }}>
                              {milestone.name}
                            </div>
                            {!milestone.unlocked && (
                              <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.4)' }}>
                                {t('checkin.remainingDays', '再签到')} {remaining > 0 ? remaining : 0} {t('common.days', '天解锁')}
                              </div>
                            )}
                          </div>
                        </div>
                        {milestone.unlocked && (
                          <span className="vip-badge">UNLOCKED</span>
                        )}
                      </div>

                      {/* 进度条 */}
                      <div style={{
                        height: '6px',
                        background: 'rgba(255,255,255,0.08)',
                        borderRadius: '3px',
                        overflow: 'hidden',
                      }}>
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${progress}%` }}
                          transition={{ duration: 1, delay: 0.6 + idx * 0.1, ease: 'easeOut' }}
                          style={{
                            height: '100%',
                            borderRadius: '3px',
                            background: milestone.unlocked
                              ? 'linear-gradient(90deg, #ffd700, #ff9500)'
                              : 'var(--gradient-hero)',
                            boxShadow: milestone.unlocked ? '0 0 10px rgba(255,215,0,0.4)' : 'none',
                          }}
                        />
                      </div>
                      <div style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginTop: '6px',
                        fontSize: '11px',
                        color: 'rgba(255,255,255,0.35)',
                        fontWeight: '600',
                      }}>
                        <span>{streak}/{milestone.days} {t('common.days', '天')}</span>
                        <span>{Math.round(progress)}%</span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </motion.div>

            {/* ========== 积分与进度条 ========== */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.45 }}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px', marginBottom: '20px' }}
            >
              <motion.div
                whileHover={{ y: -3 }}
                className="glass-card-accent"
                style={{ padding: '20px' }}
              >
                <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)', marginBottom: '4px' }}>{t('checkin.todayCheckins', '今日打卡')}</div>
                <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#fff' }}>
                  <AnimatedNumber value={todayCheckIns.length} />
                  <span style={{ opacity: 0.5 }}> / {categories.length}</span>
                </div>
              </motion.div>

              <motion.div
                whileHover={{ y: -3 }}
                className="glass-card-warning"
                style={{ padding: '20px' }}
              >
                <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)', marginBottom: '4px' }}>{t('checkin.totalPoints', '累计积分')}</div>
                <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#fff' }}>
                  <AnimatedNumber value={totalPoints} />
                </div>
              </motion.div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.5 }}
            >
              <RankProgressBar currentPoints={totalPoints} currentRank={currentRank} />
            </motion.div>

            {/* ========== 今日推进目标 ========== */}
            {activeGoals.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.55 }}
                style={{
                  marginTop: '20px',
                  padding: '20px',
                  borderRadius: '16px',
                  border: '1px solid rgba(0,240,255,0.15)',
                  background: 'rgba(0,240,255,0.04)',
                  ...glassCardStyle,
                }}
              >
                <div style={{
                  fontSize: '13px',
                  fontWeight: '700',
                  color: '#00f0ff',
                  fontFamily: "'Courier New', monospace",
                  marginBottom: '14px',
                  letterSpacing: '1px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}>
                  <motion.span
                    animate={{ rotate: [0, 10, -10, 0] }}
                    transition={{ duration: 2, repeat: Infinity }}
                  >🎯</motion.span>
                  {t('checkin.todayGoals', '今日推进')}
                </div>
                {activeGoals.slice(0, 3).map((goal, index) => (
                  <motion.div
                    key={goal.id || index}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.3, delay: 0.6 + index * 0.06 }}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 0',
                      borderBottom: index < activeGoals.slice(0, 3).length - 1 ? '1px solid rgba(0,240,255,0.06)' : 'none',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.85)', fontFamily: "'Courier New', monospace", fontWeight: '600' }}>
                        {goal.title}
                      </div>
                      <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.35)', fontFamily: "'Courier New', monospace", marginTop: '4px' }}>
                        {goal.currentValue ?? 0}/{goal.targetValue ?? 0} ·{' '}
                        {goal.priority === 'HIGH'
                          ? t('checkin.priorityHigh', '🔴 优先')
                          : goal.priority === 'MEDIUM'
                            ? t('checkin.priorityMedium', '🟡 中等')
                            : t('checkin.priorityLow', '🟢 一般')
                        }
                      </div>
                    </div>
                    <div style={{
                      width: '52px',
                      height: '6px',
                      background: 'rgba(255,255,255,0.08)',
                      borderRadius: '3px',
                      overflow: 'hidden',
                      flexShrink: 0,
                      marginLeft: '12px',
                    }}>
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(((goal.currentValue ?? 0) / (goal.targetValue ?? 1)) * 100, 100)}%` }}
                        transition={{ duration: 0.8, delay: 0.65 + index * 0.08 }}
                        style={{
                          height: '100%',
                          background: goal.priority === 'HIGH'
                            ? 'linear-gradient(90deg, #FF6B6B, #ff8e53)'
                            : goal.priority === 'MEDIUM'
                              ? 'linear-gradient(90deg, #ffd93d, #ff9500)'
                              : 'linear-gradient(90deg, #00ff88, #39ff14)',
                          borderRadius: '3px',
                          boxShadow: goal.priority === 'HIGH' ? '0 0 8px rgba(255,107,107,0.4)' : 'none',
                        }}
                      />
                    </div>
                  </motion.div>
                ))}
              </motion.div>
            )}

            {/* ========== 签到记录列表（美化版）========== */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.6 }}
              style={{ marginTop: '28px' }}
            >
              <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#fff', marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                📝 {t('checkin.recentRecords', '最近签到记录')}
              </h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {/* 模拟签到记录数据 - 实际应从API获取 */}
                {todayCheckIns.length > 0 ? todayCheckIns.map((record, index) => {
                  const cat = categories.find(c => c.key === record.category);
                  return (
                    <motion.div
                      key={index}
                      initial={{ opacity: 0, x: -30 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.4, delay: 0.65 + index * 0.08 }}
                      whileHover={{ x: 4 }}
                      className="glass-card"
                      style={{
                        padding: '14px 16px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '14px',
                        position: 'relative',
                        overflow: 'hidden',
                        borderLeft: `4px solid ${cat?.color || '#00f0ff'}`,
                      }}
                    >
                      {/* 左侧彩色竖条装饰 */}
                      <div style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '12px',
                        background: `${cat?.color || '#00f0ff'}15`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '20px',
                        flexShrink: 0,
                      }}>
                        {cat?.icon || '✓'}
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{
                          fontSize: '14px',
                          fontWeight: '600',
                          color: '#fff',
                          marginBottom: '3px',
                        }}>
                          {cat?.label || record.category}
                        </div>
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          fontSize: '12px',
                          color: 'rgba(255,255,255,0.45)',
                        }}>
                          {/* 分类彩色圆点 */}
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '2px 8px',
                            borderRadius: '10px',
                            background: `${cat?.color || '#00f0ff'}15`,
                            fontSize: '11px',
                            fontWeight: '600',
                            color: cat?.color || '#00f0ff',
                          }}>
                            <span style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              background: cat?.color || '#00f0ff',
                            }}/>
                            {cat?.label || record.category}
                          </span>
                          <span>·</span>
                          <span>{formatRelativeTime(record.createdAt || new Date().toISOString())}</span>
                        </div>
                      </div>

                      <div style={{
                        fontSize: '13px',
                        fontWeight: '700',
                        color: '#00ff88',
                        flexShrink: 0,
                      }}>
                        +{cat?.points || 10}
                      </div>
                    </motion.div>
                  );
                }) : (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    style={{
                      textAlign: 'center',
                      padding: '40px',
                      color: 'rgba(255,255,255,0.35)',
                      fontSize: '14px',
                    }}
                  >
                    <div style={{ fontSize: '36px', marginBottom: '10px' }}>📭</div>
                    {t('checkin.noRecordsToday', '今天还没有签到记录哦')}
                  </motion.div>
                )}
              </div>
            </motion.div>

            {/* ========== 热力图日历 ========== */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.65 }}
              style={{ marginTop: '28px' }}
            >
              <StreakCalendar
                data={Object.entries(heatmapData).map(([date, points]) => ({
                  date,
                  count: points || 0,
                  categories: [],
                }))}
                streak={streak}
                onDateClick={() => {}}
              />
            </motion.div>

            {/* ========== 月历视图（大幅升级）========== */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.7 }}
              style={{ marginTop: '24px' }}
            >
              {/* 日历展开/收起控制 */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setShowCalendar(!showCalendar)}
                  className="glass-btn"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '10px 18px',
                    borderRadius: '12px',
                    fontSize: '13px',
                    fontWeight: '600',
                  }}
                >
                  <motion.span
                    animate={{ rotate: showCalendar ? 180 : 0 }}
                    transition={{ duration: 0.3 }}
                  >📅</motion.span>
                  {showCalendar ? t('checkin.hideCalendar', '隐藏日历') : t('checkin.monthView', '月历视图')}
                </motion.button>
              </div>

              <AnimatePresence mode="wait">
                {showCalendar && (
                  <motion.div
                    key={`calendar-${calendarMonth.toISOString()}`}
                    initial={{ opacity: 0, x: calendarDirection * -50 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: calendarDirection * 50 }}
                    transition={{ duration: 0.35, ease: 'easeOut' }}
                    className="glass-card-premium"
                    style={{ padding: '24px' }}
                  >
                    {/* ===== 日历头部：月份导航 ===== */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '20px',
                    }}>
                      {/* 上月按钮 */}
                      <motion.button
                        whileHover={{ scale: 1.1, x: -3 }}
                        whileTap={{ scale: 0.9 }}
                        onClick={prevMonth}
                        style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '12px',
                          border: '1px solid rgba(255,255,255,0.12)',
                          background: 'rgba(255,255,255,0.05)',
                          color: 'rgba(255,255,255,0.7)',
                          fontSize: '18px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          transition: 'all 0.2s',
                        }}
                      >
                        <motion.span
                          animate={{ x: [0, -3, 0] }}
                          transition={{ duration: 1.5, repeat: Infinity }}
                        >◀</motion.span>
                      </motion.button>

                      {/* 当前月份大标题 */}
                      <motion.h3
                        key={calendarMonth.toISOString()}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        style={{
                          fontSize: '20px',
                          fontWeight: '800',
                          background: 'var(--gradient-hero)',
                          WebkitBackgroundClip: 'text',
                          WebkitTextFillColor: 'transparent',
                          backgroundClip: 'text',
                          letterSpacing: '1px',
                        }}
                      >
                        {calendarMonth.toLocaleDateString(getDateLocale(), { year: 'numeric', month: 'long' })}
                      </motion.h3>

                      {/* 下月按钮 */}
                      <motion.button
                        whileHover={{ scale: 1.1, x: 3 }}
                        whileTap={{ scale: 0.9 }}
                        onClick={nextMonth}
                        style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '12px',
                          border: '1px solid rgba(255,255,255,0.12)',
                          background: 'rgba(255,255,255,0.05)',
                          color: 'rgba(255,255,255,0.7)',
                          fontSize: '18px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          transition: 'all 0.2s',
                        }}
                      >
                        <motion.span
                          animate={{ x: [0, 3, 0] }}
                          transition={{ duration: 1.5, repeat: Infinity }}
                        >▶</motion.span>
                      </motion.button>
                    </div>

                    {/* ===== 星期标题行：渐变文字效果 ===== */}
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(7, 1fr)',
                      gap: '4px',
                      marginBottom: '8px',
                    }}>
                      {[t('dates.sun','日'), t('dates.mon','一'), t('dates.tue','二'), t('dates.wed','三'), t('dates.thu','四'), t('dates.fri','五'), t('dates.sat','六')].map((day, i) => (
                        <div
                          key={day}
                          style={{
                            textAlign: 'center',
                            fontSize: '12px',
                            fontWeight: '700',
                            padding: '10px 0',
                            background: i === 0 || i === 6
                              ? 'linear-gradient(180deg, rgba(255,107,107,0.3) 0%, rgba(255,107,107,0.1) 100%)'
                              : 'linear-gradient(180deg, rgba(0,240,255,0.2) 0%, rgba(0,240,255,0.05) 100%)',
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent',
                            backgroundClip: 'text',
                            borderRadius: '8px',
                            letterSpacing: '2px',
                          }}
                        >
                          {day}
                        </div>
                      ))}
                    </div>

                    {/* ===== 日期格子 ===== */}
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(7, 1fr)',
                      gap: '6px',
                    }}>
                      {getDaysInMonth(calendarMonth).map((dayInfo, i) => {
                        const streakDays = getStreakDays();
                        const dayKey = dayInfo.dateObj.toISOString().split('T')[0];
                        const isInStreak = streakDays.includes(dayKey);

                        return (
                          <motion.div
                            key={i}
                            whileHover={dayInfo.isCurrentMonth && !dayInfo.isFuture ? { scale: 1.08 } : {}}
                            style={{
                              aspectRatio: '1',
                              minWidth: '44px', // 最小触摸区域
                              minHeight: '44px',
                              borderRadius: '12px',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '14px',
                              cursor: dayInfo.isCurrentMonth && !dayInfo.isFuture ? 'pointer' : 'default',
                              position: 'relative',
                              overflow: 'hidden',
                              transition: 'all 0.25s var(--ease-spring)',

                              // 今天日期：脉冲发光边框
                              ...(dayInfo.isToday ? {
                                background: 'rgba(0,240,255,0.12)',
                                border: '2px solid #00f0ff',
                                color: '#00f0ff',
                                fontWeight: '800',
                                boxShadow: '0 0 20px rgba(0,240,255,0.3), inset 0 0 15px rgba(0,240,255,0.1)',
                              }
                              // 已签到日期：绿色填充 + 对勾图标
                              : dayInfo.hasCheckIn && dayInfo.isCurrentMonth ? {
                                background: isInStreak
                                  ? 'linear-gradient(135deg, rgba(0,255,136,0.2) 0%, rgba(0,255,136,0.08) 100%)'
                                  : 'rgba(0,255,136,0.1)',
                                border: `1.5px solid ${isInStreak ? '#00ff88' : 'rgba(0,255,136,0.3)'}`,
                                color: '#00ff88',
                                fontWeight: '700',
                                ...(isInStreak ? {
                                  boxShadow: '0 0 12px rgba(0,255,136,0.2)',
                                } : {}),
                              }
                              // 未来日期：灰色不可交互
                              : dayInfo.isFuture ? {
                                background: 'transparent',
                                border: '1px solid transparent',
                                color: 'rgba(255,255,255,0.15)',
                                cursor: 'not-allowed',
                              }
                              // 未签到日期：半透明 + 悬停提示
                              : dayInfo.isCurrentMonth ? {
                                background: 'rgba(255,255,255,0.03)',
                                border: '1px solid rgba(255,255,255,0.06)',
                                color: 'rgba(255,255,255,0.7)',
                                fontWeight: '500',
                              }
                              // 非当月日期
                              : {
                                background: 'transparent',
                                border: '1px solid transparent',
                                color: 'rgba(255,255,255,0.2)',
                              }),
                            }}
                            title={
                              dayInfo.isFuture
                                ? t('checkin.futureDate', '未来日期')
                                : !dayInfo.hasCheckIn && dayInfo.isCurrentMonth && !dayInfo.isToday
                                  ? t('checkin.goCheckin', '去签到')
                                  : ''
                            }
                          >
                            {/* 日期数字 */}
                            <span>{dayInfo.day}</span>

                            {/* 已签到标记：对勾图标 */}
                            {dayInfo.hasCheckIn && dayInfo.isCurrentMonth && (
                              <motion.span
                                initial={{ scale: 0 }}
                                animate={{ scale: 1 }}
                                transition={{ type: 'spring', stiffness: 400, damping: 15, delay: i * 0.01 }}
                                style={{
                                  position: 'absolute',
                                  bottom: '3px',
                                  fontSize: '10px',
                                }}
                              >✓</motion.span>
                            )}

                            {/* 今天脉冲发光动画 */}
                            {dayInfo.isToday && (
                              <motion.div
                                animate={{
                                  opacity: [0.4, 0.8, 0.4],
                                  scale: [0.95, 1.05, 0.95],
                                }}
                                transition={{
                                  duration: 2,
                                  repeat: Infinity,
                                  ease: 'easeInOut',
                                }}
                                style={{
                                  position: 'absolute',
                                  inset: '-2px',
                                  borderRadius: '14px',
                                  border: '2px solid #00f0ff',
                                  opacity: 0.5,
                                }}
                              />
                            )}

                            {/* 连续签到高亮连线效果 */}
                            {isInStreak && dayInfo.hasCheckIn && dayInfo.isCurrentMonth && !dayInfo.isToday && (
                              <motion.div
                                initial={{ scaleX: 0 }}
                                        animate={{ scaleX: 1 }}
                                        transition={{ duration: 0.3, delay: i * 0.02 }}
                                style={{
                                  position: 'absolute',
                                  bottom: 0,
                                  left: '15%',
                                  right: '15%',
                                  height: '3px',
                                  borderRadius: '2px',
                                  background: 'linear-gradient(90deg, #00ff88, #39ff14)',
                                  boxShadow: '0 0 6px rgba(0,255,136,0.5)',
                                }}
                              />
                            )}
                          </motion.div>
                        );
                      })}
                    </div>

                    {/* 图例说明 */}
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: 0.8 }}
                      style={{
                        marginTop: '16px',
                        display: 'flex',
                        gap: '16px',
                        justifyContent: 'center',
                        fontSize: '11px',
                        color: 'rgba(255,255,255,0.4)',
                        fontWeight: '500',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <span style={{
                          width: '10px',
                          height: '10px',
                          borderRadius: '3px',
                          background: 'rgba(0,255,136,0.3)',
                          border: '1px solid #00ff88',
                        }}/> {t('checkin.legendDone', '● 已打卡')}
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <span style={{
                          width: '10px',
                          height: '10px',
                          borderRadius: '3px',
                          background: 'rgba(255,255,255,0.05)',
                          border: '1px dashed rgba(255,255,255,0.2)',
                        }}/> {t('checkin.legendNotDone', '○ 未打卡')}
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <span style={{
                          width: '10px',
                          height: '10px',
                          borderRadius: '3px',
                          background: 'rgba(0,240,255,0.15)',
                          border: '1.5px solid #00f0ff',
                          boxShadow: '0 0 6px rgba(0,240,255,0.3)',
                        }}/> {t('checkin.legendToday', '🔵 今天')}
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <span style={{
                          width: '10px',
                          height: '3px',
                          borderRadius: '2px',
                          background: 'linear-gradient(90deg, #00ff88, #39ff14)',
                        }}/> {t('checkin.legendStreak', '连续签到')}
                      </span>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          </>
        )}
        </>
        )}
      </div>

      {/* ========== 固定底部签到快捷按钮（移动端优化）========== */}
      <AnimatePresence>
        {!isAllDoneToday && (
          <motion.div
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            style={{
              position: 'fixed',
              bottom: 0,
              left: 0,
              right: 0,
              padding: '12px 20px',
              paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
              background: 'linear-gradient(to top, rgba(15,15,25,0.98) 0%, rgba(15,15,25,0.9) 80%, transparent 100%)',
              borderTop: '1px solid rgba(255,255,255,0.08)',
              zIndex: 1000,
              '@media (min-width: 769px)': {
                display: 'none', // 桌面端隐藏
              },
            }}
          >
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                // 滚动到签到区域
                document.querySelector('[class*="glass-card-premium"]')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="btn-glow"
              style={{
                width: '100%',
                padding: '16px',
                borderRadius: '16px',
                fontSize: '16px',
                fontWeight: '800',
                letterSpacing: '1px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
                minHeight: '56px', // 最小触摸区域
              }}
            >
              <motion.span
                animate={{ scale: [1, 1.2, 1] }}
                transition={{ duration: 1.5, repeat: Infinity }}
              >✨</motion.span>
              {t('checkin.quickCheckin', '快速签到')}
              <motion.span
                animate={{ opacity: [0.5, 1, 0.5] }}
                transition={{ duration: 1.5, repeat: Infinity }}
                style={{
                  padding: '3px 10px',
                  borderRadius: '20px',
                  background: 'rgba(0,0,0,0.2)',
                  fontSize: '12px',
                }}
              >
                ↓
              </motion.span>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 签到成功浮动提示 */}
      <AnimatePresence>
        {lastPoints > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.8 }}
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            style={{
              position: 'fixed',
              bottom: '100px',
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'linear-gradient(135deg, #00ff88, #00f0ff)',
              color: '#000',
              padding: '14px 28px',
              borderRadius: '30px',
              fontSize: '16px',
              fontWeight: '800',
              boxShadow: '0 8px 30px rgba(0,255,136,0.4), 0 0 60px rgba(0,240,255,0.2)',
              zIndex: 1001,
              letterSpacing: '1px',
            }}
          >
            +{lastPoints} {t('checkin.pointsReward', '积分')}！🎉
          </motion.div>
        )}
      </AnimatePresence>

      {/* ========== 移动端响应式样式注入 ========== */}
      <style>{`
        @media (max-width: 768px) {
          .stats-grid {
            grid-template-columns: repeat(2, 1fr) !important;
          }
          .glass-card-premium[style*="padding: 24px"] {
            padding: 18px !important;
          }
          .glass-card-premium[style*="padding: 20px"] {
            padding: 16px !important;
          }
        }

        @media (max-width: 480px) {
          .stats-grid {
            grid-template-columns: repeat(2, 1fr) !important;
            gap: 8px !important;
          }
          .stat-number {
            font-size: 24px !important;
          }
        }
      `}</style>
    </>
  );
}
