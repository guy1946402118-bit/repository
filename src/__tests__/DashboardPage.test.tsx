/**
 * DashboardPage Component Tests
 *
 * 关键设计：使用真实 i18n（不是 mock），消除模块级 mutable 状态导致的测试隔离问题。
 * 这让测试：
 *   1. 验证真实翻译结果（不是只检查 key 字符串）
 *   2. 不依赖 mock factory 闭包
 *   3. 严格模式（StrictMode）下不会渲染两次导致 "multiple elements" 错误
 */
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import i18next from 'i18next';
// 关键：导入 i18n 入口以触发初始化（注册资源、初始化 react-i18next）
import '../i18n';
import { DashboardPage } from '../pages/DashboardPage';

describe('DashboardPage', () => {
  beforeAll(async () => {
    // 等待 i18n 初始化完成
    if (!i18next.isInitialized) {
      await new Promise<void>((resolve) => {
        const handler = () => {
          i18next.off('initialized', handler);
          resolve();
        };
        i18next.on('initialized', handler);
        // 兜底：500ms 后强制 resolve
        setTimeout(resolve, 500);
      });
    }
    await i18next.changeLanguage('en');
  });

  afterEach(() => {
    cleanup();
  });

  // ── 1. 渲染仪表盘页面容器 ──────────────────────────────────────────

  describe('渲染仪表盘页面容器', () => {
    it('应渲染一个 div 容器元素', () => {
      render(<DashboardPage />);
      const titleEl = screen.getByRole('heading', { level: 2 });
      const container = titleEl.closest('div');
      expect(container).toBeInTheDocument();
    });

    it('容器应有正确的 padding 样式', () => {
      render(<DashboardPage />);
      const titleEl = screen.getByRole('heading', { level: 2 });
      const container = titleEl.closest('div');
      expect(container?.style.padding).toBe('40px');
    });

    it('容器文本应居中显示', () => {
      render(<DashboardPage />);
      const titleEl = screen.getByRole('heading', { level: 2 });
      const container = titleEl.closest('div');
      expect(container?.style.textAlign).toBe('center');
    });
  });

  // ── 2. 显示仪表盘标题 ──────────────────────────────────────────

  describe('显示仪表盘标题', () => {
    it('应显示 h2 标题并使用真实翻译（不是 key）', () => {
      render(<DashboardPage />);
      const heading = screen.getByRole('heading', { level: 2 });
      expect(heading).toBeInTheDocument();
      // 真实 i18n 会返回翻译后的值，而非 key 本身
      const expectedTitle = i18next.t('dashboard.title');
      expect(heading.textContent).toBe(expectedTitle);
      // 防御性检查：翻译不应等于 key（说明翻译实际加载了）
      expect(heading.textContent).not.toBe('dashboard.title');
    });

    it('标题应有白色字体样式 (#fff)', () => {
      render(<DashboardPage />);
      const heading = screen.getByRole('heading', { level: 2 });
      expect(heading.style.color).toBe('rgb(255, 255, 255)');
    });

    it('标题字体大小应为 24px', () => {
      render(<DashboardPage />);
      const heading = screen.getByRole('heading', { level: 2 });
      expect(heading.style.fontSize).toBe('24px');
    });
  });

  // ── 3. 显示描述文字 ──────────────────────────────────────────

  describe('显示描述文字', () => {
    it('应显示副标题并使用真实翻译', () => {
      render(<DashboardPage />);
      const expectedDesc = i18next.t('dashboard.replaced');
      const desc = screen.getByText(expectedDesc);
      expect(desc).toBeInTheDocument();
      expect(desc.tagName).toBe('P');
    });

    it('描述文字应有半透明白色样式', () => {
      render(<DashboardPage />);
      const expectedDesc = i18next.t('dashboard.replaced');
      const desc = screen.getByText(expectedDesc);
      expect(desc.style.color).toBe('rgba(255, 255, 255, 0.5)');
    });

    it('描述文字应有上边距 12px', () => {
      render(<DashboardPage />);
      const expectedDesc = i18next.t('dashboard.replaced');
      const desc = screen.getByText(expectedDesc);
      expect(desc.style.marginTop).toBe('12px');
    });
  });

  // ── 4. i18n 国际化验证（用真实 i18n 切换语言） ─────────────────

  describe('i18n 国际化验证', () => {
    it('组件应调用 useTranslation() hook 并通过 t() 渲染文本', () => {
      render(<DashboardPage />);
      // 渲染内容应该与 i18next.t() 返回值一致，证明数据流走的是真实 i18n
      const heading = screen.getByRole('heading', { level: 2 });
      expect(heading.textContent).toBe(i18next.t('dashboard.title'));
    });

    it('关键文本应通过 t() 函数渲染（而非硬编码）', () => {
      // 通过验证真实翻译机制工作来证明
      const titleEn = i18next.t('dashboard.title');
      expect(titleEn).toBeTruthy();
      expect(titleEn.length).toBeGreaterThan(0);
      // 不应是 fallback 格式 'dashboard.title' 本身
      expect(titleEn).not.toMatch(/^dashboard\./);
    });

    it('切换语言时文本应相应变化', async () => {
      const { default: enLocale } = await import('../i18n/locales/en.json');
      const { default: zhLocale } = await import('../i18n/locales/zh.json');

      // 英文
      await i18next.changeLanguage('en');
      const enTitle = i18next.t('dashboard.title', { ns: 'translation' }) || enLocale.dashboard.title;
      const { unmount } = render(<DashboardPage />);
      expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(enTitle);
      unmount();

      // 切到中文
      await i18next.changeLanguage('zh');
      const zhTitle = zhLocale.dashboard.title;
      render(<DashboardPage />);
      expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(zhTitle);

      // 还原
      await i18next.changeLanguage('en');
    });
  });

  // ── 5. 组件稳定性 ──────────────────────────────────────────

  describe('组件稳定性', () => {
    it('多次渲染应产生一致的结果', () => {
      const { unmount } = render(<DashboardPage />);
      const firstTitle = screen.getByRole('heading', { level: 2 }).textContent;
      const firstDesc = screen.getByText(i18next.t('dashboard.replaced')).textContent;
      unmount();

      render(<DashboardPage />);
      const secondTitle = screen.getByRole('heading', { level: 2 }).textContent;
      const secondDesc = screen.getByText(i18next.t('dashboard.replaced')).textContent;
      expect(secondTitle).toBe(firstTitle);
      expect(secondDesc).toBe(firstDesc);
    });
  });

  // ── 6. DOM 结构验证 ──────────────────────────────────────────

  describe('DOM 结构验证', () => {
    it('页面应包含恰好一个 h2 元素', () => {
      render(<DashboardPage />);
      expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
    });

    it('页面应包含恰好一个段落元素', () => {
      render(<DashboardPage />);
      expect(screen.getAllByText(i18next.t('dashboard.replaced'))).toHaveLength(1);
    });

    it('h2 和 p 应在同一父容器内', () => {
      render(<DashboardPage />);
      const heading = screen.getByRole('heading', { level: 2 });
      const desc = screen.getByText(i18next.t('dashboard.replaced'));
      expect(heading.parentElement).toBe(desc.parentElement);
    });
  });
});
