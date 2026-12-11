import type { BridgeApiConfig, FaceRefMode } from "./projectTypes";
export * from "./projectTypes";
export * from "./tagSanitizer";

export type AppLanguage = "en" | "pt-BR";

export type PromptMode = "tags" | "natural";

export type WorkMode = "solo" | "scenery" | "stage2d" | "img2img";

export type ModelFamily =
  | "pony"
  | "illustrious"
  | "noobai"
  | "sdxl"
  | "anima"
  | "zimage"
  | "qwen_edit";

export type WorkflowEngineType = "checkpoint" | "unet" | "zimage" | "qwen_edit";

export interface FilmGrainConfig {
  enabled: boolean;
  intensity: number; // 0.05 a 0.60 (padrão 0.18)
  size?: number; // 0.5 a 3.0 (padrão 1.0)
}

export interface LutConfig {
  enabled: boolean;
  fileName: string;
  strength: number; // 0.00 a 1.00
}

export type EmbeddingTargetPrompt = "negative" | "positive" | "both";

export interface EmbeddingCatalogItem {
  fileName: string;
  token: string;
  targetPrompt: EmbeddingTargetPrompt;
  recommendedEngines: string[];
  artStyle: string;
  label: string;
  bestFor: string;
}

export type LutGroupKey = "cinematic_srgb" | "analog_color" | "bw_noir" | "film_print";

export interface LutCatalogItem {
  fileName: string;
  label: string;
  group: LutGroupKey;
  recommendedStrength: number;
  bestFor: string;
  moodTag: string;
}

export interface CrossEngineDetailerConfig {
  enabled: boolean;
  checkpointName: string;
  twoPass?: boolean;
  useDmd2Lora?: boolean;
}

export interface Img2ImgConfig {
  subMode: "remake" | "inpaint";
  sourceImagePath: string; // caminho local salvo em runtime/data/refs/ ou URL local do ComfyUI
  resizeMode: "keep" | "target"; // manter proporção da imagem ou ajustar para width/height da UI
  denoise: number; // padrão 0.50 no remake, 0.42 no inpaint
  maskDataUrl?: string; // PNG branco-no-preto gerado pelo Canvas 2D (apenas no subMode === "inpaint")
  maskInvert: boolean;
  maskBlendPixels: number; // padrão 32 (0 a 64)
  contextFactor: number; // padrão 2.0 (1.0 a 4.0)
  maskExpandPixels: number; // padrão 0 (0 a 32)
  colorMatchAfterInpaint: boolean;
  colorMatchStrength: number; // padrão 0.15
}

export type UpscalerScale = "2x" | "4x";
export type UpscalerArchitecture = "DAT2" | "DAT" | "ESRGAN" | "RRDBNet" | "SPAN";
export type UpscalerSpeedTier = "ultra_fast" | "fast" | "max_quality";
export type UpscalerArtStyle =
  | "anime"
  | "sprites_cartoon"
  | "3d_games"
  | "realistic"
  | "portrait"
  | "universal";

export interface UpscalerCatalogItem {
  modelName: string;
  label: string;
  scale: UpscalerScale;
  architecture: UpscalerArchitecture;
  speedTier: UpscalerSpeedTier;
  artStyle: UpscalerArtStyle;
  recommendedEngines: string[];
  bestFor: string;
  vramTip: string;
}

export interface HiresFixConfig {
  enabled: boolean;
  upscaler: string;
  upscaleBy: number;
  steps: number;
  denoise: number;
  colorMatchEnabled: boolean;
  colorMatchStrength: number;
}

export interface ExportImageRequest {
  imageUrl: string;
  defaultFilename: string;
  stripMetadata: boolean;
}

export interface ExportImageResult {
  saved: boolean;
  filePath?: string;
  strippedChunks?: number;
  error?: string;
}

export interface RefImageResult {
  relativePath: string;
  absolutePath: string;
  previewDataUrl: string;
  width?: number;
  height?: number;
}

export interface StageSlot {
  id: string;
  label: string;
  color: string;
  x: number; // 0.0 a 1.0
  y: number; // 0.0 a 1.0
  w: number; // 0.05 a 1.0
  h: number; // 0.05 a 1.0
  strength: number; // 0.5 a 1.5 (padrão 1.0)
  characterId: string;
  outfitId: string;
  poseAndExpression: string;
  extraPositive: string;
  useFaceRef: boolean;
  faceRefOverridePath?: string;
}

export interface IpAdapterConfig {
  enabled: boolean;
  modelName: string;
  clipVisionName: string;
  weight: number;
  weightType: string;
  startAt: number;
  endAt: number;
  imagePath?: string; // caminho local/relativo em runtime/data/refs/
  faceRefMode?: FaceRefMode;
}

export type ControlNetType = "union" | "openpose" | "depth" | "lineart" | "canny";

export interface ControlNetCatalogItem {
  modelName: string;
  label: string;
  badge?: string;
  controlType: ControlNetType;
  recommendedEngines: string[];
  needsUnionTypeNode: boolean;
  recommendedStrength: number;
  bestFor: string;
}

export type ModelPatchTargetEngine = "z_image" | "anima";
export type ModelPatchControlType =
  | "union"
  | "pose"
  | "depth"
  | "lineart"
  | "scribble"
  | "inpainting"
  | "any";

export interface ModelPatchCatalogItem {
  modelName: string;
  label: string;
  badge?: string;
  targetEngine: ModelPatchTargetEngine;
  controlType: ModelPatchControlType;
  applyNodeType: string;
  recommendedStrength: number;
  bestFor: string;
}

export interface IpAdapterCatalogItem {
  modelName: string;
  label: string;
  requiredClipVision: string;
  clipVisionShort?: string;
  recommendedEngines?: string[];
  bestFor: string;
}

export interface ControlNetConfig {
  enabled: boolean;
  modelName: string;
  unionType: string; // "auto" | "openpose" | "depth" | "canny/lineart/anime_lineart/mlsd" | etc.
  preprocessor: string; // "none" | nome do pré-processador detectado
  strength: number;
  startPercent: number;
  endPercent: number;
  imagePath?: string;
}

export interface LocalLlmConfig {
  endpoint: string; // padrão: "http://127.0.0.1:1234/v1" (LM Studio; suporta Ollama 11434 e KoboldCpp 5001)
  model: string; // "" = auto-detecta o primeiro modelo carregado em /v1/models
  temperature: number; // padrão 0.3
}

export type OnlineTranslatorProvider =
  | "auto_free"
  | "google_free"
  | "lingva_free"
  | "mymemory_free"
  | "lm_studio"
  | "offline_dict";

export interface OnlineTranslateRequest {
  text: string;
  sourceLang?: string;
  targetLang?: string;
  provider?: OnlineTranslatorProvider;
  preservePromptSyntax?: boolean;
  targetFamily?: ModelFamily;
}

export interface OnlineTranslateResult {
  ok: boolean;
  translatedText: string;
  providerUsed: string;
  elapsedMs: number;
  fallbackTriggered: boolean;
  warning?: string;
  error?: string;
}

export type RmbgEngineId =
  | "rmbg_20"
  | "birefnet_hr"
  | "ben2"
  | "ben3"
  | "rmbg_14_legacy";

export interface RmbgCatalogItem {
  id: RmbgEngineId;
  label: string;
  nodeType: string;
  modelName: string;
  bestFor: string;
  vramTip: string;
}

export type SamTier = "fast_base" | "balanced_large" | "max_huge" | "hq_balanced" | "hq_max";

export interface SamCatalogItem {
  modelName: string;
  label: string;
  tier: SamTier;
  bestFor: string;
  ramTip: string;
}

export interface SpriteRemoverConfig {
  engine: RmbgEngineId;
  processRes?: number;
  sensitivity?: number;
  refineForeground?: boolean;
  unloadModel?: boolean;
}

export interface AppConfig {
  uiLanguage?: AppLanguage;
  comfyUrl: string;
  offlineMode: boolean;
  allowedDomains: string[];
  defaultWorkflowId: string;
  comfyLorasDir?: string;
  comfyOutputDir?: string;
  localLlm?: LocalLlmConfig;
  danbooruLogin?: string;
  danbooruApiKey?: string;
  defaultTranslatorProvider?: OnlineTranslatorProvider;
  myMemoryEmail?: string;
  bridgeApi?: BridgeApiConfig;
}

export type AppSettings = AppConfig;

export interface GalleryEntry {
  id: string;
  filename: string;
  subfolder: string;
  type: "output" | "input" | "temp";
  localPath?: string; // caminho absoluto no disco se encontrado em comfyOutputDir
  previewUrl?: string; // studio-file://... ou http://127.0.0.1:8188/view?...
  createdAt: string; // ISO string
  favorite: boolean;
  source: "studio" | "comfy_import";
  workMode?: WorkMode;
  styleId?: string;
  styleName?: string;
  family?: ModelFamily;
  characterId?: string;
  characterName?: string;
  outfitId?: string;
  outfitName?: string;
  sceneId?: string;
  sceneName?: string;
  workflowId?: string;
  checkpoint?: string;
  unetName?: string;
  textEncoderName?: string;
  vaeName?: string;
  isVPred?: boolean;
  width?: number;
  height?: number;
  steps?: number;
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  clipSkip?: number;
  seed?: number;
  denoise?: number;
  positivePrompt?: string;
  negativePrompt?: string;
  poseAndExpression?: string;
  extraPositive?: string;
  extraNegative?: string;
  loras?: LoraEntry[];
  filmGrain?: FilmGrainConfig;
  lut?: LutConfig;
  crossEngineDetailer?: CrossEngineDetailerConfig;
  isSpriteCutout?: boolean;
  spriteRemover?: SpriteRemoverConfig;
  samModelName?: string;
  samDeviceMode?: string;
}

export interface GalleryQueryFilters {
  favoritesOnly?: boolean;
  characterId?: string;
  styleId?: string;
  family?: ModelFamily | "";
  workMode?: WorkMode | "";
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface GalleryListResult {
  items: GalleryEntry[];
  total: number;
  page: number;
  totalPages: number;
  availableCharacters: Array<{ id: string; name: string }>;
  availableStyles: Array<{ id: string; name: string }>;
}

export interface GalleryScanResult {
  scannedFiles: number;
  importedCount: number;
  outputDir: string;
  dirExists: boolean;
}

export interface GenerationMetadata {
  styleId?: string;
  styleName?: string;
  family?: ModelFamily;
  characterId?: string;
  characterName?: string;
  outfitId?: string;
  outfitName?: string;
  sceneId?: string;
  sceneName?: string;
  poseAndExpression?: string;
  extraPositive?: string;
  extraNegative?: string;
}

export interface BackupExportOptions {
  includeTagCsvs: boolean;
  includeHistory: boolean;
}

export interface BackupExportResult {
  saved: boolean;
  filePath?: string;
  fileCount?: number;
  error?: string;
}

export interface BackupInspectCounts {
  characters: number;
  outfits: number;
  scenes: number;
  styles: number;
  workflows: number;
  refs: number;
  history: number;
  other: number;
}

export interface BackupInspectResult {
  canceled: boolean;
  zipPath?: string;
  createdAt?: string;
  appVersion?: string;
  counts?: BackupInspectCounts;
  error?: string;
}

export interface BackupRestoreResult {
  ok: boolean;
  safetyBackupPath?: string;
  restoredFiles?: number;
  library?: LibraryData;
  config?: AppConfig;
  error?: string;
}

export interface DesktopShortcutResult {
  ok: boolean;
  shortcutPath?: string;
  targetPath?: string;
  error?: string;
}

export interface LlmCheckResult {
  online: boolean;
  models: string[];
  activeEndpoint: string;
  error?: string;
}

export interface PromptConvertRequest {
  textPt: string;
  targetFamily: ModelFamily;
  targetMode: PromptMode;
  preferLlm: boolean;
  provider?: OnlineTranslatorProvider;
  endpointOverride?: string;
}

export interface PromptConvertResult {
  engineUsed:
    | "local_llm"
    | "offline_dictionary"
    | "google_free"
    | "lingva_free"
    | "mymemory_free";
  modelName?: string;
  notice?: string;
  danbooru: {
    subjectBody: string;
    outfit: string;
    poseExpression: string;
    sceneLighting: string;
    combined: string;
  };
  naturalEn: string;
  suggestedNegative: string;
}

export type LoraFamily =
  | "pony"
  | "illustrious"
  | "noobai"
  | "sdxl"
  | "anima"
  | "zimage"
  | "qwen_edit"
  | "flux"
  | "sd15"
  | "unknown";

export type LoraFolderEngine =
  | "illustrious_noobai"
  | "pony"
  | "anima"
  | "zimage"
  | "sdxl"
  | "qwen_edit"
  | "flux"
  | "sd15"
  | "unknown";

export type LoraCategory =
  | "style"        // Estilo
  | "outfit"       // Roupa
  | "body"         // Corpo
  | "character"    // Personagem
  | "enhancement"  // Melhorias / Detalhes
  | "pose_scene"   // Pose / Cena
  | "slider"       // Slider / Ajuste
  | "other";       // Outros / Conceito

export type LoraCategoryGuess = LoraCategory;

export interface LoraCatalogEntry {
  comfyName: string;
  normalizedPath: string;
  fileName: string;
  displayName: string;
  engine: LoraFolderEngine;
  category: string;
  isSlider: boolean;
  triggerWords: string;
  detectedTriggerWords?: string[];
  defaultStrengthModel: number;
  defaultStrengthClip: number;
  minStrength: number;
  maxStrength: number;
  notes: string;
  favorite: boolean;
  userEdited: boolean;
  missingOnDisk?: boolean;
  baseModelRaw?: string;
  sha256?: string;
  source?: "safetensors_header" | "civitai" | "filename_heuristic" | "manual";
  updatedAt?: string;
}

export interface LoraCatalogFile {
  version: string;
  updatedAt: string;
  entries: Record<string, LoraCatalogEntry>;
}

export interface LoraCatalogSyncResult {
  catalog: LoraCatalogFile;
  scannedCount: number;
  comfyCount: number;
  addedCount: number;
  missingCount: number;
  lorasDir: string;
  dirExists: boolean;
  comfySynced: boolean;
}

export interface LoraCatalogEntryPatch {
  displayName?: string;
  engine?: LoraFolderEngine;
  category?: string;
  isSlider?: boolean;
  triggerWords?: string;
  defaultStrengthModel?: number;
  defaultStrengthClip?: number;
  minStrength?: number;
  maxStrength?: number;
  notes?: string;
  favorite?: boolean;
  userEdited?: boolean;
}

export interface LoraCatalogItem {
  filename: string;
  family: LoraFamily;
  baseModelRaw?: string;
  triggerWords: string[];
  recommendedWeight?: number;
  categoryGuess: LoraCategory;
  favorite?: boolean;
  userCategoryOverride?: boolean;
  description?: string;
  sha256?: string;
  source: "safetensors_header" | "civitai" | "filename_heuristic" | "manual";
  updatedAt: string;
}

export type LoraCatalogMap = Record<string, LoraCatalogItem>;

export type PoseRecommendation = "sprite" | "scene" | "portrait" | "action" | "nsfw" | "both";

export interface PoseCatalogItem {
  id: string;
  label: string;
  tags: string;
  natural?: string;
  recommendedFor: PoseRecommendation;
  badge: string;
  description: string;
}

export interface PoseCatalog {
  framing: PoseCatalogItem[];
  angles: PoseCatalogItem[];
  lighting: PoseCatalogItem[];
  posesSprite: PoseCatalogItem[];
  posesScene: PoseCatalogItem[];
  posesAction: PoseCatalogItem[];
  posesIntimate: PoseCatalogItem[];
  multiInteraction: PoseCatalogItem[];
  expressions: PoseCatalogItem[];
}

export interface LoraEntry {
  name: string;
  strengthModel: number;
  strengthClip: number;
  enabled: boolean;
  triggerWords?: string;
}

export type DetailerGroupKey =
  | "head_face"
  | "body_extremities"
  | "clothes_accessories"
  | "nsfw";

export type DetectorArtStyle = "anime" | "realistic_3d" | "universal";

export type DetailerPassKey =
  | "face"
  | "head_hair"
  | "hair"
  | "eyes"
  | "nose_tzone"
  | "mouth_lips"
  | "teeth"
  | "animal_ears"
  | "person"
  | "hands"
  | "nails"
  | "armpit"
  | "feet"
  | "clothes"
  | "footwear"
  | "glasses"
  | "jewelry"
  | "tattoo"
  | "anime_nsfw_aio"
  | "breasts"
  | "nipples"
  | "ass"
  | "vagina"
  | "penis";

export type LegacyDetailerPassKey = "nose" | "lips";

export interface DetectorCatalogItem {
  modelName: string;
  group: DetailerGroupKey;
  slotId: DetailerPassKey;
  extraSlotIds?: DetailerPassKey[];
  label: string;
  artStyle: DetectorArtStyle;
  recommendedEngines: string[];
  bestFor: string;
  recommendedDenoise: number;
  defaultPrompt: string;
}

export interface DetailerPassConfig {
  enabled: boolean;
  detector: string;
  denoise: number;
  steps: number;
  cfg: number;
  guideSize: number;
  bboxThreshold: number;
  feather?: number;
  promptOverride?: string;
}

export type DetailerConfig = Record<DetailerPassKey, DetailerPassConfig>;

export type SpriteEdgeDetail =
  | "none"
  | "PyMatting"
  | "GuidedFilter"
  | "VITMatte"
  | "VITMatte(local)"
  | "vitmatte-base-composition-1k";

export interface SpriteCutoutConfig {
  enabled: boolean;
  keepOriginal: boolean;
  edgeDetail?: SpriteEdgeDetail;
}

export interface StyleAvoidCombo {
  sampler?: string;
  scheduler?: string;
  maxCfg?: number;
  message: string;
}

export interface StyleProfile {
  id: string;
  name: string;
  category: "anime" | "3d" | "semirealista" | "realista" | "realistic";
  family: ModelFamily;
  isVPred: boolean;
  promptMode: PromptMode;
  defaultWorkflowId?: string;
  defaultCheckpoint: string;
  defaultUnet?: string;
  defaultTextEncoder?: string;
  defaultVae: string;
  defaultUpscaler: string;
  defaultFaceDetector: string;
  recommendedIpAdapter: {
    modelName: string;
    clipVisionName: string;
  };
  avoidCombos?: StyleAvoidCombo[];
  bestFor?: string;
  strengths?: string[];
  avoidFor?: string;
  spriteTip?: string;
  supportsIpAdapter?: boolean;
  supportsControlNet?: boolean;
  promptNotes?: string;
  positivePrefix: string;
  negativePrefix: string;
  defaults: {
    steps: number;
    cfg: number;
    sampler: string;
    scheduler: string;
    clipSkip: number;
    width: number;
    height: number;
  };
  loras?: LoraEntry[];
}

export type PortraitFieldValue = string | number | boolean;
export type PortraitBuilderState = Record<string, PortraitFieldValue>;

export interface PortraitFieldSpec {
  key: string;
  nodeName: string;
  kind: "select" | "float" | "boolean";
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  defaultValue: PortraitFieldValue;
}

export interface PortraitCatalog {
  source: "comfyui" | "cache";
  updatedAt: string;
  fields: Record<string, PortraitFieldSpec>;
}

export interface CharacterProfile {
  id: string;
  name: string;
  body: { tags: string; natural: string };
  face: { tags: string; natural: string };
  hair: { tags: string; natural: string };
  fixedNegative: string;
  portraitState?: PortraitBuilderState;
  loras?: LoraEntry[];
  faceRefImage?: string;
}

export interface OutfitProfile {
  id: string;
  name: string;
  tags: string;
  natural: string;
  loras?: LoraEntry[];
}

export interface SceneProfile {
  id: string;
  name: string;
  tags: string;
  natural: string;
}

export interface WorkflowBinding {
  nodeId: string;
  inputKey: string;
}

export interface WorkflowMap {
  id: string;
  name: string;
  engineType?: WorkflowEngineType;
  workflowFile: string;
  kind?: "generation" | "image_reader";
  outputNodeId?: string;
  defaultModel?: string;
  bindings: Record<string, WorkflowBinding>;
}

export interface LibraryData {
  styles: StyleProfile[];
  characters: CharacterProfile[];
  outfits: OutfitProfile[];
  scenes: SceneProfile[];
  workflows: WorkflowMap[];
  poseCatalog?: PoseCatalog;
  detectorsCatalog?: DetectorCatalogItem[];
  upscalersCatalog?: UpscalerCatalogItem[];
  rmbgCatalog?: RmbgCatalogItem[];
  samsCatalog?: SamCatalogItem[];
  embeddingsCatalog?: EmbeddingCatalogItem[];
  lutsCatalog?: LutCatalogItem[];
  controlNetCatalog?: ControlNetCatalogItem[];
  modelPatchesCatalog?: ModelPatchCatalogItem[];
  ipAdapterCatalog?: IpAdapterCatalogItem[];
}

export interface ComfySystemInfo {
  connected: boolean;
  comfyVersion?: string;
  gpuName?: string;
  vramFreeGb?: number;
  vramTotalGb?: number;
  ramFreeGb?: number;
  ramTotalGb?: number;
  checkpoints: string[];
  unets: string[];
  textEncoders: string[];
  ggufAvailable?: boolean;
  ggufUnets: string[];
  ggufClips: string[];
  hasFilmGrainNode: boolean;
  filmGrainNodeType?: string;
  embeddings: string[];
  luts: string[];
  lutNodeType: string | null;
  hasDmd2Lora: boolean;
  dmd2LoraName?: string;
  vaes: string[];
  upscalers: string[];
  samplers: string[];
  schedulers: string[];
  loras: string[];
  detectors: string[];
  sams: string[];
  samDeviceModes?: string[];
  hasComfyRmbg: boolean;
  rmbgModels: string[];
  birefnetModels: string[];
  rmbgAvailable: boolean;
  detailerAvailable: boolean;
  samAvailable: boolean;
  upscaleAvailable: boolean;
  colorMatchAvailable: boolean;
  inpaintAvailable: boolean;
  florence2Available: boolean;
  florence2Models: string[];
  florence2Tasks: string[];
  joyCaptionAvailable: boolean;
  joyCaptionModels: string[];
  joyCaptionTypes: string[];
  rmbgNode?: string;
  rmbgDetailMethods?: string[];
  ipAdapters: string[];
  clipVisions: string[];
  controlNets: string[];
  modelPatches: string[];
  hasZImageFunControlnet: boolean;
  hasAnimaLLLiteApply: boolean;
  controlNetPreprocessors: string[];
  ipAdapterAvailable: boolean;
  controlNetAvailable: boolean;
  ipAdapterWeightTypes?: string[];
  ipAdapterHasAttnMask?: boolean;
  unionControlNetAvailable?: boolean;
  unionControlNetTypes?: string[];
  error?: string;
}

export interface Stage2DRequestSlot {
  x: number;
  y: number;
  w: number;
  h: number;
  strength: number;
  prompt: string;
  faceRefPath?: string;
}

export interface GenerationRequest {
  workMode: WorkMode;
  workflowId: string;
  checkpoint: string;
  unetName?: string;
  textEncoderName?: string;
  isVPred: boolean;
  vaeName: string;
  hiresFix: HiresFixConfig;
  positivePrompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  steps: number;
  cfg: number;
  sampler: string;
  scheduler: string;
  clipSkip: number;
  seed: number;
  denoise: number;
  filenamePrefix: string;
  useRawWorkflow: boolean;
  rawWorkflowJson?: string;
  loras: LoraEntry[];
  detailer?: DetailerConfig;
  filmGrain?: FilmGrainConfig;
  lut?: LutConfig;
  crossEngineDetailer?: CrossEngineDetailerConfig;
  spriteCutout?: SpriteCutoutConfig;
  spriteMode?: boolean;
  spriteRemover?: SpriteRemoverConfig;
  samModelName?: string;
  samDeviceMode?: string;
  stage2d?: {
    globalSubjectTags: string;
    globalInteraction: string;
    slots: Stage2DRequestSlot[];
  };
  ipAdapter?: IpAdapterConfig;
  controlNet?: ControlNetConfig;
  img2img?: Img2ImgConfig;
  metadata?: GenerationMetadata;
}

export interface GeneratedImageInfo {
  filename: string;
  subfolder: string;
  type: string;
  url: string;
  seed: number;
  timestamp: string;
}

export interface GenerationProgressEvent {
  stage: "queued" | "running" | "progress" | "done" | "error";
  promptId?: string;
  step?: number;
  maxSteps?: number;
  node?: string | null;
  message?: string;
  images?: GeneratedImageInfo[];
}

export interface NetworkLogEntry {
  timestamp: string;
  url: string;
  host: string;
  status: "allowed" | "blocked";
  reason: string;
  source: "renderer" | "main";
}

export interface TagEntry {
  tag: string;
  category: number;
  count: number;
  alias: string;
}

export interface RelatedTagEntry {
  tag: string;
  category: number;
  count: number;
  coCount: number;
  percent: number;
}

export interface TagEngineStatus {
  tagsCsvExists: boolean;
  cooccurrenceCsvExists: boolean;
  indexReady: boolean;
  indexing: boolean;
  indexingProgress: number;
  indexingMessage: string;
  totalTags: number;
  indexedTagCount: number;
  defaultSourceDir: string;
  error?: string;
}

export type CharacterLookupMode = "offline" | "online";

export type CharacterLookupProvider =
  | "offline"
  | "danbooru"
  | "safebooru"
  | "offline_wiki"
  | "wikipedia"
  | "jikan";

export interface CharacterSearchResult {
  tag: string;
  displayName: string;
  copyright?: string;
  count: number;
  source: CharacterLookupMode;
  provider?: CharacterLookupProvider;
  alias?: string;
  summary?: string;
}

export interface CharacterSearchResponse {
  results: CharacterSearchResult[];
  provider?: CharacterLookupProvider;
  sourceNotice?: string;
}

export interface CharacterTagBucketItem {
  tag: string;
  percent: number;
  count: number;
}

export interface CharacterLookupDetails {
  characterTag: string;
  displayName: string;
  copyright?: string;
  source: CharacterLookupMode;
  provider?: CharacterLookupProvider;
  sourceNotice?: string;
  wikiSummary?: string;
  body: CharacterTagBucketItem[];
  face: CharacterTagBucketItem[];
  hair: CharacterTagBucketItem[];
  outfit: CharacterTagBucketItem[];
  other: CharacterTagBucketItem[];
  naturalSummary: {
    body: string;
    face: string;
    hair: string;
    outfit: string;
  };
}

export interface Wd14Info {
  available: boolean;
  classType: string;
  models: string[];
  defaultModel: string;
}

export interface PickedImageFile {
  filePath: string;
  fileName: string;
  previewDataUrl: string;
}

export type ImageReadEngine = "wd14" | "florence2" | "joycaption";

export interface JoyCaptionExtraOptionsConfig {
  includeLighting?: boolean;
  includeCameraAngle?: boolean;
  includeNsfw?: boolean;
  avoidMeta?: boolean;
}

export interface ImageReadRequest {
  engine?: ImageReadEngine;
  filePath?: string;
  imageBase64?: string;
  fileName?: string;
  workflowId?: string;
  model?: string;
  threshold?: number;
  characterThreshold?: number;
  excludeTags?: string;
  florenceModel?: string;
  florenceTask?: string;
  joyModel?: string;
  joyQuantization?: string;
  joyCaptionType?: string;
  joyCaptionLength?: string;
  joyExtraOptions?: JoyCaptionExtraOptionsConfig;
  freeBeforeRead?: boolean;
  autoFreeMemory?: boolean;
  splitWithLocalLlm?: boolean;
}

export interface ImageReadProgressEvent {
  stage: "uploading" | "running" | "freeing" | "classifying" | "done" | "error";
  message: string;
}

export interface ImageReadBlockSuggestion {
  tags: string;
  natural: string;
}

export interface ImageReadResult {
  engineUsed?: ImageReadEngine;
  rawNaturalDescription?: string;
  splitMethod?: "wd14_rules" | "local_llm" | "offline_heuristic";
  previewUrl: string;
  uploadedFilename: string;
  modelUsed: string;
  memoryFreed: boolean;
  rawTags: string[];
  groups: {
    character: string[];
    body: string[];
    face: string[];
    hair: string[];
    outfit: string[];
    scene: string[];
    other: string[];
  };
  suggested: {
    characterName: string;
    characterTag: string;
    body: ImageReadBlockSuggestion;
    face: ImageReadBlockSuggestion;
    hair: ImageReadBlockSuggestion;
    outfit: ImageReadBlockSuggestion;
    scene: ImageReadBlockSuggestion;
  };
}