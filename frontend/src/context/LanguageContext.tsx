import React, { createContext, useContext, useState } from 'react';
import en from '../i18n/en.json';
import bn from '../i18n/bn.json';

export type Language = 'en' | 'bn';

const dictionaries: Record<Language, Record<string, string>> = { en, bn };

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  // Spec Section 2: App opens in English at first, switchable by user
  const [lang, setLangState] = useState<Language>(() => {
    const saved = localStorage.getItem('lotus_lang');
    return saved === 'bn' ? 'bn' : 'en';
  });

  const setLang = (next: Language) => {
    setLangState(next);
    localStorage.setItem('lotus_lang', next);
    document.documentElement.lang = next;
  };

  const toggleLang = () => setLang(lang === 'en' ? 'bn' : 'en');

  const t = (key: string) => dictionaries[lang][key] ?? dictionaries.en[key] ?? key;

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
