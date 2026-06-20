import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { detectLanguageByIP } from '../i18n/config';

const STORAGE_KEY = 'growth-dashboard-lang';
const GEO_CACHE_KEY = 'growth-dashboard-geo-detected';

/** Helper: create a mock ip-api.com success response */
function ipApiResponse(countryCode: string) {
  return {
    ok: true,
    json: () => Promise.resolve({ status: 'success', countryCode }),
  };
}

/** Helper: create a mock ipapi.co success response */
function ipapiResponse(countryCode: string) {
  return {
    ok: true,
    json: () => Promise.resolve({ country_code: countryCode }),
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ════════════════════════════════════════════════════════════════════════════
//  A. Country Code → Language Mapping Tests
//  (COUNTRY_TO_LANG is private; tested indirectly via mocked API responses)
// ════════════════════════════════════════════════════════════════════════════
describe('IP Language Detection – A. Country Code → Language Mapping', () => {
  it('China maps to zh', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('CN'));
    const result = await detectLanguageByIP();
    expect(result).toBe('zh');
  });

  it('Japan maps to ja', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('JP'));
    const result = await detectLanguageByIP();
    expect(result).toBe('ja');
  });

  it('Korea maps to ko', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('KR'));
    const result = await detectLanguageByIP();
    expect(result).toBe('ko');
  });

  it('Saudi Arabia maps to ar (RTL)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('SA'));
    const result = await detectLanguageByIP();
    expect(result).toBe('ar');
  });

  it('Germany maps to de', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('DE'));
    const result = await detectLanguageByIP();
    expect(result).toBe('de');
  });

  it('Russia maps to ru', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('RU'));
    const result = await detectLanguageByIP();
    expect(result).toBe('ru');
  });

  it('Brazil maps to pt', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('BR'));
    const result = await detectLanguageByIP();
    expect(result).toBe('pt');
  });

  it('Spain maps to es', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('ES'));
    const result = await detectLanguageByIP();
    expect(result).toBe('es');
  });

  it('France maps to fr', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('FR'));
    const result = await detectLanguageByIP();
    expect(result).toBe('fr');
  });

  it('Taiwan maps to zh', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('TW'));
    const result = await detectLanguageByIP();
    expect(result).toBe('zh');
  });

  it('Egypt maps to ar', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('EG'));
    const result = await detectLanguageByIP();
    expect(result).toBe('ar');
  });

  it('USA not in map → returns null/fallback', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('US'));
    const result = await detectLanguageByIP();
    expect(result).toBeNull();
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  B. API Response Parsing Tests
// ════════════════════════════════════════════════════════════════════════════
describe('IP Language Detection – B. API Response Parsing', () => {
  it('ip-api.com success → returns correct language', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('JP'));
    const result = await detectLanguageByIP();
    expect(result).toBe('ja');
  });

  it('ip-api.com failure status → falls through to next API', async () => {
    const mockFetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ status: 'fail' }) })
      .mockResolvedValueOnce(ipapiResponse('SA'));
    vi.spyOn(globalThis, 'fetch').mockImplementation(mockFetch);
    const result = await detectLanguageByIP();
    expect(result).toBe('ar');
  });

  it('ipapi.co success → returns correct language', async () => {
    const mockFetch = vi.fn()
      .mockRejectedValueOnce(new Error('ip-api down'))
      .mockResolvedValueOnce(ipapiResponse('SA'));
    vi.spyOn(globalThis, 'fetch').mockImplementation(mockFetch);
    const result = await detectLanguageByIP();
    expect(result).toBe('ar');
  });

  it('ipapi.co empty country → returns null', async () => {
    const mockFetch = vi.fn()
      .mockRejectedValueOnce(new Error('ip-api down'))
      .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({}) });
    vi.spyOn(globalThis, 'fetch').mockImplementation(mockFetch);
    const result = await detectLanguageByIP();
    expect(result).toBeNull();
  });

  it('Both APIs fail (network errors) → returns null', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network error'));
    const result = await detectLanguageByIP();
    expect(result).toBeNull();
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  C. Caching Behavior Tests
// ════════════════════════════════════════════════════════════════════════════
describe('IP Language Detection – C. Caching Behavior', () => {
  it('First call: no cache → fetch called once, result cached', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('JP'));

    const result = await detectLanguageByIP();
    expect(result).toBe('ja');
    expect(fetch).toHaveBeenCalledTimes(1);

    // Verify cache was stored
    const cached = localStorage.getItem(GEO_CACHE_KEY);
    expect(cached).not.toBeNull();
    const parsed = JSON.parse(cached!);
    expect(parsed.lang).toBe('ja');
    expect(parsed.cc).toBe('JP');
    expect(parsed.ts).toBeDefined();
  });

  it('Second call within 24h: cached → fetch NOT called again', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('JP'));

    // First call populates cache
    await detectLanguageByIP();
    expect(fetch).toHaveBeenCalledTimes(1);

    // Second call should use cache
    const result2 = await detectLanguageByIP();
    expect(result2).toBe('ja');
    expect(fetch).toHaveBeenCalledTimes(1); // still only 1
  });

  it('Cache expired after 24h → fetch called again', async () => {
    vi.useFakeTimers();

    const mockFetch = vi.fn()
      .mockImplementationOnce(() => Promise.resolve(ipApiResponse('JP')))
      .mockImplementationOnce(() => Promise.resolve(ipApiResponse('DE')));
    vi.spyOn(globalThis, 'fetch').mockImplementation(mockFetch);

    const result1 = await detectLanguageByIP();
    expect(result1).toBe('ja');
    expect(fetch).toHaveBeenCalledTimes(1);

    // Advance time past 24h
    vi.advanceTimersByTime(86400000 + 1000);

    const result2 = await detectLanguageByIP();
    expect(result2).toBe('de');
    expect(fetch).toHaveBeenCalledTimes(2);

    vi.useRealTimers();
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  D. User Override Protection Tests
// ════════════════════════════════════════════════════════════════════════════
describe('IP Language Detection – D. User Override Protection', () => {
  it('User has manual selection → returns null immediately (no API call)', async () => {
    localStorage.setItem(STORAGE_KEY, 'en');

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('JP'));
    const result = await detectLanguageByIP();
    expect(result).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('No user selection → proceeds with detection', async () => {
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('JP'));
    const result = await detectLanguageByIP();
    expect(result).toBe('ja');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  E. Full Integration Scenarios
// ════════════════════════════════════════════════════════════════════════════
describe('IP Language Detection – E. Full Integration Scenarios', () => {
  it('Japanese visitor simulation → detects "ja", stores in cache', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('JP'));

    const result = await detectLanguageByIP();
    expect(result).toBe('ja');

    const cached = localStorage.getItem(GEO_CACHE_KEY);
    expect(cached).not.toBeNull();
    const parsed = JSON.parse(cached!);
    expect(parsed.lang).toBe('ja');
    expect(parsed.cc).toBe('JP');
  });

  it('Arabic visitor simulation → detects "ar", stores in cache', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('SA'));

    const result = await detectLanguageByIP();
    expect(result).toBe('ar');

    const cached = localStorage.getItem(GEO_CACHE_KEY);
    expect(cached).not.toBeNull();
    const parsed = JSON.parse(cached!);
    expect(parsed.lang).toBe('ar');
    expect(parsed.cc).toBe('SA');
  });

  it('Unknown country visitor (ZZ) → returns null, no cache stored', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ipApiResponse('ZZ'));

    const result = await detectLanguageByIP();
    expect(result).toBeNull();
    expect(localStorage.getItem(GEO_CACHE_KEY)).toBeNull();
  });

  it('First API fails, second succeeds → detects correct language', async () => {
    const mockFetch = vi.fn()
      .mockRejectedValueOnce(new Error('ip-api timeout'))
      .mockResolvedValueOnce(ipapiResponse('DE'));
    vi.spyOn(globalThis, 'fetch').mockImplementation(mockFetch);

    const result = await detectLanguageByIP();
    expect(result).toBe('de');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  F. Edge Cases
// ════════════════════════════════════════════════════════════════════════════
describe('IP Language Detection – F. Edge Cases', () => {
  it('Fetch timeout (AbortError) → tries next API', async () => {
    const abortError = new DOMException('The operation was aborted', 'AbortError');
    const mockFetch = vi.fn()
      .mockRejectedValueOnce(abortError)
      .mockResolvedValueOnce(ipapiResponse('FR'));
    vi.spyOn(globalThis, 'fetch').mockImplementation(mockFetch);

    const result = await detectLanguageByIP();
    expect(result).toBe('fr');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('Malformed JSON response (SyntaxError) → tries next API', async () => {
    const badResponse = {
      ok: true,
      json: () => Promise.reject(new SyntaxError('Unexpected token')),
    };
    const goodResponse = ipapiResponse('KR');

    const mockFetch = vi.fn()
      .mockResolvedValueOnce(badResponse)
      .mockResolvedValueOnce(goodResponse);
    vi.spyOn(globalThis, 'fetch').mockImplementation(mockFetch);

    const result = await detectLanguageByIP();
    expect(result).toBe('ko');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('HTTP 500 error → tries next API', async () => {
    const errorResponse = { ok: false, status: 500 };
    const goodResponse = ipapiResponse('BR');

    const mockFetch = vi.fn()
      .mockResolvedValueOnce(errorResponse)
      .mockResolvedValueOnce(goodResponse);
    vi.spyOn(globalThis, 'fetch').mockImplementation(mockFetch);

    const result = await detectLanguageByIP();
    expect(result).toBe('pt');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('Concurrent calls → both resolve correctly (no race condition)', async () => {
    let callCount = 0;
    const mockFetch = vi.fn().mockImplementation(() => {
      callCount++;
      return Promise.resolve(ipApiResponse('JP'));
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(mockFetch);

    const [result1, result2] = await Promise.all([
      detectLanguageByIP(),
      detectLanguageByIP(),
    ]);

    expect(result1).toBe('ja');
    expect(result2).toBe('ja');
    expect(callCount).toBeGreaterThanOrEqual(1);
  });
});
