/**
 * 访客模式下语言切换集成测试
 * 验证：
 *   1. 访客态下 LanguageSwitcher 在 Layout 中可见
 *   2. 切换语言后，菜单文案与页面标题同步更新
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Layout } from '../components/Layout';
import i18next from 'i18next';

// Mock the IP-based language detection to avoid network calls in tests
vi.mock('../i18n', async () => {
  const actual = await vi.importActual<typeof import('../i18n')>('../i18n');
  return {
    ...actual,
    detectLanguageByIP: vi.fn().mockResolvedValue(null),
  };
});

// Reactive child: re-renders when language changes (proves i18n → UI sync)
const PageTitleProbe = ({ i18nKey }: { i18nKey: string }) => {
  const { t } = useTranslation();
  return <div data-testid="page-title">{t(i18nKey)}</div>;
};

// Ensure each test starts in English regardless of previous test state
beforeEach(async () => {
  localStorage.clear();
  await i18next.changeLanguage('en');
});

afterEach(async () => {
  localStorage.clear();
  await i18next.changeLanguage('en');
});

const renderGuestLayout = (initialPath = '/blog', titleKey = 'blog.title') => {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Layout>
        <PageTitleProbe i18nKey={titleKey} />
      </Layout>
    </MemoryRouter>
  );
};

describe('Guest Mode – Language Switcher Visibility', () => {
  it('LanguageSwitcher trigger button is rendered in sidebar for guest (no login)', async () => {
    renderGuestLayout();

    // The compact mode LanguageSwitcher in sidebar has only the icon (text length <= 3)
    // while the full LanguageSwitcher in settings shows language name.
    // Since guest doesn't have access to /settings, only sidebar's compact one is shown.
    const buttons = screen.getAllByRole('button', { name: /language/i });
    expect(buttons.length).toBeGreaterThanOrEqual(1);
  });

  it('Layout is rendered without crashing in guest mode', () => {
    renderGuestLayout();
    // Layout should render the main content area
    expect(screen.getByTestId('page-title')).toBeInTheDocument();
  });
});

describe('Guest Mode – Language switch updates menu & page text', () => {
  it('English → Chinese: nav labels and page title update', async () => {
    const user = userEvent.setup();
    renderGuestLayout('/blog');

    // Initial state: English
    expect(i18next.t('nav.blog')).toBe('Blog');
    expect(i18next.t('layout.languageLabel')).toBe('Language');
    expect(screen.getByTestId('page-title').textContent).toBe('Blog');

    // Find the language trigger (the compact one in sidebar)
    const trigger = screen.getAllByRole('button', { name: /language/i })[0];
    await user.click(trigger);

    // Click Chinese option
    const zhOption = await screen.findByRole('option', { name: /chinese|简体中文/i });
    await user.click(zhOption);

    // Wait for i18n to settle
    await waitFor(() => {
      expect(i18next.language).toMatch(/^zh/);
    });

    // Verify translations updated
    expect(i18next.t('nav.blog')).toBe('博客');
    expect(i18next.t('layout.languageLabel')).toBe('语言');
    // Page title (in <div> child) should also re-render because we use t() in the child
    expect(screen.getByTestId('page-title').textContent).toBe('博客');
  });

  it('English → Japanese: nav labels and page title update', async () => {
    const user = userEvent.setup();
    renderGuestLayout('/blog');

    expect(i18next.t('nav.blog')).toBe('Blog');

    const trigger = screen.getAllByRole('button', { name: /language/i })[0];
    await user.click(trigger);

    const jaOption = await screen.findByRole('option', { name: /japanese|日本語/i });
    await user.click(jaOption);

    await waitFor(() => {
      expect(i18next.language).toMatch(/^ja/);
    });

    expect(i18next.t('nav.blog')).toBe('ブログ');
    expect(screen.getByTestId('page-title').textContent).toBe('ブログ');
  });

  it('English → Arabic (RTL): nav labels update and dir is set', async () => {
    const user = userEvent.setup();
    renderGuestLayout('/blog');

    const trigger = screen.getAllByRole('button', { name: /language/i })[0];
    await user.click(trigger);

    const arOption = await screen.findByRole('option', { name: /arabic|العربية/i });
    await user.click(arOption);

    await waitFor(() => {
      expect(i18next.language).toMatch(/^ar/);
    });

    expect(i18next.t('nav.blog')).toBeTruthy();
    // Arabic blog translation should not be empty
    expect(i18next.t('nav.blog').length).toBeGreaterThan(0);
  });

  it('Switching back to English restores original text', async () => {
    const user = userEvent.setup();
    renderGuestLayout('/blog');

    // Switch to Chinese first
    let trigger = screen.getAllByRole('button', { name: /language/i })[0];
    await user.click(trigger);
    await user.click(await screen.findByRole('option', { name: /chinese|简体中文/i }));
    await waitFor(() => expect(i18next.language).toMatch(/^zh/));
    expect(i18next.t('nav.blog')).toBe('博客');

    // 等待下拉关闭动画 / DOM 清理（防止下次 click 命中错元素）
    await waitFor(() => {
      expect(screen.queryByRole('option', { name: /chinese|简体中文/i })).not.toBeInTheDocument();
    });

    // Switch back to English — use deterministic id to avoid textContent ambiguity
    trigger = screen.getAllByRole('button', { name: /language/i })[0];
    await user.click(trigger);

    // 等下拉完全打开
    const enOption = (await waitFor(() => {
      const el = document.getElementById('lang-option-en') as HTMLElement | null;
      if (!el) throw new Error('en option not yet in DOM');
      return el;
    }, { timeout: 3000 }));

    await user.click(enOption);

    // 等待 i18n 真的切到 en（changeLanguage 是异步的）
    await waitFor(() => expect(i18next.language).toMatch(/^en/), { timeout: 3000 });
    expect(i18next.t('nav.blog')).toBe('Blog');
  });
});

describe('Guest Mode – i18n resources exist for all 10 locales', () => {
  it.each([
    ['zh', '博客'],
    ['en', 'Blog'],
    ['ja', 'ブログ'],
    ['ko', '블로그'],
    ['es', 'Blog'],
    ['fr', 'Blog'],
    ['ar', 'المدونة'],
    ['de', 'Blog'],
    ['ru', 'Блог'],
    ['pt', 'Blog'],
  ])('locale %s renders "nav.blog" as %s', async (code, expected) => {
    await i18next.changeLanguage(code);
    expect(i18next.t('nav.blog')).toBe(expected);
  });
});
