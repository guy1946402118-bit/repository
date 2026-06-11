import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { WeeklyReport } from './WeeklyReport';

const mockCheckIns = [
  { id: '1', date: '2024-01-15T10:00:00Z', category: 'STUDY', points: 10 },
  { id: '2', date: '2024-01-16T10:00:00Z', category: 'HEALTH', points: 15 },
  { id: '3', date: '2024-01-17T10:00:00Z', category: 'STUDY', points: 10 },
];

const mockGoals = [
  { id: '1', title: 'Goal 1', isCompleted: true, updatedAt: '2024-01-16T10:00:00Z' },
  { id: '2', title: 'Goal 2', isCompleted: false },
];

const mockNotes = [
  { id: '1', title: 'Note 1', createdAt: '2024-01-15T10:00:00Z' },
];

describe('WeeklyReport', () => {
  it('renders weekly report', () => {
    render(<WeeklyReport checkIns={mockCheckIns} goals={mockGoals} notes={mockNotes} />);
    
    expect(screen.getByText('📊 周报')).toBeInTheDocument();
  });

  it('displays metric cards', () => {
    render(<WeeklyReport checkIns={mockCheckIns} goals={mockGoals} notes={mockNotes} />);
    
    expect(screen.getByText('打卡次数')).toBeInTheDocument();
    expect(screen.getByText('获得积分')).toBeInTheDocument();
    expect(screen.getByText('连续天数')).toBeInTheDocument();
    expect(screen.getByText('完成目标')).toBeInTheDocument();
  });

  it('displays daily breakdown section', () => {
    render(<WeeklyReport checkIns={mockCheckIns} goals={mockGoals} notes={mockNotes} />);
    
    expect(screen.getByText('每日打卡分布')).toBeInTheDocument();
  });

  it('has week navigation buttons', () => {
    render(<WeeklyReport checkIns={mockCheckIns} goals={mockGoals} notes={mockNotes} />);
    
    expect(screen.getByText('← 上周')).toBeInTheDocument();
    expect(screen.getByText('下周 →')).toBeInTheDocument();
  });

  it('navigates to previous week', () => {
    render(<WeeklyReport checkIns={mockCheckIns} goals={mockGoals} notes={mockNotes} />);
    
    fireEvent.click(screen.getByText('← 上周'));
    
    expect(screen.getByText('📊 周报')).toBeInTheDocument();
  });

  it('handles empty data', () => {
    render(<WeeklyReport checkIns={[]} goals={[]} notes={[]} />);
    
    expect(screen.getByText('📊 周报')).toBeInTheDocument();
  });
});
