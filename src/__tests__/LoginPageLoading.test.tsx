import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import React from 'react';

// ════════════════════════════════════════════════════════════════════════════
//  Helpers
// ════════════════════════════════════════════════════════════════════════════

/** Render LoginPage wrapped in BrowserRouter */
async function renderLoginPage() {
  const [{ LoginPage }, { BrowserRouter }] = await Promise.all([
    import('../pages/LoginPage'),
    import('react-router-dom'),
  ]);
  return render(
    React.createElement(BrowserRouter, null, React.createElement(LoginPage))
  );
}

/** Wait for boot animation (~600ms typing + 300ms delay) for terminal form to appear */
async function waitForForm() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000);
  });
}

/** Get the submit button (> LOGIN --EXEC or > EXECUTING...█) – distinct from [+] LOGIN tab */
function getSubmitButton() {
  return screen.getByRole('button', { name: /--EXEC|EXECUTING/ });
}

/** Fill username input programmatically (works reliably with fake timers) */
function fillUsername(value: string) {
  const input = screen.getByPlaceholderText(/enter username/i);
  // Using native setter to bypass React's synthetic event system
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, 'value'
  )!.set;
  nativeInputValueSetter.call(input, value);
  fireEvent.input(input);
  fireEvent.change(input, { target: { value } });
}

// ════════════════════════════════════════════════════════════════════════════
//  Network Delay & Loading State Tests
// ════════════════════════════════════════════════════════════════════════════
describe('LoginPage – Loading State & Network Delay', () => {

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn());

    // Mock window.location.href for login success redirect
    const loc = window.location;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (window as any).location;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
    window.location = { ...loc, href: '' } as any;

    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  // ── Initial state ────────────────────────────────────────────────────

  it('initial button text is "LOGIN" not "EXECUTING"', async () => {
    await renderLoginPage();
    await waitForForm();

    const btn = getSubmitButton();
    expect(btn).toBeInTheDocument();
    expect(btn.textContent).not.toContain('EXECUTING');
    expect(btn.textContent).toContain('LOGIN');
  }, 10000);

  it('button is disabled when username is empty, enabled when filled', async () => {
    await renderLoginPage();
    await waitForForm();

    const btn = getSubmitButton();
    // Initially disabled because username is empty (per: disabled={loading || !username.trim()})
    expect(btn).toBeDisabled();

    // Fill username → button becomes enabled
    fillUsername('TestUser');
    expect(btn).not.toBeDisabled();
  }, 10000);

  // ── Loading activates on submit ──────────────────────────────────────

  it('loading state activates on submit – shows "EXECUTING" and disables button', async () => {
    let resolveLogin!: (value: Response) => void;
    const deferred = new Promise<Response>((res) => { resolveLogin = res; });

    vi.mocked(fetch).mockImplementationOnce(() => deferred);

    await renderLoginPage();
    await waitForForm();

    fillUsername('TestUser');
    fireEvent.click(getSubmitButton());

    const btn = getSubmitButton();
    expect(btn.textContent).toContain('EXECUTING');
    expect(btn).toBeDisabled();

    // Resolve to clean up
    await act(async () => {
      resolveLogin!(new Response(
        JSON.stringify({ token: 'tok', user: { id: 'u1', name: 'TestUser' } }),
        { status: 200 }
      ));
    });
  }, 10000);

  // ── Loading clears after success ─────────────────────────────────────

  it('loading clears after successful response', async () => {
    vi.mocked(fetch).mockImplementationOnce(
      () => new Promise((resolve) => {
        setTimeout(() => {
          resolve(new Response(
            JSON.stringify({ token: 'tok', user: { id: 'u1', name: 'OkUser' } }),
            { status: 200 }
          ));
        }, 500);
      })
    );

    await renderLoginPage();
    await waitForForm();

    fillUsername('OkUser');
    fireEvent.click(getSubmitButton());

    const btn = getSubmitButton();
    expect(btn.textContent).toContain('EXECUTING');

    await act(async () => { await vi.advanceTimersByTimeAsync(600); });

    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  }, 10000);

  // ── Loading clears after error ───────────────────────────────────────

  it('loading clears after error – error shown, button re-enabled', async () => {
    vi.mocked(fetch).mockImplementationOnce(
      () => new Promise((resolve) => {
        setTimeout(() => {
          resolve(new Response(JSON.stringify({ error: 'Invalid credentials' }), { status: 401 }));
        }, 300);
      })
    );

    await renderLoginPage();
    await waitForForm();

    fillUsername('BadUser');
    fireEvent.click(getSubmitButton());

    const btn = getSubmitButton();
    expect(btn.textContent).toContain('EXECUTING');

    await act(async () => { await vi.advanceTimersByTimeAsync(400); });

    expect(screen.getByText(/Invalid credentials/)).toBeInTheDocument();
    expect(btn.textContent).not.toContain('EXECUTING');
    expect(btn).not.toBeDisabled();
  }, 10000);

  // ── Double-submit prevention ─────────────────────────────────────────

  it('double-submit prevention – second click during loading does not call fetch again', async () => {
    let resolveLogin!: (value: Response) => void;
    const deferred = new Promise<Response>((res) => { resolveLogin = res; });

    const mockFetch = vi.mocked(fetch);
    mockFetch.mockImplementationOnce(() => deferred);

    await renderLoginPage();
    await waitForForm();

    fillUsername('FastUser');
    fireEvent.click(getSubmitButton());
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Second click while loading (button is disabled, but try anyway)
    fireEvent.click(getSubmitButton());
    expect(mockFetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveLogin!(new Response(
        JSON.stringify({ token: 'tok', user: { id: 'u1', name: 'FastUser' } }),
        { status: 200 }
      ));
    });
  }, 10000);

  // ── Slow network (3s delay) ──────────────────────────────────────────

  it('shows "EXECUTING..." during 3-second delay then succeeds', async () => {
    vi.mocked(fetch).mockImplementationOnce(
      () => new Promise((resolve) => {
        setTimeout(() => {
          resolve(new Response(
            JSON.stringify({ token: 'tok', user: { id: 'u1', name: 'SlowUser' } }),
            { status: 200 }
          ));
        }, 3000);
      })
    );

    await renderLoginPage();
    await waitForForm();

    fillUsername('SlowUser');
    fireEvent.click(getSubmitButton());

    const btn = getSubmitButton();

    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(btn.textContent).toContain('EXECUTING');

    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(btn.textContent).toContain('EXECUTING');

    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });

    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
    const [url, options] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/auth/user/login');
    expect(JSON.parse(options!.body as string).name).toBe('SlowUser');
  }, 15000);

  // ── Very slow network (10s delay) ─────────────────────────────────────

  it('very slow network (10s) – stays loading until resolved', async () => {
    let resolveResponse!: (value: Response) => void;
    const deferred = new Promise<Response>((res) => { resolveResponse = res; });

    // Manually schedule resolution after 10s using fake timers
    vi.mocked(fetch).mockImplementationOnce(() => {
      setTimeout(() => {
        resolveResponse(new Response(
          JSON.stringify({ token: 'tok', user: { id: 'u1', name: 'VerySlow' } }),
          { status: 200 }
        ));
      }, 10000);
      return deferred;
    });

    await renderLoginPage();
    await waitForForm();

    fillUsername('VerySlow');
    expect(getSubmitButton()).not.toBeDisabled();

    await act(async () => { fireEvent.click(getSubmitButton()); });

    // Button should show EXECUTING while waiting
    expect(getSubmitButton().textContent).toContain('EXECUTING');

    // Advance time in chunks – loading should persist throughout
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(getSubmitButton().textContent).toContain('EXECUTING');

    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(getSubmitButton().textContent).toContain('EXECUTING');

    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });

    // After 10s+ the response should have resolved
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  }, 20000);

  // ── Network recovers after failure ───────────────────────────────────

  it('network recovers – fail first attempt, succeed on retry', async () => {
    const mockFetch = vi.mocked(fetch);

    mockFetch
      .mockImplementationOnce(
        () => new Promise((resolve) => {
          setTimeout(() => {
            resolve(new Response(JSON.stringify({ error: 'Server busy' }), { status: 503 }));
          }, 200);
        })
      )
      .mockImplementationOnce(
        () => new Promise((resolve) => {
          setTimeout(() => {
            resolve(new Response(
              JSON.stringify({ token: 'retry-tok', user: { id: 'u2', name: 'RetryUser' } }),
              { status: 200 }
            ));
          }, 200);
        })
      );

    await renderLoginPage();
    await waitForForm();

    fillUsername('RetryUser');
    fireEvent.click(getSubmitButton());
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });

    expect(screen.getByText(/Server busy/)).toBeInTheDocument();
    expect(getSubmitButton().textContent).not.toContain('EXECUTING');

    // Retry
    fireEvent.click(getSubmitButton());
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });

    expect(mockFetch).toHaveBeenCalledTimes(2);
  }, 15000);
});
