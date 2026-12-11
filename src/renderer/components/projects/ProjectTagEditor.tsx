import React, { useMemo, useState } from "react";
import {
  deduplicateTags,
  detectCommonTagTypos,
  ModelFamily,
  normalizeTagKey,
  OnlineTranslatorProvider,
  ProjectTagOverrideMode,
  resolveTagsWithOverride,
  TagEngineStatus
} from "../../../shared/types";
import { useI18n } from "../../i18n";
import { TagPromptInput } from "../TagPromptInput";

export interface ProjectTagFieldSpec {
  key: string;
  label: string;
  appTags: string[];
  overrideTags: string[];
  placeholder?: string;
}

interface ProjectTagEditorProps {
  title: string;
  mode: ProjectTagOverrideMode;
  onChangeMode: (mode: ProjectTagOverrideMode) => void;
  fields: ProjectTagFieldSpec[];
  removedTags: string[];
  onChangeFieldTags: (key: string, nextTags: string[]) => void;
  onToggleRemovedTag: (tag: string) => void;
  tagStatus?: TagEngineStatus | null;
  translatorProvider: OnlineTranslatorProvider;
  activeFamily: ModelFamily;
  onNotify?: (msg: string) => void;
  onError?: (msg: string) => void;
  compact?: boolean;
}

function splitTagsInput(raw: string): string[] {
  return raw
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export const ProjectTagEditor: React.FC<ProjectTagEditorProps> = ({
  title,
  mode,
  onChangeMode,
  fields,
  removedTags,
  onChangeFieldTags,
  onToggleRemovedTag,
  tagStatus,
  translatorProvider,
  activeFamily,
  onNotify,
  onError,
  compact = false
}) => {
  const { bi } = useI18n();
  const [translatingKey, setTranslatingKey] = useState<string | null>(null);
  const [draftTextByKey, setDraftTextByKey] = useState<Record<string, string>>({});

  const removedSet = useMemo(
    () => new Set(removedTags.map(normalizeTagKey).filter(Boolean)),
    [removedTags]
  );

  const getFieldText = (f: ProjectTagFieldSpec): string => {
    if (draftTextByKey[f.key] !== undefined) return draftTextByKey[f.key];
    return f.overrideTags.join(", ");
  };

  const handleFieldChange = (f: ProjectTagFieldSpec, raw: string) => {
    setDraftTextByKey((prev) => ({ ...prev, [f.key]: raw }));
    onChangeFieldTags(f.key, splitTagsInput(raw));
  };

  const handleCopyFromApp = (f: ProjectTagFieldSpec) => {
    const joined = f.appTags.join(", ");
    setDraftTextByKey((prev) => ({ ...prev, [f.key]: joined }));
    onChangeFieldTags(f.key, [...f.appTags]);
  };

  const handleTranslate = async (f: ProjectTagFieldSpec) => {
    const current = getFieldText(f).trim();
    if (!current) return;
    setTranslatingKey(f.key);
    try {
      const res = await window.studioAPI.translateText({
        text: current,
        sourceLang: "pt",
        targetLang: "en",
        provider: translatorProvider,
        preservePromptSyntax: true,
        targetFamily: activeFamily
      });
      if (res.ok && res.translatedText.trim()) {
        setDraftTextByKey((prev) => ({ ...prev, [f.key]: res.translatedText }));
        onChangeFieldTags(f.key, splitTagsInput(res.translatedText));
        onNotify?.(bi(`Translated (${res.providerUsed})!`, `Traduzido (${res.providerUsed})!`));
      } else {
        onError?.(res.error || bi("Could not translate the text.", "Não foi possível traduzir o texto."));
      }
    } catch (err: any) {
      onError?.(err?.message ?? String(err));
    } finally {
      setTranslatingKey(null);
    }
  };

  const finalPreviewByField = useMemo(() => {
    return fields.map((f) => ({
      key: f.key,
      label: f.label,
      tags: resolveTagsWithOverride(f.appTags, f.overrideTags, mode, removedTags)
    }));
  }, [fields, mode, removedTags]);

  const hygieneReport = useMemo(() => {
    const positiveFields = finalPreviewByField.filter((item) => !/neg/i.test(item.key));
    const allPositiveRaw = positiveFields.flatMap((item) => item.tags);
    const crossDedup = deduplicateTags(allPositiveRaw);

    const manualTypedAll = fields.flatMap((f) => f.overrideTags ?? []);
    const manualDedup = deduplicateTags(manualTypedAll);
    const typos = detectCommonTagTypos(manualTypedAll);

    const totalCleaned = new Set([
      ...crossDedup.removedDuplicates,
      ...manualDedup.removedDuplicates
    ]).size;

    return {
      totalCleaned,
      manualDuplicates: manualDedup.removedDuplicates,
      typos
    };
  }, [finalPreviewByField, fields]);

  return (
    <div className={`proj-tag-editor ${compact ? "compact" : ""}`}>
      <div className="proj-tag-editor-head">
        <strong style={{ fontSize: compact ? 12 : 12.5 }}>{title}</strong>
        <div className="mode-segmented" role="tablist" aria-label={bi("Tag edit mode", "Modo de edição de tags")}>
          <button
            type="button"
            className={`mode-seg-btn ${mode === "merge" ? "active" : ""}`}
            onClick={() => onChangeMode("merge")}
            title={bi(
              "Combines synced App tags (excluding suppressed ones) with tags edited in Studio",
              "Combina as tags sincronizadas do App (exceto as suprimidas) com as tags editadas no Studio"
            )}
          >
            {bi("Merge with App", "Mesclar com App")}
          </button>
          <button
            type="button"
            className={`mode-seg-btn ${mode === "replace" ? "active" : ""}`}
            onClick={() => onChangeMode("replace")}
            title={bi(
              "Ignores App tags and sends only the tags typed in Studio",
              "Ignora as tags do App e envia exclusivamente as tags digitadas no Studio"
            )}
          >
            {bi("Replace in Studio", "Substituir no Studio")}
          </button>
        </div>
      </div>

      {fields.map((f) => {
        const textVal = getFieldText(f);
        return (
          <div key={f.key} className="proj-tag-editor-field">
            <div className="proj-tag-editor-field-head">
              <label>{f.label}</label>
              <div style={{ display: "flex", gap: 4 }}>
                {mode === "replace" && f.appTags.length > 0 && (
                  <button
                    type="button"
                    className="small"
                    onClick={() => handleCopyFromApp(f)}
                    title={bi(
                      "Copies current App tags into this field for free editing",
                      "Copia as tags atuais do App para este campo para editar livremente"
                    )}
                  >
                    {bi("Copy from App", "Copiar do App")}
                  </button>
                )}
                <button
                  type="button"
                  className="small accent-btn"
                  disabled={translatingKey === f.key || !textVal.trim()}
                  onClick={() => void handleTranslate(f)}
                  title={bi(
                    "Translate PT-BR → EN preserving Danbooru tag syntax",
                    "Traduzir PT-BR → EN mantendo sintaxe de tags Danbooru"
                  )}
                >
                  {translatingKey === f.key
                    ? bi("Translating...", "Traduzindo...")
                    : bi("Translate PT-BR → EN", "Traduzir PT-BR → EN")}
                </button>
              </div>
            </div>

            {mode === "merge" && f.appTags.length > 0 && (
              <div className="proj-app-chips-row" title={bi("Click an App tag to suppress/restore in Studio", "Clique em uma tag do App para suprimir/restaurar no Studio")}>
                <span className="proj-muted-hint" style={{ fontSize: 10.5 }}>
                  {bi("App (click to suppress):", "App (clique p/ suprimir):")}
                </span>
                {f.appTags.map((tag, idx) => {
                  const isSuppressed = removedSet.has(normalizeTagKey(tag));
                  return (
                    <button
                      key={`${f.key}_app_${idx}`}
                      type="button"
                      className={`chip proj-chip-toggle ${isSuppressed ? "suppressed" : ""}`}
                      onClick={() => onToggleRemovedTag(tag)}
                      title={
                        isSuppressed
                          ? bi("Tag suppressed in Studio — click to restore", "Tag suprimida no Studio — clique para restaurar")
                          : bi("Click to suppress this App tag without losing it on next sync", "Clique para suprimir esta tag do App sem perder no próximo sync")
                      }
                    >
                      {isSuppressed ? `✕ ${tag}` : tag}
                    </button>
                  );
                })}
              </div>
            )}

            <TagPromptInput
              value={textVal}
              onChange={(next) => handleFieldChange(f, next)}
              multiline={!compact}
              placeholder={
                f.placeholder ||
                (mode === "merge"
                  ? bi(
                      "Extra tags to merge with App tags (Danbooru autocomplete active)...",
                      "Tags extras para somar às do App (autocomplete Danbooru ativo)..."
                    )
                  : bi(
                      "Tags that will completely replace App tags...",
                      "Tags que substituirão integralmente as do App..."
                    ))
              }
              tagStatus={tagStatus}
            />
          </div>
        );
      })}

      {/* Preview exato do que vai para a IA */}
      <div className="proj-tag-preview-box">
        <div
          className="proj-tag-preview-title"
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}
        >
          <span>{bi("Final Preview (Tags sent to AI):", "Preview Final (Tags enviadas à IA):")}</span>
          <span
            className="proj-hygiene-badge"
            style={{
              fontSize: 10.5,
              padding: "2px 7px",
              borderRadius: 999,
              background:
                hygieneReport.totalCleaned > 0
                  ? "rgba(34, 197, 94, 0.16)"
                  : "rgba(148, 163, 184, 0.14)",
              color: hygieneReport.totalCleaned > 0 ? "#86efac" : "#cbd5e1",
              border:
                hygieneReport.totalCleaned > 0
                  ? "1px solid rgba(34, 197, 94, 0.35)"
                  : "1px solid rgba(148, 163, 184, 0.22)"
            }}
            title={bi("Automatic semantic hygiene active during prompt compilation", "Higiene semântica automática ativa na compilação do prompt")}
          >
            {hygieneReport.totalCleaned > 0
              ? bi(
                  `✓ ${hygieneReport.totalCleaned} duplicate(s) auto-cleaned`,
                  `✓ ${hygieneReport.totalCleaned} duplicata(s) limpa(s) automaticamente`
                )
              : bi("✓ Semantic hygiene active (0 duplicates)", "✓ Higiene semântica ativa (0 duplicatas)")}
          </span>
        </div>
        {finalPreviewByField.map((item) => (
          <div key={`prev_${item.key}`} className="proj-tag-preview-line">
            <span className="proj-tag-preview-label">{item.label}:</span>{" "}
            <span className="proj-tag-preview-val">
              {item.tags.length > 0 ? item.tags.join(", ") : <em>({bi("empty", "vazio")})</em>}
            </span>
          </div>
        ))}
        {(hygieneReport.typos.length > 0 || hygieneReport.manualDuplicates.length > 0) && (
          <div
            style={{
              marginTop: 6,
              padding: "5px 8px",
              borderRadius: 6,
              fontSize: 11,
              background: "rgba(245, 158, 11, 0.12)",
              border: "1px solid rgba(245, 158, 11, 0.3)",
              color: "#fcd34d",
              display: "flex",
              flexDirection: "column",
              gap: 2
            }}
          >
            {hygieneReport.typos.map((w, idx) => (
              <span key={`typo_${idx}`}>
                ⚠ {bi("Possible typo detected:", "Possível typo detectado:")} <code>{w.tag}</code> →{" "}
                {bi("suggestion:", "sugestão:")} <code>{w.suggestion}</code>
              </span>
            ))}
            {hygieneReport.manualDuplicates.length > 0 && (
              <span>
                ℹ {bi("Manual duplicate auto-ignored:", "Duplicata manual ignorada automaticamente:")}{" "}
                <code>{hygieneReport.manualDuplicates.join(", ")}</code>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
