import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PomodoroTimer } from './PomodoroTimer';

// Mock i18n — 返回中文文本以匹配组件的 t() 调用
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => ({
      'focus.modeWorking': '专注中',
      'focus.modeBreak': '休息中',
      'focus.modeLongBreak': '长休息',
      'focus.pomodoroComplete': '番茄钟完成！',
      'focus.pomodoroPoints': '积分',
      'focus.pomodoroCount': '已完成 #{{count}} 个番茄',
      'focus.breakOver': '休息结束',
      'focus.breakOverMsg': '回到工作模式吧！',
      'focus.focusingDot': '●',
      'focus.startFocus': '开始专注',
      'focus.pauseBtn': '暂停',
      'focus.resetBtn': '重置',
      'focus.resumeBtn': '继续',
      'focus.pomodoroUnit': '个番茄',
      'focus.minutesUnit': '分钟',
      'focus.skipBtn': '跳过',
      'common.points': '积分',
    }[key] || key),
    i18n: { language: 'zh', changeLanguage: vi.fn() },
  }),
}));

const mockOnSessionComplete = vi.fn();

describe('PomodoroTimer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders with default work mode', () => {
    render(<PomodoroTimer onSessionComplete={mockOnSessionComplete} />);
    
    expect(screen.getByText('专注中')).toBeInTheDocument();
    expect(screen.getByText(/开始专注/)).toBeInTheDocument();
  });

  it('starts timer when start button is clicked', () => {
    render(<PomodoroTimer onSessionComplete={mockOnSessionComplete} />);
    
    const startButton = screen.getByText(/开始专注/);
    fireEvent.click(startButton);
    
    expect(screen.getByText(/暂停/)).toBeInTheDocument();
  });

  it('pauses timer when pause button is clicked', () => {
    render(<PomodoroTimer onSessionComplete={mockOnSessionComplete} />);
    
    fireEvent.click(screen.getByText(/开始专注/));
    fireEvent.click(screen.getByText(/暂停/));
    
    expect(screen.getByText(/继续/)).toBeInTheDocument();
  });

  it('resumes timer when continue button is clicked', () => {
    render(<PomodoroTimer onSessionComplete={mockOnSessionComplete} />);
    
    fireEvent.click(screen.getByText(/开始专注/));
    fireEvent.click(screen.getByText(/暂停/));
    fireEvent.click(screen.getByText(/继续/));
    
    expect(screen.getByText(/暂停/)).toBeInTheDocument();
  });

  it('displays session stats correctly', () => {
    render(<PomodoroTimer onSessionComplete={mockOnSessionComplete} />);
    
    expect(screen.getByText(/番茄/)).toBeInTheDocument();
    expect(screen.getByText(/分钟/)).toBeInTheDocument();
    expect(screen.getByText(/积分/)).toBeInTheDocument();
  });

  it('uses custom work minutes', () => {
    render(
      <PomodoroTimer 
        onSessionComplete={mockOnSessionComplete} 
        defaultWorkMinutes={30}
      />
    );
    
    expect(screen.getByText('30:00')).toBeInTheDocument();
  });

  it('shows skip button when timer is running', () => {
    render(<PomodoroTimer onSessionComplete={mockOnSessionComplete} />);
    
    fireEvent.click(screen.getByText(/开始专注/));
    
    expect(screen.getByText(/跳过/)).toBeInTheDocument();
  });
});
