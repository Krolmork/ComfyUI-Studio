import type {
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

  tagsStatus: () => Promise<TagEngineStatus>;
  tagsImport: (sourceDir?: string) => Promise<TagEngineStatus>;
  tagsPickDir: () => Promise<string | null>;
  tagsSearch: (query: string, categoryFilter?: number | null, limit?: number) => Promise<TagEntry[]>;
  tagsRelated: (tag: string, limit?: number) => Promise<RelatedTagEntry[]>;
  onTagsProgress: (cb: (status: TagEngineStatus) => void) => () => void;

  characterSearch: (query: string, mode: CharacterLookupMode, limit?: number) => Promise<CharacterSearchResponse>;
  characterDetails: (
    charTag: string,
    mode: CharacterLookupMode,
    includeWiki?: boolean
  ) => Promise<CharacterLookupDetails>;

  pickImageFile: () => Promise<PickedImageFile | null>;
  getWd14Info: () => Promise<Wd14Info>;
  readImage: (req: ImageReadRequest) => Promise<ImageReadResult>;
  onImageReadProgress: (cb: (ev: ImageReadProgressEvent) => void) => () => void;

  rescanLorasCatalog: () => Promise<LoraCatalogSyncResult>;
  loraScanLocal: () => Promise<LoraCatalogSyncResult>;
  loraGetCatalog: () => Promise<LoraCatalogFile>;
  loraLookupCivitai: (filename: string) => Promise<LoraCatalogEntry>;
  loraUpdateEntry: (keyOrName: string, patch: LoraCatalogEntryPatch) => Promise<LoraCatalogEntry>;
  loraToggleFavorite: (filename: string) => Promise<LoraCatalogFile>;

  llmCheck: (endpointOverride?: string) => Promise<LlmCheckResult>;
  convertPtPrompt: (req: PromptConvertRequest) => Promise<PromptConvertResult>;
  translateText: (req: OnlineTranslateRequest) => Promise<OnlineTranslateResult>;

  galleryList: (filters?: GalleryQueryFilters) => Promise<GalleryListResult>;
  galleryToggleFavorite: (id: string) => Promise<GalleryEntry | null>;
  galleryDelete: (
    id: string,
    deleteFileOnDisk?: boolean
  ) => Promise<{ removed: boolean; trashedFile: boolean }>;
  galleryScanOutput: (limit?: number) => Promise<GalleryScanResult>;

  backupExport: (options: BackupExportOptions) => Promise<BackupExportResult>;
  backupInspect: () => Promise<BackupInspectResult>;
  backupRestore: (zipPath: string, mode: "merge" | "replace") => Promise<BackupRestoreResult>;
  createDesktopShortcut: () => Promise<DesktopShortcutResult>;

  projects: StudioProjectsAPI;
}

declare global {
  interface Window {
    studioAPI: StudioAPI;
  }
}
