import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../../i18n";

export interface CommandPaletteItem {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  shortcut?: string;
  keywords?: string;
  onExecute: () => void | Promise<void>;
}

interface CommandPaletteModalProps {
  items: CommandPaletteItem[];
  onClose: () => void;
}

function normalizePt(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({ items, onClose }) => {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const filtered = useMemo(() => {
    const q = normalizePt(query);
    if (!q) return items;
    const tokens = q.split(/\s+/).filter(Boolean);
    return items.filter((item) => {
      const hay = normalizePt(
        `${item.label} ${item.subtitle ?? ""} ${item.group} ${item.keywords ?? ""} ${item.shortcut ?? ""}`
      );
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [items, query]);

  // Agrupa preservando ordem dos grupos
  const grouped = useMemo(() => {
    const map = new Map<string, Array<{ item: CommandPaletteItem; flatIdx: number }>>();
    filtered.forEach((item, flatIdx) => {
      const list = map.get(item.group) ?? [];
      list.push({ item, flatIdx });
      map.set(item.group, list);
    });
    return Array.from(map.entries());
  }, [filtered]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const el = itemRefs.current[activeIndex];
    if (el) {
      el.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, filtered.length]);

  const executeItem = (item?: CommandPaletteItem) => {
    if (!item) return;
    onClose();
    void item.onExecute();
  };

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        onClose();
        return;
      }
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
        return;
      }
      if (ev.key === "ArrowUp") {
        ev.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
        return;
      }
      if (ev.key === "Enter") {
        ev.preventDefault();
        executeItem(filtered[activeIndex]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filtered, activeIndex, onClose]);

  return createPortal(
    <div
      className="cmd-palette-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("palette.ariaLabel")}
      onClick={onClose}
    >
      <div className="cmd-palette-card" onClick={(e) => e.stopPropagation()}>
        <div className="cmd-palette-input-row">
          <span className="cmd-palette-icon" aria-hidden="true">⌘</span>
          <input
            ref={inputRef}
            type="text"
            className="cmd-palette-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("palette.placeholder")}
            aria-label={t("palette.searchAria")}
          />
          <kbd className="cmd-palette-kbd">Esc</kbd>
        </div>

        <div className="cmd-palette-list" role="listbox">
          {filtered.length === 0 ? (
            <div className="cmd-palette-empty">
              {t("palette.empty", { query: query.trim() })}
            </div>
          ) : (
            grouped.map(([groupName, entries]) => (
              <div key={groupName} className="cmd-palette-group">
                <div className="cmd-palette-group-label">{groupName}</div>
                {entries.map(({ item, flatIdx }) => {
                  const isActive = flatIdx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        itemRefs.current[flatIdx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      className={`cmd-palette-item ${isActive ? "active" : ""}`}
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={() => executeItem(item)}
                    >
                      <div className="cmd-palette-item-text">
                        <span className="cmd-palette-item-label">{item.label}</span>
                        {item.subtitle && (
                          <span className="cmd-palette-item-sub">{item.subtitle}</span>
                        )}
                      </div>
                      {item.shortcut && <kbd className="cmd-palette-kbd">{item.shortcut}</kbd>}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="cmd-palette-footer">
          <span>{t("palette.footerHint")}</span>
          <span className="tabular-nums">{t("palette.count", { count: filtered.length })}</span>
        </div>
      </div>
    </div>,
    document.body
  );
};
