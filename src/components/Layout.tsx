import { type ReactNode, useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useUserStore } from '../stores/userStore';
import { useNavigate, useLocation } from 'react-router-dom';
import { NotificationCenter, useNotificationCenter } from './NotificationCenter';
import { MatrixRain } from './MatrixRain';
import { LanguageSwitcher } from './LanguageSwitcher';
import { useTranslation } from 'react-i18next';
import { detectLanguageByIP } from '../i18n';

interface LayoutProps {
  children: ReactNode;
  currentUser?: unknown;
}

/* ═══════════════════════════════════════════════════════════════
   导航项类型定义（含 badge 支持）
   ═══════════════════════════════════════════════════════════════ */
type NavItem = {
  path: string;
  label: string;
  icon: string;
  requireLogin?: boolean;
  /** 徽章配置 */
  badge?: {
    type: 'dot' | 'number' | 'new' | 'vip';
    value?: string | number;
  };
};

const PRIVATE_NAV: NavItem[] = [
  { path: '/', label: '首页', icon: '🏠', requireLogin: true },
  { path: '/blog', label: '博客', icon: '📝', requireLogin: false },
  { path: '/training', label: '训练', icon: '🧠', requireLogin: true },
  { path: '/learning', label: '学习方法', icon: '📖', requireLogin: true },
  { path: '/notes', label: '知识库', icon: '📚', requireLogin: true },
  { path: '/checkin', label: '打卡', icon: '✅', requireLogin: true, badge: { type: 'new' } },
  { path: '/focus', label: '专注', icon: '🍅', requireLogin: true },
  { path: '/goals', label: '目标', icon: '🎯', requireLogin: true },
  { path: '/achievements', label: '成就', icon: '🏆', requireLogin: true, badge: { type: 'dot' } },
  { path: '/heatmap', label: '热力图', icon: '📊', requireLogin: true },
  { path: '/lifeflower', label: '生命之花', icon: '🌸', requireLogin: true },
  { path: '/review', label: '复盘', icon: '📊', requireLogin: true },
  { path: '/leaderboard', label: '排行榜', icon: '🥇', requireLogin: true },
  { path: '/skills', label: '技能仓库', icon: '📦', requireLogin: true, badge: { type: 'vip' } },
  { path: '/rewards', label: '奖池', icon: '🎁', requireLogin: true, badge: { type: 'number', value: 3 } },
  { path: '/push', label: '推送', icon: '📨', requireLogin: true, badge: { type: 'dot' } },
  { path: '/settings', label: '设置', icon: '🎛️', requireLogin: true },
];

const ADMIN_NAV: NavItem[] = [
  { path: '/cms', label: '管理', icon: '👑', requireLogin: true },
];

/* ═══════════════════════════════════════════════════════════════
   窗口尺寸 Hook
   ═══════════════════════════════════════════════════════════════ */
function useWindowSize() {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const handle = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    handle();
    window.addEventListener('resize', handle);
    return () => window.removeEventListener('resize', handle);
  }, []);
  return size;
}

/* ═══════════════════════════════════════════════════════════════
   Badge 渲染组件
   ═══════════════════════════════════════════════════════════════ */
function NavBadge({ badge }: { badge?: NavItem['badge'] }) {
  if (!badge) return null;

  switch (badge.type) {
    case 'dot':
      return (
        <span style={{
          width: '7px',
          height: '7px',
          borderRadius: '50%',
          background: '#ff4757',
          boxShadow: '0 0 6px rgba(255,71,87,0.6)',
          flexShrink: 0,
        }} />
      );
    case 'number':
      return (
        <span style={{
          minWidth: '17px',
          height: '17px',
          borderRadius: '9px',
          background: 'linear-gradient(135deg, #ff4757, #ff6b81)',
          color: '#fff',
          fontSize: '10px',
          fontWeight: '700',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 5px',
          flexShrink: 0,
          boxShadow: '0 2px 6px rgba(255,71,87,0.35)',
        }}>
          {badge.value}
        </span>
      );
    case 'new':
      return (
        <span style={{
          padding: '1px 6px',
          borderRadius: '4px',
          background: 'linear-gradient(135deg, #39ff14, #00ff88)',
          color: '#000',
          fontSize: '9px',
          fontWeight: '800',
          letterSpacing: '0.5px',
          textTransform: 'uppercase' as const,
          flexShrink: 0,
          boxShadow: '0 0 8px rgba(57,255,20,0.3)',
        }}>
          NEW
        </span>
      );
    case 'vip':
      return (
        <span style={{
          padding: '1px 6px',
          borderRadius: '4px',
          background: 'linear-gradient(135deg, #ffd700, #ff9500)',
          color: '#000',
          fontSize: '8px',
          fontWeight: '800',
          letterSpacing: '0.5px',
          textTransform: 'uppercase' as const,
          flexShrink: 0,
          boxShadow: '0 0 8px rgba(255,215,0,0.35)',
        }}>
          VIP
        </span>
      );
    default:
      return null;
  }
}

/* ═══════════════════════════════════════════════════════════════
   桌面端侧边栏 — 全面升级版
   ═══════════════════════════════════════════════════════════════ */
function DesktopSidebar({ navItems, onNavigate, collapsed, onToggle }: {
  navItems: NavItem[];
  onNavigate: (path: string) => void;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const { currentUser, logout, isAdmin } = useUserStore();
  const location = useLocation();
  const [showModal, setShowModal] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [avatar, setAvatar] = useState(currentUser?.avatar || '');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const { t } = useTranslation();

  /* ── 导航标签映射 ── */
  const getNavLabel = (path: string): string => {
    const keyMap: Record<string, string> = {
      '/': 'nav.home', '/blog': 'nav.blog', '/blog/posts': 'nav.blogPosts', '/training': 'nav.training',
      '/learning': 'nav.learning', '/notes': 'nav.notes', '/checkin': 'nav.checkin',
      '/focus': 'nav.focus', '/goals': 'nav.goals', '/achievements': 'nav.achievements',
      '/heatmap': 'nav.heatmap', '/lifeflower': 'nav.lifeflower', '/review': 'nav.review',
      '/leaderboard': 'nav.leaderboard', '/skills': 'nav.skills', '/rewards': 'nav.rewards',
      '/push': 'nav.push', '/settings': 'nav.settings', '/cms': 'nav.admin',
    };
    return t(keyMap[path] || 'nav.home');
  };

  /* ── 分组颜色配置 ── */
  const groupColors: Record<string, { active: string; glow: string; indicator: string }> = {
    main:     { active: 'var(--matrix-green)', glow: 'rgba(57,255,20,0.2)', indicator: '#39ff14' },
    growth:  { active: 'var(--success, #00ff88)', glow: 'rgba(0,255,136,0.18)', indicator: '#00ff88' },
    training:{ active: 'var(--matrix-green)', glow: 'rgba(57,255,20,0.2)', indicator: '#39ff14' },
    daily:   { active: 'var(--warning, #ffbd2e)', glow: 'rgba(255,189,46,0.15)', indicator: '#ffbd2e' },
    rewards: { active: 'var(--danger, #ff3366)', glow: 'rgba(255,51,102,0.15)', indicator: '#ff3366' },
    system:  { active: 'var(--color-5, #aaffdd)', glow: 'rgba(170,255,221,0.12)', indicator: '#aaffdd' },
    admin:   { active: 'var(--color-3, #ff6b6b)', glow: 'rgba(255,107,107,0.12)', indicator: '#ff6b6b' },
  };

  const handleLogout = () => { logout(); };

  const saveProfile = async () => {
    try {
      const { userApi } = await import('../lib/api');
      const res = await userApi.updateProfile({ avatar });
      const { useUserStore: store } = await import('../stores/userStore');
      store.getState().updateUser(res.id, res);
      setMsg(t('layout.avatarUpdated')); setTimeout(() => setMsg(''), 2000);
    } catch { setErr(t('layout.updateFailed')); setTimeout(() => setErr(''), 2000); }
  };

  const changePassword = async () => {
    if (!password || password !== confirmPwd) { setErr(t('layout.passwordMismatch', '两次密码不一致')); setTimeout(() => setErr(''), 2000); return; }
    if (password.length < 6) { setErr(t('layout.passwordMinLength', '密码至少6位')); setTimeout(() => setErr(''), 2000); return; }
    try {
      const { userApi } = await import('../lib/api');
      await userApi.updateProfile({ password });
      setMsg(t('layout.passwordChanged')); setPassword(''); setConfirmPwd('');
      setTimeout(() => setMsg(''), 2000);
    } catch { setErr(t('layout.changeFailed')); setTimeout(() => setErr(''), 2000); }
  };

  const sidebarW = collapsed ? '64px' : '260px';

  /* ── 渲染单个导航项（含动画和 badge）── */
  const renderNavItem = (item: NavItem, index: number, groupKey: string) => {
    const isActive = location.pathname === item.path;
    const colors = groupColors[groupKey] || groupColors.main;

    return (
      <motion.div
        key={item.path}
        onClick={() => onNavigate(item.path)}
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: index * 0.03, duration: 0.25 }}
        whileHover={{ x: 4 }}
        whileTap={{ scale: 0.97 }}
        className={`nav-item ${isActive ? 'active' : ''}`}
        title={collapsed ? getNavLabel(item.path) : undefined}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: collapsed ? 0 : '11px',
          padding: collapsed ? '12px 0' : '10px 14px',
          borderRadius: collapsed ? '12px' : '10px',
          color: isActive ? colors.active : 'rgba(255,255,255,0.65)',
          cursor: 'pointer',
          position: 'relative',
          overflow: 'hidden',
          justifyContent: collapsed ? 'center' : 'flex-start',
          marginBottom: '2px',
          transition: 'all 0.2s ease',
          // 左侧指示条
          borderLeft: isActive ? `3px solid ${colors.indicator}` : '3px solid transparent',
          // 背景效果
          background: isActive
            ? `${colors.glow}`
            : 'transparent',
        }}
      >
        {/* 悬停时的左侧滑入指示条 */}
        <div style={{
          position: 'absolute',
          left: 0,
          top: '50%',
          transform: isActive ? 'translateY(-50%) scaleX(1)' : 'translateY(-50%) scaleX(0)',
          width: '3px',
          height: '60%',
          borderRadius: '0 2px 2px 0',
          background: colors.indicator,
          transition: 'transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1)',
          boxShadow: `0 0 8px ${colors.glow}`,
        }} />

        {/* 图标 */}
        <motion.span
          whileHover={{ scale: 1.15, rotate: isActive ? 0 : [-5, 5, 0] }}
          transition={{ duration: 0.25 }}
          style={{
            fontSize: collapsed ? '19px' : '17px',
            lineHeight: 1,
            flexShrink: 0,
            filter: isActive ? `drop-shadow(0 0 4px ${colors.glow})` : 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: collapsed ? '24px' : 'auto',
          }}
        >
          {item.icon}
        </motion.span>

        {/* 文字标签（非折叠时显示） */}
        {!collapsed && (
          <motion.span
            style={{
              fontSize: '13px',
              fontWeight: isActive ? '600' : '400',
              lineHeight: 1,
              fontFamily: "'IBM Plex Sans', sans-serif",
              whiteSpace: 'nowrap',
              textShadow: isActive ? `0 0 10px ${colors.glow}` : 'none',
              flex: 1,
            }}
          >
            {getNavLabel(item.path)}
          </motion.span>
        )}

        {/* Badge */}
        {!collapsed && <NavBadge badge={item.badge} />}
      </motion.div>
    );
  };

  /* 渲染分组标题 */
  const renderGroupLabel = (label: string) => (
    <div style={{
      fontSize: '10px',
      color: 'rgba(255,255,255,0.35)',
      padding: collapsed ? '10px 0 6px' : '12px 16px 6px',
      fontWeight: '600',
      textTransform: 'uppercase' as const,
      letterSpacing: '1.5px',
      fontFamily: "'JetBrains Mono', monospace",
      display: collapsed ? 'none' : 'block',
      textAlign: 'left',
    }}>
      ── {label} ──
    </div>
  );

  return (
    <>
      <motion.aside
        initial={false}
        animate={{ width: sidebarW }}
        transition={{ duration: 0.3, ease: [0.34, 1.56, 0.64, 1] }}
        style={{
          width: sidebarW,
          background: 'linear-gradient(180deg, rgba(10,10,10,0.85) 0%, rgba(8,8,12,0.92) 100%)',
          backdropFilter: 'blur(24px) saturate(1.2)',
          WebkitBackdropFilter: 'blur(24px) saturate(1.2)',
          borderRight: '1px solid rgba(57, 255, 20, 0.08)',
          padding: collapsed ? '24px 8px' : '24px 14px',
          display: 'flex',
          flexDirection: 'column',
          position: 'fixed',
          top: 0,
          left: 0,
          bottom: 0,
          overflowX: 'hidden',
          overflowY: 'visible',
          zIndex: 100,
          boxSizing: 'border-box',
          // 右侧发光边框
          boxShadow: collapsed
            ? '2px 0 16px rgba(57,255,20,0.06)'
            : '2px 0 24px rgba(57,255,20,0.08), inset -1px 0 0 rgba(255,255,255,0.03)',
        }}
      >
        {/* 内嵌样式：导航项交互增强 */}
        <style>{`
          .nav-item:hover {
            background: rgba(57,255,20,0.05) !important;
            backdrop-filter: blur(8px);
          }
          .nav-item.active {
            background: linear-gradient(90deg, rgba(57,255,20,0.08) 0%, transparent 100%) !important;
          }
        `}</style>

        {/* ═══ 品牌区域：Logo + 发光文字 + 版本角标 ════ */}
        <div style={{
          display: 'flex',
          alignItems: collapsed ? 'center' : 'space-between',
          justifyContent: collapsed ? 'center' : 'space-between',
          marginBottom: collapsed ? '20px' : '24px',
          padding: collapsed ? '0 2px' : '0 4px',
          gap: '10px',
        }}>
          {!collapsed && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.4 }}
            >
              {/* Logo 图标 */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '4px' }}>
                <div style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  background: 'linear-gradient(135deg, var(--matrix-green) 0%, var(--accent-secondary) 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '18px',
                  boxShadow: '0 0 20px rgba(57,255,20,0.25), 0 2px 8px rgba(0,0,0,0.3)',
                }}>🌱</div>
                <h1 style={{
                  fontSize: '20px',
                  fontWeight: '800',
                  background: 'linear-gradient(135deg, var(--matrix-green) 0%, #00ff88 40%, #00f0ff 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text',
                  margin: 0,
                  letterSpacing: '1.5px',
                  lineHeight: 1.2,
                  fontFamily: "'IBM Plex Sans', sans-serif",
                  textShadow: '0 0 30px rgba(57,255,20,0.2)',
                }}>
                  {t('layout.systemName', '成长系统')}
                </h1>
              </div>
              {/* 版本号角标 */}
              <div style={{
                display: 'inline-flex',
                alignSelf: 'flex-start',
                padding: '2px 8px',
                borderRadius: '6px',
                background: 'linear-gradient(135deg, rgba(57,255,20,0.12) 0%, rgba(0,240,255,0.08) 100%)',
                border: '1px solid rgba(57,255,20,0.15)',
                fontSize: '9px',
                color: 'var(--matrix-green)',
                fontWeight: '600',
                letterSpacing: '0.8px',
                fontFamily: "'JetBrains Mono', monospace",
              }}>
                v2.0 PRO
              </div>
            </motion.div>
          )}

          {/* 折叠按钮 — 带动画的箭头 */}
          <motion.button
            whileHover={{ scale: 1.08, rotate: collapsed ? 0 : 0 }}
            whileTap={{ scale: 0.92 }}
            onClick={onToggle}
            title={t('layout.toggleSidebar', '折叠侧边栏')}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '10px',
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'rgba(255,255,255,0.04)',
              color: 'rgba(255,255,255,0.5)',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              transition: 'all 0.25s ease',
              flexShrink: 0,
              outline: 'none',
            }}
          >
            <motion.span
              animate={{ rotate: collapsed ? 180 : 0 }}
              transition={{ duration: 0.35, ease: [0.34, 1.56, 0.64, 1] }}
              style={{ display: 'inline-block' }}
            >◀</motion.span>
          </motion.button>
        </div>

        {/* ═══ 导航区域 ════ */}
        <nav style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: '2px',
          paddingTop: '8px',
          overflowY: 'auto',
          overflowX: 'hidden',
          scrollbarWidth: 'thin',
        }}>
          {collapsed ? (
            /* 折叠模式：纯图标网格 */
            navItems.map((item, i) => renderNavItem(item, i, 'main'))
          ) : (
            /* 展开模式：分组导航 */
            <>
              {renderGroupLabel(t('navSections.main'))}
              {navItems.filter(item => ['/', '/blog'].includes(item.path)).map((item, i) => renderNavItem(item, i, 'main'))}

              {renderGroupLabel(t('navSections.growth'))}
              {navItems.filter(item => ['/goals', '/achievements', '/heatmap', '/lifeflower'].includes(item.path)).map((item, i) => renderNavItem(item, i, 'growth'))}

              {renderGroupLabel(t('navSections.training'))}
              {navItems.filter(item => ['/training', '/learning', '/notes'].includes(item.path)).map((item, i) => renderNavItem(item, i, 'training'))}

              {renderGroupLabel(t('navSections.daily'))}
              {navItems.filter(item => ['/checkin', '/review', '/leaderboard'].includes(item.path)).map((item, i) => renderNavItem(item, i, 'daily'))}

              {renderGroupLabel(t('navSections.rewards'))}
              {navItems.filter(item => ['/rewards', '/push'].includes(item.path)).map((item, i) => renderNavItem(item, i, 'rewards'))}

              {renderGroupLabel(t('navSections.system'))}
              {navItems.filter(item => ['/settings'].includes(item.path)).map((item, i) => renderNavItem(item, i, 'system'))}

              {navItems.some(item => item.path === '/cms') && (
                <>
                  {renderGroupLabel(`⚙ ${t('navSections.admin')}`)}
                  {navItems.filter(item => ['/cms'].includes(item.path)).map((item, i) => renderNavItem(item, i, 'admin'))}
                </>
              )}
            </>
          )}
        </nav>

        {/* ═══ 底部用户区：头像圆圈 + 名称 + 在线状态点 ════ */}
        <div style={{
          flexShrink: 0,
          marginTop: 'auto',
          paddingTop: '14px',
          borderTop: '1px solid rgba(57,255,20,0.1)',
          background: 'linear-gradient(180deg, rgba(0,0,0,0.2) 0%, transparent 100%)',
          borderRadius: '14px',
          padding: collapsed ? '12px 6px' : '14px',
          boxSizing: 'border-box',
        }}>
          {currentUser ? (
            <div style={{ display: 'flex', flexDirection: collapsed ? 'column' : 'row', alignItems: 'center', gap: collapsed ? '8px' : '12px' }}>
              {/* 头像圆圈 */}
              <motion.div
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => !collapsed && setShowModal(!showModal)}
                style={{
                  width: collapsed ? '38px' : '42px',
                  height: collapsed ? '38px' : '42px',
                  borderRadius: '50%',
                  background: currentUser?.avatar
                    ? `url(${currentUser.avatar}) center/cover`
                    : 'linear-gradient(135deg, var(--matrix-green) 0%, var(--accent-secondary) 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                  fontSize: collapsed ? '14px' : '16px',
                  fontWeight: 'bold',
                  cursor: collapsed ? 'default' : 'pointer',
                  flexShrink: 0,
                  border: '2px solid rgba(57,255,20,0.25)',
                  boxShadow: '0 0 16px rgba(57,255,20,0.15), inset 0 1px 0 rgba(255,255,255,0.1)',
                  position: 'relative',
                }}
              >
                {!currentUser?.avatar && (currentUser.name?.charAt(0).toUpperCase() || 'U')}
                {/* 在线状态指示点 */}
                <span style={{
                  position: 'absolute',
                  bottom: '-1px',
                  right: '-1px',
                  width: '12px',
                  height: '12px',
                  borderRadius: '50%',
                  background: '#00ff88',
                  border: '2px solid var(--bg-primary, #0a0a0a)',
                  boxShadow: '0 0 8px rgba(0,255,136,0.6)',
                }} />
              </motion.div>

              {!collapsed && (
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: '13px',
                    fontWeight: '600',
                    color: 'var(--text-primary, #fff)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}>{currentUser.name}</div>
                  <div style={{
                    fontSize: '10px',
                    color: isAdmin ? 'var(--matrix-green)' : 'rgba(255,255,255,0.4)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    marginTop: '2px',
                  }}>
                    <span style={{
                      width: '5px',
                      height: '5px',
                      borderRadius: '50%',
                      background: isAdmin ? 'var(--matrix-green)' : '#00ff88',
                      boxShadow: isAdmin ? '0 0 4px var(--matrix-green)' : '0 0 4px #00ff88',
                    }} />
                    {isAdmin ? t('layout.adminBadge') : t('layout.userBadge')}
                  </div>
                </div>
              )}

              {/* 退出按钮 */}
              {collapsed ? (
                <motion.div
                  whileHover={{ scale: 1.15 }}
                  whileTap={{ scale: 0.9 }}
                  title={t('layout.logoutTitle')}
                  onClick={handleLogout}
                  style={{ fontSize: '14px', cursor: 'pointer', opacity: 0.6, padding: '4px' }}
                >🚪</motion.div>
              ) : (
                <motion.button
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={handleLogout}
                  style={{
                    fontSize: '11px',
                    color: '#ff5555',
                    cursor: 'pointer',
                    textAlign: 'center',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid rgba(255,85,85,0.2)',
                    background: 'rgba(255,51,51,0.06)',
                    whiteSpace: 'nowrap',
                    fontFamily: "'IBM Plex Sans', sans-serif",
                    fontWeight: '500',
                    outline: 'none',
                    transition: 'all 0.2s ease',
                  }}
                >
                  {t('layout.logoutBtn')}
                </motion.button>
              )}
            </div>
          ) : (
            /* 未登录状态：登录入口 */
            <motion.div
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => onNavigate('/login')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: collapsed ? 'center' : 'flex-start',
                cursor: 'pointer',
                padding: collapsed ? '10px' : '12px 16px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, rgba(57,255,20,0.1) 0%, rgba(0,255,136,0.06) 100%)',
                border: '1px solid rgba(57,255,20,0.18)',
                gap: '10px',
                width: '100%',
                boxSizing: 'border-box',
              }}
            >
              <div style={{
                width: collapsed ? '30px' : '34px',
                height: collapsed ? '30px' : '34px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, var(--matrix-green) 0%, var(--accent-secondary) 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#000',
                fontSize: collapsed ? '14px' : '15px',
                fontWeight: 'bold',
                flexShrink: 0,
                boxShadow: '0 0 12px rgba(57,255,20,0.25)',
              }}>?</div>
              {!collapsed && (
                <div>
                  <div style={{
                    fontSize: '12px',
                    fontWeight: '600',
                    color: 'var(--text-primary, #fff)',
                    fontFamily: "'IBM Plex Sans', sans-serif",
                  }}>{t('layout.loginLabel', '登录')}</div>
                  <div style={{
                    fontSize: '10px',
                    color: 'rgba(255,255,255,0.4)',
                    fontFamily: "'JetBrains Mono', monospace",
                  }}>{t('layout.startSession', '// 开始会话')}</div>
                </div>
              )}
            </motion.div>
          )}
        </div>

        {/* ═══ 全局语言切换器 ════ */}
        <div style={{
          marginTop: '10px',
          paddingTop: '10px',
          borderTop: '1px solid rgba(57,255,20,0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
          gap: '8px',
        }}>
          {!collapsed && (
            <span style={{
              fontSize: '10px',
              color: 'rgba(255,255,255,0.35)',
              letterSpacing: '0.5px',
              whiteSpace: 'nowrap',
              fontFamily: "'JetBrains Mono', monospace",
            }}>🌐 LANG</span>
          )}
          <LanguageSwitcher compact={collapsed} />
        </div>
      </motion.aside>

      {/* 用户配置弹窗（保持原有功能） */}
      <AnimatePresence>
        {showModal && !collapsed && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowModal(false)}
              style={{
                position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', zIndex: 200,
              }}
            />
            <motion.div
              initial={{ opacity: 0, x: -20, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -20, scale: 0.96 }}
              style={{
                position: 'fixed', top: '60px', left: `${parseInt(sidebarW) + 16}px`,
                width: '380px', maxHeight: '75vh', overflowY: 'auto',
                background: 'linear-gradient(180deg, rgba(15,15,20,0.98) 0%, rgba(10,10,15,0.98) 100%)',
                borderRadius: '16px', border: '1px solid rgba(57,255,20,0.15)', padding: '24px',
                zIndex: 201,
                boxShadow: '0 24px 64px rgba(0,0,0,0.5), 0 0 40px rgba(57,255,20,0.08)',
              }}
            >
              <h3 style={{ color: 'var(--matrix-green)', fontSize: '15px', marginBottom: '18px', fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: '700' }}>
                ⚙ {t("layout.userConfig")}
              </h3>

              <div style={{ marginBottom: '18px' }}>
                <label style={{ fontSize: '12px', color: 'rgba(255,255,255,0.45)', display: 'block', marginBottom: '6px', fontFamily: "'IBM Plex Sans', sans-serif" }}>{t("layout.avatarUrl")}</label>
                <input value={avatar} onChange={e => setAvatar(e.target.value)} placeholder="https://..." style={{
                  width: '100%', padding: '10px 14px', borderRadius: '10px',
                  border: '1px solid rgba(57,255,20,0.2)', background: 'rgba(0,0,0,0.4)',
                  color: 'var(--text-secondary, #e8e8e8)', fontSize: '13px', outline: 'none',
                  boxSizing: 'border-box', fontFamily: "'IBM Plex Sans', sans-serif",
                  transition: 'border-color 0.2s',
                }} onFocus={(e) => (e.target.style.borderColor = 'var(--matrix-green)')}
                onBlur={(e) => (e.target.style.borderColor = 'rgba(57,255,20,0.2)')}
                />
                <button onClick={saveProfile} style={{
                  marginTop: '8px', padding: '8px 18px', borderRadius: '8px',
                  border: '1px solid var(--matrix-green)', background: 'rgba(57,255,20,0.1)',
                  color: 'var(--matrix-green)', fontSize: '12px', cursor: 'pointer',
                  fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: '500',
                }}>{t("common.save")}</button>
              </div>

              <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '16px', marginBottom: '18px' }}>
                <label style={{ fontSize: '12px', color: 'rgba(255,255,255,0.45)', display: 'block', marginBottom: '6px', fontFamily: "'IBM Plex Sans', sans-serif" }}>{t("layout.newPassword")}</label>
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder={t("layout.passwordPlaceholder")} style={{
                  width: '100%', padding: '10px 14px', borderRadius: '10px',
                  border: '1px solid rgba(57,255,20,0.2)', background: 'rgba(0,0,0,0.4)',
                  color: '#e8e8e8', fontSize: '13px', outline: 'none', marginBottom: '8px',
                  boxSizing: 'border-box', fontFamily: "'IBM Plex Sans', sans-serif",
                }} />
                <input type="password" value={confirmPwd} onChange={e => setConfirmPwd(e.target.value)} placeholder={t("layout.confirmPassword")} onKeyDown={e => e.key === 'Enter' && changePassword()} style={{
                  width: '100%', padding: '10px 14px', borderRadius: '10px',
                  border: '1px solid rgba(57,255,20,0.2)', background: 'rgba(0,0,0,0.4)',
                  color: '#e8e8e8', fontSize: '13px', outline: 'none', marginBottom: '8px',
                  boxSizing: 'border-box', fontFamily: "'IBM Plex Sans', sans-serif",
                }} />
                <button onClick={changePassword} style={{
                  padding: '8px 18px', borderRadius: '8px',
                  border: '1px solid var(--matrix-green)', background: 'rgba(57,255,20,0.1)',
                  color: 'var(--matrix-green)', fontSize: '12px', cursor: 'pointer',
                  fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: '500',
                }}>{t("layout.updateBtn")}</button>
              </div>

              {(msg || err) && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  style={{
                    padding: '10px 14px', borderRadius: '8px',
                    background: err ? 'rgba(255,51,51,0.1)' : 'rgba(57,255,20,0.1)',
                    color: err ? '#ff5555' : 'var(--matrix-green)',
                    fontSize: '12px', textAlign: 'center', marginBottom: '12px',
                    fontFamily: "'IBM Plex Sans', sans-serif",
                  }}
                >{err || msg}</motion.div>
              )}

              <button onClick={() => setShowModal(false)} style={{
                width: '100%', padding: '10px', borderRadius: '8px',
                border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)',
                color: 'rgba(255,255,255,0.5)', fontSize: '13px', cursor: 'pointer',
                fontFamily: "'IBM Plex Sans', sans-serif", transition: 'background 0.2s',
              }} onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.08)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.04)')}
              >{t("layout.closeModal")}</button>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════
   平板端顶部导航栏 — 毛玻璃效果升级版
   ═══════════════════════════════════════════════════════════════ */
function TabletHeader({ navItems, onNavigate }: { navItems: NavItem[]; onNavigate: (path: string) => void }) {
  const { currentUser, isAdmin } = useUserStore();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const getNavLabel = (path: string): string => {
    const keyMap: Record<string, string> = {
      '/': 'nav.home', '/blog': 'nav.blog', '/blog/posts': 'nav.blogPosts', '/training': 'nav.training',
      '/learning': 'nav.learning', '/notes': 'nav.notes', '/checkin': 'nav.checkin',
      '/focus': 'nav.focus', '/goals': 'nav.goals', '/achievements': 'nav.achievements',
      '/heatmap': 'nav.heatmap', '/lifeflower': 'nav.lifeflower', '/review': 'nav.review',
      '/leaderboard': 'nav.leaderboard', '/skills': 'nav.skills', '/rewards': 'nav.rewards',
      '/push': 'nav.push', '/settings': 'nav.settings', '/cms': 'nav.admin',
    };
    return t(keyMap[path] || 'nav.home');
  };

  return (
    <motion.div
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.4 }}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '4px',
        padding: '12px 20px',
        overflowX: 'auto',
        background: 'linear-gradient(180deg, rgba(10,10,15,0.95) 0%, rgba(10,10,15,0.9) 100%)',
        backdropFilter: 'blur(20px) saturate(1.3)',
        WebkitBackdropFilter: 'blur(20px) saturate(1.3)',
        borderBottom: '1px solid rgba(57,255,20,0.1)',
        position: 'sticky',
        top: 0,
        zIndex: 50,
        whiteSpace: 'nowrap',
        boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
      }}
    >
      {/* 品牌 Logo */}
      <span style={{
        fontSize: '17px',
        fontWeight: '800',
        background: 'linear-gradient(135deg, var(--matrix-green) 0%, #00ff88 100%)',
        WebkitBackgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        marginRight: '12px',
        flexShrink: 0,
        fontFamily: "'IBM Plex Sans', sans-serif",
        letterSpacing: '0.5px',
      }}>
        🌱 {t("layout.growthLabel")}
      </span>

      {/* 导航项 */}
      {navItems.map((item) => {
        const isActive = location.pathname === item.path;
        return (
          <motion.button
            key={item.path}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => onNavigate(item.path)}
            style={{
              padding: '8px 16px',
              borderRadius: '10px',
              border: 'none',
              background: isActive
                ? 'linear-gradient(135deg, rgba(57,255,20,0.15) 0%, rgba(0,255,136,0.08) 100%)'
                : 'transparent',
              color: isActive ? 'var(--matrix-green)' : 'rgba(255,255,255,0.6)',
              fontSize: '13px',
              fontWeight: isActive ? '600' : '400',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.2s ease',
              fontFamily: "'IBM Plex Sans', sans-serif",
              position: 'relative',
              outline: 'none',
              boxShadow: isActive ? '0 0 12px rgba(57,255,20,0.1)' : 'none',
            }}
          >
            <span style={{ marginRight: '5px' }}>{item.icon}</span>
            {getNavLabel(item.path)}
            <NavBadge badge={item.badge} />
          </motion.button>
        );
      })}
      <div style={{ flex: 1, minWidth: '20px' }} />

      {/* 语言切换 + 用户信息 */}
      <LanguageSwitcher compact />
      {currentUser ? (
        <>
          <motion.span
            whileHover={{ scale: 1.05 }}
            style={{
              fontSize: '12px',
              color: 'rgba(255,255,255,0.6)',
              flexShrink: 0,
              padding: '6px 12px',
              borderRadius: '8px',
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.08)',
              fontFamily: "'IBM Plex Sans', sans-serif",
            }}
          >{currentUser.name}</motion.span>
          {isAdmin && (
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => navigate('/cms')}
              style={{
                padding: '6px 14px', borderRadius: '8px', border: 'none',
                background: 'linear-gradient(135deg, rgba(57,255,20,0.15) 0%, rgba(0,255,136,0.08) 100%)',
                color: 'var(--matrix-green)', fontSize: '12px', cursor: 'pointer',
                flexShrink: 0, fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: '600',
              }}
            >⚙ {t('layout.manageAdmin', '管理')}</motion.button>
          )}
        </>
      ) : (
        /* /blog 页面已有 Hero CTA 登录按钮，导航栏不再重复显示 */
        location.pathname.startsWith('/blog') ? null : (
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => navigate('/login')}
          style={{
            padding: '7px 16px', borderRadius: '8px',
            border: '1px solid rgba(57,255,20,0.25)', background: 'transparent',
            color: 'var(--matrix-green)', fontSize: '12px', cursor: 'pointer',
            flexShrink: 0, fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: '500',
          }}
        >🔑 {t("layout.loginWithIcon")}</motion.button>
        )
      )}
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   移动端底部导航 — 增强版
   ═══════════════════════════════════════════════════════════════ */
function MobileNav({ navItems, currentPath, onNavigate }: {
  navItems: NavItem[]; currentPath: string; onNavigate: (path: string) => void;
}) {
  const { currentUser, isAdmin, logout } = useUserStore();
  const navigate = useNavigate();
  const [showMore, setShowMore] = useState(false);
  const { t } = useTranslation();

  const getNavLabel = (path: string): string => {
    const keyMap: Record<string, string> = {
      '/': 'nav.home', '/blog': 'nav.blog', '/blog/posts': 'nav.blogPosts', '/training': 'nav.training',
      '/learning': 'nav.learning', '/notes': 'nav.notes', '/checkin': 'nav.checkin',
      '/focus': 'nav.focus', '/goals': 'nav.goals', '/achievements': 'nav.achievements',
      '/heatmap': 'nav.heatmap', '/lifeflower': 'nav.lifeflower', '/review': 'nav.review',
      '/leaderboard': 'nav.leaderboard', '/skills': 'nav.skills', '/rewards': 'nav.rewards',
      '/push': 'nav.push', '/settings': 'nav.settings', '/cms': 'nav.admin',
    };
    return t(keyMap[path] || 'nav.home');
  };

  const visible = navItems.slice(0, 5);
  const overflow = navItems.slice(5);
  const hasOverflow = overflow.length > 0 || isAdmin || !!currentUser;

  const handleLogout = () => { logout(); setShowMore(false); };

  return (
    <>
      {/* 底部导航栏 */}
      <motion.nav
        initial={{ y: 80 }}
        animate={{ y: 0 }}
        transition={{ duration: 0.4, delay: 0.1, ease: [0.34, 1.56, 0.64, 1] }}
        style={{
          position: 'fixed', bottom: 0, left: 0, right: 0,
          background: 'linear-gradient(180deg, rgba(10,10,15,0.92) 0%, rgba(10,10,15,0.97) 100%)',
          borderTop: '1px solid rgba(57,255,20,0.12)',
          display: 'flex', justifyContent: 'space-around', alignItems: 'center',
          padding: '8px 6px', zIndex: 100,
          backdropFilter: 'blur(24px) saturate(1.2)',
          WebkitBackdropFilter: 'blur(24px) saturate(1.2)',
          boxShadow: '0 -8px 32px rgba(0,0,0,0.4), 0 -1px 0 rgba(57,255,20,0.1)',
          paddingBottom: 'max(8px, env(safe-area-inset-bottom))',
        }}
      >
        {visible.map((item) => {
          const isActive = currentPath === item.path;
          return (
            <motion.button
              key={item.path}
              whileTap={{ scale: 0.9 }}
              onClick={() => onNavigate(item.path)}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
                padding: '7px 10px', borderRadius: '12px',
                background: isActive
                  ? 'linear-gradient(180deg, rgba(57,255,20,0.12) 0%, rgba(0,255,136,0.06) 100%)'
                  : 'transparent',
                cursor: 'pointer', minWidth: '54px', border: 'none', outline: 'none',
                position: 'relative',
              }}
            >
              <motion.span
                animate={isActive ? { scale: [1, 1.2, 1] } : {}}
                transition={{ duration: 0.3 }}
                style={{ fontSize: '21px', lineHeight: 1 }}
              >{item.icon}</motion.span>
              <span style={{
                fontSize: '10px',
                color: isActive ? 'var(--matrix-green)' : 'rgba(255,255,255,0.45)',
                whiteSpace: 'nowrap', fontFamily: "'IBM Plex Sans', sans-serif",
                fontWeight: isActive ? '600' : '400',
              }}>{getNavLabel(item.path)}</span>
              <NavBadge badge={item.badge} />
            </motion.button>
          );
        })}

        {/* 更多菜单按钮 */}
        {hasOverflow && (
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={() => setShowMore(!showMore)}
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
              padding: '7px 10px', borderRadius: '12px',
              background: showMore
                ? 'linear-gradient(180deg, rgba(57,255,20,0.12) 0%, rgba(0,255,136,0.06) 100%)'
                : 'transparent',
              cursor: 'pointer', minWidth: '54px', border: 'none', outline: 'none',
            }}
          >
            <motion.span
              animate={{ rotate: showMore ? 45 : 0 }}
              transition={{ duration: 0.25 }}
              style={{ fontSize: '21px', lineHeight: 1 }}
            >{showMore ? '✕' : '⋯'}</motion.span>
            <span style={{
              fontSize: '10px',
              color: showMore ? 'var(--matrix-green)' : 'rgba(255,255,255,0.45)',
              fontFamily: "'IBM Plex Sans', sans-serif",
            }}>{t("layout.more")}</span>
          </motion.button>
        )}

        {/* 语言切换器 */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', padding: '7px 10px', cursor: 'pointer', minWidth: '54px' }}>
          <LanguageSwitcher compact />
        </div>

        {/* 登录入口 — /blog 页面已有 Hero CTA，不重复显示 */}
        {!currentUser && !currentPath.startsWith('/blog') && (
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={() => onNavigate('/login')}
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
              padding: '7px 10px', borderRadius: '12px', cursor: 'pointer', minWidth: '54px',
              border: 'none', outline: 'none', background: 'transparent',
            }}
          >
            <span style={{ fontSize: '21px' }}>🔑</span>
            <span style={{ fontSize: '10px', color: 'var(--matrix-green)', fontFamily: "'IBM Plex Sans', sans-serif" }}>
              {t("layout.loginLabel")}
            </span>
          </motion.button>
        )}
      </motion.nav>

      {/* 抽屉式更多菜单 — 从底部弹出，staggered 动画 */}
      <AnimatePresence>
        {showMore && (
          <>
            {/* 遮罩层 */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowMore(false)}
              style={{
                position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)', zIndex: 150,
              }}
            />

            {/* 菜单面板 */}
            <motion.div
              initial={{ y: 120, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 120, opacity: 0 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              style={{
                position: 'fixed', bottom: '76px', left: '12px', right: '12px',
                background: 'linear-gradient(180deg, rgba(15,15,22,0.97) 0%, rgba(10,10,15,0.99) 100%)',
                borderRadius: '18px', border: '1px solid rgba(57,255,20,0.12)',
                padding: '14px', zIndex: 151,
                display: 'flex', flexDirection: 'column', gap: '4px',
                boxShadow: '0 -12px 48px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.03)',
                paddingBottom: 'max(14px, env(safe-area-inset-bottom))',
                maxHeight: '60vh',
                overflowY: 'auto',
              }}
            >
              {overflow.map((item, idx) => {
                const isActive = currentPath === item.path;
                return (
                  <motion.button
                    key={item.path}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.04, duration: 0.25 }}
                    onClick={() => { onNavigate(item.path); setShowMore(false); }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '12px',
                      padding: '14px 16px', borderRadius: '12px',
                      background: isActive
                        ? 'linear-gradient(135deg, rgba(57,255,20,0.1) 0%, transparent 100%)'
                        : 'transparent',
                      color: isActive ? 'var(--matrix-green)' : 'rgba(255,255,255,0.75)',
                      cursor: 'pointer', fontSize: '14px',
                      fontFamily: "'IBM Plex Sans', sans-serif",
                      fontWeight: isActive ? '600' : '400',
                      border: 'none', outline: 'none', textAlign: 'left',
                      width: '100%',
                      boxSizing: 'border-box',
                    }}
                  >
                    <span style={{ fontSize: '19px', flexShrink: 0 }}>{item.icon}</span>
                    <span style={{ flex: 1 }}>{getNavLabel(item.path)}</span>
                    <NavBadge badge={item.badge} />
                    {isActive && (
                      <span style={{ color: 'var(--matrix-green)', fontSize: '11px' }}>●</span>
                    )}
                  </motion.button>
                );
              })}

              {/* 管理员入口 */}
              {isAdmin && (
                <motion.button
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: overflow.length * 0.04, duration: 0.25 }}
                  onClick={() => { navigate('/cms'); setShowMore(false); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '12px',
                    padding: '14px 16px', borderRadius: '12px',
                    background: currentPath === '/cms'
                      ? 'linear-gradient(135deg, rgba(192,132,252,0.12) 0%, transparent 100%)'
                      : 'transparent',
                    color: currentPath === '/cms' ? '#c084fc' : 'rgba(192,132,252,0.8)',
                    cursor: 'pointer', fontSize: '14px',
                    fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: '500',
                    border: 'none', outline: 'none', textAlign: 'left',
                    borderTop: '1px solid rgba(255,255,255,0.06)', marginTop: '4px', paddingTop: '16px',
                    width: '100%', boxSizing: 'border-box',
                  }}
                ><span style={{ fontSize: '19px' }}>⚙️</span><span>{t("layout.systemManage")}</span></motion.button>
              )}

              {/* 退出登录 */}
              {currentUser && (
                <motion.button
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: (overflow.length + (isAdmin ? 1 : 0)) * 0.04, duration: 0.25 }}
                  onClick={handleLogout}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '12px',
                    padding: '14px 16px', borderRadius: '12px',
                    background: 'rgba(255,51,51,0.06)',
                    color: '#ff5555', cursor: 'pointer', fontSize: '14px',
                    fontFamily: "'IBM Plex Sans', sans-serif",
                    border: 'none', outline: 'none', textAlign: 'left',
                    borderTop: '1px solid rgba(255,51,51,0.1)', marginTop: '4px', paddingTop: '16px',
                    width: '100%', boxSizing: 'border-box',
                  }}
                ><span style={{ fontSize: '19px' }}>🚪</span><span>{t('layout.logoutBtn', '退出')}</span></motion.button>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════
   主布局组件
   ═══════════════════════════════════════════════════════════════ */
export function Layout({ children, currentUser: propUser }: LayoutProps) {
  const { currentUser: storeUser, isAdmin } = useUserStore();
  const currentUser = propUser ?? storeUser;
  const navigate = useNavigate();
  const location = useLocation();
  const { width } = useWindowSize();
  const [collapsed, setCollapsed] = useState(() => {
    const saved = localStorage.getItem('sidebar_collapsed');
    return saved === 'true';
  });

  const nc = useNotificationCenter();

  const handleToggle = useCallback(() => {
    setCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('sidebar_collapsed', String(next));
      return next;
    });
  }, []);

  const isMobile = width < 640;
  const isTablet = width >= 640 && width < 1024;
  const isDesktop = width >= 1024;

  const isLoggedIn = !!currentUser;

  let allNavs: NavItem[];
  if (isLoggedIn) {
    allNavs = [...PRIVATE_NAV, ...(isAdmin ? ADMIN_NAV : [])];
  } else {
    allNavs = [
      { path: '/blog', label: '博客', icon: '📝', requireLogin: false },
      { path: '/blog/posts', label: '文章列表', icon: '📋', requireLogin: false },
    ];
  }

  const visibleNavs = allNavs.filter(item => {
    if (item.requireLogin && !currentUser) return false;
    return true;
  });

  const sidebarW = collapsed ? 64 : 260;

  // IP地理位置自动检测语言
  const { i18n } = useTranslation();
  useEffect(() => {
    let cancelled = false;
    detectLanguageByIP().then(detectedLang => {
      if (cancelled || !detectedLang) return;
      if (detectedLang !== i18n.language) {
        console.log(`[i18n] IP地理位置检测: ${i18n.language} → ${detectedLang}`);
        i18n.changeLanguage(detectedLang);
        localStorage.setItem('growth-dashboard-lang', detectedLang);
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  return (
    <div style={{ minHeight: '100vh', width: '100%', overflowX: 'hidden', boxSizing: 'border-box', position: 'relative' }}>
      <MatrixRain intensity={0.4} />
      {/* 全局光晕背景层 */}
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, pointerEvents: 'none', zIndex: 0, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', top: '-10%', left: '-5%', width: '50vw', height: '50vh', borderRadius: '50%', background: 'radial-gradient(circle, rgba(57,255,20,0.05) 0%, transparent 70%)', filter: 'blur(60px)', animation: 'ambientFloat1 20s ease-in-out infinite' }} />
        <div style={{ position: 'absolute', top: '20%', right: '-10%', width: '45vw', height: '55vh', borderRadius: '50%', background: 'radial-gradient(circle, rgba(0,240,255,0.04) 0%, transparent 70%)', filter: 'blur(70px)', animation: 'ambientFloat2 25s ease-in-out infinite' }} />
        <div style={{ position: 'absolute', bottom: '-15%', left: '30%', width: '55vw', height: '40vh', borderRadius: '50%', background: 'radial-gradient(circle, rgba(170,0,255,0.03) 0%, transparent 70%)', filter: 'blur(80px)', animation: 'ambientFloat3 22s ease-in-out infinite' }} />
      </div>

      {isDesktop && <DesktopSidebar navItems={visibleNavs} onNavigate={(p) => navigate(p)} onToggle={handleToggle} collapsed={collapsed} />}
      {isTablet && <TabletHeader navItems={visibleNavs} onNavigate={(p) => navigate(p)} />}

      <main style={{
        marginLeft: isDesktop ? `${sidebarW}px` : '0',
        padding: isDesktop ? '28px 32px' : isTablet ? '16px 16px' : '16px',
        paddingBottom: isMobile ? '80px' : '28px',
        paddingTop: isTablet ? '16px' : '28px',
        minHeight: '100vh',
        background: 'transparent',
        boxSizing: 'border-box',
        transition: 'margin-left 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
        overflow: 'auto',
      }}>
        <div className="page-enter" style={{ maxWidth: '1400px', margin: isDesktop ? '0' : '0 auto', width: '100%', boxSizing: 'border-box', position: 'relative' }}>
          {currentUser && (
            <div style={{ position: 'absolute', top: 0, right: 0, zIndex: 40, display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              <NotificationCenter {...nc} />
            </div>
          )}
          {children}
        </div>
      </main>

      {isMobile && <MobileNav navItems={visibleNavs} currentPath={location.pathname} onNavigate={(p) => navigate(p)} />}
    </div>
  );
}
