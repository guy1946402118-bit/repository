import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ════════════════════════════════════════════════════════════════════════════
//  API Client Unit Tests
//  覆盖 ApiClient 类的核心功能：请求方法、错误处理、token 管理
// ════════════════════════════════════════════════════════════════════════════
describe('ApiClient', () => {
  let api: typeof import('../lib/api').api;
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.stubGlobal('fetch', vi.fn());
    localStorage.clear();
    // 动态导入获取新的模块实例（清除缓存状态）
    vi.resetModules();
    const module = await import('../lib/api');
    api = module.api;
    mockFetch = vi.mocked(fetch);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  // ── 1. 基础 URL 配置验证 ──────────────────────────────────────────────

  it('1. 应使用 /api 作为基础 URL 前缀', async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ data: 'ok' }), { status: 200 }));
    await api.get('/test');
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toMatch(/^\/api\//);
  });

  it('2. GET 请求成功响应应正确解析 JSON 数据', async () => {
    const responseData = { id: 1, name: 'test' };
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify(responseData), { status: 200 })
    );
    const result = await api.get<typeof responseData>('/data');
    expect(result).toEqual(responseData);
  });

  it('3. POST 请求应将 body 序列化为 JSON 发送', async () => {
    const postData = { title: 'hello', content: 'world' };
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true }), { status: 200 })
    );
    await api.post('/notes', postData);
    const callArgs = mockFetch.mock.calls[0] as [string, RequestInit?];
    expect(callArgs[1]?.method).toBe('POST');
    expect(callArgs[1]?.body).toBe(JSON.stringify(postData));
  });

  // ── 4. 401 错误处理 ───────────────────────────────────────────────────

  it('4. 401 错误应抛出包含错误信息的 Error', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 })
    );
    await expect(api.get('/protected')).rejects.toThrow('Unauthorized');
  });

  it('5. 403 权限错误应抛出 Error', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 })
    );
    await expect(api.get('/admin')).rejects.toThrow('Forbidden');
  });

  it('6. 500 服务器错误应抛出 Error', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Internal Server Error' }), { status: 500 })
    );
    await expect(api.get('/crash')).rejects.toThrow();
  });

  // ── 7. 网络断开处理 ──────────────────────────────────────────────────

  it('7. 网络断开 (TypeError) 应传播为 Error', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(api.get('/data')).rejects.toThrow(TypeError);
  });

  it('8. 请求超时 (AbortError) 应传播错误', async () => {
    mockFetch.mockRejectedValueOnce(
      new DOMException('The operation was aborted', 'AbortError')
    );
    await expect(api.get('/data')).rejects.toThrow();
  });

  // ── 9. Token 管理 ─────────────────────────────────────────────────────

  it('9. 设置 token 后应自动附加到 Authorization header', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: 'ok' }), { status: 200 })
    );
    api.setToken('test-token-123');
    await api.get('/secure');
    const callArgs = mockFetch.mock.calls[0] as [string, RequestInit?];
    const headers = callArgs[1]?.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer test-token-123');
  });

  it('10. 无 token 时不应附加 Authorization header', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: 'ok' }), { status: 200 })
    );
    // 不设置 token
    await api.get('/public');
    const callArgs = mockFetch.mock.calls[0] as [string, RequestInit?];
    const headers = callArgs[1]?.headers as Record<string, string>;
    expect(headers['Authorization']).toBeUndefined();
  });

  // ── 11. 响应数据处理 ──────────────────────────────────────────────────

  it('11. 空响应体应返回 null', async () => {
    mockFetch.mockResolvedValueOnce(new Response('', { status: 200 }));
    const result = await api.get('/empty');
    expect(result).toBeNull();
  });

  it('12. 仅含空白字符的响应体应返回 null', async () => {
    mockFetch.mockResolvedValueOnce(new Response('   ', { status: 200 }));
    const result = await api.get('/whitespace');
    expect(result).toBeNull();
  });

  it('13. 无效 JSON 响应应抛出 SyntaxError', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response('not-json-{!!', { status: 200 })
    );
    await expect(api.get('/bad-json')).rejects.toThrow(SyntaxError);
  });

  // ── 14. HTTP 方法存在性验证 ──────────────────────────────────────────

  it('14. api 实例应具有 get/post/put/delete 方法', async () => {
    expect(typeof api.get).toBe('function');
    expect(typeof api.post).toBe('function');
    expect(typeof api.put).toBe('function');
    expect(typeof api.delete).toBe('function');
  });

  it('15. PUT 请求应正确发送数据和 method', async () => {
    const updateData = { name: 'updated' };
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify(updateData), { status: 200 })
    );
    await api.put('/resource/1', updateData);
    const callArgs = mockFetch.mock.calls[0] as [string, RequestInit?];
    expect(callArgs[1]?.method).toBe('PUT');
    expect(callArgs[1]?.body).toBe(JSON.stringify(updateData));
  });

  it('16. DELETE 请求应发送正确的 method', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true }), { status: 200 })
    );
    await api.delete('/resource/1');
    const callArgs = mockFetch.mock.calls[0] as [string, RequestInit?];
    expect(callArgs[1]?.method).toBe('DELETE');
  });

  // ── 17. Token 持久化与读取 ────────────────────────────────────────────

  it('17. setToken 应将 token 存储到 localStorage', () => {
    api.setToken('persisted-token');
    expect(localStorage.getItem('auth_token')).toBe('persisted-token');
  });

  it('18. getToken 应能从 localStorage 读取 token', () => {
    localStorage.setItem('auth_token', 'stored-token');
    // api 是 freshly imported 的实例，内存中 token 为 null
    // getToken 应从 localStorage 回退读取
    const retrieved = api.getToken();
    expect(retrieved).toBe('stored-token');
  });

  it('19. setToken(null) 应清除 localStorage 中的 token', () => {
    api.setToken('some-token');
    expect(localStorage.getItem('auth_token')).toBe('some-token');
    api.setToken(null);
    expect(localStorage.getItem('auth_token')).toBeNull();
  });

  // ── 20. 错误响应体解析优先级 ──────────────────────────────────────────

  it('20. 错误响应中 error 字段优先于 message 字段', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: 'primary-error', message: 'secondary-msg' }),
        { status: 400 }
      )
    );
    await expect(api.get('/err')).rejects.toThrow('primary-error');
  });

  it('21. 非 JSON 错误响应应附加原始文本到错误消息', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response('Raw error text', { status: 502 })
    );
    await expect(api.get('/down')).rejects.toThrow(/HTTP 502: Raw error text/);
  });

  // ── 22. Content-Type header ────────────────────────────────────────────

  it('22. 所有请求默认应携带 Content-Type: application/json header', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response('{}', { status: 200 })
    );
    await api.get('/check-header');
    const callArgs = mockFetch.mock.calls[0] as [string, RequestInit?];
    const headers = callArgs[1]?.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
  });
});
