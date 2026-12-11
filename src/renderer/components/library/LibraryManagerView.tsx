import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CharacterProfile,
  ConnectedProjectConfig,
  getEffectiveOutfitCategories,
  LibraryData,
  OutfitProfile,
  ProjectCatalog,
  ProjectExportItem,
  SceneProfile,
  StudioFaceRefItem,
  StyleProfile,
  suggestOutfitCategory
} from "../../../shared/types";
import { StudioTooltip } from "../common/StudioTooltip";
import { useI18n } from "../../i18n";

interface LibraryManagerViewProps {
  library: LibraryData | null;
  onLibraryUpdated: (nextLib: LibraryData) => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

type LibraryScope = "studio" | "project";
type StudioSubTab = "characters" | "outfits" | "scenes" | "styles" | "refs";
type ProjectSubTab =
  | "characters"
  | "outfits"
  | "states"
  | "scenes"
  | "story_scenes"
  | "exports_cleanup";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const LibraryManagerView: React.FC<LibraryManagerViewProps> = ({
  library,
  onLibraryUpdated,
  onNotify,
  onError
}) => {
  const { lang, bi } = useI18n();
  const [scope, setScope] = useState<LibraryScope>("studio");
  const [studioTab, setStudioTab] = useState<StudioSubTab>("characters");
  const [projectTab, setProjectTab] = useState<ProjectSubTab>("characters");
  const [search, setSearch] = useState("");

  // Dados de Referências Faciais do Estúdio Livre
  const [faceRefs, setFaceRefs] = useState<StudioFaceRefItem[]>([]);

  // Dados de Projetos Conectados
  const [projects, setProjects] = useState<ConnectedProjectConfig[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [catalog, setCatalog] = useState<ProjectCatalog | null>(null);
  const [exportsList, setExportsList] = useState<ProjectExportItem[]>([]);
  const [exportsFilter, setExportsFilter] = useState<"all" | "pending" | "acknowledged">("all");
  const [keepLatestIfNoOfficial, setKeepLatestIfNoOfficial] = useState(true);
  const [cleaningUp, setCleaningUp] = useState(false);

  // Modal de Edição Rápida (Estúdio Livre)
  const [quickEdit, setQuickEdit] = useState<{
    category: "characters" | "outfits" | "scenes" | "styles";
    entity: any;
    name: string;
    field1: string;
    field2: string;
    field3: string;
    negative: string;
  } | null>(null);

  // Modal: Exportar do Estúdio Livre -> Projeto
  const [exportModal, setExportModal] = useState<{
    entityType: "character" | "outfit" | "scene";
    entityId: string;
    entityName: string;
    tags?: string[];
  } | null>(null);
  const [exportTargetProjId, setExportTargetProjId] = useState("");
  const [exportTargetCatalog, setExportTargetCatalog] = useState<ProjectCatalog | null>(null);
  const [exportTargetCharIds, setExportTargetCharIds] = useState<string[]>([]);
  const [exportOutfitLayer, setExportOutfitLayer] = useState("");
  const [exportLayerSuggestedReason, setExportLayerSuggestedReason] = useState<string | undefined>(undefined);
  const [exportQueueExternal, setExportQueueExternal] = useState(true);
  const [exporting, setExporting] = useState(false);

  // Modal de Confirmação de Exclusão
  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    description: string;
    warning?: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadFaceRefs = useCallback(async () => {
    try {
      const refs = await window.studioAPI.listFaceRefs();
      setFaceRefs(refs);
    } catch {
      // ignora
    }
  }, []);

  const loadProjects = useCallback(async () => {
    try {
      const list = await window.studioAPI.projects.list();
      setProjects(list);
      setSelectedProjectId((prev) =>
        prev && list.some((p) => p.id === prev) ? prev : list[0]?.id ?? ""
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  }, [onError]);

  const loadProjectData = useCallback(
    async (projId: string) => {
      if (!projId) {
        setCatalog(null);
        setExportsList([]);
        return;
      }
      try {
        const [cat, exps] = await Promise.all([
          window.studioAPI.projects.getCatalog(projId),
          window.studioAPI.projects.listExports(projId, true)
        ]);
        setCatalog(cat);
        setExportsList(exps);
      } catch (err: any) {
        onError(err?.message ?? String(err));
      }
    },
    [onError]
  );

  useEffect(() => {
    void loadFaceRefs();
    void loadProjects();
  }, [loadFaceRefs, loadProjects]);

  useEffect(() => {
    if (selectedProjectId) {
      void loadProjectData(selectedProjectId);
    }
  }, [selectedProjectId, loadProjectData]);

  // Atualiza status ao vivo quando o jogo responde /ack (studio.export_acknowledged)
  useEffect(() => {
    const unsub = window.studioAPI.projects.onBridgeEvent((ev) => {
      if (
        (ev.type === "studio.export_acknowledged" ||
          ev.type === "studio.entity_exported" ||
          ev.type === "project.synced") &&
        selectedProjectId &&
        (!ev.projectId || ev.projectId === selectedProjectId)
      ) {
        void loadProjectData(selectedProjectId);
      }
    });
    return () => unsub();
  }, [selectedProjectId, loadProjectData]);

  useEffect(() => {
    if (!exportModal || !exportTargetProjId) {
      setExportTargetCatalog(null);
      return;
    }
    void window.studioAPI.projects
      .getCatalog(exportTargetProjId)
      .then((c) => {
        setExportTargetCatalog(c);
        if (exportModal.entityType === "outfit") {
          const cats = getEffectiveOutfitCategories(c.project);
          const suggestion = suggestOutfitCategory(
            exportModal.tags ?? [],
            exportModal.entityName,
            cats
          );
          setExportOutfitLayer(suggestion.categoryId);
          setExportLayerSuggestedReason(suggestion.reason);
        }
      })
      .catch(() => setExportTargetCatalog(null));
  }, [exportModal, exportTargetProjId]);

  const q = search.trim().toLowerCase();

  // Mapa rápido de faceRefs por nome de arquivo para exibir miniatura leve nos cards de personagem
  const faceRefUrlByFile = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of faceRefs) {
      map.set(r.fileName.toLowerCase(), r.fileUrl);
    }
    return map;
  }, [faceRefs]);

  const resolveCharAvatarUrl = (faceRefImage?: string): string | undefined => {
    if (!faceRefImage?.trim()) return undefined;
    const base = faceRefImage.trim().split(/[\\/]/).pop()?.toLowerCase();
    return base ? faceRefUrlByFile.get(base) : undefined;
  };

  const renderEmptyState = (title: string, description: string, actionLabel?: string, onAction?: () => void) => (
    <div className="lib-empty-state">
      <strong>
        {q ? bi("No items found for this filter", "Nenhum item encontrado para este filtro") : title}
      </strong>
      <p>
        {q
          ? bi(
              `No results match "${search.trim()}". Try another term or clear the search.`,
              `Nenhum resultado corresponde a "${search.trim()}". Tente outro termo ou limpe a busca.`
            )
          : description}
      </p>
      {q ? (
        <button type="button" className="btn-secondary small" onClick={() => setSearch("")}>
          {bi("Clear filter", "Limpar filtro")}
        </button>
      ) : (
        actionLabel &&
        onAction && (
          <button type="button" className="btn-secondary small" onClick={onAction}>
            {actionLabel}
          </button>
        )
      )}
    </div>
  );

  // Contagem de variantes não-oficiais no projeto selecionado (para o card de Faxina)
  const cleanupStats = useMemo(() => {
    if (!catalog) return { totalNonOfficial: 0, totalOfficial: 0 };
    let totalNonOfficial = 0;
    let totalOfficial = 0;
    const scanSlots = (slots: Record<string, any>) => {
      for (const slot of Object.values(slots || {})) {
        const vars = slot.variants ?? [];
        const offId = slot.officialVariantId;
        if (offId) totalOfficial += 1;
        for (const v of vars) {
          if (v.variantId !== offId) totalNonOfficial += 1;
        }
      }
    };
    for (const c of catalog.characters) scanSlots(c.slots);
    for (const s of catalog.scenes) scanSlots(s.slots);
    for (const st of catalog.storyScenes) scanSlots(st.slots);
    return { totalNonOfficial, totalOfficial };
  }, [catalog]);

  // === Handlers Estúdio Livre ===
  const openStudioQuickEdit = (
    category: "characters" | "outfits" | "scenes" | "styles",
    entity: any
  ) => {
    if (category === "characters") {
      const ch = entity as CharacterProfile;
      setQuickEdit({
        category,
        entity: ch,
        name: ch.name,
        field1: ch.hair?.tags ?? "",
        field2: ch.face?.tags ?? "",
        field3: ch.body?.tags ?? "",
        negative: ch.fixedNegative ?? ""
      });
    } else if (category === "outfits") {
      const o = entity as OutfitProfile;
      setQuickEdit({
        category,
        entity: o,
        name: o.name,
        field1: o.tags ?? "",
        field2: o.natural ?? "",
        field3: "",
        negative: ""
      });
    } else if (category === "scenes") {
      const s = entity as SceneProfile;
      setQuickEdit({
        category,
        entity: s,
        name: s.name,
        field1: s.tags ?? "",
        field2: s.natural ?? "",
        field3: "",
        negative: ""
      });
    } else {
      const st = entity as StyleProfile;
      setQuickEdit({
        category,
        entity: st,
        name: st.name,
        field1: st.positivePrefix ?? "",
        field2: "",
        field3: "",
        negative: st.negativePrefix ?? ""
      });
    }
  };

  const handleSaveQuickEdit = async () => {
    if (!quickEdit) return;
    try {
      let updated: any;
      if (quickEdit.category === "characters") {
        const ch = quickEdit.entity as CharacterProfile;
        updated = {
          ...ch,
          name: quickEdit.name.trim() || ch.name,
          hair: { ...ch.hair, tags: quickEdit.field1 },
          face: { ...ch.face, tags: quickEdit.field2 },
          body: { ...ch.body, tags: quickEdit.field3 },
          fixedNegative: quickEdit.negative
        };
      } else if (quickEdit.category === "outfits") {
        const o = quickEdit.entity as OutfitProfile;
        updated = {
          ...o,
          name: quickEdit.name.trim() || o.name,
          tags: quickEdit.field1,
          natural: quickEdit.field2 || quickEdit.field1
        };
      } else if (quickEdit.category === "scenes") {
        const s = quickEdit.entity as SceneProfile;
        updated = {
          ...s,
          name: quickEdit.name.trim() || s.name,
          tags: quickEdit.field1,
          natural: quickEdit.field2 || quickEdit.field1
        };
      } else {
        const st = quickEdit.entity as StyleProfile;
        updated = {
          ...st,
          name: quickEdit.name.trim() || st.name,
          positivePrefix: quickEdit.field1,
          negativePrefix: quickEdit.negative
        };
      }
      const nextLib = await window.studioAPI.saveEntity(quickEdit.category, updated);
      onLibraryUpdated(nextLib);
      setQuickEdit(null);
      onNotify(
        bi(
          `"${updated.name}" updated in Free Studio!`,
          `"${updated.name}" atualizado no Estúdio Livre!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  };

  const handleDuplicateStudio = async (
    category: "characters" | "outfits" | "scenes" | "styles",
    id: string
  ) => {
    try {
      const res = await window.studioAPI.duplicateEntity(category, id);
      if (!res.ok) {
        onError(res.error || bi("Failed to duplicate item.", "Falha ao duplicar item."));
        return;
      }
      if (res.library) onLibraryUpdated(res.library);
      onNotify(
        bi(
          `Copy "${res.item?.name ?? id}" created!`,
          `Cópia "${res.item?.name ?? id}" criada!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  };

  const openExportToProjectModal = (
    entityType: "character" | "outfit" | "scene",
    entityId: string,
    entityName: string,
    tags?: string[]
  ) => {
    if (projects.length === 0) {
      onError(
        bi(
          "Create or connect a project in the Projects tab before exporting.",
          "Crie ou conecte um projeto na aba Projetos antes de exportar."
        )
      );
      return;
    }
    setExportTargetProjId(selectedProjectId || projects[0].id);
    setExportTargetCharIds([]);
    setExportOutfitLayer("");
    setExportLayerSuggestedReason(undefined);
    setExportQueueExternal(true);
    setExportModal({ entityType, entityId, entityName, tags });
  };

  const handleConfirmExportToProject = async () => {
    if (!exportModal || !exportTargetProjId) return;
    setExporting(true);
    try {
      await window.studioAPI.projects.exportStudioEntityToProject(
        exportTargetProjId,
        exportModal.entityType,
        exportModal.entityId,
        {
          targetCharacterIds:
            exportModal.entityType === "outfit" ? exportTargetCharIds : undefined,
          layer:
            exportModal.entityType === "outfit" ? exportOutfitLayer.trim() || undefined : undefined,
          queueForExternalApp: exportQueueExternal
        }
      );
      if (exportTargetProjId === selectedProjectId) {
        await loadProjectData(selectedProjectId);
      }
      setExportModal(null);
      onNotify(
        exportQueueExternal
          ? bi(
              `"${exportModal.entityName}" exported to Project and queued for External App!`,
              `"${exportModal.entityName}" exportado para o Projeto e enfileirado para o App Externo!`
            )
          : bi(
              `"${exportModal.entityName}" exported to Project!`,
              `"${exportModal.entityName}" exportado para o Projeto!`
            )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setExporting(false);
    }
  };

  const handleRunCleanup = async () => {
    if (!selectedProjectId) return;
    setCleaningUp(true);
    try {
      const res = await window.studioAPI.projects.cleanupVariants(
        selectedProjectId,
        keepLatestIfNoOfficial
      );
      await loadProjectData(selectedProjectId);
      onNotify(
        bi(
          `Cleanup finished: ${res.removedFilesCount} file(s) removed (${formatBytes(
            res.freedBytes
          )} freed). ${res.keptOfficialCount} ★ Official(s) preserved!`,
          `Faxina concluída: ${res.removedFilesCount} arquivo(s) removido(s) (${formatBytes(
            res.freedBytes
          )} liberados). ${res.keptOfficialCount} ★ Oficial(is) preservada(s)!`
        )
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setCleaningUp(false);
    }
  };

  const executeConfirmedDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await confirmDelete.onConfirm();
      setConfirmDelete(null);
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="proj-workspace">
      {/* === TOPBAR DA BIBLIOTECA === */}
      <div className="proj-topbar">
        <div className="proj-topbar-left">
          <div className="mode-segmented" role="tablist" aria-label={bi("Library Scope", "Escopo da Biblioteca")}>
            <button
              type="button"
              className={`mode-seg-btn ${scope === "studio" ? "active" : ""}`}
              onClick={() => setScope("studio")}
            >
              {bi("Free Studio", "Estúdio Livre")}
            </button>
            <button
              type="button"
              className={`mode-seg-btn ${scope === "project" ? "active" : ""}`}
              onClick={() => setScope("project")}
            >
              {bi("Connected Project", "Projeto Conectado")}
            </button>
          </div>

          {scope === "project" && (
            <select
              className="proj-selector"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              disabled={projects.length === 0}
            >
              {projects.length === 0 ? (
                <option value="">{bi("No projects", "Nenhum projeto")}</option>
              ) : (
                projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))
              )}
            </select>
          )}
        </div>

        <div className="proj-topbar-right">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={bi("Filter by name, ID, or tag...", "Filtrar por nome, ID ou tag...")}
            style={{ width: 240 }}
          />
          <button
            type="button"
            className="small"
            onClick={() => {
              void loadFaceRefs();
              void loadProjects();
              if (selectedProjectId) void loadProjectData(selectedProjectId);
            }}
            title={bi("Reload library", "Recarregar biblioteca")}
          >
            ↻
          </button>
        </div>
      </div>

      {/* === SUB-ABAS === */}
      {scope === "studio" ? (
        <div className="proj-subtabs-bar">
          <button
            type="button"
            className={`proj-subtab ${studioTab === "characters" ? "active" : ""}`}
            onClick={() => setStudioTab("characters")}
          >
            {bi("Characters", "Personagens")} <span className="tab-badge">{library?.characters.length ?? 0}</span>
          </button>
          <button
            type="button"
            className={`proj-subtab ${studioTab === "outfits" ? "active" : ""}`}
            onClick={() => setStudioTab("outfits")}
          >
            {bi("Outfits", "Roupas")} <span className="tab-badge">{library?.outfits.length ?? 0}</span>
          </button>
          <button
            type="button"
            className={`proj-subtab ${studioTab === "scenes" ? "active" : ""}`}
            onClick={() => setStudioTab("scenes")}
          >
            {bi("Scenes", "Cenários")} <span className="tab-badge">{library?.scenes.length ?? 0}</span>
          </button>
          <button
            type="button"
            className={`proj-subtab ${studioTab === "styles" ? "active" : ""}`}
            onClick={() => setStudioTab("styles")}
          >
            {bi("Styles", "Estilos")} <span className="tab-badge">{library?.styles.length ?? 0}</span>
          </button>
          <button
            type="button"
            className={`proj-subtab ${studioTab === "refs" ? "active" : ""}`}
            onClick={() => setStudioTab("refs")}
          >
            {bi("Face References", "Referências Faciais")} <span className="tab-badge">{faceRefs.length}</span>
          </button>
        </div>
      ) : (
        <div className="proj-subtabs-bar">
          <button
            type="button"
            className={`proj-subtab ${projectTab === "characters" ? "active" : ""}`}
            onClick={() => setProjectTab("characters")}
          >
            {bi("Characters", "Personagens")} <span className="tab-badge">{catalog?.characters.length ?? 0}</span>
          </button>
          <button
            type="button"
            className={`proj-subtab ${projectTab === "outfits" ? "active" : ""}`}
            onClick={() => setProjectTab("outfits")}
          >
            {bi("Outfits", "Roupas")} <span className="tab-badge">{catalog?.outfitsCatalog.length ?? 0}</span>
          </button>
          <button
            type="button"
            className={`proj-subtab ${projectTab === "states" ? "active" : ""}`}
            onClick={() => setProjectTab("states")}
          >
            {bi("States", "Estados")}
          </button>
          <button
            type="button"
            className={`proj-subtab ${projectTab === "scenes" ? "active" : ""}`}
            onClick={() => setProjectTab("scenes")}
          >
            {bi("Scenes & Stations", "Cenários & Estações")} <span className="tab-badge">{catalog?.scenes.length ?? 0}</span>
          </button>
          <button
            type="button"
            className={`proj-subtab ${projectTab === "story_scenes" ? "active" : ""}`}
            onClick={() => setProjectTab("story_scenes")}
          >
            {bi("Story Scenes / Interactions", "Cenas / Interações")}{" "}
            <span className="tab-badge">{catalog?.storyScenes.length ?? 0}</span>
          </button>
          <button
            type="button"
            className={`proj-subtab ${projectTab === "exports_cleanup" ? "active" : ""}`}
            onClick={() => setProjectTab("exports_cleanup")}
          >
            {bi("Exports & Cleanup", "Exportações & Faxina")}
            {catalog && catalog.pendingExportsCount > 0 && (
              <span className="tab-badge warn">{catalog.pendingExportsCount}</span>
            )}
          </button>
        </div>
      )}

      {/* === CORPO PRINCIPAL === */}
      <div className="proj-body" style={{ padding: 14, overflowY: "auto" }}>
        {/* ======================== ESCOPO: ESTÚDIO LIVRE ======================== */}
        {scope === "studio" && studioTab === "characters" && (() => {
          const items = (library?.characters ?? []).filter(
            (c) =>
              !q ||
              c.name.toLowerCase().includes(q) ||
              c.id.toLowerCase().includes(q) ||
              (c.hair?.tags ?? "").toLowerCase().includes(q)
          );
          if (items.length === 0) {
            return renderEmptyState(
              bi("No characters saved in Free Studio", "Nenhum personagem salvo no Estúdio Livre"),
              bi(
                "Create characters via Portrait Master, Search, or Image Reader in the Studio tab.",
                "Crie personagens pelo Portrait Master, Buscador ou Leitor de Imagens na aba Estúdio."
              )
            );
          }
          return (
            <div className="lib-card-grid">
              {items.map((ch) => {
                const avatarUrl = resolveCharAvatarUrl(ch.faceRefImage);
                return (
                  <div key={ch.id} className="lib-item-card">
                    <div className="lib-card-top">
                      <div className="lib-card-avatar">
                        {avatarUrl ? (
                          <img src={avatarUrl} alt={ch.name} loading="lazy" decoding="async" />
                        ) : (
                          <span>{ch.name.slice(0, 2).toUpperCase()}</span>
                        )}
                      </div>
                      <div className="lib-card-title-col">
                        <div className="lib-card-title-row">
                          <span className="lib-card-title" title={ch.name}>{ch.name}</span>
                          <span className="proj-engine-chip">STUDIO</span>
                        </div>
                        <span className="lib-card-id" title={ch.id}>{ch.id}</span>
                      </div>
                    </div>
                    <div className="lib-card-tags">
                      {[ch.hair?.tags, ch.face?.tags, ch.body?.tags].filter(Boolean).join(", ") || (
                        <em>{bi("No tags", "Sem tags")}</em>
                      )}
                    </div>
                    <div className="lib-card-meta">
                      LoRAs: {ch.loras?.length ?? 0} · {bi("Face Ref:", "Rosto Ref:")}{" "}
                      {ch.faceRefImage ? bi("Yes", "Sim") : bi("No", "Não")}
                    </div>
                    <div className="lib-card-actions">
                      <div className="lib-card-actions-main">
                        <StudioTooltip
                          title={bi("Edit profile", "Editar ficha")}
                          text={bi(
                            "Opens quick edit for the character's name and tags.",
                            "Abre edição rápida de nome e tags do personagem."
                          )}
                        >
                          <button
                            type="button"
                            className="small btn-secondary"
                            onClick={() => openStudioQuickEdit("characters", ch)}
                          >
                            {bi("Edit", "Editar")}
                          </button>
                        </StudioTooltip>
                        <StudioTooltip
                          title={bi("Export to Project", "Exportar para Projeto")}
                          text={bi(
                            "Sends this character to a Connected Project and optionally to the External App.",
                            "Envia este personagem para um Projeto Conectado e opcionalmente para o App Externo."
                          )}
                        >
                          <button
                            type="button"
                            className="small btn-ghost"
                            onClick={() => openExportToProjectModal("character", ch.id, ch.name)}
                          >
                            {bi("Export", "Exportar")}
                          </button>
                        </StudioTooltip>
                      </div>
                      <div className="lib-card-actions-icons">
                        <StudioTooltip
                          title={bi("Duplicate character", "Duplicar personagem")}
                          text={bi(
                            "Creates an independent copy in runtime/data/characters/.",
                            "Cria uma cópia independente em runtime/data/characters/."
                          )}
                        >
                          <button
                            type="button"
                            className="btn-icon"
                            aria-label={bi(`Duplicate ${ch.name}`, `Duplicar ${ch.name}`)}
                            onClick={() => void handleDuplicateStudio("characters", ch.id)}
                          >
                            ⧉
                          </button>
                        </StudioTooltip>
                        <StudioTooltip
                          title={bi("Delete character", "Apagar personagem")}
                          text={bi(
                            "Removes this character's JSON file from Free Studio.",
                            "Remove o arquivo JSON deste personagem do Estúdio Livre."
                          )}
                        >
                          <button
                            type="button"
                            className="btn-icon btn-icon-danger"
                            aria-label={bi(`Delete ${ch.name}`, `Apagar ${ch.name}`)}
                            onClick={() =>
                              setConfirmDelete({
                                title: bi(`Delete character "${ch.name}"?`, `Apagar personagem "${ch.name}"?`),
                                description: bi(
                                  `This will remove runtime/data/characters/${ch.id}.json from Free Studio.`,
                                  `Removerá o arquivo runtime/data/characters/${ch.id}.json do Estúdio Livre.`
                                ),
                                onConfirm: async () => {
                                  const res = await window.studioAPI.deleteEntity("characters", ch.id);
                                  if (!res.ok) throw new Error(res.error || bi("Failed to delete.", "Erro ao apagar."));
                                  if (res.library) onLibraryUpdated(res.library);
                                  onNotify(bi(`Character "${ch.name}" deleted.`, `Personagem "${ch.name}" apagado.`));
                                }
                              })
                            }
                          >
                            ✕
                          </button>
                        </StudioTooltip>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}

        {scope === "studio" && studioTab === "outfits" && (() => {
          const items = (library?.outfits ?? []).filter(
            (o) =>
              !q ||
              o.name.toLowerCase().includes(q) ||
              o.id.toLowerCase().includes(q) ||
              o.tags.toLowerCase().includes(q)
          );
          if (items.length === 0) {
            return renderEmptyState(
              bi("No outfits registered in Free Studio", "Nenhuma roupa cadastrada no Estúdio Livre"),
              bi(
                "Save standalone outfits in the Studio tab or promote outfits from a Connected Project.",
                "Salve roupas independentes na aba Estúdio ou promova roupas de um Projeto Conectado."
              )
            );
          }
          return (
            <div className="lib-card-grid">
              {items.map((o) => (
                <div key={o.id} className="lib-item-card">
                  <div className="lib-card-top">
                    <div className="lib-card-avatar">👔</div>
                    <div className="lib-card-title-col">
                      <div className="lib-card-title-row">
                        <span className="lib-card-title" title={o.name}>{o.name}</span>
                        <span className="proj-engine-chip">STUDIO</span>
                      </div>
                      <span className="lib-card-id" title={o.id}>{o.id}</span>
                    </div>
                  </div>
                  <div className="lib-card-tags">{o.tags || <em>{bi("No tags", "Sem tags")}</em>}</div>
                  <div className="lib-card-meta">LoRAs: {o.loras?.length ?? 0}</div>
                  <div className="lib-card-actions">
                    <div className="lib-card-actions-main">
                      <StudioTooltip
                        title={bi("Edit outfit", "Editar roupa")}
                        text={bi(
                          "Edits the name and tags of this outfit in Free Studio.",
                          "Edita nome e tags desta roupa no Estúdio Livre."
                        )}
                      >
                        <button
                          type="button"
                          className="small btn-secondary"
                          onClick={() => openStudioQuickEdit("outfits", o)}
                        >
                          {bi("Edit", "Editar")}
                        </button>
                      </StudioTooltip>
                      <StudioTooltip
                        title={bi("Export to Project", "Exportar para Projeto")}
                        text={bi(
                          "Sends this outfit to a Connected Project's catalog.",
                          "Envia esta roupa para o catálogo de um Projeto Conectado."
                        )}
                      >
                        <button
                          type="button"
                          className="small btn-ghost"
                          onClick={() =>
                            openExportToProjectModal(
                              "outfit",
                              o.id,
                              o.name,
                              o.tags
                                .split(",")
                                .map((t) => t.trim())
                                .filter(Boolean)
                            )
                          }
                        >
                          {bi("Export", "Exportar")}
                        </button>
                      </StudioTooltip>
                    </div>
                    <div className="lib-card-actions-icons">
                      <StudioTooltip
                        title={bi("Duplicate outfit", "Duplicar roupa")}
                        text={bi("Creates a copy in runtime/data/outfits/.", "Cria uma cópia em runtime/data/outfits/.")}
                      >
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={bi(`Duplicate ${o.name}`, `Duplicar ${o.name}`)}
                          onClick={() => void handleDuplicateStudio("outfits", o.id)}
                        >
                          ⧉
                        </button>
                      </StudioTooltip>
                      <StudioTooltip
                        title={bi("Delete outfit", "Apagar roupa")}
                        text={bi(
                          "Removes this outfit's JSON file from Free Studio.",
                          "Remove o arquivo JSON desta roupa do Estúdio Livre."
                        )}
                      >
                        <button
                          type="button"
                          className="btn-icon btn-icon-danger"
                          aria-label={bi(`Delete ${o.name}`, `Apagar ${o.name}`)}
                          onClick={() =>
                            setConfirmDelete({
                              title: bi(`Delete outfit "${o.name}"?`, `Apagar roupa "${o.name}"?`),
                              description: bi(
                                `This will remove runtime/data/outfits/${o.id}.json from Free Studio.`,
                                `Removerá runtime/data/outfits/${o.id}.json do Estúdio Livre.`
                              ),
                              onConfirm: async () => {
                                const res = await window.studioAPI.deleteEntity("outfits", o.id);
                                if (!res.ok) throw new Error(res.error || bi("Failed to delete.", "Erro ao apagar."));
                                if (res.library) onLibraryUpdated(res.library);
                                onNotify(bi(`Outfit "${o.name}" deleted.`, `Roupa "${o.name}" apagada.`));
                              }
                            })
                          }
                        >
                          ✕
                        </button>
                      </StudioTooltip>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {scope === "studio" && studioTab === "scenes" && (() => {
          const items = (library?.scenes ?? []).filter(
            (s) =>
              !q ||
              s.name.toLowerCase().includes(q) ||
              s.id.toLowerCase().includes(q) ||
              s.tags.toLowerCase().includes(q)
          );
          if (items.length === 0) {
            return renderEmptyState(
              bi("No scenes registered in Free Studio", "Nenhum cenário cadastrado no Estúdio Livre"),
              bi(
                "Create scenes and environments in the Studio tab to reuse them in any generation.",
                "Crie cenários e ambientes na aba Estúdio para reutilizá-los em qualquer geração."
              )
            );
          }
          return (
            <div className="lib-card-grid">
              {items.map((sc) => (
                <div key={sc.id} className="lib-item-card">
                  <div className="lib-card-top">
                    <div className="lib-card-avatar">🏞</div>
                    <div className="lib-card-title-col">
                      <div className="lib-card-title-row">
                        <span className="lib-card-title" title={sc.name}>{sc.name}</span>
                        <span className="proj-engine-chip">STUDIO</span>
                      </div>
                      <span className="lib-card-id" title={sc.id}>{sc.id}</span>
                    </div>
                  </div>
                  <div className="lib-card-tags">{sc.tags || <em>{bi("No tags", "Sem tags")}</em>}</div>
                  <div className="lib-card-actions">
                    <div className="lib-card-actions-main">
                      <StudioTooltip
                        title={bi("Edit scene", "Editar cenário")}
                        text={bi("Edits the name and tags of this scene.", "Edita nome e tags deste cenário.")}
                      >
                        <button
                          type="button"
                          className="small btn-secondary"
                          onClick={() => openStudioQuickEdit("scenes", sc)}
                        >
                          {bi("Edit", "Editar")}
                        </button>
                      </StudioTooltip>
                      <StudioTooltip
                        title={bi("Export to Project", "Exportar para Projeto")}
                        text={bi(
                          "Sends this scene to a Connected Project.",
                          "Envia este cenário para um Projeto Conectado."
                        )}
                      >
                        <button
                          type="button"
                          className="small btn-ghost"
                          onClick={() => openExportToProjectModal("scene", sc.id, sc.name)}
                        >
                          {bi("Export", "Exportar")}
                        </button>
                      </StudioTooltip>
                    </div>
                    <div className="lib-card-actions-icons">
                      <StudioTooltip
                        title={bi("Duplicate scene", "Duplicar cenário")}
                        text={bi("Creates a copy in runtime/data/scenes/.", "Cria uma cópia em runtime/data/scenes/.")}
                      >
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={bi(`Duplicate ${sc.name}`, `Duplicar ${sc.name}`)}
                          onClick={() => void handleDuplicateStudio("scenes", sc.id)}
                        >
                          ⧉
                        </button>
                      </StudioTooltip>
                      <StudioTooltip
                        title={bi("Delete scene", "Apagar cenário")}
                        text={bi(
                          "Removes this scene's JSON file from Free Studio.",
                          "Remove o arquivo JSON deste cenário do Estúdio Livre."
                        )}
                      >
                        <button
                          type="button"
                          className="btn-icon btn-icon-danger"
                          aria-label={bi(`Delete ${sc.name}`, `Apagar ${sc.name}`)}
                          onClick={() =>
                            setConfirmDelete({
                              title: bi(`Delete scene "${sc.name}"?`, `Apagar cenário "${sc.name}"?`),
                              description: bi(
                                `This will remove runtime/data/scenes/${sc.id}.json from Free Studio.`,
                                `Removerá runtime/data/scenes/${sc.id}.json do Estúdio Livre.`
                              ),
                              onConfirm: async () => {
                                const res = await window.studioAPI.deleteEntity("scenes", sc.id);
                                if (!res.ok) throw new Error(res.error || bi("Failed to delete.", "Erro ao apagar."));
                                if (res.library) onLibraryUpdated(res.library);
                                onNotify(bi(`Scene "${sc.name}" deleted.`, `Cenário "${sc.name}" apagado.`));
                              }
                            })
                          }
                        >
                          ✕
                        </button>
                      </StudioTooltip>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {scope === "studio" && studioTab === "styles" && (() => {
          const items = (library?.styles ?? []).filter(
            (st) =>
              !q ||
              st.name.toLowerCase().includes(q) ||
              st.id.toLowerCase().includes(q) ||
              st.family.toLowerCase().includes(q)
          );
          if (items.length === 0) {
            return renderEmptyState(
              bi("No styles found", "Nenhum estilo encontrado"),
              bi(
                "Style profiles are stored in runtime/data/styles/.",
                "Os perfis de estilo ficam em runtime/data/styles/."
              )
            );
          }
          return (
            <div className="lib-card-grid">
              {items.map((st) => (
                <div key={st.id} className="lib-item-card">
                  <div className="lib-card-top">
                    <div className="lib-card-avatar">🎨</div>
                    <div className="lib-card-title-col">
                      <div className="lib-card-title-row">
                        <span className="lib-card-title" title={st.name}>{st.name}</span>
                        <span className="proj-engine-chip">{st.family.toUpperCase()}</span>
                      </div>
                      <span className="lib-card-id" title={st.id}>{st.id}</span>
                    </div>
                  </div>
                  <div className="lib-card-tags">
                    {st.positivePrefix || <em>{bi("No prefix", "Sem prefixo")}</em>}
                  </div>
                  <div className="lib-card-meta">
                    {st.defaults.steps}st · CFG {st.defaults.cfg} · LoRAs: {st.loras?.length ?? 0}
                  </div>
                  <div className="lib-card-actions">
                    <div className="lib-card-actions-main">
                      <StudioTooltip
                        title={bi("Edit style", "Editar estilo")}
                        text={bi(
                          "Edits the name and positive/negative prefixes of this style.",
                          "Edita nome e prefixos positivo/negativo deste estilo."
                        )}
                      >
                        <button
                          type="button"
                          className="small btn-secondary"
                          onClick={() => openStudioQuickEdit("styles", st)}
                        >
                          {bi("Edit", "Editar")}
                        </button>
                      </StudioTooltip>
                    </div>
                    <div className="lib-card-actions-icons">
                      <StudioTooltip
                        title={bi("Duplicate style", "Duplicar estilo")}
                        text={bi(
                          "Creates an editable copy in runtime/data/styles/.",
                          "Cria uma cópia editável em runtime/data/styles/."
                        )}
                      >
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={bi(`Duplicate ${st.name}`, `Duplicar ${st.name}`)}
                          onClick={() => void handleDuplicateStudio("styles", st.id)}
                        >
                          ⧉
                        </button>
                      </StudioTooltip>
                      <StudioTooltip
                        title={bi("Delete style", "Apagar estilo")}
                        text={bi(
                          "Removes this style profile (at least 1 must remain).",
                          "Remove este perfil de estilo (ao menos 1 deve permanecer)."
                        )}
                      >
                        <button
                          type="button"
                          className="btn-icon btn-icon-danger"
                          aria-label={bi(`Delete ${st.name}`, `Apagar ${st.name}`)}
                          disabled={(library?.styles.length ?? 0) <= 1}
                          onClick={() =>
                            setConfirmDelete({
                              title: bi(`Delete style "${st.name}"?`, `Apagar estilo "${st.name}"?`),
                              description: bi(
                                `This will remove runtime/data/styles/${st.id}.json.`,
                                `Removerá runtime/data/styles/${st.id}.json.`
                              ),
                              onConfirm: async () => {
                                const res = await window.studioAPI.deleteEntity("styles", st.id);
                                if (!res.ok) throw new Error(res.error || bi("Failed to delete.", "Erro ao apagar."));
                                if (res.library) onLibraryUpdated(res.library);
                                onNotify(bi(`Style "${st.name}" deleted.`, `Estilo "${st.name}" apagado.`));
                              }
                            })
                          }
                        >
                          ✕
                        </button>
                      </StudioTooltip>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {scope === "studio" && studioTab === "refs" && (() => {
          const items = faceRefs.filter((r) => !q || r.fileName.toLowerCase().includes(q));
          if (items.length === 0) {
            return renderEmptyState(
              bi("No face references saved", "Nenhuma referência facial salva"),
              bi(
                "Add master face photos to a character or in the Refs tab to see them listed here.",
                "Adicione fotos de rosto mestre em um personagem ou na aba Refs para vê-las listadas aqui."
              )
            );
          }
          return (
            <div className="lib-card-grid">
              {items.map((ref) => (
                <div key={ref.fileName} className="lib-item-card">
                  <div className="lib-card-top">
                    <div className="lib-card-avatar">
                      <img
                        src={ref.fileUrl}
                        alt={ref.fileName}
                        loading="lazy"
                        decoding="async"
                      />
                    </div>
                    <div className="lib-card-title-col">
                      <div className="lib-card-title-row">
                        <span className="lib-card-title" title={ref.fileName}>{ref.fileName}</span>
                      </div>
                      <span className="lib-card-meta">{formatBytes(ref.sizeBytes)}</span>
                    </div>
                  </div>
                  <div className="lib-card-tags">
                    {ref.referencedByCharacters.length > 0
                      ? bi(
                          `Used by: ${ref.referencedByCharacters.map((c) => c.name).join(", ")}`,
                          `Usado por: ${ref.referencedByCharacters.map((c) => c.name).join(", ")}`
                        )
                      : bi("Not referenced by any profile", "Não referenciado por nenhuma ficha")}
                  </div>
                  <div className="lib-card-actions">
                    <div className="lib-card-actions-main">
                      <span className="lib-card-meta">runtime/data/refs/</span>
                    </div>
                    <div className="lib-card-actions-icons">
                      <StudioTooltip
                        title={bi("Delete reference file", "Apagar arquivo de referência")}
                        text={bi(
                          "Permanently removes this image from runtime/data/refs/.",
                          "Remove permanentemente esta imagem de runtime/data/refs/."
                        )}
                      >
                        <button
                          type="button"
                          className="btn-icon btn-icon-danger"
                          aria-label={bi(`Delete ${ref.fileName}`, `Apagar ${ref.fileName}`)}
                          onClick={() =>
                            setConfirmDelete({
                              title: bi(`Delete reference "${ref.fileName}"?`, `Apagar referência "${ref.fileName}"?`),
                              description: bi(
                                `This will remove runtime/data/refs/${ref.fileName}.`,
                                `Removerá runtime/data/refs/${ref.fileName}.`
                              ),
                              warning:
                                ref.referencedByCharacters.length > 0
                                  ? bi(
                                      `Warning: referenced by ${ref.referencedByCharacters
                                        .map((c) => c.name)
                                        .join(", ")}.`,
                                      `Atenção: referenciado por ${ref.referencedByCharacters
                                        .map((c) => c.name)
                                        .join(", ")}.`
                                    )
                                  : undefined,
                              onConfirm: async () => {
                                const res = await window.studioAPI.deleteFaceRef(ref.fileName);
                                if (!res.ok)
                                  throw new Error(
                                    res.error || bi("Failed to delete reference.", "Erro ao apagar referência.")
                                  );
                                await loadFaceRefs();
                                onNotify(
                                  bi(`Reference "${ref.fileName}" deleted.`, `Referência "${ref.fileName}" apagada.`)
                                );
                              }
                            })
                          }
                        >
                          ✕
                        </button>
                      </StudioTooltip>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {/* ======================== ESCOPO: PROJETO CONECTADO ======================== */}
        {scope === "project" && !catalog && (
          <div className="lib-empty-state">
            <strong>{bi("No connected project selected", "Nenhum projeto conectado selecionado")}</strong>
            <p>
              {bi(
                "Create or connect a project in the Projects tab to manage its entities, exports, and cleanup.",
                "Crie ou conecte um projeto na aba Projetos para gerenciar suas entidades, exportações e faxina."
              )}
            </p>
          </div>
        )}

        {scope === "project" && catalog && projectTab === "characters" && (() => {
          const items = catalog.characters.filter(
            (c) =>
              !q ||
              c.appState.name.toLowerCase().includes(q) ||
              c.id.toLowerCase().includes(q)
          );
          if (items.length === 0) {
            return renderEmptyState(
              bi("No characters in this project", "Nenhum personagem neste projeto"),
              bi(
                "Sync the project via Bridge or export characters from Free Studio.",
                "Sincronize o projeto via Bridge ou exporte personagens do Estúdio Livre."
              )
            );
          }
          return (
            <div className="lib-card-grid">
              {items.map((ch) => (
                <div key={ch.id} className="lib-item-card">
                  <div className="lib-card-top">
                    <div className="lib-card-avatar">
                      <span>{ch.appState.name.slice(0, 2).toUpperCase()}</span>
                    </div>
                    <div className="lib-card-title-col">
                      <div className="lib-card-title-row">
                        <span className="lib-card-title" title={ch.appState.name}>{ch.appState.name}</span>
                        <span className="proj-engine-chip">APP</span>
                      </div>
                      <span className="lib-card-id" title={ch.id}>{ch.id}</span>
                    </div>
                  </div>
                  <div className="lib-card-tags">
                    {[...ch.appState.identityTags, ...ch.appState.faceTags].join(", ") || (
                      <em>{bi("No tags", "Sem tags")}</em>
                    )}
                  </div>
                  <div className="lib-card-meta">
                    {bi(
                      `${ch.appState.outfits.length} outfit(s) · ${ch.appState.states.length} state(s) · ${Object.keys(ch.slots).length} slot(s)`,
                      `${ch.appState.outfits.length} roupa(s) · ${ch.appState.states.length} estado(s) · ${Object.keys(ch.slots).length} slot(s)`
                    )}
                  </div>
                  <div className="lib-card-actions">
                    <div className="lib-card-actions-main">
                      <StudioTooltip
                        title={bi("Promote to Studio", "Promover para Estúdio")}
                        text={bi(
                          "Creates an editable copy of this character in Free Studio.",
                          "Cria uma cópia editável deste personagem no Estúdio Livre."
                        )}
                      >
                        <button
                          type="button"
                          className="small btn-secondary"
                          onClick={async () => {
                            try {
                              const res = await window.studioAPI.projects.promoteToStudio(
                                catalog.project.id,
                                "character",
                                ch.id
                              );
                              onLibraryUpdated(res.library);
                              onNotify(
                                bi(
                                  `Copy of "${ch.appState.name}" promoted to Free Studio!`,
                                  `Cópia de "${ch.appState.name}" promovida para o Estúdio Livre!`
                                )
                              );
                            } catch (err: any) {
                              onError(err?.message ?? String(err));
                            }
                          }}
                        >
                          {bi("Promote", "Promover")}
                        </button>
                      </StudioTooltip>
                      <StudioTooltip
                        title={bi("Send to External App", "Enviar para App Externo")}
                        text={bi(
                          "Queues this character in exports.json and notifies via WebSocket.",
                          "Enfileira este personagem em exports.json e notifica via WebSocket."
                        )}
                      >
                        <button
                          type="button"
                          className="small btn-ghost"
                          onClick={async () => {
                            try {
                              await window.studioAPI.projects.queueExportToApp(
                                catalog.project.id,
                                "character",
                                ch.id,
                                "upsert",
                                { id: ch.id, ...ch.appState }
                              );
                              await loadProjectData(catalog.project.id);
                              onNotify(
                                bi(
                                  `"${ch.appState.name}" queued for External App!`,
                                  `"${ch.appState.name}" enfileirado para o App Externo!`
                                )
                              );
                            } catch (err: any) {
                              onError(err?.message ?? String(err));
                            }
                          }}
                        >
                          {bi("Send to App", "Enviar p/ App")}
                        </button>
                      </StudioTooltip>
                    </div>
                    <div className="lib-card-actions-icons">
                      <StudioTooltip
                        title={bi("Delete from project", "Apagar do projeto")}
                        text={bi(
                          "Removes this character from the local project.",
                          "Remove este personagem do projeto local."
                        )}
                      >
                        <button
                          type="button"
                          className="btn-icon btn-icon-danger"
                          aria-label={bi(`Delete ${ch.appState.name}`, `Apagar ${ch.appState.name}`)}
                          onClick={() =>
                            setConfirmDelete({
                              title: bi(
                                `Delete "${ch.appState.name}" from project?`,
                                `Apagar "${ch.appState.name}" do projeto?`
                              ),
                              description: bi(
                                `Removes characters/${ch.id}.json from project "${catalog.project.name}".`,
                                `Remove characters/${ch.id}.json do projeto "${catalog.project.name}".`
                              ),
                              warning: bi(
                                "If this character comes from External App sync, it may be recreated on the next sync.",
                                "Se este personagem vier de sync do App Externo, ele poderá ser recriado no próximo sync."
                              ),
                              onConfirm: async () => {
                                await window.studioAPI.projects.deleteCharacter(
                                  catalog.project.id,
                                  ch.id,
                                  false
                                );
                                await loadProjectData(catalog.project.id);
                                onNotify(
                                  bi(
                                    `Character "${ch.appState.name}" removed from project.`,
                                    `Personagem "${ch.appState.name}" removido do projeto.`
                                  )
                                );
                              }
                            })
                          }
                        >
                          ✕
                        </button>
                      </StudioTooltip>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {scope === "project" && catalog && projectTab === "outfits" && (() => {
          const categories = getEffectiveOutfitCategories(catalog.project);
          const items = catalog.outfitsCatalog.filter(
            (o) =>
              !q ||
              o.name.toLowerCase().includes(q) ||
              o.id.toLowerCase().includes(q) ||
              (o.layer ?? "").toLowerCase().includes(q) ||
              o.tags.join(", ").toLowerCase().includes(q)
          );
          if (items.length === 0) {
            return renderEmptyState(
              bi("No outfits in the project catalog", "Nenhuma roupa no catálogo do projeto"),
              bi(
                "Sync outfits from the project or export outfits from Free Studio.",
                "Sincronize roupas do projeto ou exporte roupas do Estúdio Livre."
              )
            );
          }
          return (
            <div className="lib-card-grid">
              {items.map((o) => {
                const catDef = categories.find((c) => c.id === o.layer);
                return (
                  <div key={o.id} className="lib-item-card">
                    <div className="lib-card-top">
                      <div className="lib-card-avatar">👔</div>
                      <div className="lib-card-title-col">
                        <div className="lib-card-title-row">
                          <span className="lib-card-title" title={o.name}>{o.name}</span>
                          <span className="proj-engine-chip">{o.source.toUpperCase()}</span>
                        </div>
                        <div className="lib-card-badges">
                          {o.layer && (
                            <span
                              className="proj-category-badge"
                              style={
                                catDef?.color
                                  ? { borderColor: catDef.color, color: catDef.color }
                                  : undefined
                              }
                            >
                              {catDef?.label ?? o.layer}
                            </span>
                          )}
                          <span className="lib-card-id">{o.id}</span>
                        </div>
                      </div>
                    </div>
                    <div className="lib-card-tags">{o.tags.join(", ") || <em>{bi("No tags", "Sem tags")}</em>}</div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <StudioTooltip tooltipKey="proj_outfit_category">
                        <label style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                          {bi("Cat.:", "Cat.:")}
                        </label>
                      </StudioTooltip>
                      <select
                        value={o.layer ?? ""}
                        style={{ flex: 1, fontSize: 11.5, padding: "4px 6px" }}
                        onChange={async (e) => {
                          const nextLayer = e.target.value;
                          await window.studioAPI.projects.upsertProjectOutfit(catalog.project.id, {
                            ...o,
                            layer: nextLayer || undefined
                          });
                          await loadProjectData(catalog.project.id);
                          onNotify(
                            bi(
                              `Category for "${o.name}" updated to "${nextLayer || "Default"}"!`,
                              `Categoria de "${o.name}" atualizada para "${nextLayer || "Padrão"}"!`
                            )
                          );
                        }}
                      >
                        <option value="">{bi("No category", "Sem categoria")}</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="lib-card-actions">
                      <div className="lib-card-actions-main">
                        <StudioTooltip
                          title={bi("Promote to Studio", "Promover para Estúdio")}
                          text={bi(
                            "Copies this outfit to Free Studio.",
                            "Copia esta roupa para o Estúdio Livre."
                          )}
                        >
                          <button
                            type="button"
                            className="small btn-secondary"
                            onClick={async () => {
                              try {
                                const res = await window.studioAPI.projects.promoteToStudio(
                                  catalog.project.id,
                                  "outfit",
                                  o.id
                                );
                                onLibraryUpdated(res.library);
                                onNotify(
                                  bi(
                                    `Outfit "${o.name}" promoted to Free Studio!`,
                                    `Roupa "${o.name}" promovida para o Estúdio Livre!`
                                  )
                                );
                              } catch (err: any) {
                                onError(err?.message ?? String(err));
                              }
                            }}
                          >
                            {bi("Promote", "Promover")}
                          </button>
                        </StudioTooltip>
                        <StudioTooltip
                          title={bi("Send to External App", "Enviar para App Externo")}
                          text={bi(
                            "Queues this outfit for import into the External App.",
                            "Enfileira esta roupa para importação no App Externo."
                          )}
                        >
                          <button
                            type="button"
                            className="small btn-ghost"
                            onClick={async () => {
                              try {
                                await window.studioAPI.projects.queueExportToApp(
                                  catalog.project.id,
                                  "outfit",
                                  o.id,
                                  "upsert",
                                  { id: o.id, name: o.name, layer: o.layer, category: o.layer, tags: o.tags }
                                );
                                await loadProjectData(catalog.project.id);
                                onNotify(
                                  bi(
                                    `Outfit "${o.name}" queued for External App!`,
                                    `Roupa "${o.name}" enfileirada para o App Externo!`
                                  )
                                );
                              } catch (err: any) {
                                onError(err?.message ?? String(err));
                              }
                            }}
                          >
                            {bi("Send to App", "Enviar p/ App")}
                          </button>
                        </StudioTooltip>
                      </div>
                      <div className="lib-card-actions-icons">
                        <StudioTooltip
                          title={bi("Delete outfit", "Apagar roupa")}
                          text={bi(
                            "Removes this outfit from the project's outfits.json.",
                            "Remove esta roupa de outfits.json do projeto."
                          )}
                        >
                          <button
                            type="button"
                            className="btn-icon btn-icon-danger"
                            aria-label={bi(`Delete ${o.name}`, `Apagar ${o.name}`)}
                            onClick={() =>
                              setConfirmDelete({
                                title: bi(
                                  `Delete outfit "${o.name}" from project catalog?`,
                                  `Apagar roupa "${o.name}" do catálogo do projeto?`
                                ),
                                description: bi(
                                  `Removes "${o.id}" from outfits.json.`,
                                  `Remove "${o.id}" de outfits.json.`
                                ),
                                onConfirm: async () => {
                                  await window.studioAPI.projects.deleteProjectOutfit(
                                    catalog.project.id,
                                    o.id
                                  );
                                  await loadProjectData(catalog.project.id);
                                  onNotify(bi(`Outfit "${o.name}" removed.`, `Roupa "${o.name}" removida.`));
                                }
                              })
                            }
                          >
                            ✕
                          </button>
                        </StudioTooltip>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}

        {scope === "project" && catalog && projectTab === "states" && (() => {
          const items = catalog.characters.flatMap((ch) =>
            (ch.appState.states ?? [])
              .filter(
                (st) =>
                  !q ||
                  st.label.toLowerCase().includes(q) ||
                  ch.appState.name.toLowerCase().includes(q)
              )
              .map((st) => ({ ch, st }))
          );
          if (items.length === 0) {
            return renderEmptyState(
              bi("No character states found", "Nenhum estado de personagem encontrado"),
              bi(
                "Character states and expressions from the project appear organized here.",
                "Os estados e expressões dos personagens do projeto aparecem organizados aqui."
              )
            );
          }
          return (
            <div className="lib-card-grid">
              {items.map(({ ch, st }) => (
                <div key={`${ch.id}_${st.id}`} className="lib-item-card">
                  <div className="lib-card-top">
                    <div className="lib-card-avatar">✨</div>
                    <div className="lib-card-title-col">
                      <div className="lib-card-title-row">
                        <span className="lib-card-title" title={`${ch.appState.name} · ${st.label}`}>
                          {ch.appState.name} · {st.label}
                        </span>
                      </div>
                      <span className="lib-card-id">{st.id}</span>
                    </div>
                  </div>
                  <div className="lib-card-tags">
                    {[...(st.expressionTags ?? []), ...(st.effectTags ?? [])].join(", ") || (
                      <em>{bi("No tags", "Sem tags")}</em>
                    )}
                  </div>
                  <div className="lib-card-actions">
                    <div className="lib-card-actions-main">
                      <span className="lib-card-meta">
                        {bi(`State of ${ch.appState.name}`, `Estado de ${ch.appState.name}`)}
                      </span>
                    </div>
                    <div className="lib-card-actions-icons">
                      <StudioTooltip
                        title={bi("Delete state", "Apagar estado")}
                        text={bi(
                          "Removes this state from the character's project profile.",
                          "Remove este estado da ficha do personagem no projeto."
                        )}
                      >
                        <button
                          type="button"
                          className="btn-icon btn-icon-danger"
                          aria-label={bi(`Delete state ${st.label}`, `Apagar estado ${st.label}`)}
                          onClick={() =>
                            setConfirmDelete({
                              title: bi(
                                `Delete state "${st.label}" from ${ch.appState.name}?`,
                                `Apagar estado "${st.label}" de ${ch.appState.name}?`
                              ),
                              description: bi(
                                `Removes state "${st.id}" from the character's project profile.`,
                                `Remove o estado "${st.id}" da ficha do personagem no projeto.`
                              ),
                              onConfirm: async () => {
                                await window.studioAPI.projects.deleteCharacterState(
                                  catalog.project.id,
                                  ch.id,
                                  st.id
                                );
                                await loadProjectData(catalog.project.id);
                                onNotify(bi(`State "${st.label}" removed.`, `Estado "${st.label}" removido.`));
                              }
                            })
                          }
                        >
                          ✕
                        </button>
                      </StudioTooltip>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {scope === "project" && catalog && projectTab === "scenes" && (() => {
          const items = catalog.scenes.filter(
            (s) =>
              !q ||
              s.appState.name.toLowerCase().includes(q) ||
              s.id.toLowerCase().includes(q)
          );
          if (items.length === 0) {
            return renderEmptyState(
              bi("No scenes in this project", "Nenhum cenário neste projeto"),
              bi(
                "Sync project scenes or export scenes from Free Studio.",
                "Sincronize cenários do projeto ou exporte cenários do Estúdio Livre."
              )
            );
          }
          return (
            <div className="lib-card-grid">
              {items.map((sc) => (
                <div key={sc.id} className="lib-item-card">
                  <div className="lib-card-top">
                    <div className="lib-card-avatar">🏞</div>
                    <div className="lib-card-title-col">
                      <div className="lib-card-title-row">
                        <span className="lib-card-title" title={sc.appState.name}>{sc.appState.name}</span>
                        <span className="proj-engine-chip">APP</span>
                      </div>
                      <span className="lib-card-id">{sc.id}</span>
                    </div>
                  </div>
                  <div className="lib-card-tags">
                    {sc.appState.environmentTags.join(", ") || <em>{bi("No tags", "Sem tags")}</em>}
                  </div>
                  <div className="lib-card-meta">
                    {bi(
                      `${sc.appState.stations?.length ?? 0} station(s) · ${sc.appState.states?.length ?? 0} state(s)`,
                      `${sc.appState.stations?.length ?? 0} estação(ões) · ${sc.appState.states?.length ?? 0} estado(s)`
                    )}
                  </div>
                  <div className="lib-card-actions">
                    <div className="lib-card-actions-main">
                      <StudioTooltip
                        title={bi("Promote to Studio", "Promover para Estúdio")}
                        text={bi("Copies this scene to Free Studio.", "Copia este cenário para o Estúdio Livre.")}
                      >
                        <button
                          type="button"
                          className="small btn-secondary"
                          onClick={async () => {
                            try {
                              const res = await window.studioAPI.projects.promoteToStudio(
                                catalog.project.id,
                                "scene",
                                sc.id
                              );
                              onLibraryUpdated(res.library);
                              onNotify(
                                bi(
                                  `Scene "${sc.appState.name}" promoted to Free Studio!`,
                                  `Cenário "${sc.appState.name}" promovido para o Estúdio Livre!`
                                )
                              );
                            } catch (err: any) {
                              onError(err?.message ?? String(err));
                            }
                          }}
                        >
                          {bi("Promote", "Promover")}
                        </button>
                      </StudioTooltip>
                      <StudioTooltip
                        title={bi("Send to External App", "Enviar para App Externo")}
                        text={bi("Queues this scene for the External App.", "Enfileira este cenário para o App Externo.")}
                      >
                        <button
                          type="button"
                          className="small btn-ghost"
                          onClick={async () => {
                            try {
                              await window.studioAPI.projects.queueExportToApp(
                                catalog.project.id,
                                "scene",
                                sc.id,
                                "upsert",
                                { id: sc.id, ...sc.appState }
                              );
                              await loadProjectData(catalog.project.id);
                              onNotify(
                                bi(
                                  `Scene "${sc.appState.name}" queued for External App!`,
                                  `Cenário "${sc.appState.name}" enfileirado para o App Externo!`
                                )
                              );
                            } catch (err: any) {
                              onError(err?.message ?? String(err));
                            }
                          }}
                        >
                          {bi("Send to App", "Enviar p/ App")}
                        </button>
                      </StudioTooltip>
                    </div>
                    <div className="lib-card-actions-icons">
                      <StudioTooltip
                        title={bi("Delete scene", "Apagar cenário")}
                        text={bi(
                          `Removes scenes/${sc.id}.json from the project.`,
                          `Remove scenes/${sc.id}.json do projeto.`
                        )}
                      >
                        <button
                          type="button"
                          className="btn-icon btn-icon-danger"
                          aria-label={bi(`Delete ${sc.appState.name}`, `Apagar ${sc.appState.name}`)}
                          onClick={() =>
                            setConfirmDelete({
                              title: bi(`Delete scene "${sc.appState.name}"?`, `Apagar cenário "${sc.appState.name}"?`),
                              description: bi(
                                `Removes scenes/${sc.id}.json from the project.`,
                                `Remove scenes/${sc.id}.json do projeto.`
                              ),
                              onConfirm: async () => {
                                await window.studioAPI.projects.deleteScene(
                                  catalog.project.id,
                                  sc.id,
                                  false
                                );
                                await loadProjectData(catalog.project.id);
                                onNotify(bi(`Scene "${sc.appState.name}" removed.`, `Cenário "${sc.appState.name}" removido.`));
                              }
                            })
                          }
                        >
                          ✕
                        </button>
                      </StudioTooltip>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {scope === "project" && catalog && projectTab === "story_scenes" && (() => {
          const items = catalog.storyScenes.filter(
            (st) =>
              !q ||
              st.appState.title.toLowerCase().includes(q) ||
              st.id.toLowerCase().includes(q)
          );
          if (items.length === 0) {
            return renderEmptyState(
              bi("No story scenes / interactions registered", "Nenhuma cena / interação cadastrada"),
              bi(
                "Dynamic scenes and interactions created in the Projects tab appear here.",
                "Cenas dinâmicas e interações criadas na aba Projetos aparecem aqui."
              )
            );
          }
          return (
            <div className="lib-card-grid">
              {items.map((st) => (
                <div key={st.id} className="lib-item-card">
                  <div className="lib-card-top">
                    <div className="lib-card-avatar">🎬</div>
                    <div className="lib-card-title-col">
                      <div className="lib-card-title-row">
                        <span className="lib-card-title" title={st.appState.title}>{st.appState.title}</span>
                        <span className="proj-engine-chip">{st.appState.category}</span>
                      </div>
                      <span className="lib-card-id">{st.id}</span>
                    </div>
                  </div>
                  <div className="lib-card-tags">
                    {[...st.appState.poseTags, ...st.appState.contextTags].join(", ") || (
                      <em>{bi("No tags", "Sem tags")}</em>
                    )}
                  </div>
                  <div className="lib-card-meta">
                    {bi(
                      `${st.appState.participantIds.length} participant(s) · ${st.appState.recommendedMode}`,
                      `${st.appState.participantIds.length} participante(s) · ${st.appState.recommendedMode}`
                    )}
                  </div>
                  <div className="lib-card-actions">
                    <div className="lib-card-actions-main">
                      <StudioTooltip
                        title={bi("Send to External App", "Enviar para App Externo")}
                        text={bi("Queues this scene for the External App.", "Enfileira esta cena para o App Externo.")}
                      >
                        <button
                          type="button"
                          className="small btn-ghost"
                          onClick={async () => {
                            try {
                              await window.studioAPI.projects.queueExportToApp(
                                catalog.project.id,
                                "story_scene",
                                st.id,
                                "upsert",
                                { id: st.id, ...st.appState }
                              );
                              await loadProjectData(catalog.project.id);
                              onNotify(
                                bi(
                                  `Scene "${st.appState.title}" queued for External App!`,
                                  `Cena "${st.appState.title}" enfileirada para o App Externo!`
                                )
                              );
                            } catch (err: any) {
                              onError(err?.message ?? String(err));
                            }
                          }}
                        >
                          {bi("Send to App", "Enviar p/ App")}
                        </button>
                      </StudioTooltip>
                    </div>
                    <div className="lib-card-actions-icons">
                      <StudioTooltip
                        title={bi("Delete scene", "Apagar cena")}
                        text={bi(
                          `Removes story_scenes/${st.id}.json from the project.`,
                          `Remove story_scenes/${st.id}.json do projeto.`
                        )}
                      >
                        <button
                          type="button"
                          className="btn-icon btn-icon-danger"
                          aria-label={bi(`Delete ${st.appState.title}`, `Apagar ${st.appState.title}`)}
                          onClick={() =>
                            setConfirmDelete({
                              title: bi(`Delete scene "${st.appState.title}"?`, `Apagar cena "${st.appState.title}"?`),
                              description: bi(
                                `Removes story_scenes/${st.id}.json from the project.`,
                                `Remove story_scenes/${st.id}.json do projeto.`
                              ),
                              onConfirm: async () => {
                                await window.studioAPI.projects.deleteStoryScene(
                                  catalog.project.id,
                                  st.id,
                                  false
                                );
                                await loadProjectData(catalog.project.id);
                                onNotify(bi(`Scene "${st.appState.title}" removed.`, `Cena "${st.appState.title}" removida.`));
                              }
                            })
                          }
                        >
                          ✕
                        </button>
                      </StudioTooltip>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {scope === "project" && catalog && projectTab === "exports_cleanup" && (
          <div className="lib-exports-grid">
            {/* Card 1: Faxina de Variantes Não-Oficiais */}
            <div className="section-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="section-header">
                <span className="section-title">
                  {bi("🧹 Non-Official Variant Cleanup", "🧹 Faxina de Variantes Não-Oficiais")}
                </span>
              </div>
              <p className="proj-muted-hint" style={{ margin: 0 }}>
                {bi(
                  "Removes from disk (",
                  "Remove do disco ("
                )}
                <code>assets/</code>
                {bi(
                  ") only extra or discarded variants that are neither official nor used as a master face, preserving 100% of ",
                  ") apenas variantes extras ou descartadas que não são oficiais nem usadas como rosto mestre, preservando 100% das imagens "
                )}
                <strong>{bi("★ Official", "★ Oficiais")}</strong>
                {bi(" images and updating ", " e atualizando ")}
                <code>studio_manifest.json</code>.
              </p>
              <div className="proj-connect-kv">
                <div>
                  <span className="proj-sub-label">
                    {bi("Protected ★ Official Slots", "Slots ★ Oficiais Protegidos")}
                  </span>
                  <strong>{cleanupStats.totalOfficial}</strong>
                </div>
                <div>
                  <span className="proj-sub-label">
                    {bi("Extra / Non-Official Variants", "Variantes Extras / Não-Oficiais")}
                  </span>
                  <strong>{cleanupStats.totalNonOfficial}</strong>
                </div>
              </div>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={keepLatestIfNoOfficial}
                  onChange={(e) => setKeepLatestIfNoOfficial(e.target.checked)}
                />
                <span>
                  {bi(
                    "Keep the latest variant in slots that don't have a ★ Official yet",
                    "Manter a variante mais recente em slots que ainda não têm ★ Oficial"
                  )}
                </span>
              </label>
              <div>
                <button
                  type="button"
                  className="primary"
                  disabled={cleaningUp}
                  onClick={() => void handleRunCleanup()}
                >
                  {cleaningUp
                    ? bi("Cleaning up...", "Limpando...")
                    : bi(
                        "🧹 Clean Up Non-Official Variants (Keep ★ Officials)",
                        "🧹 Limpar Variantes Não-Oficiais (Preservar ★ Oficiais)"
                      )}
                </button>
              </div>
            </div>

            {/* Card 2: Fila de Exportações para App Externo */}
            <div className="section-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="section-header" style={{ flexWrap: "wrap", gap: 6 }}>
                <StudioTooltip tooltipKey="proj_exports_queue">
                  <span className="section-title">
                    {bi(
                      `📤 External App Export Queue (${exportsList.length})`,
                      `📤 Fila de Exportação para App Externo (${exportsList.length})`
                    )}
                  </span>
                </StudioTooltip>
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <div className="mode-segmented" role="tablist">
                    <button
                      type="button"
                      className={`mode-seg-btn ${exportsFilter === "all" ? "active" : ""}`}
                      onClick={() => setExportsFilter("all")}
                    >
                      {bi("All", "Todas")}
                    </button>
                    <button
                      type="button"
                      className={`mode-seg-btn ${exportsFilter === "pending" ? "active" : ""}`}
                      onClick={() => setExportsFilter("pending")}
                    >
                      {bi("Pending", "Pendentes")} ({exportsList.filter((e) => e.status === "pending").length})
                    </button>
                    <button
                      type="button"
                      className={`mode-seg-btn ${exportsFilter === "acknowledged" ? "active" : ""}`}
                      onClick={() => setExportsFilter("acknowledged")}
                    >
                      {bi("Saved in Game", "Salvos no Jogo")} ({exportsList.filter((e) => e.status === "acknowledged").length})
                    </button>
                  </div>
                  {exportsList.some((e) => e.status === "acknowledged") && (
                    <button
                      type="button"
                      className="small"
                      onClick={async () => {
                        const res = await window.studioAPI.projects.clearAcknowledgedExports(
                          catalog.project.id
                        );
                        await loadProjectData(catalog.project.id);
                        onNotify(
                          bi(
                            `${res.removedCount} already-saved record(s) cleared from history.`,
                            `${res.removedCount} registro(s) já salvos limpos do histórico.`
                          )
                        );
                      }}
                    >
                      {bi("Clear saved history", "Limpar histórico de já salvos")}
                    </button>
                  )}
                </div>
              </div>
              {(() => {
                const visibleExports = exportsList.filter((e) =>
                  exportsFilter === "all" ? true : e.status === exportsFilter
                );
                if (visibleExports.length === 0) {
                  return (
                    <div className="proj-muted-hint">
                      {bi("No exports in this filter.", "Nenhuma exportação neste filtro.")}
                    </div>
                  );
                }
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 420, overflowY: "auto" }}>
                    {visibleExports.map((exp) => {
                      const catLabel =
                        exp.ackDetails?.category ||
                        (typeof exp.payload?.category === "string"
                          ? exp.payload.category
                          : typeof exp.payload?.layer === "string"
                            ? exp.payload.layer
                            : undefined);
                      return (
                        <div key={exp.exportId} className="lib-export-row">
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                              <span
                                className={`proj-status-badge ${
                                  exp.status === "pending" ? "review" : "official"
                                }`}
                              >
                                {exp.status === "pending"
                                  ? bi("⏳ Pending (waiting for app)", "⏳ Pendente (aguardando app)")
                                  : bi("✓ Saved in Game", "✓ Salvo no Jogo")}
                              </span>
                              <strong>
                                {exp.entityType} · {exp.entityId}
                              </strong>
                              {catLabel && (
                                <span className="proj-category-badge">{catLabel}</span>
                              )}
                            </div>
                            <div className="proj-muted-hint">
                              {bi("Sent:", "Enviado:")}{" "}
                              {new Date(exp.createdAt).toLocaleString(lang === "en" ? "en-US" : "pt-BR")}
                              {exp.acknowledgedAt && (
                                <>
                                  {" "}· {bi("Acknowledged:", "Confirmado:")}{" "}
                                  {new Date(exp.acknowledgedAt).toLocaleTimeString(lang === "en" ? "en-US" : "pt-BR")}
                                </>
                              )}
                              {exp.ackDetails?.savedTo && (
                                <> · {bi("File:", "Arquivo:")} <code>{exp.ackDetails.savedTo}</code></>
                              )}
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 4 }}>
                            <button
                              type="button"
                              className="small"
                              onClick={async () => {
                                await navigator.clipboard.writeText(JSON.stringify(exp, null, 2));
                                onNotify(bi("Export JSON copied!", "JSON da exportação copiado!"));
                              }}
                            >
                              📋 JSON
                            </button>
                            <button
                              type="button"
                              className="small proj-btn-reject"
                              onClick={async () => {
                                await window.studioAPI.projects.deleteExportItem(
                                  catalog.project.id,
                                  exp.exportId
                                );
                                await loadProjectData(catalog.project.id);
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </div>

      {/* === MODAL: EDIÇÃO RÁPIDA (ESTÚDIO LIVRE) === */}
      {quickEdit && (
        <div className="modal-backdrop" onClick={() => setQuickEdit(null)}>
          <div className="modal-card" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{bi(`✏️ Edit — ${quickEdit.name}`, `✏️ Editar — ${quickEdit.name}`)}</h3>
              <button type="button" className="small" onClick={() => setQuickEdit(null)}>
                ✕
              </button>
            </div>
            <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="field">
                <label>{bi("Name", "Nome")}</label>
                <input
                  type="text"
                  value={quickEdit.name}
                  onChange={(e) => setQuickEdit({ ...quickEdit, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>
                  {quickEdit.category === "characters"
                    ? bi("Hair / Identity (Tags)", "Cabelo / Identidade (Tags)")
                    : quickEdit.category === "styles"
                      ? bi("Positive Prefix", "Prefixo Positivo")
                      : "Tags"}
                </label>
                <textarea
                  rows={3}
                  value={quickEdit.field1}
                  onChange={(e) => setQuickEdit({ ...quickEdit, field1: e.target.value })}
                />
              </div>
              {quickEdit.category === "characters" && (
                <>
                  <div className="field">
                    <label>{bi("Face (Tags)", "Rosto (Tags)")}</label>
                    <input
                      type="text"
                      value={quickEdit.field2}
                      onChange={(e) => setQuickEdit({ ...quickEdit, field2: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>{bi("Body (Tags)", "Corpo (Tags)")}</label>
                    <input
                      type="text"
                      value={quickEdit.field3}
                      onChange={(e) => setQuickEdit({ ...quickEdit, field3: e.target.value })}
                    />
                  </div>
                </>
              )}
              {(quickEdit.category === "characters" || quickEdit.category === "styles") && (
                <div className="field">
                  <label>{bi("Negative", "Negativo")}</label>
                  <textarea
                    rows={2}
                    value={quickEdit.negative}
                    onChange={(e) => setQuickEdit({ ...quickEdit, negative: e.target.value })}
                  />
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" onClick={() => setQuickEdit(null)}>
                {bi("Cancel", "Cancelar")}
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => void handleSaveQuickEdit()}
              >
                {bi("Save Changes", "Salvar Alterações")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === MODAL: EXPORTAR DO ESTÚDIO LIVRE -> PROJETO === */}
      {exportModal && (
        <div className="modal-backdrop" onClick={() => setExportModal(null)}>
          <div className="modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                {bi(
                  `➡️ Export to Project — ${exportModal.entityName}`,
                  `➡️ Exportar para Projeto — ${exportModal.entityName}`
                )}
              </h3>
              <button type="button" className="small" onClick={() => setExportModal(null)}>
                ✕
              </button>
            </div>
            <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="field">
                <label>{bi("Target Project", "Projeto Destino")}</label>
                <select
                  value={exportTargetProjId}
                  onChange={(e) => setExportTargetProjId(e.target.value)}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.id})
                    </option>
                  ))}
                </select>
              </div>

              {exportModal.entityType === "outfit" && exportTargetCatalog && (
                <>
                  <div className="field">
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <StudioTooltip tooltipKey="proj_outfit_category">
                        <label>{bi("Category / Tab in Project", "Categoria / Aba no Projeto")}</label>
                      </StudioTooltip>
                      {exportLayerSuggestedReason && (
                        <span className="proj-new-badge" title={`Match: ${exportLayerSuggestedReason}`}>
                          {bi("Suggested from tags", "Sugerido pelas tags")}
                        </span>
                      )}
                    </div>
                    <select
                      value={exportOutfitLayer}
                      onChange={(e) => {
                        setExportOutfitLayer(e.target.value);
                        setExportLayerSuggestedReason(undefined);
                      }}
                    >
                      {getEffectiveOutfitCategories(exportTargetCatalog.project).map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label} ({cat.id})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label>{bi("Also link to characters (optional)", "Vincular também aos personagens (opcional)")}</label>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {exportTargetCatalog.characters.map((ch) => {
                        const active = exportTargetCharIds.includes(ch.id);
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            className="chip proj-chip-toggle"
                            style={
                              active
                                ? { borderColor: "#6366f1", background: "rgba(99,102,241,0.32)" }
                                : undefined
                            }
                            onClick={() =>
                              setExportTargetCharIds((prev) =>
                                prev.includes(ch.id)
                                  ? prev.filter((id) => id !== ch.id)
                                  : [...prev, ch.id]
                              )
                            }
                          >
                            {active ? "✓ " : "+ "}
                            {ch.appState.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={exportQueueExternal}
                  onChange={(e) => setExportQueueExternal(e.target.checked)}
                />
                <span>
                  {bi(
                    "Also queue for External App (exports.json + WS)",
                    "Também enfileirar envio para o App Externo (exports.json + WS)"
                  )}
                </span>
              </label>
            </div>
            <div className="modal-footer">
              <button type="button" onClick={() => setExportModal(null)}>
                {bi("Cancel", "Cancelar")}
              </button>
              <button
                type="button"
                className="primary"
                disabled={exporting || !exportTargetProjId}
                onClick={() => void handleConfirmExportToProject()}
              >
                {exporting
                  ? bi("Exporting...", "Exportando...")
                  : bi("Confirm Export", "Confirmar Exportação")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === MODAL: CONFIRMAÇÃO DE EXCLUSÃO SEGURA === */}
      {confirmDelete && (
        <div className="modal-backdrop" onClick={() => setConfirmDelete(null)}>
          <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{confirmDelete.title}</h3>
              <button type="button" className="small" onClick={() => setConfirmDelete(null)}>
                ✕
              </button>
            </div>
            <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <p style={{ margin: 0, fontSize: 13 }}>{confirmDelete.description}</p>
              {confirmDelete.warning && <div className="pp-warning">{confirmDelete.warning}</div>}
            </div>
            <div className="modal-footer">
              <button type="button" onClick={() => setConfirmDelete(null)}>
                {bi("Cancel", "Cancelar")}
              </button>
              <button
                type="button"
                className="proj-btn-reject"
                disabled={deleting}
                onClick={() => void executeConfirmedDelete()}
              >
                {deleting
                  ? bi("Deleting...", "Apagando...")
                  : bi("Confirm Delete", "Confirmar Exclusão")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
