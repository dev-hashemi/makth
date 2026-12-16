import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import faStrings from '@/locales/fa.strings.json';
import enTemplates from '@/locales/en.templates.json';
import faTemplates from '@/locales/fa.templates.json';
import type { AppLanguage } from '@/utils/localeFormat';

const STORAGE_KEY = 'my-inner-pages-theme';

export function detectInitialLanguage(): AppLanguage {
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.language === 'fa' || parsed?.language === 'en') {
          return parsed.language;
        }
      }
    } catch {
      // Ignore malformed localStorage payload and fall back to browser locale.
    }
    const nav = window.navigator?.language || '';
    if (/^fa\b/i.test(nav)) return 'fa';
  }
  return 'en';
}

function buildFaDictionary(): Record<string, string> {
  const dict: Record<string, string> = {};
  for (const [key, value] of Object.entries(faStrings)) {
    dict[key] = value;
    // Allow JSX strings written with ASCII apostrophes/quotes to match typographic keys in fa.strings.json.
    const asciiKey = key.replace(/\u2019/g, "'").replace(/[\u201C\u201D]/g, '"');
    if (asciiKey !== key && !(asciiKey in dict)) {
      dict[asciiKey] = value;
    }
  }
  for (const [key, value] of Object.entries(faTemplates)) {
    dict[key] = value;
  }
  return dict;
}

const resources = {
  en: {
    translation: {
      ...enTemplates,
    },
  },
  fa: {
    translation: buildFaDictionary(),
  },
};

if (!i18n.isInitialized) {
  i18n
    .use(initReactI18next)
    .init({
      resources,
      lng: detectInitialLanguage(),
      fallbackLng: 'en',
      keySeparator: false,
      nsSeparator: false,
      interpolation: {
        prefix: '{',
        suffix: '}',
        escapeValue: false,
      },
      returnEmptyString: false,
    });
}

export default i18n;
