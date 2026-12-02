import React, { createContext, useContext, useEffect, useCallback } from "react";

export type AppLanguage = "en";

interface LanguageContextType {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  toggleLang: () => void;
  t: (text: string) => string;
}

const LanguageContext = createContext<LanguageContextType>({
  lang: "en",
  setLang: () => {},
  toggleLang: () => {},
  t: (text: string) => text,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    document.documentElement.lang = "en";
    try {
      localStorage.removeItem("fiseha_lang");
    } catch {
      // ignore
    }
  }, []);

  const setLang = useCallback((_next: AppLanguage) => {}, []);
  const toggleLang = useCallback(() => {}, []);
  const t = useCallback((text: string) => text, []);

  return (
    <LanguageContext.Provider value={{ lang: "en", setLang, toggleLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function LanguageSwitcher(_props: { className?: string }) {
  return null;
}
