import { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useUserStore } from '../stores/userStore';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { Confetti } from '../components/Confetti';
import { rewardApi, checkInApi } from '../lib/api';
import { showToast } from '../components/Toast';
import { useTranslation } from 'react-i18next';

/* ===== 类型定义 ===== */
interface RewardItem {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  pointsCost: number;
  redeemed: boolean;
  userId: string;
  createdAt: string;
  category?: string;
  isHot?: boolean;
  isVipOnly?: boolean;
  stock?: number;
  maxStock?: number;
}

type CardType = 'normal' | 'hot' | 'vip' | 'soldout';

/* ===== 常量配置 ===== */
const USE_API = true;

// 奖励分类配置（带图标和默认数量）
const CATEGORIES = [
  { key: 'all', label: '全部', icon: '🛒' },
  { key: 'theme', label: '主题', icon: '🎨' },
  { key: 'avatar', label: '装扮', icon: '👔' },
  { key: 'privilege', label: '特权', icon: '⭐' },
  { key: 'limited', label: '限定', icon: '💎' },
];

// 模拟积分历史趋势数据（最近7天）
const MOCK_POINTS_HISTORY = [120, 180, 150, 220, 280, 310, 350];

// VIP特权列表（用于upsell弹窗）
const VIP_BENEFITS = [
  { icon: '🚀', text: '2倍积分获取速率' },
  { icon: '🎁', text: '每月赠送1000积分' },
  { icon: '👑', text: '解锁全部VIP专属奖励' },
  { icon: '✨', text: '兑换优先通道' },
  { icon: '🎨', text: '专属主题与边框' },
];

/* ===== 动画变体 ===== */
const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.06, delayChildren: 0.1 },
  },
};

const cardVariants = {
  hidden: { opacity: 0, y: 24, scale: 0.96 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      delay: i * 0.07,
      duration: 0.45,
      ease: [0.25, 0.46, 0.45, 0.94] as const,
    },
  }),
};

const bannerVariants = {
  hidden: { opacity: 0, scale: 0.92, y: -10 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: 0.5, ease: [0.34, 1.56, 0.64, 1] as const },
  },
  exit: {
    opacity: 0,
    scale: 0.95,
    y: -10,
    transition: { duration: 0.25 },
  },
};

const modalVariants = {
  hidden: { opacity: 0, scale: 0.85 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { duration: 0.3, ease: [0.25, 0.46, 0.45, 0.94] as const },
  },
  exit: {
    opacity: 0,
    scale: 0.9,
    transition: { duration: 0.2 },
  },
};

const flyIconVariants = {
  start: { scale: 1, x: 0, y: 0, opacity: 1 },
  fly: {
    scale: [1, 1.3, 0.6],
    x: window.innerWidth > 768 ? 200 : 120,
    y: -80,
    opacity: 0,
    transition: { duration: 0.8, ease: 'easeIn' as const },
  },
};

/* ===== 辅助函数 ===== */
// 判断卡片类型
function getCardType(reward: RewardItem, userPoints: number): CardType {
  if (reward.redeemed || reward.stock === 0) return 'soldout';
  if (reward.isVipOnly) return 'vip';
  if (reward.isHot) return 'hot';
  return 'normal';
}

// 获取卡片类型对应的样式
function getCardStyle(type: CardType): React.CSSProperties {
  switch (type) {
    case 'hot':
      return {
        border: '1px solid rgba(255, 215, 0, 0.4)',
        boxShadow: '0 0 20px rgba(255, 215, 0, 0.12), inset 0 0 30px rgba(255, 215, 0, 0.03)',
      };
    case 'vip':
      return {
        border: '1px solid transparent',
        backgroundOrigin: 'border-box',
        backgroundClip: 'padding-box, border-box',
        backgroundImage:
          'linear-gradient(var(--bg-card), var(--bg-card)), linear-gradient(135deg, #c084fc, #ffd700)',
        boxShadow: '0 0 25px rgba(192, 132, 252, 0.15), inset 0 0 30px rgba(192, 132, 252, 0.04)',
      };
    case 'soldout':
      return {
        filter: 'grayscale(0.8)',
        opacity: 0.55,
      };
    default:
      return {};
  }
}

/* ===== 迷你趋势图组件 ===== */
function MiniTrendChart({ data }: { data: number[] }) {
  const maxVal = Math.max(...data);
  const minVal = Math.min(...data);
  const range = maxVal - minVal || 1;
  const width = 140;
  const height = 40;
  const padding = 4;

  // 生成 SVG path
  const points = data.map((val, idx) => ({
    x: padding + (idx / (data.length - 1)) * (width - padding * 2),
    y: height - padding - ((val - minVal) / range) * (height - padding * 2),
  }));

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaPath =
    `${linePath} L ${points[points.length - 1].x} ${height - padding} L ${padding} ${height - padding} Z`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block' }}>
      <defs>
        <linearGradient id="trendGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#39ff14" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#39ff14" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {/* 面积填充 */}
      <path d={areaPath} fill="url(#trendGradient)" />
      {/* 线条 */}
      <path d={linePath} fill="none" stroke="#39ff14" strokeWidth="1.8" strokeLinecap="round" />
      {/* 数据点 */}
      {points.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={i === points.length - 1 ? 3 : 1.5}
          fill={i === points.length - 1 ? '#39ff14' : '#39ff14'}
          fillOpacity={i === points.length - 1 ? 1 : 0.5}
        />
      ))}
    </svg>
  );
}

/* ===== 主组件 ===== */
export function RewardsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { currentUser } = useUserStore();

  // 核心状态
  const [rewards, setRewards] = useState<RewardItem[]>([]);
  const [totalPoints, setTotalPoints] = useState(0);
  const [displayPoints, setDisplayPoints] = useState(0); // 用于动画展示的积分
  const [activeCategory, setActiveCategory] = useState('all');
  const [loading, setLoading] = useState(false);

  // UI状态
  const [showConfetti, setShowConfetti] = useState(false);
  const [showVipBanner, setShowVipBanner] = useState(true);
  const [flyingRewardId, setFlyingRewardId] = useState<string | null>(null);

  // Upsell弹窗状态
  const [showUpsellModal, setShowUpsellModal] = useState(false);
  const [upsellTargetReward, setUpsellTargetReward] = useState<RewardItem | null>(null);

  // 添加奖励表单（保留原有功能）
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [cost, setCost] = useState('');

  /* ===== 数据加载 ===== */
  useEffect(() => {
    if (currentUser) {
      loadRewards();
      loadPoints();
    }
  }, []);

  useEffect(() => {
    // 积分变化时触发数字滚动动画
    if (totalPoints > 0 && totalPoints !== displayPoints) {
      const startTime = performance.now();
      const startVal = displayPoints;
      const endVal = totalPoints;
      const duration = 600;

      const animate = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplayPoints(Math.round(startVal + (endVal - startVal) * eased));
        if (progress < 1) requestAnimationFrame(animate);
      };
      requestAnimationFrame(animate);
    }
  }, [totalPoints]);

  const loadRewards = async () => {
    if (!currentUser) return;
    if (USE_API) {
      try {
        const data = await rewardApi.getAll();
        // 为API返回的数据补充模拟字段，增强展示效果
        const enrichedData = data.sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        ).map((item, index) => ({
          ...item,
          description: item.description || `使用${item.pointsCost}积分兑换${item.name}`,
          icon: item.icon || ['🎁', '🏆', '💎', '🎖️', '🌟', '🎪', '🎯', '🔥'][index % 8],
          isHot: item.isHot ?? (index % 5 === 0), // 每5个标记一个热门
          isVipOnly: item.isVipOnly ?? (index % 7 === 0), // 每7个标记VIP专属
          stock: item.stock ?? Math.max(10 - index, 1),
          maxStock: item.maxStock ?? 20,
          category: item.category || ['theme', 'avatar', 'privilege', 'limited'][index % 4],
        }));
        setRewards(enrichedData);
      } catch { /* ignore */ }
    }
  };

  const loadPoints = async () => {
    if (!currentUser || !USE_API) return;
    try {
      const stats = await checkInApi.getStats();
      setTotalPoints(stats.totalPoints);
    } catch { /* ignore */ }
  };

  /* ===== 操作处理 ===== */
  const handleAdd = async () => {
    if (!currentUser || !name.trim() || !cost) return;
    setLoading(true);
    try {
      await rewardApi.create(name.trim(), parseInt(cost));
      setName('');
      setCost('');
      setShowForm(false);
      loadRewards();
    } catch (e: unknown) {
      const err = e as { message?: string };
      showToast({
        type: 'warning',
        title: t('rewards.addFailed', '添加失败'),
        message: err.message || t('rewards.addFailedMsg', '添加失败'),
      });
    }
    setLoading(false);
  };

  const handleRedeem = async (reward: RewardItem) => {
    if (!currentUser) return;

    // 积分不足 → 触发智能 upsell 弹窗
    if (totalPoints < reward.pointsCost) {
      setUpsellTargetReward(reward);
      setShowUpsellModal(true);
      return;
    }

    try {
      // 触发飞入动画
      setFlyingRewardId(reward.id);

      await rewardApi.redeem(reward.id);

      // 延迟更新UI，让动画先播放
      setTimeout(() => {
        loadRewards();
        loadPoints(); // 触发积分减少动画
        setShowConfetti(true);
        setFlyingRewardId(null);
      }, 800);
    } catch (e: unknown) {
      const err = e as { message?: string };
      setFlyingRewardId(null);
      showToast({
        type: 'warning',
        title: t('rewards.redeemFailed', '兑换失败'),
        message: err.message || t('rewards.redeemFailedMsg', '兑换失败'),
      });
    }
  };

  // VIP升级处理
  const handleVipUpgrade = useCallback(() => {
    setShowUpsellModal(false);
    showToast({
      type: 'info',
      title: t('rewards.vipComing', '即将开放'),
      message: t('rewards.vipComingMsg', 'VIP订阅功能正在开发中，敬请期待！'),
    });
  }, []);

  // 去赚积分
  const handleGoEarnPoints = useCallback(() => {
    setShowUpsellModal(false);
    navigate('/checkin');
  }, [navigate]);

  /* ===== 计算属性：分类过滤 + 统计 ===== */
  const filteredRewards = useMemo(() => {
    if (activeCategory === 'all') return rewards;
    return rewards.filter(r => r.category === activeCategory);
  }, [rewards, activeCategory]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: rewards.length };
    rewards.forEach(r => {
      if (r.category) counts[r.category] = (counts[r.category] || 0) + 1;
    });
    return counts;
  }, [rewards]);

  /* ===== 渲染 ===== */
  return (
    <div style={{ padding: '0 0 40px', position: 'relative' }}>
      <Confetti active={showConfetti} onComplete={() => setShowConfetti(false)} />

      {/* ========== 1. 页面头部 Redesign ========== */}
      <motion.div
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        style={{
          background: 'var(--premium-gradient)',
          borderRadius: '20px',
          padding: '28px 24px',
          marginBottom: '24px',
          position: 'relative',
          overflow: 'hidden',
          border: '1px solid rgba(255, 215, 0, 0.2)',
        }}
      >
        {/* 装饰性背景元素 */}
        <div style={{
          position: 'absolute', top: '-30%', right: '-10%',
          width: '160px', height: '160px',
          background: 'radial-gradient(circle, rgba(255,215,0,0.15) 0%, transparent 70%)',
          borderRadius: '50%',
        }} />
        <div style={{
          position: 'absolute', bottom: '-20%', left: '-5%',
          width: '120px', height: '120px',
          background: 'radial-gradient(circle, rgba(192,132,252,0.12) 0%, transparent 70%)',
          borderRadius: '50%',
        }} />

        <div style={{ position: 'relative', zIndex: 1 }}>
          {/* 顶部行：标题 + "获取更多积分"链接 */}
          <div style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
            marginBottom: '16px',
          }}>
            <div>
              <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.65)', marginBottom: '4px', letterSpacing: '0.5px' }}>
                {t('rewards.availablePoints', '可用积分')}
              </div>
              <div className="stat-number" style={{
                fontSize: '48px', fontWeight: '800',
                background: 'linear-gradient(135deg, #fff 0%, #ffd700 50%, #fff 100%)',
                WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
                lineHeight: '1.1', fontFamily: "'Courier New', monospace",
                letterSpacing: '-1px',
              }}>
                <AnimatedNumber value={displayPoints} />
              </div>
            </div>

            {/* 右侧：趋势图 + 获取更多积分 */}
            <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
              <MiniTrendChart data={MOCK_POINTS_HISTORY} />
              <button
                onClick={() => navigate('/checkin')}
                style={{
                  padding: '6px 14px', borderRadius: '20px',
                  background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(8px)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  color: '#fff', fontSize: '12px', fontWeight: '600',
                  cursor: 'pointer', whiteSpace: 'nowrap',
                  transition: 'all 0.2s',
                  display: 'flex', alignItems: 'center', gap: '4px',
                  fontFamily: "'Courier New', monospace",
                }}
                onMouseEnter={e => {
                  (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.25)';
                  (e.currentTarget as HTMLElement).style.transform = 'scale(1.03)';
                }}
                onMouseLeave={e => {
                  (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.15)';
                  (e.currentTarget as HTMLElement).style.transform = '';
                }}
              >
                ⚡ {t('rewards.getMorePoints', '获取更多积分')}
              </button>
            </div>
          </div>

          {/* 底部提示文字 */}
          <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)' }}>
            💡 {t('rewards.pointsTip', '每日签到可获得积分，积分越多可兑换越丰富的奖励！')}
          </div>
        </div>
      </motion.div>

      {/* ========== 2. 分类标签系统（横向滚动胶囊） ========== */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15, duration: 0.4 }}
        style={{
          display: 'flex', gap: '10px', marginBottom: '20px',
          overflowX: 'auto', paddingBottom: '4px',
          scrollbarWidth: 'none', msOverflowStyle: 'none',
          position: 'sticky', top: 0, zIndex: 10,
          paddingTop: '12px',
          background: 'linear-gradient(to bottom, var(--bg-primary) 60%, transparent)',
        }}
      >
        <style>{`div::-webkit-scrollbar { display: none; }`}</style>
        {CATEGORIES.map(cat => {
          const isActive = activeCategory === cat.key;
          const count = categoryCounts[cat.key] || 0;
          return (
            <button
              key={cat.key}
              onClick={() => setActiveCategory(cat.key)}
              style={{
                flexShrink: 0,
                padding: '9px 18px',
                borderRadius: '24px',
                border: isActive
                  ? '1px solid transparent'
                  : '1px solid var(--border-medium)',
                background: isActive
                  ? 'var(--gradient-hero)'
                  : 'var(--bg-glass)',
                color: isActive
                  ? '#000'
                  : 'var(--text-secondary)',
                fontSize: '13px',
                fontWeight: isActive ? '700' : '500',
                cursor: 'pointer',
                fontFamily: "'Courier New', monospace",
                transition: 'all 0.2s',
                display: 'flex', alignItems: 'center', gap: '6px',
                whiteSpace: 'nowrap',
                position: 'relative',
                ...(isActive ? {
                  boxShadow: 'var(--shadow-glow-md)',
                } : {}),
              }}
            >
              <span>{cat.icon}</span>
              <span>{cat.label}</span>
              {/* 数量角标 */}
              <span style={{
                fontSize: '10px',
                fontWeight: '600',
                background: isActive ? 'rgba(0,0,0,0.2)' : 'var(--bg-tertiary)',
                padding: '1px 7px',
                borderRadius: '10px',
                lineHeight: '1.4',
              }}>
                {count}
              </span>
            </button>
          );
        })}
      </motion.div>

      {/* ========== 3. VIP升级横幅（强转化触点） ========== */}
      <AnimatePresence>
        {showVipBanner && (
          <motion.div
            variants={bannerVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            style={{
              background: 'linear-gradient(135deg, rgba(255,215,0,0.12) 0%, rgba(192,132,252,0.08) 100%)',
              borderRadius: '16px',
              padding: '20px 22px',
              marginBottom: '24px',
              border: '1px solid rgba(255, 215, 0, 0.25)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {/* 金色光晕装饰 */}
            <div style={{
              position: 'absolute', top: '-40%', right: '-10%',
              width: '180px', height: '180px',
              background: 'radial-gradient(circle, rgba(255,215,0,0.12) 0%, transparent 70%)',
              borderRadius: '50%',
            }} />

            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: 1 }}>
                {/* 皇冠图标 + 动画 */}
                <motion.div
                  animate={{ rotate: [0, -8, 8, -5, 5, 0], y: [0, -3, 0] }}
                  transition={{ duration: 2, repeat: Infinity, repeatDelay: 3, ease: 'easeInOut' as const }}
                  style={{ fontSize: '36px', filter: 'drop-shadow(0 0 8px rgba(255,215,0,0.5))' }}
                >
                  👑
                </motion.div>

                <div>
                  <div style={{
                    fontSize: '16px', fontWeight: '700', color: 'var(--vip-gold)',
                    fontFamily: "'Courier New', monospace", marginBottom: '3px',
                  }}>
                    {t('rewards.vipTitle', '解锁 VIP 专属奖励')}
                  </div>
                  <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)' }}>
                    {t('rewards.vipDesc', '获得 2倍积分速率 + 专属商品')}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                {/* CTA 按钮 - 发光效果 */}
                <motion.button
                  whileHover={{ scale: 1.05, boxShadow: '0 0 25px rgba(255,215,0,0.4)' }}
                  whileTap={{ scale: 0.97 }}
                  onClick={handleVipUpgrade}
                  className="btn-glow"
                  style={{
                    padding: '10px 22px',
                    borderRadius: '24px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #ffd700, #ffb300)',
                    color: '#000',
                    fontSize: '13px',
                    fontWeight: '800',
                    cursor: 'pointer',
                    fontFamily: "'Courier New', monospace",
                    whiteSpace: 'nowrap',
                    letterSpacing: '0.5px',
                  }}
                >
                  {t('rewards.upgradeNow', '立即升级')} →
                </motion.button>

                {/* 关闭按钮 */}
                <button
                  onClick={() => setShowVipBanner(false)}
                  style={{
                    width: '28px', height: '28px', borderRadius: '50%',
                    border: '1px solid rgba(255,255,255,0.15)',
                    background: 'transparent', color: 'rgba(255,255,255,0.4)',
                    fontSize: '14px', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    transition: 'all 0.2s', flexShrink: 0,
                  }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.1)'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
                >
                  ✕
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ========== 4. 工具栏：添加奖励按钮 + 统计信息 ========== */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        marginBottom: '18px', padding: '0 2px',
      }}>
        <h2 style={{
          fontSize: '18px', fontWeight: '700', margin: 0,
          color: 'var(--text-primary)', fontFamily: "'Courier New', monospace",
        }}>
          🎁 {t('rewards.rewardPool', '奖励池')}
          <span style={{
            fontSize: '13px', fontWeight: '400', color: 'var(--text-muted)', marginLeft: '8px',
          }}>
            ({filteredRewards.length})
          </span>
        </h2>
        <button
          onClick={() => setShowForm(!showForm)}
          style={{
            padding: '8px 18px', borderRadius: '20px',
            border: `1px solid ${showForm ? 'var(--border-medium)' : 'var(--accent-dim)'}`,
            background: showForm ? 'var(--bg-glass)' : 'var(--accent-dim)',
            color: showForm ? 'var(--text-secondary)' : 'var(--matrix-green)',
            fontSize: '13px', fontWeight: '600', cursor: 'pointer',
            fontFamily: "'Courier New', monospace", transition: 'all 0.2s',
          }}
        >
          {showForm ? '✕ 取消' : '✚ 添加奖励'}
        </button>
      </div>

      {/* 添加奖励表单（保留原有功能） */}
      <AnimatePresence>
        {showForm && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25 }}
          >
            <div className="glass-card-premium" style={{ padding: '20px', marginBottom: '18px' }}>
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder={t('rewards.rewardNamePlaceholder', '奖励名称')}
                style={{
                  width: '100%', padding: '12px 16px', borderRadius: '12px',
                  border: '1px solid var(--border-medium)',
                  background: 'var(--bg-input)', color: 'var(--text-primary)',
                  fontSize: '14px', marginBottom: '10px', boxSizing: 'border-box',
                  outline: 'none', fontFamily: "'Courier New', monospace",
                }}
              />
              <input
                type="number"
                value={cost}
                onChange={e => setCost(e.target.value)}
                placeholder={t('rewards.pointsCostPlaceholder', '所需积分')}
                style={{
                  width: '100%', padding: '12px 16px', borderRadius: '12px',
                  border: '1px solid var(--border-medium)',
                  background: 'var(--bg-input)', color: 'var(--text-primary)',
                  fontSize: '14px', marginBottom: '14px', boxSizing: 'border-box',
                  outline: 'none', fontFamily: "'Courier New', monospace",
                }}
              />
              <button
                onClick={handleAdd}
                disabled={loading || !name.trim() || !cost}
                style={{
                  padding: '12px', borderRadius: '12px', border: 'none',
                  background: name.trim() && cost
                    ? 'linear-gradient(135deg, var(--matrix-green), var(--matrix-green-bright))'
                    : 'var(--bg-tertiary)',
                  color: name.trim() && cost ? '#000' : 'var(--text-muted)',
                  fontSize: '14px', fontWeight: '700',
                  cursor: name.trim() && cost ? 'pointer' : 'not-allowed',
                  width: '100%', fontFamily: "'Courier New', monospace",
                  transition: 'all 0.2s',
                  boxShadow: name.trim() && cost ? 'var(--shadow-glow-md)' : 'none',
                }}
              >
                {loading ? '⏳ 添加中...' : '✅ 添加奖励'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ========== 5. 奖励卡片网格 ========== */}
      {filteredRewards.length === 0 ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          style={{
            textAlign: 'center', padding: '80px 20px',
            color: 'var(--text-muted)', fontSize: '14px',
          }}
        >
          <motion.div
            animate={{ y: [0, -8, 0] }}
            transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' as const }}
            style={{ fontSize: '56px', marginBottom: '16px' }}
          >
            🎁
          </motion.div>
          <div style={{ fontSize: '16px', fontWeight: '600', color: 'var(--text-secondary)', marginBottom: '8px' }}>
            {t('rewards.emptyTitle', '暂无奖励')}
          </div>
          <div>{t('rewards.emptyDesc', '添加第一个目标吧')}</div>
        </motion.div>
      ) : (
        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate="visible"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 1fr)',
            gap: '14px',
          }}
        >
          {/* 响应式断点通过媒体查询在style中实现 */}
          <style>{`
            @media (min-width: 640px) {
              .rewards-grid { grid-template-columns: repeat(2, 1fr) !important; }
            }
            @media (min-width: 900px) {
              .rewards-grid { grid-template-columns: repeat(3, 1fr) !important; }
            }
            @media (min-width: 1200px) {
              .rewards-grid { grid-template-columns: repeat(4, 1fr) !important; }
            }
          `}</style>

          {filteredRewards.map((reward, index) => {
            const cardType = getCardType(reward, totalPoints);
            const canAfford = totalPoints >= reward.pointsCost;
            const stockPercent = reward.maxStock ? (reward.stock! / reward.maxStock) * 100 : 75;
            const isFlying = flyingRewardId === reward.id;

            return (
              <motion.div
                key={reward.id}
                custom={index}
                variants={cardVariants}
                layout
                className="glass-card-premium"
                style={{
                  ...getCardStyle(cardType),
                  borderRadius: '16px',
                  padding: '18px 16px',
                  cursor: cardType === 'soldout' ? 'default' : 'pointer',
                  transition: 'transform 0.25s, box-shadow 0.25s',
                  position: 'relative',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  minHeight: '220px',
                }}
                onMouseEnter={e => {
                  if (cardType !== 'soldout') {
                    const el = e.currentTarget as HTMLElement;
                    el.style.transform = 'translateY(-4px)';
                    el.style.boxShadow = cardType === 'hot'
                      ? '0 12px 32px rgba(255,215,0,0.15)'
                      : cardType === 'vip'
                        ? '0 12px 32px rgba(192,132,252,0.18)'
                        : 'var(--shadow-lg)';
                  }
                }}
                onMouseLeave={e => {
                  if (cardType !== 'soldout') {
                    const el = e.currentTarget as HTMLElement;
                    el.style.transform = '';
                    el.style.boxShadow = '';
                  }
                }}
              >
                {/* ---- 卡片类型标签 ---- */}
                {/* HOT标签 */}
                {cardType === 'hot' && (
                  <div style={{
                    position: 'absolute', top: '10px', left: '10px',
                    background: 'linear-gradient(135deg, #ffd700, #ff8c00)',
                    color: '#000', fontSize: '10px', fontWeight: '800',
                    padding: '3px 10px', borderRadius: '8px',
                    fontFamily: "'Courier New', monospace", letterSpacing: '0.5px',
                    zIndex: 2,
                  }}>
                    🔥 HOT
                  </div>
                )}

                {/* VIP Only 徽章 */}
                {cardType === 'vip' && (
                  <div className="vip-badge" style={{
                    position: 'absolute', top: '10px', left: '10px',
                    zIndex: 2,
                  }}>
                    👑 VIP Only
                  </div>
                )}

                {/* SOLD OUT 覆盖层 */}
                {cardType === 'soldout' && (
                  <div className="lock-overlay">
                    <div style={{
                      position: 'absolute', top: '50%', left: '50%',
                      transform: 'translate(-50%, -50%)',
                      textAlign: 'center', zIndex: 3,
                    }}>
                      <div style={{ fontSize: '28px', marginBottom: '6px' }}>🚫</div>
                      <div style={{
                        fontSize: '13px', fontWeight: '700', color: '#fff',
                        background: 'rgba(0,0,0,0.6)', padding: '6px 16px',
                        borderRadius: '12px', backdropFilter: 'blur(8px)',
                      }}>SOLD OUT</div>
                    </div>
                  </div>
                )}

                {/* ---- 图标区域（圆形背景） ---- */}
                <div style={{
                  width: '64px', height: '64px', margin: '0 auto 12px',
                  borderRadius: '50%',
                  background: cardType === 'hot'
                    ? 'linear-gradient(135deg, rgba(255,215,0,0.2), rgba(255,140,0,0.1))'
                    : cardType === 'vip'
                      ? 'linear-gradient(135deg, rgba(192,132,252,0.2), rgba(255,215,0,0.1))'
                      : 'var(--accent-dim)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  border: cardType === 'hot'
                    ? '1px solid rgba(255,215,0,0.3)'
                    : cardType === 'vip'
                      ? '1px solid rgba(192,132,252,0.3)'
                      : '1px solid var(--border-light)',
                  position: 'relative',
                }}>
                  {/* 飞入动画包裹 */}
                  {isFlying ? (
                    <motion.span
                      variants={flyIconVariants}
                      initial="start"
                      animate="fly"
                      style={{ fontSize: '30px', display: 'inline-block' }}
                    >
                      {reward.icon}
                    </motion.span>
                  ) : (
                    <span style={{ fontSize: '28px' }}>{reward.icon}</span>
                  )}
                </div>

                {/* ---- 名称 + 描述 ---- */}
                <div style={{ textAlign: 'center', marginBottom: '12px', flex: 1 }}>
                  <div style={{
                    fontSize: '15px', fontWeight: '700', color: 'var(--text-primary)',
                    marginBottom: '4px', lineHeight: '1.3',
                  }}>
                    {reward.name}
                  </div>
                  <div style={{
                    fontSize: '11px', color: 'var(--text-muted)',
                    lineHeight: '1.4', display: '-webkit-box',
                    WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                  }}>
                    {reward.description}
                  </div>
                </div>

                {/* ---- 库存进度条 ---- */}
                {cardType !== 'soldout' && reward.stock != null && reward.maxStock && (
                  <div style={{ marginBottom: '10px' }}>
                    <div style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      marginBottom: '4px',
                    }}>
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                        库存
                      </span>
                      <span style={{
                        fontSize: '10px', fontWeight: '600',
                        color: stockPercent > 30 ? 'var(--matrix-green)' : 'var(--danger)',
                        fontFamily: "'Courier New', monospace",
                      }}>
                        {reward.stock}/{reward.maxStock}
                      </span>
                    </div>
                    <div style={{
                      height: '4px', borderRadius: '2px',
                      background: 'var(--bg-tertiary)', overflow: 'hidden',
                    }}>
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${stockPercent}%` }}
                        transition={{ duration: 0.6, delay: index * 0.05, ease: 'easeOut' as const }}
                        style={{
                          height: '100%', borderRadius: '2px',
                          background: stockPercent > 30
                            ? 'var(--gradient-success)'
                            : 'linear-gradient(90deg, #ff6b6b, #ff3333)',
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* ---- 所需积分（等宽字体）+ 兑换按钮 ---- */}
                <div style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  paddingTop: '12px', borderTop: '1px solid var(--border-light)',
                  marginTop: 'auto',
                }}>
                  <div style={{
                    fontSize: '20px', fontWeight: '800',
                    color: canAfford && cardType !== 'soldout'
                      ? 'var(--matrix-green)'
                      : 'var(--danger)',
                    fontFamily: "'Courier New', monospace",
                    letterSpacing: '-0.5px',
                  }}>
                    {reward.pointsCost.toLocaleString()}
                    <span style={{ fontSize: '11px', fontWeight: '500', marginLeft: '2px', color: 'var(--text-muted)' }}>
                      积分
                    </span>
                  </div>

                  {cardType === 'soldout' ? (
                    <span style={{
                      fontSize: '11px', padding: '5px 12px', borderRadius: '12px',
                      background: 'var(--bg-tertiary)', color: 'var(--text-muted)',
                      fontWeight: '600',
                    }}>
                      已兑完
                    </span>
                  ) : (
                    <motion.button
                      whileHover={canAfford ? { scale: 1.05 } : {}}
                      whileTap={canAfford ? { scale: 0.96 } : {}}
                      onClick={(e) => { e.stopPropagation(); handleRedeem(reward); }}
                      disabled={!canAfford}
                      className={canAfford ? 'btn-glow' : ''}
                      style={{
                        padding: '7px 16px', borderRadius: '14px', border: 'none',
                        background: canAfford
                          ? 'linear-gradient(135deg, var(--matrix-green), var(--matrix-green-bright))'
                          : 'var(--bg-tertiary)',
                        color: canAfford ? '#000' : 'var(--text-muted)',
                        fontSize: '12px', fontWeight: '700',
                        cursor: canAfford ? 'pointer' : 'not-allowed',
                        fontFamily: "'Courier New', monospace",
                        transition: 'all 0.2s',
                        boxShadow: canAfford ? 'var(--shadow-glow-sm)' : 'none',
                      }}
                    >
                      {canAfford ? t('rewards.redeem', '兑换') : t('rewards.insufficient', '积分不足')}
                    </motion.button>
                  )}
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      )}

      {/* ========== 6. 积分不足智能 Upsell 弹窗 ========== */}
      <AnimatePresence>
        {showUpsellModal && upsellTargetReward && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowUpsellModal(false)}
            style={{
              position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
              background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(12px)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              zIndex: 1000, padding: '20px',
            }}
          >
            <motion.div
              variants={modalVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={e => e.stopPropagation()}
              style={{
                background: 'var(--bg-card)',
                borderRadius: '20px',
                padding: '32px 28px',
                maxWidth: '420px',
                width: '100%',
                border: '1px solid rgba(255, 215, 0, 0.2)',
                boxShadow: '0 20px 60px rgba(0,0,0,0.5), 0 0 40px rgba(255,215,0,0.08)',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              {/* 背景装饰 */}
              <div style={{
                position: 'absolute', top: 0, left: 0, right: 0, height: '4px',
                background: 'var(--premium-gradient)',
              }} />

              {/* 关闭按钮 */}
              <button
                onClick={() => setShowUpsellModal(false)}
                style={{
                  position: 'absolute', top: '14px', right: '14px',
                  width: '28px', height: '28px', borderRadius: '50%',
                  border: '1px solid var(--border-medium)', background: 'transparent',
                  color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                ✕
              </button>

              {/* 头部：积分不足提示 */}
              <div style={{ textAlign: 'center', marginBottom: '24px' }}>
                <motion.div
                  animate={{ scale: [1, 1.1, 1] }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' as const }}
                  style={{ fontSize: '48px', marginBottom: '12px' }}
                >
                  😢
                </motion.div>
                <h3 style={{
                  fontSize: '20px', fontWeight: '700', color: 'var(--text-primary)',
                  marginBottom: '6px', fontFamily: "'Courier New', monospace",
                }}>
                  {t('rewards.upsellTitle', '积分不足？')}
                </h3>
                <p style={{
                  fontSize: '13px', color: 'var(--text-muted)', lineHeight: '1.5',
                }}>
                  {t('rewards.upsellDesc', '升级VIP立即获得1000积分，轻松兑换心仪奖励！')}
                </p>
              </div>

              {/* 目标奖励预览 */}
              <div style={{
                background: 'var(--bg-tertiary)', borderRadius: '12px',
                padding: '14px 18px', marginBottom: '20px',
                display: 'flex', alignItems: 'center', gap: '12px',
                border: '1px solid var(--border-light)',
              }}>
                <div style={{
                  fontSize: '32px', width: '48px', height: '48px',
                  borderRadius: '12px', background: 'var(--accent-dim)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  {upsellTargetReward.icon}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '14px', fontWeight: '600', color: 'var(--text-primary)' }}>
                    {upsellTargetReward.name}
                  </div>
                  <div style={{
                    fontSize: '12px', color: 'var(--danger)', fontFamily: "'Courier New', monospace",
                  }}>
                    需要 {upsellTargetReward.pointsCost.toLocaleString()} 积分 · 你有 {totalPoints.toLocaleString()}
                  </div>
                </div>
              </div>

              {/* VIP 特权列表 */}
              <div style={{ marginBottom: '24px' }}>
                <div style={{
                  fontSize: '12px', fontWeight: '600', color: 'var(--vip-gold)',
                  marginBottom: '10px', fontFamily: "'Courier New', monospace",
                  letterSpacing: '0.5px',
                }}>
                  ⭐ {t('rewards.vipBenefits', 'VIP特权')}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {VIP_BENEFITS.map((benefit, i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.08, duration: 0.3 }}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '10px',
                        fontSize: '13px', color: 'var(--text-secondary)', padding: '4px 0',
                      }}
                    >
                      <span style={{ fontSize: '16px' }}>{benefit.icon}</span>
                      <span>{benefit.text}</span>
                    </motion.div>
                  ))}
                </div>
              </div>

              {/* 双选项按钮组 */}
              <div style={{ display: 'flex', gap: '12px' }}>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={handleGoEarnPoints}
                  style={{
                    flex: 1, padding: '14px', borderRadius: '14px',
                    border: '1px solid var(--border-medium)',
                    background: 'var(--bg-tertiary)',
                    color: 'var(--text-secondary)', fontSize: '14px',
                    fontWeight: '600', cursor: 'pointer',
                    fontFamily: "'Courier New', monospace",
                    transition: 'all 0.2s',
                  }}
                >
                  📝 {t('rewards.goEarn', '去赚积分')}
                </motion.button>
                <motion.button
                  whileHover={{ scale: 1.04, boxShadow: '0 0 30px rgba(255,215,0,0.35)' }}
                  whileTap={{ scale: 0.97 }}
                  onClick={handleVipUpgrade}
                  className="btn-glow"
                  style={{
                    flex: 1.2, padding: '14px', borderRadius: '14px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #ffd700, #ffb300)',
                    color: '#000', fontSize: '14px', fontWeight: '800',
                    cursor: 'pointer', fontFamily: "'Courier New', monospace",
                    transition: 'all 0.2s',
                    boxShadow: '0 0 20px rgba(255,215,0,0.25)',
                  }}
                >
                  👑 {t('rewards.upgradeVip', '升级VIP')}
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 底部安全间距（为移动端底部导航栏留空间） */}
      <div style={{ height: '80px' }} />
    </div>
  );
}
