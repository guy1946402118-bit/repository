import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { useUserStore } from '../stores/userStore';
import { useTranslation } from 'react-i18next';

const matrixChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%^&*()_+-=[]{}|;:,.<>?';

/* ─── 粒子类型 ─── */
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
}

/* ─── 特色卡片数据 ─── */
const featureCards = [
  { icon: '📊', key: 'featureData', defaultLabel: 'Data Tracking', defaultDesc: 'Track every metric that matters' },
  { icon: '🏆', key: 'featureAchievement', defaultLabel: 'Achievement System', defaultDesc: 'Unlock badges & level up' },
  { icon: '🌍', key: 'featureCommunity', defaultLabel: 'Global Community', defaultDesc: 'Connect with growth hackers worldwide' },
];

/* ─── staggered reveal 动画变体 ─── */
const staggerContainer = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04, delayChildren: 0.05 } },
};
const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.25, 0.46, 0.45, 0.94] as const } },
};

export function LoginPage() {
  const [mode, setMode] = useState<'user-login' | 'user-register'>('user-login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [typingText, setTypingText] = useState('');
  const [showTerminal, setShowTerminal] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  /* 注册模式服务条款勾选 */
  const [agreeTerms, setAgreeTerms] = useState(false);
  /* 鼠标位置追踪 */
  const mousePos = useRef({ x: -1000, y: -1000 });
  /* 粒子数组 */
  const particlesRef = useRef<Particle[]>([]);
  /* Canvas 引用 */
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /* 光晕动画相位 */
  const glowPhaseRef = useRef(0);
  const animationFrameRef = useRef<number>(0);

  const { userLogin, userRegister, currentUser } = useUserStore();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const bootTexts = useMemo(() => [
    t('login.boot1', 'Loading kernel modules...'),
    t('login.boot2', '[OK] Memory check: 16384 MB'),
    t('login.boot3', '[OK] Network interface eth0'),
    t('login.boot4', '[OK] Establishing secure connection...'),
    t('login.boot5', 'Initializing Growth Dashboard v1.0...'),
    t('login.boot6', 'System ready.'),
  ], [t]);

  useEffect(() => {
    if (currentUser) {
      navigate('/', { replace: true });
    }
  }, []);

  useEffect(() => {
    console.log('[LoginPage] 🎬 终端启动动画开始', { bootTextCount: bootTexts.length });
    let index = 0;
    /* 重置状态确保动画从头开始 */
    setTypingText('');
    setShowTerminal(false);
    const interval = setInterval(() => {
      if (index < bootTexts.length) {
        setTypingText(prev => prev + '\n' + bootTexts[index]);
        index++;
      } else {
        clearInterval(interval);
        console.log('[LoginPage] 🎬 打字完成，300ms后显示表单');
        setTimeout(() => {
          setShowTerminal(true);
          console.log('[LoginPage] ✅ 表单已显示');
        }, 300);
      }
    }, 180); /* 从120ms放缓到180ms，让用户能看清打字过程 */
    return () => clearInterval(interval);
  }, [bootTexts]);

  /* ═══════════════════════════════════════════
     增强版 Canvas 渲染引擎
     包含：Matrix 雨 + 鼠标交互粒子 + 渐变光晕 + 网格地面
  ═══════════════════════════════════════════ */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = window.innerWidth;
    let h = window.innerHeight;

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w;
      canvas.height = h;
    };
    resize();

    /* ── Matrix Rain 数据 ── */
    const fontSize = 14;
    const columns = Math.floor(w / 20);
    const drops: number[] = new Array(columns).fill(1);

    /* ── 鼠标移动事件 ── */
    const handleMouseMove = (e: MouseEvent) => {
      mousePos.current = { x: e.clientX, y: e.clientY };
      if (Math.random() > 0.6) {
        const p: Particle = {
          x: e.clientX + (Math.random() - 0.5) * 20,
          y: e.clientY + (Math.random() - 0.5) * 20,
          vx: (Math.random() - 0.5) * 2,
          vy: (Math.random() - 0.5) * 2 - 1,
          size: Math.random() * 3 + 1,
          alpha: 1,
          life: 0,
          maxLife: 40 + Math.random() * 30,
        };
        particlesRef.current.push(p);
        if (particlesRef.current.length > 80) {
          particlesRef.current.shift();
        }
      }
    };

    const handleMouseLeave = () => {
      mousePos.current = { x: -1000, y: -1000 };
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseleave', handleMouseLeave);

    /* ── 主渲染循环 ── */
    const render = () => {
      ctx.fillStyle = 'rgba(10, 10, 10, 0.08)';
      ctx.fillRect(0, 0, w, h);

      /* ── 1. Matrix 数字雨（保留原有逻辑） ── */
      ctx.font = `${fontSize}px Courier New`;
      for (let i = 0; i < drops.length; i++) {
        const char = matrixChars[Math.floor(Math.random() * matrixChars.length)];
        const x = i * 20;
        const y = drops[i] * 20;
        const headAlpha = drops[i] * 20 < 100 ? 1 : Math.random() * 0.4 + 0.3;
        ctx.fillStyle = `rgba(57, 255, 20, ${headAlpha})`;
        ctx.fillText(char, x, y);
        if (y > h && Math.random() > 0.975) drops[i] = 0;
        drops[i]++;
      }

      /* ── 2. 动态渐变光晕层（呼吸效果） ── */
      glowPhaseRef.current += 0.008;
      const breath = Math.sin(glowPhaseRef.current) * 0.35 + 0.65;
      const gx = w * 0.5 + Math.cos(glowPhaseRef.current * 0.7) * w * 0.15;
      const gy = h * 0.35 + Math.sin(glowPhaseRef.current * 0.5) * h * 0.1;
      const grd = ctx.createRadialGradient(gx, gy, 0, gx, gy, h * 0.6);
      grd.addColorStop(0, `rgba(57, 255, 20, ${0.06 * breath})`);
      grd.addColorStop(0.4, `rgba(0, 180, 80, ${0.03 * breath})`);
      grd.addColorStop(1, 'transparent');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, w, h);

      const gx2 = w * 0.65 + Math.cos(glowPhaseRef.current * 0.4 + 2) * w * 0.2;
      const gy2 = h * 0.55;
      const grd2 = ctx.createRadialGradient(gx2, gy2, 0, gx2, gy2, h * 0.4);
      grd2.addColorStop(0, `rgba(0, 200, 120, ${0.04 * breath})`);
      grd2.addColorStop(1, 'transparent');
      ctx.fillStyle = grd2;
      ctx.fillRect(0, 0, w, h);

      /* ── 3. 鼠标交互粒子 ── */
      const mx = mousePos.current.x;
      const my = mousePos.current.y;
      for (let i = particlesRef.current.length - 1; i >= 0; i--) {
        const p = particlesRef.current[i];
        const dx = p.x - mx;
        const dy = p.y - my;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 120 && dist > 0) {
          const force = (120 - dist) / 120;
          p.vx += (dx / dist) * force * 0.4;
          p.vy += (dy / dist) * force * 0.4;
        }
        p.vx *= 0.96;
        p.vy *= 0.96;
        p.x += p.vx;
        p.y += p.vy;
        p.life++;

        const progress = p.life / p.maxLife;
        p.alpha = 1 - progress;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - progress * 0.5), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(57, 255, 20, ${p.alpha * 0.8})`;
        ctx.fill();

        if (p.life >= p.maxLife) {
          particlesRef.current.splice(i, 1);
        }
      }

      /* ── 4. 底部透视网格地面 ── */
      const gridY = h * 0.78;
      const horizonY = h * 0.55;
      ctx.strokeStyle = 'rgba(57, 255, 20, 0.07)';
      ctx.lineWidth = 0.8;

      for (let i = 0; i < 18; i++) {
        const ratio = i / 17;
        const y = horizonY + (gridY - horizonY) * (ratio * ratio);
        const alpha = 0.04 + ratio * 0.08;
        ctx.strokeStyle = `rgba(57, 255, 20, ${alpha})`;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const vanishX = w * 0.5;
      const lineCount = 28;
      for (let i = 0; i <= lineCount; i++) {
        const sx = (i / lineCount) * w;
        const alpha = Math.abs(i / lineCount - 0.5) * 2 * 0.07 + 0.02;
        ctx.strokeStyle = `rgba(57, 255, 20, ${alpha})`;
        ctx.beginPath();
        ctx.moveTo(vanishX, horizonY);
        ctx.lineTo(sx, gridY);
        ctx.stroke();
      }

      animationFrameRef.current = requestAnimationFrame(render);
    };

    animationFrameRef.current = requestAnimationFrame(render);

    const handleResize = () => { resize(); };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animationFrameRef.current);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, []);

  /* 密码显示/隐藏切换 */
  const togglePassword = useCallback(() => {
    setShowPassword(prev => !prev);
  }, []);

  const handleSubmit = async () => {
    /* ── 前置校验日志 ── */
    console.log('[LoginPage] 🔵 提交按钮被点击', {
      mode,
      username: username.trim(),
      hasPassword: !!password,
      email: email || '(空)',
      phone: phone || '(空)',
      timestamp: new Date().toISOString(),
    });

    if (!username.trim()) {
      console.warn('[LoginPage] ⚠️ 校验失败: 用户名为空');
      return;
    }
    if (mode === 'user-register' && !password) {
      console.warn('[LoginPage] ⚠️ 校验失败: 注册模式密码为空');
      return;
    }

    setError('');
    setLoading(true);

    const requestStartTime = Date.now();
    console.log(`[LoginPage] 🟢 开始${mode === 'user-register' ? '注册' : '登录'}请求...`, { startTime: requestStartTime });

    try {
      if (mode === 'user-register') {
        console.log('[LoginPage] 📤 调用 userRegister()', { username: username.trim(), passwordLength: password.length, email, phone });
        await userRegister(username.trim(), password, email, phone);
        console.log('[LoginPage] ✅ userRegister() 成功', { elapsed: `${Date.now() - requestStartTime}ms` });
      } else {
        console.log('[LoginPage] 📤 调用 userLogin()', { username: username.trim(), passwordLength: password.length });
        await userLogin(username.trim(), password);
        console.log('[LoginPage] ✅ userLogin() 成功', { elapsed: `${Date.now() - requestStartTime}ms` });
      }
      console.log('[LoginPage] 🏠 准备跳转到首页 /');
      window.location.href = '/';
    } catch (e: unknown) {
      const elapsed = Date.now() - requestStartTime;
      const err = e as { message?: string; code?: string; status?: number };
      console.error(`[LoginPage] ❌ ${mode === 'user-register' ? '注册' : '登录'}请求失败`, {
        errorMessage: err.message,
        errorCode: err.code,
        httpStatus: err.status,
        elapsed: `${elapsed}ms`,
        possiblyTimeout: elapsed > 10000,
        rawError: e,
      });
      setError(err.message || t('login.errorFallback', 'Error'));
    } finally {
      setLoading(false);
      console.log(`[LoginPage] 🔄 loading状态已重置, 总耗时: ${Date.now() - requestStartTime}ms`);
    }
  };

  /* ════════════════════════════════════════════════
     渲染 — 完全重设计的 UI 层
     品牌HERO → 分隔线 → Tab → 表单 → CTA → 辅助 → 社交 → 特色 → 页脚
  ════════════════════════════════════════════════ */

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'flex-start', /* 改为顶部对齐，避免内容过长时居中裁剪 */
      justifyContent: 'center',
      paddingTop: 'clamp(16px, 4vh, 40px)', /* 顶部留白替代垂直居中 */
      paddingBottom: 'clamp(16px, 4vh, 40px)',
      paddingInline: 'clamp(12px, 3vw, 24px)',
      background: 'var(--bg-primary)',
      fontFamily: "'Courier New', Courier, monospace",
      position: 'relative',
      /* 不限制溢出，让内容自然展示 */
    }}>
      {/* Matrix Rain + 粒子 + 光晕 + 网格 Canvas */}
      <canvas ref={canvasRef} style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 1,
      }} />

      {/* 全局 CSS 动画定义 */}
      <style>{`
        @keyframes blink { 0%, 50% { opacity: 1; } 51%, 100% { opacity: 0; } }
        @keyframes scanline { 0% { transform: translateY(-100%); } 100% { transform: translateY(200%); } }
        @keyframes flicker { 0%, 100% { opacity: 0.97; } 50% { opacity: 1; } }
        @keyframes borderGlowPulse {
          0%, 100% { border-color: rgba(57, 255, 20, 0.15); box-shadow:
            0 0 30px rgba(57,255,20,0.06),
            0 0 60px rgba(57,255,20,0.03),
            0 8px 32px rgba(0,0,0,0.5),
            inset 0 1px 0 rgba(255,255,255,0.03); }
          50% { border-color: rgba(57, 255, 20, 0.35); box-shadow:
            0 0 40px rgba(57,255,20,0.12),
            0 0 80px rgba(57,255,20,0.06),
            0 8px 32px rgba(0,0,0,0.5),
            inset 0 1px 0 rgba(255,255,255,0.1); }
        }
        @keyframes iconPulseGlow {
          0%, 100% { filter: drop-shadow(0 0 12px rgba(57,255,20,0.6)) drop-shadow(0 0 30px rgba(57,255,20,0.25)); transform: scale(1) rotate(0deg); }
          50% { filter: drop-shadow(0 0 24px rgba(57,255,20,0.9)) drop-shadow(0 0 50px rgba(57,255,20,0.4)); transform: scale(1.05) rotate(3deg); }
        }
        @keyframes socialProofBorder {
          0%, 100% { border-color: rgba(57, 255, 20, 0.15); box-shadow: 0 0 8px rgba(57,255,20,0.05); }
          50% { border-color: rgba(57, 255, 20, 0.4); box-shadow: 0 0 16px rgba(57,255,20,0.15); }
        }
        @keyframes ctaShine {
          0% { left: -100%; }
          100% { left: 200%; }
        }
        @keyframes spinLoader {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        @keyframes shakeError {
          0%, 100% { transform: translateX(0); }
          15% { transform: translateX(-6px); }
          30% { transform: translateX(6px); }
          45% { transform: translateX(-4px); }
          60% { transform: translateX(4px); }
          75% { transform: translateX(-2px); }
          90% { transform: translateX(2px); }
        }
        @keyframes floatIcon {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-4px); }
        }
        .cursor-blink { animation: blink 1s infinite; }
        .scanline { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: linear-gradient(to bottom, transparent 50%, rgba(0,0,0,0.1) 50%); background-size: 100% 4px; pointer-events: none; z-index: 10; }
        .scanline-moving { position: absolute; top: 0; left: 0; right: 0; height: 4px; background: linear-gradient(to bottom, transparent, rgba(57,255,20,0.15), transparent); pointer-events: none; z-index: 10; animation: scanline 6s linear infinite; }
        .crt-flicker { animation: flicker 0.15s infinite; }
        .terminal-glow { text-shadow: 0 0 5px var(--matrix-green), 0 0 10px var(--matrix-green), 0 0 20px var(--matrix-green); }
        .glass-card-enhanced {
          box-shadow:
            0 0 30px rgba(57,255,20,0.06),
            0 0 60px rgba(57,255,20,0.03),
            0 8px 32px rgba(0,0,0,0.5),
            inset 0 1px 0 rgba(255,255,255,0.03);
          border: 1px solid rgba(57, 255, 20, 0.15);
          backdrop-filter: blur(20px);
          -webkit-backdrop-filter: blur(20px);
          animation: borderGlowPulse 4s ease-in-out infinite;
        }
        .shake-error { animation: shakeError 0.5s ease-in-out; }
        .float-icon { animation: floatIcon 3s ease-in-out infinite; }
        .hero-icon-pulse { animation: iconPulseGlow 3s ease-in-out infinite; }
        .social-proof-glow { animation: socialProofBorder 2.5s ease-in-out infinite; }
        /* 主CTA按钮光泽扫过效果 */
        .cta-btn-shine::after {
          content: '';
          position: absolute;
          top: 0;
          left: -100%;
          width: 50%;
          height: 100%;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,0.25), transparent);
          transition: none;
        }
        .cta-btn-shine:hover::after {
          animation: ctaShine 0.7s ease-in-out;
        }
        /* 分段控制器样式 */
        .segment-control {
          display: flex;
          background: rgba(255, 255, 255, 0.04);
          border-radius: 12px;
          padding: 4px;
          position: relative;
          gap: 4px;
        }
        .segment-option {
          flex: 1;
          padding: 10px 16px;
          border-radius: 8px;
          font-size: clamp(12px, 2.5vw, 14px);
          font-weight: 600;
          cursor: pointer;
          z-index: 1;
          transition: color 0.25s ease;
          background: transparent;
          border: none;
          color: rgba(57, 255, 20, 0.35);
          font-family: 'Courier New', Courier, monospace;
          letter-spacing: 1px;
        }
        .segment-option.active {
          color: #000;
          background: var(--gradient-hero);
          box-shadow: 0 2px 12px rgba(57, 255, 20, 0.35);
        }
        /* 增强输入框 */
        .input-enhanced {
          caret-color: var(--matrix-green);
          background: rgba(13, 13, 13, 0.92) !important;
          border: 1px solid #1a3d1a !important;
          border-left: 2px solid rgba(57, 255, 20, 0.25) !important;
          color: #e8e8e8 !important;
          box-shadow: inset 0 0 12px rgba(57,255,20,0.03);
          transition: all 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94) !important;
          font-family: 'Courier New', Courier, monospace;
        }
        .input-enhanced:focus {
          border-left: 2px solid var(--matrix-green) !important;
          border-color: rgba(57, 255, 20, 0.4) !important;
          box-shadow:
            0 0 15px rgba(57,255,20,0.15),
            0 0 40px rgba(57,255,20,0.06),
            inset 0 0 12px rgba(57,255,20,0.06),
            inset 0 0 30px rgba(57,255,20,0.02) !important;
          outline: none;
          background: rgba(18, 18, 18, 0.95) !important;
        }
        .input-enhanced::placeholder { color: rgba(136, 136, 136, 0.55) !important; }
        /* 社交登录按钮 */
        .social-btn {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 12px 16px;
          border-radius: 10px;
          font-size: 13px;
          font-weight: 600;
          font-family: 'Courier New', Courier, monospace;
          cursor: pointer;
          transition: all 0.25s ease;
          border: 1px solid rgba(255,255,255,0.1);
        }
        .social-btn:hover {
          transform: translateY(-1px);
          box-shadow: 0 4px 16px rgba(0,0,0,0.3);
        }
        .social-btn:active {
          transform: scale(0.98);
        }
        /* 加载 Spinner SVG */
        .spinner-svg {
          animation: spinLoader 0.8s linear infinite;
        }
        /* 隐藏滚动条（WebKit浏览器） */
        .login-content-area::-webkit-scrollbar { display: none; }
      `}</style>

      {/* CRT 扫描线效果 */}
      <div className="scanline" style={{ zIndex: 2 }} />
      <div className="scanline-moving" style={{ zIndex: 2 }} />

      {/* ══════════════════════════════════════
         主容器 — 增强玻璃态卡片（响应式宽度）
      ══════════════════════════════════════ */}
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.25, 0.46, 0.45, 0.94] }}
        className="crt-flicker glass-card-enhanced"
        style={{
          width: '100%',
          maxWidth: '460px',
          background: 'rgba(10, 10, 10, 0.92)',
          borderRadius: '20px',
          overflow: 'visible', /* 不裁剪，内容自然展示 */
          position: 'relative',
          zIndex: 20,
          display: 'flex',
          flexDirection: 'column',
          /* 去掉 maxHeight 限制 */
        }}
      >
        {/* ── 终端标题栏（保留） ── */}
        <div style={{
          background: 'linear-gradient(to bottom, #151515, #0a0a0a)',
          padding: 'clamp(10px, 2.5vw, 14px) clamp(16px, 4vw, 22px)',
          borderBottom: '1px solid rgba(57, 255, 20, 0.1)',
          borderTopLeftRadius: '20px',
          borderTopRightRadius: '20px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
        }}>
          <div style={{ display: 'flex', gap: '8px' }}>
            <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: 'linear-gradient(135deg, #ff5f56, #ff3333)', boxShadow: '0 0 6px rgba(255,95,86,0.5)' }} />
            <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: 'linear-gradient(135deg, #ffbd2e, #ffaa00)', boxShadow: '0 0 6px rgba(255,189,46,0.5)' }} />
            <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: 'linear-gradient(135deg, #27ca40, #00cc26)', boxShadow: '0 0 6px rgba(39,202,64,0.5)' }} />
          </div>
          <div style={{ flex: 1, textAlign: 'center', color: 'var(--matrix-green)', fontSize: 'clamp(11px, 2.5vw, 13px)', fontFamily: "'Courier New', monospace", textShadow: '0 0 10px rgba(57,255,20,0.5)' }}>
            root@growth ~ {t('login.terminalTitle', 'login')}
          </div>
          <div style={{ width: '28px' }} />
        </div>

        <div style={{
          padding: 'clamp(14px, 3vw, 20px) clamp(18px, 4vw, 24px)',
        }}>
          {!showTerminal ? (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{
              fontSize: 'clamp(11px, 2.2vw, 13px)', color: 'var(--matrix-green)',
              whiteSpace: 'pre-wrap', fontFamily: "'Courier New', monospace",
              textShadow: '0 0 10px rgba(57,255,20,0.5)', lineHeight: 1.6, minHeight: '100px',
            }}>
              {typingText}<span className="cursor-blink">█</span>
            </motion.div>
          ) : (
            /* ── 纯 HTML 表单（暂去动画排查渲染问题） ── */
            <div>
              {/* 品牌区 */}
              <div style={{ textAlign: 'center', marginBottom: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
                  <span className="hero-icon-pulse" style={{ fontSize: '26px', lineHeight: 1, display: 'inline-block' }}>⬡</span>
                  <span style={{ fontFamily: "'Courier New', monospace", fontSize: '17px', fontWeight: 900, letterSpacing: '2px', background: 'linear-gradient(135deg, #39ff14, #00f0ff)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', textTransform: 'uppercase' as const }}>{t('login.brandTitle', 'GROWTH DASHBOARD')}</span>
                </div>
                <div style={{ fontSize: '10px', color: 'rgba(57,255,20,0.45)', fontFamily: "'Courier New', monospace", marginTop: '2px' }}>✦ {t('login.socialProof', 'Join 10,000+ growth hackers')} ✦</div>
              </div>

              {/* Tab */}
              <div className="segment-control" style={{ marginBottom: '10px' }}>
                <button onClick={() => setMode('user-login')} className={`segment-option ${mode === 'user-login' ? 'active' : ''}`}>{t('login.tabLogin', '[+] LOGIN')}</button>
                <button onClick={() => setMode('user-register')} className={`segment-option ${mode === 'user-register' ? 'active' : ''}`}>{t('login.tabRegister', '[+] REGISTER')}</button>
              </div>

              {/* 错误 */}
              {error && (<div style={{ fontSize: '12px', color: '#ff4444', marginBottom: '8px', padding: '8px 12px', background: 'rgba(40,8,8,0.9)', borderRadius: '8px', border: '1px solid rgba(255,68,68,0.25)', borderLeft: '3px solid #ff3333', fontFamily: "'Courier New', monospace" }}>✖ {error}</div>)}

              {/* 输入框 */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '10px' }}>
                <div>
                  <label style={{ fontSize: '10px', color: '#27ca40', marginBottom: '3px', display: 'block', fontFamily: "'Courier New', monospace", letterSpacing: '1.5px', textTransform: 'uppercase' as const }}>{t('login.usernameLabel', 'USERNAME')}</label>
                  <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSubmit()} placeholder={t('login.usernamePlaceholder', 'enter username')} className="input-enhanced" style={{ width: '100%', padding: '11px 12px', borderRadius: '8px', fontSize: '13px' }} />
                </div>

                {/* 注册字段 */}
                {mode === 'user-register' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '10px', color: '#27ca40', marginBottom: '3px', display: 'block', fontFamily: "'Courier New', monospace", letterSpacing: '1.5px', textTransform: 'uppercase' as const }}>{t('login.emailLabel', 'EMAIL')} (opt)</label>
                    <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="optional" className="input-enhanced" style={{ width: '100%', padding: '11px 12px', borderRadius: '8px', fontSize: '13px' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '10px', color: '#27ca40', marginBottom: '3px', display: 'block', fontFamily: "'Courier New', monospace", letterSpacing: '1.5px', textTransform: 'uppercase' as const }}>{t('login.phoneLabel', 'PHONE')} (opt)</label>
                    <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="optional" className="input-enhanced" style={{ width: '100%', padding: '11px 12px', borderRadius: '8px', fontSize: '13px' }} />
                  </div>
                </div>
                )}

                {/* 密码 */}
                <div>
                  <label style={{ fontSize: '10px', color: '#27ca40', marginBottom: '3px', display: 'block', fontFamily: "'Courier New', monospace", letterSpacing: '1.5px', textTransform: 'uppercase' as const }}>{t('login.passwordLabel', 'PASSWORD')} {mode === 'user-register' && <span style={{ color: '#ff5555' }}>*</span>}</label>
                  <div style={{ position: 'relative' }}>
                    <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSubmit()} placeholder="••••••••" className="input-enhanced" style={{ width: '100%', padding: '11px 12px', paddingRight: '38px', borderRadius: '8px', fontSize: '13px' }} />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} tabIndex={-1} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'rgba(57,255,20,0.4)', cursor: 'pointer', padding: '4px', fontSize: '14px' }}>{showPassword ? '👁' : '👁‍🗨'}</button>
                  </div>
                  {mode === 'user-login' && (<div style={{ textAlign: 'right', marginTop: '4px' }}><button type="button" onClick={() => {}} style={{ background: 'none', border: 'none', color: 'rgba(57,255,20,0.45)', cursor: 'pointer', fontSize: '11px', fontFamily: "'Courier New', monospace", padding: 0 }}>{t('login.forgotPassword', 'Forgot password?')}</button></div>)}
                </div>
              </div>

              {/* CTA 按钮 */}
              <button
                onClick={handleSubmit}
                disabled={loading || !username.trim() || (mode === 'user-register' && (!password || !agreeTerms))}
                className="cta-btn-shine"
                style={{
                  width: '100%', height: '46px', borderRadius: '10px', border: '1px solid rgba(57,255,20,0.2)',
                  background: loading || !username.trim() || (mode === 'user-register' && (!password || !agreeTerms))
                    ? 'rgba(30, 40, 30, 0.6)' : 'linear-gradient(135deg, #39ff14, #00f0ff)',
                  color: loading || !username.trim() || (mode === 'user-register' && (!password || !agreeTerms))
                    ? 'rgba(57,255,20,0.35)' : '#000',
                  fontSize: '14px', fontWeight: 800, letterSpacing: '2px',
                  cursor: loading || !username.trim() || (mode === 'user-register' && (!password || !agreeTerms)) ? 'not-allowed' : 'pointer',
                  opacity: 1,
                  fontFamily: "'Courier New', monospace", textTransform: 'uppercase' as const,
                  boxShadow: loading || !username.trim() || (mode === 'user-register' && (!password || !agreeTerms))
                    ? 'inset 0 0 12px rgba(57,255,20,0.06)'
                    : '0 0 16px rgba(57,255,20,0.35), 0 0 40px rgba(57,255,20,0.12)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginBottom: '10px',
                }}
              >
                {loading ? (<><svg className="spinner-svg" width="16" height="16" viewBox="0 0 50 50"><circle cx="25" cy="25" r="20" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeDasharray="90 150" /></svg> EXECUTING...</>) : (<>▸ {mode === 'user-login' ? 'LOGIN' : 'REGISTER'} --EXEC</>)}
              </button>
              <div style={{ marginTop: '6px', fontSize: '10px', color: '#1a4d1a', fontFamily: "'Courier New', monospace", textAlign: 'center', marginBottom: '10px' }}>█ {t('login.enterHint','Enter to execute')}</div>

              {/* 社交登录 */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                <div style={{ flex: 1, height: '1px', background: 'rgba(57,255,20,0.08)' }} />
                <span style={{ fontSize: '10px', color: 'rgba(136,136,136,0.5)', fontFamily: "'Courier New', monospace" }}>or</span>
                <div style={{ flex: 1, height: '1px', background: 'rgba(57,255,20,0.08)' }} />
              </div>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                <button type="button" className="social-btn" onClick={() => {}} style={{ flex: 1, background: 'rgba(20,20,20,0.9)', borderColor: 'rgba(255,255,255,0.1)', color: '#fff', padding: '8px', borderRadius: '8px', fontSize: '12px', fontFamily: "'Courier New', monospace" }}>GitHub</button>
                <button type="button" className="social-btn" onClick={() => {}} style={{ flex: 1, background: 'rgba(255,255,255,0.95)', borderColor: 'rgba(0,0,0,0.1)', color: '#333', padding: '8px', borderRadius: '8px', fontSize: '12px', fontFamily: "'Courier New', monospace" }}>Google</button>
              </div>

              {/* 注册额外 */}
              {mode === 'user-register' && (
              <div>
                <div style={{ marginTop: '10px', display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                  <input type="checkbox" id="agree-terms" checked={agreeTerms} onChange={(e)=>setAgreeTerms(e.target.checked)} style={{ marginTop:'2px', accentColor:'var(--matrix-green)', width:'14px', height:'14px', cursor:'pointer' }} />
                  <label htmlFor="agree-terms" style={{ fontSize: '10px', color:'var(--text-muted)', fontFamily:"'Courier New', monospace", lineHeight:1.4, cursor:'pointer' }}>{t('login.agreeTo','I agree to the')} <span style={{color:'var(--matrix-green)',textDecoration:'underline',cursor:'pointer'}}>Terms</span> & <span style={{color:'var(--matrix-green)',textDecoration:'underline',cursor:'pointer'}}>Privacy</span></label>
                </div>
                <div style={{ marginTop: '8px', textAlign: 'center', fontSize: '11px', fontFamily:"'Courier New', monospace", color:'var(--text-muted)' }}>{t('login.hasAccount','Already have an account?')} <button type="button" onClick={()=>setMode('user-login')} style={{background:'none',border:'none',color:'var(--matrix-green)',cursor:'pointer',fontFamily:"'Courier New', monospace",fontSize:'inherit',padding:0,marginLeft:'3px',fontWeight:700}}>Sign in →</button></div>
              </div>
              )}

              {/* 登录模式链接 */}
              {mode === 'user-login' && (
              <div style={{ marginTop: '8px', textAlign: 'center', fontSize: '11px', fontFamily:"'Courier New', monospace", color:'var(--text-muted)' }}>
                {t('login.noAccount',"Don't have an account?")} <button type="button" onClick={()=>setMode('user-register')} style={{background:'none',border:'none',color:'var(--matrix-green)',cursor:'pointer',fontFamily:"'Courier New', monospace",fontSize:'inherit',padding:0,marginLeft:'3px',fontWeight:700}}>Sign up →</button>
              </div>
              )}

              {/* 页脚 */}
              <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid rgba(57,255,20,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '9px', color:'#1a3d1a', fontFamily:"'Courier New', monospace" }}>
                <span>v2.0</span>
                <span style={{color:'#27ca40'}}>● SECURE</span>
                <span>{new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</span>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
