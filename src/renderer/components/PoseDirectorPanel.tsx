import React, { useMemo, useState } from "react";
import { PoseCatalog, PoseCatalogItem, PromptMode, TagEngineStatus } from "../../shared/types";
import { useI18n } from "../i18n";
import { TagPromptInput } from "./TagPromptInput";

type PoseTabKey = keyof PoseCatalog;
type UsageFilter = "all" | "sprite" | "scene" | "action" | "nsfw";

const TAB_META: Array<{ key: PoseTabKey; label: string }> = [
  { key: "framing", label: "Enquadramento" },
  { key: "angles", label: "Câmera & Lente" },
  { key: "lighting", label: "Iluminação" },
  { key: "posesSprite", label: "Poses Sprite" },
  { key: "posesScene", label: "Cotidiano" },
  { key: "posesAction", label: "Ação" },
  { key: "posesIntimate", label: "Sensual / +18" },
  { key: "multiInteraction", label: "Multi-Char" },
  { key: "expressions", label: "Expressões" }
];

const ONE_CLICK_PRESETS: Array<{
  id: string;
  label: string;
  tags: string;
  natural: string;
  filter: UsageFilter;
  description: string;
}> = [
  {
    id: "preset_sprite_full",
    label: "Sprite Corpo Inteiro (RPG/VN)",
    tags: "full body, standing, head to toe, feet visible, straight-on, front view, relaxed arms at sides, looking at viewer, soft studio lighting, even lighting",
    natural:
      "full-body shot from head to toe with feet visible, straight-on eye-level front view, standing upright in a relaxed balanced posture, looking directly into the camera, clean even studio softbox lighting",
    filter: "sprite",
    description: "Silhueta completa da cabeça aos pés, câmera frontal e luz neutra pronta para recorte PNG."
  },
  {
    id: "preset_sprite_bust",
    label: "Sprite Busto (Diálogo VN)",
    tags: "upper body, waist up, three-quarter view, gentle smile, looking at viewer, soft studio lighting",
    natural:
      "waist-up upper-body shot, three-quarter view, warm gentle smile, looking directly into the camera, clean even studio softbox lighting",
    filter: "sprite",
    description: "Corte clássico da cintura para cima ideal para caixa de diálogo de Visual Novel."
  },
  {
    id: "preset_portrait_3d",
    label: "Retrato Cinematográfico 3D",
    tags: "portrait, head and shoulders, 85mm lens, shallow depth of field, creamy bokeh, rim lighting, subsurface scattering, looking at viewer",
    natural:
      "head-and-shoulders portrait, shot on an 85mm portrait lens with creamy bokeh background blur, dramatic rim backlighting, realistic subsurface scattering on skin, looking directly into the camera",
    filter: "scene",
    description: "Lente 85mm com bokeh cremoso, contraluz e pele realista para CyberRealisticPony / Nova3DCG."
  },
  {
    id: "preset_action_dramatic",
    label: "Cena de Ação Dramática",
    tags: "wide shot, from below, low angle, dutch angle, dynamic pose, windswept hair, chiaroscuro, dramatic shadows, determined expression",
    natural:
      "wide establishing shot from a dramatic low angle with tilted dutch-angle framing, explosive dynamic action pose with hair billowing in the wind, dramatic chiaroscuro shadows, resolute determined gaze",
    filter: "action",
    description: "Ângulo heroico inclinado com sombras dramáticas e movimento intenso."
  }
];

interface Props {
  value: string;
  onChange: (next: string) => void;
  promptMode?: PromptMode;
  catalog?: PoseCatalog;
  tagStatus: TagEngineStatus | null;
  replaceUnderscore: boolean;
  onToggleReplaceUnderscore: () => void;
  onRequestImportTags: () => void;
}

function splitTokens(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeToken(token: string): string {
  return token.trim().toLowerCase().replace(/\s+/g, " ");
}

function getItemText(item: PoseCatalogItem, promptMode: PromptMode): string {
  if (promptMode === "natural" && item.natural?.trim()) {
    return item.natural.trim();
  }
  return item.tags.trim();
}

function itemIsActive(
  currentTokens: Set<string>,
  item: PoseCatalogItem,
  promptMode: PromptMode
): boolean {
  const itemTokens = splitTokens(getItemText(item, promptMode)).map(normalizeToken);
  if (itemTokens.length === 0) return false;
  return itemTokens.every((t) => currentTokens.has(t));
}

export const PoseDirectorPanel: React.FC<Props> = ({
  value,
  onChange,
  promptMode = "tags",
  catalog,
  tagStatus,
  replaceUnderscore,
  onToggleReplaceUnderscore,
  onRequestImportTags
}) => {
  const { t } = useI18n();
  const [searchQuery, setSearchQuery] = useState("");
  const [usageFilter, setUsageFilter] = useState<UsageFilter>("all");
  const [activeTab, setActiveTab] = useState<PoseTabKey>("framing");
  const [replaceFraming, setReplaceFraming] = useState(true);
  const [hoveredItem, setHoveredItem] = useState<PoseCatalogItem | null>(null);
  const [lastClickedItem, setLastClickedItem] = useState<PoseCatalogItem | null>(null);

  const currentTokensList = useMemo(() => splitTokens(value), [value]);
  const currentTokensSet = useMemo(
    () => new Set(currentTokensList.map(normalizeToken)),
    [currentTokensList]
  );

  const totalCatalogCount = useMemo(() => {
    if (!catalog) return 0;
    return TAB_META.reduce((acc, tab) => acc + (catalog[tab.key]?.length ?? 0), 0);
  }, [catalog]);

  const matchesUsageFilter = (item: PoseCatalogItem, filter: UsageFilter): boolean => {
    if (filter === "all") return true;
    if (filter === "sprite") return item.recommendedFor === "sprite" || item.recommendedFor === "both";
    if (filter === "scene") {
      return (
        item.recommendedFor === "scene" ||
        item.recommendedFor === "portrait" ||
        item.recommendedFor === "both"
      );
    }
    if (filter === "action") return item.recommendedFor === "action";
    if (filter === "nsfw") return item.recommendedFor === "nsfw";
    return true;
  };

  const getTabLabel = (key: PoseTabKey) => t(`poses.tab.${key}`);

  const visibleItems = useMemo<Array<{ item: PoseCatalogItem; tabKey: PoseTabKey; tabLabel: string }>>(() => {
    if (!catalog) return [];
    const q = searchQuery.trim().toLowerCase();

    if (q) {
      const results: Array<{ item: PoseCatalogItem; tabKey: PoseTabKey; tabLabel: string }> = [];
      for (const tab of TAB_META) {
        const list = catalog[tab.key] ?? [];
        const localizedTabLabel = getTabLabel(tab.key);
        for (const item of list) {
          if (!matchesUsageFilter(item, usageFilter)) continue;
          const hay = `${item.label} ${item.tags} ${item.natural ?? ""} ${item.description} ${item.badge}`.toLowerCase();
          if (hay.includes(q)) {
            results.push({ item, tabKey: tab.key, tabLabel: localizedTabLabel });
          }
        }
      }
      return results;
    }

    const tabLabel = getTabLabel(activeTab);
    return (catalog[activeTab] ?? [])
      .filter((item) => matchesUsageFilter(item, usageFilter))
      .map((item) => ({ item, tabKey: activeTab, tabLabel }));
  }, [catalog, searchQuery, usageFilter, activeTab, t]);

  const handleFilterChange = (nextFilter: UsageFilter) => {
    setUsageFilter(nextFilter);
    if (nextFilter === "sprite" && (activeTab === "posesScene" || activeTab === "posesAction" || activeTab === "posesIntimate")) {
      setActiveTab("posesSprite");
    } else if (nextFilter === "action" && activeTab !== "posesAction" && activeTab !== "angles") {
      setActiveTab("posesAction");
    } else if (nextFilter === "nsfw" && activeTab !== "posesIntimate") {
      setActiveTab("posesIntimate");
    } else if (nextFilter === "scene" && activeTab === "posesSprite") {
      setActiveTab("posesScene");
    }
  };

  const handleToggleItem = (item: PoseCatalogItem, tabKey: PoseTabKey) => {
    setLastClickedItem(item);
    const chosenText = getItemText(item, promptMode);
    const itemTokens = splitTokens(chosenText);
    const itemNorms = new Set(itemTokens.map(normalizeToken));
    const alreadyActive = itemIsActive(currentTokensSet, item, promptMode);

    if (alreadyActive) {
      const next = currentTokensList.filter((tok) => !itemNorms.has(normalizeToken(tok)));
      onChange(next.join(", "));
      return;
    }

    let baseList = [...currentTokensList];

    if (tabKey === "framing" && replaceFraming && catalog?.framing) {
      const allFramingNorms = new Set<string>();
      for (const fr of catalog.framing) {
        for (const t of splitTokens(getItemText(fr, promptMode))) {
          allFramingNorms.add(normalizeToken(t));
        }
      }
      baseList = baseList.filter((tok) => !allFramingNorms.has(normalizeToken(tok)));
    }

    const baseSet = new Set(baseList.map(normalizeToken));
    for (const t of itemTokens) {
      const norm = normalizeToken(t);
      if (!baseSet.has(norm)) {
        baseSet.add(norm);
        baseList.push(t);
      }
    }

    onChange(baseList.join(", "));
  };

  const tipItem = hoveredItem ?? lastClickedItem ?? visibleItems[0]?.item ?? null;

  return (
    <div className="pose-director">
      <div className="section-card">
        <div className="section-header">
          <span className="section-title">{t("poses.title")}</span>
          <span className="lora-count-hint">
            {t("poses.countHint", {
              count: totalCatalogCount,
              mode: promptMode === "natural" ? t("poses.modeNatural") : t("poses.modeTags")
            })}
          </span>
        </div>

        <TagPromptInput
          multiline
          style={{ minHeight: 54 }}
          value={value}
          onChange={onChange}
          tagStatus={tagStatus}
          replaceUnderscore={replaceUnderscore}
          onToggleReplaceUnderscore={onToggleReplaceUnderscore}
          onRequestImportTags={onRequestImportTags}
          placeholder={t("poses.placeholder")}
        />

        <div className="pose-presets-block">
          <div className="pose-presets-label">{t("poses.presetsLabel")}</div>
          <div className="chips">
            {ONE_CLICK_PRESETS.map((preset) => {
              const pKey =
                preset.id === "preset_sprite_full"
                  ? "spriteFull"
                  : preset.id === "preset_sprite_bust"
                    ? "spriteBust"
                    : preset.id === "preset_portrait_3d"
                      ? "portrait3d"
                      : "actionDramatic";
              return (
                <button
                  key={preset.id}
                  type="button"
                  className="chip pose-preset-chip"
                  title={t(`poses.preset.${pKey}Desc`)}
                  onClick={() => {
                    onChange(promptMode === "natural" ? preset.natural : preset.tags);
                    setUsageFilter(preset.filter);
                  }}
                >
                  ★ {t(`poses.preset.${pKey}`)}
                </button>
              );
            })}
            {value.trim() && (
              <button
                type="button"
                className="chip detailer-off-btn"
                onClick={() => onChange("")}
                title={t("poses.clearTitle")}
              >
                {t("common.clear")}
              </button>
            )}
          </div>
        </div>
      </div>

      {!catalog ? (
        <div className="guide-box">{t("poses.catalogMissing")}</div>
      ) : (
        <div className="section-card pose-catalog-card">
          <div className="pose-search-row">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("poses.searchPlaceholder", { count: totalCatalogCount })}
            />
            {searchQuery && (
              <button type="button" className="small" onClick={() => setSearchQuery("")}>
                ×
              </button>
            )}
          </div>

          <div className="pose-filter-bar">
            <span className="pose-filter-label">{t("poses.purposeLabel")}</span>
            <div className="pose-filter-pills">
              {(
                [
                  { id: "all", label: t("poses.filter.all") },
                  { id: "sprite", label: t("poses.filter.sprite") },
                  { id: "scene", label: t("poses.filter.scene") },
                  { id: "action", label: t("poses.filter.action") },
                  { id: "nsfw", label: t("poses.filter.nsfw") }
                ] as Array<{ id: UsageFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`small ${usageFilter === f.id ? "primary" : ""}`}
                  onClick={() => handleFilterChange(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {!searchQuery && (
            <div className="pose-tabs">
              {TAB_META.map((tab) => {
                const count = (catalog[tab.key] ?? []).filter((i) =>
                  matchesUsageFilter(i, usageFilter)
                ).length;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    className={`pose-tab-btn ${activeTab === tab.key ? "active" : ""}`}
                    onClick={() => setActiveTab(tab.key)}
                  >
                    {getTabLabel(tab.key)} <span className="pose-tab-count">({count})</span>
                  </button>
                );
              })}
            </div>
          )}

          {activeTab === "framing" && !searchQuery && (
            <label className="checkbox-row pose-replace-row">
              <input
                type="checkbox"
                checked={replaceFraming}
                onChange={(e) => setReplaceFraming(e.target.checked)}
              />
              <span>
                {replaceFraming
                  ? t("poses.replaceFramingOn")
                  : t("poses.replaceFramingOff")}
              </span>
            </label>
          )}

          <div className="pose-items-grid pose-items-grid-tall">
            {visibleItems.length === 0 ? (
              <div className="pose-empty-msg">{t("poses.empty")}</div>
            ) : (
              visibleItems.map(({ item, tabKey, tabLabel }) => {
                const active = itemIsActive(currentTokensSet, item, promptMode);
                const badgeCls =
                  item.recommendedFor === "sprite"
                    ? "pose-badge-sprite"
                    : item.recommendedFor === "action"
                      ? "pose-badge-action"
                      : item.recommendedFor === "nsfw"
                        ? "pose-badge-nsfw"
                        : item.recommendedFor === "portrait"
                          ? "pose-badge-both"
                          : "pose-badge-scene";
                return (
                  <button
                    key={`${tabKey}-${item.id}`}
                    type="button"
                    className={`pose-item-btn ${active ? "active" : ""}`}
                    onClick={() => handleToggleItem(item, tabKey)}
                    onMouseEnter={() => setHoveredItem(item)}
                    onMouseLeave={() => setHoveredItem(null)}
                    title={getItemText(item, promptMode)}
                  >
                    <span className="pose-item-label">
                      {active ? "✓ " : "+ "}
                      {item.label}
                      {searchQuery ? <em className="pose-search-cat"> · {tabLabel}</em> : null}
                    </span>
                    <span className={`pose-item-badge ${badgeCls}`}>{item.badge}</span>
                  </button>
                );
              })
            )}
          </div>

          {tipItem && (
            <div className="pose-tip-bar">
              <div className="pose-tip-head">
                <strong>{tipItem.label}</strong>
                <span className="pose-tip-rec">
                  {t("poses.idealUse")}{" "}
                  {tipItem.recommendedFor === "sprite"
                    ? t("poses.use.sprite")
                    : tipItem.recommendedFor === "action"
                      ? t("poses.use.action")
                      : tipItem.recommendedFor === "nsfw"
                        ? t("poses.use.nsfw")
                        : tipItem.recommendedFor === "portrait"
                          ? t("poses.use.portrait")
                          : tipItem.recommendedFor === "scene"
                            ? t("poses.use.scene")
                            : t("poses.use.both")}
                </span>
              </div>
              <div className="pose-tip-desc">{tipItem.description}</div>
              <div className="pose-tip-tags">
                {promptMode === "natural" ? t("poses.appliedSentence") : t("poses.appliedTags")}
                {getItemText(tipItem, promptMode)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
