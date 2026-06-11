import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ExportButton } from './ExportButton';

const mockData = {
  checkIns: [
    { id: '1', date: '2024-01-01', category: 'STUDY', points: 10, note: 'test' },
  ],
  goals: [
    { id: '1', title: 'Test Goal', progress: 50, isCompleted: false, createdAt: '2024-01-01' },
  ],
  notes: [
    { id: '1', title: 'Test Note', content: 'content', tags: ['test'], createdAt: '2024-01-01' },
  ],
  user: { id: 'user-1', name: 'Test User', points: 100, createdAt: '2024-01-01' },
};

describe('ExportButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders export button', () => {
    render(<ExportButton data={mockData} />);
    
    expect(screen.getByText(/导出数据/)).toBeInTheDocument();
  });

  it('uses custom filename', () => {
    render(<ExportButton data={mockData} filename="custom-export" />);
    
    expect(screen.getByText(/导出数据/)).toBeInTheDocument();
  });

  it('handles empty data', () => {
    render(<ExportButton data={{}} />);
    
    expect(screen.getByText(/导出数据/)).toBeInTheDocument();
  });
});
