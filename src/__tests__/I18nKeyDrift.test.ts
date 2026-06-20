/**
 * i18n Key 漂移 vitest 集成测试
 *
 * 自动随 vitest run 一起跑，无需额外脚本。
 * 漂移时会让测试失败，确保新加 key 时必须同步所有 locale。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const LOCALES_DIR = join(__dirname, '..', 'i18n', 'locales');
const REFERENCE = 'en';

function flattenKeys(obj: unknown, prefix = ''): string[] {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [];
  const out: string[] = [];
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out.push(...flattenKeys(v, next));
    } else {
      out.push(next);
    }
  }
  return out;
}

function loadLocales() {
  const files = readdirSync(LOCALES_DIR).filter((f: string) => f.endsWith('.json')).sort();
  const locales: Record<string, Set<string>> = {};
  for (const f of files) {
    const code = f.replace(/\.json$/, '');
    const data = JSON.parse(readFileSync(join(LOCALES_DIR, f), 'utf8'));
    locales[code] = new Set(flattenKeys(data));
  }
  return locales;
}

describe('i18n key consistency', () => {
  it('at least 2 locales exist', () => {
    const locales = loadLocales();
    expect(Object.keys(locales).length).toBeGreaterThanOrEqual(2);
  });

  it('reference locale (en) exists and is non-empty', () => {
    const locales = loadLocales();
    expect(locales[REFERENCE]).toBeDefined();
    expect(locales[REFERENCE].size).toBeGreaterThan(0);
  });

  it('all locales have the same number of keys as the reference', () => {
    const locales = loadLocales();
    const refCount = locales[REFERENCE].size;
    for (const [code, set] of Object.entries(locales)) {
      expect(
        set.size,
        `locale '${code}' has ${set.size} keys but reference '${REFERENCE}' has ${refCount}`,
      ).toBe(refCount);
    }
  });

  it('no locale is missing any key from the reference', () => {
    const locales = loadLocales();
    const refKeys = locales[REFERENCE];
    for (const [code, set] of Object.entries(locales)) {
      if (code === REFERENCE) continue;
      const missing = [...refKeys].filter((k) => !set.has(k));
      expect(
        missing,
        `locale '${code}' is missing keys: ${missing.join(', ')}`,
      ).toEqual([]);
    }
  });

  it('no locale has extra keys not in the reference', () => {
    const locales = loadLocales();
    const refKeys = locales[REFERENCE];
    for (const [code, set] of Object.entries(locales)) {
      if (code === REFERENCE) continue;
      const extra = [...set].filter((k) => !refKeys.has(k));
      expect(
        extra,
        `locale '${code}' has extra keys: ${extra.join(', ')}`,
      ).toEqual([]);
    }
  });

  it('all locale files are valid JSON', () => {
    const files = readdirSync(LOCALES_DIR).filter((f: string) => f.endsWith('.json'));
    for (const f of files) {
      expect(() => JSON.parse(readFileSync(join(LOCALES_DIR, f), 'utf8'))).not.toThrow();
    }
  });

  it('no locale has empty translation when reference has one', () => {
    // 只检查 reference (en) 不为空时，其它 locale 不能为空
    // （reference 本身就是空串 = 没翻译，是允许的源状态）
    const refData = JSON.parse(readFileSync(join(LOCALES_DIR, 'en.json'), 'utf8'));
    const violations: string[] = [];
    for (const code of Object.keys(loadLocales())) {
      if (code === REFERENCE) continue;
      const data = JSON.parse(readFileSync(join(LOCALES_DIR, `${code}.json`), 'utf8'));
      const walk = (refObj: unknown, curObj: unknown, path = ''): void => {
        if (!refObj || typeof refObj !== 'object' || Array.isArray(refObj)) return;
        for (const [k, refVal] of Object.entries(refObj as Record<string, unknown>)) {
          const p = path ? `${path}.${k}` : k;
          const curVal = (curObj as Record<string, unknown>)?.[k];
          if (refVal && typeof refVal === 'object') walk(refVal, curVal, p);
          else if (typeof refVal === 'string' && refVal.trim() !== '' &&
                   typeof curVal === 'string' && curVal.trim() === '') {
            violations.push(`${code}: ${p}`);
          }
        }
      };
      walk(refData, data);
    }
    expect(violations, `Empty translations: ${violations.join(', ')}`).toEqual([]);
  });
});
