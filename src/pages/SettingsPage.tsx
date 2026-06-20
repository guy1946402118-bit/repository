import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useUserStore } from '../stores/userStore';
import { exportDataToPDF } from '../lib/pdfExport';
import { getDateLocale } from '../i18n/config';

/* ═══════════════════════════════════════════════════════════════
   主题数据定义 — 每个主题包含完整的预览色板信息
   ═══════════════════════════════════════════════════════════════ */
interface ThemeData {
  id: string;
  label: string;
  /** 5色渐变预览条：展示该主题的核心配色 */
  colorPalette: string[];
  /** 主强调色（用于选中发光） */
  accentColor: string;
  /** 分组标签 */
  group: string;
}

const THEME_GROUPS: Record<string, ThemeData[]> = {
  classic: [
    { id: 'terminal', label: '矩阵终端', colorPalette: ['#0a0a0a', '#1a8d1a', '#39ff14', '#00ff41', '#88ffcc'], accentColor: '#39ff14', group: '经典' },
    { id: 'light', label: 'GitHub暗色', colorPalette: ['#0d1117', '#238636', '#3fb950', '#56d364', '#7ee787'], accentColor: '#3fb950', group: '经典' },
    { id: 'synthwave', label: '赛博霓虹', colorPalette: ['#0a0015', '#9c27b0', '#e040fb', '#ea80fc', '#00f0ff'], accentColor: '#e040fb', group: '经典' },
    { id: 'ocean', label: '深海潜行', colorPalette: ['#000d1a', '#0077cc', '#0099ff', '#33adff', '#66cfff'], accentColor: '#0099ff', group: '经典' },
    { id: 'forest', label: '数字丛林', colorPalette: ['#050f09', '#006633', '#00cc66', '#33dd77', '#80e0a0'], accentColor: '#00cc66', group: '经典' },
    { id: 'fire', label: '火焰引擎', colorPalette: ['#0f0805', '#993300', '#ff6600', '#ff7722', '#ffa040'], accentColor: '#ff6600', group: '经典' },
  ],
  contrast: [
    { id: 'royal', label: '帝王紫黄', colorPalette: ['#0a0410', '#4a0073', '#7209B7', '#FFDA00', '#d4b3ff'], accentColor: '#7209B7', group: '撞色' },
    { id: 'sakura', label: '樱花墨绿', colorPalette: ['#1a1115', '#c43d60', '#FF8FA3', '#1A4D2E', '#FFE4EC'], accentColor: '#FF8FA3', group: '撞色' },
    { id: 'mint', label: '冰薄荷红', colorPalette: ['#001412', '#004d40', '#00F5D4', '#E63946', '#F8FFFF'], accentColor: '#00F5D4', group: '撞色' },
    { id: 'berry', label: '莓果荧光', colorPalette: ['#0f0508', '#800028', '#E30B5C', '#76FF03', '#ffb3cc'], accentColor: '#E30B5C', group: '撞色' },
  ],
  light: [
    { id: 'paper', label: '纸质暖色', colorPalette: ['#f5f0e6', '#8a6028', '#c48838', '#d49a4a', '#f0d0a0'], accentColor: '#c48838', group: '亮色' },
    { id: 'aurora', label: '北极光', colorPalette: ['#050a14', '#06b6d4', '#00d4aa', '#7c3aed', '#f472b6'], accentColor: '#00d4aa', group: '亮色' },
  ],
};

const ALL_THEMES = [...THEME_GROUPS.classic, ...THEME_GROUPS.contrast, ...THEME_GROUPS.light];

interface Reminder {
  id: string;
  category: string;
  label: string;
  icon: string;
  time: string;
  enabled: boolean;
}

/* ═══════════════════════════════════════════════════════════════
   自定义 Toggle 开关组件 — 绿色渐变 + 发光效果
   ═══════════════════════════════════════════════════════════════ */
function GlowToggle({ enabled, onChange }: { enabled: boolean; onChange: () => void }) {
  return (
    <button
      onClick={onChange}
      style={{
        width: '52px',
        height: '28px',
        borderRadius: '14px',
        background: enabled
          ? 'linear-gradient(135deg, #00ff88 0%, #39ff14 100%)'
          : 'var(--bg-tertiary)',
        cursor: 'pointer',
        position: 'relative',
        transition: 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
        border: enabled ? 'none' : '1px solid var(--border-medium)',
        boxShadow: enabled
          ? '0 0 16px rgba(57, 255, 20, 0.45), 0 0 32px rgba(57, 255, 20, 0.15), inset 0 1px 0 rgba(255,255,255,0.2)'
          : 'inset 0 1px 3px rgba(0,0,0,0.3)',
        padding: 0,
        outline: 'none',
      }}
    >
      <div style={{
        position: 'absolute',
        top: '3px',
        left: enabled ? '27px' : '3px',
        width: '22px',
        height: '22px',
        borderRadius: '50%',
        background: enabled ? '#fff' : 'rgba(255,255,255,0.5)',
        transition: 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
        boxShadow: enabled
          ? '0 2px 8px rgba(0,0,0,0.25), 0 0 4px rgba(57,255,20,0.3)'
          : '0 1px 3px rgba(0,0,0,0.3)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '11px',
        color: enabled ? '#00cc44' : 'transparent',
      }}>
        {enabled && '✓'}
      </div>
    </button>
  );
}

/* ═══════════════════════════════════════════════════════════════
   设置页面主组件
   ═══════════════════════════════════════════════════════════════ */
export function SettingsPage() {
  const { t } = useTranslation();
  const { currentUser } = useUserStore();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportFormat, setExportFormat] = useState<'json' | 'csv' | 'pdf'>('json');
  const [exportSuccess, setExportSuccess] = useState(false);
  const [showClearModal, setShowClearModal] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* ── 当前激活主题状态 ── */
  const [activeTheme, setActiveTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('growth-dashboard-theme');
      if (saved && ALL_THEMES.some(th => th.id === saved)) return saved;
    } catch { /* ignore */ }
    return 'terminal';
  });

  /* ── 提醒分类数据 ── */
  const categories = useMemo(() => [
    { key: 'HEALTH', icon: '❤️', label: t('lifeflow.dimensions.health', '健康'), color: '#ff6b8a' },
    { key: 'STUDY', icon: '📚', label: t('lifeflow.dimensions.study', '学习'), color: '#3b82f6' },
    { key: 'WORK', icon: '💼', label: t('lifeflow.dimensions.work', '工作'), color: '#f59e0b' },
    { key: 'DISCIPLINE', icon: '⚡', label: t('lifeflow.dimensions.discipline', '自律'), color: '#a855f7' },
    { key: 'REVIEW', icon: '📝', label: t('lifeflow.dimensions.review', '复盘'), color: '#10b981' },
  ], [t]);

  useEffect(() => {
    loadSettings();
  }, []);

  /* ── 主题切换处理（含闪光动画）── */
  const handleThemeChange = (themeId: string) => {
    // 触发闪光效果
    triggerThemeFlash(themeId);
    setActiveTheme(themeId);

    const el = document.documentElement;
    if (themeId === 'terminal') {
      el.removeAttribute('data-theme');
    } else {
      el.setAttribute('data-theme', themeId);
    }
    try {
      localStorage.setItem('growth-dashboard-theme', themeId);
    } catch { /* ignore */ }
  };

  const triggerThemeFlash = (newTheme: string) => {
    const isLight = newTheme === 'paper';
    const wasLight = activeTheme === 'paper';
    if (isLight !== wasLight) {
      const overlay = document.createElement('div');
      overlay.className = 'theme-transition-overlay';
      overlay.style.background = isLight ? '#f5f0e6' : '#0a0a0a';
      document.body.appendChild(overlay);
      setTimeout(() => overlay.remove(), 400);
    } else {
      const flash = document.createElement('div');
      flash.className = 'theme-switch-flash';
      document.body.appendChild(flash);
      setTimeout(() => flash.remove(), 550);
    }
  };

  /* ── 加载设置数据 ── */
  const loadSettings = () => {
    const mockReminders: Reminder[] = categories.map(cat => ({
      id: cat.key,
      category: cat.key,
      label: cat.label,
      icon: cat.icon,
      time: '09:00',
      enabled: cat.key === 'HEALTH',
    }));
    setReminders(mockReminders);
  };

  const toggleReminder = (id: string) => {
    setReminders(reminders.map(r =>
      r.id === id ? { ...r, enabled: !r.enabled } : r
    ));
  };

  const updateReminderTime = (id: string, time: string) => {
    setReminders(reminders.map(r =>
      r.id === id ? { ...r, time } : r
    ));
  };

  /* ── 导出数据处理 ── */
  const handleExport = async () => {
    if (exportFormat === 'pdf') {
      try {
        await exportDataToPDF({
          title: t('settings.pdfReportTitle'),
          subtitle: `生成于 ${new Date().toLocaleDateString(getDateLocale(), { year: 'numeric', month: 'long', day: 'numeric' })}`,
          sections: [
            {
              heading: t('settings.userInfoHeading'),
              content: [
                { label: t('settings.nameLabel'), value: currentUser?.name || '无' },
                { label: t('settings.roleLabel'), value: currentUser?.role || t('settings.userLabel') },
                { label: t('settings.pointsLabel'), value: String(currentUser?.points || 0) },
              ],
            },
            {
              heading: t('settings.statsHeading'),
              content: [
                { label: t('settings.totalCheckins'), value: '0' },
                { label: t('settings.streakLabel'), value: `0 ${t('settings.daysUnit')}` },
                { label: t('settings.completedGoals'), value: '0 / 0' },
              ],
            },
            {
              heading: t('settings.achievementsHeading'),
              content: [
                { label: t('settings.rankLabel'), value: t('settings.rankValue') },
                { label: t('settings.levelLabel', '等级'), value: `${t('settings.levelPrefix')} ${Math.max(1, Math.floor((currentUser?.points || 0) / 10))}` },
                { label: t('settings.badgesLabel'), value: `0 ${t('settings.countUnit')}` },
              ],
            },
          ],
          footer: t('settings.generatedBy'),
        }, `成长报告-${new Date().toISOString().split('T')[0]}.pdf`);

        setExportSuccess(true);
        setTimeout(() => setExportSuccess(false), 3000);
      } catch {
        alert(t('settings.pdfExportFail'));
      }
      return;
    }

    const data = {
      user: currentUser,
      exportDate: new Date().toISOString(),
      checkIns: [],
      notes: [],
      goals: [],
      badges: [],
    };

    let content: string;
    let filename: string;
    let mimeType: string;

    if (exportFormat === 'json') {
      content = JSON.stringify(data, null, 2);
      filename = `growth-dashboard-export-${new Date().toISOString().split('T')[0]}.json`;
      mimeType = 'application/json';
    } else {
      content = 'date,category,points\n2024-01-01,HEALTH,5\n2024-01-01,STUDY,3';
      filename = `growth-dashboard-export-${new Date().toISOString().split('T')[0]}.csv`;
      mimeType = 'text/csv';
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);

    setExportSuccess(true);
    setTimeout(() => setExportSuccess(false), 3000);
  };

  /* ── 导入处理（含拖放支持）── */
  const handleImport = (file?: File) => {
    const processFile = (f: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          JSON.parse(reader.result as string);
          alert(t('settings.importSuccess'));
        } catch {
          alert(t('settings.importError'));
        }
      };
      reader.readAsText(f);
    };

    if (file) {
      processFile(file);
      return;
    }

    // 回退到文件选择器
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.csv';
    input.onchange = (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) processFile(f);
    };
    input.click();
  };

  /* ── 拖放事件处理 ── */
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };
  const handleDragLeave = () => setIsDragOver(false);
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleImport(file);
  };

  /* ── 清空数据（二次确认模态框）── */
  const handleClearData = () => {
    Object.keys(localStorage).filter(k => k.startsWith('growth-')).forEach(k => localStorage.removeItem(k));
    alert(t('settings.clearSuccess'));
    setShowClearModal(false);
    window.location.reload();
  };

  /* ── 计算存储空间使用情况 ── */
  const storageUsed = useMemo(() => {
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith('growth-')) {
        total += (localStorage.getItem(key)?.length || 0) * 2; // UTF-16 ≈ 2 bytes/char
      }
    }
    return total;
  }, []);

  const storagePercent = Math.min((storageUsed / (5 * 1024 * 1024)) * 100, 100); // 假设5MB限额

  /* ═══════════════════════════════════════════════════════════════
     渲染主题预览卡片
     ═══════════════════════════════════════════════════════════════ */
  const renderThemeCard = (theme: ThemeData, index: number) => {
    const isActive = activeTheme === theme.id;
    return (
      <motion.button
        key={theme.id}
        onClick={() => handleThemeChange(theme.id)}
        initial={{ opacity: 0, y: 15, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ delay: index * 0.04, duration: 0.35, ease: [0.34, 1.56, 0.64, 1] }}
        whileHover={{ y: -5, scale: 1.03, transition: { duration: 0.2 } }}
        whileTap={{ scale: 0.97 }}
        style={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          padding: '14px',
          borderRadius: '14px',
          border: isActive
            ? `2px solid ${theme.accentColor}`
            : '1.5px solid var(--border-light)',
          background: isActive
            ? `linear-gradient(135deg, ${theme.accentColor}08 0%, transparent 100%)`
            : 'var(--bg-card)',
          cursor: 'pointer',
          overflow: 'hidden',
          transition: 'all 0.3s ease',
          boxShadow: isActive
            ? `0 0 24px ${theme.accentColor}35, 0 8px 24px rgba(0,0,0,0.3)`
            : '0 2px 8px rgba(0,0,0,0.15)',
          textAlign: 'left',
          outline: 'none',
        }}
      >
        {/* 配色预览条 — 5色渐变展示 */}
        <div style={{
          display: 'flex',
          borderRadius: '8px',
          overflow: 'hidden',
          height: '28px',
          gap: '2px',
        }}>
          {theme.colorPalette.map((color, i) => (
            <div
              key={i}
              style={{
                flex: 1,
                background: color,
                height: '100%',
                transition: 'transform 0.2s ease',
              }}
            />
          ))}
        </div>

        {/* 主题名称 */}
        <span style={{
          fontSize: '12px',
          fontWeight: isActive ? '700' : '500',
          color: isActive ? theme.accentColor : 'var(--text-secondary)',
          letterSpacing: '0.3px',
          fontFamily: "'IBM Plex Sans', sans-serif",
        }}>
          {theme.label}
        </span>

        {/* 选中角标 */}
        <AnimatePresence>
          {isActive && (
            <motion.div
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              style={{
                position: 'absolute',
                top: '8px',
                right: '8px',
                width: '20px',
                height: '20px',
                borderRadius: '50%',
                background: theme.accentColor,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: `0 0 10px ${theme.accentColor}60`,
              }}
            >
              <span style={{ color: '#000', fontSize: '11px', fontWeight: '900' }}>✓</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 悬停时的顶部高光线 */}
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '1px',
          background: `linear-gradient(90deg, transparent, ${isActive ? theme.accentColor : 'rgba(255,255,255,0.2)'}, transparent)`,
          opacity: isActive ? 1 : 0.5,
        }} />
      </motion.button>
    );
  };

  /* ═══════════════════════════════════════════════════════════════
     分组卡片容器样式生成器
     ═══════════════════════════════════════════════════════════════ */
  const sectionCardStyle = (_iconBg: string): React.CSSProperties => ({
    background: 'linear-gradient(135deg, rgba(255,255,255,0.07) 0%, rgba(255,255,255,0.02) 100%)',
    backdropFilter: 'blur(20px)',
    WebkitBackdropFilter: 'blur(20px)',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    borderRadius: '16px',
    padding: '24px',
    marginBottom: '20px',
    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(255,255,255,0.05)',
    position: 'relative',
    overflow: 'hidden',
  });

  /* ═══════════════════════════════════════════════════════════════
     主渲染
     ═══════════════════════════════════════════════════════════════ */
  return (
    <div style={{ padding: '28px', maxWidth: '960px', margin: '0 auto', fontFamily: "'IBM Plex Sans', -apple-system, sans-serif" }}>

      {/* ═════ 页面头部 Redesign ════ */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.34, 1.56, 0.64, 1] }}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '32px',
          gap: '20px',
          flexWrap: 'wrap',
        }}
      >
        {/* 左侧：图标 + 标题 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{
            width: '52px',
            height: '52px',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, var(--matrix-green) 0%, var(--accent-secondary) 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '24px',
            boxShadow: '0 0 24px rgba(57, 255, 20, 0.3), 0 4px 12px rgba(0,0,0,0.3)',
            flexShrink: 0,
          }}>⚙</div>
          <div>
            <h1 style={{
              fontSize: '28px',
              fontWeight: '800',
              background: 'linear-gradient(135deg, var(--matrix-green) 0%, #00ff88 50%, var(--accent-secondary) 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
              margin: 0,
              lineHeight: 1.2,
              letterSpacing: '-0.5px',
            }}>
              {t('settings.pageTitle', '设置中心')}
            </h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '13px', margin: '4px 0 0', letterSpacing: '0.2px' }}>
              {t('settings.pageSubtitle')}
            </p>
          </div>
        </div>

        {/* 右侧：用户头像小卡片 */}
        {currentUser && (
          <motion.div
            whileHover={{ scale: 1.03 }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '10px 18px',
              borderRadius: '14px',
              background: 'linear-gradient(135deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.02) 100%)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              backdropFilter: 'blur(12px)',
              cursor: 'pointer',
            }}
          >
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              background: currentUser?.avatar
                ? `url(${currentUser.avatar}) center/cover`
                : 'linear-gradient(135deg, #39ff14 0%, #00ff88 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontSize: '15px',
              fontWeight: '700',
              flexShrink: 0,
              boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
            }}>
              {!currentUser?.avatar && (currentUser.name?.charAt(0).toUpperCase() || 'U')}
            </div>
            <div>
              <div style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-primary)' }}>{currentUser.name}</div>
              <div style={{ fontSize: '11px', color: 'var(--matrix-green)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span style={{
                  display: 'inline-block',
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: '#00ff88',
                  boxShadow: '0 0 6px #00ff88',
                }} /> 在线
              </div>
            </div>
          </motion.div>
        )}
      </motion.div>

      {/* ═════ 主题选择器升级 — 预览卡片网格 ════ */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, duration: 0.5 }}
        style={sectionCardStyle('#39ff14')}
      >
        {/* 分组标题行 */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          marginBottom: '18px',
        }}>
          <div style={{
            width: '36px',
            height: '36px',
            borderRadius: '10px',
            background: 'linear-gradient(135deg, #39ff1420 0%, #00ff8815 100%)',
            border: '1px solid #39ff1430',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '17px',
          }}>🎨</div>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)', margin: 0, letterSpacing: '-0.2px' }}>
              {t('settings.themeSection', '主题选择')}
            </h2>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
              选择你喜欢的视觉风格 · 共 {ALL_THEMES.length} 款主题
            </p>
          </div>
        </div>

        {/* 经典主题组 */}
        <div style={{ marginBottom: '16px' }}>
          <div style={{
            fontSize: '10px',
            color: 'var(--text-muted)',
            marginBottom: '10px',
            fontWeight: '600',
            letterSpacing: '1.5px',
            textTransform: 'uppercase',
            paddingLeft: '2px',
          }}>━━ 经典 ━━</div>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
            gap: '10px',
          }}>
            {THEME_GROUPS.classic.map((theme, i) => renderThemeCard(theme, i))}
          </div>
        </div>

        {/* 撞色主题组 */}
        <div style={{ marginBottom: '16px' }}>
          <div style={{
            fontSize: '10px',
            color: 'var(--text-muted)',
            marginBottom: '10px',
            fontWeight: '600',
            letterSpacing: '1.5px',
            textTransform: 'uppercase',
            paddingLeft: '2px',
          }}>━━ 撞色 ━━</div>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
            gap: '10px',
          }}>
            {THEME_GROUPS.contrast.map((theme, i) => renderThemeCard(theme, i + 6))}
          </div>
        </div>

        {/* 亮色主题组 */}
        <div>
          <div style={{
            fontSize: '10px',
            color: 'var(--text-muted)',
            marginBottom: '10px',
            fontWeight: '600',
            letterSpacing: '1.5px',
            textTransform: 'uppercase',
            paddingLeft: '2px',
          }}>━━ 亮色 ━━</div>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
            gap: '10px',
          }}>
            {THEME_GROUPS.light.map((theme, i) => renderThemeCard(theme, i + 10))}
          </div>
        </div>

        <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '14px', opacity: 0.7 }}>
          💡 {t('settings.languageHint', '语言切换请使用侧边栏左下角的语言菜单')}
        </p>
      </motion.section>

      {/* ═════ VIP会员区域（转化触点）═════ */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2, duration: 0.5 }}
        style={{
          ...sectionCardStyle('#ffd700'),
          background: 'linear-gradient(135deg, rgba(255,215,0,0.06) 0%, rgba(192,132,252,0.04) 100%)',
          borderColor: 'rgba(255, 215, 0, 0.15)',
        }}
      >
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '14px',
          marginBottom: '16px',
        }}>
          <div style={{
            width: '40px',
            height: '40px',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, #ffd700 0%, #ff9500 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '20px',
            boxShadow: '0 0 20px rgba(255,215,0,0.3)',
          }}>👑</div>
          <div style={{ flex: 1 }}>
            <h2 style={{ fontSize: '16px', fontWeight: '700', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="gradient-text-gold" style={{ fontSize: '16px' }}>会员状态</span>
              <span className="vip-badge" style={{ fontSize: '9px', padding: '2px 8px' }}>PRO</span>
            </h2>
          </div>
        </div>

        {/* 免费用户：CTA 升级卡片 */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
          padding: '18px',
          borderRadius: '12px',
          background: 'linear-gradient(135deg, rgba(255,215,0,0.08) 0%, rgba(192,132,252,0.05) 100%)',
          border: '1px solid rgba(255, 215, 0, 0.12)',
        }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: '14px', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '4px' }}>
              当前计划：<span style={{ color: 'var(--text-muted)' }}>免费版</span>
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: '1.6' }}>
              解锁全部主题 · 无限数据导出 · 优先客服支持
            </div>
          </div>
          <motion.button
            whileHover={{ scale: 1.05, boxShadow: '0 0 30px rgba(255,215,0,0.4)' }}
            whileTap={{ scale: 0.97 }}
            onClick={() => alert('即将开放会员功能 ✨')}
            style={{
              padding: '10px 22px',
              borderRadius: '10px',
              border: 'none',
              background: 'linear-gradient(135deg, #ffd700 0%, #ff9500 100%)',
              color: '#000',
              fontSize: '13px',
              fontWeight: '800',
              letterSpacing: '0.5px',
              cursor: 'pointer',
              boxShadow: '0 0 20px rgba(255,215,0,0.25)',
              whiteSpace: 'nowrap',
            }}
          >
            ⬆ 升级到 Pro
          </motion.button>
        </div>
      </motion.section>

      {/* ═════ 提醒设置 — 卡片化分组 ═════ */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25, duration: 0.5 }}
        style={sectionCardStyle('#ff6b8a')}
      >
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          marginBottom: '18px',
        }}>
          <div style={{
            width: '36px',
            height: '36px',
            borderRadius: '10px',
            background: 'linear-gradient(135deg, #ff6b6a20 0%, #ff6b6a10 100%)',
            border: '1px solid #ff6b6a30',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '17px',
          }}>🔔</div>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)', margin: 0 }}>{t('settings.reminderSection', '提醒设置')}</h2>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '2px 0 0' }}>{t('settings.reminderDesc')}</p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {reminders.map((reminder, idx) => {
            const cat = categories.find(c => c.key === reminder.category);
            return (
              <motion.div
                key={reminder.id}
                initial={{ opacity: 0, x: -15 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.3 + idx * 0.05, duration: 0.3 }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  background: reminder.enabled ? 'rgba(255,255,255,0.04)' : 'transparent',
                  borderBottom: idx < reminders.length - 1 ? '1px solid var(--border-light)' : 'none',
                  transition: 'background 0.2s ease',
                }}
              >
                {/* 左侧彩色图标 */}
                <div style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '10px',
                  background: `${cat?.color || '#39ff14'}15`,
                  border: `1px solid ${cat?.color || '#39ff14'}25`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '18px',
                  flexShrink: 0,
                }}>{reminder.icon}</div>

                {/* 中间：名称 + 时间选择器 */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '14px', fontWeight: '500', color: 'var(--text-primary)', marginBottom: '4px' }}>
                    {reminder.label}
                  </div>
                  <input
                    type="time"
                    value={reminder.time}
                    onChange={(e) => updateReminderTime(reminder.id, e.target.value)}
                    disabled={!reminder.enabled}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '8px',
                      border: reminder.enabled ? '1px solid var(--border-accent)' : '1px solid var(--border-light)',
                      background: reminder.enabled ? 'var(--bg-input)' : 'var(--bg-tertiary)',
                      color: reminder.enabled ? 'var(--text-primary)' : 'var(--text-muted)',
                      fontSize: '13px',
                      cursor: reminder.enabled ? 'pointer' : 'not-allowed',
                      opacity: reminder.enabled ? 1 : 0.5,
                      outline: 'none',
                      fontFamily: "'JetBrains Mono', monospace",
                      transition: 'all 0.2s ease',
                    }}
                  />
                </div>

                {/* 右侧：Toggle 开关 */}
                <GlowToggle enabled={reminder.enabled} onChange={() => toggleReminder(reminder.id)} />
              </motion.div>
            );
          })}
        </div>
      </motion.section>

      {/* ═════ 数据管理区 — 增强 ═════ */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35, duration: 0.5 }}
        style={sectionCardStyle('#3b82f6')}
      >
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          marginBottom: '18px',
        }}>
          <div style={{
            width: '36px',
            height: '36px',
            borderRadius: '10px',
            background: 'linear-gradient(135deg, #3b82f620 0%, #3b82f610 100%)',
            border: '1px solid #3b82f630',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '17px',
          }}>💾</div>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)', margin: 0 }}>{t('settings.dataSection', '数据管理')}</h2>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '2px 0 0' }}>导出、导入或管理你的数据</p>
          </div>
        </div>

        {/* 导出格式选择 — 图标按钮组 */}
        <div style={{ marginBottom: '16px' }}>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '10px', fontWeight: '500' }}>导出格式</div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {([
              { fmt: 'json' as const, icon: '{ }', label: 'JSON', color: '#f59e0b' },
              { fmt: 'csv' as const, icon: '📊', label: 'CSV', color: '#10b981' },
              { fmt: 'pdf' as const, icon: '📕', label: 'PDF', color: '#ef4444' },
            ]).map(({ fmt, icon, label, color }) => (
              <motion.button
                key={fmt}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => { setExportFormat(fmt); setShowExportModal(true); }}
                style={{
                  flex: 1,
                  minWidth: '90px',
                  padding: '14px',
                  borderRadius: '12px',
                  border: exportFormat === fmt
                    ? `2px solid ${color}`
                    : '1.5px solid var(--border-light)',
                  background: exportFormat === fmt
                    ? `${color}12`
                    : 'var(--bg-card)',
                  color: exportFormat === fmt ? color : 'var(--text-secondary)',
                  fontSize: '13px',
                  fontWeight: exportFormat === fmt ? '700' : '500',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'all 0.2s ease',
                  boxShadow: exportFormat === fmt ? `0 0 16px ${color}25` : 'none',
                  outline: 'none',
                }}
              >
                <span style={{ fontSize: '20px' }}>{icon}</span>
                <span>{label}</span>
              </motion.button>
            ))}
          </div>
        </div>

        {/* 导入拖放区域 */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          style={{
            padding: '28px',
            borderRadius: '14px',
            border: isDragOver
              ? '2px dashed var(--matrix-green)'
              : '2px dashed var(--border-medium)',
            background: isDragOver
              ? 'rgba(57, 255, 20, 0.06)'
              : 'var(--bg-card)',
            textAlign: 'center',
            cursor: 'pointer',
            transition: 'all 0.25s ease',
            marginBottom: '16px',
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.csv"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImport(f);
            }}
          />
          <div style={{ fontSize: '32px', marginBottom: '8px' }}>
            {isDragOver ? '📥' : '📂'}
          </div>
          <div style={{ fontSize: '14px', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '4px' }}>
            {isDragOver ? '释放文件以上传' : '拖放文件到这里'}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            支持 .json 和 .csv 格式 · 或点击选择文件
          </div>
        </div>

        {/* 存储空间使用指示条 */}
        <div style={{ marginBottom: '16px' }}>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '12px',
            color: 'var(--text-muted)',
            marginBottom: '6px',
          }}>
            <span>存储空间使用</span>
            <span>{(storageUsed / 1024).toFixed(1)} KB / 5 MB</span>
          </div>
          <div style={{
            height: '6px',
            borderRadius: '3px',
            background: 'var(--bg-tertiary)',
            overflow: 'hidden',
          }}>
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${storagePercent}%` }}
              transition={{ duration: 1, ease: [0.34, 1.56, 0.64, 1], delay: 0.5 }}
              style={{
                height: '100%',
                borderRadius: '3px',
                background: storagePercent > 80
                  ? 'linear-gradient(90deg, #ff3333, #ff6b6b)'
                  : storagePercent > 50
                    ? 'linear-gradient(90deg, #ffbd2e, #f59e0b)'
                    : 'linear-gradient(90deg, var(--matrix-green), var(--accent-secondary))',
                boxShadow: storagePercent > 80
                  ? '0 0 8px rgba(255,51,51,0.4)'
                  : '0 0 8px rgba(57,255,20,0.3)',
              }}
            />
          </div>
        </div>

        {/* 清空数据 — 危险按钮 */}
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => setShowClearModal(true)}
          style={{
            width: '100%',
            padding: '14px',
            borderRadius: '12px',
            border: '1px solid rgba(255, 51, 51, 0.3)',
            background: 'linear-gradient(135deg, rgba(255,51,51,0.1) 0%, rgba(255,51,51,0.05) 100%)',
            color: '#ff5555',
            fontSize: '14px',
            fontWeight: '600',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            transition: 'all 0.2s ease',
            outline: 'none',
          }}
        >
          🗑️ {t('settings.clearAllBtn', '清空全部数据')}
        </motion.button>
      </motion.section>

      {/* ═════ 关于区域 ═════ */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.45, duration: 0.5 }}
        style={sectionCardStyle('#10b981')}
      >
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          marginBottom: '18px',
        }}>
          <div style={{
            width: '36px',
            height: '36px',
            borderRadius: '10px',
            background: 'linear-gradient(135deg, #10b98120 0%, #10b98110 100%)',
            border: '1px solid #10b98130',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '17px',
          }}>ℹ️</div>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)', margin: 0 }}>{t('settings.aboutSection', '关于')}</h2>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '18px', marginBottom: '16px' }}>
          <div style={{
            width: '64px',
            height: '64px',
            borderRadius: '16px',
            background: 'linear-gradient(135deg, var(--matrix-green) 0%, var(--accent-secondary) 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '32px',
            boxShadow: '0 0 24px rgba(57, 255, 20, 0.2)',
            flexShrink: 0,
          }}>🌱</div>
          <div>
            <div style={{ fontSize: '18px', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '2px' }}>
              {t('settings.appName')}
            </div>
            <div style={{
              fontSize: '12px',
              color: 'var(--text-muted)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '3px 10px',
              borderRadius: '20px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
            }}>
              <span style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                background: '#00ff88',
                boxShadow: '0 0 6px #00ff88',
              }} />
              {t('settings.versionTag')} · v2.0
            </div>
          </div>
        </div>

        <div style={{
          fontSize: '13px',
          color: 'var(--text-secondary)',
          lineHeight: '1.9',
          padding: '14px 16px',
          borderRadius: '10px',
          background: 'var(--bg-card)',
          border: '1px solid var(--border-light)',
        }}>
          {t('settings.aboutLine1')}<br />
          {t('settings.aboutLine2')}
        </div>
      </motion.section>

      {/* ═════ 导出格式选择模态框 ═════ */}
      <AnimatePresence>
        {showExportModal && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowExportModal(false)}
              style={{
                position: 'fixed',
                top: 0, left: 0, right: 0, bottom: 0,
                background: 'rgba(0,0,0,0.7)',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
                zIndex: 1000,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: '420px',
                maxWidth: '90vw',
                background: 'var(--bg-secondary)',
                borderRadius: '20px',
                border: '1px solid var(--border-medium)',
                padding: '28px',
                zIndex: 1001,
                boxShadow: '0 24px 64px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.05)',
              }}
            >
              <h3 style={{ fontSize: '18px', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '8px' }}>
                📤 {t('settings.exportModalTitle')}
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '22px' }}>
                {t('settings.exportModalDesc')}
              </p>

              {/* 格式选择按钮 */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '20px' }}>
                {[
                  { fmt: 'json' as const, icon: '{ }', label: 'JSON 格式', desc: '结构化数据' },
                  { fmt: 'csv' as const, icon: '📊', label: 'CSV 格式', desc: '表格兼容' },
                  { fmt: 'pdf' as const, icon: '📕', label: 'PDF 格式', desc: '报告文档' },
                ].map(({ fmt, icon, label, desc }) => (
                  <button
                    key={fmt}
                    onClick={() => setExportFormat(fmt)}
                    style={{
                      padding: '16px 12px',
                      borderRadius: '14px',
                      border: exportFormat === fmt
                        ? `2px solid ${fmt === 'pdf' ? '#ef4444' : 'var(--matrix-green)'}`
                        : '1.5px solid var(--border-light)',
                      background: exportFormat === fmt
                        ? fmt === 'pdf' ? 'rgba(239,68,68,0.1)' : 'var(--matrix-green-dim)'
                        : 'var(--bg-card)',
                      color: exportFormat === fmt
                        ? fmt === 'pdf' ? '#ef4444' : 'var(--matrix-green)'
                        : 'var(--text-secondary)',
                      fontSize: '13px',
                      fontWeight: exportFormat === fmt ? '700' : '500',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '6px',
                      transition: 'all 0.2s ease',
                      boxShadow: exportFormat === fmt
                        ? `0 0 16px ${(fmt === 'pdf' ? 'rgba(239,68,68,0.2)' : 'rgba(57,255,20,0.2)')}`
                        : 'none',
                      outline: 'none',
                    }}
                  >
                    <span style={{ fontSize: '22px' }}>{icon}</span>
                    <span style={{ fontSize: '12px', fontWeight: '600' }}>{label}</span>
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: '400' }}>{desc}</span>
                  </button>
                ))}
              </div>

              {/* 导出成功提示 */}
              <AnimatePresence>
                {exportSuccess && (
                  <motion.div
                    initial={{ opacity: 0, y: -10, height: 0 }}
                    animate={{ opacity: 1, y: 0, height: 'auto' }}
                    exit={{ opacity: 0, y: -10, height: 0 }}
                    style={{
                      padding: '12px 16px',
                      borderRadius: '10px',
                      background: 'var(--success-dim)',
                      color: 'var(--success)',
                      fontSize: '13px',
                      textAlign: 'center',
                      marginBottom: '16px',
                      fontWeight: '600',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                    }}
                  >
                    ✓ {t('settings.exportSuccess', '导出成功！文件已下载')}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* 操作按钮 */}
              <div style={{ display: 'flex', gap: '12px' }}>
                <button
                  onClick={() => setShowExportModal(false)}
                  style={{
                    flex: 1,
                    padding: '13px',
                    borderRadius: '12px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-secondary)',
                    fontSize: '14px',
                    fontWeight: '500',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    outline: 'none',
                  }}
                >
                  {t('settings.cancelBtn', '取消')}
                </button>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={handleExport}
                  style={{
                    flex: 1.2,
                    padding: '13px',
                    borderRadius: '12px',
                    border: 'none',
                    background: 'linear-gradient(135deg, var(--matrix-green) 0%, var(--accent-secondary) 100%)',
                    color: '#000',
                    fontSize: '14px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    boxShadow: '0 0 20px rgba(57,255,20,0.25)',
                    transition: 'all 0.2s ease',
                    outline: 'none',
                  }}
                >
                  ✓ {t('settings.confirmBtn', '确认导出')}
                </motion.button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ═════ 清空数据确认模态框（美化版）═════ */}
      <AnimatePresence>
        {showClearModal && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowClearModal(false)}
              style={{
                position: 'fixed',
                top: 0, left: 0, right: 0, bottom: 0,
                background: 'rgba(0,0,0,0.75)',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
                zIndex: 1000,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: '380px',
                maxWidth: '90vw',
                background: 'var(--bg-secondary)',
                borderRadius: '20px',
                border: '1px solid rgba(255, 51, 51, 0.25)',
                padding: '28px',
                zIndex: 1001,
                boxShadow: '0 24px 64px rgba(255,51,51,0.15), 0 0 0 1px rgba(255,255,255,0.03)',
                textAlign: 'center',
              }}
            >
              {/* 警告图标 */}
              <div style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, rgba(255,51,51,0.15) 0%, rgba(255,51,51,0.05) 100%)',
                border: '2px solid rgba(255, 51, 51, 0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '30px',
                margin: '0 auto 18px',
              }}>⚠️</div>

              <h3 style={{ fontSize: '18px', fontWeight: '700', color: '#ff5555', marginBottom: '8px' }}>
                确认清空所有数据？
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px', lineHeight: '1.6' }}>
                此操作将永久删除所有本地存储的数据，包括打卡记录、目标、笔记等。<br />
                <strong style={{ color: '#ff6b6b' }}>此操作不可撤销。</strong>
              </p>

              <div style={{ display: 'flex', gap: '12px' }}>
                <button
                  onClick={() => setShowClearModal(false)}
                  style={{
                    flex: 1,
                    padding: '13px',
                    borderRadius: '12px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-secondary)',
                    fontSize: '14px',
                    fontWeight: '500',
                    cursor: 'pointer',
                    outline: 'none',
                  }}
                >
                  取消，保留数据
                </button>
                <motion.button
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={handleClearData}
                  style={{
                    flex: 1,
                    padding: '13px',
                    borderRadius: '12px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #ff3333 0%, #ff6b6b 100%)',
                    color: '#fff',
                    fontSize: '14px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    boxShadow: '0 0 20px rgba(255,51,51,0.3)',
                    outline: 'none',
                  }}
                >
                  确认清空
                </motion.button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
