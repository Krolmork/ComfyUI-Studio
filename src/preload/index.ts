import { contextBridge, ipcRenderer } from "electron";
import {
  AppConfig,
  AppLanguage,
  BackupExportOptions,
  BackupExportResult,
  BackupInspectResult,
  BackupRestoreResult,
  BridgeJobRecord,
  BridgeStatus,
  BridgeWsEvent,
  CharacterLookupDetails,
  CharacterLookupMode,
  CharacterSearchResponse,
  ComfySystemInfo,
  ConnectedProjectConfig,
  DesktopShortcutResult,
  DetectedExternalProject,
  ExportImageRequest,
  ExportImageResult,
  GalleryEntry,
  GalleryListResult,
  GalleryQueryFilters,
  GalleryScanResult,
  GeneratedImageInfo,
  GenerationProgressEvent,
  GenerationRequest,
  ImageReadProgressEvent,
  ImageReadRequest,
  ImageReadResult,
  LibraryData,
  LlmCheckResult,
  LoraCatalogEntry,
  LoraCatalogEntryPatch,
  LoraCatalogFile,
  LoraCatalogSyncResult,
  NetworkLogEntry,
  OnlineTranslateRequest,
  OnlineTranslateResult,
  PickedImageFile,
  PortraitCatalog,
  ProjectCatalog,
  ProjectCharacterOutfitAppState,
  ProjectCharacterRecord,
  ProjectCharacterStateAppState,
  ProjectCharacterStudioDirection,
  ProjectCleanupResult,
  ProjectCommitImageToSlotInput,
  ProjectEntityKind,
  ProjectExportAction,
  ProjectExportEntityType,
  ProjectExportItem,
  ProjectFaceRefPickResult,
  ProjectOutfitCatalogEntry,
  ProjectResolveRequest,
  ProjectResolveResponse,
  ProjectSceneRecord,
  ProjectSceneStateAppState,
  ProjectSceneStationAppState,
  ProjectSceneStudioDirection,
  ProjectSlotApproveInput,
  ProjectSlotRecord,
  ProjectSlotRejectInput,
  ProjectSlotVariant,
  ProjectStorySceneDirection,
  ProjectStorySceneRecord,
  ProjectSyncCharacterInput,
  ProjectSyncMirrorResponse,
  ProjectSyncSceneInput,
  ProjectSyncStorySceneInput,
  PromptConvertRequest,
  PromptConvertResult,
  RefImageResult,
  RelatedTagEntry,
  StudioFaceRefItem,
  TagEngineStatus,
  TagEntry,
  UpsertProjectInput,
  Wd14Info
} from "../shared/types";

export interface StudioProjectsAPI {
  getBridgeStatus: () => Promise<BridgeStatus>;
  restartBridge: () => Promise<BridgeStatus>;
  list: () => Promise<ConnectedProjectConfig[]>;
  get: (projectId: string) => Promise<ConnectedProjectConfig | null>;
  upsert: (config: UpsertProjectInput) => Promise<ConnectedProjectConfig>;
  getCatalog: (projectId: string) => Promise<ProjectCatalog>;
  updateCharacterDirection: (
    projectId: string,
    entityId: string,
    patch: Partial<ProjectCharacterStudioDirection>
  ) => Promise<ProjectCharacterRecord>;
  updateSceneDirection: (
    projectId: string,
    entityId: string,
    patch: Partial<ProjectSceneStudioDirection>
  ) => Promise<ProjectSceneRecord>;
  linkStudioEntity: (
    projectId: string,
    targetType: "character" | "scene",
    entityId: string,
    linkedStudioId?: string
  ) => Promise<ProjectCharacterRecord | ProjectSceneRecord>;
  approveSlot: (
    projectId: string,
    input: ProjectSlotApproveInput
  ) => Promise<{
    slot: ProjectSlotRecord;
    variant: ProjectSlotVariant;
    fileUrl: string;
  }>;
  rejectSlot: (
    projectId: string,
    input: ProjectSlotRejectInput
  ) => Promise<{
    slot: ProjectSlotRecord;
    deletedFile: boolean;
  }>;
  requestGeneration: (
    projectId: string,
    req: ProjectResolveRequest
  ) => Promise<ProjectResolveResponse>;
  listJobs: (projectId?: string) => Promise<BridgeJobRecord[]>;
  pickMirrorDir: () => Promise<string | null>;
  pickProjectFaceRef: (
    projectId: string,
    entityId?: string
  ) => Promise<ProjectFaceRefPickResult | null>;
  importStudioEntityToProject: (
    projectId: string,
    targetType: "character" | "scene",
    studioEntityId: string
  ) => Promise<ProjectCharacterRecord | ProjectSceneRecord>;
  upsertManualCharacter: (
    projectId: string,
    input: ProjectSyncCharacterInput
  ) => Promise<ProjectCharacterRecord>;
  upsertCharacterOutfit: (
    projectId: string,
    entityId: string,
    outfit: ProjectCharacterOutfitAppState
  ) => Promise<ProjectCharacterRecord>;
  upsertCharacterState: (
    projectId: string,
    entityId: string,
    state: ProjectCharacterStateAppState
  ) => Promise<ProjectCharacterRecord>;
  upsertManualScene: (
    projectId: string,
    input: ProjectSyncSceneInput
  ) => Promise<ProjectSceneRecord>;
  upsertSceneStation: (
    projectId: string,
    entityId: string,
    station: ProjectSceneStationAppState
  ) => Promise<ProjectSceneRecord>;
  upsertSceneState: (
    projectId: string,
    entityId: string,
    state: ProjectSceneStateAppState
  ) => Promise<ProjectSceneRecord>;
  syncMirror: (projectId: string) => Promise<ProjectSyncMirrorResponse>;
  commitImageToSlot: (input: ProjectCommitImageToSlotInput) => Promise<{
    slot: ProjectSlotRecord;
    variant: ProjectSlotVariant;
    fileUrl: string;
  }>;
  // V1.3.2: Cenas Dinâmicas, Roupas do Projeto, Exclusões, Exportação Bidirecional & Faxina
  upsertStoryScene: (
    projectId: string,
    input: ProjectSyncStorySceneInput
  ) => Promise<ProjectStorySceneRecord>;
  updateStorySceneDirection: (
    projectId: string,
    entityId: string,
    patch: Partial<ProjectStorySceneDirection>
  ) => Promise<ProjectStorySceneRecord>;
  deleteStoryScene: (
    projectId: string,
    storySceneId: string,
    deleteAssets?: boolean
  ) => Promise<{ ok: boolean; deletedAssets: number }>;
  deleteCharacter: (
    projectId: string,
    charId: string,
    deleteAssets?: boolean
  ) => Promise<{ ok: boolean; deletedAssets: number }>;
  deleteCharacterOutfit: (
    projectId: string,
    charId: string,
    outfitId: string
  ) => Promise<ProjectCharacterRecord>;
  deleteCharacterState: (
    projectId: string,
    charId: string,
    stateId: string
  ) => Promise<ProjectCharacterRecord>;
  deleteScene: (
    projectId: string,
    sceneId: string,
    deleteAssets?: boolean
  ) => Promise<{ ok: boolean; deletedAssets: number }>;
  deleteSceneStation: (
    projectId: string,
    sceneId: string,
    stationId: string
  ) => Promise<ProjectSceneRecord>;
  deleteSceneState: (
    projectId: string,
    sceneId: string,
    stateId: string
  ) => Promise<ProjectSceneRecord>;
  listProjectOutfits: (projectId: string) => Promise<ProjectOutfitCatalogEntry[]>;
  upsertProjectOutfit: (
    projectId: string,
    outfit: { id: string; name: string; layer?: string; tags: string[]; description?: string; source?: "app" | "studio" },
    applyToCharacterIds?: string[]
  ) => Promise<ProjectOutfitCatalogEntry>;
  deleteProjectOutfit: (projectId: string, outfitId: string) => Promise<{ ok: boolean }>;
  markEntitiesSeen: (
    projectId: string,
    filter?: { targetType?: ProjectEntityKind; entityId?: string }
  ) => Promise<{ clearedCount: number }>;
  exportStudioEntityToProject: (
    projectId: string,
    entityType: "character" | "outfit" | "scene",
    studioEntityId: string,
    options?: { targetCharacterIds?: string[]; queueForExternalApp?: boolean; layer?: string }
  ) => Promise<{ entityType: string; record: any; exportItem?: ProjectExportItem }>;
  promoteToStudio: (
    projectId: string,
    entityType: "character" | "outfit" | "scene",
    entityId: string
  ) => Promise<{ ok: boolean; entity: any; library: LibraryData }>;
  queueExportToApp: (
    projectId: string,
    entityType: ProjectExportEntityType,
    entityId: string,
    action: ProjectExportAction,
    payload: Record<string, unknown>
  ) => Promise<ProjectExportItem>;
  listExports: (projectId: string, includeAcknowledged?: boolean) => Promise<ProjectExportItem[]>;
  deleteExportItem: (projectId: string, exportId: string) => Promise<{ ok: boolean }>;
  clearAcknowledgedExports: (projectId: string) => Promise<{ removedCount: number }>;
  pickAndDetectExternalProject: () => Promise<DetectedExternalProject | null>;
  connectDetectedProject: (
    config: UpsertProjectInput,
    writeManifestToDisk?: boolean
  ) => Promise<{ project: ConnectedProjectConfig; created: boolean; manifestPath?: string }>;
  exportProjectManifest: (projectId: string) => Promise<{ manifestPath: string }>;
  cleanupVariants: (
    projectId: string,
    keepLatestIfNoOfficial?: boolean
  ) => Promise<ProjectCleanupResult>;
  requestExternalSync: (projectId: string) => Promise<{ ok: boolean; wsClients: number }>;
  onBridgeEvent: (cb: (ev: BridgeWsEvent) => void) => () => void;
}

export interface StudioAPI {
  init: () => Promise<{
    config: AppConfig;
    library: LibraryData;
    system: ComfySystemInfo;
    runtimeDir: string;
    tagStatus: TagEngineStatus;
  }>;
  refreshComfy: () => Promise<ComfySystemInfo>;
  reloadLibrary: () => Promise<LibraryData>;
  saveConfig: (cfg: AppConfig) => Promise<AppConfig>;
  setLanguage: (lang: AppLanguage) => Promise<AppConfig>;
  getNetworkLogs: () => Promise<NetworkLogEntry[]>;
  freeMemory: () => Promise<{ ok: boolean; error?: string; system: ComfySystemInfo }>;
  previewWorkflow: (req: GenerationRequest) => Promise<string>;
  generate: (req: GenerationRequest) => Promise<GeneratedImageInfo[]>;
  saveEntity: (category: "styles" | "characters" | "outfits" | "scenes", entity: any) => Promise<LibraryData>;
  deleteEntity: (
    category: "styles" | "characters" | "outfits" | "scenes",
    id: string
  ) => Promise<{ ok: boolean; error?: string; library?: LibraryData }>;
  duplicateEntity: (
    category: "styles" | "characters" | "outfits" | "scenes",
    id: string,
    newName?: string
  ) => Promise<{ ok: boolean; item?: any; error?: string; library?: LibraryData }>;
  listFaceRefs: () => Promise<StudioFaceRefItem[]>;
  deleteFaceRef: (fileName: string) => Promise<{ ok: boolean; error?: string }>;
  openRuntimeFolder: () => Promise<boolean>;
  revealFileInExplorer: (
    imageUrlOrPath: string
  ) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
  exportImage: (req: ExportImageRequest) => Promise<ExportImageResult>;
  saveImageAs: (req: ExportImageRequest) => Promise<ExportImageResult>;
  pickAndSaveRefImage: (prefix?: string) => Promise<RefImageResult | null>;
  saveRefImageFromPath: (filePath: string, prefix?: string) => Promise<RefImageResult | null>;
  resolveRefPreview: (relativePath: string) => Promise<RefImageResult | null>;
  readRefFull: (relativePath: string) => Promise<{
    relativePath: string;
    absolutePath: string;
    dataUrl: string;
    width?: number;
    height?: number;
  } | null>;
  saveImageUrlAsRef: (imageUrl: string, prefix?: string) => Promise<RefImageResult>;
  getPortraitCatalog: (forceRefresh?: boolean) => Promise<PortraitCatalog | null>;
  onGenerationEvent: (cb: (ev: GenerationProgressEvent) => void) => () => void;
  onMenuAction: (cb: (action: string) => void) => () => void;

  // Motor de Tags (Baixa RAM)
  tagsStatus: () => Promise<TagEngineStatus>;
  tagsImport: (sourceDir?: string) => Promise<TagEngineStatus>;
  tagsPickDir: () => Promise<string | null>;
  tagsSearch: (query: string, categoryFilter?: number | null, limit?: number) => Promise<TagEntry[]>;
  tagsRelated: (tag: string, limit?: number) => Promise<RelatedTagEntry[]>;
  onTagsProgress: (cb: (status: TagEngineStatus) => void) => () => void;

  // Buscador de Personagens (Offline + Online Pull-Only)
  characterSearch: (query: string, mode: CharacterLookupMode, limit?: number) => Promise<CharacterSearchResponse>;
  characterDetails: (
    charTag: string,
    mode: CharacterLookupMode,
    includeWiki?: boolean
  ) => Promise<CharacterLookupDetails>;

  // Leitor de Imagens (V0.3-A — WD14 Tagger)
  pickImageFile: () => Promise<PickedImageFile | null>;
  getWd14Info: () => Promise<Wd14Info>;
  readImage: (req: ImageReadRequest) => Promise<ImageReadResult>;
  onImageReadProgress: (cb: (ev: ImageReadProgressEvent) => void) => () => void;

  // Inspetor & Catálogo Aberto de LoRAs em 2 Níveis (runtime/data/loras_catalog.json)
  rescanLorasCatalog: () => Promise<LoraCatalogSyncResult>;
  loraScanLocal: () => Promise<LoraCatalogSyncResult>;
  loraGetCatalog: () => Promise<LoraCatalogFile>;
  loraLookupCivitai: (filename: string) => Promise<LoraCatalogEntry>;
  loraUpdateEntry: (keyOrName: string, patch: LoraCatalogEntryPatch) => Promise<LoraCatalogEntry>;
  loraToggleFavorite: (filename: string) => Promise<LoraCatalogFile>;

  // Conversor Inteligente PT-BR -> Tags Danbooru & EN + Tradutores Online Gratuitos
  llmCheck: (endpointOverride?: string) => Promise<LlmCheckResult>;
  convertPtPrompt: (req: PromptConvertRequest) => Promise<PromptConvertResult>;
  translateText: (req: OnlineTranslateRequest) => Promise<OnlineTranslateResult>;

  // Galeria Permanente em Disco
  galleryList: (filters?: GalleryQueryFilters) => Promise<GalleryListResult>;
  galleryToggleFavorite: (id: string) => Promise<GalleryEntry | null>;
  galleryDelete: (
    id: string,
    deleteFileOnDisk?: boolean
  ) => Promise<{ removed: boolean; trashedFile: boolean }>;
  galleryScanOutput: (limit?: number) => Promise<GalleryScanResult>;

  // Backup & Restauração (.zip) + Atalho Windows
  backupExport: (options: BackupExportOptions) => Promise<BackupExportResult>;
  backupInspect: () => Promise<BackupInspectResult>;
  backupRestore: (zipPath: string, mode: "merge" | "replace") => Promise<BackupRestoreResult>;
  createDesktopShortcut: () => Promise<DesktopShortcutResult>;

  // Projetos Conectados & Studio Bridge API (V1.3.0-A)
  projects: StudioProjectsAPI;
}

const api: StudioAPI = {
  init: () => ipcRenderer.invoke("studio:init"),
  refreshComfy: () => ipcRenderer.invoke("studio:refresh-comfy"),
  reloadLibrary: () => ipcRenderer.invoke("studio:reload-library"),
  saveConfig: (cfg) => ipcRenderer.invoke("studio:save-config", cfg),
  setLanguage: (lang) => ipcRenderer.invoke("app:setLanguage", lang),
  getNetworkLogs: () => ipcRenderer.invoke("studio:get-network-logs"),
  freeMemory: () => ipcRenderer.invoke("studio:free-memory"),
  previewWorkflow: (req) => ipcRenderer.invoke("studio:preview-workflow", req),
  generate: (req) => ipcRenderer.invoke("studio:generate", req),
  saveEntity: (category, entity) => ipcRenderer.invoke("studio:save-entity", category, entity),
  deleteEntity: (category, id) => ipcRenderer.invoke("studio:library-delete-entity", category, id),
  duplicateEntity: (category, id, newName) =>
    ipcRenderer.invoke("studio:library-duplicate-entity", category, id, newName),
  listFaceRefs: () => ipcRenderer.invoke("studio:library-list-face-refs"),
  deleteFaceRef: (fileName) => ipcRenderer.invoke("studio:library-delete-face-ref", fileName),
  openRuntimeFolder: () => ipcRenderer.invoke("studio:open-runtime-folder"),
  revealFileInExplorer: (imageUrlOrPath) =>
    ipcRenderer.invoke("studio:reveal-file-in-explorer", imageUrlOrPath),
  exportImage: (req) => ipcRenderer.invoke("studio:export-image", req),
  saveImageAs: (req) => ipcRenderer.invoke("studio:export-image", req),
  pickAndSaveRefImage: (prefix) => ipcRenderer.invoke("studio:pick-and-save-ref-image", prefix),
  saveRefImageFromPath: (filePath, prefix) =>
    ipcRenderer.invoke("studio:save-ref-image-from-path", filePath, prefix),
  resolveRefPreview: (relativePath) => ipcRenderer.invoke("studio:resolve-ref-preview", relativePath),
  readRefFull: (relativePath) => ipcRenderer.invoke("studio:read-ref-full", relativePath),
  saveImageUrlAsRef: (imageUrl, prefix) =>
    ipcRenderer.invoke("studio:save-image-url-as-ref", imageUrl, prefix),
  getPortraitCatalog: (forceRefresh = false) => ipcRenderer.invoke("studio:get-portrait-catalog", forceRefresh),
  onGenerationEvent: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, data: GenerationProgressEvent) => cb(data);
    ipcRenderer.on("studio:generation-event", listener);
    return () => ipcRenderer.removeListener("studio:generation-event", listener);
  },
  onMenuAction: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, action: string) => cb(action);
    ipcRenderer.on("studio:menu-action", listener);
    return () => ipcRenderer.removeListener("studio:menu-action", listener);
  },

  tagsStatus: () => ipcRenderer.invoke("studio:tags-status"),
  tagsImport: (sourceDir) => ipcRenderer.invoke("studio:tags-import", sourceDir),
  tagsPickDir: () => ipcRenderer.invoke("studio:tags-pick-dir"),
  tagsSearch: (query, categoryFilter = null, limit = 25) =>
    ipcRenderer.invoke("studio:tags-search", query, categoryFilter, limit),
  tagsRelated: (tag, limit = 30) => ipcRenderer.invoke("studio:tags-related", tag, limit),
  onTagsProgress: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, status: TagEngineStatus) => cb(status);
    ipcRenderer.on("studio:tags-progress", listener);
    return () => ipcRenderer.removeListener("studio:tags-progress", listener);
  },

  characterSearch: (query, mode = "offline", limit = 20) =>
    ipcRenderer.invoke("studio:character-search", query, mode, limit),
  characterDetails: (charTag, mode = "offline", includeWiki = true) =>
    ipcRenderer.invoke("studio:character-details", charTag, mode, includeWiki),

  pickImageFile: () => ipcRenderer.invoke("studio:pick-image-file"),
  getWd14Info: () => ipcRenderer.invoke("studio:wd14-info"),
  readImage: (req) => ipcRenderer.invoke("studio:read-image", req),
  onImageReadProgress: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, data: ImageReadProgressEvent) => cb(data);
    ipcRenderer.on("studio:image-read-progress", listener);
    return () => ipcRenderer.removeListener("studio:image-read-progress", listener);
  },

  rescanLorasCatalog: () => ipcRenderer.invoke("studio:lora-rescan-catalog"),
  loraScanLocal: () => ipcRenderer.invoke("studio:lora-rescan-catalog"),
  loraGetCatalog: () => ipcRenderer.invoke("studio:lora-get-catalog"),
  loraLookupCivitai: (filename) => ipcRenderer.invoke("studio:lora-lookup-civitai", filename),
  loraUpdateEntry: (keyOrName, patch) =>
    ipcRenderer.invoke("studio:lora-update-entry", keyOrName, patch),
  loraToggleFavorite: (filename) => ipcRenderer.invoke("studio:lora-toggle-favorite", filename),

  llmCheck: (endpointOverride) => ipcRenderer.invoke("studio:llm-check", endpointOverride),
  convertPtPrompt: (req) => ipcRenderer.invoke("studio:convert-pt-prompt", req),
  translateText: (req) => ipcRenderer.invoke("translator:translate", req),

  galleryList: (filters) => ipcRenderer.invoke("studio:gallery-list", filters),
  galleryToggleFavorite: (id) => ipcRenderer.invoke("studio:gallery-toggle-favorite", id),
  galleryDelete: (id, deleteFileOnDisk = false) =>
    ipcRenderer.invoke("studio:gallery-delete", id, deleteFileOnDisk),
  galleryScanOutput: (limit = 300) => ipcRenderer.invoke("studio:gallery-scan-output", limit),

  backupExport: (options) => ipcRenderer.invoke("studio:backup-export", options),
  backupInspect: () => ipcRenderer.invoke("studio:backup-inspect"),
  backupRestore: (zipPath, mode) => ipcRenderer.invoke("studio:backup-restore", zipPath, mode),
  createDesktopShortcut: () => ipcRenderer.invoke("studio:create-desktop-shortcut"),

  projects: {
    getBridgeStatus: () => ipcRenderer.invoke("studio:projects-bridge-status"),
    restartBridge: () => ipcRenderer.invoke("studio:projects-bridge-restart"),
    list: () => ipcRenderer.invoke("studio:projects-list"),
    get: (projectId) => ipcRenderer.invoke("studio:projects-get", projectId),
    upsert: (config) => ipcRenderer.invoke("studio:projects-upsert", config),
    getCatalog: (projectId) => ipcRenderer.invoke("studio:projects-catalog", projectId),
    updateCharacterDirection: (projectId, entityId, patch) =>
      ipcRenderer.invoke("studio:projects-update-character-direction", projectId, entityId, patch),
    updateSceneDirection: (projectId, entityId, patch) =>
      ipcRenderer.invoke("studio:projects-update-scene-direction", projectId, entityId, patch),
    linkStudioEntity: (projectId, targetType, entityId, linkedStudioId) =>
      ipcRenderer.invoke(
        "studio:projects-link-studio-entity",
        projectId,
        targetType,
        entityId,
        linkedStudioId
      ),
    approveSlot: (projectId, input) =>
      ipcRenderer.invoke("studio:projects-approve-slot", projectId, input),
    rejectSlot: (projectId, input) =>
      ipcRenderer.invoke("studio:projects-reject-slot", projectId, input),
    requestGeneration: (projectId, req) =>
      ipcRenderer.invoke("studio:projects-request-generation", projectId, req),
    listJobs: (projectId) => ipcRenderer.invoke("studio:projects-list-jobs", projectId),
    pickMirrorDir: () => ipcRenderer.invoke("studio:projects-pick-mirror-dir"),
    pickProjectFaceRef: (projectId, entityId) =>
      ipcRenderer.invoke("studio:projects-pick-face-ref", projectId, entityId),
    importStudioEntityToProject: (projectId, targetType, studioEntityId) =>
      ipcRenderer.invoke(
        "studio:projects-import-studio-entity",
        projectId,
        targetType,
        studioEntityId
      ),
    upsertManualCharacter: (projectId, input) =>
      ipcRenderer.invoke("studio:projects-upsert-manual-character", projectId, input),
    upsertCharacterOutfit: (projectId, entityId, outfit) =>
      ipcRenderer.invoke("studio:projects-upsert-character-outfit", projectId, entityId, outfit),
    upsertCharacterState: (projectId, entityId, state) =>
      ipcRenderer.invoke("studio:projects-upsert-character-state", projectId, entityId, state),
    upsertManualScene: (projectId, input) =>
      ipcRenderer.invoke("studio:projects-upsert-manual-scene", projectId, input),
    upsertSceneStation: (projectId, entityId, station) =>
      ipcRenderer.invoke("studio:projects-upsert-scene-station", projectId, entityId, station),
    upsertSceneState: (projectId, entityId, state) =>
      ipcRenderer.invoke("studio:projects-upsert-scene-state", projectId, entityId, state),
    syncMirror: (projectId) => ipcRenderer.invoke("studio:projects-sync-mirror", projectId),
    commitImageToSlot: (input) => ipcRenderer.invoke("studio:projects-commit-image-to-slot", input),
    upsertStoryScene: (projectId, input) =>
      ipcRenderer.invoke("studio:projects-upsert-story-scene", projectId, input),
    updateStorySceneDirection: (projectId, entityId, patch) =>
      ipcRenderer.invoke("studio:projects-update-story-scene-direction", projectId, entityId, patch),
    deleteStoryScene: (projectId, storySceneId, deleteAssets = false) =>
      ipcRenderer.invoke("studio:projects-delete-story-scene", projectId, storySceneId, deleteAssets),
    deleteCharacter: (projectId, charId, deleteAssets = false) =>
      ipcRenderer.invoke("studio:projects-delete-character", projectId, charId, deleteAssets),
    deleteCharacterOutfit: (projectId, charId, outfitId) =>
      ipcRenderer.invoke("studio:projects-delete-character-outfit", projectId, charId, outfitId),
    deleteCharacterState: (projectId, charId, stateId) =>
      ipcRenderer.invoke("studio:projects-delete-character-state", projectId, charId, stateId),
    deleteScene: (projectId, sceneId, deleteAssets = false) =>
      ipcRenderer.invoke("studio:projects-delete-scene", projectId, sceneId, deleteAssets),
    deleteSceneStation: (projectId, sceneId, stationId) =>
      ipcRenderer.invoke("studio:projects-delete-scene-station", projectId, sceneId, stationId),
    deleteSceneState: (projectId, sceneId, stateId) =>
      ipcRenderer.invoke("studio:projects-delete-scene-state", projectId, sceneId, stateId),
    listProjectOutfits: (projectId) => ipcRenderer.invoke("studio:projects-list-outfits", projectId),
    upsertProjectOutfit: (projectId, outfit, applyToCharacterIds) =>
      ipcRenderer.invoke("studio:projects-upsert-outfit", projectId, outfit, applyToCharacterIds),
    deleteProjectOutfit: (projectId, outfitId) =>
      ipcRenderer.invoke("studio:projects-delete-outfit", projectId, outfitId),
    markEntitiesSeen: (projectId, filter) =>
      ipcRenderer.invoke("studio:projects-mark-seen", projectId, filter),
    exportStudioEntityToProject: (projectId, entityType, studioEntityId, options) =>
      ipcRenderer.invoke(
        "studio:projects-export-studio-entity",
        projectId,
        entityType,
        studioEntityId,
        options
      ),
    promoteToStudio: (projectId, entityType, entityId) =>
      ipcRenderer.invoke("studio:projects-promote-to-studio", projectId, entityType, entityId),
    queueExportToApp: (projectId, entityType, entityId, action, payload) =>
      ipcRenderer.invoke(
        "studio:projects-queue-export",
        projectId,
        entityType,
        entityId,
        action,
        payload
      ),
    listExports: (projectId, includeAcknowledged = false) =>
      ipcRenderer.invoke("studio:projects-list-exports", projectId, includeAcknowledged),
    deleteExportItem: (projectId, exportId) =>
      ipcRenderer.invoke("studio:projects-delete-export", projectId, exportId),
    clearAcknowledgedExports: (projectId) =>
      ipcRenderer.invoke("studio:projects-clear-ack-exports", projectId),
    pickAndDetectExternalProject: () => ipcRenderer.invoke("studio:projects-pick-and-detect"),
    connectDetectedProject: (config, writeManifestToDisk = true) =>
      ipcRenderer.invoke("studio:projects-connect-detected", config, writeManifestToDisk),
    exportProjectManifest: (projectId) =>
      ipcRenderer.invoke("studio:projects-export-manifest", projectId),
    cleanupVariants: (projectId, keepLatestIfNoOfficial = true) =>
      ipcRenderer.invoke("studio:projects-cleanup-variants", projectId, keepLatestIfNoOfficial),
    requestExternalSync: (projectId) => ipcRenderer.invoke("studio:projects-request-sync", projectId),
    onBridgeEvent: (cb) => {
      const listener = (_event: Electron.IpcRendererEvent, data: BridgeWsEvent) => cb(data);
      ipcRenderer.on("studio:bridge-event", listener);
      return () => ipcRenderer.removeListener("studio:bridge-event", listener);
    }
  }
};

contextBridge.exposeInMainWorld("studioAPI", api);
