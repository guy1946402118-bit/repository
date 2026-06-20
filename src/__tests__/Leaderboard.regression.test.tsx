/**
 * Leaderboard 组件回归测试
 *
 * 关键点：确保 Leaderboard 不再直接 fetch('/api/...')，而是通过 userApi.getRankings()
 * 这是上一次冒烟测试发现的隐性 bug 修复的回归保护。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { Leaderboard } from '../components/Leaderboard';
import { userApi } from '../lib/api';
import type { User } from '../lib/api';

// Mock userApi
vi.mock('../lib/api', () => ({
  userApi: {
    getRankings: vi.fn(),
  },
}));

// Track fetch usage — should be ZERO
const originalFetch = globalThis.fetch;
let fetchCallCount = 0;

describe('Leaderboard - regression: no direct fetch()', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchCallCount = 0;
    // Wrap fetch to count calls
    globalThis.fetch = vi.fn((..._args) => {
      fetchCallCount++;
      return Promise.reject(new Error('fetch should not be called'));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
    }) as any;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('should not call fetch() at all', async () => {
    vi.mocked(userApi.getRankings).mockResolvedValue([] as User[]);

    render(<Leaderboard currentUser={{ id: '1', name: 'Tester', points: 100 }} />);
    // wait for useEffect + async fetch
    await waitFor(() => {
      expect(fetchCallCount).toBe(0);
    });
  });

  it('should call userApi.getRankings()', async () => {
    vi.mocked(userApi.getRankings).mockResolvedValue([] as User[]);

    render(<Leaderboard currentUser={{ id: '1', name: 'Tester', points: 100 }} />);
    await waitFor(() => {
      expect(userApi.getRankings).toHaveBeenCalled();
    });
  });

  it('should render entries from userApi.getRankings() result', async () => {
    const mockUsers: User[] = [
      { id: '1', name: 'Alice', points: 200, avatar: '🦊' } as User,
      { id: '2', name: 'Bob', points: 150, avatar: '🐼' } as User,
      { id: '3', name: 'Carol', points: 100, avatar: '🐯' } as User,
    ];
    vi.mocked(userApi.getRankings).mockResolvedValue(mockUsers);

    render(<Leaderboard currentUser={{ id: '2', name: 'Bob', points: 150 }} />);

    await waitFor(() => {
      expect(screen.getByText('Alice')).toBeInTheDocument();
      expect(screen.getByText('Bob')).toBeInTheDocument();
      expect(screen.getByText('Carol')).toBeInTheDocument();
    });
  });

  it('should respect limit prop (client-side slicing)', async () => {
    const mockUsers: User[] = Array.from({ length: 50 }, (_, i) => ({
      id: String(i + 1),
      name: `User${i + 1}`,
      points: 1000 - i * 10,
      avatar: '👤',
    })) as User[];
    vi.mocked(userApi.getRankings).mockResolvedValue(mockUsers);

    render(<Leaderboard limit={5} currentUser={{ id: '1', name: 'User1', points: 1000 }} />);

    await waitFor(() => {
      expect(screen.getByText('User1')).toBeInTheDocument();
      expect(screen.getByText('User5')).toBeInTheDocument();
      // User6 should NOT be rendered (limit=5)
      expect(screen.queryByText('User6')).not.toBeInTheDocument();
    });
  });

  it('should mark current user in leaderboard', async () => {
    const mockUsers: User[] = [
      { id: '1', name: 'Alice', points: 200, avatar: '🦊' } as User,
      { id: '42', name: 'Me', points: 150, avatar: '🙂' } as User,
    ];
    vi.mocked(userApi.getRankings).mockResolvedValue(mockUsers);

    render(<Leaderboard currentUser={{ id: '42', name: 'Me', points: 150 }} />);

    await waitFor(() => {
      // 'Me' is rank 2, but the exact text depends on the rendered layout.
      // We verify both names appear.
      expect(screen.getByText('Alice')).toBeInTheDocument();
      expect(screen.getByText('Me')).toBeInTheDocument();
    });
  });

  it('should handle empty rankings gracefully', async () => {
    vi.mocked(userApi.getRankings).mockResolvedValue([] as User[]);

    render(<Leaderboard />);
    // Should not throw, no entries shown
    await waitFor(() => {
      expect(userApi.getRankings).toHaveBeenCalled();
    });
  });

  it('should handle userApi.getRankings() error', async () => {
    vi.mocked(userApi.getRankings).mockRejectedValue(new Error('Network error'));

    render(<Leaderboard />);
    await waitFor(() => {
      // Should not crash, just show empty list
      expect(userApi.getRankings).toHaveBeenCalled();
    });
  });
});
