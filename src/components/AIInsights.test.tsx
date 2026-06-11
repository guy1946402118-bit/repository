import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AIInsights } from './AIInsights';

const mockCheckInData = [
  { date: '2024-01-01', category: 'STUDY', points: 10 },
  { date: '2024-01-02', category: 'HEALTH', points: 15 },
  { date: '2024-01-03', category: 'STUDY', points: 10 },
];

const mockWeeklyStats = {
  totalCheckIns: 10,
  totalPoints: 100,
  categoryBreakdown: { STUDY: 5, HEALTH: 3, WORK: 2 },
  streak: 5,
  avgPerDay: 1.4,
  bestDay: { date: '2024-01-15', count: 3 },
  worstDay: { date: '2024-01-16', count: 0 },
};

describe('AIInsights', () => {
  it('renders with no data', () => {
    render(<AIInsights checkInData={[]} />);
    
    expect(screen.getByText('暂无数据，开始打卡后将生成智能洞察')).toBeInTheDocument();
  });

  it('renders with weekly stats', () => {
    render(<AIInsights checkInData={mockCheckInData} weeklyStats={mockWeeklyStats} />);
    
    expect(screen.getByText('🤖 AI 成长洞察')).toBeInTheDocument();
    expect(screen.getByText(/综合评分/)).toBeInTheDocument();
  });

  it('displays stat cards correctly', () => {
    render(<AIInsights checkInData={mockCheckInData} weeklyStats={mockWeeklyStats} />);
    
    expect(screen.getByText('本周打卡')).toBeInTheDocument();
    expect(screen.getByText('获得积分')).toBeInTheDocument();
    expect(screen.getByText('连续天数')).toBeInTheDocument();
    expect(screen.getByText('日均打卡')).toBeInTheDocument();
  });

  it('displays category breakdown', () => {
    render(<AIInsights checkInData={mockCheckInData} weeklyStats={mockWeeklyStats} />);
    
    expect(screen.getByText('分类分布')).toBeInTheDocument();
  });

  it('shows achievement for streak >= 7', () => {
    const statsWithLongStreak = {
      ...mockWeeklyStats,
      streak: 10,
    };
    
    render(<AIInsights checkInData={mockCheckInData} weeklyStats={statsWithLongStreak} />);
    
    expect(screen.getByText(/连续打卡达人/)).toBeInTheDocument();
  });

  it('shows high performance badge for avg >= 3', () => {
    const highPerfStats = {
      ...mockWeeklyStats,
      avgPerDay: 4.5,
    };
    
    render(<AIInsights checkInData={mockCheckInData} weeklyStats={highPerfStats} />);
    
    expect(screen.getByText(/高效能者/)).toBeInTheDocument();
  });

  it('shows suggestion for low avg', () => {
    const lowPerfStats = {
      ...mockWeeklyStats,
      avgPerDay: 0.5,
    };
    
    render(<AIInsights checkInData={mockCheckInData} weeklyStats={lowPerfStats} />);
    
    expect(screen.getByText(/提升空间/)).toBeInTheDocument();
  });

  it('compares with previous week', () => {
    const previousStats = {
      ...mockWeeklyStats,
      totalCheckIns: 5,
    };
    
    render(
      <AIInsights 
        checkInData={mockCheckInData} 
        weeklyStats={mockWeeklyStats}
        previousWeekStats={previousStats}
      />
    );
    
    expect(screen.getByText(/进步显著/)).toBeInTheDocument();
  });
});
