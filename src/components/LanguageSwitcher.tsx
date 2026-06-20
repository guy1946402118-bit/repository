import { useState, useRef, useEffect, useCallback, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { LOCALES } from '../i18n';
import type { Locale } from '../i18n';

interface LanguageSwitcherProps {
  compact?: boolean;
  className?: string;
}

interface PanelPos {
  left: number;
  top: number;
  /** Dropdown 在 trigger 上方还是下方（用于动画方向） */
  placement: 'up' | 'down';
}

const LANGUAGE_MAP: Record<Locale, { native: string; english: string; flag: string; dir: 'ltr' | 'rtl' }> = {
  zh: { native: '简体中文', english: 'Chinese', flag: '🇨🇳', dir: 'ltr' },
  en: { native: 'English', english: 'English', flag: '🇺🇸', dir: 'ltr' },
  ja: { native: '日本語', english: 'Japanese', flag: '🇯🇵', dir: 'ltr' },
  ko: { native: '한국어', english: 'Korean', flag: '🇰🇷', dir: 'ltr' },
  es: { native: 'Español', english: 'Spanish', flag: '🇪🇸', dir: 'ltr' },
  fr: { native: 'Français', english: 'French', flag: '🇫🇷', dir: 'ltr' },
  ar: { native: 'العربية', english: 'Arabic', flag: '🇸🇦', dir: 'rtl' },
  de: { native: 'Deutsch', english: 'German', flag: '🇩🇪', dir: 'ltr' },
  ru: { native: 'Русский', english: 'Russian', flag: '🇷🇺', dir: 'ltr' },
  pt: { native: 'Português', english: 'Portuguese', flag: '🇵🇹', dir: 'ltr' },
};

const STORAGE_KEY = 'growth-dashboard-lang';
const PANEL_WIDTH = 300;
const PANEL_MAX_HEIGHT = 420;
const PANEL_GAP = 8; // trigger 与 panel 间距
const EXIT_DELAY = 150; // 关闭动画后从 DOM 移除的延迟

/** 事件流日志 — 帮助排查交互问题 */
function logEvent(event: string, data?: Record<string, unknown>) {
  console.debug(`[LanguageSwitcher] ${event}`, data ?? {});
}

export function LanguageSwitcher({ compact = false, className }: LanguageSwitcherProps) {
  const { i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<PanelPos | null>(null);
  const [showPanel, setShowPanel] = useState(false); // 控制 DOM 存在（比 open 晚移除，用于 CSS 过渡）
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentLang = (i18n.language || 'en') as Locale;
  const currentInfo = LANGUAGE_MAP[currentLang] || LANGUAGE_MAP.en;

  /** 根据 trigger 在视口中的位置计算 panel 坐标 */
  const computePos = useCallback((): PanelPos | null => {
    const trigger = triggerRef.current;
    if (!trigger) return null;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // 默认：在 trigger 下方，左对齐 trigger
    let left = rect.left;
    let top = rect.bottom + PANEL_GAP;
    let placement: 'up' | 'down' = 'down';

    // 右侧溢出 → 改为右对齐 trigger
    if (left + PANEL_WIDTH > vw - 8) {
      left = rect.right - PANEL_WIDTH;
    }
    // 左侧溢出
    if (left < 8) left = 8;

    // 下方溢出 → 翻到 trigger 上方
    if (top + PANEL_MAX_HEIGHT > vh - 8) {
      const upTop = rect.top - PANEL_MAX_HEIGHT - PANEL_GAP;
      if (upTop >= 8) {
        top = upTop;
        placement = 'up';
      } else {
        // 两边都放不下 → 限制在视口内
        top = Math.max(8, vh - PANEL_MAX_HEIGHT - 8);
      }
    }

    return { left, top, placement };
  }, []);

  /** 卸载时清理 exit timer */
  useEffect(() => {
    return () => {
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    };
  }, []);

  /** 关闭：setOpen(false) 触发 CSS 过渡 → EXIT_DELAY 后移除 DOM */
  const closeDropdown = useCallback((reason: string) => {
    logEvent('close:start', { reason });
    setOpen(false);  // CSS transition 开始
    if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    exitTimerRef.current = setTimeout(() => {
      setShowPanel(false); // 从 DOM 移除
      setPos(null);
      logEvent('close:end', { reason });
    }, EXIT_DELAY);
  }, []);

  /** 打开：计算位置 → 设置 pos → setShowPanel(true) → setOpen(true) */
  const openDropdown = useCallback(() => {
    const next = computePos();
    if (!next) return;
    setPos(next);
    setShowPanel(true);
    // requestAnimationFrame 确保 DOM 就绪后再触发 CSS 过渡
    requestAnimationFrame(() => {
      setOpen(true);
      logEvent('open:start', { pos: next });
    });
  }, [computePos]);

  const toggleOpen = useCallback(() => {
    if (open) {
      closeDropdown('toggle');
    } else {
      openDropdown();
    }
  }, [open, closeDropdown, openDropdown]);

  /** 滚动 / 视口尺寸变化时重新定位 */
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const next = computePos();
      setPos(next);
      logEvent('reposition', { pos: next });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, computePos]);

  /** 外部点击 / ESC 关闭 */
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      const inPanel = panelRef.current?.contains(target);
      const inTrigger = triggerRef.current?.contains(target);
      logEvent('pointerdown', { inPanel, inTrigger });
      if (!inPanel && !inTrigger) {
        closeDropdown('outside-click');
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        logEvent('keydown:Escape');
        closeDropdown('escape');
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open, closeDropdown]);

  const handleSelect = useCallback((code: Locale) => {
    logEvent('select:click', { from: currentLang, to: code });
    if (code === currentLang) {
      closeDropdown('select-same');
      return;
    }
    try {
      i18n.changeLanguage(code);
      localStorage.setItem(STORAGE_KEY, code);
      logEvent('select:changed', { from: currentLang, to: code, persisted: true });
    } catch (err) {
      logEvent('select:error', { from: currentLang, to: code, err: String(err) });
    }
    closeDropdown('select');
  }, [currentLang, i18n, closeDropdown]);

  const selectedStyle: React.CSSProperties = {
    border: '1.5px solid var(--accent)',
    background: 'var(--accent-dim)',
    boxShadow: '0 0 14px var(--accent-glow)',
  };

  const unselectedStyle: React.CSSProperties = {
    border: '1.5px solid var(--border-light)',
    background: 'var(--bg-glass)',
    boxShadow: 'none',
  };

  /** 动画样式：基于 open 状态的简单 CSS transition */
  const panelAnimStyle: React.CSSProperties = (() => {
    const placement = pos?.placement ?? 'down';
    if (!open) {
      return {
        opacity: 0,
        transform: placement === 'down' ? 'translateY(-6px) scale(0.96)' : 'translateY(6px) scale(0.96)',
        pointerEvents: 'none',
        transition: `opacity 150ms ease, transform 150ms ease`,
      };
    }
    return {
      opacity: 1,
      transform: 'translateY(0) scale(1)',
      pointerEvents: 'auto',
      transition: `opacity 180ms ease, transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1)`,
    };
  })();

  const panelContent = (showPanel && pos) ? (
    <div
      ref={panelRef}
      role="listbox"
      aria-label="Select language"
      aria-activedescendant={`lang-option-${currentLang}`}
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        width: PANEL_WIDTH,
        maxHeight: PANEL_MAX_HEIGHT,
        zIndex: 9999,
        borderRadius: 'var(--radius-lg, 12px)',
        border: '1.5px solid var(--border-light)',
        background: 'var(--bg-card, rgba(15, 20, 15, 0.92))',
        backdropFilter: 'blur(var(--blur-lg, 20px)) saturate(1.2)',
        WebkitBackdropFilter: 'blur(var(--blur-lg, 20px)) saturate(1.2)',
        boxShadow: 'var(--shadow-lg, 0 12px 40px rgba(0,0,0,0.55)), 0 0 0 1px rgba(255,255,255,0.04) inset',
        padding: '12px',
        transformOrigin: pos.placement === 'down' ? 'top left' : 'bottom left',
        overflow: 'hidden',
        ...panelAnimStyle,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '10px',
          paddingBottom: '9px',
          borderBottom: '1px solid var(--border-light)',
          paddingLeft: '4px',
          paddingRight: '4px',
        }}
      >
        <span
          style={{
            fontSize: '10px',
            fontFamily: "'Courier New', monospace",
            fontWeight: '600',
            letterSpacing: '1.2px',
            textTransform: 'uppercase',
            color: 'var(--text-muted)',
          }}
        >
          Language / 语言
        </span>
        <span
          style={{
            fontSize: '9px',
            color: 'var(--text-muted)',
            opacity: 0.6,
            fontFamily: "'Courier New', monospace",
          }}
        >
          {LOCALES.length} locales
        </span>
        {/* ✕ 关闭按钮 */}
        <button
          type="button"
          onClick={() => closeDropdown('close-button')}
          aria-label="Close dropdown"
          style={{
            width: '26px',
            height: '26px',
            borderRadius: '50%',
            border: '1px solid var(--border-light)',
            background: 'transparent',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '13px',
            lineHeight: 1,
            padding: 0,
            flexShrink: 0,
            transition: 'all 0.15s ease',
          }}
          onMouseEnter={(e) => {
            const el = e.currentTarget;
            el.style.borderColor = 'var(--accent)';
            el.style.color = 'var(--accent)';
            el.style.background = 'var(--accent-dim)';
          }}
          onMouseLeave={(e) => {
            const el = e.currentTarget;
            el.style.borderColor = 'var(--border-light)';
            el.style.color = 'var(--text-muted)';
            el.style.background = 'transparent';
          }}
        >
          ✕
        </button>
      </div>

      {/* Language Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '6px',
          maxHeight: PANEL_MAX_HEIGHT - 80,
          overflowY: 'auto',
          paddingRight: '4px',
        }}
        className="lang-switcher-scroll"
      >
        {LOCALES.map((code) => {
          const info = LANGUAGE_MAP[code];
          if (!info) return null;
          const isSelected = code === currentLang;

          return (
            <button
              key={code}
              id={`lang-option-${code}`}
              role="option"
              aria-selected={isSelected}
              onClick={() => handleSelect(code)}
              dir={info.dir}
              lang={code}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 10px',
                borderRadius: 'var(--radius-md, 8px)',
                ...(isSelected ? selectedStyle : unselectedStyle),
                cursor: 'pointer',
                transition: 'transform 0.12s ease, border-color 0.12s ease, background 0.12s ease',
                textAlign: 'left',
                outline: 'none',
                position: 'relative',
                overflow: 'hidden',
                color: 'var(--text-primary)',
              }}
              onMouseEnter={(e) => {
                const el = e.currentTarget;
                if (!isSelected) {
                  el.style.borderColor = 'var(--border-medium)';
                  el.style.background = 'var(--bg-glass-hover, rgba(255,255,255,0.11))';
                }
                el.style.transform = 'translateY(-1px)';
              }}
              onMouseLeave={(e) => {
                const el = e.currentTarget;
                Object.assign(el.style, isSelected ? selectedStyle : unselectedStyle);
                el.style.transform = 'translateY(0)';
              }}
            >
              <span
                style={{
                  fontSize: '18px',
                  lineHeight: 1,
                  flexShrink: 0,
                  width: '22px',
                  textAlign: 'center',
                  filter: isSelected ? 'drop-shadow(0 0 3px var(--accent-glow))' : undefined,
                }}
              >
                {info.flag}
              </span>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1px',
                  minWidth: 0,
                  direction: info.dir,
                }}
              >
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: isSelected ? '650' : '500',
                    color: 'var(--text-primary)',
                    lineHeight: 1.25,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    fontFamily: "'IBM Plex Sans', -apple-system, sans-serif",
                  }}
                >
                  {info.native}
                </span>
                <span
                  style={{
                    fontSize: '9.5px',
                    fontWeight: '400',
                    color: 'var(--text-muted)',
                    lineHeight: 1.2,
                    textTransform: 'capitalize',
                    letterSpacing: '0.02em',
                    fontFamily: "'Courier New', monospace",
                    opacity: isSelected ? 0.85 : 0.6,
                  }}
                >
                  {info.english}
                </span>
              </div>

              {isSelected && (
                <span
                  style={{
                    position: 'absolute',
                    top: '6px',
                    right: '6px',
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    background: 'var(--accent)',
                    boxShadow: '0 0 6px var(--accent-glow)',
                    flexShrink: 0,
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Footer hint */}
      <div
        style={{
          marginTop: '10px',
          paddingTop: '8px',
          borderTop: '1px solid var(--border-light)',
          textAlign: 'center',
        }}
      >
        <span
          style={{
            fontSize: '9px',
            fontFamily: "'Courier New', monospace",
            color: 'var(--text-muted)',
            opacity: 0.45,
            letterSpacing: '0.5px',
          }}
        >
          ESC to close
        </span>
      </div>

      <style>{`
        .lang-switcher-scroll::-webkit-scrollbar { width: 4px; }
        .lang-switcher-scroll::-webkit-scrollbar-track { background: transparent; }
        .lang-switcher-scroll::-webkit-scrollbar-thumb { background: var(--border-medium); border-radius: 4px; }
        .lang-switcher-scroll::-webkit-scrollbar-thumb:hover { background: var(--accent); }
      `}</style>
    </div>
  ) : null;

  return (
    <div className={className} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        ref={triggerRef}
        onClick={toggleOpen}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={`Language: ${currentInfo.native}`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: compact ? '0' : '7px',
          padding: compact ? '7px 8px' : '7px 13px',
          borderRadius: 'var(--radius-md, 8px)',
          border: '1.5px solid var(--border-light)',
          background: 'var(--bg-glass)',
          backdropFilter: 'blur(var(--blur-sm, 8px))',
          WebkitBackdropFilter: 'blur(var(--blur-sm, 8px))',
          cursor: 'pointer',
          color: 'var(--text-primary)',
          fontSize: '13px',
          fontWeight: '500',
          fontFamily: "'IBM Plex Sans', 'JetBrains Mono', -apple-system, sans-serif",
          letterSpacing: '0.01em',
          transition: 'border-color 0.15s ease, background 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease',
          boxShadow: 'var(--shadow-sm, 0 2px 8px rgba(0,0,0,0.35))',
          whiteSpace: 'nowrap',
          outline: 'none',
          ...(open ? {
            borderColor: 'var(--accent)',
            boxShadow: '0 0 12px var(--accent-glow), var(--shadow-sm, 0 2px 8px rgba(0,0,0,0.35))',
            background: 'var(--accent-dim)',
          } : {}),
        }}
        onMouseEnter={(e) => {
          if (!open) {
            const el = e.currentTarget;
            el.style.borderColor = 'var(--border-medium)';
            el.style.background = 'var(--bg-glass-hover, rgba(255,255,255,0.11))';
            el.style.transform = 'translateY(-1px)';
            el.style.boxShadow = 'var(--shadow-md, 0 4px 16px rgba(0,0,0,0.42))';
          }
        }}
        onMouseLeave={(e) => {
          if (!open) {
            const el = e.currentTarget;
            el.style.borderColor = 'var(--border-light)';
            el.style.background = 'var(--bg-glass)';
            el.style.transform = 'translateY(0)';
            el.style.boxShadow = 'var(--shadow-sm, 0 2px 8px rgba(0,0,0,0.35))';
          }
        }}
      >
        <span
          style={{
            fontSize: compact ? '16px' : '15px',
            lineHeight: 1,
            display: 'inline-flex',
            alignItems: 'center',
            filter: open ? 'drop-shadow(0 0 4px var(--accent-glow))' : undefined,
            transition: 'filter 0.15s ease',
          }}
        >
          🌐
        </span>
        {!compact && (
          <span style={{ direction: currentInfo.dir }}>{currentInfo.native}</span>
        )}
        <span
          style={{
            fontSize: '10px',
            opacity: 0.55,
            transition: 'transform 0.25s ease',
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            marginLeft: compact ? '0' : '-2px',
            display: 'inline-flex',
          }}
        >
          ▾
        </span>
      </button>

      {showPanel && typeof document !== 'undefined' && createPortal(panelContent, document.body)}
    </div>
  );
}

export default LanguageSwitcher;
