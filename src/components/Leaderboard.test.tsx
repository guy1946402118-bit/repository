import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Leaderboard } from './Leaderboard';

const mockCurrentUser = {
  id: 'user-1',
  name: 'Test User',
  points: 100,
};

const mockRankings = [
  { id: 'user-1', name: 'Test User', points: 100, checkIns: 10, streak: 5 },
  { id: 'user-2', name: 'Other User', points: 200, checkIns: 20, streak: 10 },
  { id: 'user-3', name: 'Third User', points: 50, checkIns: 5, streak: 3 },
];

const mockFetch = vi.fn();

describe('Leaderboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ rankings: mockRankings }),
    });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).fetch = mockFetch;
  });

  it('renders leaderboard', async () => {
    render(<Leaderboard currentUser={mockCurrentUser} />);
    
    await waitFor(() => {
      expect(screen.getByText('🏆 排行榜')).toBeInTheDocument();
    });
  });

  it('displays timeframe buttons', async () => {
    render(<Leaderboard currentUser={mockCurrentUser} />);
    
    await waitFor(() => {
      expect(screen.getByText('本周')).toBeInTheDocument();
      expect(screen.getByText('本月')).toBeInTheDocument();
      expect(screen.getByText('总榜')).toBeInTheDocument();
    });
  });

  it('clicks timeframe button without error', async () => {
    render(<Leaderboard currentUser={mockCurrentUser} />);
    
    await waitFor(() => {
      expect(screen.getByText('本周')).toBeInTheDocument();
    });
    
    const monthButton = screen.getByText('本月');
    expect(monthButton).toBeInTheDocument();
    fireEvent.click(monthButton);
  });

  it('fetches data on mount', async () => {
    render(<Leaderboard currentUser={mockCurrentUser} />);
    
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalled();
    });
  });

  it('handles fetch error gracefully', async () => {
    mockFetch.mockRejectedValue(new Error('Network error'));
    
    render(<Leaderboard currentUser={mockCurrentUser} />);
    
    await waitFor(() => {
      expect(screen.getByText('🏆 排行榜')).toBeInTheDocument();
    });
  });

  it('works without current user', async () => {
    render(<Leaderboard />);
    
    await waitFor(() => {
      expect(screen.getByText('🏆 排行榜')).toBeInTheDocument();
    });
  });
});
