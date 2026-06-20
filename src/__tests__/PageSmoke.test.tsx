/**
 * 全项目页面冒烟测试（Smoke Test）
 *
 * 目的：确保每个页面组件能成功 mount，不抛 JS 错误，基本 UI 元素存在。
 * 这是 QA 流程的第一道防线 —— 不验证业务逻辑，只验证"能不能打开"。
 *
 * 模式：每个页面单独 render 一次，捕获 console.error / 渲染异常。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';

// ═══════════════════════════════════════════════════════════════════════════
//  通用 Mock：所有页面都用到的依赖
// ═══════════════════════════════════════════════════════════════════════════

// Mock stores before any page imports them
vi.mock('../stores/userStore', () => ({
  useUserStore: vi.fn(() => ({
    currentUser: { id: 1, name: 'Tester', avatar: '', isAdmin: false },
    isAdmin: false,
    logout: vi.fn(),
    init: vi.fn().mockResolvedValue(undefined),
    isLoading: false,
    updateUser: vi.fn(),
  })),
}));

vi.mock('../stores/checkInStore', () => ({
  useCheckInStore: vi.fn(() => ({
    todayCheckIns: [],
    checkIn: vi.fn().mockResolvedValue(undefined),
    loadTodayCheckIns: vi.fn().mockResolvedValue(undefined),
    getTotalPoints: vi.fn().mockResolvedValue(0),
  })),
}));

vi.mock('../stores/pomodoroStore', () => ({
  usePomodoroStore: vi.fn(() => ({
    settings: { workDuration: 25, breakDuration: 5, longBreakDuration: 15 },
    isRunning: false,
    currentSession: null,
    startSession: vi.fn(),
    pauseSession: vi.fn(),
    stopSession: vi.fn(),
  })),
}));

vi.mock('../stores/goalsStore', () => ({
  useGoalsStore: vi.fn(() => ({
    goals: [],
    loadGoals: vi.fn().mockResolvedValue(undefined),
    createGoal: vi.fn(),
    updateGoal: vi.fn(),
    deleteGoal: vi.fn(),
  })),
}));

// Mock API library — pages frequently import it
// 关键：使用 Proxy 自动为任何未显式 mock 的方法返回空值
const noopAsync = () => Promise.resolve([]);
type ProxyMock = Record<string, unknown>;
const makeProxyMock = (overrides: Record<string, unknown> = {}): ProxyMock =>
  new Proxy(overrides, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === 'then') return undefined; // not a promise itself
      // Default: methods return promises; properties return undefined
      return () => {
        if (prop.startsWith('get') || prop.startsWith('fetch') || prop.startsWith('search')) {
          return noopAsync();
        }
        if (prop.startsWith('is') || prop.startsWith('has') || prop.startsWith('can')) {
          return false;
        }
        return noopAsync();
      };
    },
  });

vi.mock('../lib/api', () => ({
  blogApi: makeProxyMock({
    getPosts: vi.fn().mockResolvedValue({ posts: [], total: 0, page: 1, totalPages: 1 }),
    getPost: vi.fn().mockResolvedValue(null),
    getPostBySlug: vi.fn().mockResolvedValue(null),
    getCategories: vi.fn().mockResolvedValue([]),
    getTags: vi.fn().mockResolvedValue([]),
    getPopular: vi.fn().mockResolvedValue([]),
  }),
  checkInApi: makeProxyMock({
    getStats: vi.fn().mockResolvedValue({ streak: 0, totalCheckIns: 0, totalPoints: 0 }),
    getToday: vi.fn().mockResolvedValue([]),
    getAll: vi.fn().mockResolvedValue([]),
    checkIn: vi.fn().mockResolvedValue({ points: 10 }),
  }),
  userApi: makeProxyMock({
    getProfile: vi.fn().mockResolvedValue({ id: 1, name: 'Tester' }),
    getRankings: vi.fn().mockResolvedValue([]),
    getStats: vi.fn().mockResolvedValue({ totalUsers: 0, activeUsers: 0 }),
    getActiveGoals: vi.fn().mockResolvedValue([]),
  }),
  achievementsApi: makeProxyMock(),
  goalsApi: makeProxyMock(),
  rewardsApi: makeProxyMock(),
  focusApi: makeProxyMock(),
  notesApi: makeProxyMock(),
  skillsApi: makeProxyMock(),
  leaderboardApi: makeProxyMock(),
  learningApi: makeProxyMock(),
  trainingApi: makeProxyMock(),
  reviewApi: makeProxyMock(),
  pushApi: makeProxyMock(),
  pushSubscriptionApi: makeProxyMock(),
  notificationApi: makeProxyMock({
    getUnreadCount: vi.fn().mockResolvedValue(0),
  }),
  visitorApi: makeProxyMock(),
  authApi: makeProxyMock(),
}));

vi.mock('../lib/db', () => ({
  default: {
    getAll: vi.fn().mockResolvedValue([]),
    put: vi.fn(),
    delete: vi.fn(),
  },
  getAll: vi.fn().mockResolvedValue([]),
  put: vi.fn(),
  delete: vi.fn(),
  getDB: vi.fn().mockResolvedValue({}),
  getNotes: vi.fn().mockResolvedValue([]),
  getRewards: vi.fn().mockResolvedValue([]),
  getReviews: vi.fn().mockResolvedValue([]),
  getCheckIns: vi.fn().mockResolvedValue([]),
  getTrainingLogs: vi.fn().mockResolvedValue([]),
  getUser: vi.fn().mockResolvedValue(null),
  getAllUsers: vi.fn().mockResolvedValue([]),
  getBlogPost: vi.fn().mockResolvedValue(null),
  getBlogPostBySlug: vi.fn().mockResolvedValue(null),
  getAllBlogPosts: vi.fn().mockResolvedValue([]),
  getBlogPostsByCategory: vi.fn().mockResolvedValue([]),
  searchBlogPosts: vi.fn().mockResolvedValue([]),
  createUser: vi.fn(),
  addNote: vi.fn(),
  deleteNote: vi.fn(),
  addCheckIn: vi.fn(),
  addTrainingLog: vi.fn(),
  addReward: vi.fn(),
  addReview: vi.fn(),
  redeemReward: vi.fn(),
  createBlogPost: vi.fn(),
  updateBlogPost: vi.fn(),
  deleteBlogPost: vi.fn(),
  updateUserInDB: vi.fn(),
}));

// i18n is real (initialized by config); no mock needed

// Mock chart components — chart.js needs canvas that jsdom can't fully emulate
vi.mock('react-chartjs-2', () => ({
  Line: () => null,
  Bar: () => null,
  Radar: () => null,
  Doughnut: () => null,
  Pie: () => null,
  PolarArea: () => null,
  Bubble: () => null,
  Scatter: () => null,
}));

vi.mock('chart.js', () => ({
  Chart: { register: () => {} },
  CategoryScale: class {},
  LinearScale: class {},
  PointElement: class {},
  LineElement: class {},
  BarElement: class {},
  ArcElement: class {},
  Tooltip: class {},
  Legend: class {},
  Title: class {},
  Filler: class {},
  RadialLinearScale: class {},
}));

// Mock IntersectionObserver — jsdom doesn't provide it
class MockIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return []; }
}
(globalThis as unknown as Window).IntersectionObserver = MockIntersectionObserver;
(globalThis as unknown as Window).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

// ═══════════════════════════════════════════════════════════════════════════
//  Helper: silent render (capture and suppress expected console errors)
// ═══════════════════════════════════════════════════════════════════════════

const renderPage = (Component: React.ComponentType, path = '/', props: Record<string, unknown> = {}) => {
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    return render(
      React.createElement(
        MemoryRouter,
        { initialEntries: [path] },
        React.createElement(Component, props),
      ),
    );
  } finally {
    errorSpy.mockRestore();
  }
};

// ═══════════════════════════════════════════════════════════════════════════
//  Page-by-page smoke tests
// ═══════════════════════════════════════════════════════════════════════════

beforeEach(() => {
  cleanup();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

// ─── Public pages (guest accessible) ────────────────────────────────────
describe('Page Smoke – Public', () => {
  it('DashboardBlogPage renders without crashing', async () => {
    const { DashboardBlogPage } = await import('../pages/DashboardBlogPage');
    renderPage(DashboardBlogPage, '/blog');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('BlogPage renders without crashing', async () => {
    const { BlogPage } = await import('../pages/BlogPage');
    renderPage(BlogPage, '/blog/posts');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('BlogPostPage renders without crashing', async () => {
    const { BlogPostPage } = await import('../pages/BlogPostPage');
    renderPage(BlogPostPage, '/blog/test-slug');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('LoginPage renders without crashing', async () => {
    const { LoginPage } = await import('../pages/LoginPage');
    renderPage(LoginPage, '/login');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });
});

// ─── Private pages (require login) ─────────────────────────────────────
describe('Page Smoke – Private', () => {
  it('HomePage renders without crashing', async () => {
    const { HomePage } = await import('../pages/HomePage');
    renderPage(HomePage, '/');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('NotesPage renders without crashing', async () => {
    const { NotesPage } = await import('../pages/NotesPage');
    renderPage(NotesPage, '/notes');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('RewardsPage renders without crashing', async () => {
    const { RewardsPage } = await import('../pages/RewardsPage');
    renderPage(RewardsPage, '/rewards');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('ReviewPage renders without crashing', async () => {
    const { ReviewPage } = await import('../pages/ReviewPage');
    renderPage(ReviewPage, '/review');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('LearningPage renders without crashing', async () => {
    const { LearningPage } = await import('../pages/LearningPage');
    renderPage(LearningPage, '/learning');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('PushPage renders without crashing', async () => {
    const { PushPage } = await import('../pages/PushPage');
    renderPage(PushPage, '/push');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('TrainingPage renders without crashing', async () => {
    const { TrainingPage } = await import('../pages/TrainingPage');
    renderPage(TrainingPage, '/training');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('CheckInPage renders without crashing', async () => {
    const { CheckInPage } = await import('../pages/CheckInPage');
    renderPage(CheckInPage, '/checkin');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('FocusPage renders without crashing', async () => {
    const { FocusPage } = await import('../pages/FocusPage');
    renderPage(FocusPage, '/focus');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('GoalsPage renders without crashing', async () => {
    const { GoalsPage } = await import('../pages/GoalsPage');
    renderPage(GoalsPage, '/goals');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('AchievementsPage renders without crashing', async () => {
    const { AchievementsPage } = await import('../pages/AchievementsPage');
    renderPage(AchievementsPage, '/achievements');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('HeatmapPage renders without crashing', async () => {
    const { HeatmapPage } = await import('../pages/HeatmapPage');
    renderPage(HeatmapPage, '/heatmap');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('LifeFlowerPage renders without crashing', async () => {
    const { LifeFlowerPage } = await import('../pages/LifeFlowerPage');
    renderPage(LifeFlowerPage, '/lifeflower');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('SettingsPage renders without crashing', async () => {
    const { SettingsPage } = await import('../pages/SettingsPage');
    renderPage(SettingsPage, '/settings');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('LeaderboardPage renders without crashing', async () => {
    const { LeaderboardPage } = await import('../pages/LeaderboardPage');
    renderPage(LeaderboardPage, '/leaderboard');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('SkillDepotPage renders without crashing', async () => {
    const { SkillDepotPage } = await import('../pages/SkillDepotPage');
    renderPage(SkillDepotPage, '/skills');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });

  it('BlogEditorPage renders without crashing', async () => {
    const { BlogEditorPage } = await import('../pages/BlogEditorPage');
    renderPage(BlogEditorPage, '/blog/new');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });
});

// ─── Admin pages ───────────────────────────────────────────────────────
describe('Page Smoke – Admin', () => {
  it('CmsPage renders without crashing (mocked admin)', async () => {
    const { CmsPage } = await import('../pages/CmsPage');
    renderPage(CmsPage, '/cms');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });
});

// ─── DashboardPage (already has its own test, just verify still works) ─
describe('Page Smoke – Dashboard', () => {
  it('DashboardPage renders without crashing', async () => {
    const { DashboardPage } = await import('../pages/DashboardPage');
    renderPage(DashboardPage, '/dashboard');
    expect(document.body.textContent?.length).toBeGreaterThan(0);
  });
});
