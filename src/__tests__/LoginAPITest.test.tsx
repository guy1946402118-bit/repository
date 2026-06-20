import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import _React from 'react';

// ════════════════════════════════════════════════════════════════════════════
//  A. ApiClient Error Handling Tests
// ════════════════════════════════════════════════════════════════════════════
describe('Login API – A. ApiClient Error Handling', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  // ── HTTP error status codes ────────────────────────────────────────────

  it('401 Unauthorized – wrong password throws Error with "HTTP 401" or server message', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Invalid credentials' }), { status: 401 })
    );

    const { authApi } = await import('../lib/api');
    await expect(authApi.login('user', 'wrong')).rejects.toThrow();
  });

  it('403 Forbidden – account locked throws Error', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Account locked' }), { status: 403 })
    );

    const { authApi } = await import('../lib/api');
    await expect(authApi.login('user', 'pass')).rejects.toThrow();
  });

  it('404 Not Found – endpoint missing throws Error with "HTTP 404"', async () => {
    const mockFetch = vi.mocked(fetch);
    // Use plain text body (no JSON error field) so ApiClient falls back to "HTTP 404"
    mockFetch.mockResolvedValueOnce(
      new Response('Not Found', { status: 404 })
    );

    const { authApi } = await import('../lib/api');
    await expect(authApi.login('user', 'pass')).rejects.toThrow(/HTTP 404: Not Found/);
  });

  it('500 Internal Server Error – server crash throws Error with "HTTP 500" or server message', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Internal server error' }), { status: 500 })
    );

    const { authApi } = await import('../lib/api');
    await expect(authApi.login('user', 'pass')).rejects.toThrow();
  });

  it('502 Bad Gateway – proxy/backend down throws Error with "HTTP 502"', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response('Bad Gateway', { status: 502 })
    );

    const { authApi } = await import('../lib/api');
    await expect(authApi.login('user', 'pass')).rejects.toThrow(/HTTP 502: Bad Gateway/);
  });

  it('503 Service Unavailable – maintenance throws Error with "HTTP 503"', async () => {
    const mockFetch = vi.mocked(fetch);
    // Plain text body → falls back to "HTTP 503: <text>"
    mockFetch.mockResolvedValueOnce(
      new Response('Service Unavailable', { status: 503 })
    );

    const { authApi } = await import('../lib/api');
    await expect(authApi.login('user', 'pass')).rejects.toThrow(/HTTP 503/);
  });

  // ── Network-level errors ──────────────────────────────────────────────

  it('Network error (ECONNREFUSED) – TypeError propagates as Error', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const { authApi } = await import('../lib/api');
    await expect(authApi.login('user', 'pass')).rejects.toThrow(Error);
  });

  it('Network timeout – AbortError propagates', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockRejectedValueOnce(new DOMException('The operation was aborted', 'AbortError'));

    const { authApi } = await import('../lib/api');
    await expect(authApi.login('user', 'pass')).rejects.toThrow();
  });

  // ── Edge-case response bodies ────────────────────────────────────────

  it('Empty response body (status ok but empty text) returns null', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(new Response('', { status: 200 }));

    const { authApi } = await import('../lib/api');
    const result = await authApi.login('user', 'pass');
    expect(result).toBeNull();
  });

  it('Malformed JSON response (ok status but invalid JSON) throws SyntaxError', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response('this is not json{!!', { status: 200 })
    );

    const { authApi } = await import('../lib/api');
    await expect(authApi.login('user', 'pass')).rejects.toThrow(SyntaxError);
  });

  // ── Error body field extraction ──────────────────────────────────────

  it('Custom error with "error" field extracts that message', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Invalid credentials' }), { status: 401 })
    );

    const { authApi } = await import('../lib/api');
    await expect(authApi.login('user', 'wrong')).rejects.toThrow('Invalid credentials');
  });

  it('Error with "message" field extracts that message', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Account locked' }), { status: 403 })
    );

    const { authApi } = await import('../lib/api');
    await expect(authApi.login('user', 'pass')).rejects.toThrow('Account locked');
  });

  it('Error with both "error" and "message" fields prefers "error"', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: 'Preferred error msg', message: 'Fallback message' }),
        { status: 401 }
      )
    );

    const { authApi } = await import('../lib/api');
    await expect(authApi.login('user', 'pass')).rejects.toThrow('Preferred error msg');
  });

  it('Non-JSON error body text shows "HTTP <status>: <text>"', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response('Gateway Timeout', { status: 502 })
    );

    const { authApi } = await import('../lib/api');
    await expect(authApi.login('user', 'pass')).rejects.toThrow(/HTTP 502: Gateway Timeout/);
  });

  // ── Authorization header ─────────────────────────────────────────────

  it('Token is sent in Authorization header as "Bearer xxx" when set', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ token: 'abc-123', user: { name: 'Ian' }, isAdmin: false }), { status: 200 })
    );

    const { api, authApi } = await import('../lib/api');
    api.setToken('my-secret-token');

    await authApi.login('user', 'pass');

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const callArgs = mockFetch.mock.calls[0] as [RequestInfo | URL, RequestInit?];
    const headers = callArgs[1]?.headers as Record<string, string>;
    expect(headers).toBeDefined();
    expect(headers['Authorization']).toBe('Bearer my-secret-token');
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  B. userStore Login State Management Tests
// ════════════════════════════════════════════════════════════════════════════
describe('Login API – B. userStore State Management', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn());
    // Re-import the store module to get a fresh instance (clears persist state)
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('initial state has currentUser=null, isAdmin=false, isLoading=true', async () => {
    const { useUserStore } = await import('../stores/userStore');
    const { result } = renderHook(() => useUserStore());

    expect(result.current.currentUser).toBeNull();
    expect(result.current.isAdmin).toBe(false);
    expect(result.current.isLoading).toBe(true);
  });

  it('userLogin success sets currentUser and saves token to localStorage', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ token: 'token-xyz', user: { id: 'u1', name: 'Ian', points: 0 } }),
        { status: 200 }
      )
    );

    const { useUserStore } = await import('../stores/userStore');
    const { result } = renderHook(() => useUserStore());

    await act(async () => {
      await result.current.userLogin('Ian', 'password123');
    });

    expect(result.current.currentUser).toEqual({ id: 'u1', name: 'Ian', points: 0 });
    expect(result.current.isAdmin).toBe(false);
    expect(localStorage.getItem('auth_token')).toBe('token-xyz');
  });

  it('userLogin failure keeps currentUser null and throws error', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Wrong password' }), { status: 401 })
    );

    const { useUserStore } = await import('../stores/userStore');
    const { result } = renderHook(() => useUserStore());

    await expect(
      act(async () => {
        await result.current.userLogin('Ian', 'wrong');
      })
    ).rejects.toThrow();

    expect(result.current.currentUser).toBeNull();
  });

  it('adminLogin success sets isAdmin=true', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          token: 'admin-token',
          user: { id: 'a1', name: 'Admin', role: 'ADMIN', points: 100 },
        }),
        { status: 200 }
      )
    );

    const { useUserStore } = await import('../stores/userStore');
    const { result } = renderHook(() => useUserStore());

    await act(async () => {
      await result.current.adminLogin('admin', 'secret');
    });

    expect(result.current.isAdmin).toBe(true);
    expect(result.current.currentUser).toEqual({ id: 'a1', name: 'Admin', role: 'ADMIN', points: 100 });
    expect(localStorage.getItem('auth_token')).toBe('admin-token');
  });

  it('logout clears state and removes localStorage keys', async () => {
    // First login successfully
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ token: 'tok', user: { id: 'u1', name: 'X' } }),
        { status: 200 }
      )
    );

    const { useUserStore } = await import('../stores/userStore');
    const { result } = renderHook(() => useUserStore());

    await act(async () => {
      await result.current.userLogin('X', 'p');
    });
    expect(result.current.currentUser).not.toBeNull();

    // Mock window.location.href for logout redirect
    const originalLocation = window.location;
    delete (window as unknown as Record<string, unknown>).location;
    window.location = { ...originalLocation, href: '' } as unknown as Location;

    act(() => {
      result.current.logout();
    });

    expect(result.current.currentUser).toBeNull();
    expect(result.current.isAdmin).toBe(false);
    expect(localStorage.getItem('auth_token')).toBeNull();

    // Restore location
    window.location = originalLocation;
  });

  it('setToken / getToken roundtrip – token stored and retrievable from localStorage', async () => {
    const { api } = await import('../lib/api');

    api.setToken('roundtrip-test-token');
    const retrieved = api.getToken();

    expect(retrieved).toBe('roundtrip-test-token');
    expect(localStorage.getItem('auth_token')).toBe('roundtrip-test-token');

    // Verify localStorage was written independently
    expect(localStorage.getItem('auth_token')).toBe('roundtrip-test-token');
  });
});
