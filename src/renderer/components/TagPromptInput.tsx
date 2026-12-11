import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RelatedTagEntry, TagEngineStatus, TagEntry } from "../../shared/types";

interface Props {
  value: string;
  onChange: (nextValue: string) => void;
  multiline?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  tagStatus?: TagEngineStatus | null;
  replaceUnderscore?: boolean;
  onToggleReplaceUnderscore?: () => void;
  onRequestImportTags?: () => void;
}

const CATEGORY_LABELS: Record<number, string> = {
  0: "Geral",
  1: "Artista",
  3: "Obra",
  4: "Personagem",
  5: "Meta"
};

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function normalizeTagForCompare(raw: string): string {
  let s = raw.trim();
  while ((s.startsWith("(") && s.endsWith(")")) || (s.startsWith("[") && s.endsWith("]"))) {
    s = s.slice(1, -1).trim();
  }
  const weightMatch = s.match(/^(.+?):\s*-?\d+(?:\.\d+)?$/);
  if (weightMatch) s = weightMatch[1].trim();
  s = s.replace(/\\([()])/g, "$1");
  return s.toLowerCase().replace(/\s+/g, "_");
}

function getSegmentAtCursor(text: string, cursorPos: number): {
  start: number;
  end: number;
  raw: string;
  clean: string;
} {
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length));
  const before = text.slice(0, safeCursor);
  const after = text.slice(safeCursor);

  const lastCommaBefore = Math.max(before.lastIndexOf(","), before.lastIndexOf("\n"));
  const start = lastCommaBefore === -1 ? 0 : lastCommaBefore + 1;

  const nextCommaRel = after.indexOf(",");
  const nextNlRel = after.indexOf("\n");
  let end = text.length;
  if (nextCommaRel !== -1 && nextNlRel !== -1) {
    end = safeCursor + Math.min(nextCommaRel, nextNlRel);
  } else if (nextCommaRel !== -1) {
    end = safeCursor + nextCommaRel;
  } else if (nextNlRel !== -1) {
    end = safeCursor + nextNlRel;
  }

  const raw = text.slice(start, end);
  const clean = raw.trim();
  return { start, end, raw, clean };
}

function formatTagForInsertion(tag: string, replaceUnderscore: boolean): string {
  return replaceUnderscore ? tag.replace(/_/g, " ") : tag;
}

export const TagPromptInput: React.FC<Props> = ({
  value,
  onChange,
  multiline = false,
  readOnly = false,
  placeholder,
  className,
  style,
  tagStatus,
  replaceUnderscore = true,
  onToggleReplaceUnderscore,
  onRequestImportTags
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  const [cursorPos, setCursorPos] = useState(value.length);
  const [acItems, setAcItems] = useState<TagEntry[]>([]);
  const [acOpen, setAcOpen] = useState(false);
  const [acIndex, setAcIndex] = useState(0);

  const [showRelated, setShowRelated] = useState(false);
  const [relatedBaseTag, setRelatedBaseTag] = useState("");
  const [relatedItems, setRelatedItems] = useState<RelatedTagEntry[]>([]);
  const [loadingRelated, setLoadingRelated] = useState(false);

  const acTimerRef = useRef<number | null>(null);
  const relTimerRef = useRef<number | null>(null);

  // Conjunto de tags já presentes no prompt atual para destacar nas Relacionadas
  const existingTagsSet = useMemo(() => {
    const set = new Set<string>();
    const parts = value.split(/[,\n]/);
    for (const part of parts) {
      const norm = normalizeTagForCompare(part);
      if (norm) set.add(norm);
    }
    return set;
  }, [value]);

  const currentSegment = useMemo(() => getSegmentAtCursor(value, cursorPos), [value, cursorPos]);
  const activeTagKey = useMemo(() => normalizeTagForCompare(currentSegment.clean), [currentSegment.clean]);

  // Fecha dropdown ao clicar fora do componente
  useEffect(() => {
    const handleClickOutside = (ev: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(ev.target as Node)) {
        setAcOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Busca autocomplete ao digitar
  const triggerAutocomplete = useCallback(
    (nextVal: string, nextCursor: number) => {
      if (readOnly || !tagStatus?.tagsCsvExists) {
        setAcOpen(false);
        return;
      }
      const seg = getSegmentAtCursor(nextVal, nextCursor);
      const q = normalizeTagForCompare(seg.clean);
      if (q.length < 2) {
        setAcItems([]);
        setAcOpen(false);
        return;
      }

      if (acTimerRef.current) window.clearTimeout(acTimerRef.current);
      acTimerRef.current = window.setTimeout(async () => {
        try {
          const hits = await window.studioAPI.tagsSearch(q, null, 25);
          setAcItems(hits);
          setAcIndex(0);
          setAcOpen(hits.length > 0);
        } catch {
          setAcOpen(false);
        }
      }, 60);
    },
    [readOnly, tagStatus?.tagsCsvExists]
  );

  // Carrega tags relacionadas quando o painel está aberto e a tag sob o cursor muda
  useEffect(() => {
    if (!showRelated) return;
    if (!tagStatus?.indexReady || !activeTagKey) {
      setRelatedBaseTag(activeTagKey);
      setRelatedItems([]);
      return;
    }

    if (relTimerRef.current) window.clearTimeout(relTimerRef.current);
    setLoadingRelated(true);
    relTimerRef.current = window.setTimeout(async () => {
      try {
        const items = await window.studioAPI.tagsRelated(activeTagKey, 30);
        setRelatedBaseTag(activeTagKey);
        setRelatedItems(items);
      } catch {
        setRelatedItems([]);
      } finally {
        setLoadingRelated(false);
      }
    }, 80);

    return () => {
      if (relTimerRef.current) window.clearTimeout(relTimerRef.current);
    };
  }, [showRelated, activeTagKey, tagStatus?.indexReady]);

  const syncCursor = () => {
    const el = inputRef.current;
    if (!el) return;
    const pos = el.selectionStart ?? value.length;
    setCursorPos(pos);
  };

  const insertAutocompleteTag = (entry: TagEntry) => {
    if (readOnly) return;
    const el = inputRef.current;
    const pos = el?.selectionStart ?? cursorPos;
    const seg = getSegmentAtCursor(value, pos);
    const formatted = formatTagForInsertion(entry.tag, replaceUnderscore);

    const prefix = value.slice(0, seg.start);
    const suffix = value.slice(seg.end);
    const needsLeadingSpace = prefix.length > 0 && !prefix.endsWith(" ") && !prefix.endsWith("\n");
    const hasTrailingComma = suffix.trimStart().startsWith(",");
    const inserted = `${needsLeadingSpace ? " " : ""}${formatted}${hasTrailingComma ? "" : ", "}`;

    const nextValue = `${prefix}${inserted}${suffix}`;
    const nextCursor = prefix.length + inserted.length;

    onChange(nextValue);
    setAcOpen(false);
    setAcItems([]);
    setCursorPos(nextCursor);

    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const insertRelatedTag = (entry: RelatedTagEntry) => {
    if (readOnly) return;
    const norm = normalizeTagForCompare(entry.tag);
    if (existingTagsSet.has(norm)) return;

    const formatted = formatTagForInsertion(entry.tag, replaceUnderscore);
    const trimmed = value.trim();
    const nextValue = !trimmed
      ? formatted
      : trimmed.endsWith(",")
        ? `${trimmed} ${formatted}`
        : `${trimmed}, ${formatted}`;
    onChange(nextValue);
    setCursorPos(nextValue.length);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (!acOpen || acItems.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAcIndex((prev) => (prev + 1) % acItems.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAcIndex((prev) => (prev - 1 + acItems.length) % acItems.length);
    } else if (e.key === "Tab" || e.key === "Enter") {
      e.preventDefault();
      const chosen = acItems[acIndex] ?? acItems[0];
      if (chosen) insertAutocompleteTag(chosen);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setAcOpen(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const nextVal = e.target.value;
    const nextPos = e.target.selectionStart ?? nextVal.length;
    onChange(nextVal);
    setCursorPos(nextPos);
    triggerAutocomplete(nextVal, nextPos);
  };

  const tagsReady = Boolean(tagStatus?.tagsCsvExists);
  const indexReady = Boolean(tagStatus?.indexReady);

  return (
    <div className="tag-input-wrap" ref={wrapRef}>
      <div style={{ position: "relative" }}>
        {multiline ? (
          <textarea
            ref={(el) => {
              inputRef.current = el;
            }}
            className={className}
            style={style}
            value={value}
            readOnly={readOnly}
            placeholder={placeholder}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onClick={syncCursor}
            onKeyUp={syncCursor}
            onFocus={syncCursor}
          />
        ) : (
          <input
            ref={(el) => {
              inputRef.current = el;
            }}
            type="text"
            className={className}
            style={style}
            value={value}
            readOnly={readOnly}
            placeholder={placeholder}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onClick={syncCursor}
            onKeyUp={syncCursor}
            onFocus={syncCursor}
          />
        )}

        {acOpen && acItems.length > 0 && (
          <div className="tag-ac-dropdown" role="listbox">
            {acItems.map((item, idx) => {
              const catClass = `tag-cat-${item.category}`;
              const catLabel = CATEGORY_LABELS[item.category] ?? "Tag";
              const displayTag = formatTagForInsertion(item.tag, replaceUnderscore);
              return (
                <button
                  key={`${item.tag}-${idx}`}
                  type="button"
                  className={`tag-ac-item ${catClass} ${idx === acIndex ? "active" : ""}`}
                  onMouseDown={(ev) => {
                    ev.preventDefault();
                    insertAutocompleteTag(item);
                  }}
                >
                  <span className="tag-ac-name">
                    {displayTag}
                    {item.alias && <span className="tag-ac-alias">({item.alias.split(",")[0]})</span>}
                  </span>
                  <span className="tag-ac-meta">
                    <span className="tag-cat-pill">{catLabel}</span>
                    <span>{formatCount(item.count)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="tag-input-toolbar">
        <div className="tag-input-toolbar-left">
          <button
            type="button"
            className={`small ${showRelated ? "primary" : ""}`}
            onClick={() => {
              syncCursor();
              setShowRelated((prev) => !prev);
            }}
            title="Exibe as tags que mais co-ocorrem com a tag sob o cursor"
          >
            Tags Relacionadas (%){activeTagKey ? `: ${activeTagKey.replace(/_/g, " ")}` : ""}
          </button>
          {onToggleReplaceUnderscore && (
            <button
              type="button"
              className="small"
              onClick={onToggleReplaceUnderscore}
              title="Alterna entre substituir '_' por espaço ou manter '_' ao inserir tags"
            >
              {replaceUnderscore ? "_ -> espaço" : "Manter _"}
            </button>
          )}
        </div>
        <div className="tag-input-toolbar-right">
          {!tagsReady && onRequestImportTags && (
            <button
              type="button"
              className="small"
              onClick={onRequestImportTags}
              title="Importar CSVs do autocomplete-plus para runtime/data/dictionary/"
            >
              Importar CSV de Tags
            </button>
          )}
          {tagStatus?.indexing && (
            <span>Indexando ({tagStatus.indexingProgress}%)...</span>
          )}
        </div>
      </div>

      {showRelated && (
        <div className="tag-related-panel">
          <div className="tag-related-header">
            <span>
              {relatedBaseTag ? (
                <>
                  Relacionadas a <strong>{relatedBaseTag.replace(/_/g, " ")}</strong>
                </>
              ) : (
                "Clique sobre qualquer tag no campo acima para ver co-ocorrências (%)"
              )}
            </span>
            <button type="button" className="small" onClick={() => setShowRelated(false)}>
              Fechar
            </button>
          </div>

          {!tagsReady ? (
            <div style={{ fontSize: 11, color: "#93a1b8" }}>
              CSVs de tags ainda não importados.{" "}
              {onRequestImportTags && (
                <button type="button" className="small primary" onClick={onRequestImportTags}>
                  Importar do Autocomplete-Plus
                </button>
              )}
            </div>
          ) : !indexReady ? (
            <div style={{ fontSize: 11, color: "#93a1b8" }}>
              {tagStatus?.indexing
                ? `${tagStatus.indexingMessage} (${tagStatus.indexingProgress}%)`
                : "Índice de co-ocorrência indisponível (verifique danbooru_tags_cooccurrence.csv)."}
            </div>
          ) : loadingRelated ? (
            <div style={{ fontSize: 11, color: "#93a1b8" }}>Buscando co-ocorrências...</div>
          ) : !activeTagKey ? (
            <div style={{ fontSize: 11, color: "#93a1b8" }}>
              Posicione o cursor sobre uma tag separada por vírgula.
            </div>
          ) : relatedItems.length === 0 ? (
            <div style={{ fontSize: 11, color: "#93a1b8" }}>
              Nenhuma co-ocorrência encontrada para "{activeTagKey}".
            </div>
          ) : (
            <div className="tag-related-list">
              {relatedItems.map((rel) => {
                const isInPrompt = existingTagsSet.has(normalizeTagForCompare(rel.tag));
                const label = formatTagForInsertion(rel.tag, replaceUnderscore);
                const catName = CATEGORY_LABELS[rel.category] ?? "Tag";
                return (
                  <button
                    key={rel.tag}
                    type="button"
                    className={`tag-rel-chip ${isInPrompt ? "in-prompt" : ""}`}
                    disabled={readOnly}
                    onClick={() => insertRelatedTag(rel)}
                    title={
                      readOnly
                        ? "Ative o Override manual para inserir tags neste campo"
                        : `${rel.tag} (${catName} | ${formatCount(rel.count)} posts | ${rel.percent}% co-ocorrência)${isInPrompt ? " — já presente no prompt" : " — clique para inserir"}`
                    }
                  >
                    <span className={`tag-dot tag-dot-${rel.category}`} />
                    <span>{label}</span>
                    <span className="tag-rel-pct">{rel.percent}%</span>
                    {isInPrompt && <span>[ok]</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
