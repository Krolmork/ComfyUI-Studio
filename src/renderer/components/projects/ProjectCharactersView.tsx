import React, { useEffect, useMemo, useState } from "react";
import {
  BridgeJobRecord,
  buildCharacterSlotKey,
  CharacterProfile,
  ConnectedProjectConfig,
  DeriveStateEngine,
  FaceRefMode,
  LoraCatalogFile,
  LoraEntry,
  LutCatalogItem,
  ModelFamily,
  normalizeTagKey,
  OnlineTranslatorProvider,
  ProjectCharacterOutfitAppState,
  ProjectCharacterRecord,
  ProjectCharacterStateAppState,
  ProjectCharacterStudioDirection,
  ProjectCharacterTagOverrides,
  ProjectFinishingConfig,
  ProjectSlotMode,
  ProjectSlotRecord,
  ProjectSlotVariant,
  ProjectTagOverrideMode,
  resolveTagsWithOverride,
  sanitizeProjectSlug,
  StyleProfile,
  TagEngineStatus,
  UpscalerCatalogItem
} from "../../../shared/types";
import { useI18n } from "../../i18n";
import { ImageContextMenu } from "../common/ImageContextMenu";
import { ImageLightboxModal, LightboxImageItem } from "../common/ImageLightboxModal";
import { DeriveStateModal } from "./DeriveStateModal";
import {
  buildProjectFaceRefUrl,
  buildProjectFileUrl,
  getShortFileName
} from "./projectAssetUrl";
import { ProjectFinishingControls } from "./ProjectFinishingControls";
import { ProjectLoraPicker } from "./ProjectLoraPicker";
import type { OpenProjectSlotPayload } from "./ProjectsWorkspace";
import { ProjectTagEditor } from "./ProjectTagEditor";

const RMBG_OPTIONS = ["RMBG-2.0", "BiRefNet-HR", "BEN2", "RMBG-1.4"];

interface ProjectCharactersViewProps {
  project: ConnectedProjectConfig;
  characters: ProjectCharacterRecord[];
  bridgePort: number;
  styles: StyleProfile[];
  studioCharacters: CharacterProfile[];
  availableLoras: string[];
  loraCatalog: LoraCatalogFile | null;
  availableSams: string[];
  availableUpscalers: string[];
  upscalersCatalog: UpscalerCatalogItem[];
  availableLuts: string[];
  lutsCatalog: LutCatalogItem[];
  tagStatus?: TagEngineStatus | null;
  jobs: BridgeJobRecord[];
  translatorProvider: OnlineTranslatorProvider;
  onRefreshCatalog: () => Promise<void>;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
  onOpenSlotInFreeStudio: (payload: OpenProjectSlotPayload) => void | Promise<void>;
}

function getCharacterThumbVariant(ch: ProjectCharacterRecord): ProjectSlotVariant | null {
  const slots = Object.values(ch.slots || {});
  // Prioriza retrato oficial, depois sprite oficial, depois qualquer oficial, depois primeira variante
  const priorityOrder = (s: ProjectSlotRecord) => {
    if (s.officialVariantId && s.mode === "portrait") return 1;
    if (s.officialVariantId && s.mode === "sprite") return 2;
    if (s.officialVariantId) return 3;
    if (s.mode === "portrait") return 4;
    if (s.mode === "sprite") return 5;
    return 6;
  };
  const sorted = [...slots].sort((a, b) => priorityOrder(a) - priorityOrder(b));
  for (const s of sorted) {
    if (s.officialVariantId) {
      const off = s.variants.find((v) => v.variantId === s.officialVariantId && !v.rejected);
      if (off) return off;
    }
    const first = s.variants.find((v) => !v.rejected);
    if (first) return first;
  }
  return null;
}

function countCharacterPending(ch: ProjectCharacterRecord): number {
  let count = 0;
  for (const slot of Object.values(ch.slots || {})) {
    if (slot.pendingReview) count += 1;
  }
  return count;
}

export const ProjectCharactersView: React.FC<ProjectCharactersViewProps> = ({
  project,
  characters,
  bridgePort,
  styles,
  studioCharacters,
  availableLoras,
  loraCatalog,
  availableSams,
  availableUpscalers,
  upscalersCatalog,
  availableLuts,
  lutsCatalog,
  tagStatus,
  jobs,
  translatorProvider,
  onRefreshCatalog,
  onNotify,
  onError,
  onOpenSlotInFreeStudio
}) => {
  const { lang, bi } = useI18n();
  const [search, setSearch] = useState("");
  const [selectedCharId, setSelectedCharId] = useState<string>(characters[0]?.id ?? "");
  const [charSubTab, setCharSubTab] = useState<"identity" | "matrix" | "extras">("matrix");

  // Modais leves para criar/importar personagem
  const [showNewCharForm, setShowNewCharForm] = useState(false);
  const [newCharName, setNewCharName] = useState("");
  const [newCharIdentity, setNewCharIdentity] = useState("");
  const [newCharFace, setNewCharFace] = useState("");
  const [newCharBody, setNewCharBody] = useState("");
  const [creatingChar, setCreatingChar] = useState(false);

  const [showImportModal, setShowImportModal] = useState(false);
  const [importCharId, setImportCharId] = useState("");
  const [importingChar, setImportingChar] = useState(false);

  // Estado editável de studioDirection
  const [dirStyleOverride, setDirStyleOverride] = useState("");
  const [dirFaceRef, setDirFaceRef] = useState("");
  const [dirFaceRefMode, setDirFaceRefMode] = useState<FaceRefMode>("sprite_safe");
  const [dirFaceRefWeight, setDirFaceRefWeight] = useState<number>(0.55);
  const [dirLoras, setDirLoras] = useState<LoraEntry[]>([]);
  const [dirExtraPos, setDirExtraPos] = useState("");
  const [dirExtraNeg, setDirExtraNeg] = useState("");
  const [dirLockedSeed, setDirLockedSeed] = useState("");
  const [dirPreferredRmbg, setDirPreferredRmbg] = useState("");
  const [dirFinishing, setDirFinishing] = useState<ProjectFinishingConfig>({});
  const [dirTagOverrides, setDirTagOverrides] = useState<ProjectCharacterTagOverrides>({
    mode: "merge"
  });
  const [dirNotes, setDirNotes] = useState("");
  const [savingDir, setSavingDir] = useState(false);

  // Lightbox + Menu de Contexto (Botão Direito)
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
    mode: ProjectSlotMode;
    outfitId: string;
    outfitName: string;
    stateId: string;
    stateLabel: string;
    expressionTags: string[];
    effectTags?: string[];
    allowDerive?: boolean;
    variants: ProjectSlotVariant[];
    currentIdx: number;
  } | null>(null);

  // Modais leves de edição de Tags (Roupa ou Estado)
  const [editingOutfitTags, setEditingOutfitTags] = useState<ProjectCharacterOutfitAppState | null>(null);
  const [editingStateTags, setEditingStateTags] = useState<ProjectCharacterStateAppState | null>(null);
  const [editSubMode, setEditSubMode] = useState<ProjectTagOverrideMode>("merge");
  const [editSubTags1, setEditSubTags1] = useState<string[]>([]);
  const [editSubTags2, setEditSubTags2] = useState<string[]>([]);
  const [editSubRemoved, setEditSubRemoved] = useState<string[]>([]);
  const [savingSubTags, setSavingSubTags] = useState(false);

  // Matriz Roupa x Estado
  const [slotMode, setSlotMode] = useState<ProjectSlotMode>("sprite");
  const [selectedOutfitId, setSelectedOutfitId] = useState("default");
  const [variantIndexBySlot, setVariantIndexBySlot] = useState<Record<string, number>>({});
  const [busySlotKey, setBusySlotKey] = useState<string | null>(null);

  // Formulários rápidos + Roupa e + Estado
  const [showAddOutfit, setShowAddOutfit] = useState(false);
  const [newOutfitName, setNewOutfitName] = useState("");
  const [newOutfitTags, setNewOutfitTags] = useState("");

  const [showAddState, setShowAddState] = useState(false);
  const [newStateLabel, setNewStateLabel] = useState("");
  const [newStateExprTags, setNewStateExprTags] = useState("");
  const [newStateEffectTags, setNewStateEffectTags] = useState("");

  // Modal de derivação de estado
  const [deriveTarget, setDeriveTarget] = useState<{
    outfitId: string;
    outfitName: string;
    stateId: string;
    stateLabel: string;
    expressionTags: string[];
    effectTags?: string[];
  } | null>(null);

  // Mantém seleção válida quando a lista muda
  useEffect(() => {
    if (characters.length === 0) {
      setSelectedCharId("");
      return;
    }
    if (!characters.some((c) => c.id === selectedCharId)) {
      setSelectedCharId(characters[0].id);
    }
  }, [characters, selectedCharId]);

  const selectedChar = useMemo(
    () => characters.find((c) => c.id === selectedCharId) ?? null,
    [characters, selectedCharId]
  );

  // Carrega direção de arte quando muda o personagem selecionado
  useEffect(() => {
    if (!selectedChar) return;
    const d = selectedChar.studioDirection || {};
    setDirStyleOverride(d.styleIdOverride ?? "");
    setDirFaceRef(d.faceRefImage ?? "");
    setDirFaceRefMode(d.faceRefMode ?? "sprite_safe");
    setDirFaceRefWeight(typeof d.faceRefWeight === "number" ? d.faceRefWeight : 0.55);
    setDirLoras(Array.isArray(d.loras) ? d.loras.map((l) => ({ ...l })) : []);
    setDirExtraPos(d.extraPositiveTags ?? "");
    setDirExtraNeg(d.extraNegativeTags ?? "");
    setDirLockedSeed(typeof d.lockedSeed === "number" && d.lockedSeed > 0 ? String(d.lockedSeed) : "");
    setDirPreferredRmbg(d.preferredRmbg ?? "");
    setDirFinishing(d.finishing ? { ...d.finishing } : {});
    setDirTagOverrides(
      d.tagOverrides
        ? {
            mode: d.tagOverrides.mode ?? "merge",
            identityTags: d.tagOverrides.identityTags ? [...d.tagOverrides.identityTags] : undefined,
            faceTags: d.tagOverrides.faceTags ? [...d.tagOverrides.faceTags] : undefined,
            defaultExpressionTags: d.tagOverrides.defaultExpressionTags
              ? [...d.tagOverrides.defaultExpressionTags]
              : undefined,
            bodyTags: d.tagOverrides.bodyTags ? [...d.tagOverrides.bodyTags] : undefined,
            negativeTags: d.tagOverrides.negativeTags ? [...d.tagOverrides.negativeTags] : undefined,
            removedTags: d.tagOverrides.removedTags ? [...d.tagOverrides.removedTags] : undefined,
            outfitOverrides: d.tagOverrides.outfitOverrides
              ? { ...d.tagOverrides.outfitOverrides }
              : undefined,
            stateOverrides: d.tagOverrides.stateOverrides
              ? { ...d.tagOverrides.stateOverrides }
              : undefined
          }
        : { mode: "merge" }
    );
    setDirNotes(d.notes ?? "");
  }, [selectedChar?.id, selectedChar?.studioDirection?.updatedAt]);

  const filteredCharacters = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return characters;
    return characters.filter(
      (c) =>
        c.appState.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        (c.appState.summary ?? "").toLowerCase().includes(q)
    );
  }, [characters, search]);

  const effectiveStyle = useMemo(() => {
    const targetId = dirStyleOverride || project.defaultStyleId;
    return styles.find((s) => s.id === targetId) ?? styles[0] ?? null;
  }, [dirStyleOverride, project.defaultStyleId, styles]);

  const activeFamily: ModelFamily = effectiveStyle?.family ?? "illustrious";

  // Lista normalizada de roupas (garantindo Padrão + todas de appState.outfits sem duplicar)
  const outfitList = useMemo<ProjectCharacterOutfitAppState[]>(() => {
    if (!selectedChar) return [];
    const seen = new Set<string>();
    const list: ProjectCharacterOutfitAppState[] = [];
    const raw = selectedChar.appState.outfits ?? [];
    const hasDefault = raw.some((o) => o.id === "default");
    if (!hasDefault) {
      list.push({ id: "default", name: bi("Default", "Padrão"), tags: [] });
      seen.add("default");
    }
    for (const o of raw) {
      if (!seen.has(o.id)) {
        seen.add(o.id);
        list.push(o);
      }
    }
    return list;
  }, [selectedChar, bi]);

  useEffect(() => {
    if (outfitList.length === 0) return;
    if (!outfitList.some((o) => o.id === selectedOutfitId)) {
      setSelectedOutfitId(outfitList[0].id);
    }
  }, [outfitList, selectedOutfitId]);

  const activeOutfit = useMemo(
    () => outfitList.find((o) => o.id === selectedOutfitId) ?? outfitList[0] ?? null,
    [outfitList, selectedOutfitId]
  );

  // Lista normalizada de estados (garantindo Normal + todos de appState.states sem duplicar)
  const stateList = useMemo<ProjectCharacterStateAppState[]>(() => {
    if (!selectedChar) return [];
    const seen = new Set<string>();
    const list: ProjectCharacterStateAppState[] = [];
    const raw = selectedChar.appState.states ?? [];
    const hasNormal = raw.some((s) => s.id === "normal");
    if (!hasNormal) {
      list.push({ id: "normal", label: "Normal", expressionTags: [] });
      seen.add("normal");
    }
    for (const st of raw) {
      if (!seen.has(st.id)) {
        seen.add(st.id);
        list.push(st);
      }
    }
    return list;
  }, [selectedChar]);

  // Verifica se o personagem possui ao menos 1 variante gerada (para habilitar "Derivar Estado")
  const hasAnyCharacterVariant = useMemo(() => {
    if (!selectedChar) return false;
    return Object.values(selectedChar.slots || {}).some((s) =>
      (s.variants || []).some((v) => !v.rejected)
    );
  }, [selectedChar]);

  // Mapa de jobs ativos por slotKey do personagem selecionado
  const activeJobBySlotKey = useMemo(() => {
    const map = new Map<string, BridgeJobRecord>();
    if (!selectedChar) return map;
    for (const job of jobs) {
      if (
        job.projectId === project.id &&
        job.entityId === selectedChar.id &&
        (job.status === "queued" || job.status === "running")
      ) {
        if (!map.has(job.slotKey)) {
          map.set(job.slotKey, job);
        }
      }
    }
    return map;
  }, [jobs, project.id, selectedChar]);

  // Todos os slots extras / registrados no personagem
  const allCharacterSlots = useMemo(() => {
    if (!selectedChar) return [];
    return Object.values(selectedChar.slots || {}).sort((a, b) =>
      (b.updatedAt || "").localeCompare(a.updatedAt || "")
    );
  }, [selectedChar]);

  const extraCharacterSlots = useMemo(() => {
    return allCharacterSlots.filter(
      (s) => s.mode === "stage_multi" || s.mode === "scenery" || s.mode === "scene_solo"
    );
  }, [allCharacterSlots]);

  const handleSaveDirection = async () => {
    if (!selectedChar) return;
    setSavingDir(true);
    try {
      const parsedSeed = Number(dirLockedSeed.trim());
      const patch: Partial<ProjectCharacterStudioDirection> = {
        styleIdOverride: dirStyleOverride.trim() || undefined,
        faceRefImage: dirFaceRef.trim() || undefined,
        faceRefMode: dirFaceRefMode,
        faceRefWeight: Number(dirFaceRefWeight.toFixed(2)),
        loras: dirLoras,
        extraPositiveTags: dirExtraPos.trim() || undefined,
        extraNegativeTags: dirExtraNeg.trim() || undefined,
        lockedSeed: Number.isFinite(parsedSeed) && parsedSeed > 0 ? Math.floor(parsedSeed) : undefined,
        preferredRmbg: dirPreferredRmbg.trim() || undefined,
        finishing: Object.keys(dirFinishing).length > 0 ? dirFinishing : undefined,
        tagOverrides: dirTagOverrides,
        notes: dirNotes.trim() || undefined
      };
      await window.studioAPI.projects.updateCharacterDirection(project.id, selectedChar.id, patch);
      await onRefreshCatalog();
      onNotify(
        bi(
          `Art direction for "${selectedChar.appState.name}" saved!`,
          `Direção de arte de "${selectedChar.appState.name}" salva!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setSavingDir(false);
    }
  };

  const openOutfitTagEditor = (outfit: ProjectCharacterOutfitAppState) => {
    const existing = selectedChar?.studioDirection?.tagOverrides?.outfitOverrides?.[outfit.id];
    setEditingOutfitTags(outfit);
    setEditSubMode(existing?.mode ?? "merge");
    setEditSubTags1(existing?.tags ? [...existing.tags] : []);
    setEditSubRemoved(existing?.removedTags ? [...existing.removedTags] : []);
  };

  const handleSaveOutfitTagOverride = async () => {
    if (!selectedChar || !editingOutfitTags) return;
    setSavingSubTags(true);
    try {
      const prevOv: ProjectCharacterTagOverrides = selectedChar.studioDirection?.tagOverrides ?? {
        mode: "merge"
      };
      const nextOv: ProjectCharacterTagOverrides = {
        ...prevOv,
        outfitOverrides: {
          ...(prevOv.outfitOverrides ?? {}),
          [editingOutfitTags.id]: {
            mode: editSubMode,
            tags: editSubTags1,
            removedTags: editSubRemoved
          }
        }
      };
      await window.studioAPI.projects.updateCharacterDirection(project.id, selectedChar.id, {
        tagOverrides: nextOv
      });
      await onRefreshCatalog();
      setEditingOutfitTags(null);
      onNotify(
        bi(
          `Tags for outfit "${editingOutfitTags.name}" saved (preserved across syncs)!`,
          `Tags da roupa "${editingOutfitTags.name}" salvas (preservadas entre syncs)!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setSavingSubTags(false);
    }
  };

  const openStateTagEditor = (st: ProjectCharacterStateAppState) => {
    const existing = selectedChar?.studioDirection?.tagOverrides?.stateOverrides?.[st.id];
    setEditingStateTags(st);
    setEditSubMode(existing?.mode ?? "merge");
    setEditSubTags1(existing?.expressionTags ? [...existing.expressionTags] : []);
    setEditSubTags2(existing?.effectTags ? [...existing.effectTags] : []);
    setEditSubRemoved(existing?.removedTags ? [...existing.removedTags] : []);
  };

  const handleSaveStateTagOverride = async () => {
    if (!selectedChar || !editingStateTags) return;
    setSavingSubTags(true);
    try {
      const prevOv: ProjectCharacterTagOverrides = selectedChar.studioDirection?.tagOverrides ?? {
        mode: "merge"
      };
      const nextOv: ProjectCharacterTagOverrides = {
        ...prevOv,
        stateOverrides: {
          ...(prevOv.stateOverrides ?? {}),
          [editingStateTags.id]: {
            mode: editSubMode,
            expressionTags: editSubTags1,
            effectTags: editSubTags2,
            removedTags: editSubRemoved
          }
        }
      };
      await window.studioAPI.projects.updateCharacterDirection(project.id, selectedChar.id, {
        tagOverrides: nextOv
      });
      await onRefreshCatalog();
      setEditingStateTags(null);
      onNotify(
        bi(
          `Tags for state "${editingStateTags.label}" saved (preserved across syncs)!`,
          `Tags do estado "${editingStateTags.label}" salvas (preservadas entre syncs)!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setSavingSubTags(false);
    }
  };

  const openSlotInStudioRoundTrip = (opts: {
    slotKey: string;
    mode: ProjectSlotMode;
    outfitId: string;
    outfitName: string;
    stateId: string;
    stateLabel: string;
    existingImageUrl?: string;
    openInImg2Img?: boolean;
  }) => {
    if (!selectedChar) return;
    void onOpenSlotInFreeStudio({
      target: {
        projectId: project.id,
        projectName: project.name,
        targetType: "character",
        entityId: selectedChar.id,
        entityName: selectedChar.appState.name,
        slotKey: opts.slotKey,
        mode: opts.mode,
        outfitId: opts.outfitId,
        outfitName: opts.outfitName,
        stateId: opts.stateId,
        stateLabel: opts.stateLabel
      },
      character: selectedChar,
      styleId: dirStyleOverride || project.defaultStyleId,
      existingImageUrl: opts.existingImageUrl,
      openInImg2Img: opts.openInImg2Img
    });
  };

  const handlePickFaceRef = async () => {
    if (!selectedChar) return;
    try {
      const picked = await window.studioAPI.projects.pickProjectFaceRef(project.id, selectedChar.id);
      if (!picked) return;
      setDirFaceRef(picked.relativePath);
      await window.studioAPI.projects.updateCharacterDirection(project.id, selectedChar.id, {
        faceRefImage: picked.relativePath
      });
      await onRefreshCatalog();
      onNotify(
        bi(
          "Master face saved to character art direction!",
          "Rosto mestre salvo na direção de arte do personagem!"
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  };

  const handleCreateCharacter = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newCharName.trim();
    if (!cleanName) return;
    setCreatingChar(true);
    try {
      const split = (s: string) =>
        s
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
      const created = await window.studioAPI.projects.upsertManualCharacter(project.id, {
        id: sanitizeProjectSlug(cleanName, `char_${Date.now().toString(36)}`),
        name: cleanName,
        identityTags: split(newCharIdentity),
        faceTags: split(newCharFace),
        bodyTags: split(newCharBody),
        outfits: [{ id: "default", name: bi("Default", "Padrão"), tags: [] }],
        states: [{ id: "normal", label: "Normal", expressionTags: [] }]
      });
      await onRefreshCatalog();
      setSelectedCharId(created.id);
      setNewCharName("");
      setNewCharIdentity("");
      setNewCharFace("");
      setNewCharBody("");
      setShowNewCharForm(false);
      onNotify(
        bi(
          `Character "${created.appState.name}" created in project!`,
          `Personagem "${created.appState.name}" criado no projeto!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setCreatingChar(false);
    }
  };

  const handleImportFromStudio = async () => {
    if (!importCharId) return;
    setImportingChar(true);
    try {
      const imported = (await window.studioAPI.projects.importStudioEntityToProject(
        project.id,
        "character",
        importCharId
      )) as ProjectCharacterRecord;
      await onRefreshCatalog();
      setSelectedCharId(imported.id);
      setShowImportModal(false);
      onNotify(
        bi(
          `Profile "${imported.appState.name}" linked from Free Studio!`,
          `Ficha "${imported.appState.name}" vinculada do Estúdio Livre!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setImportingChar(false);
    }
  };

  const handleAddOutfit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChar || !newOutfitName.trim()) return;
    try {
      const slug = sanitizeProjectSlug(newOutfitName, `outfit_${Date.now().toString(36)}`);
      await window.studioAPI.projects.upsertCharacterOutfit(project.id, selectedChar.id, {
        id: slug,
        name: newOutfitName.trim(),
        tags: newOutfitTags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      });
      await onRefreshCatalog();
      setSelectedOutfitId(slug);
      setNewOutfitName("");
      setNewOutfitTags("");
      setShowAddOutfit(false);
      onNotify(
        bi(`Outfit "${newOutfitName.trim()}" added!`, `Roupa "${newOutfitName.trim()}" adicionada!`)
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  };

  const handleAddState = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChar || !newStateLabel.trim()) return;
    try {
      const slug = sanitizeProjectSlug(newStateLabel, `state_${Date.now().toString(36)}`);
      await window.studioAPI.projects.upsertCharacterState(project.id, selectedChar.id, {
        id: slug,
        label: newStateLabel.trim(),
        expressionTags: newStateExprTags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        effectTags: newStateEffectTags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      });
      await onRefreshCatalog();
      setNewStateLabel("");
      setNewStateExprTags("");
      setNewStateEffectTags("");
      setShowAddState(false);
      onNotify(
        bi(`State "${newStateLabel.trim()}" added!`, `Estado "${newStateLabel.trim()}" adicionado!`)
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  };

  const handleGenerateSlot = async (
    mode: ProjectSlotMode,
    outfitId: string,
    stateId: string
  ) => {
    if (!selectedChar) return;
    const key = buildCharacterSlotKey(mode, outfitId, stateId);
    setBusySlotKey(key);
    try {
      await window.studioAPI.projects.requestGeneration(project.id, {
        targetType: "character",
        entityId: selectedChar.id,
        outfitId,
        stateId,
        mode,
        forceRegenerate: true
      });
      onNotify(
        bi(
          `Generation queued for ${selectedChar.appState.name} (${outfitId} · ${stateId}).`,
          `Geração enfileirada para ${selectedChar.appState.name} (${outfitId} · ${stateId}).`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setBusySlotKey(null);
    }
  };

  const handleApproveVariant = async (slotKey: string, variantId: string) => {
    if (!selectedChar) return;
    setBusySlotKey(slotKey);
    try {
      await window.studioAPI.projects.approveSlot(project.id, {
        targetType: "character",
        entityId: selectedChar.id,
        slotKey,
        variantId
      });
      await onRefreshCatalog();
      onNotify(
        bi(
          "Variant approved as ★ Official and 0ms mirror updated!",
          "Variante aprovada como ★ Oficial e espelho 0ms atualizado!"
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setBusySlotKey(null);
    }
  };

  const handleRejectVariant = async (slotKey: string, variantId: string) => {
    if (!selectedChar) return;
    setBusySlotKey(slotKey);
    try {
      await window.studioAPI.projects.rejectSlot(project.id, {
        targetType: "character",
        entityId: selectedChar.id,
        slotKey,
        variantId,
        deleteFile: true
      });
      setVariantIndexBySlot((prev) => ({ ...prev, [slotKey]: 0 }));
      await onRefreshCatalog();
      onNotify(
        bi(
          "Variant discarded and seed added to blocklist.",
          "Variante descartada e seed adicionada à lista de bloqueio."
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setBusySlotKey(null);
    }
  };

  const handleDeriveSubmit = async (payload: {
    baseVariantId: string;
    baseVariantFileName: string;
    deriveEngine: DeriveStateEngine;
    denoise: number;
    steps?: number;
    deriveInstruction: string;
  }) => {
    if (!selectedChar || !deriveTarget) return;
    await window.studioAPI.projects.requestGeneration(project.id, {
      targetType: "character",
      entityId: selectedChar.id,
      outfitId: deriveTarget.outfitId,
      stateId: deriveTarget.stateId,
      mode: "derive_state",
      baseVariantFileName: payload.baseVariantFileName,
      deriveEngine: payload.deriveEngine,
      deriveInstruction: payload.deriveInstruction,
      forceRegenerate: true,
      promptContext: {
        targetMode: slotMode,
        baseVariantId: payload.baseVariantId,
        baseVariantFileName: payload.baseVariantFileName,
        deriveEngine: payload.deriveEngine,
        deriveInstruction: payload.deriveInstruction,
        denoise: payload.denoise,
        steps: payload.steps
      }
    });
    onNotify(
      bi(
        `Derivation (${payload.deriveEngine === "qwen_edit" ? "Qwen Edit" : "IMG2IMG"}) queued for ${deriveTarget.stateLabel}!`,
        `Derivação (${payload.deriveEngine === "qwen_edit" ? "Qwen Edit" : "IMG2IMG"}) enfileirada para ${deriveTarget.stateLabel}!`
      )
    );
  };

  const renderSlotCard = (opts: {
    title: string;
    subtitle?: string;
    slotKey: string;
    mode: ProjectSlotMode;
    outfitId: string;
    outfitName: string;
    stateId: string;
    stateLabel: string;
    expressionTags: string[];
    effectTags?: string[];
    slot?: ProjectSlotRecord;
    allowDerive?: boolean;
  }) => {
    const variants = (opts.slot?.variants || []).filter((v) => !v.rejected);
    const officialIdx = opts.slot?.officialVariantId
      ? variants.findIndex((v) => v.variantId === opts.slot?.officialVariantId)
      : -1;
    const rawIdx = variantIndexBySlot[opts.slotKey];
    const currentIdx =
      rawIdx !== undefined && rawIdx >= 0 && rawIdx < variants.length
        ? rawIdx
        : officialIdx >= 0
          ? officialIdx
          : 0;
    const activeVariant = variants[currentIdx] ?? null;
    const isOfficial = Boolean(
      activeVariant && opts.slot?.officialVariantId === activeVariant.variantId
    );
    const liveJob = activeJobBySlotKey.get(opts.slotKey);
    const isBusy = busySlotKey === opts.slotKey || Boolean(liveJob);
    const isSprite = opts.mode === "sprite";

    const activeUrl = activeVariant
      ? buildProjectFileUrl(
          bridgePort,
          project.id,
          activeVariant.fileName,
          activeVariant.createdAt
        )
      : "";

    const openSlotLightbox = () => {
      if (variants.length === 0) return;
      const lbItems: LightboxImageItem[] = variants.map((v) => {
        const vUrl = buildProjectFileUrl(bridgePort, project.id, v.fileName, v.createdAt);
        const vIsOfficial = opts.slot?.officialVariantId === v.variantId;
        return {
          url: vUrl,
          filename: v.fileName,
          title: `${selectedChar?.appState.name ?? ""} · ${opts.outfitName} · ${opts.title}`,
          seed: v.seed,
          engine: v.engineUsed,
          width: v.width,
          height: v.height,
          prompt: v.promptUsed,
          isOfficial: vIsOfficial,
          isSprite,
          canApprove: true,
          onApprove: () => handleApproveVariant(opts.slotKey, v.variantId),
          onOpenInStudio: () =>
            openSlotInStudioRoundTrip({
              slotKey: opts.slotKey,
              mode: opts.mode,
              outfitId: opts.outfitId,
              outfitName: opts.outfitName,
              stateId: opts.stateId,
              stateLabel: opts.stateLabel,
              existingImageUrl: vUrl
            })
        };
      });
      setLightboxState({ items: lbItems, initialIndex: currentIdx });
    };

    const matchedStateObj = stateList.find((s) => s.id === opts.stateId);

    return (
      <div
        key={opts.slotKey}
        className={`proj-slot-card ${isOfficial ? "is-official" : ""} ${
          opts.slot?.pendingReview ? "is-pending" : ""
        }`}
      >
        <div className="proj-slot-card-head">
          <div className="proj-slot-title-col">
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <strong className="proj-slot-title">{opts.title}</strong>
              {matchedStateObj && (
                <button
                  type="button"
                  className="small proj-icon-edit-btn"
                  onClick={() => openStateTagEditor(matchedStateObj)}
                  title={bi(
                    `Edit tags for state "${opts.stateLabel}" (preserved across syncs)`,
                    `Editar tags do estado "${opts.stateLabel}" (preservado entre syncs)`
                  )}
                >
                  ✎
                </button>
              )}
            </div>
            {opts.subtitle && (
              <span className="proj-slot-tags" title={opts.subtitle}>
                {opts.subtitle}
              </span>
            )}
          </div>
          {isOfficial ? (
            <span className="proj-status-badge official">{bi("★ Official", "★ Oficial")}</span>
          ) : activeVariant ? (
            <span className="proj-status-badge review">{bi("In review", "Em revisão")}</span>
          ) : (
            <span className="proj-status-badge empty">
              {opts.slot?.pendingReview ? bi("Pending", "Pendente") : bi("No image", "Sem imagem")}
            </span>
          )}
        </div>

        <div
          className={`proj-slot-media ${isSprite ? "checkerboard" : ""}`}
          onDoubleClick={() => {
            if (activeVariant) openSlotLightbox();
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
              slotKey: opts.slotKey,
              variantId: activeVariant.variantId,
              mode: opts.mode,
              outfitId: opts.outfitId,
              outfitName: opts.outfitName,
              stateId: opts.stateId,
              stateLabel: opts.stateLabel,
              expressionTags: opts.expressionTags,
              effectTags: opts.effectTags,
              allowDerive: opts.allowDerive && hasAnyCharacterVariant,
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
              alt={`${selectedChar?.appState.name} - ${opts.title}`}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="proj-slot-empty">
              <span>{bi("No variant generated", "Nenhuma variante gerada")}</span>
              <small>{opts.slotKey}</small>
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
                      [opts.slotKey]: (currentIdx - 1 + variants.length) % variants.length
                    }))
                  }
                  title={bi("Previous variant", "Variante anterior")}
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
                      [opts.slotKey]: (currentIdx + 1) % variants.length
                    }))
                  }
                  title={bi("Next variant", "Próxima variante")}
                >
                  ▶
                </button>
              </div>
              <div
                className="proj-variant-info"
                title={bi(
                  `Seed: ${activeVariant.seed} · Style: ${activeVariant.styleId}`,
                  `Seed: ${activeVariant.seed} · Estilo: ${activeVariant.styleId}`
                )}
              >
                <span>Seed {activeVariant.seed}</span>
                <span className="proj-engine-chip">{activeVariant.engineUsed}</span>
                {activeVariant.derivedFromVariantId && (
                  <span
                    className="proj-derived-chip"
                    title={bi("Generated by state derivation", "Gerada por derivação de estado")}
                  >
                    {bi("Derived", "Derivada")}
                  </span>
                )}
              </div>
            </>
          ) : (
            <span className="proj-muted-hint">Slot: {opts.slotKey}</span>
          )}
        </div>

        <div className="proj-slot-actions">
          <button
            type="button"
            className="small primary"
            disabled={isBusy}
            onClick={() => void handleGenerateSlot(opts.mode, opts.outfitId, opts.stateId)}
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
              onClick={() => void handleApproveVariant(opts.slotKey, activeVariant.variantId)}
              title={bi(
                "Approve this variant as Official (updates 0ms Mirror and notifies WebSocket)",
                "Aprovar esta variante como Oficial (atualiza Espelho 0ms e notifica WebSocket)"
              )}
            >
              {bi("★ Approve", "★ Aprovar")}
            </button>
          )}

          {activeVariant && (
            <button
              type="button"
              className="small proj-btn-reject"
              disabled={isBusy}
              onClick={() => void handleRejectVariant(opts.slotKey, activeVariant.variantId)}
              title={bi(
                "Discard variant and block this seed",
                "Descartar variante e bloquear esta seed"
              )}
            >
              {bi("👎 Discard", "👎 Descartar")}
            </button>
          )}

          {opts.allowDerive && hasAnyCharacterVariant && (
            <button
              type="button"
              className="small accent-btn"
              disabled={isBusy}
              onClick={() =>
                setDeriveTarget({
                  outfitId: opts.outfitId,
                  outfitName: opts.outfitName,
                  stateId: opts.stateId,
                  stateLabel: opts.stateLabel,
                  expressionTags: opts.expressionTags,
                  effectTags: opts.effectTags
                })
              }
              title={bi(
                "Derive this state from an already generated/approved variant (IMG2IMG or Qwen Edit)",
                "Derivar este estado a partir de uma variante já gerada/aprovada (IMG2IMG ou Qwen Edit)"
              )}
            >
              {bi("✨ Derive", "✨ Derivar")}
            </button>
          )}
          <button
            type="button"
            className="small"
            disabled={isBusy}
            onClick={() =>
              openSlotInStudioRoundTrip({
                slotKey: opts.slotKey,
                mode: opts.mode,
                outfitId: opts.outfitId,
                outfitName: opts.outfitName,
                stateId: opts.stateId,
                stateLabel: opts.stateLabel,
                existingImageUrl: activeUrl || undefined
              })
            }
            title={bi(
              "Open in Full Studio linked to this Slot (Round-Trip: sends the finished image straight back to the slot)",
              "Abrir no Estúdio Completo vinculado a este Slot (Round-Trip: devolve imagem pronta direto para o slot)"
            )}
          >
            {bi("🎨 Studio", "🎨 Estúdio")}
          </button>
        </div>
      </div>
    );
  };

  const faceRefUrl = selectedChar
    ? buildProjectFaceRefUrl(
        bridgePort,
        project.id,
        dirFaceRef,
        selectedChar.studioDirection?.updatedAt
      )
    : null;

  return (
    <div className="proj-split-layout">
      {/* === COLUNA ESQUERDA: LISTA DE PERSONAGENS === */}
      <aside className="proj-entity-sidebar">
        <div className="proj-entity-sidebar-top">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={bi(
              `Search character (${characters.length})...`,
              `Buscar personagem (${characters.length})...`
            )}
          />
          <div className="proj-sidebar-btn-row">
            <button
              type="button"
              className="small primary"
              onClick={() => setShowNewCharForm((v) => !v)}
            >
              {bi("+ New", "+ Novo")}
            </button>
            <button
              type="button"
              className="small"
              onClick={() => {
                setImportCharId(studioCharacters[0]?.id ?? "");
                setShowImportModal(true);
              }}
              disabled={studioCharacters.length === 0}
              title={bi(
                "Creates or links a character from Free Studio profiles without modifying them",
                "Cria ou vincula um personagem a partir das fichas do Estúdio Livre sem alterá-las"
              )}
            >
              {bi("Link from Studio", "Vincular do Estúdio")}
            </button>
          </div>
        </div>

        {showNewCharForm && (
          <form className="proj-inline-create-box" onSubmit={(e) => void handleCreateCharacter(e)}>
            <strong style={{ fontSize: 12 }}>
              {bi("New Character in Project", "Novo Personagem no Projeto")}
            </strong>
            <input
              type="text"
              value={newCharName}
              onChange={(e) => setNewCharName(e.target.value)}
              placeholder={bi("Name (e.g., Jeanette Voerman)", "Nome (ex.: Jeanette Voerman)")}
              required
            />
            <input
              type="text"
              value={newCharIdentity}
              onChange={(e) => setNewCharIdentity(e.target.value)}
              placeholder={bi(
                "Identity tags (e.g., 1girl, blonde hair, twintails)",
                "Tags identidade (ex.: 1girl, blonde hair, twintails)"
              )}
            />
            <input
              type="text"
              value={newCharFace}
              onChange={(e) => setNewCharFace(e.target.value)}
              placeholder={bi("Face tags (e.g., blue eyes, smirk)", "Tags rosto (ex.: blue eyes, smirk)")}
            />
            <input
              type="text"
              value={newCharBody}
              onChange={(e) => setNewCharBody(e.target.value)}
              placeholder={bi("Body tags (e.g., slim, pale skin)", "Tags corpo (ex.: slim, pale skin)")}
            />
            <div className="proj-inline-actions">
              <button type="button" className="small" onClick={() => setShowNewCharForm(false)}>
                {bi("Cancel", "Cancelar")}
              </button>
              <button type="submit" className="small primary" disabled={creatingChar}>
                {creatingChar ? bi("Creating...", "Criando...") : bi("Create", "Criar")}
              </button>
            </div>
          </form>
        )}

        <div className="proj-entity-list">
          {filteredCharacters.length === 0 ? (
            <div className="proj-empty-list">
              {characters.length === 0
                ? bi(
                    "No characters yet. Sync your app via Bridge API or click '+ New' / 'Link from Studio'.",
                    "Nenhum personagem ainda. Sincronize seu app via Bridge API ou clique em '+ Novo' / 'Vincular do Estúdio'."
                  )
                : bi("No character matches the search.", "Nenhum personagem corresponde à busca.")}
            </div>
          ) : (
            filteredCharacters.map((ch) => {
              const thumb = getCharacterThumbVariant(ch);
              const pending = countCharacterPending(ch);
              const active = ch.id === selectedCharId;
              return (
                <button
                  key={ch.id}
                  type="button"
                  className={`proj-entity-item ${active ? "active" : ""}`}
                  onClick={() => setSelectedCharId(ch.id)}
                >
                  <div className="proj-entity-thumb">
                    {thumb ? (
                      <img
                        src={buildProjectFileUrl(bridgePort, project.id, thumb.fileName, thumb.createdAt)}
                        alt={ch.appState.name}
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <span>{ch.appState.name.slice(0, 2).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="proj-entity-meta">
                    <div className="proj-entity-name" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span>{ch.appState.name}</span>
                      {ch.isNew && <span className="proj-new-badge">{bi("New", "Novo")}</span>}
                    </div>
                    <div className="proj-entity-sub">
                      {Math.max(1, ch.appState.outfits.length)} {bi("outfit(s)", "roupa(s)")} ·{" "}
                      {Math.max(1, ch.appState.states.length)} {bi("state(s)", "estado(s)")}
                    </div>
                  </div>
                  {pending > 0 && (
                    <span
                      className="proj-pending-pill"
                      title={bi(
                        `${pending} slot(s) awaiting review`,
                        `${pending} slot(s) aguardando revisão`
                      )}
                    >
                      {pending}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* === ÁREA PRINCIPAL DO PERSONAGEM SELECIONADO === */}
      <section className="proj-entity-main">
        {!selectedChar ? (
          <div className="proj-empty-canvas">
            <h3>{bi("Select or create a character", "Selecione ou crie um personagem")}</h3>
            <p>
              {bi(
                "All characters, outfits, and states in this project stay isolated in ",
                "Todos os personagens, roupas e estados deste projeto ficam isolados em "
              )}
              <code>runtime/data/projects/{project.id}/</code>
              {bi(" without mixing with Free Studio.", " sem misturar com o Estúdio Livre.")}
            </p>
          </div>
        ) : (
          <>
            <div className="proj-entity-header">
              <div>
                <h2 className="proj-entity-title">{selectedChar.appState.name}</h2>
                <div className="proj-muted-hint">
                  ID: <code>{selectedChar.id}</code>
                  {selectedChar.linkedStudioCharacterId && (
                    <>
                      {" · "}
                      {bi("Linked to Studio:", "Vinculado ao Estúdio:")}{" "}
                      <code>{selectedChar.linkedStudioCharacterId}</code>
                    </>
                  )}
                </div>
              </div>

              <div className="mode-segmented" role="tablist">
                <button
                  type="button"
                  className={`mode-seg-btn ${charSubTab === "identity" ? "active" : ""}`}
                  onClick={() => setCharSubTab("identity")}
                >
                  {bi("Identity & Art", "Identidade & Arte")}
                </button>
                <button
                  type="button"
                  className={`mode-seg-btn ${charSubTab === "matrix" ? "active" : ""}`}
                  onClick={() => setCharSubTab("matrix")}
                >
                  {bi("Outfits & States", "Roupas & Estados")}
                </button>
                <button
                  type="button"
                  className={`mode-seg-btn ${charSubTab === "extras" ? "active" : ""}`}
                  onClick={() => setCharSubTab("extras")}
                >
                  {bi(`Scenes & Slots (${allCharacterSlots.length})`, `Cenas & Slots (${allCharacterSlots.length})`)}
                </button>
              </div>
            </div>

            {/* === SUB-ABA 1: IDENTIDADE & ARTE (SPLIT OWNERSHIP VISÍVEL) === */}
            {charSubTab === "identity" && (
              <div className="proj-identity-grid">
                {/* Bloco Read-only do App */}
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

                  {selectedChar.appState.summary && (
                    <div className="proj-app-summary">{selectedChar.appState.summary}</div>
                  )}

                  <div className="proj-tag-group">
                    <label>{bi("Identity", "Identidade")}</label>
                    <div className="chips">
                      {selectedChar.appState.identityTags.length > 0 ? (
                        selectedChar.appState.identityTags.map((t, i) => (
                          <span key={`id_${i}`} className="chip">{t}</span>
                        ))
                      ) : (
                        <span className="proj-muted-hint">{bi("No identity tags", "Nenhuma tag de identidade")}</span>
                      )}
                    </div>
                  </div>

                  <div className="proj-tag-group">
                    <label>{bi("Face", "Rosto")}</label>
                    <div className="chips">
                      {selectedChar.appState.faceTags.length > 0 ? (
                        selectedChar.appState.faceTags.map((t, i) => (
                          <span key={`face_${i}`} className="chip">{t}</span>
                        ))
                      ) : (
                        <span className="proj-muted-hint">{bi("No face tags", "Nenhuma tag de rosto")}</span>
                      )}
                    </div>
                  </div>

                  {selectedChar.appState.defaultExpressionTags &&
                    selectedChar.appState.defaultExpressionTags.length > 0 && (
                      <div className="proj-tag-group">
                        <label>
                          {bi(
                            "Default Expression (used in Normal state; replaced in other states)",
                            "Expressão Padrão (usada no estado Normal; substituída em outros estados)"
                          )}
                        </label>
                        <div className="chips">
                          {selectedChar.appState.defaultExpressionTags.map((t, i) => (
                            <span key={`defexpr_${i}`} className="chip">{t}</span>
                          ))}
                        </div>
                      </div>
                    )}

                  <div className="proj-tag-group">
                    <label>{bi("Body", "Corpo")}</label>
                    <div className="chips">
                      {selectedChar.appState.bodyTags.length > 0 ? (
                        selectedChar.appState.bodyTags.map((t, i) => (
                          <span key={`body_${i}`} className="chip">{t}</span>
                        ))
                      ) : (
                        <span className="proj-muted-hint">{bi("No body tags", "Nenhuma tag de corpo")}</span>
                      )}
                    </div>
                  </div>

                  {selectedChar.appState.negativeTags && selectedChar.appState.negativeTags.length > 0 && (
                    <div className="proj-tag-group">
                      <label>{bi("App Negative", "Negativo do App")}</label>
                      <div className="chips">
                        {selectedChar.appState.negativeTags.map((t, i) => (
                          <span key={`neg_${i}`} className="chip">{t}</span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="row-2">
                    <div className="proj-tag-group">
                      <label>{bi(`Outfits (${outfitList.length})`, `Roupas (${outfitList.length})`)}</label>
                      <div className="chips">
                        {outfitList.map((o) => (
                          <span key={o.id} className="chip" title={o.tags.join(", ")}>
                            {o.name}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="proj-tag-group">
                      <label>{bi(`States (${stateList.length})`, `Estados (${stateList.length})`)}</label>
                      <div className="chips">
                        {stateList.map((st) => (
                          <span key={st.id} className="chip" title={st.expressionTags.join(", ")}>
                            {st.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="proj-muted-hint">
                    {bi("Last sync:", "Último sync:")}{" "}
                    {new Date(selectedChar.appState.syncedAt).toLocaleString(lang)}
                  </div>
                </div>

                {/* Bloco Editável do Studio */}
                <div className="section-card proj-ownership-card studio-owned">
                  <div className="section-header">
                    <span className="section-title">
                      {bi("Studio Art Direction (studioDirection)", "Direção de Arte do Studio (studioDirection)")}
                    </span>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="small"
                        onClick={async () => {
                          try {
                            await window.studioAPI.projects.queueExportToApp(
                              project.id,
                              "character",
                              selectedChar.id,
                              "upsert",
                              {
                                id: selectedChar.id,
                                name: selectedChar.appState.name,
                                identityTags: resolveTagsWithOverride(
                                  selectedChar.appState.identityTags,
                                  dirTagOverrides.identityTags,
                                  dirTagOverrides.mode,
                                  dirTagOverrides.removedTags
                                ),
                                faceTags: resolveTagsWithOverride(
                                  selectedChar.appState.faceTags,
                                  dirTagOverrides.faceTags,
                                  dirTagOverrides.mode,
                                  dirTagOverrides.removedTags
                                ),
                                bodyTags: resolveTagsWithOverride(
                                  selectedChar.appState.bodyTags,
                                  dirTagOverrides.bodyTags,
                                  dirTagOverrides.mode,
                                  dirTagOverrides.removedTags
                                ),
                                negativeTags: resolveTagsWithOverride(
                                  selectedChar.appState.negativeTags,
                                  dirTagOverrides.negativeTags,
                                  dirTagOverrides.mode,
                                  dirTagOverrides.removedTags
                                ),
                                outfits: selectedChar.appState.outfits,
                                states: selectedChar.appState.states
                              }
                            );
                            await onRefreshCatalog();
                            onNotify(
                              bi(
                                `"${selectedChar.appState.name}" queued for External App!`,
                                `"${selectedChar.appState.name}" enfileirado para o App Externo!`
                              )
                            );
                          } catch (err: any) {
                            onError(err?.message ?? String(err));
                          }
                        }}
                        title={bi(
                          "Queues this character (with Studio-edited tags) for the External App to import",
                          "Enfileira este personagem (com tags editadas no Studio) para o App Externo importar"
                        )}
                      >
                        {bi("📤 Send to External App", "📤 Enviar p/ App Externo")}
                      </button>
                      <button
                        type="button"
                        className="small accent-btn"
                        onClick={() => {
                          const outfitId = activeOutfit?.id || "default";
                          const outfitName = activeOutfit?.name || bi("Default", "Padrão");
                          const slotKey = buildCharacterSlotKey("sprite", outfitId, "normal");
                          openSlotInStudioRoundTrip({
                            slotKey,
                            mode: "sprite",
                            outfitId,
                            outfitName,
                            stateId: "normal",
                            stateLabel: "Normal"
                          });
                        }}
                        title={bi(
                          "Loads style, tags, LoRAs, and master face for this character into Full Studio (linked to the slot)",
                          "Carrega estilo, tags, LoRAs e rosto mestre deste personagem no Estúdio Completo (vinculado ao slot)"
                        )}
                      >
                        {bi("Open in Full Studio", "Abrir no Estúdio Completo")}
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
                      <label>{bi("Background Remover (Sprites)", "Removedor de Fundo (Sprites)")}</label>
                      <select
                        value={dirPreferredRmbg}
                        onChange={(e) => setDirPreferredRmbg(e.target.value)}
                      >
                        <option value="">
                          {bi(
                            `Use project default (${project.defaultRmbgModel || "RMBG-2.0"})`,
                            `Usar padrão do projeto (${project.defaultRmbgModel || "RMBG-2.0"})`
                          )}
                        </option>
                        {RMBG_OPTIONS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Rosto Mestre */}
                  <div className="field">
                    <label>
                      {bi(
                        "Master Face (IP-Adapter FaceID / Visual Reference)",
                        "Rosto Mestre (IP-Adapter FaceID / Referência Visual)"
                      )}
                    </label>
                    <div className="proj-faceref-row">
                      <div className="proj-faceref-thumb">
                        {faceRefUrl ? (
                          <img
                            src={faceRefUrl}
                            alt={bi("Master face", "Rosto mestre")}
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          <span>{bi("No photo", "Sem foto")}</span>
                        )}
                      </div>
                      <div className="proj-faceref-controls">
                        <div className="proj-muted-hint" title={dirFaceRef}>
                          {dirFaceRef
                            ? getShortFileName(dirFaceRef)
                            : bi("No master face set", "Nenhum rosto mestre definido")}
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="small primary"
                            onClick={() => void handlePickFaceRef()}
                          >
                            {bi("Choose File", "Escolher Arquivo")}
                          </button>
                          {dirFaceRef && (
                            <button
                              type="button"
                              className="small"
                              onClick={() => setDirFaceRef("")}
                            >
                              {bi("Clear", "Limpar")}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="row-2" style={{ marginTop: 8 }}>
                      <div className="field">
                        <label>{bi("Face Reference Mode", "Modo da Referência Facial")}</label>
                        <select
                          value={dirFaceRefMode}
                          onChange={(e) => {
                            const nextMode = e.target.value as FaceRefMode;
                            setDirFaceRefMode(nextMode);
                            if (nextMode === "sprite_safe") setDirFaceRefWeight(0.55);
                            else if (nextMode === "face_detailer_only") setDirFaceRefWeight(0.68);
                            else setDirFaceRefWeight(0.65);
                          }}
                        >
                          <option value="sprite_safe">
                            {bi(
                              "Sprite Safe (Anti-Zoom — Recommended)",
                              "Sprite Seguro (Anti-Zoom — Recomendado)"
                            )}
                          </option>
                          <option value="face_detailer_only">
                            {bi(
                              "Face Only (Surgical FaceDetailer)",
                              "Apenas no Rosto (FaceDetailer Cirúrgico)"
                            )}
                          </option>
                          <option value="full_linear">
                            {bi("Full (Portrait / Style)", "Completo (Retrato / Estilo)")}
                          </option>
                        </select>
                      </div>
                      <div className="field">
                        <label>
                          {bi(
                            `Reference Strength (${dirFaceRefWeight.toFixed(2)})`,
                            `Força da Referência (${dirFaceRefWeight.toFixed(2)})`
                          )}
                        </label>
                        <input
                          type="range"
                          min={0.2}
                          max={1.0}
                          step={0.05}
                          value={dirFaceRefWeight}
                          onChange={(e) => setDirFaceRefWeight(Number(e.target.value))}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Editor Completo de Tags (Split Ownership: preservado entre syncs) */}
                  <ProjectTagEditor
                    title={bi(
                      "Character Tag Editor (Preserved across Syncs)",
                      "Editor de Tags do Personagem (Preservado entre Syncs)"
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
                        key: "identityTags",
                        label: bi("Identity", "Identidade"),
                        appTags: selectedChar.appState.identityTags ?? [],
                        overrideTags: dirTagOverrides.identityTags ?? []
                      },
                      {
                        key: "faceTags",
                        label: bi("Face", "Rosto"),
                        appTags: selectedChar.appState.faceTags ?? [],
                        overrideTags: dirTagOverrides.faceTags ?? []
                      },
                      ...((selectedChar.appState.defaultExpressionTags?.length ||
                        dirTagOverrides.defaultExpressionTags?.length)
                        ? [
                            {
                              key: "defaultExpressionTags",
                              label: bi("Default Expression", "Expressão Padrão"),
                              appTags: selectedChar.appState.defaultExpressionTags ?? [],
                              overrideTags: dirTagOverrides.defaultExpressionTags ?? []
                            }
                          ]
                        : []),
                      {
                        key: "bodyTags",
                        label: bi("Body", "Corpo"),
                        appTags: selectedChar.appState.bodyTags ?? [],
                        overrideTags: dirTagOverrides.bodyTags ?? []
                      },
                      {
                        key: "negativeTags",
                        label: bi("Negative", "Negativo"),
                        appTags: selectedChar.appState.negativeTags ?? [],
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

                  {/* Acabamento Override (Detailers / Upscaler / LUT) */}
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

                  {/* LoRAs do Personagem */}
                  <ProjectLoraPicker
                    value={dirLoras}
                    onChange={setDirLoras}
                    availableLoras={availableLoras}
                    loraCatalog={loraCatalog}
                    activeFamily={activeFamily}
                    title={bi("Character LoRAs", "LoRAs do Personagem")}
                  />

                  <div className="row-2">
                    <div className="field">
                      <label>{bi("Extra Positive Tags (Art Direction)", "Tags Positivas Extras (Direção de Arte)")}</label>
                      <textarea
                        rows={2}
                        value={dirExtraPos}
                        onChange={(e) => setDirExtraPos(e.target.value)}
                        placeholder={bi(
                          "e.g., gothic painterly lighting, sharp focus",
                          "ex.: gothic painterly lighting, sharp focus"
                        )}
                      />
                    </div>
                    <div className="field">
                      <label>{bi("Extra Negative Tags", "Tags Negativas Extras")}</label>
                      <textarea
                        rows={2}
                        value={dirExtraNeg}
                        onChange={(e) => setDirExtraNeg(e.target.value)}
                        placeholder={bi("e.g., modern clothes, watermark", "ex.: modern clothes, watermark")}
                      />
                    </div>
                  </div>

                  <div className="row-2">
                    <div className="field">
                      <label>{bi("Optional Fixed Seed (empty = random)", "Seed Fixa Opcional (vazio = aleatória)")}</label>
                      <input
                        type="number"
                        value={dirLockedSeed}
                        onChange={(e) => setDirLockedSeed(e.target.value)}
                        placeholder={bi("e.g., 777123", "Ex.: 777123")}
                      />
                    </div>
                    <div className="field">
                      <label>{bi("Direction Notes", "Notas de Direção")}</label>
                      <input
                        type="text"
                        value={dirNotes}
                        onChange={(e) => setDirNotes(e.target.value)}
                        placeholder={bi(
                          "Visual notes preserved across syncs",
                          "Observações visuais preservadas entre syncs"
                        )}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* === SUB-ABA 2: MATRIZ INTERATIVA ROUPAS × ESTADOS === */}
            {charSubTab === "matrix" && (
              <div className="proj-matrix-wrap">
                <div className="proj-matrix-toolbar">
                  <div className="mode-segmented" role="tablist" aria-label={bi("Slot mode", "Modo de slot")}>
                    <button
                      type="button"
                      className={`mode-seg-btn ${slotMode === "sprite" ? "active" : ""}`}
                      onClick={() => setSlotMode("sprite")}
                    >
                      Sprite (PNG RGBA)
                    </button>
                    <button
                      type="button"
                      className={`mode-seg-btn ${slotMode === "portrait" ? "active" : ""}`}
                      onClick={() => setSlotMode("portrait")}
                    >
                      {bi("Portrait", "Retrato")}
                    </button>
                    <button
                      type="button"
                      className={`mode-seg-btn ${slotMode === "scene_solo" ? "active" : ""}`}
                      onClick={() => setSlotMode("scene_solo")}
                    >
                      {bi("Solo Scene", "Cena Solo")}
                    </button>
                  </div>

                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <button
                      type="button"
                      className="small"
                      onClick={() => setShowAddState((v) => !v)}
                    >
                      {bi("+ State", "+ Estado")}
                    </button>
                  </div>
                </div>

                {/* Pílulas horizontais de Roupas */}
                <div className="proj-outfit-bar">
                  <span className="proj-sub-label">{bi("Outfits:", "Roupas:")}</span>
                  <div className="proj-outfit-pills">
                    {outfitList.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        className={`proj-pill-btn ${activeOutfit?.id === o.id ? "active" : ""}`}
                        onClick={() => setSelectedOutfitId(o.id)}
                        title={o.tags.length > 0 ? o.tags.join(", ") : o.name}
                      >
                        {o.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="proj-pill-btn add"
                      onClick={() => setShowAddOutfit((v) => !v)}
                    >
                      {bi("+ Outfit", "+ Roupa")}
                    </button>
                  </div>
                </div>

                {activeOutfit && (
                  <div className="proj-active-outfit-tags" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <span>
                      <strong>
                        {bi(
                          `Tags for outfit "${activeOutfit.name}":`,
                          `Tags da roupa "${activeOutfit.name}":`
                        )}
                      </strong>{" "}
                      {(() => {
                        const ov = selectedChar.studioDirection?.tagOverrides?.outfitOverrides?.[activeOutfit.id];
                        const resolved = resolveTagsWithOverride(
                          activeOutfit.tags,
                          ov?.tags,
                          ov?.mode,
                          ov?.removedTags
                        );
                        return resolved.length > 0 ? (
                          resolved.join(", ")
                        ) : (
                          <em>{bi("(no tags)", "(sem tags)")}</em>
                        );
                      })()}
                    </span>
                    <button
                      type="button"
                      className="small"
                      onClick={() => openOutfitTagEditor(activeOutfit)}
                      title={bi(
                        "Edit tags for this outfit with Danbooru autocomplete (preserved across syncs)",
                        "Editar tags desta roupa com autocomplete Danbooru (preservado entre syncs)"
                      )}
                    >
                      {bi("✎ Edit Outfit Tags", "✎ Editar Tags da Roupa")}
                    </button>
                  </div>
                )}

                {showAddOutfit && (
                  <form className="proj-inline-row-form" onSubmit={(e) => void handleAddOutfit(e)}>
                    <input
                      type="text"
                      value={newOutfitName}
                      onChange={(e) => setNewOutfitName(e.target.value)}
                      placeholder={bi("Outfit name (e.g., Ruby Court)", "Nome da roupa (ex.: Corte Rubi)")}
                      required
                    />
                    <input
                      type="text"
                      value={newOutfitTags}
                      onChange={(e) => setNewOutfitTags(e.target.value)}
                      placeholder={bi(
                        "Comma-separated tags (e.g., red velvet dress, choker)",
                        "Tags separadas por vírgula (ex.: red velvet dress, choker)"
                      )}
                    />
                    <button type="submit" className="small primary">
                      {bi("Save Outfit", "Salvar Roupa")}
                    </button>
                    <button type="button" className="small" onClick={() => setShowAddOutfit(false)}>
                      {bi("Cancel", "Cancelar")}
                    </button>
                  </form>
                )}

                {showAddState && (
                  <form className="proj-inline-row-form" onSubmit={(e) => void handleAddState(e)}>
                    <input
                      type="text"
                      value={newStateLabel}
                      onChange={(e) => setNewStateLabel(e.target.value)}
                      placeholder={bi("State name (e.g., Hungry)", "Nome do estado (ex.: Faminto)")}
                      required
                    />
                    <input
                      type="text"
                      value={newStateExprTags}
                      onChange={(e) => setNewStateExprTags(e.target.value)}
                      placeholder={bi(
                        "Expression tags (e.g., fangs, hungry eyes)",
                        "Tags expressão (ex.: fangs, hungry eyes)"
                      )}
                    />
                    <input
                      type="text"
                      value={newStateEffectTags}
                      onChange={(e) => setNewStateEffectTags(e.target.value)}
                      placeholder={bi(
                        "Optional effect tags (e.g., blood drop on lip)",
                        "Tags efeito opcional (ex.: blood drop on lip)"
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

                {/* Grade Responsiva de Cartões por Estado */}
                <div className="proj-slot-grid">
                  {activeOutfit &&
                    stateList.map((st) => {
                      const slotKey = buildCharacterSlotKey(slotMode, activeOutfit.id, st.id);
                      const slot = selectedChar.slots[slotKey];
                      const tagSummary = [
                        ...(st.expressionTags ?? []),
                        ...(st.effectTags ?? [])
                      ]
                        .filter(Boolean)
                        .join(", ");
                      return renderSlotCard({
                        title: st.label,
                        subtitle: tagSummary || bi("Default expression", "Expressão padrão"),
                        slotKey,
                        mode: slotMode,
                        outfitId: activeOutfit.id,
                        outfitName: activeOutfit.name,
                        stateId: st.id,
                        stateLabel: st.label,
                        expressionTags: st.expressionTags ?? [],
                        effectTags: st.effectTags,
                        slot,
                        allowDerive: true
                      });
                    })}
                </div>
              </div>
            )}

            {/* === SUB-ABA 3: CENAS & SLOTS EXTRAS === */}
            {charSubTab === "extras" && (
              <div className="proj-matrix-wrap">
                <div className="proj-muted-hint">
                  {bi(
                    `All slots registered on this character (${allCharacterSlots.length} total${
                      extraCharacterSlots.length > 0
                        ? `, including ${extraCharacterSlots.length} from extra scenes/modes`
                        : ""
                    }).`,
                    `Todos os slots registrados neste personagem (${allCharacterSlots.length} no total${
                      extraCharacterSlots.length > 0
                        ? `, sendo ${extraCharacterSlots.length} de cenas/modos extras`
                        : ""
                    }).`
                  )}
                </div>
                {allCharacterSlots.length === 0 ? (
                  <div className="proj-empty-canvas" style={{ minHeight: 220 }}>
                    <p>
                      {bi(
                        "No slots generated yet for this character.",
                        "Nenhum slot gerado ainda para este personagem."
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="proj-slot-grid">
                    {allCharacterSlots.map((slot) =>
                      renderSlotCard({
                        title: `${slot.mode.toUpperCase()} · ${slot.outfitId || "default"} · ${slot.stateId || "normal"}`,
                        subtitle: slot.slotKey,
                        slotKey: slot.slotKey,
                        mode: slot.mode,
                        outfitId: slot.outfitId || "default",
                        outfitName: slot.outfitId || bi("Default", "Padrão"),
                        stateId: slot.stateId || "normal",
                        stateLabel: slot.stateId || "Normal",
                        expressionTags: [],
                        slot,
                        allowDerive: false
                      })
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {/* Modal: Vincular Personagem do Estúdio Livre */}
      {showImportModal && (
        <div className="modal-backdrop" onClick={() => setShowImportModal(false)}>
          <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{bi("Link Character from Free Studio", "Vincular Personagem do Estúdio Livre")}</h3>
              <button type="button" className="small" onClick={() => setShowImportModal(false)}>
                ✕
              </button>
            </div>
            <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <p className="proj-muted-hint" style={{ margin: 0 }}>
                {bi(
                  "Creates or updates the project link by copying tags, LoRAs, and master face without modifying the original profile in ",
                  "Cria ou atualiza o vínculo no projeto copiando tags, LoRAs e rosto mestre sem modificar a ficha original em "
                )}
                <code>runtime/data/characters/</code>.
              </p>
              <div className="field">
                <label>{bi("Free Studio Profile", "Ficha do Estúdio Livre")}</label>
                <select value={importCharId} onChange={(e) => setImportCharId(e.target.value)}>
                  {studioCharacters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.id})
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
                disabled={importingChar || !importCharId}
                onClick={() => void handleImportFromStudio()}
              >
                {importingChar
                  ? bi("Linking...", "Vinculando...")
                  : bi("Link to Project", "Vincular ao Projeto")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Derivar Estado */}
      {selectedChar && deriveTarget && (
        <DeriveStateModal
          projectId={project.id}
          bridgePort={bridgePort}
          character={selectedChar}
          targetMode={slotMode}
          targetOutfitId={deriveTarget.outfitId}
          targetOutfitName={deriveTarget.outfitName}
          targetStateId={deriveTarget.stateId}
          targetStateLabel={deriveTarget.stateLabel}
          targetStateExpressionTags={deriveTarget.expressionTags}
          targetStateEffectTags={deriveTarget.effectTags}
          translatorProvider={translatorProvider}
          onClose={() => setDeriveTarget(null)}
          onSubmit={handleDeriveSubmit}
        />
      )}

      {/* Modal: Editar Tags da Roupa */}
      {selectedChar && editingOutfitTags && (
        <div className="modal-backdrop" onClick={() => setEditingOutfitTags(null)}>
          <div className="modal-card" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                {bi(
                  `Edit Outfit Tags — ${editingOutfitTags.name}`,
                  `Editar Tags da Roupa — ${editingOutfitTags.name}`
                )}
              </h3>
              <button type="button" className="small" onClick={() => setEditingOutfitTags(null)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <ProjectTagEditor
                title={bi(
                  `Outfit "${editingOutfitTags.name}" (Split Ownership)`,
                  `Roupa "${editingOutfitTags.name}" (Split Ownership)`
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
                    label: bi("Outfit Tags", "Tags da Roupa"),
                    appTags: editingOutfitTags.tags ?? [],
                    overrideTags: editSubTags1
                  }
                ]}
                onChangeFieldTags={(_k, nextTags) => setEditSubTags1(nextTags)}
                tagStatus={tagStatus}
                translatorProvider={translatorProvider}
                activeFamily={activeFamily}
                onNotify={onNotify}
                onError={onError}
              />
            </div>
            <div className="modal-footer">
              <button type="button" onClick={() => setEditingOutfitTags(null)}>
                {bi("Cancel", "Cancelar")}
              </button>
              <button
                type="button"
                className="primary"
                disabled={savingSubTags}
                onClick={() => void handleSaveOutfitTagOverride()}
              >
                {savingSubTags
                  ? bi("Saving...", "Salvando...")
                  : bi("Save Outfit Tags", "Salvar Tags da Roupa")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Editar Tags do Estado */}
      {selectedChar && editingStateTags && (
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
                    key: "expressionTags",
                    label: bi("Expression Tags", "Tags de Expressão"),
                    appTags: editingStateTags.expressionTags ?? [],
                    overrideTags: editSubTags1
                  },
                  {
                    key: "effectTags",
                    label: bi("Effect Tags", "Tags de Efeito"),
                    appTags: editingStateTags.effectTags ?? [],
                    overrideTags: editSubTags2
                  }
                ]}
                onChangeFieldTags={(k, nextTags) => {
                  if (k === "expressionTags") setEditSubTags1(nextTags);
                  else setEditSubTags2(nextTags);
                }}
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
                onClick={() => void handleSaveStateTagOverride()}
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
              title: `${selectedChar?.appState.name ?? ""} · ${contextMenu.outfitName} · ${contextMenu.stateLabel}`,
              seed: v.seed,
              engine: v.engineUsed,
              width: v.width,
              height: v.height,
              prompt: v.promptUsed,
              isOfficial: selectedChar?.slots[contextMenu.slotKey]?.officialVariantId === v.variantId,
              isSprite: contextMenu.mode === "sprite",
              canApprove: true,
              onApprove: () => handleApproveVariant(contextMenu.slotKey, v.variantId),
              onOpenInStudio: () =>
                openSlotInStudioRoundTrip({
                  slotKey: contextMenu.slotKey,
                  mode: contextMenu.mode,
                  outfitId: contextMenu.outfitId,
                  outfitName: contextMenu.outfitName,
                  stateId: contextMenu.stateId,
                  stateLabel: contextMenu.stateLabel,
                  existingImageUrl: buildProjectFileUrl(bridgePort, project.id, v.fileName, v.createdAt)
                })
            }));
            setLightboxState({ items: lbItems, initialIndex: contextMenu.currentIdx });
          }}
          onOpenInStudio={() =>
            openSlotInStudioRoundTrip({
              slotKey: contextMenu.slotKey,
              mode: contextMenu.mode,
              outfitId: contextMenu.outfitId,
              outfitName: contextMenu.outfitName,
              stateId: contextMenu.stateId,
              stateLabel: contextMenu.stateLabel,
              existingImageUrl: contextMenu.url
            })
          }
          onSendToImg2Img={() =>
            openSlotInStudioRoundTrip({
              slotKey: contextMenu.slotKey,
              mode: contextMenu.mode,
              outfitId: contextMenu.outfitId,
              outfitName: contextMenu.outfitName,
              stateId: contextMenu.stateId,
              stateLabel: contextMenu.stateLabel,
              existingImageUrl: contextMenu.url,
              openInImg2Img: true
            })
          }
          onDeriveState={
            contextMenu.allowDerive
              ? () =>
                  setDeriveTarget({
                    outfitId: contextMenu.outfitId,
                    outfitName: contextMenu.outfitName,
                    stateId: contextMenu.stateId,
                    stateLabel: contextMenu.stateLabel,
                    expressionTags: contextMenu.expressionTags,
                    effectTags: contextMenu.effectTags
                  })
              : undefined
          }
          onApproveOfficial={
            !contextMenu.isOfficial
              ? () => handleApproveVariant(contextMenu.slotKey, contextMenu.variantId)
              : undefined
          }
          onDelete={() => handleRejectVariant(contextMenu.slotKey, contextMenu.variantId)}
          onNotify={onNotify}
          onError={onError}
        />
      )}
    </div>
  );
};
