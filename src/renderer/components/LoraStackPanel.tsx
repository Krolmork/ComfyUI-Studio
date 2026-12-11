import React, { useMemo, useState } from "react";
import {
  formatLoraCategoryLabel,
  getLoraIncompatibilityReason,
  isLoraCompatibleWithFamily
} from "../../shared/guides";
import {
  LoraCatalogEntry,
  LoraCatalogEntryPatch,
  LoraCatalogFile,
  LoraEntry,
  LoraFolderEngine,
  ModelFamily
} from "../../shared/types";

export type LoraOrigin = "style" | "character" | "outfit" | "slot" | "manual";

export interface SlotLoraGroup {
  slotId: string;
  originLabel: string;
  entityCategory?: "characters" | "outfits";
  entityId?: string;
  loras: LoraEntry[];
}

export interface MergedLoraItem {
  key: string;
  origin: LoraOrigin;
  originLabel?: string;
  entityCategory?: "styles" | "characters" | "outfits";
  entityId?: string;
  entry: LoraEntry;
  manualIndex?: number;
}

export function normalizeLoraPath(name: string): string {
  return (name || "").replace(/\//g, "\\").trim().toLowerCase();
}

export function extractLoraBaseName(name: string): string {
  const parts = (name || "").replace(/\\/g, "/").split("/");
  return (parts[parts.length - 1] || name || "").trim().toLowerCase();
}

export function isLoraAvailableInComfy(
  loraName: string,
  availableLoras: string[],
  comfyConnected = true
): boolean {
  if (!comfyConnected) return true;
  const target = normalizeLoraPath(loraName);
  if (!target) return false;
  if (availableLoras.some((cand) => normalizeLoraPath(cand) === target)) {
    return true;
  }
  // Basename Auto-Heal: fichas antigas 1-nível continuam válidas após reorganização em 2 níveis
  const targetBase = extractLoraBaseName(loraName);
  if (!targetBase) return false;
  return availableLoras.some((cand) => extractLoraBaseName(cand) === targetBase);
}

export function resolveLoraCatalogEntry(
  catalogFile: LoraCatalogFile | null | undefined,
  loraName: string
): LoraCatalogEntry | null {
  if (!loraName || !catalogFile?.entries) return null;
  const entries = catalogFile.entries;
  const forward = loraName.replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (entries[forward]) return entries[forward];

  const targetLower = forward.toLowerCase();
  for (const [k, item] of Object.entries(entries)) {
    if (k.toLowerCase() === targetLower) return item;
    if (item.comfyName.replace(/\\/g, "/").toLowerCase() === targetLower) return item;
  }

  const targetBase = extractLoraBaseName(loraName);
  if (targetBase) {
    for (const item of Object.values(entries)) {
      if (extractLoraBaseName(item.comfyName) === targetBase) return item;
    }
  }
  return null;
}

function shortLoraName(fullPath: string): string {
  const parts = (fullPath || "").split(/[\\/]/);
  const base = parts[parts.length - 1] || fullPath;
  return base.replace(/\.(safetensors|pt|ckpt)$/i, "");
}

function clampWeight(v: number): number {
  if (!Number.isFinite(v)) return 0.75;
  return Math.max(-2, Math.min(2, Math.round(v * 100) / 100));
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
  const withoutAnimagine = lower.replace(/animagine/g, "");
  if (/qwen[-_ ]?image|qwen[-_ ]?edit/.test(lower)) return "qwen_edit";
  if (/z[-_ ]?image|(?:^|[^a-z0-9])zit(?:$|[^a-z0-9])|z[-_]?turbo/.test(lower)) return "zimage";
  if (
    /(?:^|[^a-z0-9])anima(?:$|[^a-z0-9])|wai[-_]?anima|hassaku[-_]?anima|nova[-_]?anime[-_]?am|moefussion[-_]?v3|cosmos/.test(
      withoutAnimagine
    )
  ) {
    return "anima";
  }
  if (/noobai|noob[-_ ]?xl|vpred|illustrious|ilxl|(?:^|[^a-z0-9])(ill|il|ilv\d+)(?:[^a-z0-9]|$)/.test(lower)) {
    return "illustrious_noobai";
  }
  if (/pony|pdxl|(?:^|[^a-z0-9])(pxl|xlp)(?:[^a-z0-9]|$)/.test(lower)) return "pony";
  if (/flux|klein/.test(lower)) return "flux";
  if (/sdxl|(?:^|[^a-z0-9])xl(?:[^a-z0-9]|$)/.test(lower)) return "sdxl";
  if (/sd1\.?5|v1[-_.]?5/.test(lower)) return "sd15";
  return "unknown";
}

function quickPathCategory(name: string): string {
  const parts = (name || "").replace(/\\/g, "/").split("/").filter(Boolean);
  if (parts.length >= 3) return parts[1];
  return "Geral";
}

function quickIsSlider(category: string, name: string): boolean {
  if (category.toLowerCase().includes("slider")) return true;
  return /slider|detailer|add[-_ ]?detail|enhancer|more[-_ ]?detail/i.test(name);
}

const ORIGIN_META: Record<LoraOrigin, { label: string; cls: string }> = {
  style: { label: "[Estilo]", cls: "lora-badge-style" },
  character: { label: "[Personagem]", cls: "lora-badge-char" },
  outfit: { label: "[Roupa]", cls: "lora-badge-outfit" },
  slot: { label: "[Palco]", cls: "lora-badge-slot" },
  manual: { label: "[Manual]", cls: "lora-badge-manual" }
};

const ENGINE_BADGE: Record<LoraFolderEngine, { tag: string; label: string; cls: string }> = {
  illustrious_noobai: { tag: "[IL/NoobAI]", label: "Illustrious/NoobAI", cls: "lora-fam-il" },
  pony: { tag: "[Pony]", label: "Pony", cls: "lora-fam-pony" },
  anima: { tag: "[Anima]", label: "Anima", cls: "lora-fam-anima" },
  zimage: { tag: "[Z-Image]", label: "Z-Image", cls: "lora-fam-zimage" },
  qwen_edit: { tag: "[Qwen Edit]", label: "Qwen Edit", cls: "lora-fam-qwen_edit" },
  sdxl: { tag: "[SDXL]", label: "SDXL", cls: "lora-fam-sdxl" },
  flux: { tag: "[Flux]", label: "Flux", cls: "lora-fam-flux" },
  sd15: { tag: "[SD1.5]", label: "SD 1.5", cls: "lora-fam-sd15" },
  unknown: { tag: "[?]", label: "Desconhecido", cls: "lora-fam-unk" }
};

export function buildMergedLoraStack(
  styleLoras: LoraEntry[],
  characterLoras: LoraEntry[],
  outfitLoras: LoraEntry[],
  manualLoras: LoraEntry[],
  inheritedOverrides: Record<string, Partial<LoraEntry>>,
  slotLoraGroups: SlotLoraGroup[] = []
): MergedLoraItem[] {
  const items: MergedLoraItem[] = [];

  const pushInherited = (origin: "style" | "character" | "outfit", list: LoraEntry[]) => {
    const entityCategory: "styles" | "characters" | "outfits" =
      origin === "style" ? "styles" : origin === "character" ? "characters" : "outfits";
    list.forEach((base, idx) => {
      const key = `${origin}:${base.name}:${idx}`;
      const ov = inheritedOverrides[key];
      items.push({
        key,
        origin,
        entityCategory,
        entry: ov ? { ...base, ...ov } : base
      });
    });
  };

  pushInherited("style", styleLoras);
  pushInherited("character", characterLoras);
  pushInherited("outfit", outfitLoras);

  const seenSlotLoraNames = new Set<string>(items.map((i) => normalizeLoraPath(i.entry.name)));
  for (const group of slotLoraGroups) {
    group.loras.forEach((base, idx) => {
      const norm = normalizeLoraPath(base.name);
      if (seenSlotLoraNames.has(norm)) return;
      seenSlotLoraNames.add(norm);
      const key = `slot:${group.slotId}:${base.name}:${idx}`;
      const ov = inheritedOverrides[key];
      items.push({
        key,
        origin: "slot",
        originLabel: `[${group.originLabel}]`,
        entityCategory: group.entityCategory,
        entityId: group.entityId,
        entry: ov ? { ...base, ...ov } : base
      });
    });
  }

  manualLoras.forEach((entry, idx) => {
    items.push({
      key: `manual:${entry.name}:${idx}`,
      origin: "manual",
      entry,
      manualIndex: idx
    });
  });

  return items;
}

interface LoraStackPanelProps {
  availableLoras: string[];
  comfyConnected: boolean;
  activeFamily: ModelFamily;
  loraCatalog: LoraCatalogFile | null;
  offlineMode: boolean;
  scanningLoras: boolean;
  onScanLocalLoras: () => Promise<void>;
  onLookupLoraCivitai: (filename: string) => Promise<LoraCatalogEntry | null>;
  onUpdateLoraEntry: (keyOrName: string, patch: LoraCatalogEntryPatch) => Promise<LoraCatalogEntry | null>;
  onToggleLoraFavorite: (filename: string) => Promise<void>;
  onInjectTriggersToPrompt: (triggers: string) => void;
  manualPromptOverride: boolean;
  onRemoveMissingLoraFromEntity: (item: MergedLoraItem) => Promise<void>;
  styleLoras: LoraEntry[];
  characterLoras: LoraEntry[];
  outfitLoras: LoraEntry[];
  slotLoraGroups?: SlotLoraGroup[];
  manualLoras: LoraEntry[];
  inheritedOverrides: Record<string, Partial<LoraEntry>>;
  onChangeManualLoras: (next: LoraEntry[]) => void;
  onUpdateInheritedOverride: (key: string, patch: Partial<LoraEntry>) => void;
  onResetInheritedOverrides: () => void;
  onBindLoraToEntity: (target: "styles" | "characters" | "outfits", lora: LoraEntry) => Promise<void>;
  canBindStyle: boolean;
  canBindCharacter: boolean;
  canBindOutfit: boolean;
  styleName?: string;
  characterName?: string;
  outfitName?: string;
}

export const LoraStackPanel: React.FC<LoraStackPanelProps> = ({
  availableLoras,
  comfyConnected,
  activeFamily,
  loraCatalog,
  offlineMode,
  scanningLoras,
  onScanLocalLoras,
  onLookupLoraCivitai,
  onUpdateLoraEntry,
  onToggleLoraFavorite,
  onInjectTriggersToPrompt,
  manualPromptOverride,
  onRemoveMissingLoraFromEntity,
  styleLoras,
  characterLoras,
  outfitLoras,
  slotLoraGroups = [],
  manualLoras,
  inheritedOverrides,
  onChangeManualLoras,
  onUpdateInheritedOverride,
  onResetInheritedOverrides,
  onBindLoraToEntity,
  canBindStyle,
  canBindCharacter,
  canBindOutfit,
  styleName,
  characterName,
  outfitName
}) => {
  const [search, setSearch] = useState("");
  const [onlyCompatible, setOnlyCompatible] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [autoInjectTriggers, setAutoInjectTriggers] = useState(true);
  const [lockedMap, setLockedMap] = useState<Record<string, boolean>>({});
  const [bindingKey, setBindingKey] = useState<string | null>(null);
  const [cleaningKey, setCleaningKey] = useState<string | null>(null);
  const [openBindMenuKey, setOpenBindMenuKey] = useState<string | null>(null);
  const [civitaiBusyName, setCivitaiBusyName] = useState<string | null>(null);

  // Editor inline de metadados (salva direto em runtime/data/loras_catalog.json)
  const [editingLoraName, setEditingLoraName] = useState<string | null>(null);
  const [editTriggers, setEditTriggers] = useState("");
  const [editDefaultModel, setEditDefaultModel] = useState(0.75);
  const [editDefaultClip, setEditDefaultClip] = useState(0.75);
  const [editNotes, setEditNotes] = useState("");
  const [editFavorite, setEditFavorite] = useState(false);

  const isModelOnlyEngine =
    activeFamily === "anima" || activeFamily === "zimage" || activeFamily === "qwen_edit";

  const catalogCount = Object.keys(loraCatalog?.entries ?? {}).length;

  const getEntryMeta = (loraName: string) => {
    const entry = resolveLoraCatalogEntry(loraCatalog, loraName);
    const engine: LoraFolderEngine = entry?.engine ?? quickPathEngine(loraName);
    const category = entry?.category ?? quickPathCategory(loraName);
    const isSlider = entry?.isSlider ?? quickIsSlider(category, loraName);
    const displayName = entry?.displayName || shortLoraName(loraName);
    const triggerWords = entry?.triggerWords ?? "";
    const defaultStrengthModel = entry?.defaultStrengthModel ?? 0.75;
    const defaultStrengthClip = entry?.defaultStrengthClip ?? 0.75;
    const favorite = Boolean(entry?.favorite);
    const notes = entry?.notes ?? "";
    return {
      entry,
      engine,
      category,
      isSlider,
      displayName,
      triggerWords,
      defaultStrengthModel,
      defaultStrengthClip,
      favorite,
      notes
    };
  };

  // Etapa 1: filtro por Motor Ativo (Apenas compatíveis ligado por padrão)
  const motorFilteredLoras = useMemo(() => {
    return availableLoras.filter((name) => {
      if (!onlyCompatible) return true;
      const entry = resolveLoraCatalogEntry(loraCatalog, name);
      const eng = entry?.engine ?? quickPathEngine(name);
      return isLoraCompatibleWithFamily(eng, activeFamily) !== "incompatible";
    });
  }, [availableLoras, loraCatalog, onlyCompatible, activeFamily]);

  // Categorias dinâmicas presentes no motor filtrado (com contadores)
  const dynamicCategories = useMemo(() => {
    const counts = new Map<string, number>();
    let favoritesCount = 0;

    for (const name of motorFilteredLoras) {
      const entry = resolveLoraCatalogEntry(loraCatalog, name);
      if (entry?.favorite) favoritesCount += 1;
      const cat = entry?.category || quickPathCategory(name);
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }

    const sortedCats = Array.from(counts.entries()).sort((a, b) =>
      formatLoraCategoryLabel(a[0]).localeCompare(formatLoraCategoryLabel(b[0]), "pt-BR")
    );

    return {
      total: motorFilteredLoras.length,
      favoritesCount,
      categories: sortedCats
    };
  }, [motorFilteredLoras, loraCatalog]);

  const effectiveCategoryFilter = useMemo(() => {
    if (categoryFilter === "all" || categoryFilter === "favorites") return categoryFilter;
    const exists = dynamicCategories.categories.some(([cat]) => cat === categoryFilter);
    return exists ? categoryFilter : "all";
  }, [categoryFilter, dynamicCategories]);

  // Etapa 2: filtro por Categoria/Favoritas + Busca instantânea + Ordenação (★ Favoritas no topo)
  const filteredLoras = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = motorFilteredLoras.filter((name) => {
      const entry = resolveLoraCatalogEntry(loraCatalog, name);
      const fav = Boolean(entry?.favorite);
      const cat = entry?.category || quickPathCategory(name);

      if (effectiveCategoryFilter === "favorites" && !fav) return false;
      if (
        effectiveCategoryFilter !== "all" &&
        effectiveCategoryFilter !== "favorites" &&
        cat !== effectiveCategoryFilter
      ) {
        return false;
      }

      if (!q) return true;
      const inName = name.toLowerCase().includes(q);
      const inDisplay = (entry?.displayName ?? "").toLowerCase().includes(q);
      const inTriggers = (entry?.triggerWords ?? "").toLowerCase().includes(q);
      const inNotes = (entry?.notes ?? "").toLowerCase().includes(q);
      const inCat = formatLoraCategoryLabel(cat).toLowerCase().includes(q);
      return inName || inDisplay || inTriggers || inNotes || inCat;
    });

    return [...list].sort((a, b) => {
      const entryA = resolveLoraCatalogEntry(loraCatalog, a);
      const entryB = resolveLoraCatalogEntry(loraCatalog, b);
      const favA = entryA?.favorite ? 1 : 0;
      const favB = entryB?.favorite ? 1 : 0;
      if (favA !== favB) return favB - favA;
      const labelA = entryA?.displayName || shortLoraName(a);
      const labelB = entryB?.displayName || shortLoraName(b);
      return labelA.localeCompare(labelB, "pt-BR", { sensitivity: "base" });
    });
  }, [motorFilteredLoras, loraCatalog, effectiveCategoryFilter, search]);

  const mergedItems = useMemo(
    () =>
      buildMergedLoraStack(
        styleLoras,
        characterLoras,
        outfitLoras,
        manualLoras,
        inheritedOverrides,
        slotLoraGroups
      ),
    [styleLoras, characterLoras, outfitLoras, manualLoras, inheritedOverrides, slotLoraGroups]
  );

  const activeLoraNormSet = useMemo(
    () => new Set(mergedItems.map((item) => normalizeLoraPath(item.entry.name))),
    [mergedItems]
  );

  const incompatibleActiveItems = useMemo(() => {
    const list: Array<{ item: MergedLoraItem; reason: string }> = [];
    for (const item of mergedItems) {
      if (!item.entry.enabled) continue;
      const entry = resolveLoraCatalogEntry(loraCatalog, item.entry.name);
      const eng = entry?.engine ?? quickPathEngine(item.entry.name);
      const reason = getLoraIncompatibilityReason(eng, activeFamily);
      if (reason) {
        list.push({ item, reason });
      }
    }
    return list;
  }, [mergedItems, loraCatalog, activeFamily]);

  const activeCount = mergedItems.filter((item) => item.entry.enabled).length;
  const hasOverrides = Object.keys(inheritedOverrides).length > 0;

  const isLocked = (item: MergedLoraItem): boolean => {
    if (isModelOnlyEngine) return false;
    if (lockedMap[item.key] !== undefined) return lockedMap[item.key];
    return item.entry.strengthModel === item.entry.strengthClip;
  };

  const handleAddManual = (targetName: string) => {
    const clean = targetName.trim();
    if (!clean) return;
    const norm = normalizeLoraPath(clean);
    if (activeLoraNormSet.has(norm) || manualLoras.some((l) => normalizeLoraPath(l.name) === norm)) {
      return;
    }

    const meta = getEntryMeta(clean);
    const triggers = meta.triggerWords;

    onChangeManualLoras([
      ...manualLoras,
      {
        name: clean,
        strengthModel: meta.defaultStrengthModel,
        strengthClip: meta.defaultStrengthClip,
        enabled: true,
        triggerWords: autoInjectTriggers ? triggers : ""
      }
    ]);

    if (autoInjectTriggers && triggers.trim() && manualPromptOverride) {
      onInjectTriggersToPrompt(triggers);
    }
  };

  const updateItem = (item: MergedLoraItem, patch: Partial<LoraEntry>) => {
    if (item.origin === "manual" && item.manualIndex !== undefined) {
      const next = manualLoras.map((l, idx) => (idx === item.manualIndex ? { ...l, ...patch } : l));
      onChangeManualLoras(next);
    } else {
      onUpdateInheritedOverride(item.key, patch);
    }
  };

  const disableIncompatibleLoras = () => {
    const manualIndicesToDisable = new Set<number>();
    for (const { item } of incompatibleActiveItems) {
      if (item.origin === "manual" && item.manualIndex !== undefined) {
        manualIndicesToDisable.add(item.manualIndex);
      } else {
        onUpdateInheritedOverride(item.key, { enabled: false });
      }
    }
    if (manualIndicesToDisable.size > 0) {
      onChangeManualLoras(
        manualLoras.map((l, idx) =>
          manualIndicesToDisable.has(idx) ? { ...l, enabled: false } : l
        )
      );
    }
  };

  const removeManual = (manualIndex: number) => {
    onChangeManualLoras(manualLoras.filter((_, idx) => idx !== manualIndex));
  };

  const handleBind = async (
    target: "styles" | "characters" | "outfits",
    item: MergedLoraItem
  ) => {
    if (item.manualIndex === undefined) return;
    setBindingKey(item.key);
    try {
      await onBindLoraToEntity(target, item.entry);
      removeManual(item.manualIndex);
      setOpenBindMenuKey(null);
    } finally {
      setBindingKey(null);
    }
  };

  const handleCivitaiLookup = async (loraName: string, stackItem?: MergedLoraItem) => {
    setCivitaiBusyName(loraName);
    try {
      const updated = await onLookupLoraCivitai(loraName);
      if (updated && stackItem && updated.triggerWords.trim()) {
        updateItem(stackItem, { triggerWords: updated.triggerWords });
      }
    } finally {
      setCivitaiBusyName(null);
    }
  };

  const openEditorForLora = (loraName: string) => {
    if (editingLoraName === loraName) {
      setEditingLoraName(null);
      return;
    }
    const meta = getEntryMeta(loraName);
    setEditingLoraName(loraName);
    setEditTriggers(meta.triggerWords);
    setEditDefaultModel(meta.defaultStrengthModel);
    setEditDefaultClip(meta.defaultStrengthClip);
    setEditNotes(meta.notes);
    setEditFavorite(meta.favorite);
  };

  const saveInlineEditor = async () => {
    if (!editingLoraName) return;
    const saved = await onUpdateLoraEntry(editingLoraName, {
      triggerWords: editTriggers.trim(),
      defaultStrengthModel: clampWeight(editDefaultModel),
      defaultStrengthClip: clampWeight(editDefaultClip),
      notes: editNotes.trim(),
      favorite: editFavorite,
      userEdited: true
    });
    if (saved) {
      // Atualiza também na pilha ativa se a LoRA já estiver lá
      const normEdited = normalizeLoraPath(editingLoraName);
      for (const item of mergedItems) {
        if (normalizeLoraPath(item.entry.name) === normEdited) {
          updateItem(item, { triggerWords: saved.triggerWords });
        }
      }
    }
    setEditingLoraName(null);
  };

  const activeFamilyLabel = activeFamily.toUpperCase();

  return (
    <div className="section-card">
      <div className="section-header">
        <span className="section-title">
          Pilha de LoRAs ({activeCount}/{mergedItems.length})
        </span>
        <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
          <span className="lora-count-hint">
            {filteredLoras.length} visíveis / {availableLoras.length} total · {catalogCount} no catálogo
          </span>
          {hasOverrides && (
            <button
              className="small"
              onClick={onResetInheritedOverrides}
              title="Restaura pesos originais das LoRAs herdadas das fichas"
            >
              Resetar
            </button>
          )}
        </div>
      </div>

      {/* Nota informativa útil em Qwen Edit */}
      {activeFamily === "qwen_edit" && (
        <div className="lora-info-banner">
          <strong>Qwen Edit Rapid:</strong> o modelo <code>Qwen-Rapid-NSFW-v23_Q3_K.gguf</code> já é destilado (4–6 steps) e <strong>não precisa de LoRA Lightning</strong>.
        </div>
      )}

      {/* Ação de Scanner + Filtro de Compatibilidade + Auto-injetar triggers */}
      <div className="lora-catalog-bar">
        <button
          type="button"
          className="small primary"
          onClick={() => void onScanLocalLoras()}
          disabled={scanningLoras}
          title="Reescaneia subpastas em 2 níveis + cabeçalhos .safetensors (preservando entradas editadas em runtime/data/loras_catalog.json)"
        >
          {scanningLoras ? "Reescaneando..." : "Reescanear LoRAs"}
        </button>

        <label className="checkbox-row lora-compat-toggle" title="Quando desmarcado, exibe LoRAs de todos os motores">
          <input
            type="checkbox"
            checked={!onlyCompatible}
            onChange={(e) => setOnlyCompatible(!e.target.checked)}
          />
          <span>
            {onlyCompatible
              ? `Apenas compatíveis (${activeFamilyLabel}) · Mostrar todas`
              : "Mostrando todas (todos os motores)"}
          </span>
        </label>

        <label
          className="checkbox-row lora-compat-toggle"
          title="Injeta automaticamente as Trigger Words da LoRA ao ativar (respeitando o Modo Raw/Override)"
        >
          <input
            type="checkbox"
            checked={autoInjectTriggers}
            onChange={(e) => setAutoInjectTriggers(e.target.checked)}
          />
          <span>Auto-triggers</span>
        </label>
      </div>

      {/* Busca instantânea */}
      <div className="lora-search-bar">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Buscar LoRA, categoria, trigger ou nota (${filteredLoras.length}/${availableLoras.length})...`}
        />
      </div>

      {/* Chips de Categoria dinâmicos (logo abaixo da barra de busca) */}
      <div className="lora-cat-filters">
        <button
          type="button"
          className={`chip ${effectiveCategoryFilter === "all" ? "active-chip" : ""}`}
          onClick={() => setCategoryFilter("all")}
        >
          Todas <span className="lora-chip-count">{dynamicCategories.total}</span>
        </button>
        <button
          type="button"
          className={`chip lora-fav-filter-chip ${
            effectiveCategoryFilter === "favorites" ? "active-fav-chip" : ""
          }`}
          onClick={() => setCategoryFilter("favorites")}
          title="Filtrar apenas LoRAs marcadas como favoritas"
        >
          ★ Favoritas <span className="lora-chip-count">{dynamicCategories.favoritesCount}</span>
        </button>
        {dynamicCategories.categories.map(([cat, count]) => (
          <button
            key={cat}
            type="button"
            className={`chip ${effectiveCategoryFilter === cat ? "active-chip" : ""}`}
            onClick={() => setCategoryFilter(cat)}
            title={`Pasta: ${cat}`}
          >
            {formatLoraCategoryLabel(cat)} <span className="lora-chip-count">{count}</span>
          </button>
        ))}
      </div>

      {/* Catálogo Visual Interativo (Lista Rolável Compacta) */}
      <div className="lora-catalog-list" role="listbox" aria-label="Catálogo de LoRAs">
        {filteredLoras.length === 0 ? (
          <div className="lora-catalog-empty">
            {availableLoras.length === 0
              ? "Nenhuma LoRA detectada no ComfyUI."
              : onlyCompatible
                ? `Nenhuma LoRA compatível com ${activeFamilyLabel} encontrada. Marque "Mostrar todas" se quiser ver outros motores.`
                : "Nenhuma LoRA corresponde aos filtros atuais."}
          </div>
        ) : (
          filteredLoras.map((lora) => {
            const meta = getEntryMeta(lora);
            const engInfo = ENGINE_BADGE[meta.engine];
            const isActiveInStack = activeLoraNormSet.has(normalizeLoraPath(lora));
            const isEditing = editingLoraName === lora;
            const compat = isLoraCompatibleWithFamily(meta.engine, activeFamily);

            return (
              <div key={lora} className="lora-catalog-item-wrap">
                <div
                  className={`lora-catalog-row ${meta.favorite ? "is-fav" : ""} ${
                    compat === "incompatible" ? "lora-row-incompat" : ""
                  }`}
                  title={lora}
                >
                  <button
                    type="button"
                    className={`lora-star-btn ${meta.favorite ? "active" : ""}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void onToggleLoraFavorite(lora);
                    }}
                    title={meta.favorite ? "Remover dos favoritos" : "Favoritar LoRA"}
                    aria-label={meta.favorite ? "Remover dos favoritos" : "Favoritar LoRA"}
                  >
                    {meta.favorite ? "★" : "☆"}
                  </button>

                  <div className="lora-catalog-row-main">
                    <div className="lora-catalog-row-top">
                      <span className="lora-catalog-row-name">{meta.displayName}</span>
                      <div className="lora-catalog-row-badges">
                        <span className={`lora-fam-badge ${engInfo.cls}`}>{engInfo.tag}</span>
                        <span className="lora-cat-pill">{formatLoraCategoryLabel(meta.category)}</span>
                        {meta.isSlider && (
                          <span className="lora-slider-tag" title="LoRA do tipo Slider (suporta pesos negativos e positivos)">
                            Slider (-/+)
                          </span>
                        )}
                      </div>
                    </div>
                    {meta.triggerWords && (
                      <div className="lora-catalog-row-triggers" title={meta.triggerWords}>
                        Triggers: {meta.triggerWords}
                      </div>
                    )}
                  </div>

                  <div className="lora-catalog-row-actions">
                    {meta.triggerWords && (
                      <button
                        type="button"
                        className="small lora-trigger-quick-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInjectTriggersToPrompt(meta.triggerWords);
                        }}
                        title="Inserir Trigger Words no prompt positivo (sem duplicar)"
                      >
                        + Triggers
                      </button>
                    )}
                    <button
                      type="button"
                      className={`small lora-edit-btn ${isEditing ? "active" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditorForLora(lora);
                      }}
                      title="Editar metadados (trigger words, pesos padrão, notas) em loras_catalog.json"
                    >
                      ✎
                    </button>
                    {isActiveInStack ? (
                      <span className="lora-active-pill" title="Já está na pilha ativa">
                        Ativa
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="small primary lora-quick-add-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAddManual(lora);
                        }}
                        title="Adicionar direto à pilha ativa (1 clique)"
                      >
                        +
                      </button>
                    )}
                  </div>
                </div>

                {isEditing && (
                  <div className="lora-meta-editor lora-inline-editor-box">
                    <div className="field">
                      <label>Trigger Words (separadas por vírgula)</label>
                      <input
                        type="text"
                        value={editTriggers}
                        onChange={(e) => setEditTriggers(e.target.value)}
                        placeholder="ex.: trigger_tag, artist_style..."
                      />
                    </div>
                    <div className="row-2">
                      <div className="field">
                        <label>Peso Padrão Model (-2.0 a 2.0)</label>
                        <input
                          type="number"
                          min={-2}
                          max={2}
                          step={0.05}
                          value={editDefaultModel}
                          onChange={(e) => setEditDefaultModel(Number(e.target.value))}
                        />
                      </div>
                      <div className="field">
                        <label>Peso Padrão CLIP (-2.0 a 2.0)</label>
                        <input
                          type="number"
                          min={-2}
                          max={2}
                          step={0.05}
                          value={editDefaultClip}
                          onChange={(e) => setEditDefaultClip(Number(e.target.value))}
                        />
                      </div>
                    </div>
                    <div className="field">
                      <label>Notas</label>
                      <input
                        type="text"
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Observações pessoais sobre esta LoRA..."
                      />
                    </div>
                    <div className="lora-editor-actions">
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={editFavorite}
                          onChange={(e) => setEditFavorite(e.target.checked)}
                        />
                        <span>★ Favorita</span>
                      </label>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className="small"
                          disabled={offlineMode || civitaiBusyName === lora}
                          onClick={() => void handleCivitaiLookup(lora)}
                          title={
                            offlineMode
                              ? "Ative 'Online (Whitelist)' na barra superior para consultar o Civitai"
                              : "Buscar Trigger Words oficiais no Civitai via SHA-256"
                          }
                        >
                          {civitaiBusyName === lora ? "Consultando..." : "Civitai"}
                        </button>
                        <button
                          type="button"
                          className="small"
                          onClick={() => setEditingLoraName(null)}
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          className="small primary"
                          onClick={() => void saveInlineEditor()}
                        >
                          Salvar
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Trava visual anti-mistura (não-bloqueante) */}
      {incompatibleActiveItems.length > 0 && (
        <div className="lora-incompat-banner">
          <div className="lora-incompat-banner-text">
            <strong>⚠ Atenção — LoRA incompatível com o motor atual:</strong>
            <ul>
              {incompatibleActiveItems.map(({ item, reason }) => (
                <li key={item.key}>
                  <code>{shortLoraName(item.entry.name)}</code>: {reason}
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            className="small lora-disable-incompat-btn"
            onClick={disableIncompatibleLoras}
          >
            Desativar incompatíveis ({incompatibleActiveItems.length})
          </button>
        </div>
      )}

      {/* Pilha de LoRAs Ativas (em uso na geração) */}
      {mergedItems.length === 0 ? (
        <div className="lora-empty">
          Nenhuma LoRA ativa. Clique em <strong>+</strong> no catálogo acima para adicionar ou vincule LoRAs às fichas de Estilo, Personagem ou Roupa.
        </div>
      ) : (
        <div className="lora-list">
          {mergedItems.map((item) => {
            const originInfo = ORIGIN_META[item.origin];
            const locked = isLocked(item);
            const isOverridden = item.origin !== "manual" && Boolean(inheritedOverrides[item.key]);
            const meta = getEntryMeta(item.entry.name);
            const engInfo = ENGINE_BADGE[meta.engine];
            const incompatReason = item.entry.enabled
              ? getLoraIncompatibilityReason(meta.engine, activeFamily)
              : null;
            const isMissing =
              comfyConnected && !isLoraAvailableInComfy(item.entry.name, availableLoras, comfyConnected);
            const effectiveTriggers = (item.entry.triggerWords ?? "").trim() || meta.triggerWords;

            return (
              <div
                key={item.key}
                className={`lora-card ${item.entry.enabled ? "" : "disabled"} ${
                  isMissing ? "lora-card-missing" : ""
                } ${incompatReason ? "lora-card-incompat" : ""}`}
              >
                <div className="lora-card-head">
                  <label className="lora-toggle" title={item.entry.name}>
                    <input
                      type="checkbox"
                      checked={item.entry.enabled}
                      onChange={(e) => updateItem(item, { enabled: e.target.checked })}
                    />
                    <span className={`lora-fam-badge ${engInfo.cls}`}>{engInfo.tag}</span>
                    <span className="lora-name">{meta.displayName}</span>
                  </label>

                  <div className="lora-head-actions">
                    {meta.isSlider && (
                      <span className="lora-slider-tag" title="Suporta valores negativos e positivos">
                        Slider (-/+)
                      </span>
                    )}
                    {isModelOnlyEngine && (
                      <span className="lora-model-only-badge" title="Motor UNET/DiT usa LoraLoaderModelOnly (CLIP ignorado)">
                        Model Only
                      </span>
                    )}
                    <button
                      type="button"
                      className={`lora-star-btn ${meta.favorite ? "active" : ""}`}
                      onClick={() => void onToggleLoraFavorite(item.entry.name)}
                      title={meta.favorite ? "Remover dos favoritos" : "Favoritar esta LoRA"}
                    >
                      {meta.favorite ? "★" : "☆"}
                    </button>
                    <button
                      type="button"
                      className="small lora-edit-btn"
                      onClick={() => openEditorForLora(item.entry.name)}
                      title="Editar metadados desta LoRA em runtime/data/loras_catalog.json"
                    >
                      ✎
                    </button>
                    {isMissing && (
                      <span
                        className="lora-missing-badge"
                        title="Arquivo apagado do ComfyUI — será ignorada automaticamente ao gerar."
                      >
                        [Arquivo ausente]
                      </span>
                    )}
                    <span className={`lora-origin-badge ${originInfo.cls}`}>
                      {item.originLabel ?? originInfo.label}
                      {isOverridden ? "*" : ""}
                    </span>
                    {!isMissing && (
                      <button
                        type="button"
                        className="small"
                        disabled={offlineMode || civitaiBusyName === item.entry.name}
                        onClick={() => void handleCivitaiLookup(item.entry.name, item)}
                        title={
                          offlineMode
                            ? "Ative 'Online (Whitelist)' para consultar Civitai"
                            : "Atualizar Trigger Words oficiais via SHA-256 no Civitai"
                        }
                      >
                        {civitaiBusyName === item.entry.name ? "..." : "Civitai"}
                      </button>
                    )}
                    {item.origin === "manual" && item.manualIndex !== undefined && (
                      <button
                        className="small lora-remove-btn"
                        onClick={() => removeManual(item.manualIndex!)}
                        title="Remover LoRA da pilha"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>

                {incompatReason && (
                  <div className="lora-card-incompat-note">⚠ {incompatReason}</div>
                )}

                {isMissing && (
                  <div className="lora-missing-bar">
                    <span className="lora-missing-hint">
                      Arquivo apagado do ComfyUI — será ignorada automaticamente ao gerar.
                    </span>
                    {item.origin === "manual" && item.manualIndex !== undefined ? (
                      <button
                        type="button"
                        className="small lora-clean-btn"
                        onClick={() => removeManual(item.manualIndex!)}
                      >
                        Remover
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="small lora-clean-btn"
                        disabled={cleaningKey === item.key}
                        onClick={async () => {
                          setCleaningKey(item.key);
                          try {
                            await onRemoveMissingLoraFromEntity(item);
                          } finally {
                            setCleaningKey(null);
                          }
                        }}
                        title="Remove esta LoRA ausente da ficha e salva o JSON atualizado em runtime/data/"
                      >
                        {cleaningKey === item.key ? "Limpando..." : "Limpar da ficha"}
                      </button>
                    )}
                  </div>
                )}

                <div className="lora-sliders">
                  <div className="lora-slider-row">
                    <span className="lora-slider-label">Model</span>
                    <div className="lora-slider-track-wrap">
                      <span className="lora-slider-zero-tick" title="Centro 0.0" />
                      <input
                        type="range"
                        min={-1.0}
                        max={1.5}
                        step={0.05}
                        value={Math.max(-1.0, Math.min(1.5, item.entry.strengthModel))}
                        onChange={(e) => {
                          const v = clampWeight(Number(e.target.value));
                          updateItem(
                            item,
                            locked && !isModelOnlyEngine
                              ? { strengthModel: v, strengthClip: v }
                              : { strengthModel: v }
                          );
                        }}
                      />
                    </div>
                    <input
                      type="number"
                      className="lora-slider-num-input"
                      min={-2}
                      max={2}
                      step={0.05}
                      value={item.entry.strengthModel}
                      onChange={(e) => {
                        const v = clampWeight(Number(e.target.value));
                        updateItem(
                          item,
                          locked && !isModelOnlyEngine
                            ? { strengthModel: v, strengthClip: v }
                            : { strengthModel: v }
                        );
                      }}
                      aria-label="Força Model"
                    />
                  </div>

                  {!isModelOnlyEngine && (
                    <div className="lora-slider-row">
                      <span className="lora-slider-label">CLIP</span>
                      <div className="lora-slider-track-wrap">
                        <span className="lora-slider-zero-tick" title="Centro 0.0" />
                        <input
                          type="range"
                          min={-1.0}
                          max={1.5}
                          step={0.05}
                          value={Math.max(-1.0, Math.min(1.5, item.entry.strengthClip))}
                          onChange={(e) => {
                            const v = clampWeight(Number(e.target.value));
                            updateItem(
                              item,
                              locked
                                ? { strengthModel: v, strengthClip: v }
                                : { strengthClip: v }
                            );
                          }}
                        />
                      </div>
                      <input
                        type="number"
                        className="lora-slider-num-input"
                        min={-2}
                        max={2}
                        step={0.05}
                        value={item.entry.strengthClip}
                        onChange={(e) => {
                          const v = clampWeight(Number(e.target.value));
                          updateItem(
                            item,
                            locked
                              ? { strengthModel: v, strengthClip: v }
                              : { strengthClip: v }
                          );
                        }}
                        aria-label="Força CLIP"
                      />
                    </div>
                  )}
                </div>

                <div className="lora-card-foot">
                  {!isModelOnlyEngine && (
                    <label className="lora-link-check" title="Travar força Model igual à força CLIP">
                      <input
                        type="checkbox"
                        checked={locked}
                        onChange={(e) => {
                          const nextLocked = e.target.checked;
                          setLockedMap((prev) => ({ ...prev, [item.key]: nextLocked }));
                          if (nextLocked && item.entry.strengthClip !== item.entry.strengthModel) {
                            updateItem(item, { strengthClip: item.entry.strengthModel });
                          }
                        }}
                      />
                      <span>Link M=C</span>
                    </label>
                  )}

                  <input
                    type="text"
                    className="lora-trigger-input"
                    value={item.entry.triggerWords ?? ""}
                    onChange={(e) => updateItem(item, { triggerWords: e.target.value })}
                    placeholder={
                      meta.triggerWords
                        ? `Triggers: ${meta.triggerWords}`
                        : "Trigger words (editável)..."
                    }
                  />

                  {effectiveTriggers && (
                    <button
                      type="button"
                      className="small lora-trigger-quick-btn"
                      onClick={() => onInjectTriggersToPrompt(effectiveTriggers)}
                      title="Inserir Trigger Words no prompt positivo em 1 clique (sem duplicar)"
                    >
                      + Inserir Triggers
                    </button>
                  )}
                </div>

                {item.origin === "manual" && (canBindCharacter || canBindStyle || canBindOutfit) && (
                  <div className="lora-bind-bar">
                    {openBindMenuKey === item.key ? (
                      <div className="lora-bind-options">
                        {canBindCharacter && (
                          <button
                            className="small"
                            disabled={bindingKey === item.key}
                            onClick={() => void handleBind("characters", item)}
                            title={`Salvar no JSON de ${characterName || "Personagem"}`}
                          >
                            + Personagem
                          </button>
                        )}
                        {canBindStyle && (
                          <button
                            className="small"
                            disabled={bindingKey === item.key}
                            onClick={() => void handleBind("styles", item)}
                            title={`Salvar no JSON de ${styleName || "Estilo"}`}
                          >
                            + Estilo
                          </button>
                        )}
                        {canBindOutfit && (
                          <button
                            className="small"
                            disabled={bindingKey === item.key}
                            onClick={() => void handleBind("outfits", item)}
                            title={`Salvar no JSON de ${outfitName || "Roupa"}`}
                          >
                            + Roupa
                          </button>
                        )}
                        <button className="small" onClick={() => setOpenBindMenuKey(null)}>
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        className="small lora-bind-trigger"
                        onClick={() => setOpenBindMenuKey(item.key)}
                      >
                        Vincular ao Personagem / Estilo / Roupa atual
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface EntityLoraEditorProps {
  availableLoras: string[];
  value: LoraEntry[];
  onChange: (next: LoraEntry[]) => void;
  title?: string;
}

export const EntityLoraEditor: React.FC<EntityLoraEditorProps> = ({
  availableLoras,
  value,
  onChange,
  title = "LoRAs Vinculadas à Ficha (carregam automaticamente ao selecionar)"
}) => {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return availableLoras;
    return availableLoras.filter((l) => l.toLowerCase().includes(q));
  }, [availableLoras, search]);

  const effectiveSelected = useMemo(() => {
    if (selected && filtered.includes(selected)) return selected;
    return filtered[0] ?? "";
  }, [filtered, selected]);

  const handleAdd = () => {
    if (!effectiveSelected) return;
    if (value.some((l) => l.name === effectiveSelected)) return;
    onChange([
      ...value,
      {
        name: effectiveSelected,
        strengthModel: 0.75,
        strengthClip: 0.75,
        enabled: true,
        triggerWords: ""
      }
    ]);
  };

  const updateAt = (index: number, patch: Partial<LoraEntry>) => {
    onChange(value.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const removeAt = (index: number) => {
    onChange(value.filter((_, i) => i !== index));
  };

  return (
    <div className="section-card">
      <div className="section-header">
        <span className="section-title">{title}</span>
        <span className="lora-count-hint">{value.length} vinculada(s)</span>
      </div>

      <div className="lora-picker">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Filtrar entre ${availableLoras.length} LoRAs do ComfyUI...`}
        />
        <div className="lora-picker-row">
          <select
            value={effectiveSelected}
            onChange={(e) => setSelected(e.target.value)}
            disabled={filtered.length === 0}
          >
            {filtered.length === 0 ? (
              <option value="">
                {availableLoras.length === 0
                  ? "(Conecte ao ComfyUI para listar LoRAs)"
                  : "(Sem resultados)"}
              </option>
            ) : (
              filtered.map((lora) => (
                <option key={lora} value={lora}>
                  {lora}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            className="primary small"
            onClick={handleAdd}
            disabled={!effectiveSelected || value.some((l) => l.name === effectiveSelected)}
          >
            + Vincular
          </button>
        </div>
      </div>

      {value.length > 0 && (
        <div className="lora-list">
          {value.map((lora, idx) => (
            <div key={`${lora.name}-${idx}`} className={`lora-card ${lora.enabled ? "" : "disabled"}`}>
              <div className="lora-card-head">
                <label className="lora-toggle" title={lora.name}>
                  <input
                    type="checkbox"
                    checked={lora.enabled}
                    onChange={(e) => updateAt(idx, { enabled: e.target.checked })}
                  />
                  <span className="lora-name">{shortLoraName(lora.name)}</span>
                </label>
                <button
                  type="button"
                  className="small lora-remove-btn"
                  onClick={() => removeAt(idx)}
                  title="Desvincular LoRA"
                >
                  Remover
                </button>
              </div>
              <div className="lora-sliders">
                <div className="lora-slider-row">
                  <span className="lora-slider-label">Model</span>
                  <div className="lora-slider-track-wrap">
                    <span className="lora-slider-zero-tick" title="Centro 0.0" />
                    <input
                      type="range"
                      min={-1.0}
                      max={1.5}
                      step={0.05}
                      value={Math.max(-1.0, Math.min(1.5, lora.strengthModel))}
                      onChange={(e) =>
                        updateAt(idx, { strengthModel: clampWeight(Number(e.target.value)) })
                      }
                    />
                  </div>
                  <input
                    type="number"
                    className="lora-slider-num-input"
                    min={-2}
                    max={2}
                    step={0.05}
                    value={lora.strengthModel}
                    onChange={(e) =>
                      updateAt(idx, { strengthModel: clampWeight(Number(e.target.value)) })
                    }
                  />
                </div>
                <div className="lora-slider-row">
                  <span className="lora-slider-label">CLIP</span>
                  <div className="lora-slider-track-wrap">
                    <span className="lora-slider-zero-tick" title="Centro 0.0" />
                    <input
                      type="range"
                      min={-1.0}
                      max={1.5}
                      step={0.05}
                      value={Math.max(-1.0, Math.min(1.5, lora.strengthClip))}
                      onChange={(e) =>
                        updateAt(idx, { strengthClip: clampWeight(Number(e.target.value)) })
                      }
                    />
                  </div>
                  <input
                    type="number"
                    className="lora-slider-num-input"
                    min={-2}
                    max={2}
                    step={0.05}
                    value={lora.strengthClip}
                    onChange={(e) =>
                      updateAt(idx, { strengthClip: clampWeight(Number(e.target.value)) })
                    }
                  />
                </div>
              </div>
              <input
                type="text"
                className="lora-trigger-input"
                value={lora.triggerWords ?? ""}
                onChange={(e) => updateAt(idx, { triggerWords: e.target.value })}
                placeholder="Trigger words (ativação automática no prompt)..."
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
