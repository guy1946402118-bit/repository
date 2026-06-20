/**
 * Vitest 全局 setup
 * 注入 @testing-library/jest-dom 匹配器（toBeInTheDocument 等）
 * 同时 mock 浏览器环境缺失的 API
 */
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// 自动清理 React Testing Library 渲染的 DOM（每个测试后）
afterEach(() => {
  cleanup();
});

// IntersectionObserver (jsdom 不提供)
class MockIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return []; }
}
const globalScope = globalThis as unknown as Record<string, unknown>;
(globalScope).IntersectionObserver =
  (globalScope).IntersectionObserver || MockIntersectionObserver;

(globalScope).ResizeObserver =
  (globalScope).ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };

// matchMedia (jsdom 不提供)
if (typeof window !== 'undefined' && !window.matchMedia) {
  (window as unknown as Record<string, unknown>).matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}
