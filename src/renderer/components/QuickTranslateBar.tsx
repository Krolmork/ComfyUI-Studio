import React, { useState } from "react";
import {
  ModelFamily,
  OnlineTranslateResult,
  OnlineTranslatorProvider
} from "../../shared/types";

export const TRANSLATOR_PROVIDER_OPTIONS: Array<{
  value: OnlineTranslatorProvider;
  label: string;
  shortLabel: string;
}> = [
  { value: "auto_free", label: "Auto Free (Google → Lingva → MyMemory)", shortLabel: "Auto Free" },
  { value: "google_free", label: "Google Translate (Grátis)", shortLabel: "Google" },
  { value: "lingva_free", label: "Lingva Open-Source (Grátis)", shortLabel: "Lingva" },
  { value: "mymemory_free", label: "MyMemory (Grátis)", shortLabel: "MyMemory" },
  { value: "lm_studio", label: "LM Studio (LLM Local)", shortLabel: "LM Studio" },
  { value: "offline_dict", label: "Dicionário Offline (pt_en_tags.json)", shortLabel: "Offline" }
];

interface QuickTranslateBarProps {
  value: string;
  onChange: (nextValue: string) => void;
  provider: OnlineTranslatorProvider;
  onChangeProvider: (next: OnlineTranslatorProvider) => void;
  targetFamily?: ModelFamily;
  disabled?: boolean;
  compact?: boolean;
}

export const QuickTranslateBar: React.FC<QuickTranslateBarProps> = ({
  value,
  onChange,
  provider,
  onChangeProvider,
  targetFamily,
  disabled = false,
  compact = false
}) => {
  const [loading, setLoading] = useState(false);
  const [undoText, setUndoText] = useState<string | null>(null);
  const [status, setStatus] = useState<{
    text: string;
    isWarning: boolean;
    isError?: boolean;
  } | null>(null);

  const handleTranslate = async () => {
    const clean = value.trim();
    if (!clean || loading || disabled) return;
    setLoading(true);
    setStatus(null);
    try {
      const previous = value;
      const res: OnlineTranslateResult = await window.studioAPI.translateText({
        text: clean,
        sourceLang: "pt",
        targetLang: "en",
        provider,
        preservePromptSyntax: true,
        targetFamily
      });
      if (res.ok && res.translatedText.trim()) {
        setUndoText(previous);
        onChange(res.translatedText);
        const sec = (res.elapsedMs / 1000).toFixed(1);
        setStatus({
          text: res.warning
            ? `${res.providerUsed} • ${sec}s — ${res.warning}`
            : `Traduzido via ${res.providerUsed} • ${sec}s`,
          isWarning: Boolean(res.fallbackTriggered || res.warning)
        });
      } else {
        setStatus({
          text: res.error || "Não foi possível traduzir o texto.",
          isWarning: true,
          isError: true
        });
      }
    } catch (err: any) {
      setStatus({
        text: err?.message ?? String(err),
        isWarning: true,
        isError: true
      });
    } finally {
      setLoading(false);
    }
  };

  const handleUndo = () => {
    if (undoText === null) return;
    onChange(undoText);
    setUndoText(null);
    setStatus(null);
  };

  return (
    <div className={`qtrans-wrap ${compact ? "compact" : ""}`}>
      <div className="qtrans-controls">
        <select
          className="qtrans-select"
          value={provider}
          disabled={disabled || loading}
          onChange={(e) => onChangeProvider(e.target.value as OnlineTranslatorProvider)}
          title="Provedor de tradução PT → EN"
        >
          {TRANSLATOR_PROVIDER_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.shortLabel}
            </option>
          ))}
        </select>

        <button
          type="button"
          className="small qtrans-btn"
          disabled={disabled || loading || !value.trim()}
          onClick={() => void handleTranslate()}
          title="Traduzir texto de Português para Inglês preservando tags, @artistas, <lora:...> e pesos :1.2"
        >
          {loading ? "Traduzindo..." : "Traduzir PT → EN"}
        </button>

        {undoText !== null && (
          <button
            type="button"
            className="small qtrans-undo-btn"
            disabled={disabled || loading}
            onClick={handleUndo}
            title="Restaurar o texto original em português antes da tradução"
          >
            Desfazer
          </button>
        )}
      </div>

      {status && (
        <div
          className={`qtrans-pill ${
            status.isError ? "error" : status.isWarning ? "warn" : "ok"
          }`}
          role="status"
        >
          <span>{status.text}</span>
          <button
            type="button"
            className="qtrans-pill-close"
            onClick={() => setStatus(null)}
            title="Dispensar aviso"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
};
