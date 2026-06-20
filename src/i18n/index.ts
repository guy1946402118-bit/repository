export type Locale = 'zh' | 'en' | 'ja' | 'ko' | 'es' | 'fr' | 'ar' | 'de' | 'ru' | 'pt';

export const LOCALES: readonly Locale[] = ['zh', 'en', 'ja', 'ko', 'es', 'fr', 'ar', 'de', 'ru', 'pt'] as const;

export { default } from './config';
export { detectLanguageByIP } from './config';
