import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import en from "./en";
import bn from "./bn";
import hi from "./hi";

export type Lang = "en" | "bn" | "hi";

const DICTS: Record<Lang, Record<string, string>> = { en, bn, hi };

interface LanguageContextValue {
  language: Lang;
  setLanguage: (lang: Lang) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function detectInitial(): Lang {
  const saved = localStorage.getItem("chaosbit:language");
  if (saved === "en" || saved === "bn" || saved === "hi") return saved as Lang;
  const dev = (navigator.language || "").toLowerCase();
  if (dev.startsWith("bn")) return "bn";
  if (dev.startsWith("hi")) return "hi";
  return "en";
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Lang>(detectInitial);
  const setLanguage = useCallback((lang: Lang) => {
    setLanguageState(lang);
    try {
      localStorage.setItem("chaosbit:language", lang);
    } catch {
      /* ignore */
    }
  }, []);
  const t = useCallback(
    (key: string) => {
      const dict = DICTS[language] ?? DICTS.en;
      if (dict[key]) return dict[key];
      if (DICTS.en[key]) return DICTS.en[key];
      return key;
    },
    [language]
  );
  return <LanguageContext.Provider value={{ language, setLanguage, t }}>{children}</LanguageContext.Provider>;
}

export function useI18n(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useI18n must be used within LanguageProvider");
  return ctx;
}