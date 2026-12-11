import React, { useMemo, useState } from "react";
import {
  formatLoraCategoryLabel,
  isLoraCompatibleWithFamily
} from "../../../shared/guides";
import type {
  LoraCatalogFile,
  LoraEntry,
  LoraFolderEngine,
  ModelFamily
} from "../../../shared/types";
import { useI18n } from "../../i18n";
import {
  normalizeLoraPath,
  resolveLoraCatalogEntry
} from "../LoraStackPanel";

interface ProjectLoraPickerProps {
  value: LoraEntry[];
  onChange: (next: LoraEntry[]) => void;
  availableLoras: string[];
  loraCatalog: LoraCatalogFile | null;
  activeFamily: ModelFamily;
  title?: string;
}

function quickPathEngine(name: string): LoraFolderEngine {
  const parts = (name || "").replace(/\\/g, "/").split("/").filter(Boolean);
  if (parts.length >= 2) {
    const first = parts[0].toLowerCase();
    if (first === "illustrious_noobai" || first === "illustrious" || first === "noobai") {
      return "illustrious_noobai";
    }
    if (first === "pony") return "pony";
    if (first === "anima") return "anima";
    if (first === "z-image" || first === "z_image" || first === "zimage") return "zimage";
    if (first === "sdxl") return "sdxl";
    if (first === "qwen_edit" || first === "qwen-edit") return "qwen_edit";
  }
  const lower = (name || "").toLowerCase();
  if (/qwen[-_ ]?image|qwen[-_ ]?edit/.test(lower)) return "qwen_edit";
  if (/z[-_ ]?image|z[-_]?turbo/.test(lower)) return "zimage";
  if (/anima/.test(lower.replace(/animagine/g, ""))) return "anima";
  if (/noobai|illustrious|ilxl/.test(lower)) return "illustrious_noobai";
  if (/pony|pdxl/.test(lower)) return "pony";
  if (/sdxl/.test(lower)) return "sdxl";
  return "unknown";
}

function quickPathCategory(name: string): string {
  const parts = (name || "").replace(/\\/g, "/").split("/").filter(Boolean);
  return parts.length >= 3 ? parts[1] : "Geral";
}

function shortLoraName(fullPath: string): string {
  const parts = (fullPath || "").split(/[\\/]/);
  return (parts[parts.length - 1] || fullPath).replace(/\.(safetensors|pt|ckpt)$/i, "");
}

function clampSliderWeight(v: number): number {
  if (!Number.isFinite(v)) return 0.75;
  return Math.max(-1.0, Math.min(1.5, Math.round(v * 100) / 100));
}

export const ProjectLoraPicker: React.FC<ProjectLoraPickerProps> = ({
  value,
  onChange,
  availableLoras,
  loraCatalog,
  activeFamily,
  title
}) => {
  const { bi } = useI18n();
  const effectiveTitle = title ?? bi("Art Direction LoRAs", "LoRAs da Direção de Arte");
  const [search, setSearch] = useState("");
  const [onlyCompatible, setOnlyCompatible] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [pickerOpen, setPickerOpen] = useState(false);

  const allKnownLoras = useMemo(() => {
    const map = new Map<string, string>();
    for (const name of availableLoras) {
      map.set(normalizeLoraPath(name), name);
    }
    if (loraCatalog?.entries) {
      for (const entry of Object.values(loraCatalog.entries)) {
        const key = normalizeLoraPath(entry.comfyName);
        if (!map.has(key)) map.set(key, entry.comfyName);
      }
    }
    return Array.from(map.values());
  }, [availableLoras, loraCatalog]);

  const selectedNormSet = useMemo(
    () => new Set(value.map((l) => normalizeLoraPath(l.name))),
    [value]
  );

  const motorFiltered = useMemo(() => {
    return allKnownLoras.filter((name) => {
      if (!onlyCompatible) return true;
      const entry = resolveLoraCatalogEntry(loraCatalog, name);
      const eng = entry?.engine ?? quickPathEngine(name);
      return isLoraCompatibleWithFamily(eng, activeFamily) !== "incompatible";
    });
  }, [allKnownLoras, loraCatalog, onlyCompatible, activeFamily]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const name of motorFiltered) {
      const entry = resolveLoraCatalogEntry(loraCatalog, name);
      const cat = entry?.category || quickPathCategory(name);
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) =>
      formatLoraCategoryLabel(a[0]).localeCompare(formatLoraCategoryLabel(b[0]), "pt-BR")
    );
  }, [motorFiltered, loraCatalog]);

  const filteredLoras = useMemo(() => {
    const q = search.trim().toLowerCase();
    return motorFiltered
      .filter((name) => {
        const entry = resolveLoraCatalogEntry(loraCatalog, name);
        const cat = entry?.category || quickPathCategory(name);
        if (categoryFilter === "favorites" && !entry?.favorite) return false;
        if (categoryFilter !== "all" && categoryFilter !== "favorites" && cat !== categoryFilter) {
          return false;
        }
        if (!q) return true;
        return (
          name.toLowerCase().includes(q) ||
          (entry?.displayName ?? "").toLowerCase().includes(q) ||
          (entry?.triggerWords ?? "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const eA = resolveLoraCatalogEntry(loraCatalog, a);
        const eB = resolveLoraCatalogEntry(loraCatalog, b);
        const fA = eA?.favorite ? 1 : 0;
        const fB = eB?.favorite ? 1 : 0;
        if (fA !== fB) return fB - fA;
        return (eA?.displayName || shortLoraName(a)).localeCompare(
          eB?.displayName || shortLoraName(b),
          "pt-BR",
          { sensitivity: "base" }
        );
      })
      .slice(0, 80);
  }, [motorFiltered, loraCatalog, categoryFilter, search]);

  const handleAdd = (loraName: string) => {
    if (selectedNormSet.has(normalizeLoraPath(loraName))) return;
    const entry = resolveLoraCatalogEntry(loraCatalog, loraName);
    const weight = clampSliderWeight(entry?.defaultStrengthModel ?? 0.75);
    const clipWeight = clampSliderWeight(entry?.defaultStrengthClip ?? weight);
    onChange([
      ...value,
      {
        name: loraName,
        strengthModel: weight,
        strengthClip: clipWeight,
        enabled: true,
        triggerWords: entry?.triggerWords ?? ""
      }
    ]);
  };

  const handleUpdate = (index: number, patch: Partial<LoraEntry>) => {
    onChange(value.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  };

  const handleRemove = (index: number) => {
    onChange(value.filter((_, idx) => idx !== index));
  };

  return (
    <div className="proj-lora-box">
      <div className="proj-lora-header">
        <span className="proj-sub-label">
          {effectiveTitle} ({value.filter((l) => l.enabled).length}/{value.length})
        </span>
        <button
          type="button"
          className="small primary"
          onClick={() => setPickerOpen((prev) => !prev)}
        >
          {pickerOpen ? bi("Close Catalog", "Fechar Catálogo") : bi("+ Add LoRA", "+ Adicionar LoRA")}
        </button>
      </div>

      {value.length === 0 ? (
        <div className="proj-muted-hint">
          {bi(
            'No LoRA linked to this entity. Click "+ Add LoRA" to pick from the catalog.',
            'Nenhuma LoRA vinculada a esta entidade. Clique em "+ Adicionar LoRA" para escolher do catálogo.'
          )}
        </div>
      ) : (
        <div className="proj-lora-active-list">
          {value.map((lora, idx) => {
            const entry = resolveLoraCatalogEntry(loraCatalog, lora.name);
            const displayName = entry?.displayName || shortLoraName(lora.name);
            return (
              <div key={`${lora.name}_${idx}`} className="proj-lora-active-item">
                <div className="proj-lora-active-top">
                  <label className="checkbox-row" style={{ gap: 6, margin: 0 }}>
                    <input
                      type="checkbox"
                      checked={lora.enabled}
                      onChange={(e) => handleUpdate(idx, { enabled: e.target.checked })}
                    />
                    <span className="proj-lora-name" title={lora.name}>
                      {displayName}
                    </span>
                  </label>
                  <button
                    type="button"
                    className="small"
                    onClick={() => handleRemove(idx)}
                    title={bi("Remove LoRA", "Remover LoRA")}
                  >
                    ✕
                  </button>
                </div>

                <div className="proj-lora-slider-row">
                  <span className="proj-muted-hint" style={{ minWidth: 38 }}>
                    {bi("Weight", "Peso")}
                  </span>
                  <div className="lora-slider-track-wrap">
                    <span className="lora-slider-zero-tick" />
                    <input
                      type="range"
                      min={-1.0}
                      max={1.5}
                      step={0.05}
                      value={clampSliderWeight(lora.strengthModel)}
                      onChange={(e) => {
                        const v = clampSliderWeight(Number(e.target.value));
                        handleUpdate(idx, { strengthModel: v, strengthClip: v });
                      }}
                    />
                  </div>
                  <input
                    type="number"
                    className="lora-slider-num-input"
                    min={-1.0}
                    max={1.5}
                    step={0.05}
                    value={lora.strengthModel}
                    onChange={(e) => {
                      const v = clampSliderWeight(Number(e.target.value));
                      handleUpdate(idx, { strengthModel: v, strengthClip: v });
                    }}
                  />
                </div>

                {lora.triggerWords && (
                  <div className="proj-lora-triggers" title={lora.triggerWords}>
                    Triggers: {lora.triggerWords}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {pickerOpen && (
        <div className="proj-lora-catalog-drawer">
          <div className="proj-lora-filter-bar">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={bi(
                `Search LoRA compatible with ${activeFamily.toUpperCase()}...`,
                `Buscar LoRA compatível com ${activeFamily.toUpperCase()}...`
              )}
            />
            <label className="checkbox-row" style={{ whiteSpace: "nowrap", fontSize: 11 }}>
              <input
                type="checkbox"
                checked={onlyCompatible}
                onChange={(e) => setOnlyCompatible(e.target.checked)}
              />
              <span>{bi(`${activeFamily.toUpperCase()} only`, `Só ${activeFamily.toUpperCase()}`)}</span>
            </label>
          </div>

          <div className="lora-cat-filters">
            <button
              type="button"
              className={`chip ${categoryFilter === "all" ? "active-chip" : ""}`}
              onClick={() => setCategoryFilter("all")}
            >
              {bi("All", "Todas")} ({motorFiltered.length})
            </button>
            <button
              type="button"
              className={`chip ${categoryFilter === "favorites" ? "active-chip" : ""}`}
              onClick={() => setCategoryFilter("favorites")}
            >
              {bi("★ Favorites", "★ Favoritas")}
            </button>
            {categories.map(([cat, count]) => (
              <button
                key={cat}
                type="button"
                className={`chip ${categoryFilter === cat ? "active-chip" : ""}`}
                onClick={() => setCategoryFilter(cat)}
              >
                {formatLoraCategoryLabel(cat)} ({count})
              </button>
            ))}
          </div>

          <div className="proj-lora-picker-list">
            {filteredLoras.length === 0 ? (
              <div className="proj-muted-hint" style={{ padding: 8 }}>
                {bi("No LoRA found for current filters.", "Nenhuma LoRA encontrada para os filtros atuais.")}
              </div>
            ) : (
              filteredLoras.map((loraName) => {
                const entry = resolveLoraCatalogEntry(loraCatalog, loraName);
                const label = entry?.displayName || shortLoraName(loraName);
                const alreadyAdded = selectedNormSet.has(normalizeLoraPath(loraName));
                return (
                  <div key={loraName} className="proj-lora-picker-row" title={loraName}>
                    <div className="proj-lora-picker-info">
                      <span className="proj-lora-picker-name">
                        {entry?.favorite ? "★ " : ""}
                        {label}
                      </span>
                      <span className="proj-lora-picker-sub">
                        {formatLoraCategoryLabel(entry?.category || quickPathCategory(loraName))}
                        {entry?.triggerWords ? ` · ${entry.triggerWords}` : ""}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="small primary"
                      disabled={alreadyAdded}
                      onClick={() => handleAdd(loraName)}
                    >
                      {alreadyAdded ? bi("Active", "Ativa") : bi("+ Use", "+ Usar")}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
