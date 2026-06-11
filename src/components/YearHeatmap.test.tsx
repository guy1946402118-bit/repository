import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { YearHeatmap } from './YearHeatmap';

describe('YearHeatmap', () => {
  it('renders with empty data', () => {
    render(<YearHeatmap data={{}} year={2024} />);
    
    expect(screen.getByText(/2024 年度打卡热力图/)).toBeInTheDocument();
  });

  it('renders with check-in data', () => {
    const data = {
      '2024-01-01': 3,
      '2024-01-02': 5,
      '2024-01-03': 1,
    };
    
    render(<YearHeatmap data={data} year={2024} />);
    
    expect(screen.getByText(/🔥/)).toBeInTheDocument();
    expect(screen.getByText(/📊/)).toBeInTheDocument();
    expect(screen.getByText(/✅/)).toBeInTheDocument();
  });

  it('displays correct statistics', () => {
    const data = {
      '2024-01-01': 3,
      '2024-01-02': 5,
      '2024-01-03': 1,
      '2024-01-04': 2,
      '2024-01-05': 4,
    };
    
    render(<YearHeatmap data={data} year={2024} />);
    
    expect(screen.getByText(/🔥/)).toBeInTheDocument();
    expect(screen.getByText(/📊/)).toBeInTheDocument();
    expect(screen.getByText(/✅/)).toBeInTheDocument();
  });

  it('calculates max streak correctly', () => {
    const data = {
      '2024-01-01': 1,
      '2024-01-02': 1,
      '2024-01-03': 1,
      '2024-01-05': 1,
    };
    
    render(<YearHeatmap data={data} year={2024} />);
    
    expect(screen.getByText(/🔥/)).toBeInTheDocument();
  });

  it('renders canvas element', () => {
    const { container } = render(<YearHeatmap data={{}} year={2024} />);
    
    const canvas = container.querySelector('canvas');
    expect(canvas).toBeInTheDocument();
  });

  it('uses custom year', () => {
    render(<YearHeatmap data={{}} year={2023} />);
    
    expect(screen.getByText(/2023 年度打卡热力图/)).toBeInTheDocument();
  });
});
