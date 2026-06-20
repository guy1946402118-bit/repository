import { useState, useEffect } from 'react';

const THEME_CLASSICS = [
  { id: 'terminal', label: '矩阵终端', preview: '#39ff14', accentStyle: { background: '#39ff14' } },
  { id: 'light', label: 'GitHub暗色', preview: '#3fb950', accentStyle: { background: '#3fb950' } },
  { id: 'synthwave', label: '赛博霓虹', preview: '#e040fb', accentStyle: { background: '#e040fb' } },
  { id: 'ocean', label: '深海潜行', preview: '#0099ff', accentStyle: { background: '#0099ff' } },
  { id: 'forest', label: '数字丛林', preview: '#00cc66', accentStyle: { background: '#00cc66' } },
  { id: 'fire', label: '火焰引擎', preview: '#ff6600', accentStyle: { background: '#ff6600' } },
];

const THEME_CONTRASTS = [
  { id: 'royal', label: '帝王紫黄', preview: '#7209B7', accentStyle: { background: 'linear-gradient(135deg, #7209B7, #FFDA00)' } },
  { id: 'sakura', label: '樱花墨绿', preview: '#FF8FA3', accentStyle: { background: 'linear-gradient(135deg, #FF8FA3, #1A4D2E)' } },
  { id: 'mint', label: '冰薄荷红', preview: '#00F5D4', accentStyle: { background: 'linear-gradient(135deg, #00F5D4, #E63946)' } },
  { id: 'berry', label: '莓果荧光', preview: '#E30B5C', accentStyle: { background: 'linear-gradient(135deg, #E30B5C, #76FF03)' } },
];

const THEME_LIGHT = [
  { id: 'paper', label: '纸质暖色', preview: '#c48838', accentStyle: { background: 'linear-gradient(135deg, #f5f0e6, #c48838)' } },
  { id: 'aurora', label: '北极光', preview: '#00d4aa', accentStyle: { background: 'linear-gradient(135deg, #00d4aa, #7c3aed)' } },
];

const ALL_THEMES = [...THEME_CLASSICS, ...THEME_CONTRASTS, ...THEME_LIGHT];

export function ThemeSwitcher() {
  const [active, setActive] = useState(() => {
    try {
      const saved = localStorage.getItem('growth-dashboard-theme');
      if (saved && ALL_THEMES.some(t => t.id === saved)) return saved;
    } catch { /* ignore */ }
    return 'terminal';
  });

  useEffect(() => {
    const el = document.documentElement;
    if (active === 'terminal') {
      el.removeAttribute('data-theme');
    } else {
      el.setAttribute('data-theme', active);
    }
    try {
      localStorage.setItem('growth-dashboard-theme', active);
    } catch { /* ignore */ }
  }, [active]);

  const handleThemeChange = (themeId: string) => {
    // 触发主题切换闪光效果
    triggerThemeFlash(themeId);
    setActive(themeId);
  };

  // 主题切换闪光动画
  const triggerThemeFlash = (newTheme: string) => {
    const isLight = newTheme === 'paper';
    const wasLight = active === 'paper';
    const crossMode = isLight !== wasLight;

    if (crossMode) {
      // 暗色↔亮色 切换：全屏遮罩过渡
      const overlay = document.createElement('div');
      overlay.className = 'theme-transition-overlay';
      overlay.style.background = isLight ? '#f5f0e6' : '#0a0a0a';
      document.body.appendChild(overlay);
      setTimeout(() => overlay.remove(), 400);
    } else {
      // 同类型主题切换：闪光效果
      const flash = document.createElement('div');
      flash.className = 'theme-switch-flash';
      document.body.appendChild(flash);
      setTimeout(() => flash.remove(), 550);
    }
  };

  const renderGroup = (themes: typeof THEME_CLASSICS, label: string) => (
    <div key={label} style={{ marginBottom: '8px' }}>
      <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginBottom: '6px', fontFamily: "'Courier New', monospace", fontWeight: '600', letterSpacing: '1px', textTransform: 'uppercase' }}>
        {label}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
        {themes.map(theme => (
          <button key={theme.id} onClick={() => handleThemeChange(theme.id)}
            style={{
              display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 10px', borderRadius: '8px',
              border: active === theme.id ? '1.5px solid var(--accent)' : '1.5px solid var(--border-light)',
              background: active === theme.id ? 'var(--accent-dim)' : 'var(--bg-glass)',
              cursor: 'pointer', transition: 'all var(--transition-fast)',
              boxShadow: active === theme.id ? '0 0 14px var(--accent-glow)' : 'none',
            }}>
            <span style={{
              width: '14px', height: '14px', borderRadius: '4px',
              border: active === theme.id ? '2px solid var(--text-primary)' : '1px solid rgba(255,255,255,0.3)',
              ...theme.accentStyle, flexShrink: 0,
            }} />
            <span style={{
              fontSize: '11px', fontWeight: active === theme.id ? '600' : '400',
              color: active === theme.id ? 'var(--text-primary)' : 'var(--text-secondary)',
              fontFamily: "'Courier New', monospace", whiteSpace: 'nowrap',
            }}>{theme.label}</span>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div style={{ padding: '14px 0' }}>
      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '10px', fontFamily: "'Courier New', monospace", fontWeight: '600', letterSpacing: '1px' }}>
        主题选择
      </div>
      {renderGroup(THEME_CLASSICS, '经典')}
      {renderGroup(THEME_CONTRASTS, '撞色')}
      {renderGroup(THEME_LIGHT, '亮色')}
    </div>
  );
}