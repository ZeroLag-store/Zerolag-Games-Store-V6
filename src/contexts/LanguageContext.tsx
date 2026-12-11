import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import en from '../i18n/en.json';
import ar from '../i18n/ar.json';

export type Language = 'en' | 'ar';

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  t: (path: string, fallback?: string) => string;
  isRTL: boolean;
  dir: 'ltr' | 'rtl';
}

const translations: Record<Language, any> = { en, ar };

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('language');
      if (saved === 'ar' || saved === 'en') return saved;
      // Default to Arabic if browser is in Arabic, else English
      if (typeof navigator !== 'undefined' && navigator.language?.startsWith('ar')) {
        return 'ar';
      }
      return 'en';
    } catch {
      return 'en';
    }
  });

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem('language', lang);
    } catch (e) {
      console.warn('Failed to save language to localStorage', e);
    }
  };

  const toggleLanguage = () => {
    setLanguage(language === 'en' ? 'ar' : 'en');
  };

  const isRTL = language === 'ar';
  const dir: 'ltr' | 'rtl' = isRTL ? 'rtl' : 'ltr';

  // Apply direction and lang attribute to document HTML
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dir = dir;
      document.documentElement.lang = language;
    }
  }, [language, dir]);

  const t = useMemo(() => {
    return (path: string, fallback?: string): string => {
      if (!path) return '';
      const keys = path.split('.');
      let current = translations[language];

      for (const key of keys) {
        if (current && typeof current === 'object' && key in current) {
          current = current[key];
        } else {
          // If translation is missing in active language, try English fallback
          let enFallback = translations.en;
          for (const enKey of keys) {
            if (enFallback && typeof enFallback === 'object' && enKey in enFallback) {
              enFallback = enFallback[enKey];
            } else {
              enFallback = null;
              break;
            }
          }
          if (typeof enFallback === 'string') {
            return enFallback;
          }
          return fallback || path;
        }
      }

      return typeof current === 'string' ? current : (fallback || path);
    };
  }, [language]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, toggleLanguage, t, isRTL, dir }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}
