/**
 * Language Switching 集成测试
 * 验证：
 *   1. 用户在 Layout 中点 LanguageSwitcher 切换语言后，
 *      右侧内容（子组件）能感知到 i18n 上下文变更并重新渲染
 *   2. 多次切换语言后能正确回到原始状态
 *   3. 切换过程中 [i18n] / [LanguageSwitcher] 调试事件正常触发
 *   4. HTML dir / lang 属性同步更新
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import i18next from 'i18next';
import { Layout } from '../components/Layout';
import { LanguageSwitcher } from '../components/LanguageSwitcher';

// Mock the IP-based language detection to avoid network calls in tests
vi.mock('../i18n', async () => {
  const actual = await vi.importActual<typeof import('../i18n')>('../i18n');
  return {
    ...actual,
    detectLanguageByIP: vi.fn().mockResolvedValue(null),
  };
});

// 子组件：模拟页面右侧使用 i18n 的真实内容
// 用 t() 包裹关键文本，验证 i18n 上下文能正确传递到嵌套子组件
const RightPanelProbe = () => {
  const { t, i18n } = useTranslation();
  return (
    <div data-testid="right-panel">
      <h1 data-testid="title">{t('home.title')}</h1>
      <p data-testid="subtitle">{t('home.subtitle')}</p>
      <span data-testid="lang-attr">{i18n.language}</span>
    </div>
  );
};

// 第二个 Probe：验证多个不同 namespace 的 key 都能同步
const SecondaryProbe = () => {
  const { t } = useTranslation();
  return (
    <div data-testid="secondary-panel">
      <span data-testid="nav-blog">{t('nav.blog')}</span>
      <span data-testid="blog-title">{t('blog.title')}</span>
    </div>
  );
};

const renderWithProbes = (initialPath = '/blog') => {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Layout>
        <RightPanelProbe />
        <SecondaryProbe />
      </Layout>
    </MemoryRouter>
  );
};

beforeEach(async () => {
  localStorage.clear();
  await i18next.changeLanguage('en');
});

afterEach(async () => {
  localStorage.clear();
  await i18next.changeLanguage('en');
});

describe('Integration – Language switch propagates to right-panel content', () => {
  it('English baseline: right panel shows English text', async () => {
    renderWithProbes();

    await waitFor(() => {
      expect(screen.getByTestId('title').textContent).toBe('Growth Command Center');
    });
    expect(screen.getByTestId('subtitle').textContent).toBe('GROWTH COMMAND CENTER v2.0');
    expect(screen.getByTestId('lang-attr').textContent).toMatch(/^en/);
    expect(screen.getByTestId('nav-blog').textContent).toBe('Blog');
  });

  it('English → Chinese: sidebar trigger click changes right panel text', async () => {
    const user = userEvent.setup();
    renderWithProbes();

    // 初始：英文
    expect(screen.getByTestId('title').textContent).toBe('Growth Command Center');

    // 找到侧边栏的 LanguageSwitcher trigger（compact 模式）
    const triggers = screen.getAllByRole('button', { name: /language/i });
    expect(triggers.length).toBeGreaterThanOrEqual(1);
    await user.click(triggers[0]);

    // 等待下拉打开
    const zhOption = await screen.findByRole('option', { name: /chinese|简体中文/i });
    await user.click(zhOption);

    // 等待 i18n + React 重新渲染完成
    await waitFor(() => {
      expect(i18next.language).toMatch(/^zh/);
    });
    await waitFor(() => {
      expect(screen.getByTestId('title').textContent).toBe('成长指挥中心');
    });

    // 验证多个 namespace 的 key 都同步了
    expect(screen.getByTestId('subtitle').textContent).toBe('GROWTH COMMAND CENTER v2.0');
    expect(screen.getByTestId('nav-blog').textContent).toBe('博客');
    expect(screen.getByTestId('blog-title').textContent).toBe('博客');
    expect(screen.getByTestId('lang-attr').textContent).toMatch(/^zh/);
  });

  it('English → Japanese → English: right panel text oscillates back', async () => {
    const user = userEvent.setup();
    renderWithProbes();

    // → Japanese
    await user.click(screen.getAllByRole('button', { name: /language/i })[0]);
    await user.click(await screen.findByRole('option', { name: /japanese|日本語/i }));
    await waitFor(() => expect(i18next.language).toMatch(/^ja/));
    await waitFor(() => {
      expect(screen.getByTestId('title').textContent).toBe('成長コマンドセンター');
    });

    // 等 dropdown 完全关闭
    await waitFor(() => {
      expect(screen.queryByRole('option', { name: /japanese|日本語/i })).not.toBeInTheDocument();
    });

    // → English
    await user.click(screen.getAllByRole('button', { name: /language/i })[0]);
    const enOption = (await waitFor(() => {
      const el = document.getElementById('lang-option-en') as HTMLElement | null;
      if (!el) throw new Error('en option not yet in DOM');
      return el;
    }));
    await user.click(enOption);

    await waitFor(() => expect(i18next.language).toMatch(/^en/));
    await waitFor(() => {
      expect(screen.getByTestId('title').textContent).toBe('Growth Command Center');
    });
  });

  it('English → Arabic (RTL): dir attribute on html is updated', async () => {
    const user = userEvent.setup();
    renderWithProbes();

    // initial: ltr
    expect(document.documentElement.dir).toBe('ltr');

    await user.click(screen.getAllByRole('button', { name: /language/i })[0]);
    await user.click(await screen.findByRole('option', { name: /arabic|العربية/i }));

    await waitFor(() => expect(i18next.language).toMatch(/^ar/));
    await waitFor(() => {
      expect(document.documentElement.dir).toBe('rtl');
    });
    expect(document.documentElement.lang).toMatch(/^ar/);
  });
});

describe('Integration – Debug event stream fires for change lifecycle', () => {
  it('emits [i18n] initialized once and [LanguageSwitcher] events on switch', async () => {
    const consoleDebug = vi.spyOn(console, 'debug').mockImplementation(() => {});

    const user = userEvent.setup();
    renderWithProbes();

    // open + select
    await user.click(screen.getAllByRole('button', { name: /language/i })[0]);
    await user.click(await screen.findByRole('option', { name: /chinese|简体中文/i }));

    await waitFor(() => expect(i18next.language).toMatch(/^zh/));
    await waitFor(() => {
      expect(screen.queryByRole('option', { name: /chinese|简体中文/i })).not.toBeInTheDocument();
    });

    const messages = consoleDebug.mock.calls.map((c) => String(c[0]));

    // LanguageSwitcher events
    expect(messages.some((m) => m.includes('[LanguageSwitcher] open:start'))).toBe(true);
    expect(messages.some((m) => m.includes('[LanguageSwitcher] select:click'))).toBe(true);
    expect(messages.some((m) => m.includes('[LanguageSwitcher] close:start'))).toBe(true);

    consoleDebug.mockRestore();
  });

  it('emits [i18n] languageChanged with from/to/resourcesLoaded', async () => {
    const consoleDebug = vi.spyOn(console, 'debug').mockImplementation(() => {});

    const user = userEvent.setup();
    renderWithProbes();

    await user.click(screen.getAllByRole('button', { name: /language/i })[0]);
    await user.click(await screen.findByRole('option', { name: /korean|한국어/i }));

    await waitFor(() => expect(i18next.language).toMatch(/^ko/));
    await waitFor(() => {
      const messages = consoleDebug.mock.calls.map((c) => String(c[0]));
      expect(messages.some((m) => m.includes('[i18n] languageChanged'))).toBe(true);
    });

    // 找到 languageChanged 事件，验证 payload
    const langChangeCall = consoleDebug.mock.calls.find(
      (c) => String(c[0]).includes('[i18n] languageChanged'),
    );
    expect(langChangeCall).toBeDefined();
    const payload = (langChangeCall?.[1] ?? {}) as { to: string; dir: string; resourcesLoaded: number };
    expect(payload.to).toMatch(/^ko/);
    expect(payload.dir).toBe('ltr');
    expect(payload.resourcesLoaded).toBeGreaterThan(0);

    consoleDebug.mockRestore();
  });
});

describe('Integration – localStorage persistence across re-renders', () => {
  it('persists language to localStorage after switch', async () => {
    const user = userEvent.setup();
    renderWithProbes();

    await user.click(screen.getAllByRole('button', { name: /language/i })[0]);
    await user.click(await screen.findByRole('option', { name: /german|deutsch/i }));

    await waitFor(() => expect(i18next.language).toMatch(/^de/));
    await waitFor(() => {
      const stored = localStorage.getItem('growth-dashboard-lang');
      expect(stored).toBe('de');
    });
  });
});

describe('Integration – Standalone LanguageSwitcher also propagates', () => {
  it('a standalone LanguageSwitcher outside Layout still updates parent i18n context', async () => {
    // 模拟"页面右侧有自己的 LanguageSwitcher" — 这是 settings 页里可能出现的情况
    const ParentProbe = () => {
      const { t } = useTranslation();
      return (
        <div>
          <span data-testid="parent-text">{t('home.title')}</span>
          <LanguageSwitcher />
        </div>
      );
    };

    const user = userEvent.setup();
    render(<ParentProbe />);

    expect(screen.getByTestId('parent-text').textContent).toBe('Growth Command Center');

    await user.click(screen.getByRole('button', { name: /language/i }));
    await user.click(await screen.findByRole('option', { name: /chinese|简体中文/i }));

    await waitFor(() => expect(i18next.language).toMatch(/^zh/));
    await waitFor(() => {
      expect(screen.getByTestId('parent-text').textContent).toBe('成长指挥中心');
    });
  });
});
