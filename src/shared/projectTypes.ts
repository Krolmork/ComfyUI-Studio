import type { LoraEntry } from "./types";

export interface BridgeApiConfig {
  enabled: boolean; // padrão: true
  host: "127.0.0.1"; // sempre loopback local
  port: number; // padrão: 18189
  authToken?: string; // opcional; se vazio, aceita loopback local sem header
  autoStart: boolean; // padrão: true
}

export const DEFAULT_BRIDGE_API_CONFIG: BridgeApiConfig = {
  enabled: true,
  host: "127.0.0.1",
  port: 18189,
  authToken: "",
  autoStart: true
};

export type ProjectResolutionPolicy =
  | "on_demand" // Se slot não existir, gera imediatamente na fila
  | "fallback_and_queue" // Se slot exato não existir, retorna fallback (ex.: estado 'normal') em 0ms e registra pendência/gera em background se solicitado
  | "approved_only"; // Nunca dispara GPU automaticamente; retorna oficial/fallback e enfileira pendência para revisão manual no Studio

export type ProjectAppType =
  | "dark_ages_chronicle"
  | "renpy"
  | "rpgmaker"
  | "godot"
  | "unity"
  | "custom";

export type ProjectConnectionMode = "api_bridge" | "folder_sync";

export interface ProjectOutfitCategoryDef {
  id: string;
  label: string;
  color?: string;
  autoKeywords?: string[];
}

export interface ProjectTaxonomyConfig {
  outfitCategories: ProjectOutfitCategoryDef[];
  characterStates?: string[];
  supportedModes?: ProjectSlotMode[];
}

export interface ProjectPathsConfig {
  projectRootDir?: string;
  mirrorDir?: string;
  spritesDir?: string;
  sceneryDir?: string;
  outfitsFile?: string;
  charactersDir?: string;
  roomsFile?: string;
}

export interface ProjectNamingConfig {
  spritePattern?: string; // padrão: '{entityId}_{outfitId}_{stateId}.{ext}'
  sceneryPattern?: string; // padrão: '{entityId}_{stationId}_{stateId}.{ext}'
}

export interface DetectedExternalProject {
  detectedSource: "manifest" | "auto_detector";
  engineLabel: string;
  id: string;
  name: string;
  appType: ProjectAppType;
  connectionMode: ProjectConnectionMode;
  projectRootDir: string;
  mirrorDir?: string;
  paths: ProjectPathsConfig;
  taxonomy: ProjectTaxonomyConfig;
  naming: ProjectNamingConfig;
  manifestExists: boolean;
}

export const DARK_AGES_DEFAULT_OUTFIT_CATEGORIES: ProjectOutfitCategoryDef[] = [
  { id: "corte", label: "Corte", color: "#a855f7" },
  { id: "viagem", label: "Viagem", color: "#3b82f6" },
  { id: "intima", label: "Íntima", color: "#ec4899" },
  { id: "banho", label: "Banho", color: "#06b6d4" },
  { id: "cosplay", label: "Cosplay", color: "#f59e0b" }
];

export type ProjectSlotMode =
  | "sprite"
  | "portrait"
  | "scene_solo"
  | "scenery"
  | "stage_multi";

export type BridgeRequestMode = ProjectSlotMode | "derive_state";

export type ProjectTargetType = "character" | "scene" | "story_scene" | "multi";
export type ProjectEntityKind = "character" | "scene" | "story_scene";

export type FaceRefMode = "sprite_safe" | "face_detailer_only" | "full_linear";

export type ProjectTagOverrideMode = "merge" | "replace";

export interface ProjectFinishingConfig {
  enableFaceDetailer?: boolean;
  enableEyeDetailer?: boolean;
  enableHandDetailer?: boolean;
  samModel?: string;
  enableHiresUpscale?: boolean;
  upscalerModel?: string;
  upscaleBy?: number;
  lutName?: string;
  lutStrength?: number;
}

export interface ProjectCharacterTagOverrides {
  mode: ProjectTagOverrideMode;
  identityTags?: string[];
  faceTags?: string[];
  defaultExpressionTags?: string[];
  bodyTags?: string[];
  negativeTags?: string[];
  removedTags?: string[];
  outfitOverrides?: Record<
    string,
    { mode: ProjectTagOverrideMode; tags: string[]; removedTags?: string[] }
  >;
  stateOverrides?: Record<
    string,
    {
      mode: ProjectTagOverrideMode;
      expressionTags: string[];
      effectTags?: string[];
      removedTags?: string[];
    }
  >;
}

export interface ProjectSceneTagOverrides {
  mode: ProjectTagOverrideMode;
  environmentTags?: string[];
  lightingTags?: string[];
  negativeTags?: string[];
  removedTags?: string[];
  stationOverrides?: Record<
    string,
    { mode: ProjectTagOverrideMode; tags: string[]; removedTags?: string[] }
  >;
  stateOverrides?: Record<
    string,
    { mode: ProjectTagOverrideMode; tags: string[]; removedTags?: string[] }
  >;
}

export interface ProjectCommitImageToSlotInput {
  projectId: string;
  targetType: ProjectEntityKind;
  entityId: string;
  slotKey: string;
  mode: ProjectSlotMode;
  outfitId?: string;
  stateId?: string;
  stationId?: string;
  imageUrl: string;
  defaultFilename?: string;
  seed?: number;
  width?: number;
  height?: number;
  engineUsed?: string;
  styleId?: string;
  promptUsed?: string;
  negativeUsed?: string;
  approveAsOfficial?: boolean;
}

export interface ActiveProjectSlotTarget {
  projectId: string;
  projectName: string;
  targetType: ProjectEntityKind;
  entityId: string;
  entityName: string;
  slotKey: string;
  mode: ProjectSlotMode;
  outfitId?: string;
  outfitName?: string;
  stateId?: string;
  stateLabel?: string;
  stationId?: string;
  stationName?: string;
}

export interface ProjectStorySceneAppState {
  title: string;
  category: string; // ex.: 'evento' | 'intima' | 'corte' | 'interacao' | 'combate' | string
  description?: string;
  participantIds: string[]; // IDs de personagens do projeto (1 para solo, 2+ para stage_multi)
  roomId?: string;
  stationId?: string;
  outfitOverrides?: Record<string, string>; // charId -> outfitId opcional
  stateOverrides?: Record<string, string>; // charId -> stateId opcional
  poseTags: string[];
  contextTags: string[];
  negativeTags?: string[];
  recommendedMode: "scene_solo" | "stage_multi";
  metadata?: Record<string, unknown>;
  syncedAt: string;
}

export interface ProjectStorySceneTagOverrides {
  mode: ProjectTagOverrideMode;
  poseTags?: string[];
  contextTags?: string[];
  negativeTags?: string[];
  removedTags?: string[];
}

export interface ProjectStorySceneDirection {
  styleIdOverride?: string;
  loras?: LoraEntry[];
  extraPositiveTags?: string;
  extraNegativeTags?: string;
  lockedSeed?: number;
  finishing?: ProjectFinishingConfig;
  tagOverrides?: ProjectStorySceneTagOverrides;
  notes?: string;
  updatedAt?: string;
}

export interface ProjectStorySceneRecord {
  id: string;
  projectId: string;
  isNew?: boolean;
  appState: ProjectStorySceneAppState;
  studioDirection: ProjectStorySceneDirection;
  slots: Record<string, ProjectSlotRecord>;
}

export interface ProjectSyncStorySceneInput {
  id: string;
  title: string;
  category?: string;
  description?: string;
  participantIds?: string[];
  roomId?: string;
  stationId?: string;
  outfitOverrides?: Record<string, string>;
  stateOverrides?: Record<string, string>;
  poseTags?: string[];
  contextTags?: string[];
  negativeTags?: string[];
  recommendedMode?: "scene_solo" | "stage_multi";
  metadata?: Record<string, unknown>;
}

export interface ProjectOutfitCatalogEntry {
  id: string;
  name: string;
  layer?: string;
  tags: string[];
  description?: string;
  source: "app" | "studio";
  updatedAt: string;
}

export type ProjectExportEntityType =
  | "character"
  | "outfit"
  | "scene"
  | "story_scene"
  | "tag_patch";

export type ProjectExportAction = "upsert" | "delete";

export interface ProjectExportAckDetails {
  savedTo?: string;
  category?: string;
  note?: string;
}

export interface ProjectExportItem {
  exportId: string;
  projectId: string;
  entityType: ProjectExportEntityType;
  entityId: string;
  action: ProjectExportAction;
  payload: Record<string, unknown>;
  status: "pending" | "acknowledged";
  createdAt: string;
  acknowledgedAt?: string;
  ackDetails?: ProjectExportAckDetails;
}

export interface ProjectCleanupResult {
  removedFilesCount: number;
  freedBytes: number;
  keptOfficialCount: number;
  keptLatestCount: number;
}

export interface StudioFaceRefItem {
  fileName: string;
  relativePath: string;
  fileUrl: string;
  sizeBytes: number;
  updatedAt: string;
  referencedByCharacters: Array<{ id: string; name: string }>;
}

export interface ConnectedProjectConfig {
  id: string; // slug seguro [a-z0-9-_]
  name: string;
  appType: ProjectAppType;
  connectionMode?: ProjectConnectionMode;
  projectRootDir?: string;
  paths?: ProjectPathsConfig;
  taxonomy?: ProjectTaxonomyConfig;
  naming?: ProjectNamingConfig;
  description?: string;
  defaultStyleId: string;
  defaultRmbgModel?: string; // ex.: "RMBG-2.0"
  defaultLutName?: string;
  defaultDetailersPreset?: string;
  finishing?: ProjectFinishingConfig;
  resolutionPolicy: ProjectResolutionPolicy;
  mirrorDir?: string; // caminho absoluto opcional para espelhamento 0ms + studio_manifest.json
  createdAt: string;
  updatedAt: string;
  lastSyncAt?: string;
}

export interface UpsertProjectInput {
  id: string;
  name: string;
  appType?: ProjectAppType;
  connectionMode?: ProjectConnectionMode;
  projectRootDir?: string;
  paths?: ProjectPathsConfig;
  taxonomy?: ProjectTaxonomyConfig;
  naming?: ProjectNamingConfig;
  description?: string;
  defaultStyleId?: string;
  defaultRmbgModel?: string;
  defaultLutName?: string;
  defaultDetailersPreset?: string;
  finishing?: ProjectFinishingConfig;
  resolutionPolicy?: ProjectResolutionPolicy;
  mirrorDir?: string;
}

export interface ProjectSlotVariant {
  variantId: string;
  fileName: string; // relativo a runtime/data/projects/<projectId>/assets/
  width?: number;
  height?: number;
  seed: number;
  engineUsed: string;
  styleId: string;
  promptUsed: string;
  negativeUsed: string;
  derivedFromVariantId?: string;
  createdAt: string;
  rejected?: boolean;
}

export interface ProjectSlotRecord {
  slotKey: string;
  mode: ProjectSlotMode;
  outfitId?: string;
  stateId?: string;
  stationId?: string;
  officialVariantId?: string;
  variants: ProjectSlotVariant[]; // até 10 variantes não rejeitadas mais recentes
  rejectedSeeds: number[];
  pendingReview?: boolean;
  lastRequestedAt?: string;
  updatedAt: string;
}

export interface ProjectCharacterOutfitAppState {
  id: string;
  name: string;
  layer?: string;
  tags: string[];
  description?: string;
}

export interface ProjectCharacterStateAppState {
  id: string;
  label: string;
  expressionTags: string[];
  effectTags?: string[];
}

export interface ProjectCharacterAppState {
  name: string;
  summary?: string;
  genderPresentation?: string;
  identityTags: string[];
  faceTags: string[];
  defaultExpressionTags?: string[];
  bodyTags: string[];
  negativeTags?: string[];
  outfits: ProjectCharacterOutfitAppState[];
  states: ProjectCharacterStateAppState[];
  metadata?: Record<string, unknown>;
  syncedAt: string;
}

export interface ProjectCharacterStudioDirection {
  styleIdOverride?: string;
  faceRefImage?: string;
  faceRefMode?: FaceRefMode;
  faceRefWeight?: number;
  loras?: LoraEntry[];
  extraPositiveTags?: string;
  extraNegativeTags?: string;
  lockedSeed?: number;
  preferredRmbg?: string;
  lutName?: string;
  finishing?: ProjectFinishingConfig;
  tagOverrides?: ProjectCharacterTagOverrides;
  notes?: string;
  updatedAt?: string;
}

export interface ProjectCharacterRecord {
  id: string;
  projectId: string;
  isNew?: boolean;
  linkedStudioCharacterId?: string;
  appState: ProjectCharacterAppState;
  studioDirection: ProjectCharacterStudioDirection;
  slots: Record<string, ProjectSlotRecord>;
}

export interface ProjectSceneStationAppState {
  id: string;
  name: string;
  tags: string[];
  maskFile?: string;
}

export interface ProjectSceneStateAppState {
  id: string;
  label: string;
  tags: string[];
}

export interface ProjectSceneAppState {
  name: string;
  description?: string;
  environmentTags: string[];
  lightingTags?: string[];
  stations?: ProjectSceneStationAppState[];
  states?: ProjectSceneStateAppState[];
  metadata?: Record<string, unknown>;
  syncedAt: string;
}

export interface ProjectSceneStudioDirection {
  styleIdOverride?: string;
  loras?: LoraEntry[];
  extraPositiveTags?: string;
  extraNegativeTags?: string;
  lutName?: string;
  finishing?: ProjectFinishingConfig;
  tagOverrides?: ProjectSceneTagOverrides;
  lockedSeed?: number;
  notes?: string;
  updatedAt?: string;
}

export interface ProjectSceneRecord {
  id: string;
  projectId: string;
  isNew?: boolean;
  linkedStudioSceneId?: string;
  appState: ProjectSceneAppState;
  studioDirection: ProjectSceneStudioDirection;
  slots: Record<string, ProjectSlotRecord>;
}

export interface ProjectSyncCharacterInput {
  id: string;
  name: string;
  summary?: string;
  genderPresentation?: string;
  identityTags?: string[];
  faceTags?: string[];
  defaultExpressionTags?: string[];
  bodyTags?: string[];
  negativeTags?: string[];
  outfits?: ProjectCharacterOutfitAppState[];
  states?: ProjectCharacterStateAppState[];
  metadata?: Record<string, unknown>;
}

export interface ProjectSyncSceneInput {
  id: string;
  name: string;
  description?: string;
  environmentTags?: string[];
  lightingTags?: string[];
  stations?: ProjectSceneStationAppState[];
  states?: ProjectSceneStateAppState[];
  metadata?: Record<string, unknown>;
}

export interface ProjectSyncPayload {
  characters?: ProjectSyncCharacterInput[];
  scenes?: ProjectSyncSceneInput[];
  storyScenes?: ProjectSyncStorySceneInput[];
  outfitsCatalog?: Array<Omit<ProjectOutfitCatalogEntry, "source" | "updatedAt"> & { source?: "app" | "studio" }>;
}

export interface ProjectSyncResult {
  project: ConnectedProjectConfig;
  syncedCharacters: number;
  syncedScenes: number;
  syncedStoryScenes: number;
  syncedOutfits: number;
  createdCharacters: number;
  createdScenes: number;
  createdStoryScenes: number;
  updatedCharacters: number;
  updatedScenes: number;
  updatedStoryScenes: number;
}

export interface ProjectCatalog {
  project: ConnectedProjectConfig;
  characters: ProjectCharacterRecord[];
  scenes: ProjectSceneRecord[];
  storyScenes: ProjectStorySceneRecord[];
  outfitsCatalog: ProjectOutfitCatalogEntry[];
  pendingExportsCount: number;
  stats: {
    characterCount: number;
    sceneCount: number;
    storySceneCount: number;
    outfitsCount: number;
    totalSlots: number;
    officialSlots: number;
    pendingReviewSlots: number;
  };
}

export type DeriveStateEngine = "img2img" | "qwen_edit";

export interface ProjectPromptContext {
  extraTags?: string | string[];
  cameraTags?: string | string[];
  poseTags?: string | string[];
  negativeExtra?: string | string[];
  sceneContext?: string;
  width?: number;
  height?: number;
  steps?: number;
  cfg?: number;
  denoise?: number;
  seed?: number;
  styleIdOverride?: string;
  baseVariantId?: string;
  baseVariantFile?: string;
  baseVariantFileName?: string;
  baseSlotKey?: string;
  deriveEngine?: DeriveStateEngine;
  deriveInstruction?: string;
  targetMode?: ProjectSlotMode;
  stageSlots?: Array<{
    entityId: string;
    outfitId?: string;
    stateId?: string;
    x: number;
    y: number;
    w: number;
    h: number;
    strength?: number;
    poseTags?: string;
  }>;
}

export interface ProjectResolveRequest {
  targetType: ProjectTargetType;
  entityId: string;
  outfitId?: string;
  stateId?: string;
  stationId?: string;
  mode: BridgeRequestMode;
  promptContext?: ProjectPromptContext;
  baseVariantFileName?: string;
  deriveEngine?: DeriveStateEngine;
  deriveInstruction?: string;
  forceRegenerate?: boolean;
  allowUnapproved?: boolean;
  queueBackground?: boolean;
  autoApproveIfFirst?: boolean;
  wait?: boolean;
  timeoutMs?: number;
}

export interface ProjectSyncMirrorResponse {
  ok: boolean;
  skipped?: boolean;
  mirroredCount: number;
  copiedFiles: number;
  manifestPath?: string;
  mirrorDir?: string;
  error?: string;
}

export interface ProjectFaceRefPickResult {
  relativePath: string;
  fileName: string;
  previewUrl: string;
}

export interface ResolvedSlotAsset {
  slotKey: string;
  variantId: string;
  fileName: string;
  fileUrl: string;
  absolutePath: string;
  seed: number;
  width?: number;
  height?: number;
  engineUsed: string;
  styleId: string;
  isOfficial: boolean;
  isFallback: boolean;
  fallbackFromSlotKey?: string;
}

export interface ProjectResolveResponse {
  status: "ready" | "fallback" | "queued" | "pending_review";
  slotKey: string;
  asset?: ResolvedSlotAsset;
  job?: BridgeJobRecord;
  policyApplied: ProjectResolutionPolicy;
  message?: string;
}

export interface ProjectSlotApproveInput {
  targetType: ProjectEntityKind;
  entityId: string;
  slotKey: string;
  variantId: string;
}

export interface ProjectSlotRejectInput {
  targetType: ProjectEntityKind;
  entityId: string;
  slotKey: string;
  variantId: string;
  deleteFile?: boolean;
}

export type BridgeJobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export type BridgeJobSource = "external_api" | "studio_ui";

export interface BridgeJobRecord {
  jobId: string;
  projectId: string;
  targetType: ProjectTargetType;
  entityId: string;
  slotKey: string;
  mode: BridgeRequestMode;
  status: BridgeJobStatus;
  progress: number; // 0-100
  stage?: string;
  source: BridgeJobSource;
  requestedAt: string;
  startedAt?: string;
  finishedAt?: string;
  resultVariantId?: string;
  resultFileName?: string;
  resultFileUrl?: string;
  error?: string;
}

export interface BridgeStatus {
  enabled: boolean;
  running: boolean;
  host: "127.0.0.1";
  port: number;
  authRequired: boolean;
  wsClients: number;
  activeJobId: string | null;
  queuedCount: number;
  totalJobsRecorded: number;
  lastError?: string;
}

export type BridgeEventType =
  | "bridge.hello"
  | "bridge.status"
  | "bridge.request_sync"
  | "project.registered"
  | "project.synced"
  | "job.queued"
  | "job.progress"
  | "job.completed"
  | "job.failed"
  | "slot.updated"
  | "entity.updated"
  | "studio.entity_exported"
  | "studio.export_acknowledged";

export interface BridgeWsEvent {
  type: BridgeEventType;
  projectId?: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

export interface StudioMirrorManifestEntry {
  file: string;
  variantId: string;
  seed: number;
  width?: number;
  height?: number;
  updatedAt: string;
}

export interface StudioMirrorManifest {
  schemaVersion: "1.3.0";
  projectId: string;
  updatedAt: string;
  slots: Record<string, StudioMirrorManifestEntry>;
}

export function sanitizeProjectSlug(raw: string, fallback = ""): string {
  const cleaned = (raw ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
  return cleaned || fallback;
}

export function buildCharacterSlotKey(
  mode: ProjectSlotMode,
  outfitId?: string,
  stateId?: string
): string {
  const safeOutfit = sanitizeProjectSlug(outfitId || "default", "default");
  const safeState = sanitizeProjectSlug(stateId || "normal", "normal");
  return `${mode}__${safeOutfit}__${safeState}`;
}

export function buildSceneSlotKey(
  mode: ProjectSlotMode,
  stationId?: string,
  stateId?: string
): string {
  const safeStation = sanitizeProjectSlug(stationId || "overview", "overview");
  const safeState = sanitizeProjectSlug(stateId || "default", "default");
  return `${mode}__${safeStation}__${safeState}`;
}

export function buildStorySceneSlotKey(
  mode: "scene_solo" | "stage_multi" = "scene_solo",
  variantTag = "main"
): string {
  const safeTag = sanitizeProjectSlug(variantTag || "main", "main");
  return `${mode}__${safeTag}`;
}

export function normalizeTagKey(tag: string): string {
  return String(tag ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function resolveTagsWithOverride(
  appTags: string[] | undefined,
  overrideTags: string[] | undefined,
  mode: ProjectTagOverrideMode | undefined,
  removedTags?: string[]
): string[] {
  const dedupe = (list: string[]): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of list) {
      const clean = String(raw ?? "").trim();
      if (!clean) continue;
      const key = normalizeTagKey(clean);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
    }
    return out;
  };

  if (mode === "replace") {
    return dedupe(overrideTags ?? []);
  }

  const removedSet = new Set((removedTags ?? []).map(normalizeTagKey).filter(Boolean));
  const keptApp = (appTags ?? []).filter((t) => {
    const k = normalizeTagKey(t);
    return Boolean(k) && !removedSet.has(k);
  });
  return dedupe([...keptApp, ...(overrideTags ?? [])]);
}

const DEFAULT_CATEGORY_KEYWORDS: Record<string, string[]> = {
  intima: [
    "lingerie",
    "bra",
    "panties",
    "underwear",
    "garter",
    "corset",
    "stockings",
    "negligee",
    "babydoll",
    "sheer",
    "see-through",
    "harness",
    "collar",
    "bdsm",
    "thong",
    "intima",
    "vulgar"
  ],
  banho: [
    "towel",
    "bath",
    "nude",
    "naked",
    "swimsuit",
    "bikini",
    "wet",
    "steam",
    "banho"
  ],
  cosplay: [
    "maid",
    "bunny",
    "armor",
    "witch",
    "nurse",
    "school_uniform",
    "school uniform",
    "knight",
    "cosplay",
    "fantasia",
    "costume",
    "ears"
  ],
  viagem: [
    "cloak",
    "cape",
    "hood",
    "boots",
    "riding",
    "travel",
    "leather_jacket",
    "leather jacket",
    "coat",
    "viagem"
  ],
  corte: [
    "gown",
    "dress",
    "noble",
    "velvet",
    "silk",
    "victorian",
    "gothic",
    "medieval",
    "corte"
  ]
};

export function getEffectiveOutfitCategories(
  project?: ConnectedProjectConfig | null
): ProjectOutfitCategoryDef[] {
  if (project?.taxonomy?.outfitCategories && project.taxonomy.outfitCategories.length > 0) {
    return project.taxonomy.outfitCategories;
  }
  if (project?.appType === "dark_ages_chronicle") {
    return DARK_AGES_DEFAULT_OUTFIT_CATEGORIES;
  }
  return [
    { id: "casual", label: "Casual", color: "#3b82f6" },
    { id: "formal", label: "Formal", color: "#a855f7" },
    { id: "especial", label: "Especial", color: "#f59e0b" }
  ];
}

export function suggestOutfitCategory(
  tags: string[],
  name: string,
  categories: ProjectOutfitCategoryDef[]
): { categoryId: string; reason?: string } {
  const list = categories.length > 0 ? categories : DARK_AGES_DEFAULT_OUTFIT_CATEGORIES;
  const haystack = `${name ?? ""} ${(tags ?? []).join(" ")}`.toLowerCase();

  let bestId = list[0].id;
  let bestScore = 0;
  let bestReason: string | undefined;

  for (const cat of list) {
    const keywords = Array.from(
      new Set([
        ...(cat.autoKeywords ?? []),
        ...(DEFAULT_CATEGORY_KEYWORDS[cat.id.toLowerCase()] ?? [])
      ])
    );
    let score = 0;
    const matched: string[] = [];
    for (const kw of keywords) {
      const cleanKw = kw.trim().toLowerCase();
      if (!cleanKw) continue;
      if (haystack.includes(cleanKw)) {
        score += 1;
        if (matched.length < 3) matched.push(cleanKw);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = cat.id;
      bestReason = matched.join(", ");
    }
  }

  return { categoryId: bestId, reason: bestReason };
}
