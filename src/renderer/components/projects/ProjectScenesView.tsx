import React, { useEffect, useMemo, useState } from "react";
import {
  BridgeJobRecord,
  buildSceneSlotKey,
  ConnectedProjectConfig,
  LoraCatalogFile,
  LoraEntry,
  LutCatalogItem,
  ModelFamily,
  normalizeTagKey,
  OnlineTranslatorProvider,
  ProjectFinishingConfig,
  ProjectSceneRecord,
  ProjectSceneStateAppState,
  ProjectSceneStationAppState,
  ProjectSceneStudioDirection,
  ProjectSceneTagOverrides,
  ProjectSlotRecord,
  ProjectSlotVariant,
  ProjectTagOverrideMode,
  resolveTagsWithOverride,
  sanitizeProjectSlug,
  SceneProfile,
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

interface ProjectScenesViewProps {
  project: ConnectedProjectConfig;
  scenes: ProjectSceneRecord[];
  bridgePort: number;
  styles: StyleProfile[];
  studioScenes: SceneProfile[];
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

function getSceneThumbVariant(sc: ProjectSceneRecord): ProjectSlotVariant | null {
  for (const slot of Object.values(sc.slots || {})) {
    if (slot.officialVariantId) {
      const off = slot.variants.find((v) => v.variantId === slot.officialVariantId && !v.rejected);
      if (off) return off;
    }
  }
  for (const slot of Object.values(sc.slots || {})) {
    const first = slot.variants.find((v) => !v.rejected);
    if (first) return first;
  }
  return null;
}

export const ProjectScenesView: React.FC<ProjectScenesViewProps> = ({
  project,
  scenes,
  bridgePort,
  styles,
  studioScenes,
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
  const { lang, bi } = useI18n();
  const [search, setSearch] = useState("");
  const [selectedSceneId, setSelectedSceneId] = useState<string>(scenes[0]?.id ?? "");
  const [sceneSubTab, setSceneSubTab] = useState<"stations" | "direction">("stations");
  const [selectedStationId, setSelectedStationId] = useState("overview");
  const [variantIndexBySlot, setVariantIndexBySlot] = useState<Record<string, number>>({});
  const [busySlotKey, setBusySlotKey] = useState<string | null>(null);

  // Criar / Importar Cenário
  const [showNewSceneForm, setShowNewSceneForm] = useState(false);
  const [newSceneName, setNewSceneName] = useState("");
  const [newSceneEnvTags, setNewSceneEnvTags] = useState("");
  const [newSceneLightTags, setNewSceneLightTags] = useState("");
  const [creatingScene, setCreatingScene] = useState(false);

  const [showImportModal, setShowImportModal] = useState(false);
  const [importSceneId, setImportSceneId] = useState("");
  const [importingScene, setImportingScene] = useState(false);

  // Adicionar Estação / Estado
  const [showAddStation, setShowAddStation] = useState(false);
  const [newStationName, setNewStationName] = useState("");
  const [newStationTags, setNewStationTags] = useState("");

  const [showAddState, setShowAddState] = useState(false);
  const [newStateLabel, setNewStateLabel] = useState("");
  const [newStateTags, setNewStateTags] = useState("");

  // Direção de Arte do Cenário
  const [dirStyleOverride, setDirStyleOverride] = useState("");
  const [dirLutName, setDirLutName] = useState("");
  const [dirLoras, setDirLoras] = useState<LoraEntry[]>([]);
  const [dirExtraPos, setDirExtraPos] = useState("");
  const [dirExtraNeg, setDirExtraNeg] = useState("");
  const [dirLockedSeed, setDirLockedSeed] = useState("");
  const [dirFinishing, setDirFinishing] = useState<ProjectFinishingConfig>({});
  const [dirTagOverrides, setDirTagOverrides] = useState<ProjectSceneTagOverrides>({ mode: "merge" });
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
    stationId: string;
    stationName: string;
    stateId: string;
    stateLabel: string;
    variants: ProjectSlotVariant[];
    currentIdx: number;
  } | null>(null);

  // Modais de Edição de Tags de Estação / Estado
  const [editingStationTags, setEditingStationTags] = useState<ProjectSceneStationAppState | null>(null);
  const [editingStateTags, setEditingStateTags] = useState<ProjectSceneStateAppState | null>(null);
  const [editSubMode, setEditSubMode] = useState<ProjectTagOverrideMode>("merge");
  const [editSubTags, setEditSubTags] = useState<string[]>([]);
  const [editSubRemoved, setEditSubRemoved] = useState<string[]>([]);
  const [savingSubTags, setSavingSubTags] = useState(false);

  useEffect(() => {
    if (scenes.length === 0) {
      setSelectedSceneId("");
      return;
    }
    if (!scenes.some((s) => s.id === selectedSceneId)) {
      setSelectedSceneId(scenes[0].id);
    }
  }, [scenes, selectedSceneId]);

  const selectedScene = useMemo(
    () => scenes.find((s) => s.id === selectedSceneId) ?? null,
    [scenes, selectedSceneId]
  );

  useEffect(() => {
    if (!selectedScene) return;
    const d = selectedScene.studioDirection || {};
    setDirStyleOverride(d.styleIdOverride ?? "");
    setDirLutName(d.lutName ?? "");
    setDirLoras(Array.isArray(d.loras) ? d.loras.map((l) => ({ ...l })) : []);
    setDirExtraPos(d.extraPositiveTags ?? "");
    setDirExtraNeg(d.extraNegativeTags ?? "");
    setDirLockedSeed(typeof d.lockedSeed === "number" && d.lockedSeed > 0 ? String(d.lockedSeed) : "");
    setDirFinishing(d.finishing ? { ...d.finishing } : {});
    setDirTagOverrides(
      d.tagOverrides
        ? {
            mode: d.tagOverrides.mode ?? "merge",
            environmentTags: d.tagOverrides.environmentTags ? [...d.tagOverrides.environmentTags] : undefined,
            lightingTags: d.tagOverrides.lightingTags ? [...d.tagOverrides.lightingTags] : undefined,
            negativeTags: d.tagOverrides.negativeTags ? [...d.tagOverrides.negativeTags] : undefined,
            removedTags: d.tagOverrides.removedTags ? [...d.tagOverrides.removedTags] : undefined,
            stationOverrides: d.tagOverrides.stationOverrides
              ? { ...d.tagOverrides.stationOverrides }
              : undefined,
            stateOverrides: d.tagOverrides.stateOverrides
              ? { ...d.tagOverrides.stateOverrides }
              : undefined
          }
        : { mode: "merge" }
    );
    setDirNotes(d.notes ?? "");
  }, [selectedScene?.id, selectedScene?.studioDirection?.updatedAt]);

  const filteredScenes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scenes;
    return scenes.filter(
      (s) =>
        s.appState.name.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        (s.appState.description ?? "").toLowerCase().includes(q)
    );
  }, [scenes, search]);

  const effectiveStyle = useMemo(() => {
    const targetId = dirStyleOverride || project.defaultStyleId;
    return styles.find((s) => s.id === targetId) ?? styles[0] ?? null;
  }, [dirStyleOverride, project.defaultStyleId, styles]);

  const activeFamily: ModelFamily = effectiveStyle?.family ?? "illustrious";

  const lutOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ fileName: string; label: string }> = [];
    for (const item of lutsCatalog) {
      if (!seen.has(item.fileName)) {
        seen.add(item.fileName);
        list.push({ fileName: item.fileName, label: `${item.label} (${item.fileName})` });
      }
    }
    for (const fileName of availableLuts) {
      if (!seen.has(fileName)) {
        seen.add(fileName);
        list.push({ fileName, label: fileName });
      }
    }
    return list;
  }, [lutsCatalog, availableLuts]);

  const stationList = useMemo<ProjectSceneStationAppState[]>(() => {
    if (!selectedScene) return [];
    const seen = new Set<string>();
    const list: ProjectSceneStationAppState[] = [];
    const raw = selectedScene.appState.stations ?? [];
    if (!raw.some((st) => st.id === "overview")) {
      list.push({ id: "overview", name: bi("Overview", "Visão Geral"), tags: [] });
      seen.add("overview");
    }
    for (const st of raw) {
      if (!seen.has(st.id)) {
        seen.add(st.id);
        list.push(st);
      }
    }
    return list;
  }, [selectedScene, bi]);

  useEffect(() => {
    if (stationList.length === 0) return;
    if (!stationList.some((s) => s.id === selectedStationId)) {
      setSelectedStationId(stationList[0].id);
    }
  }, [stationList, selectedStationId]);

  const stateList = useMemo<ProjectSceneStateAppState[]>(() => {
    if (!selectedScene) return [];
    const seen = new Set<string>();
    const list: ProjectSceneStateAppState[] = [];
    const raw = selectedScene.appState.states ?? [];
    if (!raw.some((st) => st.id === "default")) {
      list.push({ id: "default", label: bi("Default", "Padrão"), tags: [] });
      seen.add("default");
    }
    for (const st of raw) {
      if (!seen.has(st.id)) {
        seen.add(st.id);
        list.push(st);
      }
    }
    return list;
  }, [selectedScene, bi]);

  const activeJobBySlotKey = useMemo(() => {
    const map = new Map<string, BridgeJobRecord>();
    if (!selectedScene) return map;
    for (const job of jobs) {
      if (
        job.projectId === project.id &&
        job.entityId === selectedScene.id &&
        (job.status === "queued" || job.status === "running")
      ) {
        if (!map.has(job.slotKey)) map.set(job.slotKey, job);
      }
    }
    return map;
  }, [jobs, project.id, selectedScene]);

  const handleCreateScene = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSceneName.trim()) return;
    setCreatingScene(true);
    try {
      const split = (s: string) =>
        s
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
      const created = await window.studioAPI.projects.upsertManualScene(project.id, {
        id: sanitizeProjectSlug(newSceneName, `scene_${Date.now().toString(36)}`),
        name: newSceneName.trim(),
        environmentTags: split(newSceneEnvTags),
        lightingTags: split(newSceneLightTags),
        stations: [{ id: "overview", name: bi("Overview", "Visão Geral"), tags: [] }],
        states: [
          { id: "default", label: bi("Default", "Padrão"), tags: [] },
          { id: "noite", label: bi("Night", "Noite"), tags: ["night", "moonlight", "candlelight"] }
        ]
      });
      await onRefreshCatalog();
      setSelectedSceneId(created.id);
      setNewSceneName("");
      setNewSceneEnvTags("");
      setNewSceneLightTags("");
      setShowNewSceneForm(false);
      onNotify(
        bi(
          `Environment "${created.appState.name}" created in project!`,
          `Cenário "${created.appState.name}" criado no projeto!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setCreatingScene(false);
    }
  };

  const handleImportScene = async () => {
    if (!importSceneId) return;
    setImportingScene(true);
    try {
      const imported = (await window.studioAPI.projects.importStudioEntityToProject(
        project.id,
        "scene",
        importSceneId
      )) as ProjectSceneRecord;
      await onRefreshCatalog();
      setSelectedSceneId(imported.id);
      setShowImportModal(false);
      onNotify(
        bi(
          `Environment "${imported.appState.name}" linked from Free Studio!`,
          `Cenário "${imported.appState.name}" vinculado do Estúdio Livre!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setImportingScene(false);
    }
  };

  const handleSaveDirection = async () => {
    if (!selectedScene) return;
    setSavingDir(true);
    try {
      const parsedSeed = Number(dirLockedSeed.trim());
      const patch: Partial<ProjectSceneStudioDirection> = {
        styleIdOverride: dirStyleOverride.trim() || undefined,
        lutName: dirLutName.trim() || undefined,
        loras: dirLoras,
        extraPositiveTags: dirExtraPos.trim() || undefined,
        extraNegativeTags: dirExtraNeg.trim() || undefined,
        lockedSeed: Number.isFinite(parsedSeed) && parsedSeed > 0 ? Math.floor(parsedSeed) : undefined,
        finishing: Object.keys(dirFinishing).length > 0 ? dirFinishing : undefined,
        tagOverrides: dirTagOverrides,
        notes: dirNotes.trim() || undefined
      };
      await window.studioAPI.projects.updateSceneDirection(project.id, selectedScene.id, patch);
      await onRefreshCatalog();
      onNotify(
        bi(
          `Art direction for environment "${selectedScene.appState.name}" saved!`,
          `Direção de arte do cenário "${selectedScene.appState.name}" salva!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setSavingDir(false);
    }
  };

  const openStationTagEditor = (st: ProjectSceneStationAppState) => {
    const existing = selectedScene?.studioDirection?.tagOverrides?.stationOverrides?.[st.id];
    setEditingStationTags(st);
    setEditSubMode(existing?.mode ?? "merge");
    setEditSubTags(existing?.tags ? [...existing.tags] : []);
    setEditSubRemoved(existing?.removedTags ? [...existing.removedTags] : []);
  };

  const handleSaveStationTagOverride = async () => {
    if (!selectedScene || !editingStationTags) return;
    setSavingSubTags(true);
    try {
      const prevOv: ProjectSceneTagOverrides = selectedScene.studioDirection?.tagOverrides ?? {
        mode: "merge"
      };
      const nextOv: ProjectSceneTagOverrides = {
        ...prevOv,
        stationOverrides: {
          ...(prevOv.stationOverrides ?? {}),
          [editingStationTags.id]: {
            mode: editSubMode,
            tags: editSubTags,
            removedTags: editSubRemoved
          }
        }
      };
      await window.studioAPI.projects.updateSceneDirection(project.id, selectedScene.id, {
        tagOverrides: nextOv
      });
      await onRefreshCatalog();
      setEditingStationTags(null);
      onNotify(
        bi(
          `Tags for station "${editingStationTags.name}" saved!`,
          `Tags da estação "${editingStationTags.name}" salvas!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setSavingSubTags(false);
    }
  };

  const openSceneStateTagEditor = (st: ProjectSceneStateAppState) => {
    const existing = selectedScene?.studioDirection?.tagOverrides?.stateOverrides?.[st.id];
    setEditingStateTags(st);
    setEditSubMode(existing?.mode ?? "merge");
    setEditSubTags(existing?.tags ? [...existing.tags] : []);
    setEditSubRemoved(existing?.removedTags ? [...existing.removedTags] : []);
  };

  const handleSaveSceneStateTagOverride = async () => {
    if (!selectedScene || !editingStateTags) return;
    setSavingSubTags(true);
    try {
      const prevOv: ProjectSceneTagOverrides = selectedScene.studioDirection?.tagOverrides ?? {
        mode: "merge"
      };
      const nextOv: ProjectSceneTagOverrides = {
        ...prevOv,
        stateOverrides: {
          ...(prevOv.stateOverrides ?? {}),
          [editingStateTags.id]: {
            mode: editSubMode,
            tags: editSubTags,
            removedTags: editSubRemoved
          }
        }
      };
      await window.studioAPI.projects.updateSceneDirection(project.id, selectedScene.id, {
        tagOverrides: nextOv
      });
      await onRefreshCatalog();
      setEditingStateTags(null);
      onNotify(
        bi(
          `Tags for state "${editingStateTags.label}" saved!`,
          `Tags do estado "${editingStateTags.label}" salvas!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setSavingSubTags(false);
    }
  };

  const openSceneSlotRoundTrip = (opts: {
    slotKey: string;
    stationId: string;
    stationName: string;
    stateId: string;
    stateLabel: string;
    existingImageUrl?: string;
    openInImg2Img?: boolean;
  }) => {
    if (!selectedScene) return;
    void onOpenSlotInFreeStudio({
      target: {
        projectId: project.id,
        projectName: project.name,
        targetType: "scene",
        entityId: selectedScene.id,
        entityName: selectedScene.appState.name,
        slotKey: opts.slotKey,
        mode: "scenery",
        stationId: opts.stationId,
        stationName: opts.stationName,
        stateId: opts.stateId,
        stateLabel: opts.stateLabel
      },
      scene: selectedScene,
      styleId: dirStyleOverride || project.defaultStyleId,
      existingImageUrl: opts.existingImageUrl,
      openInImg2Img: opts.openInImg2Img
    });
  };

  const handleAddStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedScene || !newStationName.trim()) return;
    try {
      const slug = sanitizeProjectSlug(newStationName, `station_${Date.now().toString(36)}`);
      await window.studioAPI.projects.upsertSceneStation(project.id, selectedScene.id, {
        id: slug,
        name: newStationName.trim(),
        tags: newStationTags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      });
      await onRefreshCatalog();
      setSelectedStationId(slug);
      setNewStationName("");
      setNewStationTags("");
      setShowAddStation(false);
      onNotify(
        bi(
          `Station "${newStationName.trim()}" added!`,
          `Estação "${newStationName.trim()}" adicionada!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  };

  const handleAddSceneState = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedScene || !newStateLabel.trim()) return;
    try {
      const slug = sanitizeProjectSlug(newStateLabel, `state_${Date.now().toString(36)}`);
      await window.studioAPI.projects.upsertSceneState(project.id, selectedScene.id, {
        id: slug,
        label: newStateLabel.trim(),
        tags: newStateTags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      });
      await onRefreshCatalog();
      setNewStateLabel("");
      setNewStateTags("");
      setShowAddState(false);
      onNotify(
        bi(
          `State "${newStateLabel.trim()}" added to environment!`,
          `Estado "${newStateLabel.trim()}" adicionado ao cenário!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  };

  const handleGenerateSceneSlot = async (stationId: string, stateId: string) => {
    if (!selectedScene) return;
    const key = buildSceneSlotKey("scenery", stationId, stateId);
    setBusySlotKey(key);
    try {
      await window.studioAPI.projects.requestGeneration(project.id, {
        targetType: "scene",
        entityId: selectedScene.id,
        stationId,
        stateId,
        mode: "scenery",
        forceRegenerate: true
      });
      onNotify(
        bi(
          `Environment queued: ${selectedScene.appState.name} (${stationId} · ${stateId}).`,
          `Cenário enfileirado: ${selectedScene.appState.name} (${stationId} · ${stateId}).`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setBusySlotKey(null);
    }
  };

  const handleApproveSlot = async (slotKey: string, variantId: string) => {
    if (!selectedScene) return;
    setBusySlotKey(slotKey);
    try {
      await window.studioAPI.projects.approveSlot(project.id, {
        targetType: "scene",
        entityId: selectedScene.id,
        slotKey,
        variantId
      });
      await onRefreshCatalog();
      onNotify(
        bi(
          "Environment approved as ★ Official and 0ms mirror updated!",
          "Cenário aprovado como ★ Oficial e espelho 0ms atualizado!"
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setBusySlotKey(null);
    }
  };

  const handleRejectSlot = async (slotKey: string, variantId: string) => {
    if (!selectedScene) return;
    setBusySlotKey(slotKey);
    try {
      await window.studioAPI.projects.rejectSlot(project.id, {
        targetType: "scene",
        entityId: selectedScene.id,
        slotKey,
        variantId,
        deleteFile: true
      });
      setVariantIndexBySlot((prev) => ({ ...prev, [slotKey]: 0 }));
      await onRefreshCatalog();
      onNotify(bi("Environment variant discarded.", "Variante de cenário descartada."));
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setBusySlotKey(null);
    }
  };

  return (
    <div className="proj-split-layout">
      {/* === COLUNA ESQUERDA: LISTA DE CENÁRIOS === */}
      <aside className="proj-entity-sidebar">
        <div className="proj-entity-sidebar-top">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={bi(
              `Search environment (${scenes.length})...`,
              `Buscar cenário (${scenes.length})...`
            )}
          />
          <div className="proj-sidebar-btn-row">
            <button
              type="button"
              className="small primary"
              onClick={() => setShowNewSceneForm((v) => !v)}
            >
              {bi("+ New", "+ Novo")}
            </button>
            <button
              type="button"
              className="small"
              onClick={() => {
                setImportSceneId(studioScenes[0]?.id ?? "");
                setShowImportModal(true);
              }}
              disabled={studioScenes.length === 0}
            >
              {bi("Link from Studio", "Vincular do Estúdio")}
            </button>
          </div>
        </div>

        {showNewSceneForm && (
          <form className="proj-inline-create-box" onSubmit={(e) => void handleCreateScene(e)}>
            <strong style={{ fontSize: 12 }}>
              {bi("New Environment in Project", "Novo Cenário no Projeto")}
            </strong>
            <input
              type="text"
              value={newSceneName}
              onChange={(e) => setNewSceneName(e.target.value)}
              placeholder={bi("Name (e.g., Throne Room)", "Nome (ex.: Salão do Trono)")}
              required
            />
            <input
              type="text"
              value={newSceneEnvTags}
              onChange={(e) => setNewSceneEnvTags(e.target.value)}
              placeholder={bi(
                "Environment tags (e.g., gothic throne room, stone pillars)",
                "Tags ambiente (ex.: gothic throne room, stone pillars)"
              )}
            />
            <input
              type="text"
              value={newSceneLightTags}
              onChange={(e) => setNewSceneLightTags(e.target.value)}
              placeholder={bi(
                "Lighting (e.g., candlelight, volumetric shadows)",
                "Iluminação (ex.: candlelight, volumetric shadows)"
              )}
            />
            <div className="proj-inline-actions">
              <button type="button" className="small" onClick={() => setShowNewSceneForm(false)}>
                {bi("Cancel", "Cancelar")}
              </button>
              <button type="submit" className="small primary" disabled={creatingScene}>
                {creatingScene ? bi("Creating...", "Criando...") : bi("Create", "Criar")}
              </button>
            </div>
          </form>
        )}

        <div className="proj-entity-list">
          {filteredScenes.length === 0 ? (
            <div className="proj-empty-list">
              {scenes.length === 0
                ? bi(
                    "No environments registered yet. Sync your app or click '+ New'.",
                    "Nenhum cenário cadastrado ainda. Sincronize seu app ou clique em '+ Novo'."
                  )
                : bi("No environment matches the search.", "Nenhum cenário corresponde à busca.")}
            </div>
          ) : (
            filteredScenes.map((sc) => {
              const thumb = getSceneThumbVariant(sc);
              const active = sc.id === selectedSceneId;
              return (
                <button
                  key={sc.id}
                  type="button"
                  className={`proj-entity-item ${active ? "active" : ""}`}
                  onClick={() => setSelectedSceneId(sc.id)}
                >
                  <div className="proj-entity-thumb landscape">
                    {thumb ? (
                      <img
                        src={buildProjectFileUrl(bridgePort, project.id, thumb.fileName, thumb.createdAt)}
                        alt={sc.appState.name}
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <span>{sc.appState.name.slice(0, 2).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="proj-entity-meta">
                    <div className="proj-entity-name" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span>{sc.appState.name}</span>
                      {sc.isNew && <span className="proj-new-badge">{bi("New", "Novo")}</span>}
                    </div>
                    <div className="proj-entity-sub">
                      {Math.max(1, sc.appState.stations?.length ?? 0)} {bi("station(s)", "estação(ões)")} ·{" "}
                      {Math.max(1, sc.appState.states?.length ?? 0)} {bi("state(s)", "estado(s)")}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* === ÁREA PRINCIPAL DO CENÁRIO === */}
      <section className="proj-entity-main">
        {!selectedScene ? (
          <div className="proj-empty-canvas">
            <h3>{bi("Select or create an environment", "Selecione ou crie um cenário")}</h3>
            <p>
              {bi(
                "Environments are generated as clean landscapes (no people), preserving style, LUT, and architecture LoRAs across syncs.",
                "Os cenários são gerados em paisagem limpa (sem pessoas), preservando estilo, LUT e LoRAs de arquitetura entre sincronizações."
              )}
            </p>
          </div>
        ) : (
          <>
            <div className="proj-entity-header">
              <div>
                <h2 className="proj-entity-title">{selectedScene.appState.name}</h2>
                <div className="proj-muted-hint">
                  ID: <code>{selectedScene.id}</code> ·{" "}
                  {bi(
                    "Clean landscape (automatic anti-people)",
                    "Paisagem limpa (anti-pessoas automático)"
                  )}
                </div>
              </div>
              <div className="mode-segmented" role="tablist">
                <button
                  type="button"
                  className={`mode-seg-btn ${sceneSubTab === "stations" ? "active" : ""}`}
                  onClick={() => setSceneSubTab("stations")}
                >
                  {bi("Stations & States", "Estações & Estados")}
                </button>
                <button
                  type="button"
                  className={`mode-seg-btn ${sceneSubTab === "direction" ? "active" : ""}`}
                  onClick={() => setSceneSubTab("direction")}
                >
                  {bi("Data & Art Direction", "Dados & Direção de Arte")}
                </button>
              </div>
            </div>

            {sceneSubTab === "direction" && (
              <div className="proj-identity-grid">
                <div className="section-card proj-ownership-card app-owned">
                  <div className="section-header">
                    <span className="section-title">{bi("App Data (appState)", "Dados do App (appState)")}</span>
                    <span className="proj-ownership-badge app">
                      {bi(
                        "Synced by App — preserved automatically",
                        "Sincronizado pelo App — preservado automaticamente"
                      )}
                    </span>
                  </div>
                  {selectedScene.appState.description && (
                    <div className="proj-app-summary">{selectedScene.appState.description}</div>
                  )}
                  <div className="proj-tag-group">
                    <label>{bi("Environment Tags", "Tags de Ambiente")}</label>
                    <div className="chips">
                      {selectedScene.appState.environmentTags.length > 0 ? (
                        selectedScene.appState.environmentTags.map((t, i) => (
                          <span key={`env_${i}`} className="chip">{t}</span>
                        ))
                      ) : (
                        <span className="proj-muted-hint">
                          {bi("No environment tags", "Nenhuma tag de ambiente")}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="proj-tag-group">
                    <label>{bi("Lighting", "Iluminação")}</label>
                    <div className="chips">
                      {(selectedScene.appState.lightingTags ?? []).length > 0 ? (
                        (selectedScene.appState.lightingTags ?? []).map((t, i) => (
                          <span key={`light_${i}`} className="chip">{t}</span>
                        ))
                      ) : (
                        <span className="proj-muted-hint">
                          {bi("No lighting tags", "Nenhuma tag de iluminação")}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="proj-muted-hint">
                    {bi("Last sync:", "Último sync:")}{" "}
                    {new Date(selectedScene.appState.syncedAt).toLocaleString(lang)}
                  </div>
                </div>

                <div className="section-card proj-ownership-card studio-owned">
                  <div className="section-header">
                    <span className="section-title">
                      {bi(
                        "Environment Art Direction (studioDirection)",
                        "Direção de Arte do Cenário (studioDirection)"
                      )}
                    </span>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="small"
                        onClick={async () => {
                          try {
                            await window.studioAPI.projects.queueExportToApp(
                              project.id,
                              "scene",
                              selectedScene.id,
                              "upsert",
                              {
                                id: selectedScene.id,
                                name: selectedScene.appState.name,
                                environmentTags: resolveTagsWithOverride(
                                  selectedScene.appState.environmentTags,
                                  dirTagOverrides.environmentTags,
                                  dirTagOverrides.mode,
                                  dirTagOverrides.removedTags
                                ),
                                lightingTags: resolveTagsWithOverride(
                                  selectedScene.appState.lightingTags,
                                  dirTagOverrides.lightingTags,
                                  dirTagOverrides.mode,
                                  dirTagOverrides.removedTags
                                ),
                                stations: selectedScene.appState.stations,
                                states: selectedScene.appState.states
                              }
                            );
                            await onRefreshCatalog();
                            onNotify(
                              bi(
                                `Environment "${selectedScene.appState.name}" queued for External App!`,
                                `Cenário "${selectedScene.appState.name}" enfileirado para o App Externo!`
                              )
                            );
                          } catch (err: any) {
                            onError(err?.message ?? String(err));
                          }
                        }}
                        title={bi(
                          "Queues this environment and edited tags for the External App to import",
                          "Enfileira este cenário e tags editadas para o App Externo importar"
                        )}
                      >
                        {bi("📤 Send to External App", "📤 Enviar p/ App Externo")}
                      </button>
                      <button
                        type="button"
                        className="small primary"
                        disabled={savingDir}
                        onClick={() => void handleSaveDirection()}
                      >
                        {savingDir
                          ? bi("Saving...", "Salvando...")
                          : bi("Save Art Direction", "Salvar Direção de Arte")}
                      </button>
                    </div>
                  </div>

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
                      <label>{bi("Cinematic LUT (.cube)", "LUT Cinematográfica (.cube)")}</label>
                      <select value={dirLutName} onChange={(e) => setDirLutName(e.target.value)}>
                        <option value="">
                          {project.defaultLutName
                            ? bi(
                                `Use project default (${project.defaultLutName})`,
                                `Usar padrão do projeto (${project.defaultLutName})`
                              )
                            : bi("No LUT", "Sem LUT")}
                        </option>
                        {lutOptions.map((item) => (
                          <option key={item.fileName} value={item.fileName}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <ProjectLoraPicker
                    value={dirLoras}
                    onChange={setDirLoras}
                    availableLoras={availableLoras}
                    loraCatalog={loraCatalog}
                    activeFamily={activeFamily}
                    title={bi("Architecture / Atmosphere LoRAs", "LoRAs de Arquitetura / Atmosfera")}
                  />

                  <ProjectTagEditor
                    title={bi(
                      "Environment Tag Editor (Preserved across Syncs)",
                      "Editor de Tags do Cenário (Preservado entre Syncs)"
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
                        key: "environmentTags",
                        label: bi("Environment", "Ambiente"),
                        appTags: selectedScene.appState.environmentTags ?? [],
                        overrideTags: dirTagOverrides.environmentTags ?? []
                      },
                      {
                        key: "lightingTags",
                        label: bi("Lighting", "Iluminação"),
                        appTags: selectedScene.appState.lightingTags ?? [],
                        overrideTags: dirTagOverrides.lightingTags ?? []
                      },
                      {
                        key: "negativeTags",
                        label: bi("Negative", "Negativo"),
                        appTags: [],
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
                      <label>{bi("Extra Positive Tags", "Tags Positivas Extras")}</label>
                      <textarea
                        rows={2}
                        value={dirExtraPos}
                        onChange={(e) => setDirExtraPos(e.target.value)}
                        placeholder={bi(
                          "e.g., wide angle, architectural detail",
                          "ex.: wide angle, architectural detail"
                        )}
                      />
                    </div>
                    <div className="field">
                      <label>{bi("Extra Negative Tags", "Tags Negativas Extras")}</label>
                      <textarea
                        rows={2}
                        value={dirExtraNeg}
                        onChange={(e) => setDirExtraNeg(e.target.value)}
                        placeholder={bi("e.g., text, watermark, blurry", "ex.: text, watermark, blurry")}
                      />
                    </div>
                  </div>

                  <div className="row-2">
                    <div className="field">
                      <label>{bi("Optional Fixed Seed", "Seed Fixa Opcional")}</label>
                      <input
                        type="number"
                        value={dirLockedSeed}
                        onChange={(e) => setDirLockedSeed(e.target.value)}
                        placeholder={bi("Empty = random", "Vazio = aleatória")}
                      />
                    </div>
                    <div className="field">
                      <label>{bi("Notes", "Notas")}</label>
                      <input
                        type="text"
                        value={dirNotes}
                        onChange={(e) => setDirNotes(e.target.value)}
                        placeholder={bi("Visual notes for the environment", "Notas visuais do cenário")}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {sceneSubTab === "stations" && (
              <div className="proj-matrix-wrap">
                <div className="proj-outfit-bar">
                  <span className="proj-sub-label">{bi("Stations:", "Estações:")}</span>
                  <div className="proj-outfit-pills">
                    {stationList.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className={`proj-pill-btn ${selectedStationId === st.id ? "active" : ""}`}
                        onClick={() => setSelectedStationId(st.id)}
                        title={st.tags.join(", ")}
                      >
                        {st.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="proj-pill-btn add"
                      onClick={() => setShowAddStation((v) => !v)}
                    >
                      {bi("+ Station", "+ Estação")}
                    </button>
                  </div>
                  <div style={{ display: "flex", gap: 6, marginLeft: "auto" }}>
                    {(() => {
                      const activeStation = stationList.find((s) => s.id === selectedStationId);
                      return activeStation ? (
                        <button
                          type="button"
                          className="small"
                          onClick={() => openStationTagEditor(activeStation)}
                          title={bi(
                            "Edit tags for the selected station (preserved across syncs)",
                            "Editar tags da estação selecionada (preservado entre syncs)"
                          )}
                        >
                          {bi("✎ Edit Station Tags", "✎ Editar Tags da Estação")}
                        </button>
                      ) : null;
                    })()}
                    <button
                      type="button"
                      className="small"
                      onClick={() => setShowAddState((v) => !v)}
                    >
                      {bi("+ State (Day/Night...)", "+ Estado (Dia/Noite...)")}
                    </button>
                  </div>
                </div>

                {showAddStation && (
                  <form className="proj-inline-row-form" onSubmit={(e) => void handleAddStation(e)}>
                    <input
                      type="text"
                      value={newStationName}
                      onChange={(e) => setNewStationName(e.target.value)}
                      placeholder={bi("Station name (e.g., Throne)", "Nome da estação (ex.: Trono)")}
                      required
                    />
                    <input
                      type="text"
                      value={newStationTags}
                      onChange={(e) => setNewStationTags(e.target.value)}
                      placeholder={bi(
                        "Station tags (e.g., ornate stone throne, velvet carpet)",
                        "Tags da estação (ex.: ornate stone throne, velvet carpet)"
                      )}
                    />
                    <button type="submit" className="small primary">
                      {bi("Save Station", "Salvar Estação")}
                    </button>
                    <button type="button" className="small" onClick={() => setShowAddStation(false)}>
                      {bi("Cancel", "Cancelar")}
                    </button>
                  </form>
                )}

                {showAddState && (
                  <form className="proj-inline-row-form" onSubmit={(e) => void handleAddSceneState(e)}>
                    <input
                      type="text"
                      value={newStateLabel}
                      onChange={(e) => setNewStateLabel(e.target.value)}
                      placeholder={bi(
                        "State (e.g., Night, Day, Storm)",
                        "Estado (ex.: Noite, Dia, Tempestade)"
                      )}
                      required
                    />
                    <input
                      type="text"
                      value={newStateTags}
                      onChange={(e) => setNewStateTags(e.target.value)}
                      placeholder={bi(
                        "Tags (e.g., moonlight, night sky, candles)",
                        "Tags (ex.: moonlight, night sky, candles)"
                      )}
                    />
                    <button type="submit" className="small primary">
                      {bi("Save State", "Salvar Estado")}
                    </button>
                    <button type="button" className="small" onClick={() => setShowAddState(false)}>
                      {bi("Cancel", "Cancelar")}
                    </button>
                  </form>
                )}

                <div className="proj-slot-grid scenes-grid">
                  {stateList.map((st) => {
                    const slotKey = buildSceneSlotKey("scenery", selectedStationId, st.id);
                    const slot: ProjectSlotRecord | undefined = selectedScene.slots[slotKey];
                    const variants = (slot?.variants || []).filter((v) => !v.rejected);
                    const officialIdx = slot?.officialVariantId
                      ? variants.findIndex((v) => v.variantId === slot.officialVariantId)
                      : -1;
                    const rawIdx = variantIndexBySlot[slotKey];
                    const currentIdx =
                      rawIdx !== undefined && rawIdx >= 0 && rawIdx < variants.length
                        ? rawIdx
                        : officialIdx >= 0
                          ? officialIdx
                          : 0;
                    const activeVariant = variants[currentIdx] ?? null;
                    const isOfficial = Boolean(
                      activeVariant && slot?.officialVariantId === activeVariant.variantId
                    );
                    const liveJob = activeJobBySlotKey.get(slotKey);
                    const isBusy = busySlotKey === slotKey || Boolean(liveJob);
                    const activeStationObj = stationList.find((s) => s.id === selectedStationId);
                    const activeStationName = activeStationObj?.name ?? selectedStationId;
                    const activeUrl = activeVariant
                      ? buildProjectFileUrl(
                          bridgePort,
                          project.id,
                          activeVariant.fileName,
                          activeVariant.createdAt
                        )
                      : "";
                    const stOv = selectedScene.studioDirection?.tagOverrides?.stateOverrides?.[st.id];
                    const resolvedStateTags = resolveTagsWithOverride(
                      st.tags,
                      stOv?.tags,
                      stOv?.mode,
                      stOv?.removedTags
                    );

                    const openSceneLightbox = () => {
                      if (variants.length === 0) return;
                      const lbItems: LightboxImageItem[] = variants.map((v) => {
                        const vUrl = buildProjectFileUrl(bridgePort, project.id, v.fileName, v.createdAt);
                        return {
                          url: vUrl,
                          filename: v.fileName,
                          title: `${selectedScene.appState.name} · ${activeStationName} · ${st.label}`,
                          seed: v.seed,
                          engine: v.engineUsed,
                          width: v.width,
                          height: v.height,
                          prompt: v.promptUsed,
                          isOfficial: slot?.officialVariantId === v.variantId,
                          isSprite: false,
                          canApprove: true,
                          onApprove: () => handleApproveSlot(slotKey, v.variantId),
                          onOpenInStudio: () =>
                            openSceneSlotRoundTrip({
                              slotKey,
                              stationId: selectedStationId,
                              stationName: activeStationName,
                              stateId: st.id,
                              stateLabel: st.label,
                              existingImageUrl: vUrl
                            })
                        };
                      });
                      setLightboxState({ items: lbItems, initialIndex: currentIdx });
                    };

                    return (
                      <div
                        key={slotKey}
                        className={`proj-slot-card landscape ${isOfficial ? "is-official" : ""}`}
                      >
                        <div className="proj-slot-card-head">
                          <div className="proj-slot-title-col">
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <strong className="proj-slot-title">{st.label}</strong>
                              <button
                                type="button"
                                className="small proj-icon-edit-btn"
                                onClick={() => openSceneStateTagEditor(st)}
                                title={bi(
                                  `Edit tags for state "${st.label}" (preserved across syncs)`,
                                  `Editar tags do estado "${st.label}" (preservado entre syncs)`
                                )}
                              >
                                ✎
                              </button>
                            </div>
                            <span className="proj-slot-tags" title={resolvedStateTags.join(", ")}>
                              {resolvedStateTags.length > 0
                                ? resolvedStateTags.join(", ")
                                : bi("Default atmosphere", "Atmosfera padrão")}
                            </span>
                          </div>
                          {isOfficial ? (
                            <span className="proj-status-badge official">{bi("★ Official", "★ Oficial")}</span>
                          ) : activeVariant ? (
                            <span className="proj-status-badge review">{bi("In review", "Em revisão")}</span>
                          ) : (
                            <span className="proj-status-badge empty">{bi("No image", "Sem imagem")}</span>
                          )}
                        </div>

                        <div
                          className="proj-slot-media landscape"
                          onDoubleClick={() => {
                            if (activeVariant) openSceneLightbox();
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
                              slotKey,
                              variantId: activeVariant.variantId,
                              stationId: selectedStationId,
                              stationName: activeStationName,
                              stateId: st.id,
                              stateLabel: st.label,
                              variants,
                              currentIdx
                            });
                          }}
                          title={
                            activeVariant
                              ? bi(
                                  "Double-click: Fullscreen · Right-click: Actions menu",
                                  "Duplo clique: Tela Cheia · Botão direito: Menu de ações"
                                )
                              : undefined
                          }
                        >
                          {activeVariant ? (
                            <img
                              src={activeUrl}
                              alt={`${selectedScene.appState.name} - ${st.label}`}
                              loading="lazy"
                              decoding="async"
                            />
                          ) : (
                            <div className="proj-slot-empty">
                              <span>{bi("No environment generated", "Nenhum cenário gerado")}</span>
                              <small>{slotKey}</small>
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

                        <div className="proj-slot-meta-row">
                          {variants.length > 0 && activeVariant ? (
                            <>
                              <div className="proj-variant-pager">
                                <button
                                  type="button"
                                  className="small"
                                  disabled={variants.length <= 1}
                                  onClick={() =>
                                    setVariantIndexBySlot((prev) => ({
                                      ...prev,
                                      [slotKey]: (currentIdx - 1 + variants.length) % variants.length
                                    }))
                                  }
                                >
                                  ◀
                                </button>
                                <span>
                                  {currentIdx + 1} / {variants.length}
                                </span>
                                <button
                                  type="button"
                                  className="small"
                                  disabled={variants.length <= 1}
                                  onClick={() =>
                                    setVariantIndexBySlot((prev) => ({
                                      ...prev,
                                      [slotKey]: (currentIdx + 1) % variants.length
                                    }))
                                  }
                                >
                                  ▶
                                </button>
                              </div>
                              <div className="proj-variant-info">
                                <span>Seed {activeVariant.seed}</span>
                                <span className="proj-engine-chip">{activeVariant.engineUsed}</span>
                              </div>
                            </>
                          ) : (
                            <span className="proj-muted-hint">{slotKey}</span>
                          )}
                        </div>

                        <div className="proj-slot-actions">
                          <button
                            type="button"
                            className="small primary"
                            disabled={isBusy}
                            onClick={() => void handleGenerateSceneSlot(selectedStationId, st.id)}
                          >
                            {liveJob
                              ? bi("Generating...", "Gerando...")
                              : activeVariant
                                ? bi("Regenerate", "Regerar")
                                : bi("Generate", "Gerar")}
                          </button>
                          {activeVariant && !isOfficial && (
                            <button
                              type="button"
                              className="small proj-btn-approve"
                              disabled={isBusy}
                              onClick={() => void handleApproveSlot(slotKey, activeVariant.variantId)}
                            >
                              {bi("★ Approve Official", "★ Aprovar Oficial")}
                            </button>
                          )}
                          {activeVariant && (
                            <button
                              type="button"
                              className="small proj-btn-reject"
                              disabled={isBusy}
                              onClick={() => void handleRejectSlot(slotKey, activeVariant.variantId)}
                            >
                              {bi("👎 Discard", "👎 Descartar")}
                            </button>
                          )}
                          <button
                            type="button"
                            className="small"
                            disabled={isBusy}
                            onClick={() =>
                              openSceneSlotRoundTrip({
                                slotKey,
                                stationId: selectedStationId,
                                stationName: activeStationName,
                                stateId: st.id,
                                stateLabel: st.label,
                                existingImageUrl: activeUrl || undefined
                              })
                            }
                            title={bi(
                              "Open in Full Studio linked to this Slot (Round-Trip)",
                              "Abrir no Estúdio Completo vinculado a este Slot (Round-Trip)"
                            )}
                          >
                            {bi("🎨 Studio", "🎨 Estúdio")}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {showImportModal && (
        <div className="modal-backdrop" onClick={() => setShowImportModal(false)}>
          <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{bi("Link Environment from Free Studio", "Vincular Cenário do Estúdio Livre")}</h3>
              <button type="button" className="small" onClick={() => setShowImportModal(false)}>
                ✕
              </button>
            </div>
            <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <p className="proj-muted-hint" style={{ margin: 0 }}>
                {bi(
                  "Imports environment tags from Free Studio into this project without modifying the original profile.",
                  "Importa as tags do cenário do Estúdio Livre para este projeto sem alterar a ficha original."
                )}
              </p>
              <div className="field">
                <label>{bi("Free Studio Environment", "Cenário do Estúdio Livre")}</label>
                <select value={importSceneId} onChange={(e) => setImportSceneId(e.target.value)}>
                  {studioScenes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.id})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" onClick={() => setShowImportModal(false)}>
                {bi("Cancel", "Cancelar")}
              </button>
              <button
                type="button"
                className="primary"
                disabled={importingScene || !importSceneId}
                onClick={() => void handleImportScene()}
              >
                {importingScene
                  ? bi("Linking...", "Vinculando...")
                  : bi("Link to Project", "Vincular ao Projeto")}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal: Editar Tags da Estação */}
      {selectedScene && editingStationTags && (
        <div className="modal-backdrop" onClick={() => setEditingStationTags(null)}>
          <div className="modal-card" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                {bi(
                  `Edit Station Tags — ${editingStationTags.name}`,
                  `Editar Tags da Estação — ${editingStationTags.name}`
                )}
              </h3>
              <button type="button" className="small" onClick={() => setEditingStationTags(null)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <ProjectTagEditor
                title={bi(
                  `Station "${editingStationTags.name}" (Split Ownership)`,
                  `Estação "${editingStationTags.name}" (Split Ownership)`
                )}
                mode={editSubMode}
                onChangeMode={setEditSubMode}
                removedTags={editSubRemoved}
                onToggleRemovedTag={(tag) => {
                  const key = normalizeTagKey(tag);
                  setEditSubRemoved((prev) =>
                    prev.some((t) => normalizeTagKey(t) === key)
                      ? prev.filter((t) => normalizeTagKey(t) !== key)
                      : [...prev, tag]
                  );
                }}
                fields={[
                  {
                    key: "tags",
                    label: bi("Station Tags", "Tags da Estação"),
                    appTags: editingStationTags.tags ?? [],
                    overrideTags: editSubTags
                  }
                ]}
                onChangeFieldTags={(_k, nextTags) => setEditSubTags(nextTags)}
                tagStatus={tagStatus}
                translatorProvider={translatorProvider}
                activeFamily={activeFamily}
                onNotify={onNotify}
                onError={onError}
              />
            </div>
            <div className="modal-footer">
              <button type="button" onClick={() => setEditingStationTags(null)}>
                {bi("Cancel", "Cancelar")}
              </button>
              <button
                type="button"
                className="primary"
                disabled={savingSubTags}
                onClick={() => void handleSaveStationTagOverride()}
              >
                {savingSubTags
                  ? bi("Saving...", "Salvando...")
                  : bi("Save Station Tags", "Salvar Tags da Estação")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Editar Tags do Estado do Cenário */}
      {selectedScene && editingStateTags && (
        <div className="modal-backdrop" onClick={() => setEditingStateTags(null)}>
          <div className="modal-card" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                {bi(
                  `Edit State Tags — ${editingStateTags.label}`,
                  `Editar Tags do Estado — ${editingStateTags.label}`
                )}
              </h3>
              <button type="button" className="small" onClick={() => setEditingStateTags(null)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <ProjectTagEditor
                title={bi(
                  `State "${editingStateTags.label}" (Split Ownership)`,
                  `Estado "${editingStateTags.label}" (Split Ownership)`
                )}
                mode={editSubMode}
                onChangeMode={setEditSubMode}
                removedTags={editSubRemoved}
                onToggleRemovedTag={(tag) => {
                  const key = normalizeTagKey(tag);
                  setEditSubRemoved((prev) =>
                    prev.some((t) => normalizeTagKey(t) === key)
                      ? prev.filter((t) => normalizeTagKey(t) !== key)
                      : [...prev, tag]
                  );
                }}
                fields={[
                  {
                    key: "tags",
                    label: bi("Atmosphere / State Tags", "Tags de Atmosfera / Estado"),
                    appTags: editingStateTags.tags ?? [],
                    overrideTags: editSubTags
                  }
                ]}
                onChangeFieldTags={(_k, nextTags) => setEditSubTags(nextTags)}
                tagStatus={tagStatus}
                translatorProvider={translatorProvider}
                activeFamily={activeFamily}
                onNotify={onNotify}
                onError={onError}
              />
            </div>
            <div className="modal-footer">
              <button type="button" onClick={() => setEditingStateTags(null)}>
                {bi("Cancel", "Cancelar")}
              </button>
              <button
                type="button"
                className="primary"
                disabled={savingSubTags}
                onClick={() => void handleSaveSceneStateTagOverride()}
              >
                {savingSubTags
                  ? bi("Saving...", "Salvando...")
                  : bi("Save State Tags", "Salvar Tags do Estado")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox em Tela Cheia */}
      {lightboxState && (
        <ImageLightboxModal
          items={lightboxState.items}
          initialIndex={lightboxState.initialIndex}
          onClose={() => setLightboxState(null)}
          onNotify={onNotify}
          onError={onError}
        />
      )}

      {/* Menu Customizado Botão Direito */}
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
            const lbItems: LightboxImageItem[] = contextMenu.variants.map((v) => ({
              url: buildProjectFileUrl(bridgePort, project.id, v.fileName, v.createdAt),
              filename: v.fileName,
              title: `${selectedScene?.appState.name ?? ""} · ${contextMenu.stationName} · ${contextMenu.stateLabel}`,
              seed: v.seed,
              engine: v.engineUsed,
              width: v.width,
              height: v.height,
              prompt: v.promptUsed,
              isOfficial: selectedScene?.slots[contextMenu.slotKey]?.officialVariantId === v.variantId,
              isSprite: false,
              canApprove: true,
              onApprove: () => handleApproveSlot(contextMenu.slotKey, v.variantId),
              onOpenInStudio: () =>
                openSceneSlotRoundTrip({
                  slotKey: contextMenu.slotKey,
                  stationId: contextMenu.stationId,
                  stationName: contextMenu.stationName,
                  stateId: contextMenu.stateId,
                  stateLabel: contextMenu.stateLabel,
                  existingImageUrl: buildProjectFileUrl(bridgePort, project.id, v.fileName, v.createdAt)
                })
            }));
            setLightboxState({ items: lbItems, initialIndex: contextMenu.currentIdx });
          }}
          onOpenInStudio={() =>
            openSceneSlotRoundTrip({
              slotKey: contextMenu.slotKey,
              stationId: contextMenu.stationId,
              stationName: contextMenu.stationName,
              stateId: contextMenu.stateId,
              stateLabel: contextMenu.stateLabel,
              existingImageUrl: contextMenu.url
            })
          }
          onSendToImg2Img={() =>
            openSceneSlotRoundTrip({
              slotKey: contextMenu.slotKey,
              stationId: contextMenu.stationId,
              stationName: contextMenu.stationName,
              stateId: contextMenu.stateId,
              stateLabel: contextMenu.stateLabel,
              existingImageUrl: contextMenu.url,
              openInImg2Img: true
            })
          }
          onApproveOfficial={
            !contextMenu.isOfficial
              ? () => handleApproveSlot(contextMenu.slotKey, contextMenu.variantId)
              : undefined
          }
          onDelete={() => handleRejectSlot(contextMenu.slotKey, contextMenu.variantId)}
          onNotify={onNotify}
          onError={onError}
        />
      )}
    </div>
  );
};
