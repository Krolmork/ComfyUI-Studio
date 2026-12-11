import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActiveProjectSlotTarget,
  BridgeJobRecord,
  BridgeStatus,
  CharacterProfile,
  ConnectedProjectConfig,
  DetectedExternalProject,
  LoraCatalogFile,
  LutCatalogItem,
  OnlineTranslatorProvider,
  ProjectAppType,
  ProjectCatalog,
  ProjectCharacterRecord,
  ProjectConnectionMode,
  ProjectResolutionPolicy,
  ProjectSceneRecord,
  ProjectStorySceneRecord,
  sanitizeProjectSlug,
  SceneProfile,
  StyleProfile,
  TagEngineStatus,
  UpscalerCatalogItem
} from "../../../shared/types";
import { TOOLTIPS_PT_BR } from "../../data/tooltipsPtBr";
import { StudioTooltip } from "../common/StudioTooltip";
import { ProjectCharactersView } from "./ProjectCharactersView";
import { ProjectLiveQueueView } from "./ProjectLiveQueueView";
import { ProjectScenesView } from "./ProjectScenesView";
import { ProjectSettingsView } from "./ProjectSettingsView";
import { ProjectStoryScenesView } from "./ProjectStoryScenesView";

export interface OpenProjectSlotPayload {
  target: ActiveProjectSlotTarget;
  character?: ProjectCharacterRecord;
  scene?: ProjectSceneRecord;
  storyScene?: ProjectStorySceneRecord;
  styleId: string;
  existingImageUrl?: string;
  openInImg2Img?: boolean;
}

export interface ProjectsWorkspaceProps {
  bridgeStatus: BridgeStatus | null;
  styles: StyleProfile[];
  studioCharacters: CharacterProfile[];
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
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
  onPendingCountChange?: (count: number) => void;
  onOpenSlotInFreeStudio: (payload: OpenProjectSlotPayload) => void | Promise<void>;
}

type ProjectSubTab = "characters" | "scenes" | "story_scenes" | "queue" | "settings";

export const ProjectsWorkspace: React.FC<ProjectsWorkspaceProps> = ({
  bridgeStatus,
  styles,
  studioCharacters,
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
  onNotify,
  onError,
  onPendingCountChange,
  onOpenSlotInFreeStudio
}) => {
  const [projects, setProjects] = useState<ConnectedProjectConfig[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [catalog, setCatalog] = useState<ProjectCatalog | null>(null);
  const [jobs, setJobs] = useState<BridgeJobRecord[]>([]);
  const [activeTab, setActiveTab] = useState<ProjectSubTab>("characters");
  const [loading, setLoading] = useState(false);
  const [syncingMirror, setSyncingMirror] = useState(false);

  // Modal + Novo Projeto
  const [showNewModal, setShowNewModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [newAppType, setNewAppType] = useState<ProjectAppType>("dark_ages_chronicle");
  const [newDefaultStyleId, setNewDefaultStyleId] = useState(
    styles.find((s) => s.id === "illustrious_anime_wai_v170")?.id ?? styles[0]?.id ?? ""
  );
  const [newPolicy, setNewPolicy] = useState<ProjectResolutionPolicy>("fallback_and_queue");
  const [newMirrorDir, setNewMirrorDir] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);

  // Assistente Universal: Conectar Pasta de Jogo / App (V1.3.3)
  const [detectedProject, setDetectedProject] = useState<DetectedExternalProject | null>(null);
  const [writeManifestOnConnect, setWriteManifestOnConnect] = useState(true);
  const [connectingDetected, setConnectingDetected] = useState(false);

  const selectedProjectIdRef = useRef(selectedProjectId);
  selectedProjectIdRef.current = selectedProjectId;

  const bridgePort = bridgeStatus?.port ?? 18189;

  const loadJobs = useCallback(async () => {
    try {
      const list = await window.studioAPI.projects.listJobs();
      setJobs(list);
    } catch {
      // ignora
    }
  }, []);

  const loadCatalog = useCallback(async (projId: string) => {
    if (!projId) {
      setCatalog(null);
      return;
    }
    try {
      const cat = await window.studioAPI.projects.getCatalog(projId);
      setCatalog(cat);
      onPendingCountChange?.(cat.stats.pendingReviewSlots);
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  }, [onError, onPendingCountChange]);

  const loadProjects = useCallback(async (preferredId?: string) => {
    setLoading(true);
    try {
      const list = await window.studioAPI.projects.list();
      setProjects(list);
      const nextId =
        (preferredId && list.some((p) => p.id === preferredId) ? preferredId : "") ||
        (selectedProjectIdRef.current && list.some((p) => p.id === selectedProjectIdRef.current)
          ? selectedProjectIdRef.current
          : list[0]?.id ?? "");
      setSelectedProjectId(nextId);
      if (nextId) {
        await loadCatalog(nextId);
      } else {
        setCatalog(null);
        onPendingCountChange?.(0);
      }
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setLoading(false);
    }
  }, [loadCatalog, onError, onPendingCountChange]);

  useEffect(() => {
    void loadProjects();
    void loadJobs();
  }, [loadProjects, loadJobs]);

  // Atualização em tempo real via eventos da Bridge (sem F5)
  useEffect(() => {
    const unsub = window.studioAPI.projects.onBridgeEvent((ev) => {
      if (ev.type === "project.registered") {
        void loadProjects(ev.projectId);
        return;
      }

      if (
        ev.type === "job.queued" ||
        ev.type === "job.progress" ||
        ev.type === "job.completed" ||
        ev.type === "job.failed"
      ) {
        const jobPayload = ev.payload?.job as BridgeJobRecord | undefined;
        if (jobPayload?.jobId) {
          setJobs((prev) => {
            const idx = prev.findIndex((j) => j.jobId === jobPayload.jobId);
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = jobPayload;
              return copy;
            }
            return [jobPayload, ...prev].slice(0, 100);
          });
        } else {
          void loadJobs();
        }
        if (
          (ev.type === "job.completed" || ev.type === "job.failed") &&
          (!ev.projectId || ev.projectId === selectedProjectIdRef.current)
        ) {
          void loadCatalog(selectedProjectIdRef.current);
        }
        return;
      }

      if (
        ev.type === "project.synced" ||
        ev.type === "slot.updated" ||
        ev.type === "entity.updated" ||
        ev.type === "studio.entity_exported" ||
        ev.type === "studio.export_acknowledged"
      ) {
        if (!ev.projectId || ev.projectId === selectedProjectIdRef.current) {
          void loadCatalog(selectedProjectIdRef.current);
        }
      }
    });

    return () => unsub();
  }, [loadCatalog, loadJobs, loadProjects]);

  const activeProject = useMemo(
    () =>
      catalog?.project ??
      projects.find((p) => p.id === selectedProjectId) ??
      null,
    [catalog, projects, selectedProjectId]
  );

  const activeQueueCount = useMemo(
    () => jobs.filter((j) => j.status === "running" || j.status === "queued").length,
    [jobs]
  );

  const handleSelectProject = async (nextId: string) => {
    setSelectedProjectId(nextId);
    await loadCatalog(nextId);
  };

  const handleRequestExternalSync = async () => {
    if (!activeProject) return;
    try {
      const res = await window.studioAPI.projects.requestExternalSync(activeProject.id);
      if (res.wsClients > 0) {
        onNotify(`Pedido de sincronização enviado via WebSocket para ${res.wsClients} cliente(s)!`);
      } else {
        onNotify("Pedido de sync emitido (nenhum cliente WS conectado no momento).");
      }
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  };

  const handleSyncMirror = async () => {
    if (!activeProject) return;
    setSyncingMirror(true);
    try {
      const res = await window.studioAPI.projects.syncMirror(activeProject.id);
      if (res.skipped) {
        onNotify("Defina a pasta 'mirrorDir' em Configurações & Conexão para ativar o Espelho 0ms.");
      } else if (res.ok) {
        onNotify(
          `Espelho 0ms sincronizado: ${res.mirroredCount} slot(s) oficiais (${res.copiedFiles} arquivo(s) copiado(s)).`
        );
      } else {
        onError(res.error || "Falha ao sincronizar Espelho 0ms.");
      }
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setSyncingMirror(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) return;
    const finalSlug = sanitizeProjectSlug(newSlug || cleanName, `proj_${Date.now().toString(36)}`);
    setCreatingProject(true);
    try {
      const created = await window.studioAPI.projects.upsert({
        id: finalSlug,
        name: cleanName,
        appType: newAppType,
        defaultStyleId: newDefaultStyleId || styles[0]?.id || "illustrious_anime_wai_v170",
        resolutionPolicy: newPolicy,
        mirrorDir: newMirrorDir.trim() || undefined
      });
      setShowNewModal(false);
      setNewName("");
      setNewSlug("");
      setSlugTouched(false);
      setNewMirrorDir("");
      await loadProjects(created.id);
      onNotify(`Projeto "${created.name}" criado!`);
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setCreatingProject(false);
    }
  };

  const handlePickNewMirrorDir = async () => {
    try {
      const picked = await window.studioAPI.projects.pickMirrorDir();
      if (picked) setNewMirrorDir(picked);
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  };

  const handleOpenConnectFolderWizard = async () => {
    try {
      const detected = await window.studioAPI.projects.pickAndDetectExternalProject();
      if (!detected) return;
      setDetectedProject(detected);
      setWriteManifestOnConnect(true);
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  };

  const handleConfirmConnectDetected = async () => {
    if (!detectedProject) return;
    setConnectingDetected(true);
    try {
      const res = await window.studioAPI.projects.connectDetectedProject(
        {
          id: detectedProject.id,
          name: detectedProject.name,
          appType: detectedProject.appType,
          connectionMode: detectedProject.connectionMode,
          projectRootDir: detectedProject.projectRootDir,
          mirrorDir: detectedProject.mirrorDir,
          paths: detectedProject.paths,
          taxonomy: detectedProject.taxonomy,
          naming: detectedProject.naming,
          defaultStyleId:
            styles.find((s) => s.id === "illustrious_anime_wai_v170")?.id ??
            styles[0]?.id ??
            "illustrious_anime_wai_v170",
          resolutionPolicy:
            detectedProject.connectionMode === "api_bridge"
              ? "fallback_and_queue"
              : "approved_only"
        },
        writeManifestOnConnect
      );
      setDetectedProject(null);
      await loadProjects(res.project.id);
      onNotify(
        res.manifestPath
          ? `Projeto "${res.project.name}" conectado e comfyui-studio.project.json salvo!`
          : `Projeto "${res.project.name}" conectado!`
      );
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setConnectingDetected(false);
    }
  };

  // Fecha modais do workspace de Projetos com ESC
  useEffect(() => {
    if (!showNewModal && !detectedProject) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        if (detectedProject) setDetectedProject(null);
        else if (showNewModal) setShowNewModal(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showNewModal, detectedProject]);

  return (
    <div className="proj-workspace">
      {/* === CABEÇALHO DO PROJETO === */}
      <div className="proj-topbar">
        <div className="proj-topbar-left">
          <label className="proj-sub-label" htmlFor="proj-select">
            Projeto:
          </label>
          <select
            id="proj-select"
            className="proj-selector"
            value={selectedProjectId}
            onChange={(e) => void handleSelectProject(e.target.value)}
            disabled={projects.length === 0}
          >
            {projects.length === 0 ? (
              <option value="">Nenhum projeto cadastrado</option>
            ) : (
              projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.id})
                </option>
              ))
            )}
          </select>

          <button
            type="button"
            className="small btn-primary"
            onClick={() => {
              setNewDefaultStyleId(
                styles.find((s) => s.id === "illustrious_anime_wai_v170")?.id ??
                  styles[0]?.id ??
                  ""
              );
              setShowNewModal(true);
            }}
          >
            + Novo Projeto
          </button>

          <StudioTooltip
            title={TOOLTIPS_PT_BR.proj_connect_folder.title}
            text={TOOLTIPS_PT_BR.proj_connect_folder.text}
          >
            <button
              type="button"
              className="small btn-secondary"
              onClick={() => void handleOpenConnectFolderWizard()}
            >
              🔌 Conectar Pasta de Jogo / App
            </button>
          </StudioTooltip>

          {catalog && (
            <span className="proj-stats-pill">
              {catalog.stats.characterCount} pers. · {catalog.stats.sceneCount} cen. ·{" "}
              {catalog.stats.officialSlots}/{catalog.stats.totalSlots} oficiais
              {catalog.stats.pendingReviewSlots > 0
                ? ` · ${catalog.stats.pendingReviewSlots} pend.`
                : ""}
            </span>
          )}
        </div>

        <div className="proj-topbar-right">
          <span className={`studio-pill ${bridgeStatus?.running ? "ok" : "danger"}`}>
            <span className={`status-dot ${bridgeStatus?.running ? "online" : "offline"}`} />
            {bridgeStatus?.running
              ? `Online :${bridgePort} · ${bridgeStatus.wsClients} cliente(s) WS`
              : `Bridge Offline :${bridgePort}`}
          </span>

          {activeProject && (
            <>
              {catalog && catalog.pendingExportsCount > 0 && (
                <span
                  className="studio-pill warn"
                  title="Itens criados ou editados no Studio aguardando importação pelo App Externo"
                >
                  📤 {catalog.pendingExportsCount} pend. p/ App
                </span>
              )}
              <StudioTooltip
                title={TOOLTIPS_PT_BR.proj_request_sync.title}
                text={TOOLTIPS_PT_BR.proj_request_sync.text}
              >
                <button
                  type="button"
                  className="small btn-ghost"
                  onClick={() => void handleRequestExternalSync()}
                >
                  🔄 Pedir Sync
                </button>
              </StudioTooltip>
              <StudioTooltip
                title={TOOLTIPS_PT_BR.proj_sync_mirror.title}
                text={TOOLTIPS_PT_BR.proj_sync_mirror.text}
              >
                <button
                  type="button"
                  className="small btn-secondary"
                  disabled={syncingMirror}
                  onClick={() => void handleSyncMirror()}
                >
                  {syncingMirror ? "Sincronizando..." : "Sincronizar Espelho 0ms"}
                </button>
              </StudioTooltip>
            </>
          )}

          <button
            type="button"
            className="small"
            disabled={loading}
            onClick={() => void loadProjects(selectedProjectId)}
            title="Recarregar projetos e catálogo do disco"
          >
            ↻
          </button>
        </div>
      </div>

      {/* === SUB-ABAS DO PROJETO === */}
      {activeProject && (
        <div className="proj-subtabs-bar">
          <button
            type="button"
            className={`proj-subtab ${activeTab === "characters" ? "active" : ""}`}
            onClick={() => setActiveTab("characters")}
          >
            Personagens
            {catalog && <span className="tab-badge">{catalog.characters.length}</span>}
          </button>
          <button
            type="button"
            className={`proj-subtab ${activeTab === "scenes" ? "active" : ""}`}
            onClick={() => setActiveTab("scenes")}
          >
            Cenários & Estações
            {catalog && <span className="tab-badge">{catalog.scenes.length}</span>}
          </button>
          <button
            type="button"
            className={`proj-subtab ${activeTab === "story_scenes" ? "active" : ""}`}
            onClick={() => setActiveTab("story_scenes")}
          >
            Cenas & Interações
            {catalog && <span className="tab-badge">{catalog.storyScenes.length}</span>}
          </button>
          <button
            type="button"
            className={`proj-subtab ${activeTab === "queue" ? "active" : ""}`}
            onClick={() => setActiveTab("queue")}
          >
            Fila ao Vivo
            {activeQueueCount > 0 && (
              <span className="tab-badge warn">{activeQueueCount}</span>
            )}
          </button>
          <button
            type="button"
            className={`proj-subtab ${activeTab === "settings" ? "active" : ""}`}
            onClick={() => setActiveTab("settings")}
          >
            Configurações & Conexão
          </button>
        </div>
      )}

      {/* === CONTEÚDO DA SUB-ABA === */}
      <div className="proj-body">
        {!activeProject ? (
          <div className="proj-empty-canvas">
            <h2>Projetos Conectados & Studio Bridge</h2>
            <p>
              Crie um projeto conectado para organizar personagens (Roupas × Estados), cenários, direção de arte isolada e espelhamento local em 0ms sem misturar com o Estúdio Livre.
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
              <button
                type="button"
                className="primary"
                onClick={() => void handleOpenConnectFolderWizard()}
              >
                🔌 Conectar Pasta de Jogo / App
              </button>
              <button
                type="button"
                onClick={() => setShowNewModal(true)}
              >
                + Criar Projeto Manualmente
              </button>
            </div>
          </div>
        ) : (
          <>
            {activeTab === "characters" && (
              <ProjectCharactersView
                project={activeProject}
                characters={catalog?.characters ?? []}
                bridgePort={bridgePort}
                styles={styles}
                studioCharacters={studioCharacters}
                availableLoras={availableLoras}
                loraCatalog={loraCatalog}
                availableSams={availableSams}
                availableUpscalers={availableUpscalers}
                upscalersCatalog={upscalersCatalog}
                availableLuts={availableLuts}
                lutsCatalog={lutsCatalog}
                tagStatus={tagStatus}
                jobs={jobs}
                translatorProvider={translatorProvider}
                onRefreshCatalog={() => loadCatalog(activeProject.id)}
                onNotify={onNotify}
                onError={onError}
                onOpenSlotInFreeStudio={onOpenSlotInFreeStudio}
              />
            )}

            {activeTab === "scenes" && (
              <ProjectScenesView
                project={activeProject}
                scenes={catalog?.scenes ?? []}
                bridgePort={bridgePort}
                styles={styles}
                studioScenes={studioScenes}
                availableLoras={availableLoras}
                loraCatalog={loraCatalog}
                availableSams={availableSams}
                availableUpscalers={availableUpscalers}
                upscalersCatalog={upscalersCatalog}
                availableLuts={availableLuts}
                lutsCatalog={lutsCatalog}
                tagStatus={tagStatus}
                translatorProvider={translatorProvider}
                jobs={jobs}
                onRefreshCatalog={() => loadCatalog(activeProject.id)}
                onNotify={onNotify}
                onError={onError}
                onOpenSlotInFreeStudio={onOpenSlotInFreeStudio}
              />
            )}

            {activeTab === "story_scenes" && (
              <ProjectStoryScenesView
                project={activeProject}
                storyScenes={catalog?.storyScenes ?? []}
                characters={catalog?.characters ?? []}
                scenes={catalog?.scenes ?? []}
                bridgePort={bridgePort}
                styles={styles}
                availableLoras={availableLoras}
                loraCatalog={loraCatalog}
                availableSams={availableSams}
                availableUpscalers={availableUpscalers}
                upscalersCatalog={upscalersCatalog}
                availableLuts={availableLuts}
                lutsCatalog={lutsCatalog}
                tagStatus={tagStatus}
                translatorProvider={translatorProvider}
                jobs={jobs}
                onRefreshCatalog={() => loadCatalog(activeProject.id)}
                onNotify={onNotify}
                onError={onError}
                onOpenSlotInFreeStudio={onOpenSlotInFreeStudio}
              />
            )}

            {activeTab === "queue" && (
              <ProjectLiveQueueView
                jobs={jobs}
                activeProjectId={activeProject.id}
                onRefreshJobs={loadJobs}
              />
            )}

            {activeTab === "settings" && (
              <ProjectSettingsView
                project={activeProject}
                bridgeStatus={bridgeStatus}
                styles={styles}
                availableSams={availableSams}
                availableUpscalers={availableUpscalers}
                upscalersCatalog={upscalersCatalog}
                availableLuts={availableLuts}
                lutsCatalog={lutsCatalog}
                onSaved={async (updated) => {
                  await loadProjects(updated.id);
                }}
                onSyncMirror={handleSyncMirror}
                syncingMirror={syncingMirror}
                onNotify={onNotify}
                onError={onError}
              />
            )}
          </>
        )}
      </div>

      {/* === MODAL: + NOVO PROJETO === */}
      {showNewModal && (
        <div className="modal-backdrop" onClick={() => setShowNewModal(false)}>
          <div className="modal-card" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>+ Novo Projeto Conectado</h3>
              <button type="button" className="small" onClick={() => setShowNewModal(false)}>
                ✕
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateProject(e)}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div className="row-2">
                  <div className="field">
                    <label>Nome do Projeto</label>
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewName(val);
                        if (!slugTouched) {
                          setNewSlug(sanitizeProjectSlug(val));
                        }
                      }}
                      placeholder="Ex.: Dark Ages Chronicle"
                      required
                    />
                  </div>
                  <div className="field">
                    <label>ID / Slug (URL & Pasta)</label>
                    <input
                      type="text"
                      value={newSlug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setNewSlug(e.target.value);
                      }}
                      placeholder="dark_ages_chronicle"
                      required
                    />
                  </div>
                </div>

                <div className="row-2">
                  <div className="field">
                    <label>Tipo de App</label>
                    <select
                      value={newAppType}
                      onChange={(e) => setNewAppType(e.target.value as ProjectAppType)}
                    >
                      <option value="dark_ages_chronicle">Dark Ages Chronicle</option>
                      <option value="renpy">Ren'Py</option>
                      <option value="rpgmaker">RPG Maker</option>
                      <option value="godot">Godot</option>
                      <option value="custom">Outro</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Estilo Padrão</label>
                    <select
                      value={newDefaultStyleId}
                      onChange={(e) => setNewDefaultStyleId(e.target.value)}
                    >
                      {styles.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} [{s.family.toUpperCase()}]
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="field">
                  <label>Política de Resolução</label>
                  <select
                    value={newPolicy}
                    onChange={(e) => setNewPolicy(e.target.value as ProjectResolutionPolicy)}
                  >
                    <option value="fallback_and_queue">Fallback 0ms + Fila em Background</option>
                    <option value="on_demand">Sob Demanda (Gera Imediatamente)</option>
                    <option value="approved_only">Somente Aprovados (Sem GPU Automática)</option>
                  </select>
                </div>

                <div className="field">
                  <label>Pasta de Espelhamento 0ms (Opcional)</label>
                  <div className="proj-mirror-row">
                    <input
                      type="text"
                      value={newMirrorDir}
                      onChange={(e) => setNewMirrorDir(e.target.value)}
                      placeholder="Ex.: C:\Path\To\YourGame\assets\studio_mirror"
                    />
                    <button
                      type="button"
                      className="small"
                      onClick={() => void handlePickNewMirrorDir()}
                    >
                      Escolher Pasta
                    </button>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" onClick={() => setShowNewModal(false)}>
                  Cancelar
                </button>
                <button type="submit" className="primary" disabled={creatingProject}>
                  {creatingProject ? "Criando..." : "Criar Projeto"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* === MODAL: ASSISTENTE UNIVERSAL — CONECTAR PASTA DE JOGO / APP (V1.3.3) === */}
      {detectedProject && (
        <div className="modal-backdrop" onClick={() => setDetectedProject(null)}>
          <div className="modal-card" style={{ maxWidth: 580 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>🔌 Conectar Pasta de Jogo / App</h3>
              <button type="button" className="small" onClick={() => setDetectedProject(null)}>
                ✕
              </button>
            </div>
            <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="ok-banner" style={{ margin: 0 }}>
                <strong>Engine Detectada:</strong> {detectedProject.engineLabel}{" "}
                ({detectedProject.detectedSource === "manifest"
                  ? "via comfyui-studio.project.json"
                  : "detecção automática da estrutura"})
              </div>
              <div className="proj-muted-hint">
                Pasta: <code>{detectedProject.projectRootDir}</code>
              </div>

              <div className="row-2">
                <div className="field">
                  <label>Nome do Projeto</label>
                  <input
                    type="text"
                    value={detectedProject.name}
                    onChange={(e) =>
                      setDetectedProject({ ...detectedProject, name: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label>Modo de Conexão</label>
                  <select
                    value={detectedProject.connectionMode}
                    onChange={(e) =>
                      setDetectedProject({
                        ...detectedProject,
                        connectionMode: e.target.value as ProjectConnectionMode
                      })
                    }
                  >
                    <option value="api_bridge">API em Tempo Real (REST + WebSocket :18189)</option>
                    <option value="folder_sync">Pasta Direta (Ren'Py / RPG Maker / Godot / Unity)</option>
                  </select>
                </div>
              </div>

              <div className="row-2">
                <div className="field">
                  <label>Pasta de Sprites (relativa à raiz)</label>
                  <input
                    type="text"
                    value={detectedProject.paths.spritesDir ?? ""}
                    onChange={(e) =>
                      setDetectedProject({
                        ...detectedProject,
                        paths: { ...detectedProject.paths, spritesDir: e.target.value }
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label>Pasta de Cenários / Fundos</label>
                  <input
                    type="text"
                    value={detectedProject.paths.sceneryDir ?? ""}
                    onChange={(e) =>
                      setDetectedProject({
                        ...detectedProject,
                        paths: { ...detectedProject.paths, sceneryDir: e.target.value }
                      })
                    }
                  />
                </div>
              </div>

              <div className="field">
                <label>Categorias de Roupas Detectadas</label>
                <div className="chips">
                  {detectedProject.taxonomy.outfitCategories.map((c) => (
                    <span
                      key={c.id}
                      className="proj-category-badge"
                      style={c.color ? { borderColor: c.color, color: c.color } : undefined}
                    >
                      {c.label} ({c.id})
                    </span>
                  ))}
                </div>
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={writeManifestOnConnect}
                  onChange={(e) => setWriteManifestOnConnect(e.target.checked)}
                />
                <span>
                  Salvar manifesto portátil <code>comfyui-studio.project.json</code> na raiz do projeto
                </span>
              </label>
            </div>
            <div className="modal-footer">
              <button type="button" onClick={() => setDetectedProject(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className="primary"
                disabled={connectingDetected}
                onClick={() => void handleConfirmConnectDetected()}
              >
                {connectingDetected ? "Conectando..." : "Conectar & Salvar Manifesto"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
