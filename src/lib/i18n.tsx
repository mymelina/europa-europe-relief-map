import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "zh" | "en";

interface LangContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  toggleLang: () => void;
  t: (zh: string, en: string) => string;
}

const LangContext = createContext<LangContextValue>({
  lang: "en",
  setLang: () => {},
  toggleLang: () => {},
  t: (_zh, en) => en,
});

function detectInitialLang(): Lang {
  try {
    const saved = localStorage.getItem("europa-relief-lang");
    if (saved === "zh" || saved === "en") return saved;
  } catch {
    // ignore
  }
  if (typeof navigator !== "undefined") {
    return (navigator.language || "").toLowerCase().startsWith("zh") ? "zh" : "en";
  }
  return "en";
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectInitialLang);

  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem("europa-relief-lang", l);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
  }, [lang]);

  const toggleLang = () => setLang(lang === "zh" ? "en" : "zh");
  const t = (zh: string, en: string) => (lang === "en" ? en : zh);

  return <LangContext.Provider value={{ lang, setLang, toggleLang, t }}>{children}</LangContext.Provider>;
}

export function useLang() {
  return useContext(LangContext);
}
