import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    // 使用 jsdom 以提供 window/localStorage/document 等浏览器 API
    environment: 'jsdom',
    // 全局加载 jest-dom 匹配器（toBeInTheDocument 等）
    setupFiles: ['./vitest.setup.ts'],
    // 排除 .test.cjs 集成测试脚本（它们是独立 node 脚本，不是 vitest 用例）
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.{idea,git,cache,output,temp}/**',
      '**/*.test.cjs', // ← 关键：独立集成测试，由 `node xxx.cjs` 直接运行
    ],
  },
});
