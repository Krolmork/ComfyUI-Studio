import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { AppLanguage } from "../../shared/types";
import { EN_DICT } from "./en";
import { PT_BR_DICT } from "./ptBr";

export const UI_LANGUAGE_STORAGE_KEY = "comfyui_studio_ui_lang";

export type TranslationVars = Record<string, string | number | boolean | null | undefined>;

const DICTS: Record<AppLanguage, Record<string, string>> = {
  en: EN_DICT,
  "pt-BR": PT_BR_DICT
};

export function normalizeLanguage(raw?: string | null): AppLanguage {
  return raw === "pt-BR" ? "pt-BR" : "en";
}

export function getStoredLanguage(): AppLanguage {
  try {
    const raw = localStorage.getItem(UI_LANGUAGE_STORAGE_KEY);
    if (raw === "pt-BR" || raw === "en") return raw;
  } catch {
    // Ignora indisponibilidade de localStorage
  }
  return "en";
}

export function saveStoredLanguage(lang: AppLanguage): void {
  try {
    localStorage.setItem(UI_LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignora indisponibilidade de localStorage
  }
}

export function translate(lang: AppLanguage, key: string, vars?: TranslationVars): string {
  const dict = DICTS[lang] ?? EN_DICT;
  let template = dict[key] ?? EN_DICT[key] ?? PT_BR_DICT[key] ?? key;
  if (vars) {
    template = template.replace(/\{\{(\w+)\}\}/g, (_match, varName: string) => {
      const val = vars[varName];
      return val === undefined || val === null ? "" : String(val);
    });
  }
  return template;
}

export interface I18nContextValue {
  lang: AppLanguage;
  setLang: (next: AppLanguage, persistToDisk?: boolean) => void;
  t: (key: string, vars?: TranslationVars) => string;
  bi: (enText: string, ptBrText: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: "en",
  setLang: () => undefined,
  t: (key, vars) => translate("en", key, vars),
  bi: (enText) => enText
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLanguage>(() => getStoredLanguage());

  const setLang = useCallback((next: AppLanguage, persistToDisk = true) => {
    const safe = normalizeLanguage(next);
    setLangState(safe);
    saveStoredLanguage(safe);
    if (persistToDisk && typeof window !== "undefined" && window.studioAPI?.setLanguage) {
      void window.studioAPI.setLanguage(safe).catch((err) => {
        console.warn("[i18n] Falha ao persistir idioma em runtime/config.json:", err);
      });
    }
  }, []);

  const t = useCallback(
    (key: string, vars?: TranslationVars) => translate(lang, key, vars),
    [lang]
  );

  const bi = useCallback(
    (enText: string, ptBrText: string) => (lang === "pt-BR" ? ptBrText : enText),
    [lang]
  );

  const value = useMemo<I18nContextValue>(
    () => ({ lang, setLang, t, bi }),
    [lang, setLang, t, bi]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
