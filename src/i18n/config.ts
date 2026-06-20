import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import type { Locale } from './index';

// Import translation JSON files
import zh from './locales/zh.json';
import en from './locales/en.json';
import ja from './locales/ja.json';
import ko from './locales/ko.json';
import es from './locales/es.json';
import fr from './locales/fr.json';
import ar from './locales/ar.json';
import de from './locales/de.json';
import ru from './locales/ru.json';
import pt from './locales/pt.json';

const STORAGE_KEY = 'growth-dashboard-lang';
const GEO_CACHE_KEY = 'growth-dashboard-geo-detected';

/** Languages that use right-to-left (RTL) text direction */
const RTL_LOCALES: ReadonlySet<string> = new Set(['ar', 'he', 'fa', 'ur']);

/**
 * IP 归属地 → 语言映射表
 * 覆盖全球主要国家和地区，优先匹配精确国家代码，其次区域
 */
const COUNTRY_TO_LANG: Record<string, Locale> = {
  // 大中华区
  CN: 'zh', TW: 'zh', HK: 'zh', MO: 'zh',
  // 日本
  JP: 'ja',
  // 韩国
  KR: 'ko',
  // 阿拉伯世界（RTL）
  SA: 'ar', AE: 'ar', QA: 'ar', KW: 'ar', BH: 'ar', OM: 'ar',
  JO: 'ar', LB: 'ar', SY: 'ar', IQ: 'ar', YE: 'ar',
  EG: 'ar', LY: 'ar', TN: 'ar', DZ: 'ar', MA: 'ar',
  SD: 'ar', MR: 'ar', DJ: 'ar', SO: 'ar', PS: 'ar',
  // 德语区
  DE: 'de', AT: 'de', LI: 'de',
  // 瑞士/卢森堡（多语言，映射为法语）
  CH: 'fr', LU: 'fr',
  RU: 'ru', BY: 'ru', KZ: 'ru', KG: 'ru', TJ: 'ru', UZ: 'ru',
  AM: 'ru', AZ: 'ru', MD: 'ru', UA: 'ru',
  // 巴西葡萄牙语（区别于欧洲葡语）
  BR: 'pt',
  // 西班牙语区（拉美）
  MX: 'es', AR: 'es', CO: 'es', PE: 'es', VE: 'es', CL: 'es',
  EC: 'es', GT: 'es', CU: 'es', BO: 'es', DO: 'es', HN: 'es',
  PY: 'es', SV: 'es', NI: 'es', CR: 'es', PA: 'es', UY: 'es',
  // 欧洲西班牙
  ES: 'es',
  // 法语区
  FR: 'fr', BE: 'fr', CA: 'fr', MC: 'fr',
  CD: 'fr', CI: 'fr', SN: 'fr', ML: 'fr', BF: 'fr', NE: 'fr',
  TG: 'fr', BJ: 'fr', GA: 'fr', CM: 'fr', HT: 'fr',
};

/** 免费IP地理位置API列表（按优先级排序） */
const GEO_APIS: Array<{ url: string; parser: (data: unknown) => string | null }> = [
  {
    url: 'http://ip-api.com/json/?fields=status,countryCode&lang=en',
    parser: (d) => d.status === 'success' ? d.countryCode : null,
  },
  {
    url: 'https://ipapi.co/json/',
    parser: (d) => d.country_code || null,
  },
];

/**
 * 通过 IP 地理位置检测用户语言
 * 异步执行，不阻塞页面渲染；检测结果缓存24小时
 * 
 * @returns 检测到的语言代码，如果无法检测则返回 null
 */
export async function detectLanguageByIP(): Promise<Locale | null> {
  // 已缓存则直接返回
  try {
    const cached = localStorage.getItem(GEO_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Date.now() - parsed.ts < 86400000) { // 24小时缓存
        return parsed.lang || null;
      }
    }
  } catch { /* ignore */ }

  // 用户已有明确选择，不再覆盖
  try {
    if (localStorage.getItem(STORAGE_KEY)) return null;
  } catch { /* ignore */ }

  // 调试模式：通过 URL 参数 ?mock_country=JP 或 #mock_country=JP 模拟IP归属地（仅开发环境）
  try {
    // 优先读 hash（路由重定向后仍保留），其次读 search params
    const hashParams = new URLSearchParams(window.location.hash.split('?')[1] || '');
    const searchParams = new URLSearchParams(window.location.search);
    const mockCountry = hashParams.get('mock_country') || searchParams.get('mock_country');
    if (mockCountry && COUNTRY_TO_LANG[mockCountry.toUpperCase()]) {
      const lang = COUNTRY_TO_LANG[mockCountry.toUpperCase()];
      console.log(`[i18n DEBUG] 模拟IP归属地: ${mockCountry.toUpperCase()} → ${lang}`);
      localStorage.setItem(GEO_CACHE_KEY, JSON.stringify({ ts: Date.now(), lang, cc: mockCountry.toUpperCase() }));
      return lang;
    }
  } catch { /* ignore */ }

  // 逐个尝试免费 API
  for (const api of GEO_APIS) {
    try {
      const res = await fetch(api.url, {
        mode: 'cors',
        signal: AbortSignal.timeout(3000), // 3秒超时
      });
      if (!res.ok) continue;
      const data = await res.json();
      const countryCode = api.parser(data);
      if (countryCode && COUNTRY_TO_LANG[countryCode]) {
        const lang = COUNTRY_TO_LANG[countryCode];
        // 缓存结果
        try {
          localStorage.setItem(GEO_CACHE_KEY, JSON.stringify({ ts: Date.now(), lang, cc: countryCode }));
        } catch { /* ignore */ }
        return lang;
      }
    } catch {
      // 当前API失败，尝试下一个
      continue;
    }
  }

  return null;
}

/** Apply dir/lang attributes to <html> element based on current locale */
function applyDirection(lang: string): void {
  const html = document.documentElement;
  const isRtl = RTL_LOCALES.has(lang);
  html.dir = isRtl ? 'rtl' : 'ltr';
  html.lang = lang;
}

const resources: Record<Locale, { translation: Record<string, string> }> = {
  zh: { translation: zh as unknown as Record<string, string> },
  en: { translation: en as unknown as Record<string, string> },
  ja: { translation: ja as unknown as Record<string, string> },
  ko: { translation: ko as unknown as Record<string, string> },
  es: { translation: es as unknown as Record<string, string> },
  fr: { translation: fr as unknown as Record<string, string> },
  ar: { translation: ar as unknown as Record<string, string> },
  de: { translation: de as unknown as Record<string, string> },
  ru: { translation: ru as unknown as Record<string, string> },
  pt: { translation: pt as unknown as Record<string, string> },
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',
    lng: (localStorage.getItem(STORAGE_KEY) as Locale) || undefined,
    supportedLngs: Object.keys(resources),
    interpolation: {
      escapeValue: false,
    },
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      lookupLocalStorage: STORAGE_KEY,
    },
  })
  .then(() => {
    // Apply RTL/LTR direction on initial load
    applyDirection(i18n.language);
  });

// Re-apply direction whenever language changes at runtime
i18n.on('languageChanged', (lang: string) => {
  applyDirection(lang);
  // 调试：记录 languageChanged 事件及上下文状态
  const rtl = RTL_LOCALES.has(lang);
  const loadedNamespaces = i18n.reportNamespaces?.added ?? [];
  const contextKeys = Object.keys(resources[lang as Locale]?.translation ?? {}).length;
  console.debug('[i18n] languageChanged', {
    from: i18n.languages?.[1] ?? '(initial)',
    to: lang,
    dir: rtl ? 'rtl' : 'ltr',
    resourcesLoaded: contextKeys,
    loadedNamespaces,
    isReact: typeof window !== 'undefined' && !!(window as unknown as { __REACT__?: boolean }).__REACT__,
  });
});

// 调试：i18next 启动完成时的上下文快照
i18n.on('initialized', (options) => {
  console.debug('[i18n] initialized', {
    language: i18n.language,
    fallbackLng: options?.fallbackLng,
    supportedLngs: options?.supportedLngs,
    resources: Object.keys(resources).map((k) => ({
      locale: k,
      keys: Object.keys(resources[k as Locale]?.translation ?? {}).length,
    })),
  });
});

/** 诊断辅助：检测指定 key 在所有 locale 中是否都有翻译 */
export function diagnoseMissingKey(key: string): { locale: Locale; value: string }[] {
  const result: { locale: Locale; value: string }[] = [];
  for (const code of Object.keys(resources) as Locale[]) {
    const value = i18n.t(key, { lng: code });
    result.push({ locale: code, value });
  }
  return result;
}

/** Helper: get locale string for Date.toLocaleString() etc. */
export function getDateLocale(): string {
  const lang = i18n.language || 'en';
  const map: Record<string, string> = {
    zh: 'zh-CN', en: 'en-US', ja: 'ja-JP', ko: 'ko-KR',
    es: 'es-ES', fr: 'fr-FR', ar: 'ar-SA', de: 'de-DE',
    ru: 'ru-RU', pt: 'pt-BR',
  };
  return map[lang] || 'en-US';
}

export default i18n;
