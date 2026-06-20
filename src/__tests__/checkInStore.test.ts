import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useCheckInStore } from '../stores/checkInStore';
import * as apiModule from '../lib/api';

// ════════════════════════════════════════════════════════════════════════════
//  Mock Data
// ════════════════════════════════════════════════════════════════════════════

const mockCheckIn = {
  id: 'ci-1',
  userId: 'u-1',
  category: 'exercise',
  points: 10,
  timestamp: new Date().toISOString(),
};

// ════════════════════════════════════════════════════════════════════════════
//  CheckIn Store Tests
// ════════════════════════════════════════════════════════════════════════════

describe('useCheckInStore', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // Reset store to initial state before each test
    useCheckInStore.setState({
      todayCheckIns: [],
      loading: false,
      isCheckingIn: false,
      totalPoints: 0,
      streak: 0,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useCheckInStore.setState({
      todayCheckIns: [],
      loading: false,
      isCheckingIn: false,
      totalPoints: 0,
      streak: 0,
    });
  });

  // ── 1. 初始状态验证 ─────────────────────────────────────────────────

  describe('初始状态验证', () => {
    it('所有字段应该有正确的默认值', () => {
      const state = useCheckInStore.getState();

      expect(state.todayCheckIns).toEqual([]);
      expect(state.loading).toBe(false);
      expect(state.isCheckingIn).toBe(false);
      expect(state.totalPoints).toBe(0);
      expect(state.streak).toBe(0);
    });

    it('所有 action 函数应该存在', () => {
      const state = useCheckInStore.getState();

      expect(typeof state.checkIn).toBe('function');
      expect(typeof state.loadTodayCheckIns).toBe('function');
      expect(typeof state.getTotalPoints).toBe('function');
      expect(typeof state.loadStats).toBe('function');
    });

    it('todayCheckIns 默认应为空数组', () => {
      expect(useCheckInStore.getState().todayCheckIns).toHaveLength(0);
    });

    it('isCheckingIn 默认应为 false（双提交防护字段）', () => {
      expect(useCheckInStore.getState().isCheckingIn).toBe(false);
    });
  });

  // ── 2. checkIn 成功调用 ─────────────────────────────────────────────

  describe('checkIn 成功调用', () => {
    it('成功签到后 todayCheckIns 应增加、totalPoints 应更新', async () => {
      const spy = vi
        .spyOn(apiModule.checkInApi, 'create')
        .mockResolvedValueOnce({
          checkIn: mockCheckIn,
          totalPoints: 10,
        });

      await useCheckInStore.getState().checkIn('exercise');

      const state = useCheckInStore.getState();
      expect(state.todayCheckIns).toHaveLength(1);
      expect(state.todayCheckIns[0]).toEqual(mockCheckIn);
      expect(state.totalPoints).toBe(10);
      expect(spy).toHaveBeenCalledWith('exercise');
    });

    it('连续多次签到应累加到 todayCheckIns 数组', async () => {
      const spy = vi.spyOn(apiModule.checkInApi, 'create');

      spy.mockResolvedValueOnce({
        checkIn: { ...mockCheckIn, id: 'ci-1', category: 'exercise' },
        totalPoints: 10,
      });
      await useCheckInStore.getState().checkIn('exercise');

      spy.mockResolvedValueOnce({
        checkIn: { ...mockCheckIn, id: 'ci-2', category: 'reading' },
        totalPoints: 20,
      });
      await useCheckInStore.getState().checkIn('reading');

      const state = useCheckInStore.getState();
      expect(state.todayCheckIns).toHaveLength(2);
      expect(state.totalPoints).toBe(20);
      expect(spy).toHaveBeenCalledTimes(2);
    });
  });

  // ── 3. checkIn 双提交防护 ────────────────────────────────────────────

  describe('checkIn 双提交防护（核心场景）', () => {
    it('isCheckingIn 为 true 时应跳过重复调用', async () => {
      let resolveCreate!: (value: { checkIn: typeof mockCheckIn; totalPoints: number }) => void;
      const deferred = new Promise<{ checkIn: typeof mockCheckIn; totalPoints: number }>(
        (res) => {
          resolveCreate = res;
        }
      );

      const spy = vi
        .spyOn(apiModule.checkInApi, 'create')
        .mockImplementationOnce(() => deferred);

      // 第一次调用 — 开始执行，isCheckingIn 变为 true
      const promise1 = useCheckInStore.getState().checkIn('exercise');

      // 等待 isCheckingIn 被设置为 true
      await vi.waitFor(() => {
        expect(useCheckInStore.getState().isCheckingIn).toBe(true);
      });

      // 第二次调用 — 应被跳过（因为 isCheckingIn === true）
      await useCheckInStore.getState().checkIn('exercise');

      // API 只应被调用一次
      expect(spy).toHaveBeenCalledTimes(1);

      // Resolve 让第一次调用完成
      resolveCreate!({ checkIn: mockCheckIn, totalPoints: 10 });
      await promise1;
    });

    it('双提交防护下 todayCheckIns 不应重复添加', async () => {
      let resolveCreate!: (value: { checkIn: typeof mockCheckIn; totalPoints: number }) => void;
      const deferred = new Promise<{ checkIn: typeof mockCheckIn; totalPoints: number }>(
        (res) => {
          resolveCreate = res;
        }
      );

      vi.spyOn(apiModule.checkInApi, 'create').mockImplementationOnce(() => deferred);

      // 第一次调用
      const p1 = useCheckInStore.getState().checkIn('exercise');

      // 等 isCheckingIn 生效后第二次调用
      await vi.waitFor(() => {
        expect(useCheckInStore.getState().isCheckingIn).toBe(true);
      });
      await useCheckInStore.getState().checkIn('exercise');

      // 完成第一次调用
      resolveCreate!({ checkIn: mockCheckIn, totalPoints: 10 });
      await p1;

      // 只有 1 条记录（不是 2 条）
      expect(useCheckInStore.getState().todayCheckIns).toHaveLength(1);
    });
  });

  // ── 4. checkIn 完成后 isCheckingIn 重置为 false ─────────────────────

  describe('checkIn 完成后 isCheckingIn 重置', () => {
    it('成功完成后 isCheckingIn 应重置为 false（finally 块）', async () => {
      vi.spyOn(apiModule.checkInApi, 'create').mockResolvedValueOnce({
        checkIn: mockCheckIn,
        totalPoints: 10,
      });

      expect(useCheckInStore.getState().isCheckingIn).toBe(false);

      await useCheckInStore.getState().checkIn('exercise');

      expect(useCheckInStore.getState().isCheckingIn).toBe(false);
    });

    it('抛出异常后 isCheckingIn 也应重置为 false（finally 块）', async () => {
      vi.spyOn(apiModule.checkInApi, 'create').mockRejectedValueOnce(new Error('网络错误'));

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await useCheckInStore.getState().checkIn('exercise');

      expect(useCheckInStore.getState().isCheckingIn).toBe(false);
      expect(consoleSpy).toHaveBeenCalledWith(
        'CheckIn error:',
        expect.any(Error)
      );

      consoleSpy.mockRestore();
    });
  });

  // ── 5. loadTodayCheckIns ────────────────────────────────────────────

  describe('loadTodayCheckIns', () => {
    it('成功加载今日签到列表', async () => {
      const mockCheckIns = [mockCheckIn, { ...mockCheckIn, id: 'ci-2' }];

      vi.spyOn(apiModule.checkInApi, 'getToday').mockResolvedValueOnce(mockCheckIns);

      await useCheckInStore.getState().loadTodayCheckIns();

      const state = useCheckInStore.getState();
      expect(state.todayCheckIns).toEqual(mockCheckIns);
      expect(state.loading).toBe(false);
    });

    it('API 返回 null/undefined 时 todayCheckIns 应为空数组', async () => {
      vi.spyOn(apiModule.checkInApi, 'getToday').mockResolvedValueOnce(null as unknown as never);

      await useCheckInStore.getState().loadTodayCheckIns();

      expect(useCheckInStore.getState().todayCheckIns).toEqual([]);
      expect(useCheckInStore.getState().loading).toBe(false);
    });

    it('加载过程中 loading 应为 true', async () => {
      let resolveGetToday!: (value: unknown) => void;
      const deferred = new Promise<unknown>((res) => {
        resolveGetToday = res;
      });

      vi.spyOn(apiModule.checkInApi, 'getToday').mockImplementationOnce(() => deferred);

      const promise = useCheckInStore.getState().loadTodayCheckIns();

      expect(useCheckInStore.getState().loading).toBe(true);

      resolveGetToday!([mockCheckIn]);
      await promise;

      expect(useCheckInStore.getState().loading).toBe(false);
    });

    it('加载失败时应清空数据并设置 loading=false', async () => {
      vi.spyOn(apiModule.checkInApi, 'getToday').mockRejectedValueOnce(new Error('Server error'));
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await useCheckInStore.getState().loadTodayCheckIns();

      expect(useCheckInStore.getState().todayCheckIns).toEqual([]);
      expect(useCheckInStore.getState().loading).toBe(false);
      expect(consoleSpy).toHaveBeenCalledWith('Load check-ins error:', expect.any(Error));

      consoleSpy.mockRestore();
    });
  });

  // ── 6. getTotalPoints ───────────────────────────────────────────────

  describe('getTotalPoints', () => {
    it('成功获取总积分并更新 store', async () => {
      vi.spyOn(apiModule.checkInApi, 'getStats').mockResolvedValueOnce({
        totalCheckIns: 5,
        totalPoints: 50,
        streak: 3,
      });

      const result = await useCheckInStore.getState().getTotalPoints();

      expect(result).toBe(50);
      expect(useCheckInStore.getState().totalPoints).toBe(50);
      expect(useCheckInStore.getState().streak).toBe(3);
    });

    it('获取失败时应返回 0 并打印错误', async () => {
      vi.spyOn(apiModule.checkInApi, 'getStats').mockRejectedValueOnce(new Error('fail'));
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await useCheckInStore.getState().getTotalPoints();

      expect(result).toBe(0);
      expect(consoleSpy).toHaveBeenCalledWith('Get stats error:', expect.any(Error));

      consoleSpy.mockRestore();
    });
  });

  // ── 7. loadStats ────────────────────────────────────────────────────

  describe('loadStats', () => {
    it('成功加载统计数据并更新 store', async () => {
      vi.spyOn(apiModule.checkInApi, 'getStats').mockResolvedValueOnce({
        totalCheckIns: 100,
        totalPoints: 500,
        streak: 7,
      });

      await useCheckInStore.getState().loadStats();

      const state = useCheckInStore.getState();
      expect(state.totalPoints).toBe(500);
      expect(state.streak).toBe(7);
    });

    it('加载失败时应打印错误但不改变状态', async () => {
      // 先设置一些初始值
      useCheckInStore.setState({ totalPoints: 100, streak: 5 });

      vi.spyOn(apiModule.checkInApi, 'getStats').mockRejectedValueOnce(new Error('network'));
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await useCheckInStore.getState().loadStats();

      // 失败时状态保持不变（没有被清零）
      expect(useCheckInStore.getState().totalPoints).toBe(100);
      expect(useCheckInStore.getState().streak).toBe(5);
      expect(consoleSpy).toHaveBeenCalledWith('Load stats error:', expect.any(Error));

      consoleSpy.mockRestore();
    });
  });

  // ── 8. Streak 连续签到逻辑 ─────────────────────────────────────────

  describe('Streak 连续签到逻辑', () => {
    it('loadStats 应正确更新 streak 值', async () => {
      const spy = vi.spyOn(apiModule.checkInApi, 'getStats');

      // 第一次：streak = 1
      spy.mockResolvedValueOnce({ totalCheckIns: 1, totalPoints: 5, streak: 1 });
      await useCheckInStore.getState().loadStats();
      expect(useCheckInStore.getState().streak).toBe(1);

      // 第二次：streak 增长到 5
      spy.mockResolvedValueOnce({ totalCheckIns: 5, totalPoints: 25, streak: 5 });
      await useCheckInStore.getState().loadStats();
      expect(useCheckInStore.getState().streak).toBe(5);

      // 第三次：跨天后 streak 重置为 0（模拟断签）
      spy.mockResolvedValueOnce({ totalCheckIns: 6, totalPoints: 30, streak: 0 });
      await useCheckInStore.getState().loadStats();
      expect(useCheckInStore.getState().streak).toBe(0);
    });

    it('checkIn 后通过 loadStats 更新 streak', async () => {
      vi.spyOn(apiModule.checkInApi, 'create').mockResolvedValueOnce({
        checkIn: mockCheckIn,
        totalPoints: 10,
      });

      await useCheckInStore.getState().checkIn('exercise');

      // 模拟服务端返回最新统计（streak 增加）
      vi.spyOn(apiModule.checkInApi, 'getStats').mockResolvedValueOnce({
        totalCheckIns: 3,
        totalPoints: 30,
        streak: 3,
      });

      await useCheckInStore.getState().loadStats();

      expect(useCheckInStore.getState().streak).toBe(3);
      expect(useCheckInStore.getState().totalPoints).toBe(30);
    });
  });

  // ── 9. 边界情况 ────────────────────────────────────────────────────

  describe('边界情况', () => {
    it('空 category 字符串也能正常调用 API', async () => {
      const spy = vi
        .spyOn(apiModule.checkInApi, 'create')
        .mockResolvedValueOnce({ checkIn: mockCheckIn, totalPoints: 0 });

      await useCheckInStore.getState().checkIn('');

      expect(spy).toHaveBeenCalledWith('');
    });

    it('并发多次 checkIn 只有第一个执行', async () => {
      let resolveCreate!: (value: unknown) => void;
      const deferred = new Promise<unknown>((res) => {
        resolveCreate = res;
      });

      const spy = vi
        .spyOn(apiModule.checkInApi, 'create')
        .mockImplementationOnce(() => deferred);

      // 并发发起 3 次
      const p1 = useCheckInStore.getState().checkIn('a');
      const p2 = useCheckInStore.getState().checkIn('b');
      const p3 = useCheckInStore.getState().checkIn('c');

      resolveCreate!({ checkIn: mockCheckIn, totalPoints: 10 });
      await Promise.all([p1, p2, p3]);

      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('store 可以通过 setState 手动重置所有字段', () => {
      useCheckInStore.setState({
        todayCheckIns: [mockCheckIn],
        loading: true,
        isCheckingIn: true,
        totalPoints: 999,
        streak: 99,
      });

      expect(useCheckInStore.getState().totalPoints).toBe(999);
      expect(useCheckInStore.getState().streak).toBe(99);
      expect(useCheckInStore.getState().todayCheckIns).toHaveLength(1);

      // 手动重置
      useCheckInStore.setState({
        todayCheckIns: [],
        loading: false,
        isCheckingIn: false,
        totalPoints: 0,
        streak: 0,
      });

      const state = useCheckInStore.getState();
      expect(state.totalPoints).toBe(0);
      expect(state.streak).toBe(0);
      expect(state.todayCheckIns).toEqual([]);
      expect(state.loading).toBe(false);
      expect(state.isCheckingIn).toBe(false);
    });
  });

  // ── 10. 持久化 / Store 配置验证 ────────────────────────────────────

  describe('Store 配置验证', () => {
    it('store 应使用 zustand create 创建', () => {
      // 验证 store 存在且可访问
      const state = useCheckInStore.getState();
      expect(state).toBeDefined();
      expect(typeof state).toBe('object');
    });

    it('store 应导出 useCheckInStore', () => {
      // 验证模块导出
      expect(typeof useCheckInStore).toBe('function');
      // zustand store 本身是一个函数（hook）
    });

    it('store 状态应该是响应式的（setState 能触发更新）', () => {
      const listener = vi.fn();
      const unsub = useCheckInStore.subscribe(listener);

      useCheckInStore.setState({ totalPoints: 42 });

      expect(listener).toHaveBeenCalled();
      expect(useCheckInStore.getState().totalPoints).toBe(42);

      unsub();
    });
  });
});
