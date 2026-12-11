import React, { useEffect, useMemo, useState } from "react";
import {
  BridgeJobRecord,
  buildStorySceneSlotKey,
  ConnectedProjectConfig,
  LoraCatalogFile,
  LoraEntry,
  LutCatalogItem,
  ModelFamily,
  normalizeTagKey,
  OnlineTranslatorProvider,
  ProjectCharacterRecord,
  ProjectFinishingConfig,
  ProjectSceneRecord,
  ProjectSlotVariant,
  ProjectStorySceneDirection,
  ProjectStorySceneRecord,
  ProjectStorySceneTagOverrides,
  resolveTagsWithOverride,
  sanitizeProjectSlug,
  StyleProfile,
  TagEngineStatus,
  UpscalerCatalogItem
} from "../../../shared/types";
import { useI18n } from "../../i18n";
import { ImageContextMenu } from "../common/ImageContextMenu";
import { ImageLightboxModal, LightboxImageItem } from "../common/ImageLightboxModal";
import { buildProjectFileUrl } from "./projectAssetUrl";
import { ProjectFinishingControls } from "./ProjectFinishingControls";
import { ProjectLoraPicker } from "./ProjectLoraPicker";
import type { OpenProjectSlotPayload } from "./ProjectsWorkspace";
import { ProjectTagEditor } from "./ProjectTagEditor";

interface ProjectStoryScenesViewProps {
  project: ConnectedProjectConfig;
  storyScenes: ProjectStorySceneRecord[];
  characters: ProjectCharacterRecord[];
  scenes: ProjectSceneRecord[];
  bridgePort: number;
  styles: StyleProfile[];
  availableLoras: string[];
  loraCatalog: LoraCatalogFile | null;
  availableSams: string[];
  availableUpscalers: string[];
  upscalersCatalog: UpscalerCatalogItem[];
  availableLuts: string[];
  lutsCatalog: LutCatalogItem[];
  tagStatus?: TagEngineStatus | null;
  translatorProvider: OnlineTranslatorProvider;
  jobs: BridgeJobRecord[];
  onRefreshCatalog: () => Promise<void>;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
  onOpenSlotInFreeStudio: (payload: OpenProjectSlotPayload) => void | Promise<void>;
}

const DEFAULT_CATEGORIES = ["evento", "corte", "intima", "interacao", "combate"];

function getStoryThumb(rec: ProjectStorySceneRecord): ProjectSlotVariant | null {
  for (const slot of Object.values(rec.slots || {})) {
    if (slot.officialVariantId) {
      const off = slot.variants.find((v) => v.variantId === slot.officialVariantId && !v.rejected);
      if (off) return off;
    }
  }
  for (const slot of Object.values(rec.slots || {})) {
    const first = slot.variants.find((v) => !v.rejected);
    if (first) return first;
  }
  return null;
}

export const ProjectStoryScenesView: React.FC<ProjectStoryScenesViewProps> = ({
  project,
  storyScenes,
  characters,
  scenes,
  bridgePort,
  styles,
  availableLoras,
  loraCatalog,
  availableSams,
  availableUpscalers,
  upscalersCatalog,
  availableLuts,
  lutsCatalog,
  tagStatus,
  translatorProvider,
  jobs,
  onRefreshCatalog,
  onNotify,
  onError,
  onOpenSlotInFreeStudio
}) => {
  const { bi } = useI18n();
  const formatCategoryLabel = (cat: string) => {
    const key = cat.toLowerCase();
    if (key === "evento") return bi("Event", "Evento");
    if (key === "corte") return bi("Court", "Corte");
    if (key === "intima") return bi("Intimate", "Íntima");
    if (key === "interacao") return bi("Interaction", "Interação");
    if (key === "combate") return bi("Combat", "Combate");
    return cat.charAt(0).toUpperCase() + cat.slice(1);
  };
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<string>(storyScenes[0]?.id ?? "");
  const [variantIdx, setVariantIdx] = useState(0);
  const [busy, setBusy] = useState(false);

  // Criar nova cena
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState("evento");
  const [newMode, setNewMode] = useState<"scene_solo" | "stage_multi">("scene_solo");
  const [newParticipants, setNewParticipants] = useState<string[]>([]);
  const [newRoomId, setNewRoomId] = useState("");
  const [newPoseTags, setNewPoseTags] = useState("");
  const [newContextTags, setNewContextTags] = useState("");

  // Direção editável da cena selecionada
  const [dirStyleOverride, setDirStyleOverride] = useState("");
  const [dirLoras, setDirLoras] = useState<LoraEntry[]>([]);
  const [dirExtraPos, setDirExtraPos] = useState("");
  const [dirExtraNeg, setDirExtraNeg] = useState("");
  const [dirLockedSeed, setDirLockedSeed] = useState("");
  const [dirFinishing, setDirFinishing] = useState<ProjectFinishingConfig>({});
  const [dirTagOverrides, setDirTagOverrides] = useState<ProjectStorySceneTagOverrides>({
    mode: "merge"
  });
  const [dirNotes, setDirNotes] = useState("");
  const [savingDir, setSavingDir] = useState(false);

  // Lightbox + Context Menu
  const [lightboxState, setLightboxState] = useState<{
    items: LightboxImageItem[];
    initialIndex: number;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    url: string;
    filename: string;
    prompt?: string;
    seed?: number;
    isOfficial?: boolean;
    slotKey: string;
    variantId: string;
    variants: ProjectSlotVariant[];
    currentIdx: number;
  } | null>(null);

  useEffect(() => {
    if (storyScenes.length === 0) {
      setSelectedId("");
      return;
    }
    if (!storyScenes.some((s) => s.id === selectedId)) {
      setSelectedId(storyScenes[0].id);
    }
  }, [storyScenes, selectedId]);

  const selected = useMemo(
    () => storyScenes.find((s) => s.id === selectedId) ?? null,
    [storyScenes, selectedId]
  );

  // Limpa badge "Novo" ao visualizar a cena
  useEffect(() => {
    if (selected?.isNew) {
      void window.studioAPI.projects
        .markEntitiesSeen(project.id, { targetType: "story_scene", entityId: selected.id })
        .then(() => onRefreshCatalog())
        .catch(() => undefined);
    }
  }, [selected?.id, selected?.isNew, project.id, onRefreshCatalog]);

  useEffect(() => {
    if (!selected) return;
    const d = selected.studioDirection || {};
    setDirStyleOverride(d.styleIdOverride ?? "");
    setDirLoras(Array.isArray(d.loras) ? d.loras.map((l) => ({ ...l })) : []);
    setDirExtraPos(d.extraPositiveTags ?? "");
    setDirExtraNeg(d.extraNegativeTags ?? "");
    setDirLockedSeed(typeof d.lockedSeed === "number" && d.lockedSeed > 0 ? String(d.lockedSeed) : "");
    setDirFinishing(d.finishing ? { ...d.finishing } : {});
    setDirTagOverrides(
      d.tagOverrides
        ? {
            mode: d.tagOverrides.mode ?? "merge",
            poseTags: d.tagOverrides.poseTags ? [...d.tagOverrides.poseTags] : undefined,
            contextTags: d.tagOverrides.contextTags ? [...d.tagOverrides.contextTags] : undefined,
            negativeTags: d.tagOverrides.negativeTags ? [...d.tagOverrides.negativeTags] : undefined,
            removedTags: d.tagOverrides.removedTags ? [...d.tagOverrides.removedTags] : undefined
          }
        : { mode: "merge" }
    );
    setDirNotes(d.notes ?? "");
    setVariantIdx(0);
  }, [selected?.id, selected?.studioDirection?.updatedAt]);

  const categories = useMemo(() => {
    const set = new Set<string>(DEFAULT_CATEGORIES);
    for (const s of storyScenes) {
      if (s.appState.category?.trim()) set.add(s.appState.category.trim().toLowerCase());
    }
    return Array.from(set);
  }, [storyScenes]);

  const filteredScenes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return storyScenes.filter((s) => {
      if (categoryFilter !== "all" && (s.appState.category || "").toLowerCase() !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.appState.title.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        (s.appState.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [storyScenes, search, categoryFilter]);

  const effectiveStyle = useMemo(() => {
    const targetId = dirStyleOverride || project.defaultStyleId;
    return styles.find((s) => s.id === targetId) ?? styles[0] ?? null;
  }, [dirStyleOverride, project.defaultStyleId, styles]);

  const activeFamily: ModelFamily = effectiveStyle?.family ?? "illustrious";

  const activeSlotKey = selected
    ? buildStorySceneSlotKey(selected.appState.recommendedMode, "main")
    : "";
  const activeSlot = selected ? selected.slots[activeSlotKey] : undefined;
  const activeVariants = useMemo(
    () => (activeSlot?.variants ?? []).filter((v) => !v.rejected),
    [activeSlot]
  );
  const safeVariantIdx = Math.max(0, Math.min(variantIdx, Math.max(0, activeVariants.length - 1)));
  const activeVariant = activeVariants[safeVariantIdx] ?? null;
  const isOfficial = Boolean(
    activeVariant && activeSlot?.officialVariantId === activeVariant.variantId
  );

  const liveJob = useMemo(() => {
    if (!selected) return null;
    return (
      jobs.find(
        (j) =>
          j.projectId === project.id &&
          j.targetType === "story_scene" &&
          j.entityId === selected.id &&
          (j.status === "queued" || j.status === "running")
      ) ?? null
    );
  }, [jobs, project.id, selected]);

  const handleCreateStoryScene = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setBusy(true);
    try {
      const split = (s: string) =>
        s
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
      const created = await window.studioAPI.projects.upsertStoryScene(project.id, {
        id: sanitizeProjectSlug(newTitle, `story_${Date.now().toString(36)}`),
        title: newTitle.trim(),
        category: newCategory,
        participantIds: newParticipants,
        roomId: newRoomId || undefined,
        poseTags: split(newPoseTags),
        contextTags: split(newContextTags),
        recommendedMode: newParticipants.length >= 2 ? "stage_multi" : newMode
      });
      await onRefreshCatalog();
      setSelectedId(created.id);
      setNewTitle("");
      setNewParticipants([]);
      setNewRoomId("");
      setNewPoseTags("");
      setNewContextTags("");
      setShowCreateForm(false);
      onNotify(
        bi(`Scene "${created.appState.title}" created!`, `Cena "${created.appState.title}" criada!`)
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDirection = async () => {
    if (!selected) return;
    setSavingDir(true);
    try {
      const parsedSeed = Number(dirLockedSeed.trim());
      const patch: Partial<ProjectStorySceneDirection> = {
        styleIdOverride: dirStyleOverride.trim() || undefined,
        loras: dirLoras,
        extraPositiveTags: dirExtraPos.trim() || undefined,
        extraNegativeTags: dirExtraNeg.trim() || undefined,
        lockedSeed: Number.isFinite(parsedSeed) && parsedSeed > 0 ? Math.floor(parsedSeed) : undefined,
        finishing: Object.keys(dirFinishing).length > 0 ? dirFinishing : undefined,
        tagOverrides: dirTagOverrides,
        notes: dirNotes.trim() || undefined
      };
      await window.studioAPI.projects.updateStorySceneDirection(project.id, selected.id, patch);
      await onRefreshCatalog();
      onNotify(
        bi(
          `Art direction for scene "${selected.appState.title}" saved!`,
          `Direção de arte da cena "${selected.appState.title}" salva!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setSavingDir(false);
    }
  };

  const handleUpdateParticipantsOrRoom = async (patch: {
    participantIds?: string[];
    roomId?: string;
    recommendedMode?: "scene_solo" | "stage_multi";
    outfitOverrides?: Record<string, string>;
    stateOverrides?: Record<string, string>;
  }) => {
    if (!selected) return;
    try {
      await window.studioAPI.projects.upsertStoryScene(project.id, {
        id: selected.id,
        title: selected.appState.title,
        category: selected.appState.category,
        description: selected.appState.description,
        participantIds: patch.participantIds ?? selected.appState.participantIds,
        roomId: patch.roomId !== undefined ? patch.roomId : selected.appState.roomId,
        stationId: selected.appState.stationId,
        outfitOverrides: patch.outfitOverrides ?? selected.appState.outfitOverrides,
        stateOverrides: patch.stateOverrides ?? selected.appState.stateOverrides,
        poseTags: selected.appState.poseTags,
        contextTags: selected.appState.contextTags,
        negativeTags: selected.appState.negativeTags,
        recommendedMode: patch.recommendedMode ?? selected.appState.recommendedMode
      });
      await onRefreshCatalog();
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  };

  const handleGenerate = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await window.studioAPI.projects.requestGeneration(project.id, {
        targetType: "story_scene",
        entityId: selected.id,
        mode: selected.appState.recommendedMode,
        stateId: "main",
        forceRegenerate: true
      });
      onNotify(
        bi(
          `Scene "${selected.appState.title}" queued (${selected.appState.recommendedMode})!`,
          `Cena "${selected.appState.title}" enfileirada (${selected.appState.recommendedMode})!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async (variantId: string) => {
    if (!selected) return;
    setBusy(true);
    try {
      await window.studioAPI.projects.approveSlot(project.id, {
        targetType: "story_scene",
        entityId: selected.id,
        slotKey: activeSlotKey,
        variantId
      });
      await onRefreshCatalog();
      onNotify(
        bi(
          "Scene approved as ★ Official and 0ms mirror updated!",
          "Cena aprovada como ★ Oficial e espelho 0ms atualizado!"
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (variantId: string) => {
    if (!selected) return;
    setBusy(true);
    try {
      await window.studioAPI.projects.rejectSlot(project.id, {
        targetType: "story_scene",
        entityId: selected.id,
        slotKey: activeSlotKey,
        variantId,
        deleteFile: true
      });
      setVariantIdx(0);
      await onRefreshCatalog();
      onNotify(bi("Variant discarded.", "Variante descartada."));
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleQueueExportToApp = async () => {
    if (!selected) return;
    try {
      const resolvedPose = resolveTagsWithOverride(
        selected.appState.poseTags,
        dirTagOverrides.poseTags,
        dirTagOverrides.mode,
        dirTagOverrides.removedTags
      );
      const resolvedContext = resolveTagsWithOverride(
        selected.appState.contextTags,
        dirTagOverrides.contextTags,
        dirTagOverrides.mode,
        dirTagOverrides.removedTags
      );
      const resolvedNeg = resolveTagsWithOverride(
        selected.appState.negativeTags,
        dirTagOverrides.negativeTags,
        dirTagOverrides.mode,
        dirTagOverrides.removedTags
      );
      await window.studioAPI.projects.queueExportToApp(
        project.id,
        "story_scene",
        selected.id,
        "upsert",
        {
          id: selected.id,
          title: selected.appState.title,
          category: selected.appState.category,
          participantIds: selected.appState.participantIds,
          roomId: selected.appState.roomId,
          recommendedMode: selected.appState.recommendedMode,
          poseTags: resolvedPose,
          contextTags: resolvedContext,
          negativeTags: resolvedNeg
        }
      );
      await onRefreshCatalog();
      onNotify(
        bi(
          `Scene "${selected.appState.title}" queued for External App (WS emitted)!`,
          `Cena "${selected.appState.title}" enfileirada para o App Externo (WS emitido)!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  };

  const openRoundTrip = (existingImageUrl?: string, openInImg2Img = false) => {
    if (!selected) return;
    void onOpenSlotInFreeStudio({
      target: {
        projectId: project.id,
        projectName: project.name,
        targetType: "story_scene",
        entityId: selected.id,
        entityName: selected.appState.title,
        slotKey: activeSlotKey,
        mode: selected.appState.recommendedMode
      },
      storyScene: selected,
      styleId: dirStyleOverride || project.defaultStyleId,
      existingImageUrl,
      openInImg2Img
    });
  };

  const activeUrl = activeVariant
    ? buildProjectFileUrl(bridgePort, project.id, activeVariant.fileName, activeVariant.createdAt)
    : "";

  return (
    <div className="proj-split-layout">
      {/* === SIDEBAR DE CENAS / INTERAÇÕES === */}
      <aside className="proj-entity-sidebar">
        <div className="proj-entity-sidebar-top">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={bi(
              `Search scene (${storyScenes.length})...`,
              `Buscar cena (${storyScenes.length})...`
            )}
          />
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="all">{bi("All Categories", "Todas Categorias")}</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {formatCategoryLabel(cat)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="small primary"
            onClick={() => setShowCreateForm((v) => !v)}
          >
            {bi("+ New Scene", "+ Nova Cena")}
          </button>
        </div>

        {showCreateForm && (
          <form className="proj-inline-create-box" onSubmit={(e) => void handleCreateStoryScene(e)}>
            <strong style={{ fontSize: 12 }}>
              {bi("New Scene / Interaction", "Nova Cena / Interação")}
            </strong>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={bi("Title (e.g., Court Audience)", "Título (ex.: Audiência na Corte)")}
              required
            />
            <div className="row-2">
              <select value={newCategory} onChange={(e) => setNewCategory(e.target.value)}>
                {DEFAULT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {formatCategoryLabel(c)}
                  </option>
                ))}
              </select>
              <select
                value={newMode}
                onChange={(e) => setNewMode(e.target.value as "scene_solo" | "stage_multi")}
              >
                <option value="scene_solo">{bi("Solo", "Solo")}</option>
                <option value="stage_multi">{bi("Multi-Character", "Multi-Personagem")}</option>
              </select>
            </div>
            <select value={newRoomId} onChange={(e) => setNewRoomId(e.target.value)}>
              <option value="">{bi("Linked room (optional)", "Sala vinculada (opcional)")}</option>
              {scenes.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.appState.name}
                </option>
              ))}
            </select>
            <div className="proj-muted-hint" style={{ fontSize: 11 }}>
              {bi("Participants:", "Participantes:")}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
              {characters.map((ch) => {
                const checked = newParticipants.includes(ch.id);
                return (
                  <button
                    key={ch.id}
                    type="button"
                    className={`chip proj-chip-toggle ${checked ? "active" : ""}`}
                    style={
                      checked
                        ? { borderColor: "#6366f1", background: "rgba(99,102,241,0.32)" }
                        : undefined
                    }
                    onClick={() =>
                      setNewParticipants((prev) =>
                        prev.includes(ch.id) ? prev.filter((id) => id !== ch.id) : [...prev, ch.id]
                      )
                    }
                  >
                    {checked ? "✓ " : ""}
                    {ch.appState.name}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={newPoseTags}
              onChange={(e) => setNewPoseTags(e.target.value)}
              placeholder={bi(
                "Pose tags (e.g., kneeling, looking up)",
                "Tags de pose (ex.: kneeling, looking up)"
              )}
            />
            <input
              type="text"
              value={newContextTags}
              onChange={(e) => setNewContextTags(e.target.value)}
              placeholder={bi(
                "Context tags (e.g., candlelight, dramatic)",
                "Tags contexto (ex.: candlelight, dramatic)"
              )}
            />
            <div className="proj-inline-actions">
              <button type="button" className="small" onClick={() => setShowCreateForm(false)}>
                {bi("Cancel", "Cancelar")}
              </button>
              <button type="submit" className="small primary" disabled={busy}>
                {bi("Create Scene", "Criar Cena")}
              </button>
            </div>
          </form>
        )}

        <div className="proj-entity-list">
          {filteredScenes.length === 0 ? (
            <div className="proj-empty-list">
              {bi(
                'No dynamic scenes found. Sync your app or click "+ New Scene".',
                'Nenhuma cena dinâmica encontrada. Sincronize seu app ou clique em "+ Nova Cena".'
              )}
            </div>
          ) : (
            filteredScenes.map((st) => {
              const thumb = getStoryThumb(st);
              const active = st.id === selectedId;
              return (
                <button
                  key={st.id}
                  type="button"
                  className={`proj-entity-item ${active ? "active" : ""}`}
                  onClick={() => setSelectedId(st.id)}
                >
                  <div className="proj-entity-thumb landscape">
                    {thumb ? (
                      <img
                        src={buildProjectFileUrl(bridgePort, project.id, thumb.fileName, thumb.createdAt)}
                        alt={st.appState.title}
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <span>{st.appState.title.slice(0, 2).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="proj-entity-meta">
                    <div className="proj-entity-name" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span>{st.appState.title}</span>
                      {st.isNew && <span className="proj-new-badge">{bi("New", "Novo")}</span>}
                    </div>
                    <div className="proj-entity-sub">
                      {formatCategoryLabel(st.appState.category)} · {st.appState.participantIds.length}{" "}
                      {bi("chars", "pers.")} ·{" "}
                      {st.appState.recommendedMode === "stage_multi" ? "Multi" : "Solo"}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* === PAINEL PRINCIPAL DA CENA === */}
      <section className="proj-entity-main">
        {!selected ? (
          <div className="proj-empty-canvas">
            <h3>
              {bi(
                "Dynamic Scenes & Interactions (storyScenes)",
                "Cenas & Interações Dinâmicas (storyScenes)"
              )}
            </h3>
            <p>
              {bi(
                "Scenes synced by the external app or created in Studio support Solo and Multi-Character modes with automatic regional composition and neutral FaceDetailer.",
                "Cenas sincronizadas pelo app externo ou criadas no Studio suportam modo Solo e Multi-Personagem com composição regional automática e FaceDetailer neutro."
              )}
            </p>
          </div>
        ) : (
          <div className="proj-identity-grid">
            {/* Coluna Esquerda: Card Visual + Participantes */}
            <div className="section-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="section-header">
                <div>
                  <span className="section-title">{selected.appState.title}</span>
                  <div className="proj-muted-hint">
                    <code>{selected.id}</code> · {formatCategoryLabel(selected.appState.category)} ·{" "}
                    {selected.appState.recommendedMode === "stage_multi"
                      ? bi("Multi-Character (Regional)", "Multi-Personagem (Regional)")
                      : bi("Solo Scene", "Cena Solo")}
                  </div>
                </div>
                <button
                  type="button"
                  className="small accent-btn"
                  onClick={() => void handleQueueExportToApp()}
                  title={bi(
                    "Queues this scene and its edited tags in exports.json and emits a WS event to the External App",
                    "Enfileira esta cena e suas tags editadas em exports.json e emite evento WS para o App Externo"
                  )}
                >
                  {bi("📤 Send to External App", "📤 Enviar p/ App Externo")}
                </button>
              </div>

              {/* Preview Visual */}
              <div
                className="proj-slot-media landscape"
                style={{ minHeight: 260 }}
                onDoubleClick={() => {
                  if (!activeVariant) return;
                  setLightboxState({
                    items: activeVariants.map((v) => ({
                      url: buildProjectFileUrl(bridgePort, project.id, v.fileName, v.createdAt),
                      filename: v.fileName,
                      title: selected.appState.title,
                      seed: v.seed,
                      engine: v.engineUsed,
                      width: v.width,
                      height: v.height,
                      prompt: v.promptUsed,
                      isOfficial: activeSlot?.officialVariantId === v.variantId,
                      canApprove: true,
                      onApprove: () => handleApprove(v.variantId),
                      onOpenInStudio: () =>
                        openRoundTrip(
                          buildProjectFileUrl(bridgePort, project.id, v.fileName, v.createdAt)
                        )
                    })),
                    initialIndex: safeVariantIdx
                  });
                }}
                onContextMenu={(e) => {
                  if (!activeVariant) return;
                  e.preventDefault();
                  setContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    url: activeUrl,
                    filename: activeVariant.fileName,
                    prompt: activeVariant.promptUsed,
                    seed: activeVariant.seed,
                    isOfficial,
                    slotKey: activeSlotKey,
                    variantId: activeVariant.variantId,
                    variants: activeVariants,
                    currentIdx: safeVariantIdx
                  });
                }}
              >
                {activeVariant ? (
                  <img src={activeUrl} alt={selected.appState.title} loading="lazy" decoding="async" />
                ) : (
                  <div className="proj-slot-empty">
                    <span>{bi("No variant generated", "Nenhuma variante gerada")}</span>
                    <small>{activeSlotKey}</small>
                  </div>
                )}
                {liveJob && (
                  <div className="proj-slot-progress-overlay">
                    <div className="proj-slot-progress-label">
                      {liveJob.stage || bi("Processing...", "Processando...")} ({liveJob.progress}%)
                    </div>
                    <div className="proj-progress-track">
                      <div
                        className="proj-progress-fill"
                        style={{ width: `${Math.max(8, liveJob.progress)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Barra de variantes + ações */}
              <div className="proj-slot-meta-row">
                {activeVariants.length > 0 && activeVariant ? (
                  <>
                    <div className="proj-variant-pager">
                      <button
                        type="button"
                        className="small"
                        disabled={activeVariants.length <= 1}
                        onClick={() =>
                          setVariantIdx((safeVariantIdx - 1 + activeVariants.length) % activeVariants.length)
                        }
                      >
                        ◀
                      </button>
                      <span>
                        {safeVariantIdx + 1} / {activeVariants.length}
                      </span>
                      <button
                        type="button"
                        className="small"
                        disabled={activeVariants.length <= 1}
                        onClick={() => setVariantIdx((safeVariantIdx + 1) % activeVariants.length)}
                      >
                        ▶
                      </button>
                    </div>
                    <div className="proj-variant-info">
                      <span>Seed {activeVariant.seed}</span>
                      <span className="proj-engine-chip">{activeVariant.engineUsed}</span>
                      {isOfficial && (
                        <span className="proj-status-badge official">
                          {bi("★ Official", "★ Oficial")}
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <span className="proj-muted-hint">Slot: {activeSlotKey}</span>
                )}
              </div>

              <div className="proj-slot-actions">
                <button
                  type="button"
                  className="small primary"
                  disabled={busy || Boolean(liveJob)}
                  onClick={() => void handleGenerate()}
                >
                  {liveJob
                    ? bi("Generating...", "Gerando...")
                    : activeVariant
                      ? bi("Regenerate Scene", "Regerar Cena")
                      : bi("Generate Scene", "Gerar Cena")}
                </button>
                {activeVariant && !isOfficial && (
                  <button
                    type="button"
                    className="small proj-btn-approve"
                    disabled={busy}
                    onClick={() => void handleApprove(activeVariant.variantId)}
                  >
                    {bi("★ Approve Official", "★ Aprovar Oficial")}
                  </button>
                )}
                {activeVariant && (
                  <button
                    type="button"
                    className="small proj-btn-reject"
                    disabled={busy}
                    onClick={() => void handleReject(activeVariant.variantId)}
                  >
                    {bi("👎 Discard", "👎 Descartar")}
                  </button>
                )}
                <button
                  type="button"
                  className="small"
                  onClick={() => openRoundTrip(activeUrl || undefined)}
                >
                  {bi("🎨 Studio (Round-Trip)", "🎨 Estúdio (Round-Trip)")}
                </button>
              </div>

              {/* Participantes & Sala */}
              <div className="row-2">
                <div className="field">
                  <label>{bi("Composition Mode", "Modo de Composição")}</label>
                  <select
                    value={selected.appState.recommendedMode}
                    onChange={(e) =>
                      void handleUpdateParticipantsOrRoom({
                        recommendedMode: e.target.value as "scene_solo" | "stage_multi"
                      })
                    }
                  >
                    <option value="scene_solo">
                      {bi("Solo Scene (1 participant)", "Cena Solo (1 participante)")}
                    </option>
                    <option value="stage_multi">
                      {bi("Multi-Character (Regional 2+)", "Multi-Personagem (Regional 2+)")}
                    </option>
                  </select>
                </div>
                <div className="field">
                  <label>{bi("Linked Room / Environment", "Sala / Cenário Vinculado")}</label>
                  <select
                    value={selected.appState.roomId ?? ""}
                    onChange={(e) => void handleUpdateParticipantsOrRoom({ roomId: e.target.value })}
                  >
                    <option value="">
                      {bi("No linked environment", "Nenhum cenário vinculado")}
                    </option>
                    {scenes.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.appState.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label>
                  {bi(
                    `Participants (${selected.appState.participantIds.length})`,
                    `Participantes (${selected.appState.participantIds.length})`
                  )}
                </label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {characters.map((ch) => {
                    const included = selected.appState.participantIds.includes(ch.id);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        className="chip proj-chip-toggle"
                        style={
                          included
                            ? { borderColor: "#6366f1", background: "rgba(99,102,241,0.32)" }
                            : undefined
                        }
                        onClick={() => {
                          const next = included
                            ? selected.appState.participantIds.filter((id) => id !== ch.id)
                            : [...selected.appState.participantIds, ch.id];
                          void handleUpdateParticipantsOrRoom({
                            participantIds: next,
                            recommendedMode: next.length >= 2 ? "stage_multi" : "scene_solo"
                          });
                        }}
                      >
                        {included ? "✓ " : "+ "}
                        {ch.appState.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {selected.appState.participantIds.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {selected.appState.participantIds.map((pid) => {
                    const ch = characters.find((c) => c.id === pid);
                    if (!ch) return null;
                    return (
                      <div key={pid} className="row-3" style={{ alignItems: "center" }}>
                        <strong style={{ fontSize: 12 }}>{ch.appState.name}</strong>
                        <select
                          value={selected.appState.outfitOverrides?.[pid] ?? ""}
                          onChange={(e) =>
                            void handleUpdateParticipantsOrRoom({
                              outfitOverrides: {
                                ...(selected.appState.outfitOverrides ?? {}),
                                [pid]: e.target.value
                              }
                            })
                          }
                        >
                          <option value="">{bi("Default Outfit", "Roupa Padrão")}</option>
                          {(ch.appState.outfits ?? []).map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name}
                            </option>
                          ))}
                        </select>
                        <select
                          value={selected.appState.stateOverrides?.[pid] ?? ""}
                          onChange={(e) =>
                            void handleUpdateParticipantsOrRoom({
                              stateOverrides: {
                                ...(selected.appState.stateOverrides ?? {}),
                                [pid]: e.target.value
                              }
                            })
                          }
                        >
                          <option value="">{bi("Normal State", "Estado Normal")}</option>
                          {(ch.appState.states ?? []).map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Coluna Direita: Editor de Tags + Direção de Arte */}
            <div className="section-card proj-ownership-card studio-owned">
              <div className="section-header">
                <span className="section-title">
                  {bi("Scene Tags & Art Direction", "Tags & Direção de Arte da Cena")}
                </span>
                <button
                  type="button"
                  className="small primary"
                  disabled={savingDir}
                  onClick={() => void handleSaveDirection()}
                >
                  {savingDir
                    ? bi("Saving...", "Salvando...")
                    : bi("Save Direction", "Salvar Direção")}
                </button>
              </div>

              <ProjectTagEditor
                title={bi(
                  "Scene Tag Editor (Split Ownership)",
                  "Editor de Tags da Cena (Split Ownership)"
                )}
                mode={dirTagOverrides.mode}
                onChangeMode={(mode) => setDirTagOverrides((prev) => ({ ...prev, mode }))}
                removedTags={dirTagOverrides.removedTags ?? []}
                onToggleRemovedTag={(tag) => {
                  const key = normalizeTagKey(tag);
                  setDirTagOverrides((prev) => {
                    const cur = prev.removedTags ?? [];
                    const exists = cur.some((t) => normalizeTagKey(t) === key);
                    return {
                      ...prev,
                      removedTags: exists
                        ? cur.filter((t) => normalizeTagKey(t) !== key)
                        : [...cur, tag]
                    };
                  });
                }}
                fields={[
                  {
                    key: "poseTags",
                    label: bi("Poses", "Poses"),
                    appTags: selected.appState.poseTags ?? [],
                    overrideTags: dirTagOverrides.poseTags ?? []
                  },
                  {
                    key: "contextTags",
                    label: bi("Context / Environment", "Contexto / Ambiente"),
                    appTags: selected.appState.contextTags ?? [],
                    overrideTags: dirTagOverrides.contextTags ?? []
                  },
                  {
                    key: "negativeTags",
                    label: bi("Negative", "Negativo"),
                    appTags: selected.appState.negativeTags ?? [],
                    overrideTags: dirTagOverrides.negativeTags ?? []
                  }
                ]}
                onChangeFieldTags={(key, nextTags) => {
                  setDirTagOverrides((prev) => ({ ...prev, [key]: nextTags }));
                }}
                tagStatus={tagStatus}
                translatorProvider={translatorProvider}
                activeFamily={activeFamily}
                onNotify={onNotify}
                onError={onError}
              />

              <div className="row-2">
                <div className="field">
                  <label>{bi("Style / Engine Override", "Estilo / Motor Override")}</label>
                  <select
                    value={dirStyleOverride}
                    onChange={(e) => setDirStyleOverride(e.target.value)}
                  >
                    <option value="">
                      {bi(
                        `Use project default (${project.defaultStyleId})`,
                        `Usar padrão do projeto (${project.defaultStyleId})`
                      )}
                    </option>
                    {styles.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} [{s.family.toUpperCase()}]
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>{bi("Optional Fixed Seed", "Seed Fixa Opcional")}</label>
                  <input
                    type="number"
                    value={dirLockedSeed}
                    onChange={(e) => setDirLockedSeed(e.target.value)}
                    placeholder={bi("Empty = random", "Vazio = aleatória")}
                  />
                </div>
              </div>

              <ProjectLoraPicker
                value={dirLoras}
                onChange={setDirLoras}
                availableLoras={availableLoras}
                loraCatalog={loraCatalog}
                activeFamily={activeFamily}
                title={bi("Scene / Interaction LoRAs", "LoRAs da Cena / Interação")}
              />

              <ProjectFinishingControls
                value={dirFinishing}
                onChange={setDirFinishing}
                availableSams={availableSams}
                availableUpscalers={availableUpscalers}
                upscalersCatalog={upscalersCatalog}
                availableLuts={availableLuts}
                lutsCatalog={lutsCatalog}
                isEntityOverride
                projectDefaults={project.finishing}
              />

              <div className="row-2">
                <div className="field">
                  <label>{bi("Extra Positive Tags", "Tags Extras Positivas")}</label>
                  <input
                    type="text"
                    value={dirExtraPos}
                    onChange={(e) => setDirExtraPos(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>{bi("Notes", "Notas")}</label>
                  <input
                    type="text"
                    value={dirNotes}
                    onChange={(e) => setDirNotes(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {lightboxState && (
        <ImageLightboxModal
          items={lightboxState.items}
          initialIndex={lightboxState.initialIndex}
          onClose={() => setLightboxState(null)}
          onNotify={onNotify}
          onError={onError}
        />
      )}

      {contextMenu && (
        <ImageContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          context="project_slot"
          imageUrl={contextMenu.url}
          filename={contextMenu.filename}
          prompt={contextMenu.prompt}
          seed={contextMenu.seed}
          isOfficial={contextMenu.isOfficial}
          onClose={() => setContextMenu(null)}
          onViewFullscreen={() => {
            setLightboxState({
              items: contextMenu.variants.map((v) => ({
                url: buildProjectFileUrl(bridgePort, project.id, v.fileName, v.createdAt),
                filename: v.fileName,
                title: selected?.appState.title,
                seed: v.seed,
                engine: v.engineUsed,
                width: v.width,
                height: v.height,
                prompt: v.promptUsed,
                isOfficial: activeSlot?.officialVariantId === v.variantId,
                canApprove: true,
                onApprove: () => handleApprove(v.variantId),
                onOpenInStudio: () =>
                  openRoundTrip(
                    buildProjectFileUrl(bridgePort, project.id, v.fileName, v.createdAt)
                  )
              })),
              initialIndex: contextMenu.currentIdx
            });
          }}
          onOpenInStudio={() => openRoundTrip(contextMenu.url, false)}
          onSendToImg2Img={() => openRoundTrip(contextMenu.url, true)}
          onApproveOfficial={
            !contextMenu.isOfficial ? () => handleApprove(contextMenu.variantId) : undefined
          }
          onDelete={() => handleReject(contextMenu.variantId)}
          onNotify={onNotify}
          onError={onError}
        />
      )}
    </div>
  );
};
