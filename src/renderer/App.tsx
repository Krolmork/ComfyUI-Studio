import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  getCheckpointCompatibilitySummary,
  getLoraIncompatibilityReason,
  isLoraCompatibleWithFamily
} from "../shared/guides";
import { compilePrompts } from "../shared/promptCompiler";
import {
  ActiveProjectSlotTarget,
  AppConfig,
  BridgeStatus,
  CharacterProfile,
  ComfySystemInfo,
  ConnectedProjectConfig,
  ControlNetConfig,
  CrossEngineDetailerConfig,
  DetailerConfig,
  EmbeddingCatalogItem,
  FilmGrainConfig,
  GalleryEntry,
  GeneratedImageInfo,
  GenerationProgressEvent,
  GenerationRequest,
  HiresFixConfig,
  Img2ImgConfig,
  IpAdapterConfig,
  LibraryData,
  LoraCatalogEntry,
  LoraCatalogEntryPatch,
  LoraCatalogFile,
  LoraEntry,
  LutCatalogItem,
  LutConfig,
  LutGroupKey,
  ModelFamily,
  OnlineTranslatorProvider,
  OutfitProfile,
  resolveTagsWithOverride,
  SpriteCutoutConfig,
  SpriteEdgeDetail,
  SpriteRemoverConfig,
  StageSlot,
  StyleProfile,
  TagEngineStatus,
  UpscalerCatalogItem,
  WorkMode
} from "../shared/types";
import { BackupModal } from "./components/BackupModal";
import { CharacterFinderModal } from "./components/CharacterFinderModal";
import {
  CommandPaletteItem,
  CommandPaletteModal
} from "./components/common/CommandPaletteModal";
import { ImageContextMenu } from "./components/common/ImageContextMenu";
import { ImageLightboxModal, LightboxImageItem } from "./components/common/ImageLightboxModal";
import {
  getTooltipSpeedMode,
  setTooltipSpeedMode,
  StudioTooltip
} from "./components/common/StudioTooltip";
import { getTooltip } from "./data/tooltips";
import { translate, useI18n } from "./i18n";
import { EditableKind, EntityModal } from "./components/EntityModal";
import { EngineStyleSelector } from "./components/EngineStyleSelector";
import { GalleryModal } from "./components/GalleryModal";
import { ImageReaderModal } from "./components/ImageReaderModal";
import { Img2ImgInpaintCanvas } from "./components/Img2ImgInpaintCanvas";
import {
  buildMergedLoraStack,
  isLoraAvailableInComfy,
  LoraStackPanel,
  MergedLoraItem,
  normalizeLoraPath,
  resolveLoraCatalogEntry,
  SlotLoraGroup
} from "./components/LoraStackPanel";
import { NetworkModal } from "./components/NetworkModal";
import { PortraitCreatorModal } from "./components/PortraitCreatorModal";
import { PoseDirectorPanel } from "./components/PoseDirectorPanel";
import {
  autoCalibrateDetailersForStyle,
  createDefaultDetailerConfig,
  DETAILER_PASS_KEYS,
  DetailerSuitePanel,
  detectStyleArtBucket,
  pickBestDetector,
  syncDetailerDetectors
} from "./components/DetailerSuitePanel";
import { SpriteCutoutCard } from "./components/PostProcessPanel";
import { PromptConverterModal } from "./components/PromptConverterModal";
import { LibraryManagerView } from "./components/library/LibraryManagerView";
import { ResizablePanelDivider } from "./components/layout/ResizablePanelDivider";
import { StatusBar } from "./components/layout/StatusBar";
import { OpenProjectSlotPayload, ProjectsWorkspace } from "./components/projects/ProjectsWorkspace";
import { QuickTranslateBar } from "./components/QuickTranslateBar";
import {
  ReferenceControlPanel,
  suggestClipVisionForIpAdapter
} from "./components/ReferenceControlPanel";
import {
  createInitialStageSlots,
  SceneStage2D,
  StageSlotInspector,
  suggestGlobalSubjectTags
} from "./components/SceneStage2D";
import {
  estimatePipelineLoad,
  InspectorSectionId,
  PipelineRibbon
} from "./components/studio/PipelineRibbon";
import { TagPromptInput } from "./components/TagPromptInput";

const RESOLUTION_PRESETS = [
  { label: "Retrato (832x1216)", w: 832, h: 1216 },
  { label: "Quadrado (1024x1024)", w: 1024, h: 1024 },
  { label: "Paisagem (1216x832)", w: 1216, h: 832 },
  { label: "Cenário Wide (1344x768)", w: 1344, h: 768 }
];

const ANIMA_RESOLUTION_PRESETS = [
  { label: "Anima Retrato (1024x1344)", w: 1024, h: 1344 },
  { label: "Quadrado (1024x1024)", w: 1024, h: 1024 },
  { label: "Paisagem (1344x1024)", w: 1344, h: 1024 },
  { label: "Cenário Wide (1344x768)", w: 1344, h: 768 }
];

const ZIMAGE_RESOLUTION_PRESETS = [
  { label: "Portra Retrato (896x1152)", w: 896, h: 1152 },
  { label: "Quadrado (1024x1024)", w: 1024, h: 1024 },
  { label: "Paisagem (1152x896)", w: 1152, h: 896 },
  { label: "Cinema (1344x768)", w: 1344, h: 768 }
];

const WIDESCREEN_PRESETS = [
  { label: "Cenário Wide (1344x768)", w: 1344, h: 768 },
  { label: "Paisagem (1216x832)", w: 1216, h: 832 },
  { label: "Cinema (1536x640)", w: 1536, h: 640 }
];

const REPLACE_UNDERSCORE_KEY = "comfyui_studio_replace_underscore";
const STUDIO_LAYOUT_KEY = "comfyui_studio_layout_v14";
const STUDIO_ACCORDIONS_KEY = "comfyui_studio_accordions_v14";
const DEFAULT_LEFT_WIDTH = 296;
const DEFAULT_RIGHT_WIDTH = 332;

type DirectionAccordionKey = "prompt" | "character" | "outfit" | "scene" | "poses";

interface StudioLayoutPrefs {
  leftWidth: number;
  rightWidth: number;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
}

function loadLayoutPrefs(): StudioLayoutPrefs {
  try {
    const raw = localStorage.getItem(STUDIO_LAYOUT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        leftWidth: Math.max(240, Math.min(400, Number(parsed.leftWidth) || DEFAULT_LEFT_WIDTH)),
        rightWidth: Math.max(280, Math.min(460, Number(parsed.rightWidth) || DEFAULT_RIGHT_WIDTH)),
        leftCollapsed: Boolean(parsed.leftCollapsed),
        rightCollapsed: Boolean(parsed.rightCollapsed)
      };
    }
  } catch {
    // ignora
  }
  return {
    leftWidth: DEFAULT_LEFT_WIDTH,
    rightWidth: DEFAULT_RIGHT_WIDTH,
    leftCollapsed: false,
    rightCollapsed: false
  };
}

function loadAccordionPrefs(): Record<DirectionAccordionKey, boolean> {
  try {
    const raw = localStorage.getItem(STUDIO_ACCORDIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        prompt: parsed.prompt !== false,
        character: Boolean(parsed.character),
        outfit: Boolean(parsed.outfit),
        scene: Boolean(parsed.scene),
        poses: Boolean(parsed.poses)
      };
    }
  } catch {
    // ignora
  }
  return {
    prompt: true,
    character: false,
    outfit: false,
    scene: false,
    poses: false
  };
}

function inferCheckpointFamily(checkpointName: string, fallbackFamily?: ModelFamily): ModelFamily {
  const lower = (checkpointName || "").toLowerCase();
  const withoutAnimagine = lower.replace(/animagine/g, "");
  if (/qwen[-_ ]?rapid|qwen[-_ ]?edit|qwen[-_ ]?image/.test(lower)) return "qwen_edit";
  if (/analogmadness[-_]?zit|z[-_ ]?image|(?:^|[^a-z0-9])zit(?:$|[^a-z0-9])|z[-_]?turbo/.test(lower)) {
    return "zimage";
  }
  if (
    /(?:^|[^a-z0-9])anima(?:$|[^a-z0-9])|wai[-_]?anima|hassaku[-_]?anima|nova[-_]?anime[-_]?am|moefussion[-_]?v3/.test(
      withoutAnimagine
    )
  ) {
    return "anima";
  }
  if (/noobai|noob[-_ ]?xl|vpred/.test(lower)) return "noobai";
  if (/pony|pdxl|anipony|cyberrealisticpony/.test(lower)) return "pony";
  if (/illustrious|nova3dcg|hassaku|wai.*il/.test(lower)) return "illustrious";
  return fallbackFamily ?? "sdxl";
}

function detectLoraFamilyMismatch(
  checkpointFamily: ModelFamily,
  loras: LoraEntry[],
  loraCatalog: LoraCatalogFile | null
): string[] {
  const warnings: string[] = [];
  if (checkpointFamily === "sdxl") return warnings;

  for (const lora of loras) {
    if (!lora.enabled || !lora.name?.trim()) continue;
    const rawName = lora.name.trim();
    const catItem = resolveLoraCatalogEntry(loraCatalog, rawName);
    if (catItem && catItem.engine !== "unknown") {
      const reason = getLoraIncompatibilityReason(catItem.engine, checkpointFamily);
      if (reason) {
        warnings.push(`"${catItem.displayName}": ${reason}`);
      }
      continue;
    }

    const lower = rawName.toLowerCase();
    const withoutAnimagine = lower.replace(/animagine/g, "");
    const isAnimaLora =
      /(?:^|[^a-z0-9])anima(?:$|[^a-z0-9])|wai[-_]?anima|hassaku[-_]?anima|nova[-_]?anime[-_]?am|moefussion[-_]?v3|(?:^|[\\/])anima[\\/]/.test(
        withoutAnimagine
      );
    const isPonyLora = /(?:^|[^a-z0-9])(pony|pdxl|pxl|xlp)(?:[^a-z0-9]|$)|pony/i.test(lower);
    const isIllNoobLora =
      /(?:^|[^a-z0-9])(ill|ilxl|illustrious|noobai|noob)(?:[^a-z0-9]|$)|illustrious|noobai/i.test(lower);
    const isSdxlLora = /sdxl|(?:^|[^a-z0-9])xl(?:[^a-z0-9]|$)/i.test(lower);

    if (checkpointFamily === "anima" && !isAnimaLora && (isPonyLora || isIllNoobLora || isSdxlLora)) {
      warnings.push(
        `LoRA possivelmente incompatível com motor ANIMA DiT: "${rawName}" parece ser da família SDXL/Pony/Illustrious.`
      );
    } else if (checkpointFamily !== "anima" && isAnimaLora) {
      warnings.push(
        `LoRA incompatível com família ${checkpointFamily.toUpperCase()}: "${rawName}" indica família Anima DiT.`
      );
    } else if ((checkpointFamily === "illustrious" || checkpointFamily === "noobai") && isPonyLora && !isIllNoobLora) {
      warnings.push(
        `LoRA possivelmente incompatível com família ${checkpointFamily.toUpperCase()}: "${rawName}" indica família Pony.`
      );
    } else if (checkpointFamily === "pony" && isIllNoobLora && !isPonyLora) {
      warnings.push(
        `LoRA possivelmente incompatível com família PONY: "${rawName}" indica família Illustrious/NoobAI.`
      );
    }
  }
  return warnings;
}

const LUT_GROUP_DEFS: Array<{ key: LutGroupKey; label: string }> = [
  { key: "cinematic_srgb", label: "Cinema sRGB (slay)" },
  { key: "analog_color", label: "Película Analógica (PoLUT)" },
  { key: "bw_noir", label: "Preto & Branco Noir (Tri-X)" },
  { key: "film_print", label: "Impressão de Cinema" }
];

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasEmbeddingToken(text: string, token: string): boolean {
  const clean = token.trim();
  if (!clean) return false;
  const rx = new RegExp(`(^|[,\\s])${escapeRegExp(clean)}(?=$|[,\\s:])`, "i");
  return rx.test(text);
}

function toggleEmbeddingToken(text: string, token: string): string {
  const clean = token.trim();
  if (!clean) return text;
  const parts = text
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const existsIdx = parts.findIndex((p) => p.toLowerCase() === clean.toLowerCase());
  if (existsIdx >= 0) {
    parts.splice(existsIdx, 1);
    return parts.join(", ");
  }
  return [clean, ...parts].join(", ");
}

function ensureEmbeddingTokens(text: string, tokens: string[]): string {
  const parts = text
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const lowerSet = new Set(parts.map((p) => p.toLowerCase()));
  const toPrepend: string[] = [];
  for (const tok of tokens) {
    const clean = tok.trim();
    if (!clean || lowerSet.has(clean.toLowerCase())) continue;
    lowerSet.add(clean.toLowerCase());
    toPrepend.push(clean);
  }
  return [...toPrepend, ...parts].join(", ");
}

function normalizeLegacySamName(raw?: string): string {
  const clean = (raw ?? "").trim();
  if (!clean) return "";
  const lower = clean.toLowerCase();
  if (lower === "sam_hq_vit_h.pth") return "sam_vit_h_4b8939.pth";
  if (lower === "sam_hq_vit_l.pth") return "sam_vit_l_0b3195.pth";
  if (lower === "sam_hq_vit_b.pth") return "sam_vit_b_01ec64.pth";
  return clean;
}

function pickCompatibleFallback(
  family: ModelFamily,
  available: string[],
  kind: "checkpoint" | "unet" | "clip" | "vae"
): string | null {
  if (!available || available.length === 0) return null;
  if (kind === "checkpoint") {
    if (family === "illustrious") {
      return available.find((c) => /illustrious|wai|hassaku|nova3dcg|ilxl/i.test(c)) ?? available[0];
    }
    if (family === "pony") {
      return available.find((c) => /pony|pdxl|cyberrealisticpony|anipony/i.test(c)) ?? available[0];
    }
    if (family === "noobai") {
      return available.find((c) => /noobai|noob[-_ ]?xl|vpred/i.test(c)) ?? available[0];
    }
    return available[0];
  }
  if (kind === "unet") {
    if (family === "qwen_edit") {
      return available.find((u) => /qwen.*edit|qwen.*rapid|qwen.*image/i.test(u)) ?? available[0];
    }
    if (family === "zimage") {
      return available.find((u) => /analogmadness|zit|z[-_]?image|z[-_]?turbo/i.test(u)) ?? available[0];
    }
    if (family === "anima") {
      return available.find((u) => /anima|moefussion|cosmos/i.test(u)) ?? available[0];
    }
    return available[0];
  }
  if (kind === "clip") {
    if (family === "qwen_edit") {
      return available.find((c) => /qwen.*2\.5.*vl/i.test(c)) ?? available[0];
    }
    if (family === "zimage") {
      return available.find((c) => /qwen.*3.*4b/i.test(c)) ?? available[0];
    }
    if (family === "anima") {
      return available.find((c) => /qwen.*3.*06b/i.test(c)) ?? available[0];
    }
    return available[0];
  }
  if (kind === "vae") {
    if (family === "qwen_edit" || family === "anima") {
      return available.find((v) => /qwen.*vae/i.test(v)) ?? available[0];
    }
    if (family === "zimage") {
      return available.find((v) => /^ae\.safetensors$|flux.*vae/i.test(v)) ?? available[0];
    }
    return available[0];
  }
  return available[0];
}

export const App: React.FC = () => {
  const { lang, setLang, t } = useI18n();
  const tip = (key: string) => getTooltip(key, lang);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [library, setLibrary] = useState<LibraryData | null>(null);
  const [system, setSystem] = useState<ComfySystemInfo | null>(null);
  const [runtimeDir, setRuntimeDir] = useState("");
  const [tagStatus, setTagStatus] = useState<TagEngineStatus | null>(null);
  const [bridgeStatus, setBridgeStatus] = useState<BridgeStatus | null>(null);
  const [replaceUnderscore, setReplaceUnderscore] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(REPLACE_UNDERSCORE_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });

  // Modo de Trabalho (Solo / Cenário Puro / Palco 2D)
  const [workMode, setWorkMode] = useState<WorkMode>("solo");
  const [stageView, setStageView] = useState<"editor" | "viewer">("editor");
  const [stageSlots, setStageSlots] = useState<StageSlot[]>([]);
  const [globalSubjectTags, setGlobalSubjectTags] = useState("2girls");
  const [globalInteraction, setGlobalInteraction] = useState("standing side by side, eye contact");
  const [img2img, setImg2img] = useState<Img2ImgConfig>({
    subMode: "remake",
    sourceImagePath: "",
    resizeMode: "keep",
    denoise: 0.5,
    maskDataUrl: undefined,
    maskInvert: false,
    maskBlendPixels: 32,
    contextFactor: 2.0,
    maskExpandPixels: 0,
    colorMatchAfterInpaint: true,
    colorMatchStrength: 0.15
  });
  const [imageReaderInitialRef, setImageReaderInitialRef] = useState<string | null>(null);

  // IP-Adapter & ControlNet
  const [ipAdapter, setIpAdapter] = useState<IpAdapterConfig>({
    enabled: false,
    modelName: "",
    clipVisionName: "",
    weight: 0.75,
    weightType: "linear",
    startAt: 0,
    endAt: 1
  });
  const [controlNet, setControlNet] = useState<ControlNetConfig>({
    enabled: false,
    modelName: "",
    unionType: "auto",
    preprocessor: "none",
    strength: 0.85,
    startPercent: 0,
    endPercent: 1
  });

  // Seleções modulares (Camada 1)
  const [styleId, setStyleId] = useState("");
  const [characterId, setCharacterId] = useState("");
  const [outfitId, setOutfitId] = useState("");
  const [sceneId, setSceneId] = useState("");
  const [poseAndExpression, setPoseAndExpression] = useState("upper body, looking at viewer, confident expression");
  const [extraPositive, setExtraPositive] = useState("");
  const [extraNegative, setExtraNegative] = useState("");

  // Parâmetros avançados (Camada 2)
  const [workflowId, setWorkflowId] = useState("base_sdxl");
  const [checkpoint, setCheckpoint] = useState("");
  const [unetName, setUnetName] = useState("");
  const [textEncoderName, setTextEncoderName] = useState("qwen_3_06b_base.safetensors");
  const [isVPred, setIsVPred] = useState(false);
  const [vaeName, setVaeName] = useState("baked");
  const [hiresFix, setHiresFix] = useState<HiresFixConfig>({
    enabled: false,
    upscaler: "",
    upscaleBy: 1.5,
    steps: 16,
    denoise: 0.25,
    colorMatchEnabled: true,
    colorMatchStrength: 0.35
  });
  const [missingCheckpointNotice, setMissingCheckpointNotice] = useState<string | null>(null);
  const [width, setWidth] = useState(832);
  const [height, setHeight] = useState(1216);
  const [steps, setSteps] = useState(26);
  const [cfg, setCfg] = useState(6.5);
  const [sampler, setSampler] = useState("euler_ancestral");
  const [scheduler, setScheduler] = useState("normal");
  const [clipSkip, setClipSkip] = useState(-2);
  const [denoise, setDenoise] = useState(1);
  const [seed, setSeed] = useState(-1);
  const [filenamePrefix, setFilenamePrefix] = useState("ComfyUI_Studio");

  // LoRAs (pilha dinâmica + overrides de sessão para LoRAs herdadas + catálogo inteligente)
  const [manualLoras, setManualLoras] = useState<LoraEntry[]>([]);
  const [inheritedLoraOverrides, setInheritedLoraOverrides] = useState<Record<string, Partial<LoraEntry>>>({});
  const [loraCatalog, setLoraCatalog] = useState<LoraCatalogFile | null>(null);
  const [scanningLoras, setScanningLoras] = useState(false);

  // Pós-processamento: ADetailer (9 passes) + Cross-Engine SDXL + Film Grain + Modo Sprite (PNG Transparente)
  const [detailer, setDetailer] = useState<DetailerConfig>(() => createDefaultDetailerConfig());
  const [filmGrain, setFilmGrain] = useState<FilmGrainConfig>({
    enabled: false,
    intensity: 0.18,
    size: 1.0
  });
  const [lut, setLut] = useState<LutConfig>({
    enabled: false,
    fileName: "slay-04-film.cube",
    strength: 0.7
  });
  const [embeddingsBarOpen, setEmbeddingsBarOpen] = useState(true);
  const [crossEngineDetailer, setCrossEngineDetailer] = useState<CrossEngineDetailerConfig>({
    enabled: false,
    checkpointName: "",
    twoPass: true,
    useDmd2Lora: false
  });
  const [spriteCutout, setSpriteCutout] = useState<SpriteCutoutConfig>({
    enabled: false,
    keepOriginal: true,
    edgeDetail: "PyMatting"
  });
  const [spriteRemover, setSpriteRemover] = useState<SpriteRemoverConfig>({
    engine: "rmbg_20",
    processRes: 1024,
    sensitivity: 1.0,
    refineForeground: true,
    unloadModel: true
  });
  const [samModelName, setSamModelName] = useState("sam_vit_b_01ec64.pth");
  const [samDeviceMode, setSamDeviceMode] = useState("AUTO");
  const [translatorProvider, setTranslatorProvider] =
    useState<OnlineTranslatorProvider>("auto_free");
  const [viewerCheckerboard, setViewerCheckerboard] = useState(false);

  // Navegação principal (Estúdio Livre vs Projetos Conectados)
  const [activeSection, setActiveSection] = useState<"studio" | "projects" | "library">("studio");
  const [projectsPendingCount, setProjectsPendingCount] = useState(0);

  // Navegação por seções do Inspetor Direito + Layout Redimensionável (V1.4.0-B)
  const [activeInspectorSection, setActiveInspectorSection] = useState<InspectorSectionId>("base");
  const [inspectorShowAll, setInspectorShowAll] = useState(false);
  const [selectedStageSlotId, setSelectedStageSlotId] = useState<string | null>(null);
  const [layoutPrefs, setLayoutPrefs] = useState<StudioLayoutPrefs>(() => loadLayoutPrefs());
  const userManuallyToggledLeftRef = useRef(false);
  const [openAccordions, setOpenAccordions] = useState<Record<DirectionAccordionKey, boolean>>(() =>
    loadAccordionPrefs()
  );
  const [filmstripOpen, setFilmstripOpen] = useState(true);
  const [manualPromptOverride, setManualPromptOverride] = useState(false);
  const [rawPositive, setRawPositive] = useState("");
  const [rawNegative, setRawNegative] = useState("");
  const [useRawWorkflow, setUseRawWorkflow] = useState(false);
  const [rawWorkflowJson, setRawWorkflowJson] = useState("");

  // Geração, progresso e galeria
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState<GenerationProgressEvent | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [gallery, setGallery] = useState<GeneratedImageInfo[]>([]);
  const [activeImage, setActiveImage] = useState<GeneratedImageInfo | null>(null);

  // Modais
  const [entityModal, setEntityModal] = useState<{ kind: EditableKind; initial: any } | null>(null);
  const [portraitModal, setPortraitModal] = useState<{ initial: CharacterProfile | null } | null>(null);
  const [showCharacterFinder, setShowCharacterFinder] = useState(false);
  const [showImageReader, setShowImageReader] = useState(false);
  const [showPromptConverter, setShowPromptConverter] = useState(false);
  const [showGalleryModal, setShowGalleryModal] = useState(false);
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [showNetworkModal, setShowNetworkModal] = useState(false);
  const [showEngineModal, setShowEngineModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [paletteProjects, setPaletteProjects] = useState<ConnectedProjectConfig[]>([]);
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);

  // Round-Trip: Slot de Projeto vinculado ao Estúdio Livre (V1.3.1)
  const [activeProjectSlotTarget, setActiveProjectSlotTarget] =
    useState<ActiveProjectSlotTarget | null>(null);
  const [committingSlot, setCommittingSlot] = useState(false);

  // Lightbox + Menu de Contexto do Palco do Estúdio Livre (V1.3.1)
  const [studioLightboxIndex, setStudioLightboxIndex] = useState<number | null>(null);
  const [studioContextMenu, setStudioContextMenu] = useState<{
    x: number;
    y: number;
    img: GeneratedImageInfo;
    index: number;
  } | null>(null);

  const showTempNotice = (msg: string, ms = 3000) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, ms);
  };

  const toggleReplaceUnderscore = () => {
    setReplaceUnderscore((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(REPLACE_UNDERSCORE_KEY, String(next));
      } catch {
        // Ignora indisponibilidade de localStorage
      }
      return next;
    });
  };

  const applyStyleDefaults = (style: StyleProfile, info: ComfySystemInfo | null) => {
    const availableCheckpoints = info?.checkpoints ?? [];
    const availableUnets = info?.unets ?? [];
    const availableTextEncoders = info?.textEncoders ?? [];
    const availableGgufUnets = info?.ggufUnets ?? [];
    const availableGgufClips = info?.ggufClips ?? [];
    const availableVaes = info?.vaes ?? [];
    const availableUpscalers = info?.upscalers ?? [];
    const availableDetectors = info?.detectors ?? [];
    const availableIpAdapters = info?.ipAdapters ?? [];
    const availableClipVisions = info?.clipVisions ?? [];

    const targetWorkflowId = style.defaultWorkflowId?.trim() || "base_sdxl";
    const isQwenEditStyle = targetWorkflowId === "base_qwen_edit" || style.family === "qwen_edit";
    const isZImageStyle = targetWorkflowId === "base_zimage" || style.family === "zimage";
    const isAnimaStyle = targetWorkflowId === "base_anima" || style.family === "anima";
    const isNonSdxlStyle = isAnimaStyle || isZImageStyle || isQwenEditStyle;

    setWorkflowId(targetWorkflowId);
    setSteps(style.defaults.steps);
    setCfg(style.defaults.cfg);
    setSampler(style.defaults.sampler);
    setScheduler(style.defaults.scheduler);
    setClipSkip(style.defaults.clipSkip);
    setWidth(style.defaults.width);
    setHeight(style.defaults.height);
    setIsVPred(isNonSdxlStyle ? false : Boolean(style.isVPred));

    if (isQwenEditStyle) {
      const desiredGguf = (style.defaultUnet || "Qwen-Rapid-NSFW-v23_Q3_K.gguf").trim();
      if (availableGgufUnets.includes(desiredGguf)) {
        setUnetName(desiredGguf);
        setMissingCheckpointNotice(null);
      } else {
        const pickedGguf = pickCompatibleFallback("qwen_edit", availableGgufUnets, "unet");
        setUnetName(pickedGguf ?? desiredGguf);
        if (info?.connected) {
          setMissingCheckpointNotice(
            !info.ggufAvailable
              ? t("fallback.ggufNodeMissing", { expected: desiredGguf })
              : pickedGguf
                ? t("fallback.unetAutoSelected", { expected: desiredGguf, selected: pickedGguf })
                : t("fallback.unetMissingNone", { expected: desiredGguf })
          );
        } else {
          setMissingCheckpointNotice(null);
        }
      }

      const desiredClip = (
        style.defaultTextEncoder || "Qwen2.5-VL-7B-Instruct-abliterated-Q4_K_M.gguf"
      ).trim();
      if (availableGgufClips.includes(desiredClip)) {
        setTextEncoderName(desiredClip);
      } else {
        setTextEncoderName(
          pickCompatibleFallback("qwen_edit", availableGgufClips, "clip") ?? desiredClip
        );
      }

      const desiredVae = (style.defaultVae || "qwen_image_vae.safetensors").trim();
      setVaeName(
        availableVaes.length === 0 || availableVaes.includes(desiredVae)
          ? desiredVae
          : pickCompatibleFallback("qwen_edit", availableVaes, "vae") ?? desiredVae
      );

      // Ativa automaticamente o modo IMG2IMG / Edição por Comando de Texto
      setWorkMode("img2img");
      setImg2img((prev) => ({ ...prev, subMode: "remake" }));
      showTempNotice(t("notice.qwenMode"), 5200);
    } else if (isZImageStyle) {
      const desiredUnet = (style.defaultUnet || "AnalogMadness_ZiT_v2.0_fp8.safetensors").trim();
      if (availableUnets.length === 0 || availableUnets.includes(desiredUnet)) {
        setUnetName(desiredUnet);
        setMissingCheckpointNotice(null);
      } else {
        const pickedUnet = pickCompatibleFallback("zimage", availableUnets, "unet");
        setUnetName(pickedUnet ?? desiredUnet);
        if (info?.connected) {
          setMissingCheckpointNotice(
            pickedUnet
              ? t("fallback.unetAutoSelected", { expected: desiredUnet, selected: pickedUnet })
              : t("fallback.unetMissingNone", { expected: desiredUnet })
          );
        } else {
          setMissingCheckpointNotice(null);
        }
      }

      const desiredTe = (style.defaultTextEncoder || "qwen3_4b_fp8_scaled.safetensors").trim();
      setTextEncoderName(
        availableTextEncoders.length === 0 || availableTextEncoders.includes(desiredTe)
          ? desiredTe
          : pickCompatibleFallback("zimage", availableTextEncoders, "clip") ?? desiredTe
      );

      const desiredVae = (style.defaultVae || "ae.safetensors").trim();
      setVaeName(
        availableVaes.length === 0 || availableVaes.includes(desiredVae)
          ? desiredVae
          : pickCompatibleFallback("zimage", availableVaes, "vae") ?? desiredVae
      );
    } else if (isAnimaStyle) {
      // Modelo Anima (UNET / diffusion_models)
      const desiredUnet = (style.defaultUnet || "").trim();
      if (desiredUnet && (availableUnets.length === 0 || availableUnets.includes(desiredUnet))) {
        setUnetName(desiredUnet);
        setMissingCheckpointNotice(null);
      } else {
        const pickedUnet = pickCompatibleFallback("anima", availableUnets, "unet");
        if (pickedUnet) {
          setUnetName(pickedUnet);
        } else if (desiredUnet) {
          setUnetName(desiredUnet);
        }
        if (info?.connected && desiredUnet && !availableUnets.includes(desiredUnet)) {
          setMissingCheckpointNotice(
            pickedUnet
              ? t("fallback.unetAutoSelected", { expected: desiredUnet, selected: pickedUnet })
              : t("fallback.unetMissingNone", { expected: desiredUnet })
          );
        } else {
          setMissingCheckpointNotice(null);
        }
      }

      // Text Encoder (CLIPLoader)
      const desiredTe = (style.defaultTextEncoder || "qwen_3_06b_base.safetensors").trim();
      if (availableTextEncoders.length === 0 || availableTextEncoders.includes(desiredTe)) {
        setTextEncoderName(desiredTe);
      } else {
        setTextEncoderName(
          pickCompatibleFallback("anima", availableTextEncoders, "clip") ?? desiredTe
        );
      }

      // VAE dedicado do Anima
      const desiredVae = (style.defaultVae || "qwen_image_vae.safetensors").trim();
      if (availableVaes.length === 0 || availableVaes.includes(desiredVae)) {
        setVaeName(desiredVae);
      } else {
        setVaeName(pickCompatibleFallback("anima", availableVaes, "vae") ?? desiredVae);
      }
    } else {
      // VAE automático do estilo SDXL ("baked" ou arquivo externo)
      const desiredVae = (style.defaultVae || "baked").trim();
      if (desiredVae.toLowerCase() === "baked") {
        setVaeName("baked");
      } else if (availableVaes.length === 0 || availableVaes.includes(desiredVae)) {
        setVaeName(desiredVae);
      } else {
        setVaeName("baked");
      }

      // Checkpoint com fallback automático heurístico + aviso discreto não-destrutivo
      if (availableCheckpoints.includes(style.defaultCheckpoint)) {
        setCheckpoint(style.defaultCheckpoint);
        setMissingCheckpointNotice(null);
      } else {
        const pickedCkpt = pickCompatibleFallback(style.family, availableCheckpoints, "checkpoint");
        if (pickedCkpt) {
          setCheckpoint(pickedCkpt);
        } else if (style.defaultCheckpoint) {
          setCheckpoint(style.defaultCheckpoint);
        }
        if (info?.connected && style.defaultCheckpoint) {
          setMissingCheckpointNotice(
            pickedCkpt
              ? t("fallback.checkpointAutoSelected", {
                  expected: style.defaultCheckpoint,
                  selected: pickedCkpt
                })
              : t("fallback.checkpointMissingNone", { expected: style.defaultCheckpoint })
          );
        } else {
          setMissingCheckpointNotice(null);
        }
      }
    }

    // Upscaler recomendado para HiRes Fix
    if (style.defaultUpscaler) {
      setHiresFix((prev) => {
        const nextUpscaler =
          availableUpscalers.length === 0 || availableUpscalers.includes(style.defaultUpscaler)
            ? style.defaultUpscaler
            : prev.upscaler && availableUpscalers.includes(prev.upscaler)
              ? prev.upscaler
              : availableUpscalers[0] ?? style.defaultUpscaler;
        return { ...prev, upscaler: nextUpscaler };
      });
    }

    // Detector facial recomendado para ADetailer (+ calibração de estilo nos slots)
    if (style.defaultFaceDetector) {
      const styleArtBucket = detectStyleArtBucket(style, style.family);
      const catalog = library?.detectorsCatalog ?? [];
      setDetailer((prev) => {
        const nextFaceDet =
          availableDetectors.length === 0 || availableDetectors.includes(style.defaultFaceDetector)
            ? style.defaultFaceDetector
            : prev.face.detector && availableDetectors.includes(prev.face.detector)
              ? prev.face.detector
              : pickBestDetector(availableDetectors, "face", styleArtBucket, catalog);
        return {
          ...prev,
          face: { ...prev.face, detector: nextFaceDet }
        };
      });
    }

    // IP-Adapter + CLIP Vision pareados por família (Illustrious/NoobAI vs Pony — ignorado em Anima/Z-Image/Qwen Edit)
    if (!isNonSdxlStyle && style.recommendedIpAdapter?.modelName) {
      setIpAdapter((prev) => {
        const recModel = style.recommendedIpAdapter.modelName;
        const recClip = style.recommendedIpAdapter.clipVisionName;
        const nextModel =
          availableIpAdapters.length === 0 || availableIpAdapters.includes(recModel)
            ? recModel
            : prev.modelName && availableIpAdapters.includes(prev.modelName)
              ? prev.modelName
              : availableIpAdapters[0] ?? recModel;
        const nextClip =
          availableClipVisions.length === 0 || availableClipVisions.includes(recClip)
            ? recClip
            : suggestClipVisionForIpAdapter(nextModel, availableClipVisions, library?.ipAdapterCatalog) ||
              prev.clipVisionName;
        return {
          ...prev,
          modelName: nextModel,
          clipVisionName: nextClip
        };
      });
    }

    // ControlNet / Model Patches auto-adaptado ao motor do estilo selecionado
    const availableModelPatches = info?.modelPatches ?? [];
    const availableControlNets = info?.controlNets ?? [];
    if (style.family === "zimage") {
      const zPatch =
        availableModelPatches.find((p) => /z-image.*controlnet/i.test(p)) ??
        "Z-Image-Turbo-Fun-Controlnet-Union-2.1-2602-8steps.safetensors";
      setControlNet((prev) =>
        /z-image|fun-controlnet/i.test(prev.modelName) ? prev : { ...prev, modelName: zPatch }
      );
    } else if (style.family === "anima") {
      const animaPatch =
        availableModelPatches.find((p) => /anima-lllite-pose/i.test(p)) ??
        availableModelPatches.find((p) => /anima-lllite/i.test(p)) ??
        "anima-lllite-pose-1.safetensors";
      setControlNet((prev) =>
        /anima-lllite/i.test(prev.modelName) ? prev : { ...prev, modelName: animaPatch }
      );
    } else if (style.family !== "qwen_edit" && availableControlNets.length > 0) {
      setControlNet((prev) => {
        if (
          prev.modelName &&
          availableControlNets.includes(prev.modelName) &&
          !/diffusion_pytorch_model_promax|control-lora-canny-rank256/i.test(prev.modelName)
        ) {
          return prev;
        }
        const preferred =
          style.family === "noobai"
            ? availableControlNets.find((c) => /openpose_pre/i.test(c)) ??
              availableControlNets.find((c) => /promax|union/i.test(c)) ??
              availableControlNets[0]
            : availableControlNets.find((c) => /promax|union/i.test(c)) ?? availableControlNets[0];
        return { ...prev, modelName: preferred };
      });
    }
  };

  const syncSystemDetectorsAndRmbg = (
    info: ComfySystemInfo,
    catalogOverride?: LibraryData["detectorsCatalog"],
    styleOverride?: StyleProfile | null
  ) => {
    const activeCatalog = catalogOverride ?? library?.detectorsCatalog ?? [];
    const activeBucket = detectStyleArtBucket(
      styleOverride ?? selectedStyle,
      styleOverride?.family ?? activeFamily
    );
    if (info.upscalers && info.upscalers.length > 0) {
      setHiresFix((prev) => {
        const upscaler =
          prev.upscaler && info.upscalers.includes(prev.upscaler)
            ? prev.upscaler
            : info.upscalers.find((u) => /IllustrationJaNai.*ESRGAN|UltraSharpV2|Nomos2/i.test(u)) ??
              info.upscalers[0];
        return { ...prev, upscaler };
      });
    }
    if (info.detectors && info.detectors.length > 0) {
      setDetailer((prev) => syncDetailerDetectors(prev, info.detectors, activeBucket, activeCatalog));
    }
    if (info.checkpoints && info.checkpoints.length > 0) {
      setCrossEngineDetailer((prev) => {
        const nextCkpt =
          prev.checkpointName && info.checkpoints.includes(prev.checkpointName)
            ? prev.checkpointName
            : info.checkpoints.find((c) => /analogmadness.*xl/i.test(c)) ??
              info.checkpoints.find((c) => /ponyrealism/i.test(c)) ??
              info.checkpoints.find((c) => /cyberrealisticpony/i.test(c)) ??
              info.checkpoints[0];
        return {
          ...prev,
          checkpointName: nextCkpt,
          useDmd2Lora: info.hasDmd2Lora ? prev.useDmd2Lora ?? true : false
        };
      });
    }
    if (info.sams && info.sams.length > 0) {
      setSamModelName((prev) => {
        const normalized = normalizeLegacySamName(prev);
        if (normalized && info.sams.includes(normalized)) return normalized;
        if (info.sams.includes("sam_vit_l_0b3195.pth")) return "sam_vit_l_0b3195.pth";
        return info.sams.includes("sam_vit_b_01ec64.pth") ? "sam_vit_b_01ec64.pth" : info.sams[0];
      });
    }
    if (info.luts && info.luts.length > 0) {
      setLut((prev) => {
        if (prev.fileName && info.luts.includes(prev.fileName)) return prev;
        const preferred = info.luts.includes("slay-04-film.cube")
          ? "slay-04-film.cube"
          : info.luts[0];
        const cat = (library?.lutsCatalog ?? []).find(
          (item) => item.fileName.toLowerCase() === preferred.toLowerCase()
        );
        return {
          ...prev,
          fileName: preferred,
          strength: cat?.recommendedStrength ?? prev.strength
        };
      });
    }
    if (!info.hasComfyRmbg) {
      setSpriteRemover((prev) =>
        prev.engine === "rmbg_14_legacy" ? prev : { ...prev, engine: "rmbg_14_legacy" }
      );
    }
    if (info.rmbgDetailMethods && info.rmbgDetailMethods.length > 0) {
      setSpriteCutout((prev) => {
        if (prev.edgeDetail === "none") return prev;
        if (prev.edgeDetail && info.rmbgDetailMethods?.includes(prev.edgeDetail)) {
          return prev;
        }
        const preferred = (
          info.rmbgDetailMethods!.includes("PyMatting")
            ? "PyMatting"
            : "none"
        ) as SpriteEdgeDetail;
        return { ...prev, edgeDetail: preferred };
      });
    }
    if (info.ipAdapters && info.ipAdapters.length > 0) {
      setIpAdapter((prev) => {
        const modelName =
          prev.modelName && info.ipAdapters.includes(prev.modelName)
            ? prev.modelName
            : info.ipAdapters.find((m) => /plus-face/i.test(m)) ??
              info.ipAdapters.find((m) => /noob/i.test(m)) ??
              info.ipAdapters[0];
        const clipVisionName =
          suggestClipVisionForIpAdapter(modelName, info.clipVisions, library?.ipAdapterCatalog) ||
          (prev.clipVisionName && info.clipVisions.includes(prev.clipVisionName)
            ? prev.clipVisionName
            : info.clipVisions[0] ?? "");
        return { ...prev, modelName, clipVisionName };
      });
    }
    const effectiveStyleFamily = styleOverride?.family ?? activeFamily;
    if (effectiveStyleFamily === "zimage" && info.modelPatches && info.modelPatches.length > 0) {
      setControlNet((prev) => {
        if (prev.modelName && info.modelPatches.includes(prev.modelName) && /z-image|fun-controlnet/i.test(prev.modelName)) {
          return prev;
        }
        const zPatch = info.modelPatches.find((p) => /z-image.*controlnet/i.test(p));
        return zPatch ? { ...prev, modelName: zPatch } : prev;
      });
    } else if (effectiveStyleFamily === "anima" && info.modelPatches && info.modelPatches.length > 0) {
      setControlNet((prev) => {
        if (prev.modelName && info.modelPatches.includes(prev.modelName) && /anima-lllite/i.test(prev.modelName)) {
          return prev;
        }
        const animaPatch =
          info.modelPatches.find((p) => /anima-lllite-pose/i.test(p)) ??
          info.modelPatches.find((p) => /anima-lllite/i.test(p));
        return animaPatch ? { ...prev, modelName: animaPatch } : prev;
      });
    } else if (info.controlNets && info.controlNets.length > 0) {
      setControlNet((prev) => {
        const modelName =
          prev.modelName &&
          info.controlNets.includes(prev.modelName) &&
          !/diffusion_pytorch_model_promax|control-lora-canny-rank256/i.test(prev.modelName)
            ? prev.modelName
            : info.controlNets.find((m) => /promax|union/i.test(m)) ?? info.controlNets[0];
        return { ...prev, modelName };
      });
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const data = await window.studioAPI.init();
      if (!active) return;
      setConfig(data.config);
      setLang(data.config.uiLanguage === "pt-BR" ? "pt-BR" : "en", false);
      if (data.config.defaultTranslatorProvider) {
        setTranslatorProvider(data.config.defaultTranslatorProvider);
      }
      setLibrary(data.library);
      setSystem(data.system);
      setRuntimeDir(data.runtimeDir);
      setTagStatus(data.tagStatus);
      setWorkflowId(data.config.defaultWorkflowId || data.library.workflows[0]?.id || "base_sdxl");

      if (data.system.unets && data.system.unets.length > 0) {
        setUnetName((prev) => prev || data.system.unets[0]);
      }
      if (data.system.textEncoders && data.system.textEncoders.length > 0) {
        setTextEncoderName((prev) =>
          prev && data.system.textEncoders.includes(prev)
            ? prev
            : data.system.textEncoders.find((te) => /qwen.*3.*06b/i.test(te)) ?? data.system.textEncoders[0]
        );
      }

      const firstStyle =
        data.library.styles.find(
          (s) =>
            s.id === "illustrious_anime_wai_v170" &&
            data.system.checkpoints.includes(s.defaultCheckpoint)
        ) ??
        data.library.styles.find(
          (s) => s.defaultCheckpoint && data.system.checkpoints.includes(s.defaultCheckpoint)
        ) ??
        data.library.styles[0];

      const initBucket = detectStyleArtBucket(firstStyle, firstStyle?.family ?? "illustrious");
      const initCatalog = data.library.detectorsCatalog ?? [];
      syncSystemDetectorsAndRmbg(data.system, initCatalog, firstStyle ?? null);
      if (data.system.detectors && data.system.detectors.length > 0) {
        setDetailer((prev) =>
          autoCalibrateDetailersForStyle(prev, data.system.detectors, initBucket, initCatalog)
        );
      }

      if (firstStyle) {
        setStyleId(firstStyle.id);
        applyStyleDefaults(firstStyle, data.system);
      } else if (data.system.checkpoints[0]) {
        setCheckpoint(data.system.checkpoints[0]);
      }

      if (data.library.characters[0]) setCharacterId(data.library.characters[0].id);
      if (data.library.outfits[0]) setOutfitId(data.library.outfits[0].id);
      if (data.library.scenes[0]) setSceneId(data.library.scenes[0].id);
      const initSlots = createInitialStageSlots(data.library.characters, data.library.outfits);
      setStageSlots(initSlots);
      setGlobalSubjectTags(suggestGlobalSubjectTags(initSlots, data.library.characters));

      try {
        const cachedLoras = await window.studioAPI.loraGetCatalog();
        if (active && cachedLoras) {
          setLoraCatalog(cachedLoras);
        }
      } catch {
        // Ignora caso cache ainda não exista
      }

      try {
        const hist = await window.studioAPI.galleryList({ page: 1, pageSize: 20 });
        if (active && hist.items.length > 0) {
          const mapped: GeneratedImageInfo[] = hist.items.map((e) => ({
            filename: e.filename,
            subfolder: e.subfolder,
            type: e.type,
            url: e.previewUrl || "",
            seed: e.seed ?? -1,
            timestamp: new Date(e.createdAt).toLocaleTimeString("pt-BR")
          }));
          setGallery(mapped);
          setActiveImage(mapped[0]);
        }
      } catch {
        // Ignora caso histórico ainda não exista
      }
      try {
        const bStatus = await window.studioAPI.projects.getBridgeStatus();
        if (active && bStatus) {
          setBridgeStatus(bStatus);
        }
      } catch {
        // Ignora caso Bridge ainda não esteja pronta
      }
    })();

    const unsubGen = window.studioAPI.onGenerationEvent((ev) => {
      setProgress(ev);
    });

    const unsubTags = window.studioAPI.onTagsProgress((st) => {
      setTagStatus(st);
    });

    const unsubBridge = window.studioAPI.projects.onBridgeEvent((ev) => {
      if (ev.type === "bridge.status" && ev.payload?.status) {
        setBridgeStatus(ev.payload.status as BridgeStatus);
      } else if (
        ev.type === "job.queued" ||
        ev.type === "job.progress" ||
        ev.type === "job.completed" ||
        ev.type === "job.failed"
      ) {
        void window.studioAPI.projects
          .getBridgeStatus()
          .then((st) => {
            if (active && st) setBridgeStatus(st);
          })
          .catch(() => undefined);
      }
    });

    return () => {
      active = false;
      unsubGen();
      unsubTags();
      unsubBridge();
    };
  }, []);

  const selectedStyle = useMemo(
    () => library?.styles.find((s) => s.id === styleId) ?? null,
    [library, styleId]
  );
  const selectedCharacter = useMemo(
    () => library?.characters.find((c) => c.id === characterId) ?? null,
    [library, characterId]
  );
  const selectedOutfit = useMemo(
    () => library?.outfits.find((o) => o.id === outfitId) ?? null,
    [library, outfitId]
  );
  const selectedScene = useMemo(
    () => library?.scenes.find((s) => s.id === sceneId) ?? null,
    [library, sceneId]
  );

  const slotLoraGroups = useMemo<SlotLoraGroup[]>(() => {
    if (workMode !== "stage2d" || !library) return [];
    const groups: SlotLoraGroup[] = [];
    for (const slot of stageSlots) {
      const ch = library.characters.find((c) => c.id === slot.characterId);
      if (ch?.loras && ch.loras.length > 0) {
        groups.push({
          slotId: `${slot.id}_char`,
          originLabel: `${slot.label}: ${ch.name}`,
          entityCategory: "characters",
          entityId: ch.id,
          loras: ch.loras
        });
      }
      const out = library.outfits.find((o) => o.id === slot.outfitId);
      if (out?.loras && out.loras.length > 0) {
        groups.push({
          slotId: `${slot.id}_outfit`,
          originLabel: `${slot.label}: ${out.name}`,
          entityCategory: "outfits",
          entityId: out.id,
          loras: out.loras
        });
      }
    }
    return groups;
  }, [workMode, library, stageSlots]);

  const activeStyleLoras = selectedStyle?.loras ?? [];
  const activeCharacterLoras = workMode === "solo" ? (selectedCharacter?.loras ?? []) : [];
  const activeOutfitLoras = workMode === "solo" ? (selectedOutfit?.loras ?? []) : [];

  const mergedLoraItems = useMemo(
    () =>
      buildMergedLoraStack(
        activeStyleLoras,
        activeCharacterLoras,
        activeOutfitLoras,
        manualLoras,
        inheritedLoraOverrides,
        slotLoraGroups
      ),
    [
      activeStyleLoras,
      activeCharacterLoras,
      activeOutfitLoras,
      manualLoras,
      inheritedLoraOverrides,
      slotLoraGroups
    ]
  );

  const effectiveLoras = useMemo(
    () => mergedLoraItems.map((item) => item.entry),
    [mergedLoraItems]
  );

  // Filtra LoRAs apagadas do ComfyUI antes de injetar trigger words no prompt
  const availableEffectiveLoras = useMemo(() => {
    const connected = Boolean(system?.connected);
    const available = system?.loras ?? [];
    return effectiveLoras.filter((l) => isLoraAvailableInComfy(l.name, available, connected));
  }, [effectiveLoras, system?.connected, system?.loras]);

  const missingStackLoras = useMemo(() => {
    if (!system?.connected) return [];
    const available = system.loras ?? [];
    return mergedLoraItems.filter(
      (item) => !isLoraAvailableInComfy(item.entry.name, available, true)
    );
  }, [mergedLoraItems, system?.connected, system?.loras]);

  const compileSlotPrompt = (slot: StageSlot): string => {
    const mode = selectedStyle?.promptMode ?? "tags";
    const sep = mode === "tags" ? ", " : ". ";
    const parts: string[] = [];
    const ch = library?.characters.find((c) => c.id === slot.characterId);
    const out = library?.outfits.find((o) => o.id === slot.outfitId);

    if (ch) {
      const body = mode === "tags" ? ch.body.tags : ch.body.natural;
      const face = mode === "tags" ? ch.face.tags : ch.face.natural;
      const hair = mode === "tags" ? ch.hair.tags : ch.hair.natural;
      if (body.trim()) parts.push(body.trim());
      if (face.trim()) parts.push(face.trim());
      if (hair.trim()) parts.push(hair.trim());
    }
    if (out) {
      const outTxt = mode === "tags" ? out.tags : out.natural;
      if (outTxt.trim()) parts.push(outTxt.trim());
    }
    if (slot.poseAndExpression.trim()) parts.push(slot.poseAndExpression.trim());
    if (slot.extraPositive.trim()) parts.push(slot.extraPositive.trim());

    return parts.join(sep);
  };

  const compiled = useMemo(() => {
    if (workMode === "scenery") {
      return compilePrompts({
        style: selectedStyle,
        character: null,
        outfit: null,
        scene: selectedScene,
        poseAndExpression: "",
        extraPositive,
        extraNegative,
        activeLoras: availableEffectiveLoras,
        workMode: "scenery"
      });
    }
    if (workMode === "stage2d") {
      const stageNegs = stageSlots
        .map((s) => library?.characters.find((c) => c.id === s.characterId)?.fixedNegative?.trim() ?? "")
        .filter(Boolean);
      const mergedNeg = [extraNegative.trim(), ...stageNegs].filter(Boolean).join(", ");
      const globalPose = [globalSubjectTags.trim(), globalInteraction.trim()].filter(Boolean).join(", ");
      return compilePrompts({
        style: selectedStyle,
        character: null,
        outfit: null,
        scene: selectedScene,
        poseAndExpression: globalPose,
        extraPositive,
        extraNegative: mergedNeg,
        activeLoras: availableEffectiveLoras,
        workMode: "stage2d"
      });
    }
    return compilePrompts({
      style: selectedStyle,
      character: selectedCharacter,
      outfit: selectedOutfit,
      scene: selectedScene,
      poseAndExpression,
      extraPositive,
      extraNegative,
      activeLoras: availableEffectiveLoras,
      workMode,
      spriteMode: Boolean(spriteCutout.enabled)
    });
  }, [
    workMode,
    spriteCutout.enabled,
    library,
    stageSlots,
    globalSubjectTags,
    globalInteraction,
    selectedStyle,
    selectedCharacter,
    selectedOutfit,
    selectedScene,
    poseAndExpression,
    extraPositive,
    extraNegative,
    availableEffectiveLoras
  ]);

  const effectivePositive = manualPromptOverride ? rawPositive : compiled.positive;
  const effectiveNegative = manualPromptOverride ? rawNegative : compiled.negative;

  const stageFaceRefCount = useMemo(() => {
    if (workMode !== "stage2d") return 0;
    return stageSlots.filter((slot) => {
      if (!slot.useFaceRef) return false;
      const ch = library?.characters.find((c) => c.id === slot.characterId);
      return Boolean(slot.faceRefOverridePath?.trim() || ch?.faceRefImage?.trim());
    }).length;
  }, [workMode, stageSlots, library]);

  const activeWorkflowMap = useMemo(
    () => library?.workflows.find((w) => w.id === workflowId) ?? null,
    [library, workflowId]
  );
  const activeEngineType = activeWorkflowMap?.engineType ?? "checkpoint";
  const isUnetEngine = activeEngineType !== "checkpoint";
  const isZImageEngine = activeEngineType === "zimage";
  const isQwenEditEngine = activeEngineType === "qwen_edit";

  const activeFamily = useMemo<ModelFamily>(
    () =>
      isZImageEngine
        ? "zimage"
        : isQwenEditEngine
          ? "qwen_edit"
          : isUnetEngine
            ? "anima"
            : inferCheckpointFamily(checkpoint, selectedStyle?.family),
    [isZImageEngine, isQwenEditEngine, isUnetEngine, checkpoint, selectedStyle]
  );

  const upscalersCatalogMap = useMemo(() => {
    const map = new Map<string, UpscalerCatalogItem>();
    for (const item of library?.upscalersCatalog ?? []) {
      map.set(item.modelName.toLowerCase(), item);
    }
    return map;
  }, [library?.upscalersCatalog]);

  const orderedUpscalers = useMemo(() => {
    const installed = system?.upscalers ?? [];
    const catalogOrder = (library?.upscalersCatalog ?? []).map((c) => c.modelName);
    const inCatalog = catalogOrder.filter((name) => installed.includes(name));
    const extras = installed.filter((name) => !inCatalog.includes(name));
    return [...inCatalog, ...extras];
  }, [system?.upscalers, library?.upscalersCatalog]);

  const activeUpscalerInfo = useMemo<UpscalerCatalogItem | null>(() => {
    const key = (hiresFix.upscaler || "").trim().toLowerCase();
    return key ? upscalersCatalogMap.get(key) ?? null : null;
  }, [hiresFix.upscaler, upscalersCatalogMap]);

  const resolveQuickUpscaler = (mode: "auto" | "max_quality" | "fast_2x"): string => {
    const installed = system?.upscalers ?? [];
    const pickFirstAvailable = (candidates: string[]): string => {
      for (const c of candidates) {
        if (installed.length === 0 || installed.includes(c)) return c;
      }
      return installed[0] ?? candidates[0] ?? "";
    };

    if (mode === "fast_2x") {
      return pickFirstAvailable([
        "2xNomosUni_span_multijpg.safetensors",
        ...installed.filter((u) => /^2x/i.test(u))
      ]);
    }

    const styleCat = (selectedStyle?.category || "").toLowerCase();
    const isRealisticStyle =
      styleCat === "realista" ||
      styleCat === "realistic" ||
      activeFamily === "zimage" ||
      activeFamily === "qwen_edit";
    const is3dStyle = styleCat === "3d" || selectedStyle?.id === "pony_base_v6";

    if (mode === "auto") {
      if (spriteCutout.enabled) {
        return pickFirstAvailable([
          "RealESRGAN_x4plus_anime_6B.pth",
          "4x_IllustrationJaNai_V1_ESRGAN_135k.pth"
        ]);
      }
      if (isRealisticStyle) {
        return pickFirstAvailable([
          "4xNomos2_hq_dat2.safetensors",
          "4xFaceUpDAT.safetensors",
          "4x-UltraSharpV2.safetensors"
        ]);
      }
      if (is3dStyle) {
        return pickFirstAvailable([
          "4x-UltraSharpV2.safetensors",
          "4xNomos2_hq_dat2.safetensors"
        ]);
      }
      return pickFirstAvailable([
        "4x_IllustrationJaNai_V1_ESRGAN_135k.pth",
        "4x_IllustrationJaNai_V1_DAT2_190k.pth",
        "RealESRGAN_x4plus_anime_6B.pth"
      ]);
    }

    // mode === "max_quality"
    if (isRealisticStyle) {
      return pickFirstAvailable([
        "4xNomos2_hq_dat2.safetensors",
        "4xFaceUpDAT.safetensors",
        "4x-UltraSharpV2.safetensors"
      ]);
    }
    if (is3dStyle) {
      return pickFirstAvailable([
        "4x-UltraSharpV2.safetensors",
        "4xNomos2_hq_dat2.safetensors"
      ]);
    }
    return pickFirstAvailable([
      "4x_IllustrationJaNai_V1_DAT2_190k.pth",
      "4x_IllustrationJaNai_V1_ESRGAN_135k.pth"
    ]);
  };

  const handleApplyQuickUpscaler = (mode: "auto" | "max_quality" | "fast_2x") => {
    const target = resolveQuickUpscaler(mode);
    if (!target) return;
    setHiresFix((prev) => ({ ...prev, upscaler: target }));
    const cat = upscalersCatalogMap.get(target.toLowerCase());
    const friendly = cat ? cat.label : target;
    showTempNotice(`Upscaler definido: ${friendly}`, 2600);
  };

  const checkpointSummary = useMemo(
    () => getCheckpointCompatibilitySummary(activeFamily, isVPred, selectedStyle),
    [activeFamily, isVPred, selectedStyle]
  );

  const technicalWarnings = useMemo<string[]>(() => {
    const warnings: string[] = [];
    const seen = new Set<string>();
    const pushWarn = (msg: string) => {
      const clean = msg.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        warnings.push(clean);
      }
    };

    if (missingCheckpointNotice) {
      pushWarn(missingCheckpointNotice);
    }

    const numCfg = Number(cfg);
    const ckptLower = (checkpoint || "").toLowerCase();
    const unetLower = (unetName || "").toLowerCase();

    if (isZImageEngine) {
      if (numCfg > 2.0) {
        pushWarn(
          `Z-Image Turbo (Analog Madness) foi calibrado para CFG 1.0 e 8–12 steps (CFG atual: ${numCfg.toFixed(1)}).`
        );
      }
    } else if (isQwenEditEngine) {
      if (numCfg > 2.0) {
        pushWarn(
          `Qwen-Image-Edit Rapid v23 foi calibrado para 4 steps e CFG 1.0 (CFG atual: ${numCfg.toFixed(1)}).`
        );
      }
    } else if (isUnetEngine) {
      if (/turbo/i.test(unetLower) && numCfg > 2.0) {
        pushWarn(
          `Modelo Anima Turbo detectado ("${unetName}"): prefira CFG 1.0 e ~10 steps (CFG atual: ${numCfg.toFixed(1)}).`
        );
      } else if (/moefussion/i.test(unetLower) && numCfg > 5.0) {
        pushWarn(
          `MoeFussion v3.1 Anima rende melhor com CFG baixo (3.0 a 4.0) usando er_sde + simple (CFG atual: ${numCfg.toFixed(1)}).`
        );
      } else if (!/turbo|moefussion/i.test(unetLower) && numCfg > 6.5) {
        pushWarn(
          `Motor Anima DiT rende melhor com CFG entre 4.0 e 5.0 (CFG atual: ${numCfg.toFixed(1)} pode supersaturar).`
        );
      }
    } else {
      if (isVPred && numCfg > 6.0) {
        pushWarn(
          `Limite crítico V-Pred (NoobAI): CFG atual (${numCfg.toFixed(1)}) está acima de 6.0 — prefira entre 4.5 e 5.5 para evitar cores queimadas.`
        );
      }

      if (/ponyrealism.*v?2\.?2/i.test(ckptLower) && sampler === "dpmpp_2m" && scheduler === "karras") {
        pushWarn(
          "Aviso do autor (PonyRealism v2.2): evite dpmpp_2m + karras (prefira dpmpp_2m_sde + karras ou euler_ancestral)."
        );
      }

      if (/nova3dcg/i.test(ckptLower) && numCfg > 5.5) {
        pushWarn(
          `Nova3DCGILV9 rende melhor com CFG baixo (3.5 a 5.0); CFG atual (${numCfg.toFixed(1)}) acima de 5.5 pode queimar o contraste 3D.`
        );
      }
    }

    // Regras adicionais declaradas em avoidCombos do perfil selecionado
    if (selectedStyle?.avoidCombos && selectedStyle.avoidCombos.length > 0) {
      for (const rule of selectedStyle.avoidCombos) {
        const samplerHit = !rule.sampler || rule.sampler === sampler;
        const schedulerHit = !rule.scheduler || rule.scheduler === scheduler;
        const hasSamplerOrSched = Boolean(rule.sampler || rule.scheduler);
        const cfgHit = typeof rule.maxCfg === "number" && numCfg > rule.maxCfg;

        const triggered =
          (hasSamplerOrSched && samplerHit && schedulerHit && (rule.maxCfg === undefined || cfgHit)) ||
          (!hasSamplerOrSched && cfgHit);

        if (triggered) {
          // Evita duplicar os 3 avisos dedicados já cobertos acima
          const isAlreadyCoveredVpred = isVPred && numCfg > 6.0 && typeof rule.maxCfg === "number" && rule.maxCfg === 6.0;
          const isAlreadyCoveredNova = /nova3dcg/i.test(ckptLower) && typeof rule.maxCfg === "number" && rule.maxCfg === 5.5;
          const isAlreadyCoveredMoe =
            isUnetEngine && /moefussion/i.test(unetLower) && typeof rule.maxCfg === "number" && rule.maxCfg === 5.0;
          const isAlreadyCoveredPonyReal =
            /ponyrealism.*v?2\.?2/i.test(ckptLower) && rule.sampler === "dpmpp_2m" && rule.scheduler === "karras";
          if (!isAlreadyCoveredVpred && !isAlreadyCoveredNova && !isAlreadyCoveredMoe && !isAlreadyCoveredPonyReal) {
            pushWarn(rule.message);
          }
        }
      }
    }

    if (missingStackLoras.length > 0) {
      const names = missingStackLoras.map((item) => item.entry.name).join(", ");
      pushWarn(
        `${missingStackLoras.length} LoRA(s) vinculada(s) ausente(s) no ComfyUI (${names}): serão ignoradas automaticamente ao gerar e suas trigger words foram suprimidas. Use "Limpar da ficha" na Pilha de LoRAs.`
      );
    }

    // Heurística + Catálogo de compatibilidade de família entre Checkpoint e LoRAs ativas
    for (const loraWarn of detectLoraFamilyMismatch(activeFamily, availableEffectiveLoras, loraCatalog)) {
      pushWarn(loraWarn);
    }

    return warnings;
  }, [
    missingCheckpointNotice,
    isZImageEngine,
    isQwenEditEngine,
    isUnetEngine,
    unetName,
    isVPred,
    cfg,
    checkpoint,
    sampler,
    scheduler,
    selectedStyle,
    missingStackLoras,
    availableEffectiveLoras,
    activeFamily,
    loraCatalog
  ]);

  const buildRequest = (resolvedSeed: number): GenerationRequest => {
    const resolvedIpAdapterImage =
      workMode === "solo"
        ? ipAdapter.imagePath?.trim() || selectedCharacter?.faceRefImage?.trim() || undefined
        : ipAdapter.imagePath?.trim() || undefined;

    return {
      workMode,
      workflowId,
      checkpoint,
      unetName: isUnetEngine ? unetName : undefined,
      textEncoderName: isUnetEngine ? textEncoderName : undefined,
      isVPred: isUnetEngine ? false : isVPred,
      vaeName:
        isUnetEngine && (!vaeName.trim() || vaeName.trim().toLowerCase() === "baked")
          ? isZImageEngine
            ? "ae.safetensors"
            : "qwen_image_vae.safetensors"
          : vaeName.trim() || "baked",
      hiresFix: {
        ...hiresFix,
        enabled: Boolean(system?.upscaleAvailable && hiresFix.enabled)
      },
      positivePrompt: effectivePositive,
      negativePrompt: effectiveNegative,
      width: Number(width) || 832,
      height: Number(height) || 1216,
      steps: Number(steps) || 26,
      cfg: Number(cfg) || 6.5,
      sampler,
      scheduler,
      clipSkip: Number(clipSkip) || -2,
      seed: resolvedSeed,
      denoise: Number(denoise) || 1,
      filenamePrefix: filenamePrefix.trim() || "ComfyUI_Studio",
      useRawWorkflow,
      rawWorkflowJson,
      loras: effectiveLoras,
      detailer: system?.detailerAvailable ? detailer : undefined,
      filmGrain: system?.hasFilmGrainNode && filmGrain.enabled ? filmGrain : undefined,
      lut: system?.lutNodeType && lut.enabled && lut.fileName ? lut : undefined,
      crossEngineDetailer:
        system?.detailerAvailable && crossEngineDetailer.enabled ? crossEngineDetailer : undefined,
      spriteCutout: system?.rmbgAvailable ? spriteCutout : undefined,
      spriteMode: Boolean(system?.rmbgAvailable && spriteCutout.enabled),
      spriteRemover: system?.rmbgAvailable ? spriteRemover : undefined,
      samModelName: system?.samAvailable ? samModelName : undefined,
      samDeviceMode: system?.samAvailable ? samDeviceMode : undefined,
      stage2d:
        workMode === "stage2d"
          ? {
              globalSubjectTags: globalSubjectTags.trim(),
              globalInteraction: globalInteraction.trim(),
              slots: stageSlots.map((slot) => {
                const ch = library?.characters.find((c) => c.id === slot.characterId);
                const faceRefPath = slot.useFaceRef
                  ? slot.faceRefOverridePath?.trim() || ch?.faceRefImage?.trim() || undefined
                  : undefined;
                return {
                  x: slot.x,
                  y: slot.y,
                  w: slot.w,
                  h: slot.h,
                  strength: slot.strength,
                  prompt: compileSlotPrompt(slot),
                  ...(faceRefPath ? { faceRefPath } : {})
                };
              })
            }
          : undefined,
      ipAdapter:
        !isUnetEngine && system?.ipAdapterAvailable
          ? {
              ...ipAdapter,
              imagePath: resolvedIpAdapterImage
            }
          : undefined,
      controlNet:
        isQwenEditEngine
          ? undefined
          : isZImageEngine
            ? system?.hasZImageFunControlnet
              ? controlNet
              : undefined
            : isUnetEngine
              ? system?.hasAnimaLLLiteApply
                ? controlNet
                : undefined
              : system?.controlNetAvailable
                ? controlNet
                : undefined,
      img2img: workMode === "img2img" || isQwenEditEngine ? img2img : undefined,
      metadata: {
        styleId: selectedStyle?.id,
        styleName: selectedStyle?.name,
        family: activeFamily,
        characterId: workMode === "solo" || workMode === "img2img" ? selectedCharacter?.id : undefined,
        characterName: workMode === "solo" || workMode === "img2img" ? selectedCharacter?.name : undefined,
        outfitId: workMode === "solo" || workMode === "img2img" ? selectedOutfit?.id : undefined,
        outfitName: workMode === "solo" || workMode === "img2img" ? selectedOutfit?.name : undefined,
        sceneId: selectedScene?.id,
        sceneName: selectedScene?.name,
        poseAndExpression: poseAndExpression.trim() || undefined,
        extraPositive: extraPositive.trim() || undefined,
        extraNegative: extraNegative.trim() || undefined
      }
    };
  };

  const refreshGalleryStrip = async () => {
    try {
      const hist = await window.studioAPI.galleryList({ page: 1, pageSize: 20 });
      const mapped: GeneratedImageInfo[] = hist.items.map((e) => ({
        filename: e.filename,
        subfolder: e.subfolder,
        type: e.type,
        url: e.previewUrl || "",
        seed: e.seed ?? -1,
        timestamp: new Date(e.createdAt).toLocaleTimeString("pt-BR")
      }));
      setGallery(mapped);
    } catch {
      // Ignora erro ao atualizar tira
    }
  };

  const handleRestoreFromGallery = (entry: GalleryEntry) => {
    if (entry.workMode === "solo" || entry.workMode === "scenery" || entry.workMode === "img2img") {
      setWorkMode(entry.workMode);
    }

    const isQwenEntry = entry.workflowId === "base_qwen_edit" || entry.family === "qwen_edit";
    const isZImageEntry = entry.workflowId === "base_zimage" || entry.family === "zimage";
    const isAnimaEntry =
      entry.workflowId === "base_anima" ||
      entry.family === "anima" ||
      (!isQwenEntry && !isZImageEntry && Boolean(entry.unetName?.trim()));
    const isNonSdxlEntry = isQwenEntry || isZImageEntry || isAnimaEntry;

    if (entry.workflowId && library?.workflows.some((w) => w.id === entry.workflowId)) {
      setWorkflowId(entry.workflowId);
    } else if (isQwenEntry) {
      setWorkflowId("base_qwen_edit");
    } else if (isZImageEntry) {
      setWorkflowId("base_zimage");
    } else if (isAnimaEntry) {
      setWorkflowId("base_anima");
    } else {
      setWorkflowId("base_sdxl");
    }

    if (isNonSdxlEntry) {
      if (entry.unetName) {
        setUnetName(entry.unetName);
      }
      if (entry.textEncoderName) {
        setTextEncoderName(entry.textEncoderName);
      } else {
        setTextEncoderName(
          isZImageEntry
            ? "qwen3_4b_fp8_scaled.safetensors"
            : isQwenEntry
              ? system?.ggufClips?.[0] ?? "Qwen2.5-VL-7B-Instruct-abliterated-Q4_K_M.gguf"
              : "qwen_3_06b_base.safetensors"
        );
      }
      setIsVPred(false);
    } else {
      if (entry.checkpoint && system?.checkpoints.includes(entry.checkpoint)) {
        setCheckpoint(entry.checkpoint);
      }
      if (typeof entry.isVPred === "boolean") setIsVPred(entry.isVPred);
    }

    if (entry.filmGrain) {
      setFilmGrain({
        enabled: Boolean(entry.filmGrain.enabled),
        intensity: Number(entry.filmGrain.intensity) || 0.18,
        size: Number(entry.filmGrain.size) || 1.0
      });
    }
    if (entry.lut) {
      setLut({
        enabled: Boolean(entry.lut.enabled),
        fileName: entry.lut.fileName || lut.fileName,
        strength:
          typeof entry.lut.strength === "number" ? entry.lut.strength : lut.strength
      });
    }
    if (entry.samModelName) {
      setSamModelName(normalizeLegacySamName(entry.samModelName));
    }
    if (entry.samDeviceMode) {
      setSamDeviceMode(entry.samDeviceMode);
    }
    if (entry.crossEngineDetailer) {
      setCrossEngineDetailer({
        enabled: Boolean(entry.crossEngineDetailer.enabled),
        checkpointName: entry.crossEngineDetailer.checkpointName || crossEngineDetailer.checkpointName,
        twoPass: entry.crossEngineDetailer.twoPass ?? true,
        useDmd2Lora: Boolean(entry.crossEngineDetailer.useDmd2Lora)
      });
    }

    if (entry.vaeName) setVaeName(entry.vaeName);
    if (entry.width) setWidth(entry.width);
    if (entry.height) setHeight(entry.height);
    if (entry.steps) setSteps(entry.steps);
    if (typeof entry.cfg === "number") setCfg(entry.cfg);
    if (entry.sampler) setSampler(entry.sampler);
    if (entry.scheduler) setScheduler(entry.scheduler);
    if (typeof entry.clipSkip === "number") setClipSkip(entry.clipSkip);
    if (typeof entry.seed === "number") setSeed(entry.seed);
    if (typeof entry.denoise === "number") setDenoise(entry.denoise);

    const hasMatchingStyle = Boolean(
      entry.styleId && library?.styles.some((s) => s.id === entry.styleId)
    );

    if (entry.source === "studio" && hasMatchingStyle) {
      setStyleId(entry.styleId!);
      setCharacterId(
        entry.characterId && library?.characters.some((c) => c.id === entry.characterId)
          ? entry.characterId
          : ""
      );
      setOutfitId(
        entry.outfitId && library?.outfits.some((o) => o.id === entry.outfitId)
          ? entry.outfitId
          : ""
      );
      setSceneId(
        entry.sceneId && library?.scenes.some((s) => s.id === entry.sceneId) ? entry.sceneId : ""
      );
      if (entry.poseAndExpression !== undefined) setPoseAndExpression(entry.poseAndExpression);
      if (entry.extraPositive !== undefined) setExtraPositive(entry.extraPositive);
      if (entry.extraNegative !== undefined) setExtraNegative(entry.extraNegative);
      setManualPromptOverride(false);
    } else if (entry.positivePrompt || entry.negativePrompt) {
      setRawPositive(entry.positivePrompt ?? "");
      setRawNegative(entry.negativePrompt ?? "");
      setManualPromptOverride(true);
      focusInspectorSection("raw");
    }

    if (entry.loras && entry.loras.length > 0) {
      setManualLoras(entry.loras.map((l) => ({ ...l, enabled: true })));
    }

    showTempNotice(
      `Parâmetros e seed (${entry.seed ?? "?"}) restaurados de "${entry.filename}"!`,
      3800
    );
  };

  const handleSendImageToImg2Img = async (img: GeneratedImageInfo) => {
    setErrorMsg(null);
    try {
      const saved = await window.studioAPI.saveImageUrlAsRef(img.url, "gallery_img2img");
      setImg2img((prev) => ({
        ...prev,
        sourceImagePath: saved.relativePath,
        maskDataUrl: undefined
      }));
      setWorkMode("img2img");
      showTempNotice("Imagem carregada no modo IMG2IMG / Inpaint!", 3200);
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
    }
  };

  const focusInspectorSection = (section: InspectorSectionId) => {
    setActiveInspectorSection(section);
    setInspectorShowAll(false);
    setLayoutPrefs((prev) => (prev.rightCollapsed ? { ...prev, rightCollapsed: false } : prev));
  };

  const toggleAccordion = (key: DirectionAccordionKey) => {
    setOpenAccordions((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(STUDIO_ACCORDIONS_KEY, JSON.stringify(next));
      } catch {
        // ignora
      }
      return next;
    });
  };

  const handleSelectStageSlot = (slotId: string | null) => {
    setSelectedStageSlotId(slotId);
    if (slotId) {
      focusInspectorSection("slot_2d");
    } else if (activeInspectorSection === "slot_2d") {
      setActiveInspectorSection("base");
    }
  };

  // Persiste larguras e estados recolhidos em localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STUDIO_LAYOUT_KEY, JSON.stringify(layoutPrefs));
    } catch {
      // ignora
    }
  }, [layoutPrefs]);

  // Atalhos globais Ctrl+1 (Direção), Ctrl+2 (Inspetor), Ctrl+0 (Restaurar ambos)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (!(ev.ctrlKey || ev.metaKey) || ev.shiftKey || ev.altKey) return;
      if (ev.key === "1") {
        ev.preventDefault();
        userManuallyToggledLeftRef.current = true;
        setLayoutPrefs((prev) => ({ ...prev, leftCollapsed: !prev.leftCollapsed }));
      } else if (ev.key === "2") {
        ev.preventDefault();
        setLayoutPrefs((prev) => ({ ...prev, rightCollapsed: !prev.rightCollapsed }));
      } else if (ev.key === "0") {
        const tag = (ev.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag === "input" || tag === "textarea" || tag === "select") return;
        ev.preventDefault();
        userManuallyToggledLeftRef.current = true;
        setLayoutPrefs({
          leftWidth: DEFAULT_LEFT_WIDTH,
          rightWidth: DEFAULT_RIGHT_WIDTH,
          leftCollapsed: false,
          rightCollapsed: false
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleChangeWorkMode = (nextMode: WorkMode) => {
    setActiveSection("studio");
    setWorkMode(nextMode);
    if (nextMode === "stage2d") {
      setStageView("editor");
      if (stageSlots.length === 0 && library) {
        const initSlots = createInitialStageSlots(library.characters, library.outfits);
        setStageSlots(initSlots);
        setGlobalSubjectTags(suggestGlobalSubjectTags(initSlots, library.characters));
        setSelectedStageSlotId(initSlots[0]?.id ?? null);
      } else if (!selectedStageSlotId && stageSlots[0]) {
        setSelectedStageSlotId(stageSlots[0].id);
      }
      if (width < height) {
        setWidth(1216);
        setHeight(832);
      }
    } else if (activeInspectorSection === "slot_2d") {
      setActiveInspectorSection("base");
    }

    // Auto-recolhimento responsivo em <= 1440px ao abrir Palco 2D ou IMG2IMG
    if (
      (nextMode === "stage2d" || nextMode === "img2img") &&
      window.innerWidth <= 1440 &&
      !userManuallyToggledLeftRef.current
    ) {
      setLayoutPrefs((prev) => (prev.leftCollapsed ? prev : { ...prev, leftCollapsed: true }));
    }
  };

  const handleUpdateInheritedLoraOverride = (key: string, patch: Partial<LoraEntry>) => {
    setInheritedLoraOverrides((prev) => ({
      ...prev,
      [key]: { ...(prev[key] ?? {}), ...patch }
    }));
  };

  const handleBindLoraToEntity = async (
    target: "styles" | "characters" | "outfits",
    lora: LoraEntry
  ) => {
    const entity =
      target === "styles"
        ? selectedStyle
        : target === "characters"
          ? selectedCharacter
          : selectedOutfit;
    if (!entity) return;

    const currentLoras = entity.loras ?? [];
    const existsIdx = currentLoras.findIndex((l) => l.name === lora.name);
    const nextLoras =
      existsIdx >= 0
        ? currentLoras.map((l, idx) => (idx === existsIdx ? { ...lora } : l))
        : [...currentLoras, { ...lora }];

    const updatedLib = await window.studioAPI.saveEntity(target, {
      ...entity,
      loras: nextLoras
    });
    setLibrary(updatedLib);

    const targetLabel =
      target === "styles" ? "Estilo" : target === "characters" ? "Personagem" : "Roupa";
    showTempNotice(`LoRA vinculada a ${targetLabel} "${entity.name}" em runtime/data/!`, 3200);
  };

  const handleRemoveMissingLoraFromEntity = async (item: MergedLoraItem) => {
    const category =
      item.entityCategory ??
      (item.origin === "style"
        ? "styles"
        : item.origin === "character"
          ? "characters"
          : item.origin === "outfit"
            ? "outfits"
            : undefined);
    if (!category || !library) return;

    const entity = item.entityId
      ? category === "characters"
        ? library.characters.find((c) => c.id === item.entityId)
        : category === "outfits"
          ? library.outfits.find((o) => o.id === item.entityId)
          : library.styles.find((s) => s.id === item.entityId)
      : category === "styles"
        ? selectedStyle
        : category === "characters"
          ? selectedCharacter
          : selectedOutfit;

    if (!entity) return;

    const targetNorm = normalizeLoraPath(item.entry.name);
    const nextLoras = (entity.loras ?? []).filter(
      (l) => normalizeLoraPath(l.name) !== targetNorm
    );

    const updatedLib = await window.studioAPI.saveEntity(category, {
      ...entity,
      loras: nextLoras
    });
    setLibrary(updatedLib);
    setInheritedLoraOverrides((prev) => {
      if (!(item.key in prev)) return prev;
      const copy = { ...prev };
      delete copy[item.key];
      return copy;
    });

    const targetLabel =
      category === "styles" ? "Estilo" : category === "characters" ? "Personagem" : "Roupa";
    showTempNotice(
      `LoRA ausente removida de ${targetLabel} "${entity.name}" em runtime/data/!`,
      3400
    );
  };

  const handleStyleChange = (newId: string) => {
    setStyleId(newId);
    const found = library?.styles.find((s) => s.id === newId);
    if (found) {
      applyStyleDefaults(found, system);
    }
  };

  const handleWorkflowChange = (nextWorkflowId: string) => {
    setWorkflowId(nextWorkflowId);
    const nextMap = library?.workflows.find((w) => w.id === nextWorkflowId);
    const nextEngine = nextMap?.engineType ?? "checkpoint";
    if (nextEngine !== "checkpoint") {
      setIsVPred(false);
      if (nextEngine === "qwen_edit") {
        const ggufModel = system?.ggufUnets?.[0] ?? "Qwen-Rapid-NSFW-v23_Q3_K.gguf";
        setUnetName(ggufModel);
        setTextEncoderName(
          system?.ggufClips?.[0] ?? "Qwen2.5-VL-7B-Instruct-abliterated-Q4_K_M.gguf"
        );
        setVaeName(
          system?.vaes?.find((v) => /qwen.*vae/i.test(v)) ??
            system?.vaes?.[0] ??
            "qwen_image_vae.safetensors"
        );
        setWorkMode("img2img");
        setImg2img((prev) => ({ ...prev, subMode: "remake" }));
      } else if (nextEngine === "zimage") {
        setUnetName(
          system?.unets?.find((u) => /analogmadness|zit|z[-_]?image/i.test(u)) ??
            system?.unets?.[0] ??
            "AnalogMadness_ZiT_v2.0_fp8.safetensors"
        );
        setTextEncoderName(
          system?.textEncoders?.find((t) => /qwen.*3.*4b/i.test(t)) ??
            system?.textEncoders?.[0] ??
            "qwen3_4b_fp8_scaled.safetensors"
        );
        setVaeName(
          system?.vaes?.find((v) => /^ae\.safetensors$|flux.*vae/i.test(v)) ??
            system?.vaes?.[0] ??
            "ae.safetensors"
        );
      } else {
        if (!unetName && system?.unets?.[0]) {
          setUnetName(system.unets[0]);
        }
        const te =
          system?.textEncoders?.find((t) => /qwen.*3.*06b/i.test(t)) ??
          system?.textEncoders?.[0] ??
          "qwen_3_06b_base.safetensors";
        setTextEncoderName(te);
        if (!vaeName || vaeName.toLowerCase() === "baked") {
          const qVae =
            system?.vaes?.find((v) => /qwen.*vae/i.test(v)) ??
            system?.vaes?.[0] ??
            "qwen_image_vae.safetensors";
          setVaeName(qVae);
        }
      }
      setMissingCheckpointNotice(null);
    }
  };

  const handleCheckpointChange = (newCkpt: string) => {
    setCheckpoint(newCkpt);
    if (selectedStyle && newCkpt === selectedStyle.defaultCheckpoint) {
      setMissingCheckpointNotice(null);
    } else if (missingCheckpointNotice) {
      setMissingCheckpointNotice(null);
    }
  };

  const handleScanLocalLoras = async () => {
    setErrorMsg(null);
    setScanningLoras(true);
    try {
      const res = await window.studioAPI.rescanLorasCatalog();
      setLoraCatalog(res.catalog);
      if (!res.dirExists) {
        setErrorMsg(
          `Pasta de LoRAs não encontrada: ${res.lorasDir}. Ajuste o caminho em "Rede / Firewall" → "Pasta Local das LoRAs do ComfyUI".`
        );
      } else {
        const diffParts: string[] = [];
        if (res.addedCount > 0) diffParts.push(`+${res.addedCount} nova(s)`);
        if (res.missingCount > 0) diffParts.push(`${res.missingCount} ausente(s)`);
        const diffSuffix = diffParts.length > 0 ? ` (${diffParts.join(", ")})` : "";
        showTempNotice(
          `Catálogo sincronizado: ${res.scannedCount} em disco · ${res.comfyCount} no ComfyUI${diffSuffix}!`,
          4000
        );
      }
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
    } finally {
      setScanningLoras(false);
    }
  };

  const handleLookupLoraCivitai = async (filename: string): Promise<LoraCatalogEntry | null> => {
    setErrorMsg(null);
    try {
      const item = await window.studioAPI.loraLookupCivitai(filename);
      setLoraCatalog((prev) => ({
        version: prev?.version ?? "1.2.9",
        updatedAt: new Date().toISOString(),
        entries: { ...(prev?.entries ?? {}), [item.normalizedPath]: item }
      }));
      showTempNotice(
        item.triggerWords.trim()
          ? `Civitai OK (${item.engine.toUpperCase()}): trigger words salvas em loras_catalog.json!`
          : `Civitai OK (${item.engine.toUpperCase()}): metadados atualizados.`,
        3600
      );
      return item;
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
      return null;
    }
  };

  const handleUpdateLoraEntry = async (
    keyOrName: string,
    patch: LoraCatalogEntryPatch
  ): Promise<LoraCatalogEntry | null> => {
    setErrorMsg(null);
    try {
      const saved = await window.studioAPI.loraUpdateEntry(keyOrName, patch);
      setLoraCatalog((prev) => ({
        version: prev?.version ?? "1.2.9",
        updatedAt: new Date().toISOString(),
        entries: { ...(prev?.entries ?? {}), [saved.normalizedPath]: saved }
      }));
      showTempNotice(`"${saved.displayName}" salvo em runtime/data/loras_catalog.json!`, 2800);
      return saved;
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
      return null;
    }
  };

  const handleToggleLoraFavorite = async (filename: string): Promise<void> => {
    setErrorMsg(null);
    try {
      const updatedCatalog = await window.studioAPI.loraToggleFavorite(filename);
      setLoraCatalog(updatedCatalog);
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
    }
  };

  const handleInjectTriggersToPrompt = (triggersRaw: string): void => {
    const incoming = triggersRaw
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    if (incoming.length === 0) return;

    const appendUnique = (current: string): { next: string; added: string[] } => {
      const existingLower = current.toLowerCase();
      const existingTokens = new Set(
        existingLower
          .split(",")
          .map((t) => t.trim().replace(/\s+/g, " "))
          .filter(Boolean)
      );
      const added: string[] = [];
      for (const tag of incoming) {
        const norm = tag.toLowerCase().replace(/\s+/g, " ");
        if (existingTokens.has(norm) || existingLower.includes(norm)) continue;
        existingTokens.add(norm);
        added.push(tag);
      }
      if (added.length === 0) return { next: current, added: [] };
      const cleanBase = current.trim().replace(/,+\s*$/, "");
      return {
        next: cleanBase ? `${cleanBase}, ${added.join(", ")}` : added.join(", "),
        added
      };
    };

    if (manualPromptOverride) {
      const res = appendUnique(rawPositive);
      if (res.added.length > 0) {
        setRawPositive(res.next);
        showTempNotice(`Triggers inseridas no Prompt Raw: ${res.added.join(", ")}`, 2800);
      } else {
        showTempNotice("Todas as Trigger Words já estão no Prompt Raw.", 2200);
      }
    } else {
      const res = appendUnique(extraPositive);
      if (res.added.length > 0) {
        setExtraPositive(res.next);
        showTempNotice(`Triggers inseridas no Prompt Positivo: ${res.added.join(", ")}`, 2800);
      } else {
        showTempNotice("Todas as Trigger Words já estão no Prompt Positivo.", 2200);
      }
    }
  };

  const handleExportImage = async (stripMetadata: boolean) => {
    if (!activeImage) return;
    setErrorMsg(null);
    const res = await window.studioAPI.exportImage({
      imageUrl: activeImage.url,
      defaultFilename: activeImage.filename,
      stripMetadata
    });
    if (res.error) {
      setErrorMsg(`Erro ao exportar PNG: ${res.error}`);
      return;
    }
    if (res.saved) {
      if (stripMetadata) {
        const chunksInfo =
          typeof res.strippedChunks === "number"
            ? ` (${res.strippedChunks} chunk(s) de metadados removidos lossless)`
            : "";
        showTempNotice(`PNG limpo exportado com sucesso!${chunksInfo}`, 4000);
      } else {
        showTempNotice("PNG original salvo com sucesso!", 3200);
      }
    }
  };

  const handleToggleOffline = async () => {
    if (!config) return;
    const updated = await window.studioAPI.saveConfig({
      ...config,
      offlineMode: !config.offlineMode
    });
    setConfig(updated);
  };

  const handleRefreshComfy = async () => {
    const info = await window.studioAPI.refreshComfy();
    setSystem(info);
    syncSystemDetectorsAndRmbg(info);

    // Fallback automático seguro caso o modelo selecionado não exista no ComfyUI recém-conectado (preserva escolhas manuais válidas)
    if (info.connected) {
      if (isQwenEditEngine) {
        const ggufs = info.ggufUnets ?? [];
        if (ggufs.length > 0 && (!unetName || !ggufs.includes(unetName))) {
          const prev = unetName;
          const picked = pickCompatibleFallback("qwen_edit", ggufs, "unet");
          if (picked) {
            setUnetName(picked);
            if (prev) setMissingCheckpointNotice(t("fallback.unetAutoSelected", { expected: prev, selected: picked }));
          }
        }
        const gClips = info.ggufClips ?? [];
        if (gClips.length > 0 && (!textEncoderName || !gClips.includes(textEncoderName))) {
          const pickedClip = pickCompatibleFallback("qwen_edit", gClips, "clip");
          if (pickedClip) setTextEncoderName(pickedClip);
        }
      } else if (isUnetEngine) {
        const unets = info.unets ?? [];
        if (unets.length > 0 && (!unetName || !unets.includes(unetName))) {
          const prev = unetName;
          const picked = pickCompatibleFallback(activeFamily, unets, "unet");
          if (picked) {
            setUnetName(picked);
            if (prev) setMissingCheckpointNotice(t("fallback.unetAutoSelected", { expected: prev, selected: picked }));
          }
        }
        const tes = info.textEncoders ?? [];
        if (tes.length > 0 && (!textEncoderName || !tes.includes(textEncoderName))) {
          const pickedTe = pickCompatibleFallback(activeFamily, tes, "clip");
          if (pickedTe) setTextEncoderName(pickedTe);
        }
      } else {
        const ckpts = info.checkpoints ?? [];
        if (ckpts.length > 0 && (!checkpoint || !ckpts.includes(checkpoint))) {
          const prev = checkpoint;
          const picked = pickCompatibleFallback(activeFamily, ckpts, "checkpoint");
          if (picked) {
            setCheckpoint(picked);
            if (prev) setMissingCheckpointNotice(t("fallback.checkpointAutoSelected", { expected: prev, selected: picked }));
          }
        }
      }
      const vaes = info.vaes ?? [];
      if (vaes.length > 0 && vaeName && vaeName.toLowerCase() !== "baked" && !vaes.includes(vaeName)) {
        const pickedVae = isUnetEngine ? pickCompatibleFallback(activeFamily, vaes, "vae") : "baked";
        if (pickedVae) setVaeName(pickedVae);
      }
    }

    try {
      const updatedCatalog = await window.studioAPI.loraGetCatalog();
      if (updatedCatalog) {
        setLoraCatalog(updatedCatalog);
      }
    } catch {
      // Ignora erro ao recarregar cache de LoRAs
    }
  };

  const handleReloadLibrary = async () => {
    const lib = await window.studioAPI.reloadLibrary();
    setLibrary(lib);
    showTempNotice(t("notice.libraryReloaded"), 2500);
  };

  const handleFreeMemory = async () => {
    const res = await window.studioAPI.freeMemory();
    setSystem(res.system);
    showTempNotice(res.ok ? t("notice.vramFreed") : `${res.error}`, 3000);
  };

  const handleRestartBridge = async () => {
    try {
      const next = await window.studioAPI.projects.restartBridge();
      setBridgeStatus(next);
      showTempNotice(t("notice.bridgeRestarted", { port: next.port }), 2800);
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
    }
  };

  // Mantém referência atualizada dos handlers para o Menu Nativo Electron (IPC)
  const menuHandlersRef = useRef({
    freeMemory: handleFreeMemory,
    toggleOffline: handleToggleOffline,
    reloadLibrary: handleReloadLibrary,
    restartBridge: handleRestartBridge
  });
  menuHandlersRef.current = {
    freeMemory: handleFreeMemory,
    toggleOffline: handleToggleOffline,
    reloadLibrary: handleReloadLibrary,
    restartBridge: handleRestartBridge
  };

  // Listener de ações do Menu Nativo do Electron
  useEffect(() => {
    if (!window.studioAPI?.onMenuAction) return;
    const unsub = window.studioAPI.onMenuAction((action) => {
      switch (action) {
        case "open-backup":
          setShowBackupModal(true);
          break;
        case "open-network-monitor":
          setShowNetworkModal(true);
          break;
        case "reload-library":
          void menuHandlersRef.current.reloadLibrary();
          break;
        case "free-memory":
          void menuHandlersRef.current.freeMemory();
          break;
        case "toggle-offline-mode":
          void menuHandlersRef.current.toggleOffline();
          break;
        case "restart-bridge":
          void menuHandlersRef.current.restartBridge();
          break;
        case "nav-studio":
          setActiveSection("studio");
          break;
        case "nav-projects":
          setActiveSection("projects");
          break;
        case "nav-library":
          setActiveSection("library");
          break;
      }
    });
    return () => unsub();
  }, []);

  // Atalhos globais Ctrl+K (Paleta de Comandos), Ctrl+M (Motor/Checkpoints) e Ctrl+Enter (Gerar)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        setShowCommandPalette((prev) => !prev);
        return;
      }
      if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && ev.key.toLowerCase() === "m") {
        ev.preventDefault();
        if (activeSection !== "studio") {
          setActiveSection("studio");
        }
        setShowEngineModal((prev) => !prev);
        return;
      }
      if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && ev.key === "Enter") {
        if (activeSection === "studio" && !isGenerating && system?.connected && !showCommandPalette) {
          ev.preventDefault();
          void handleGenerate();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeSection, isGenerating, system?.connected, showCommandPalette]);

  // Carrega projetos conectados sob demanda quando a Paleta Ctrl+K abre
  useEffect(() => {
    if (!showCommandPalette) return;
    void window.studioAPI.projects
      .list()
      .then((list) => setPaletteProjects(list))
      .catch(() => undefined);
  }, [showCommandPalette]);

  // Fecha o menu dropdown de ferramentas (⋯) ao clicar fora ou apertar ESC
  useEffect(() => {
    if (!showToolsMenu) return;
    const onMouseDown = (ev: MouseEvent) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(ev.target as Node)) {
        setShowToolsMenu(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setShowToolsMenu(false);
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showToolsMenu]);

  const handleImportTagCsvs = async () => {
    setErrorMsg(null);
    try {
      const updated = await window.studioAPI.tagsImport();
      setTagStatus(updated);
      showTempNotice(
        `CSVs importados: ${updated.totalTags.toLocaleString("pt-BR")} tags prontas!`,
        3500
      );
    } catch {
      // Se a pasta padrão não existir no PC, abre seletor nativo de pasta
      const picked = await window.studioAPI.tagsPickDir();
      if (!picked) return;
      try {
        const updated = await window.studioAPI.tagsImport(picked);
        setTagStatus(updated);
        showTempNotice(
          `CSVs importados: ${updated.totalTags.toLocaleString("pt-BR")} tags prontas!`,
          3500
        );
      } catch (innerErr: any) {
        setErrorMsg(innerErr?.message ?? String(innerErr));
      }
    }
  };

  const handlePreviewWorkflow = async () => {
    setErrorMsg(null);
    const previewSeed = seed >= 0 ? seed : Math.floor(Math.random() * 2147483647) + 1;
    try {
      const jsonText = await window.studioAPI.previewWorkflow(buildRequest(previewSeed));
      setRawWorkflowJson(jsonText);
      focusInspectorSection("raw");
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
    }
  };

  const handleGenerate = async () => {
    if (!system?.connected) {
      setErrorMsg("ComfyUI desconectado. Verifique se ele está aberto em 127.0.0.1:8188 e clique em Atualizar.");
      return;
    }
    if (!useRawWorkflow) {
      if (isQwenEditEngine) {
        if (!system.ggufAvailable) {
          setErrorMsg(
            'ComfyUI-GGUF (city96) não está instalado no ComfyUI. Instale "ComfyUI-GGUF" pelo ComfyUI Manager, reinicie o ComfyUI e clique em Atualizar (↻).'
          );
          return;
        }
        if (!unetName || !(system.ggufUnets ?? []).includes(unetName)) {
          setErrorMsg(
            `Arquivo ${unetName || "Qwen-Rapid-NSFW-v23_Q3_K.gguf"} ainda não encontrado em ComfyUI/models/diffusion_models/. Conclua o download e clique em Atualizar (↻).`
          );
          return;
        }
        if (!img2img.sourceImagePath?.trim()) {
          setErrorMsg(
            "Modo Qwen Edit: carregue uma imagem base na aba IMG2IMG / Inpaint (ou clique em 'Enviar p/ IMG2IMG' na galeria) antes de gerar."
          );
          return;
        }
      } else if (isUnetEngine && !unetName) {
        setErrorMsg("Selecione um Modelo UNET (diffusion_models) antes de gerar.");
        return;
      } else if (!isUnetEngine && !checkpoint) {
        setErrorMsg("Selecione um Checkpoint antes de gerar.");
        return;
      }
    }
    if (workMode === "img2img" && !isQwenEditEngine && !useRawWorkflow) {
      if (!img2img.sourceImagePath?.trim()) {
        setErrorMsg("Carregue uma imagem do PC ou clique em 'Enviar p/ IMG2IMG' na galeria antes de gerar.");
        return;
      }
      if (img2img.subMode === "inpaint" && !img2img.maskDataUrl?.trim()) {
        setErrorMsg("Pinte a área desejada com o pincel antes de gerar no modo Inpaint.");
        return;
      }
    }

    setErrorMsg(null);
    setIsGenerating(true);
    setProgress({ stage: "queued", message: "Enviando workflow ao ComfyUI..." });

    const finalSeed = seed >= 0 ? Math.floor(seed) : Math.floor(Math.random() * 2147483647) + 1;

    try {
      const images = await window.studioAPI.generate(buildRequest(finalSeed));
      if (images.length > 0) {
        const spriteImg = images.find((img) => img.filename.toLowerCase().includes("_sprite"));
        setActiveImage(spriteImg ?? images[images.length - 1]);
        if (spriteImg) {
          setViewerCheckerboard(true);
        }
        if (workMode === "stage2d") {
          setStageView("viewer");
        }
        await refreshGalleryStrip();
      } else {
        setErrorMsg("Geração concluída, mas nenhuma imagem de saída foi retornada pelo workflow.");
      }
      const updatedSys = await window.studioAPI.refreshComfy();
      setSystem(updatedSys);
      syncSystemDetectorsAndRmbg(updatedSys);
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveEntity = async (kind: EditableKind, entity: any) => {
    const updatedLib = await window.studioAPI.saveEntity(kind, entity);
    setLibrary(updatedLib);
    if (kind === "characters") setCharacterId(entity.id);
    if (kind === "outfits") setOutfitId(entity.id);
    if (kind === "scenes") setSceneId(entity.id);
  };

  const activeLoraCount = useMemo(
    () => availableEffectiveLoras.filter((l) => l.enabled).length,
    [availableEffectiveLoras]
  );

  const activeDetailerCount = useMemo(
    () =>
      system?.detailerAvailable
        ? DETAILER_PASS_KEYS.filter((k) => detailer[k]?.enabled).length
        : 0,
    [system?.detailerAvailable, detailer]
  );

  const activeSpriteOn = Boolean(system?.rmbgAvailable && spriteCutout.enabled);
  const activeHiresOn = Boolean(system?.upscaleAvailable && hiresFix.enabled);
  const activeFilmGrainOn = Boolean(system?.hasFilmGrainNode && filmGrain.enabled);
  const activeLutOn = Boolean(system?.lutNodeType && lut.enabled && lut.fileName);
  const isSdxlFamily =
    activeFamily === "illustrious" ||
    activeFamily === "pony" ||
    activeFamily === "noobai" ||
    activeFamily === "sdxl";
  const activeControlAvailableForEngine = isQwenEditEngine
    ? false
    : isZImageEngine
      ? Boolean(system?.hasZImageFunControlnet)
      : isUnetEngine
        ? Boolean(system?.hasAnimaLLLiteApply)
        : Boolean(system?.controlNetAvailable);

  const activeRefsCount =
    (!isUnetEngine && system?.ipAdapterAvailable && ipAdapter.enabled ? 1 : 0) +
    (activeControlAvailableForEngine && controlNet.enabled ? 1 : 0);

  const handleOpenProjectSlotInFreeStudio = async (payload: OpenProjectSlotPayload) => {
    const {
      target,
      character,
      scene,
      storyScene,
      styleId: targetStyleId,
      existingImageUrl,
      openInImg2Img
    } = payload;
    if (targetStyleId && library?.styles.some((s) => s.id === targetStyleId)) {
      handleStyleChange(targetStyleId);
    }

    setActiveProjectSlotTarget(target);
    setManualPromptOverride(false);

    if (target.targetType === "character" && character) {
      const isSpriteSlot = target.mode === "sprite";
      setWorkMode(openInImg2Img && existingImageUrl ? "img2img" : "solo");
      setSpriteCutout((prev) => ({ ...prev, enabled: isSpriteSlot }));
      if (isSpriteSlot) setViewerCheckerboard(true);

      const ov = character.studioDirection?.tagOverrides;
      const outfit =
        character.appState.outfits.find((o) => o.id === target.outfitId) ??
        character.appState.outfits[0];
      const charState = character.appState.states.find((s) => s.id === target.stateId);
      const outfitOv = outfit ? ov?.outfitOverrides?.[outfit.id] : undefined;
      const stateOv = charState ? ov?.stateOverrides?.[charState.id] : undefined;

      const resolvedIdentity = resolveTagsWithOverride(
        character.appState.identityTags,
        ov?.identityTags,
        ov?.mode,
        ov?.removedTags
      );
      const resolvedFace = resolveTagsWithOverride(
        character.appState.faceTags,
        ov?.faceTags,
        ov?.mode,
        ov?.removedTags
      );
      const resolvedBody = resolveTagsWithOverride(
        character.appState.bodyTags,
        ov?.bodyTags,
        ov?.mode,
        ov?.removedTags
      );
      const resolvedOutfit = resolveTagsWithOverride(
        outfit?.tags,
        outfitOv?.tags,
        outfitOv?.mode,
        outfitOv?.removedTags
      );
      const resolvedStateExpr = resolveTagsWithOverride(
        charState?.expressionTags,
        stateOv?.expressionTags,
        stateOv?.mode,
        stateOv?.removedTags
      );
      const resolvedStateEff = resolveTagsWithOverride(
        charState?.effectTags,
        stateOv?.effectTags,
        stateOv?.mode,
        stateOv?.removedTags
      );
      const resolvedNeg = resolveTagsWithOverride(
        character.appState.negativeTags,
        ov?.negativeTags,
        ov?.mode,
        ov?.removedTags
      );

      setCharacterId("");
      setOutfitId("");
      const allPos = [
        ...(isSpriteSlot ? ["full body", "standing", "head to toe", "feet visible", "solo", "simple background", "white background"] : []),
        ...resolvedIdentity,
        ...resolvedFace,
        ...resolvedBody,
        ...resolvedOutfit,
        ...resolvedStateExpr,
        ...resolvedStateEff,
        character.studioDirection?.extraPositiveTags ?? ""
      ]
        .map((s) => s.trim())
        .filter(Boolean);
      setExtraPositive(allPos.join(", "));

      const negParts = [
        ...(isSpriteSlot && character.studioDirection?.faceRefImage?.trim()
          ? ["(close-up, portrait, upper body, cowboy shot, cropped legs, from above:1.3)"]
          : []),
        ...resolvedNeg,
        character.studioDirection?.extraNegativeTags ?? ""
      ]
        .map((s) => s.trim())
        .filter(Boolean);
      setExtraNegative(negParts.join(", "));

      if (character.studioDirection?.loras && character.studioDirection.loras.length > 0) {
        setManualLoras(character.studioDirection.loras.map((l) => ({ ...l })));
      }

      if (character.studioDirection?.faceRefImage?.trim()) {
        const mode = character.studioDirection.faceRefMode ?? (isSpriteSlot ? "sprite_safe" : "full_linear");
        const w =
          typeof character.studioDirection.faceRefWeight === "number"
            ? character.studioDirection.faceRefWeight
            : mode === "sprite_safe"
              ? 0.55
              : mode === "face_detailer_only"
                ? 0.68
                : 0.65;
        setIpAdapter((prev) => ({
          ...prev,
          enabled: true,
          imagePath: character.studioDirection.faceRefImage,
          faceRefMode: mode,
          weight: w,
          weightType: mode === "sprite_safe" ? "weak input" : "linear",
          startAt: mode === "sprite_safe" ? 0.25 : 0.0,
          endAt: mode === "sprite_safe" ? 0.9 : 0.85
        }));
      }

      if (
        typeof character.studioDirection?.lockedSeed === "number" &&
        character.studioDirection.lockedSeed > 0
      ) {
        setSeed(character.studioDirection.lockedSeed);
      }
    } else if (target.targetType === "scene" && scene) {
      setWorkMode(openInImg2Img && existingImageUrl ? "img2img" : "scenery");
      setSpriteCutout((prev) => ({ ...prev, enabled: false }));
      setCharacterId("");
      setOutfitId("");

      const ov = scene.studioDirection?.tagOverrides;
      const station = scene.appState.stations?.find((st) => st.id === target.stationId);
      const scState = scene.appState.states?.find((st) => st.id === target.stateId);
      const stOv = station ? ov?.stationOverrides?.[station.id] : undefined;
      const stateOv = scState ? ov?.stateOverrides?.[scState.id] : undefined;

      const allPos = [
        ...resolveTagsWithOverride(scene.appState.environmentTags, ov?.environmentTags, ov?.mode, ov?.removedTags),
        ...resolveTagsWithOverride(scene.appState.lightingTags, ov?.lightingTags, ov?.mode, ov?.removedTags),
        ...resolveTagsWithOverride(station?.tags, stOv?.tags, stOv?.mode, stOv?.removedTags),
        ...resolveTagsWithOverride(scState?.tags, stateOv?.tags, stateOv?.mode, stateOv?.removedTags),
        scene.studioDirection?.extraPositiveTags ?? ""
      ]
        .map((s) => s.trim())
        .filter(Boolean);
      setExtraPositive(allPos.join(", "));

      const allNeg = [
        ...resolveTagsWithOverride([], ov?.negativeTags, ov?.mode, ov?.removedTags),
        scene.studioDirection?.extraNegativeTags ?? ""
      ]
        .map((s) => s.trim())
        .filter(Boolean);
      setExtraNegative(allNeg.join(", "));

      if (scene.studioDirection?.loras && scene.studioDirection.loras.length > 0) {
        setManualLoras(scene.studioDirection.loras.map((l) => ({ ...l })));
      }
      if (typeof scene.studioDirection?.lockedSeed === "number" && scene.studioDirection.lockedSeed > 0) {
        setSeed(scene.studioDirection.lockedSeed);
      }
    } else if (target.targetType === "story_scene" && storyScene) {
      setWorkMode(openInImg2Img && existingImageUrl ? "img2img" : "solo");
      setSpriteCutout((prev) => ({ ...prev, enabled: false }));
      setCharacterId("");
      setOutfitId("");

      const ov = storyScene.studioDirection?.tagOverrides;
      const allPos = [
        ...resolveTagsWithOverride(storyScene.appState.poseTags, ov?.poseTags, ov?.mode, ov?.removedTags),
        ...resolveTagsWithOverride(storyScene.appState.contextTags, ov?.contextTags, ov?.mode, ov?.removedTags),
        storyScene.studioDirection?.extraPositiveTags ?? ""
      ]
        .map((s) => s.trim())
        .filter(Boolean);
      setExtraPositive(allPos.join(", "));

      const allNeg = [
        ...resolveTagsWithOverride(storyScene.appState.negativeTags, ov?.negativeTags, ov?.mode, ov?.removedTags),
        storyScene.studioDirection?.extraNegativeTags ?? ""
      ]
        .map((s) => s.trim())
        .filter(Boolean);
      setExtraNegative(allNeg.join(", "));

      if (storyScene.studioDirection?.loras && storyScene.studioDirection.loras.length > 0) {
        setManualLoras(storyScene.studioDirection.loras.map((l) => ({ ...l })));
      }
      if (
        typeof storyScene.studioDirection?.lockedSeed === "number" &&
        storyScene.studioDirection.lockedSeed > 0
      ) {
        setSeed(storyScene.studioDirection.lockedSeed);
      }
    }

    if (openInImg2Img && existingImageUrl) {
      try {
        await handleSendImageToImg2Img({
          filename: `${target.entityId}_${target.slotKey}.png`,
          subfolder: "",
          type: "output",
          url: existingImageUrl,
          seed: -1,
          timestamp: new Date().toLocaleTimeString("pt-BR")
        });
      } catch (err: any) {
        setErrorMsg(err?.message ?? String(err));
      }
    }

    setActiveSection("studio");
    showTempNotice(
      `Slot vinculado no Estúdio Completo: ${target.projectName} • ${target.entityName}!`,
      4200
    );
  };

  const handleCommitActiveImageToSlot = async (approveAsOfficial: boolean) => {
    if (!activeProjectSlotTarget || !activeImage) return;
    setCommittingSlot(true);
    try {
      await window.studioAPI.projects.commitImageToSlot({
        projectId: activeProjectSlotTarget.projectId,
        targetType: activeProjectSlotTarget.targetType,
        entityId: activeProjectSlotTarget.entityId,
        slotKey: activeProjectSlotTarget.slotKey,
        mode: activeProjectSlotTarget.mode,
        outfitId: activeProjectSlotTarget.outfitId,
        stateId: activeProjectSlotTarget.stateId,
        stationId: activeProjectSlotTarget.stationId,
        imageUrl: activeImage.url,
        defaultFilename: activeImage.filename,
        seed: activeImage.seed,
        width,
        height,
        engineUsed: selectedStyle?.family ?? "studio",
        styleId: selectedStyle?.id ?? styleId,
        promptUsed: effectivePositive,
        negativeUsed: effectiveNegative,
        approveAsOfficial
      });
      showTempNotice(
        approveAsOfficial
          ? `Imagem salva no slot "${activeProjectSlotTarget.slotKey}" e aprovada como ★ Oficial (Espelho 0ms + WS atualizados)!`
          : `Imagem salva como nova variante no slot "${activeProjectSlotTarget.slotKey}"!`,
        4500
      );
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
    } finally {
      setCommittingSlot(false);
    }
  };

  const progressPct =
    progress?.stage === "progress" && progress.maxSteps
      ? Math.round(((progress.step ?? 0) / progress.maxSteps) * 100)
      : progress?.stage === "done"
        ? 100
        : 0;

  const activeBridgeJobsCount =
    (bridgeStatus?.queuedCount ?? 0) + (bridgeStatus?.activeJobId ? 1 : 0);
  const projectsRailBadge = activeBridgeJobsCount > 0 ? activeBridgeJobsCount : projectsPendingCount;

  const hasLoraMismatch = useMemo(
    () => detectLoraFamilyMismatch(activeFamily, availableEffectiveLoras, loraCatalog).length > 0,
    [activeFamily, availableEffectiveLoras, loraCatalog]
  );

  const pipelineLoad = useMemo(
    () =>
      estimatePipelineLoad(
        {
          activeFamily,
          width,
          height,
          activeLoraCount,
          ipAdapterEnabled: !isUnetEngine && Boolean(system?.ipAdapterAvailable && ipAdapter.enabled),
          controlNetEnabled: Boolean(activeControlAvailableForEngine && controlNet.enabled),
          activeDetailerCount,
          samModelName,
          crossEngineEnabled: Boolean(crossEngineDetailer.enabled),
          hiresEnabled: activeHiresOn,
          hiresUpscaleBy: hiresFix.upscaleBy,
          spriteEnabled: activeSpriteOn,
          spriteUnloadModel: spriteRemover.unloadModel !== false,
          lutEnabled: activeLutOn,
          filmGrainEnabled: activeFilmGrainOn
        },
        lang
      ),
    [
      activeFamily,
      width,
      height,
      activeLoraCount,
      isUnetEngine,
      system?.ipAdapterAvailable,
      ipAdapter.enabled,
      activeControlAvailableForEngine,
      controlNet.enabled,
      activeDetailerCount,
      samModelName,
      crossEngineDetailer.enabled,
      activeHiresOn,
      hiresFix.upscaleBy,
      activeSpriteOn,
      spriteRemover.unloadModel,
      activeLutOn,
      activeFilmGrainOn,
      lang
    ]
  );

  const activePoseTagCount = useMemo(() => {
    const raw = workMode === "stage2d" ? globalInteraction : poseAndExpression;
    return raw.split(",").filter((s) => s.trim()).length;
  }, [workMode, globalInteraction, poseAndExpression]);

  const showSection = (sec: InspectorSectionId) =>
    inspectorShowAll ? sec !== "slot_2d" : activeInspectorSection === sec;

  const inspectorSectionLabels: Record<InspectorSectionId, string> = {
    slot_2d: t("inspector.tab.slot_2d"),
    base: t("inspector.base.title"),
    loras: `${t("inspector.tab.loras")} (${activeLoraCount})`,
    refs: "IP-Adapter & ControlNet",
    detailers: `ADetailer & SAM (${activeDetailerCount})`,
    upscale: t("inspector.upscale.title"),
    rmbg: t("rmbg.title"),
    lut: t("inspector.lut.title"),
    raw: t("inspector.raw.title")
  };

  const commandPaletteItems = useMemo<CommandPaletteItem[]>(() => {
    const grpSys = t("palette.group.actions");
    const grpNav = t("palette.group.navigation");
    const grpPipe = t("palette.group.pipeline");
    const grpTools = t("palette.group.tools");
    const grpProj = t("palette.group.projects");
    const grpChar = t("palette.group.characters");
    const grpOut = t("palette.group.outfits");
    const grpScene = t("palette.group.scenes");
    const grpLuts = t("palette.group.luts");

    const list: CommandPaletteItem[] = [
      // === 1. Main Actions ===
      {
        id: "sys_generate",
        group: grpSys,
        label: t("palette.cmd.generate"),
        subtitle: system?.connected ? t("palette.cmd.generateSub") : "ComfyUI offline",
        shortcut: "Ctrl+Enter",
        keywords: "render create generate gerar imagem",
        onExecute: () => {
          setActiveSection("studio");
          void handleGenerate();
        }
      },
      {
        id: "sys_switch_language",
        group: grpSys,
        label: t("palette.cmd.switchLanguage"),
        subtitle: t("palette.cmd.switchLanguageSub"),
        keywords: "language idioma english portugues pt-br en translate locale",
        onExecute: () => {
          const nextLang = lang === "en" ? "pt-BR" : "en";
          setLang(nextLang);
          showTempNotice(translate(nextLang, "notice.languageChanged"), 2600);
        }
      },
      {
        id: "sys_free_vram",
        group: grpSys,
        label: t("palette.cmd.freeVram"),
        subtitle: t("palette.cmd.freeVramSub"),
        shortcut: "Ctrl+Shift+F",
        keywords: "memory memoria vram ram clear limpar free",
        onExecute: () => void handleFreeMemory()
      },
      {
        id: "sys_engine_modal",
        group: grpSys,
        label: t("palette.cmd.openEngine"),
        subtitle: selectedStyle?.name || t("palette.cmd.openEngineSub"),
        shortcut: "Ctrl+M",
        keywords: "engine motor checkpoint illustrious pony noobai anima zimage qwen",
        onExecute: () => {
          setActiveSection("studio");
          setShowEngineModal(true);
        }
      },
      {
        id: "sys_toggle_offline",
        group: grpSys,
        label: config?.offlineMode
          ? t("palette.cmd.toggleOffline")
          : t("palette.cmd.toggleOnline"),
        subtitle: t("palette.cmd.toggleOfflineSub"),
        keywords: "offline airgap online firewall network rede",
        onExecute: () => void handleToggleOffline()
      },
      {
        id: "sys_toggle_left",
        group: grpSys,
        label: layoutPrefs.leftCollapsed
          ? t("palette.cmd.toggleLeftExpand")
          : t("palette.cmd.toggleLeftCollapse"),
        subtitle: t("palette.cmd.toggleLeftSub"),
        shortcut: "Ctrl+1",
        keywords: "panel painel left esquerda direction direcao collapse recolher",
        onExecute: () => {
          userManuallyToggledLeftRef.current = true;
          setLayoutPrefs((prev) => ({ ...prev, leftCollapsed: !prev.leftCollapsed }));
        }
      },
      {
        id: "sys_toggle_right",
        group: grpSys,
        label: layoutPrefs.rightCollapsed
          ? t("palette.cmd.toggleRightExpand")
          : t("palette.cmd.toggleRightCollapse"),
        subtitle: t("palette.cmd.toggleRightSub"),
        shortcut: "Ctrl+2",
        keywords: "panel painel right direita inspector inspetor collapse recolher",
        onExecute: () =>
          setLayoutPrefs((prev) => ({ ...prev, rightCollapsed: !prev.rightCollapsed }))
      },
      {
        id: "sys_reset_layout",
        group: grpSys,
        label: t("palette.cmd.restorePanels"),
        subtitle: t("palette.cmd.restorePanelsSub"),
        shortcut: "Ctrl+0",
        keywords: "reset layout restore restaurar panels paineis",
        onExecute: () => {
          userManuallyToggledLeftRef.current = true;
          setLayoutPrefs({
            leftWidth: DEFAULT_LEFT_WIDTH,
            rightWidth: DEFAULT_RIGHT_WIDTH,
            leftCollapsed: false,
            rightCollapsed: false
          });
        }
      },
      {
        id: "sys_tooltip_speed",
        group: grpSys,
        label: t("palette.cmd.tooltipSpeed", { speed: getTooltipSpeedMode() }),
        subtitle: t("palette.cmd.tooltipSpeedSub"),
        keywords: "tooltip mouse guide guia ajuda speed velocidade",
        onExecute: () => {
          const curr = getTooltipSpeedMode();
          const next = curr === "fast" ? "normal" : curr === "normal" ? "off" : "fast";
          setTooltipSpeedMode(next);
          showTempNotice(
            next === "fast"
              ? t("statusbar.mouseGuideFast")
              : next === "normal"
                ? t("statusbar.mouseGuideNormal")
                : t("statusbar.mouseGuideOff"),
            2400
          );
        }
      },

      // === Tools ===
      {
        id: "sys_gallery",
        group: grpTools,
        label: t("palette.cmd.gallery"),
        keywords: "gallery galeria history historico images",
        onExecute: () => setShowGalleryModal(true)
      },
      {
        id: "sys_prompt_conv",
        group: grpTools,
        label: t("palette.cmd.promptConverter"),
        keywords: "portuguese portugues translate traduzir prompt tags",
        onExecute: () => setShowPromptConverter(true)
      },
      {
        id: "sys_image_reader",
        group: grpTools,
        label: t("palette.cmd.readImage"),
        keywords: "read image ler imagem wd14 florence joycaption tags",
        onExecute: () => {
          setImageReaderInitialRef(null);
          setShowImageReader(true);
        }
      },
      {
        id: "sys_char_finder",
        group: grpTools,
        label: t("palette.cmd.characterFinder"),
        keywords: "character finder buscador personagem danbooru",
        onExecute: () => setShowCharacterFinder(true)
      },
      {
        id: "sys_backup",
        group: grpTools,
        label: t("palette.cmd.backup"),
        keywords: "backup zip profiles fichas restore restaurar",
        onExecute: () => setShowBackupModal(true)
      },
      {
        id: "sys_network",
        group: grpTools,
        label: t("palette.cmd.network"),
        keywords: "network rede firewall comfyui loras llm",
        onExecute: () => setShowNetworkModal(true)
      },
      {
        id: "sys_runtime",
        group: grpTools,
        label: t("palette.cmd.openRuntime"),
        keywords: "folder pasta runtime explorer files",
        onExecute: () => void window.studioAPI.openRuntimeFolder()
      },
      {
        id: "sys_reload_lib",
        group: grpTools,
        label: t("palette.cmd.reloadLibrary"),
        keywords: "reload recarregar runtime json",
        onExecute: () => void handleReloadLibrary()
      },
      {
        id: "sys_restart_bridge",
        group: grpTools,
        label: t("palette.cmd.restartBridge"),
        keywords: "restart reiniciar bridge api 18189",
        onExecute: () => void handleRestartBridge()
      },

      // === 2. Navigation & Modes ===
      {
        id: "nav_studio_tab",
        group: grpNav,
        label: t("palette.cmd.navStudio"),
        shortcut: "Ctrl+Shift+1",
        onExecute: () => setActiveSection("studio")
      },
      {
        id: "nav_projects_tab",
        group: grpNav,
        label: t("palette.cmd.navProjects"),
        shortcut: "Ctrl+Shift+2",
        onExecute: () => setActiveSection("projects")
      },
      {
        id: "nav_library_tab",
        group: grpNav,
        label: t("palette.cmd.navLibrary"),
        shortcut: "Ctrl+Shift+3",
        onExecute: () => setActiveSection("library")
      },
      {
        id: "nav_solo",
        group: grpNav,
        label: t("palette.cmd.modeSolo"),
        onExecute: () => handleChangeWorkMode("solo")
      },
      {
        id: "nav_scenery",
        group: grpNav,
        label: t("palette.cmd.modeScenery"),
        onExecute: () => handleChangeWorkMode("scenery")
      },
      {
        id: "nav_stage2d",
        group: grpNav,
        label: t("palette.cmd.modeStage2d"),
        onExecute: () => handleChangeWorkMode("stage2d")
      },
      {
        id: "nav_img2img",
        group: grpNav,
        label: t("palette.cmd.modeImg2img"),
        onExecute: () => handleChangeWorkMode("img2img")
      },
      ...(
        [
          ["base", t("palette.cmd.secBase")],
          ["loras", t("palette.cmd.secLoras")],
          ["refs", t("palette.cmd.secRefs")],
          ["detailers", t("palette.cmd.secDetailers")],
          ["upscale", t("palette.cmd.secUpscale")],
          ["rmbg", t("palette.cmd.secRmbg")],
          ["lut", t("palette.cmd.secLut")],
          ["raw", t("palette.cmd.secRaw")]
        ] as Array<[InspectorSectionId, string]>
      ).map(([secId, label]) => ({
        id: `pipe_${secId}`,
        group: grpPipe,
        label,
        onExecute: () => {
          setActiveSection("studio");
          focusInspectorSection(secId);
        }
      }))
    ];

    // === 3. Connected Projects ===
    for (const proj of paletteProjects) {
      list.push({
        id: `proj_${proj.id}`,
        group: grpProj,
        label: proj.name,
        subtitle: `${proj.appType} · ${proj.id}`,
        keywords: `project projeto ${proj.name} ${proj.id}`,
        onExecute: () => {
          setActiveSection("projects");
        }
      });
    }

    // === 4. Characters, Outfits, Scenes ===
    for (const ch of library?.characters ?? []) {
      list.push({
        id: `char_${ch.id}`,
        group: grpChar,
        label: ch.name,
        subtitle: ch.id,
        keywords: `character personagem ${ch.name} ${ch.hair?.tags ?? ""}`,
        onExecute: () => {
          setActiveSection("studio");
          setCharacterId(ch.id);
        }
      });
    }

    for (const o of library?.outfits ?? []) {
      list.push({
        id: `outfit_${o.id}`,
        group: grpOut,
        label: o.name,
        subtitle: o.id,
        keywords: `outfit roupa ${o.name} ${o.tags}`,
        onExecute: () => {
          setActiveSection("studio");
          setOutfitId(o.id);
        }
      });
    }

    for (const sc of library?.scenes ?? []) {
      list.push({
        id: `scene_${sc.id}`,
        group: grpScene,
        label: sc.name,
        subtitle: sc.id,
        keywords: `scene cenario ambiente ${sc.name} ${sc.tags}`,
        onExecute: () => {
          setActiveSection("studio");
          setSceneId(sc.id);
        }
      });
    }

    // === 5. LUTs .cube ===
    if (system?.lutNodeType) {
      list.push({
        id: "lut_disable",
        group: grpLuts,
        label: t("palette.cmd.disableLut"),
        onExecute: () => {
          setLut((prev) => ({ ...prev, enabled: false }));
        }
      });
      const availLuts = system.luts ?? [];
      for (const lFile of availLuts) {
        const meta = (library?.lutsCatalog ?? []).find(
          (c) => c.fileName.toLowerCase() === lFile.toLowerCase()
        );
        list.push({
          id: `lut_${lFile}`,
          group: grpLuts,
          label: t("palette.cmd.applyLut", { name: meta ? meta.label : lFile }),
          subtitle: meta ? `${meta.moodTag} · ${lFile}` : lFile,
          keywords: `lut color cor film filme ${meta?.moodTag ?? ""} ${lFile}`,
          onExecute: () => {
            setActiveSection("studio");
            setLut({
              enabled: true,
              fileName: lFile,
              strength: meta?.recommendedStrength ?? 0.7
            });
            focusInspectorSection("lut");
          }
        });
      }
    }

    return list;
  }, [
    system,
    selectedStyle,
    config,
    layoutPrefs,
    paletteProjects,
    library,
    lang,
    t
  ]);

  const reopenDirectionInlineBtn = (
    <button
      type="button"
      className="panel-reopen-inline-btn"
      onClick={() => {
        userManuallyToggledLeftRef.current = true;
        setLayoutPrefs((prev) => ({ ...prev, leftCollapsed: false }));
      }}
      title={t("topbar.reopenDirectionTitle")}
    >
      {t("topbar.reopenDirection")}
    </button>
  );

  return (
    <div className="app-shell">
      <header className="topbar studio-topbar studio-topbar-slim">
        {/* === ESQUERDA: MARCA + VERSÃO + TOGGLE DIREÇÃO === */}
        <div className="topbar-slim-left">
          <div className="brand-group">
            <span className="brand">ComfyUI Studio</span>
            <span className="brand-version">v1.4.2</span>
          </div>
          {activeSection === "studio" && (
            <StudioTooltip
              title={t("topbar.directionPanelTitle")}
              text={t("topbar.directionPanelText")}
              shortcut="Ctrl+1"
            >
              <button
                type="button"
                className={`btn-ghost panel-toggle-btn ${!layoutPrefs.leftCollapsed ? "active" : ""}`}
                aria-label={t("topbar.directionPanelTitle")}
                onClick={() => {
                  userManuallyToggledLeftRef.current = true;
                  setLayoutPrefs((prev) => ({ ...prev, leftCollapsed: !prev.leftCollapsed }));
                }}
              >
                ◧
              </button>
            </StudioTooltip>
          )}
        </div>

        {/* === CENTRO: SEGMENTED CONTROL (ESTÚDIO) OU BREADCRUMB (PROJETOS / BIBLIOTECA) === */}
        <div className="topbar-slim-center">
          {activeSection === "studio" ? (
            <div className="topbar-mode-segmented" role="tablist" aria-label={t("topbar.workModeAria")}>
              <StudioTooltip title={tip("mode_solo").title} text={tip("mode_solo").text}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={workMode === "solo"}
                  className={`mode-seg-btn ${workMode === "solo" ? "active" : ""}`}
                  onClick={() => handleChangeWorkMode("solo")}
                >
                  {t("topbar.mode.solo")} / Sprite
                </button>
              </StudioTooltip>
              <StudioTooltip title={tip("mode_scenery").title} text={tip("mode_scenery").text}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={workMode === "scenery"}
                  className={`mode-seg-btn ${workMode === "scenery" ? "active" : ""}`}
                  onClick={() => handleChangeWorkMode("scenery")}
                >
                  {t("topbar.mode.scenery")}
                </button>
              </StudioTooltip>
              <StudioTooltip title={tip("mode_stage2d").title} text={tip("mode_stage2d").text}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={workMode === "stage2d"}
                  className={`mode-seg-btn ${workMode === "stage2d" ? "active" : ""}`}
                  onClick={() => handleChangeWorkMode("stage2d")}
                >
                  {t("topbar.mode.stage2d")}
                </button>
              </StudioTooltip>
              <StudioTooltip title={tip("mode_img2img").title} text={tip("mode_img2img").text}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={workMode === "img2img"}
                  className={`mode-seg-btn ${workMode === "img2img" ? "active" : ""}`}
                  onClick={() => handleChangeWorkMode("img2img")}
                >
                  {t("topbar.mode.img2img")} / Inpaint
                </button>
              </StudioTooltip>
            </div>
          ) : (
            <div className="topbar-breadcrumb">
              <span>{activeSection === "projects" ? t("nav.projects") : t("nav.library")}</span>
              <span>/</span>
              <strong>
                {activeSection === "projects"
                  ? activeProjectSlotTarget?.projectName || "Hub & 0ms Mirror"
                  : t("nav.library")}
              </strong>
            </div>
          )}
        </div>

        {/* === DIREITA: AVISO DISCRETO + SLOT ROUND-TRIP + FERRAMENTAS (⋯) === */}
        <div className="topbar-slim-right">
          {statusNotice && <span className="studio-pill ok topbar-notice">{statusNotice}</span>}

          {activeSection !== "studio" && errorMsg && (
            <button
              type="button"
              className="studio-pill danger topbar-notice"
              onClick={() => setErrorMsg(null)}
              title={errorMsg}
            >
              {errorMsg} ✕
            </button>
          )}

          {activeProjectSlotTarget && (
            <StudioTooltip
              title="Round-Trip Slot"
              text={`${activeProjectSlotTarget.projectName} • ${activeProjectSlotTarget.entityName} (${activeProjectSlotTarget.slotKey})`}
            >
              <button
                type="button"
                className="topbar-roundtrip-pill"
                onClick={() => setActiveSection("studio")}
              >
                🎯 {activeProjectSlotTarget.entityName}
              </button>
            </StudioTooltip>
          )}

          {activeSection === "studio" && (
            <StudioTooltip
              title={t("topbar.inspectorTitle")}
              text={t("topbar.inspectorText")}
              shortcut="Ctrl+2"
            >
              <button
                type="button"
                className={`btn-ghost panel-toggle-btn ${!layoutPrefs.rightCollapsed ? "active" : ""}`}
                aria-label={t("topbar.inspectorTitle")}
                onClick={() =>
                  setLayoutPrefs((prev) => ({ ...prev, rightCollapsed: !prev.rightCollapsed }))
                }
              >
                ◨
              </button>
            </StudioTooltip>
          )}

          <StudioTooltip
            title={tip("topbar_cmd_palette").title}
            text={tip("topbar_cmd_palette").text}
            tip={tip("topbar_cmd_palette").tip}
            shortcut={tip("topbar_cmd_palette").shortcut}
          >
            <button
              type="button"
              className="btn-ghost topbar-cmd-btn"
              onClick={() => setShowCommandPalette(true)}
            >
              <span>⌘</span>
              <kbd className="tabular-nums">Ctrl+K</kbd>
            </button>
          </StudioTooltip>

          <div className="topbar-tools-wrap" ref={toolsMenuRef}>
            <StudioTooltip
              title={t("topbar.toolsTitle")}
              text={t("topbar.toolsText")}
            >
              <button
                type="button"
                className="btn-icon"
                aria-haspopup="menu"
                aria-expanded={showToolsMenu}
                aria-label={t("topbar.toolsTitle")}
                onClick={() => setShowToolsMenu((prev) => !prev)}
              >
                ⋯
              </button>
            </StudioTooltip>

            {showToolsMenu && (
              <div className="topbar-tools-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="topbar-tools-item"
                  onClick={() => {
                    setShowToolsMenu(false);
                    setShowGalleryModal(true);
                  }}
                >
                  <span>{t("topbar.tools.gallery")}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="topbar-tools-item"
                  onClick={() => {
                    setShowToolsMenu(false);
                    setShowPromptConverter(true);
                  }}
                >
                  <span>{t("topbar.tools.promptConverter")}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="topbar-tools-item"
                  onClick={() => {
                    setShowToolsMenu(false);
                    setImageReaderInitialRef(null);
                    setShowImageReader(true);
                  }}
                >
                  <span>{t("topbar.tools.readImage")}</span>
                </button>
                {tagStatus && (
                  <button
                    type="button"
                    role="menuitem"
                    className="topbar-tools-item"
                    disabled={tagStatus.indexing}
                    onClick={() => {
                      setShowToolsMenu(false);
                      void handleImportTagCsvs();
                    }}
                  >
                    <span>
                      {tagStatus.indexing
                        ? t("tags.indexing", { progress: tagStatus.indexingProgress })
                        : tagStatus.indexReady
                          ? `Tags (${(tagStatus.totalTags / 1000).toFixed(0)}k)`
                          : t("tags.importCsv")}
                    </span>
                  </button>
                )}
                <div className="topbar-tools-sep" />
                <button
                  type="button"
                  role="menuitem"
                  className="topbar-tools-item"
                  onClick={() => {
                    setShowToolsMenu(false);
                    setShowEngineModal(true);
                  }}
                >
                  <span>{t("engine.modalTitle")}</span>
                  <span className="topbar-tools-kbd">Ctrl+M</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="topbar-tools-item"
                  onClick={() => {
                    setShowToolsMenu(false);
                    setShowNetworkModal(true);
                  }}
                >
                  <span>{t("topbar.tools.network")}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="topbar-tools-item"
                  onClick={() => {
                    setShowToolsMenu(false);
                    setShowBackupModal(true);
                  }}
                >
                  <span>{t("topbar.tools.backup")}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="topbar-tools-item"
                  onClick={() => {
                    setShowToolsMenu(false);
                    void window.studioAPI.openRuntimeFolder();
                  }}
                >
                  <span>{t("topbar.tools.openRuntime")}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="topbar-tools-item"
                  onClick={() => {
                    setShowToolsMenu(false);
                    void handleReloadLibrary();
                  }}
                >
                  <span>{t("topbar.tools.reloadJsons")}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="app-body-with-rail">
        <nav className="app-nav-rail" aria-label={t("nav.ariaLabel")}>
          <StudioTooltip
            title={tip("nav_studio").title}
            text={tip("nav_studio").text}
            shortcut={tip("nav_studio").shortcut}
          >
            <button
              type="button"
              className={`nav-rail-btn ${activeSection === "studio" ? "active" : ""}`}
              onClick={() => setActiveSection("studio")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M12 2l3 7h7l-5.5 4.2L18.5 21 12 16.8 5.5 21l2-7.8L2 9h7l3-7z" />
              </svg>
              <span>{t("nav.studio")}</span>
            </button>
          </StudioTooltip>

          <StudioTooltip
            title={tip("nav_projects").title}
            text={tip("nav_projects").text}
            shortcut={tip("nav_projects").shortcut}
          >
            <button
              type="button"
              className={`nav-rail-btn ${activeSection === "projects" ? "active" : ""}`}
              onClick={() => setActiveSection("projects")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
              </svg>
              <span>{t("nav.projects")}</span>
              {projectsRailBadge > 0 && (
                <span
                  className={`nav-rail-badge ${activeBridgeJobsCount > 0 ? "live" : ""}`}
                >
                  {projectsRailBadge}
                </span>
              )}
            </button>
          </StudioTooltip>

          <StudioTooltip
            title={tip("nav_library").title}
            text={tip("nav_library").text}
            shortcut={tip("nav_library").shortcut}
          >
            <button
              type="button"
              className={`nav-rail-btn ${activeSection === "library" ? "active" : ""}`}
              onClick={() => setActiveSection("library")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              </svg>
              <span>{t("nav.library")}</span>
            </button>
          </StudioTooltip>
        </nav>

        {activeSection === "library" && (
          <LibraryManagerView
            library={library}
            onLibraryUpdated={(nextLib) => setLibrary(nextLib)}
            onNotify={(msg) => showTempNotice(msg, 3800)}
            onError={(msg) => setErrorMsg(msg)}
          />
        )}

        {activeSection === "projects" && (
          <ProjectsWorkspace
            bridgeStatus={bridgeStatus}
            styles={library?.styles ?? []}
            studioCharacters={library?.characters ?? []}
            studioScenes={library?.scenes ?? []}
            availableLoras={system?.loras ?? []}
            loraCatalog={loraCatalog}
            availableSams={system?.sams ?? []}
            availableUpscalers={system?.upscalers ?? []}
            upscalersCatalog={library?.upscalersCatalog ?? []}
            availableLuts={system?.luts ?? []}
            lutsCatalog={library?.lutsCatalog ?? []}
            tagStatus={tagStatus}
            translatorProvider={translatorProvider}
            onNotify={(msg) => showTempNotice(msg, 3600)}
            onError={(msg) => setErrorMsg(msg)}
            onPendingCountChange={setProjectsPendingCount}
            onOpenSlotInFreeStudio={handleOpenProjectSlotInFreeStudio}
          />
        )}

      <main
        className="workspace studio-workspace studio-flex-workspace"
        style={activeSection === "studio" ? undefined : { display: "none" }}
      >
        {/* === PAINEL ESQUERDO (DIREÇÃO CRIATIVA EM ACORDEÕES COMPACTOS) === */}
        {!layoutPrefs.leftCollapsed && (
          <>
            <aside
              className="panel studio-panel"
              style={{ width: layoutPrefs.leftWidth }}
            >
              <div className="panel-scroll">
                {/* 1. Acordeão: Prompt & Tags */}
                <div className="dir-accordion">
                  <button
                    type="button"
                    className="dir-accordion-header"
                    aria-expanded={openAccordions.prompt}
                    onClick={() => toggleAccordion("prompt")}
                  >
                    <span className="dir-accordion-title">
                      <span className="dir-accordion-chevron">{openAccordions.prompt ? "▾" : "▸"}</span>
                      {t("dir.acc.prompt")}
                    </span>
                    <span className="dir-accordion-summary tabular-nums">
                      {extraPositive.trim() ? `${extraPositive.trim().length} chars` : t("common.auto")}
                    </span>
                  </button>
                  {openAccordions.prompt && (
                    <div className="dir-accordion-body">
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="small btn-secondary"
                          onClick={() => setShowPromptConverter(true)}
                          title={t("topbar.tools.promptConverter")}
                        >
                          PT-BR → Tags
                        </button>
                        <button
                          type="button"
                          className="small btn-ghost"
                          onClick={() => {
                            setImageReaderInitialRef(null);
                            setShowImageReader(true);
                          }}
                          title={t("topbar.tools.readImage")}
                        >
                          {t("stage.viewer.readTags")}
                        </button>
                        <button
                          type="button"
                          className="small btn-ghost"
                          onClick={() => setShowCharacterFinder(true)}
                          title={t("topbar.tools.characterFinder")}
                        >
                          {t("dir.finder")}
                        </button>
                      </div>

                      <div className="field">
                        <div className="prompt-field-header">
                          <label>
                            {activeFamily === "qwen_edit"
                              ? t("dir.qwenInstruction")
                              : t("dir.extraPositive")}
                          </label>
                          <QuickTranslateBar
                            compact
                            value={extraPositive}
                            onChange={setExtraPositive}
                            provider={translatorProvider}
                            onChangeProvider={setTranslatorProvider}
                            targetFamily={activeFamily}
                          />
                        </div>
                        <TagPromptInput
                          multiline
                          value={extraPositive}
                          onChange={setExtraPositive}
                          placeholder={
                            activeFamily === "qwen_edit"
                              ? t("dir.qwenPlaceholder")
                              : t("dir.positivePlaceholder")
                          }
                          tagStatus={tagStatus}
                          replaceUnderscore={replaceUnderscore}
                          onToggleReplaceUnderscore={toggleReplaceUnderscore}
                          onRequestImportTags={() => void handleImportTagCsvs()}
                        />
                      </div>

                      <div className="field">
                        <div className="prompt-field-header">
                          <label>{t("dir.extraNegative")}</label>
                          <QuickTranslateBar
                            compact
                            value={extraNegative}
                            onChange={setExtraNegative}
                            provider={translatorProvider}
                            onChangeProvider={setTranslatorProvider}
                            targetFamily={activeFamily}
                          />
                        </div>
                        <TagPromptInput
                          value={extraNegative}
                          onChange={setExtraNegative}
                          placeholder={t("dir.negativePlaceholder")}
                          tagStatus={tagStatus}
                          replaceUnderscore={replaceUnderscore}
                          onToggleReplaceUnderscore={toggleReplaceUnderscore}
                          onRequestImportTags={() => void handleImportTagCsvs()}
                        />
                      </div>

                      {isSdxlFamily && (library?.embeddingsCatalog?.length ?? 0) > 0 && (() => {
                        const catalog: EmbeddingCatalogItem[] = library?.embeddingsCatalog ?? [];
                        const installedSet = new Set(
                          (system?.embeddings ?? []).map((e) =>
                            e.replace(/\.(safetensors|pt|bin)$/i, "").toLowerCase()
                          )
                        );
                        const hasInstalledInfo = installedSet.size > 0;
                        const isRealOr3d =
                          selectedStyle?.category === "3d" ||
                          selectedStyle?.category === "realista" ||
                          selectedStyle?.category === "realistic" ||
                          selectedStyle?.category === "semirealista";
                        const comboTokens =
                          activeFamily === "pony" && !isRealOr3d
                            ? ["embedding:zPDXL-neg", "embedding:lazyhand"]
                            : isRealOr3d
                              ? ["embedding:negativeXL_D", "embedding:lazywet"]
                              : ["embedding:lazyneg", "embedding:lazyhand"];
                        const comboLabel =
                          activeFamily === "pony" && !isRealOr3d
                            ? "Pony Anime: zPDXL-neg + lazyhand"
                            : isRealOr3d
                              ? "3D/Realismo: negativeXL_D + lazywet"
                              : "Illustrious/NoobAI: lazyneg + lazyhand";

                        return (
                          <div className="emb-quick-box">
                            <div className="emb-quick-head">
                              <button
                                type="button"
                                className="emb-quick-toggle"
                                onClick={() => setEmbeddingsBarOpen((prev) => !prev)}
                                title="Mostrar ou recolher atalhos de Embeddings SDXL"
                              >
                                <span>{embeddingsBarOpen ? "▾" : "▸"} {t("dir.embeddingsTitle")}</span>
                                <span className="emb-quick-count">
                                  {hasInstalledInfo ? `${installedSet.size} inst.` : `${catalog.length}`}
                                </span>
                              </button>
                              <button
                                type="button"
                                className="small btn-ghost emb-combo-btn"
                                onClick={() => {
                                  setExtraNegative((prev) => ensureEmbeddingTokens(prev, comboTokens));
                                  showTempNotice(`+ ${comboLabel}`, 2600);
                                }}
                                title={`${t("dir.embeddingsBundleTitle")} (${comboLabel})`}
                              >
                                {t("dir.embeddingsBundle")}
                              </button>
                            </div>
                            {embeddingsBarOpen && (
                              <div className="emb-pills-wrap">
                                {catalog.map((emb) => {
                                  const baseName = emb.fileName
                                    .replace(/\.(safetensors|pt|bin)$/i, "")
                                    .toLowerCase();
                                  const isInstalled = !hasInstalledInfo || installedSet.has(baseName);
                                  const isPositiveTarget = emb.targetPrompt === "positive";
                                  const targetText = isPositiveTarget ? extraPositive : extraNegative;
                                  const isActive = hasEmbeddingToken(targetText, emb.token);
                                  const shortName = emb.token.replace(/^embedding:/i, "");

                                  return (
                                    <button
                                      key={emb.fileName}
                                      type="button"
                                      className={`emb-pill ${isPositiveTarget ? "pos" : "neg"} ${isActive ? "active" : ""} ${!isInstalled ? "missing" : ""}`}
                                      onClick={() => {
                                        if (isPositiveTarget) {
                                          setExtraPositive((prev) => toggleEmbeddingToken(prev, emb.token));
                                        } else {
                                          setExtraNegative((prev) => toggleEmbeddingToken(prev, emb.token));
                                        }
                                      }}
                                      title={`${emb.label} (${isPositiveTarget ? "Positivo" : "Negativo"})\n${emb.bestFor}`}
                                    >
                                      <span className="emb-pill-dir">{isPositiveTarget ? "+" : "−"}</span>
                                      <span>{shortName}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>

                {/* 2. Acordeão: Personagem */}
                <div className="dir-accordion">
                  <button
                    type="button"
                    className="dir-accordion-header"
                    aria-expanded={openAccordions.character}
                    onClick={() => toggleAccordion("character")}
                  >
                    <span className="dir-accordion-title">
                      <span className="dir-accordion-chevron">{openAccordions.character ? "▾" : "▸"}</span>
                      {t("dir.acc.character")}
                    </span>
                    <span className="dir-accordion-summary">
                      {workMode === "scenery"
                        ? t("common.off")
                        : workMode === "stage2d"
                          ? `${stageSlots.length} slot(s)`
                          : selectedCharacter?.name || t("common.none")}
                    </span>
                  </button>
                  {openAccordions.character && (
                    <div className="dir-accordion-body">
                      {workMode === "solo" || workMode === "img2img" ? (
                        <>
                          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="btn-secondary small"
                              onClick={() => setPortraitModal({ initial: null })}
                            >
                              {t("dir.portraitMaster")}
                            </button>
                            <button
                              type="button"
                              className="btn-ghost small"
                              onClick={() => setPortraitModal({ initial: selectedCharacter })}
                              disabled={!selectedCharacter}
                            >
                              Sliders
                            </button>
                            {selectedCharacter && (
                              <button
                                type="button"
                                className="btn-ghost small"
                                onClick={() => setEntityModal({ kind: "characters", initial: selectedCharacter })}
                              >
                                {t("common.edit")}
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn-ghost small"
                              onClick={() => setEntityModal({ kind: "characters", initial: null })}
                            >
                              + {t("common.new")}
                            </button>
                          </div>

                          <select value={characterId} onChange={(e) => setCharacterId(e.target.value)}>
                            <option value="">{t("dir.noCharacter")}</option>
                            {library?.characters.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>

                          {selectedCharacter && (
                            <div className="char-breakdown">
                              <div>
                                <strong>{lang === "en" ? "Body:" : "Corpo:"}</strong>{" "}
                                {selectedStyle?.promptMode === "natural"
                                  ? selectedCharacter.body.natural || selectedCharacter.body.tags
                                  : selectedCharacter.body.tags}
                              </div>
                              <div>
                                <strong>{lang === "en" ? "Face:" : "Rosto:"}</strong>{" "}
                                {selectedStyle?.promptMode === "natural"
                                  ? selectedCharacter.face.natural || selectedCharacter.face.tags
                                  : selectedCharacter.face.tags}
                              </div>
                              <div>
                                <strong>{lang === "en" ? "Hair:" : "Cabelo:"}</strong>{" "}
                                {selectedStyle?.promptMode === "natural"
                                  ? selectedCharacter.hair.natural || selectedCharacter.hair.tags
                                  : selectedCharacter.hair.tags}
                              </div>
                              {selectedCharacter.faceRefImage && (
                                <div>
                                  <strong>Face Ref:</strong> {selectedCharacter.faceRefImage}
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      ) : workMode === "scenery" ? (
                        <div className="style-notes-hint">{t("dir.sceneryModeHint")}</div>
                      ) : (
                        <div className="info-banner">
                          {t("dir.stage2dModeHint")}
                          <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="small btn-secondary"
                              onClick={() => setPortraitModal({ initial: null })}
                            >
                              + {t("dir.portraitMaster")}
                            </button>
                            <button
                              type="button"
                              className="small btn-ghost"
                              onClick={() => setShowCharacterFinder(true)}
                            >
                              {t("common.search")}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 3. Acordeão: Roupa */}
                <div className="dir-accordion">
                  <button
                    type="button"
                    className="dir-accordion-header"
                    aria-expanded={openAccordions.outfit}
                    onClick={() => toggleAccordion("outfit")}
                  >
                    <span className="dir-accordion-title">
                      <span className="dir-accordion-chevron">{openAccordions.outfit ? "▾" : "▸"}</span>
                      {t("dir.acc.outfit")}
                    </span>
                    <span className="dir-accordion-summary">
                      {workMode === "scenery"
                        ? t("common.off")
                        : workMode === "stage2d"
                          ? "Slot"
                          : selectedOutfit?.name || t("common.none")}
                    </span>
                  </button>
                  {openAccordions.outfit && (
                    <div className="dir-accordion-body">
                      {workMode === "solo" || workMode === "img2img" ? (
                        <>
                          <div style={{ display: "flex", gap: 4 }}>
                            {selectedOutfit && (
                              <button
                                type="button"
                                className="small btn-ghost"
                                onClick={() => setEntityModal({ kind: "outfits", initial: selectedOutfit })}
                              >
                                {t("common.edit")}
                              </button>
                            )}
                            <button
                              type="button"
                              className="small btn-secondary"
                              onClick={() => setEntityModal({ kind: "outfits", initial: null })}
                            >
                              + {t("common.new")}
                            </button>
                          </div>
                          <select value={outfitId} onChange={(e) => setOutfitId(e.target.value)}>
                            <option value="">{t("dir.noOutfit")}</option>
                            {library?.outfits.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.name}
                              </option>
                            ))}
                          </select>
                        </>
                      ) : (
                        <div className="style-notes-hint">
                          {workMode === "stage2d"
                            ? t("dir.stage2dModeHint")
                            : t("dir.sceneryModeHint")}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 4. Acordeão: Cenário & Clima */}
                <div className="dir-accordion">
                  <button
                    type="button"
                    className="dir-accordion-header"
                    aria-expanded={openAccordions.scene}
                    onClick={() => toggleAccordion("scene")}
                  >
                    <span className="dir-accordion-title">
                      <span className="dir-accordion-chevron">{openAccordions.scene ? "▾" : "▸"}</span>
                      {t("dir.acc.scene")}
                    </span>
                    <span className="dir-accordion-summary">{selectedScene?.name || t("common.none")}</span>
                  </button>
                  {openAccordions.scene && (
                    <div className="dir-accordion-body">
                      <div style={{ display: "flex", gap: 4 }}>
                        {selectedScene && (
                          <button
                            type="button"
                            className="small btn-ghost"
                            onClick={() => setEntityModal({ kind: "scenes", initial: selectedScene })}
                          >
                            {t("common.edit")}
                          </button>
                        )}
                        <button
                          type="button"
                          className="small btn-secondary"
                          onClick={() => setEntityModal({ kind: "scenes", initial: null })}
                        >
                          + {t("common.new")}
                        </button>
                      </div>
                      <select value={sceneId} onChange={(e) => setSceneId(e.target.value)}>
                        <option value="">{t("dir.noScene")}</option>
                        {library?.scenes.map((sc) => (
                          <option key={sc.id} value={sc.id}>
                            {sc.name}
                          </option>
                        ))}
                      </select>
                      {workMode === "scenery" && (
                        <div className="chips">
                          {WIDESCREEN_PRESETS.map((p) => (
                            <button
                              key={p.label}
                              type="button"
                              className={`chip ${width === p.w && height === p.h ? "active-chip" : ""}`}
                              onClick={() => {
                                setWidth(p.w);
                                setHeight(p.h);
                              }}
                            >
                              {p.w}×{p.h}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 5. Acordeão: Poses, Câmera & Expressão */}
                <div className="dir-accordion">
                  <button
                    type="button"
                    className="dir-accordion-header"
                    aria-expanded={openAccordions.poses}
                    onClick={() => toggleAccordion("poses")}
                  >
                    <span className="dir-accordion-title">
                      <span className="dir-accordion-chevron">{openAccordions.poses ? "▾" : "▸"}</span>
                      {t("dir.acc.poses")}
                    </span>
                    <span className="dir-accordion-summary tabular-nums">
                      {activePoseTagCount > 0 ? `${activePoseTagCount}` : t("common.none")}
                    </span>
                  </button>
                  {openAccordions.poses && (
                    <div className="dir-accordion-body">
                      <PoseDirectorPanel
                        value={workMode === "stage2d" ? globalInteraction : poseAndExpression}
                        onChange={workMode === "stage2d" ? setGlobalInteraction : setPoseAndExpression}
                        promptMode={selectedStyle?.promptMode ?? "tags"}
                        catalog={library?.poseCatalog}
                        tagStatus={tagStatus}
                        replaceUnderscore={replaceUnderscore}
                        onToggleReplaceUnderscore={toggleReplaceUnderscore}
                        onRequestImportTags={() => void handleImportTagCsvs()}
                      />
                    </div>
                  )}
                </div>
              </div>
            </aside>

            <ResizablePanelDivider
              side="left"
              onResizeDelta={(delta) =>
                setLayoutPrefs((prev) => ({
                  ...prev,
                  leftWidth: Math.max(240, Math.min(400, prev.leftWidth + delta))
                }))
              }
              onReset={() =>
                setLayoutPrefs((prev) => ({ ...prev, leftWidth: DEFAULT_LEFT_WIDTH }))
              }
            />
          </>
        )}

        {/* === PALCO CENTRAL (MÁXIMA ÁREA ÚTIL) === */}
        <section className="stage">
          {layoutPrefs.leftCollapsed && workMode !== "stage2d" && workMode !== "img2img" && (
            <button
              type="button"
              className="panel-reopen-edge-btn"
              onClick={() => {
                userManuallyToggledLeftRef.current = true;
                setLayoutPrefs((prev) => ({ ...prev, leftCollapsed: false }));
              }}
              title={t("topbar.reopenDirectionTitle")}
            >
              {t("topbar.reopenDirection")}
            </button>
          )}
          {errorMsg && <div className="error-banner">{errorMsg}</div>}
          {technicalWarnings.length > 0 && (
            <div className="tech-warning-banner" role="status">
              <div className="tech-warning-title">{t("stage.techWarnings")}</div>
              <ul className="tech-warning-list">
                {technicalWarnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {workMode === "stage2d" && (
            <div className="stage2d-view-switch">
              {layoutPrefs.leftCollapsed && reopenDirectionInlineBtn}
              <button
                className={`small ${stageView === "editor" ? "primary" : ""}`}
                onClick={() => setStageView("editor")}
              >
                {t("stage.stage2dTabEditor")}
              </button>
              <button
                className={`small ${stageView === "viewer" ? "primary" : ""}`}
                onClick={() => setStageView("viewer")}
              >
                {t("stage.stage2dTabViewer")} {activeImage ? "●" : ""}
              </button>
            </div>
          )}

          {isQwenEditEngine && (
            <div className="info-banner" style={{ marginBottom: 4 }}>
              <strong>{t("stage.qwenBannerTitle")}</strong> {t("stage.qwenBannerBody")}
            </div>
          )}

          {workMode === "img2img" ? (
            <Img2ImgInpaintCanvas
              config={img2img}
              onChange={setImg2img}
              targetWidth={width}
              targetHeight={height}
              inpaintAvailable={Boolean(system?.inpaintAvailable)}
              colorMatchAvailable={Boolean(system?.colorMatchAvailable)}
              activeImage={activeImage}
              onAutoReadTags={(refPath) => {
                setImageReaderInitialRef(refPath);
                setShowImageReader(true);
              }}
              onPromoteResultToSource={handleSendImageToImg2Img}
              leadingToolbarSlot={layoutPrefs.leftCollapsed ? reopenDirectionInlineBtn : undefined}
            />
          ) : workMode === "stage2d" && stageView === "editor" ? (
            <SceneStage2D
              width={width}
              height={height}
              slots={stageSlots}
              onChangeSlots={setStageSlots}
              globalSubjectTags={globalSubjectTags}
              onChangeGlobalSubjectTags={setGlobalSubjectTags}
              globalInteraction={globalInteraction}
              onChangeGlobalInteraction={setGlobalInteraction}
              characters={library?.characters ?? []}
              outfits={library?.outfits ?? []}
              tagStatus={tagStatus}
              replaceUnderscore={replaceUnderscore}
              onToggleReplaceUnderscore={toggleReplaceUnderscore}
              onRequestImportTags={() => void handleImportTagCsvs()}
              selectedSlotId={selectedStageSlotId}
              onSelectSlot={handleSelectStageSlot}
              externalInspector
            />
          ) : (
            <div className={`viewer-box ${viewerCheckerboard ? "checkerboard" : ""}`}>
              {activeProjectSlotTarget && (
                <div className="roundtrip-slot-banner">
                  <span className="roundtrip-slot-label">
                    🎯 Editando Slot de Projeto:{" "}
                    <strong>{activeProjectSlotTarget.projectName}</strong> •{" "}
                    <strong>{activeProjectSlotTarget.entityName}</strong>
                    {activeProjectSlotTarget.outfitName
                      ? ` • ${activeProjectSlotTarget.outfitName}`
                      : activeProjectSlotTarget.stationName
                        ? ` • ${activeProjectSlotTarget.stationName}`
                        : ""}
                    {activeProjectSlotTarget.stateLabel
                      ? ` • ${activeProjectSlotTarget.stateLabel}`
                      : ""}
                  </span>
                  <div className="roundtrip-slot-actions">
                    <button
                      type="button"
                      className="small proj-btn-approve"
                      disabled={!activeImage || committingSlot}
                      onClick={() => void handleCommitActiveImageToSlot(true)}
                      title="Copia a imagem atual do palco direto para o projeto, aprova como ★ Oficial, atualiza studio_manifest.json e emite slot.updated"
                    >
                      {committingSlot
                        ? "Salvando..."
                        : "💾 Salvar Imagem Atual no Slot (+ ★ Aprovar)"}
                    </button>
                    <button
                      type="button"
                      className="small"
                      disabled={!activeImage || committingSlot}
                      onClick={() => void handleCommitActiveImageToSlot(false)}
                      title="Salva como variante em revisão sem aprovar como oficial ainda"
                    >
                      Salvar Variante
                    </button>
                    <button
                      type="button"
                      className="small"
                      onClick={() => setActiveProjectSlotTarget(null)}
                      title="Desvincular este slot e voltar ao Estúdio Livre normal"
                    >
                      ✕ Desvincular Slot
                    </button>
                  </div>
                </div>
              )}
              <div className="viewer-toolbar studio-viewer-toolbar">
                <button
                  className={`small viewer-pill ${activeSpriteOn ? "active" : ""}`}
                  disabled={!system?.rmbgAvailable}
                  onClick={() =>
                    setSpriteCutout((prev) => ({ ...prev, enabled: !prev.enabled }))
                  }
                  title={
                    system?.rmbgAvailable
                      ? `Recorte automático de fundo PNG transparente (${system.rmbgNode ?? "RMBG"})`
                      : "Nenhum nó RMBG detectado no ComfyUI"
                  }
                >
                  Sprite PNG: {activeSpriteOn ? "ON" : "OFF"}
                </button>
                  <button
                    className={`small viewer-pill ${viewerCheckerboard ? "active" : ""}`}
                    onClick={() => setViewerCheckerboard((prev) => !prev)}
                    title={t("stage.viewer.checkerboardTitle")}
                  >
                    {t("stage.viewer.checkerboard")}: {viewerCheckerboard ? t("common.on") : t("common.off")}
                  </button>
                  {activeImage && (
                    <>
                      <button
                        className="small viewer-pill active"
                        onClick={() => void handleSendImageToImg2Img(activeImage)}
                      >
                        {t("stage.viewer.sendImg2Img")}
                      </button>
                      <button
                        className="small viewer-pill"
                        onClick={() => void handleExportImage(false)}
                      >
                        {t("stage.viewer.saveAs")}
                      </button>
                      <button
                        className="small viewer-pill"
                        onClick={() => void handleExportImage(true)}
                      >
                        {lang === "en" ? "Export Clean PNG" : "Exportar PNG Limpo"}
                      </button>
                      <button
                        className="small viewer-pill"
                        onClick={() => setSeed(activeImage.seed)}
                      >
                        {t("stage.viewer.useSeed")} ({activeImage.seed})
                      </button>
                    </>
                  )}
              </div>

              {activeImage ? (
                <img
                  src={activeImage.url}
                  alt={activeImage.filename}
                  style={{ cursor: "zoom-in" }}
                  title="Duplo clique: Ver em Tela Cheia · Botão direito: Menu de ações"
                  onDoubleClick={() => {
                    const idx = Math.max(0, gallery.findIndex((g) => g.url === activeImage.url));
                    setStudioLightboxIndex(idx);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    const idx = Math.max(0, gallery.findIndex((g) => g.url === activeImage.url));
                    setStudioContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      img: activeImage,
                      index: idx
                    });
                  }}
                />
              ) : (
                <div className="viewer-placeholder">
                  <strong>ComfyUI Studio v1.4.2 — {t("stage.emptyTitle")}.</strong>
                  <br />
                  <br />
                  {system?.connected
                    ? t("stage.emptySubtitle")
                    : t("stage.emptyOffline", { url: config?.comfyUrl || "http://127.0.0.1:8188" })}
                </div>
              )}
            </div>
          )}

          {/* === RODAPÉ UNIFICADO DO PALCO (PIPELINE RIBBON + AÇÃO PRINCIPAL + FILMSTRIP) === */}
          <div className="stage-footer-unified">
            <PipelineRibbon
              activeSection={activeInspectorSection}
              onSelectSection={focusInspectorSection}
              activeFamily={activeFamily}
              steps={steps}
              cfg={cfg}
              activeLoraCount={activeLoraCount}
              hasLoraMismatch={hasLoraMismatch}
              ipAdapterEnabled={Boolean(system?.ipAdapterAvailable && ipAdapter.enabled)}
              controlNetEnabled={Boolean(activeControlAvailableForEngine && controlNet.enabled)}
              activeDetailerCount={activeDetailerCount}
              samModelName={samModelName}
              crossEngineEnabled={Boolean(crossEngineDetailer.enabled)}
              hiresEnabled={activeHiresOn}
              hiresUpscaleBy={hiresFix.upscaleBy}
              spriteEnabled={activeSpriteOn}
              spriteEngine={spriteRemover.engine}
              lutEnabled={activeLutOn}
              filmGrainEnabled={activeFilmGrainOn}
              colorMatchEnabled={Boolean(
                system?.colorMatchAvailable &&
                  ((activeHiresOn && hiresFix.colorMatchEnabled) ||
                    (workMode === "img2img" && img2img.subMode === "inpaint" && img2img.colorMatchAfterInpaint))
              )}
              rawOverrideActive={manualPromptOverride || useRawWorkflow}
            />

            <div className="stage-action-row">
              <div className="stage-action-left">
                <div className="stage-status-line tabular-nums">
                  {isGenerating ? (
                    progress?.stage === "progress" && progress.maxSteps ? (
                      <span>
                        {t("stage.generatingStep", { value: progress.step ?? 0, max: progress.maxSteps })} ({progressPct}%)
                      </span>
                    ) : (
                      <span>{progress?.message ?? t("stage.generatingPreparing")}</span>
                    )
                  ) : activeImage ? (
                    <span>
                      <strong>{activeImage.filename}</strong> · Seed <strong>{activeImage.seed}</strong>
                    </span>
                  ) : (
                    <span>
                      {width}×{height} · {steps}st · CFG {cfg} · {sampler}
                    </span>
                  )}
                </div>

                <StudioTooltip
                  title={t("statusbar.loadTitle", { label: pipelineLoad.label })}
                  text={t("statusbar.loadText", { reasons: pipelineLoad.reasons.join(" · ") })}
                  tip={pipelineLoad.tip}
                  alwaysShow={pipelineLoad.level === "heavy"}
                >
                  <span className={`load-badge ${pipelineLoad.cssClass}`}>
                    {pipelineLoad.label}
                  </span>
                </StudioTooltip>
              </div>

              <div className="stage-action-right">
                <button
                  type="button"
                  className="btn-ghost filmstrip-toggle-btn"
                  onClick={() => setFilmstripOpen((prev) => !prev)}
                >
                  {filmstripOpen
                    ? `▾ ${t("stage.filmstrip.hide")}`
                    : `▸ ${t("stage.filmstrip.show")}`}
                </button>

                <StudioTooltip
                  title={tip("topbar_generate").title}
                  text={tip("topbar_generate").text}
                  tip={tip("topbar_generate").tip}
                  shortcut={tip("topbar_generate").shortcut}
                >
                  <button
                    className="btn-primary primary generate-btn"
                    onClick={handleGenerate}
                    disabled={isGenerating || !system?.connected}
                  >
                    {isGenerating ? t("topbar.generating") : t("topbar.generate").toUpperCase()}
                  </button>
                </StudioTooltip>
              </div>
            </div>

            <div className="progress-bar-bg slim">
              <div
                className="progress-bar-fill"
                style={{ width: `${isGenerating ? Math.max(progressPct, 6) : 0}%` }}
              />
            </div>

            {filmstripOpen && (
              <div className="gallery-strip">
                <button
                  type="button"
                  className="thumb gallery-open-tile"
                  onClick={() => setShowGalleryModal(true)}
                  title="Abrir Galeria Permanente Completa (Filtros, Favoritas, Importar output/)"
                >
                  <span>Galeria</span>
                  <small>Histórico</small>
                </button>
                {gallery.map((img, i) => (
                  <div
                    key={`${img.filename}-${i}`}
                    className={`thumb ${activeImage?.url === img.url ? "active" : ""}`}
                    onClick={() => {
                      setActiveImage(img);
                      if (workMode === "stage2d") setStageView("viewer");
                    }}
                    onDoubleClick={() => setStudioLightboxIndex(i)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setActiveImage(img);
                      setStudioContextMenu({ x: e.clientX, y: e.clientY, img, index: i });
                    }}
                    title={`${img.filename} (Seed: ${img.seed})`}
                  >
                    <img src={img.url} alt={img.filename} loading="lazy" decoding="async" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* === PAINEL DIREITO (INSPETOR TÉCNICO CONTEXTUAL & SINCRONIZADO COM PIPELINE) === */}
        {!layoutPrefs.rightCollapsed && (
          <>
            <ResizablePanelDivider
              side="right"
              onResizeDelta={(delta) =>
                setLayoutPrefs((prev) => ({
                  ...prev,
                  rightWidth: Math.max(280, Math.min(460, prev.rightWidth + delta))
                }))
              }
              onReset={() =>
                setLayoutPrefs((prev) => ({ ...prev, rightWidth: DEFAULT_RIGHT_WIDTH }))
              }
            />

            <aside
              className="panel right studio-panel"
              style={{ width: layoutPrefs.rightWidth }}
            >
              <EngineStyleSelector
                compact
                styles={library?.styles ?? []}
                selectedStyleId={styleId}
                onSelectStyle={handleStyleChange}
                availableCheckpoints={system?.checkpoints ?? []}
                availableUnets={system?.unets ?? []}
                availableGgufUnets={system?.ggufUnets ?? []}
                ggufAvailable={Boolean(system?.ggufAvailable)}
                comfyConnected={Boolean(system?.connected)}
                activeFamilyBadgeLabel={checkpointSummary.familyLabel}
                activeFamilyBadgeClass={checkpointSummary.familyBadgeClass}
                currentSteps={steps}
                currentCfg={cfg}
                currentWidth={width}
                currentHeight={height}
                modalOpen={showEngineModal}
                onModalOpenChange={setShowEngineModal}
              />

              {/* Cabeçalho Contextual da Seção Ativa */}
              <div className="inspector-section-bar">
                <span className="inspector-section-title">
                  {inspectorShowAll ? t("inspector.showAll") : inspectorSectionLabels[activeInspectorSection]}
                </span>
                {activeInspectorSection === "slot_2d" ? (
                  <button
                    type="button"
                    className="small btn-ghost"
                    onClick={() => {
                      setActiveInspectorSection("base");
                      setInspectorShowAll(false);
                    }}
                  >
                    ← Pipeline
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`small ${inspectorShowAll ? "btn-secondary active-chip" : "btn-ghost"}`}
                    onClick={() => setInspectorShowAll((prev) => !prev)}
                  >
                    {inspectorShowAll ? t("inspector.showSection") : t("inspector.showAll")}
                  </button>
                )}
              </div>

              {/* Barra de Navegação Rápida das Etapas */}
              <div className="inspector-quick-nav" role="tablist" aria-label={t("inspector.title")}>
                {workMode === "stage2d" && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!inspectorShowAll && activeInspectorSection === "slot_2d"}
                    className={`inspector-nav-pill ${
                      !inspectorShowAll && activeInspectorSection === "slot_2d" ? "active" : ""
                    }`}
                    onClick={() => focusInspectorSection("slot_2d")}
                  >
                    {t("inspector.tab.slot_2d")}
                  </button>
                )}
                {(
                  [
                    ["base", t("inspector.tab.base")],
                    ["loras", `${t("inspector.tab.loras")}${activeLoraCount > 0 ? ` (${activeLoraCount})` : ""}`],
                    ["refs", t("inspector.tab.refs")],
                    ["detailers", `${t("inspector.tab.detailers")}${activeDetailerCount > 0 ? ` (${activeDetailerCount})` : ""}`],
                    ["upscale", t("inspector.tab.upscale")],
                    ["rmbg", t("inspector.tab.rmbg")],
                    ["lut", t("inspector.tab.lut")],
                    ["raw", t("inspector.tab.raw")]
                  ] as Array<[InspectorSectionId, string]>
                ).map(([secId, label]) => (
                  <button
                    key={secId}
                    type="button"
                    role="tab"
                    aria-selected={!inspectorShowAll && activeInspectorSection === secId}
                    className={`inspector-nav-pill ${
                      !inspectorShowAll && activeInspectorSection === secId ? "active" : ""
                    }`}
                    onClick={() => focusInspectorSection(secId)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="panel-scroll">
                {workMode === "stage2d" &&
                  activeInspectorSection !== "slot_2d" &&
                  !selectedStageSlotId && (
                    <div className="info-banner">
                      Clique em um slot no <strong>Palco 2D</strong> para editar personagem, roupa e pose.
                    </div>
                  )}

                {!inspectorShowAll && activeInspectorSection === "slot_2d" && workMode === "stage2d" && (
                  <StageSlotInspector
                    slots={stageSlots}
                    selectedSlotId={selectedStageSlotId}
                    onSelectSlot={handleSelectStageSlot}
                    onChangeSlots={setStageSlots}
                    globalInteraction={globalInteraction}
                    onChangeGlobalInteraction={setGlobalInteraction}
                    onChangeGlobalSubjectTags={setGlobalSubjectTags}
                    characters={library?.characters ?? []}
                    outfits={library?.outfits ?? []}
                    tagStatus={tagStatus}
                    replaceUnderscore={replaceUnderscore}
                    onToggleReplaceUnderscore={toggleReplaceUnderscore}
                    onRequestImportTags={() => void handleImportTagCsvs()}
                  />
                )}

                {showSection("base") && (
              <>
                <div className="section-card">
                  <div className="section-header">
                    <span className="section-title">{t("inspector.base.title")}</span>
                    {isUnetEngine && (
                      <span className={`guide-badge ${checkpointSummary.familyBadgeClass}`}>
                        {checkpointSummary.familyLabel}
                      </span>
                    )}
                  </div>
                  <div className="field">
                    <label>{t("inspector.base.workflow")} (runtime/workflows/)</label>
                    <select value={workflowId} onChange={(e) => handleWorkflowChange(e.target.value)}>
                      {library?.workflows.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {isUnetEngine ? (
                    <>
                      {isQwenEditEngine && system?.connected && !system.ggufAvailable && (
                        <div className="pp-warning">
                          <strong>{t("engine.ggufMissingTitle")}</strong> {t("engine.ggufMissingBody")}
                        </div>
                      )}

                      <div className="field">
                        <label>
                          {isQwenEditEngine
                            ? `${t("inspector.base.ggufUnet")} (${system?.ggufUnets?.length ?? 0})`
                            : `${t("inspector.base.unet")} (${system?.unets?.length ?? 0})`}
                        </label>
                        <select
                          value={unetName}
                          onChange={(e) => {
                            setUnetName(e.target.value);
                            setMissingCheckpointNotice(null);
                          }}
                        >
                          {(isQwenEditEngine ? system?.ggufUnets ?? [] : system?.unets ?? []).map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                          {unetName &&
                            !(isQwenEditEngine ? system?.ggufUnets ?? [] : system?.unets ?? []).includes(
                              unetName
                            ) && <option value={unetName}>{unetName} {t("inspector.base.notDetected")}</option>}
                        </select>
                      </div>

                      <div className="field">
                        <label>
                          {isQwenEditEngine
                            ? `${t("inspector.base.ggufClip")} (${system?.ggufClips?.length ?? 0})`
                            : `${t("inspector.base.textEncoder")} (${system?.textEncoders?.length ?? 0})`}
                        </label>
                        <select
                          value={textEncoderName}
                          onChange={(e) => setTextEncoderName(e.target.value)}
                        >
                          {(isQwenEditEngine ? system?.ggufClips ?? [] : system?.textEncoders ?? []).map(
                            (te) => (
                              <option key={te} value={te}>
                                {te}
                              </option>
                            )
                          )}
                          {textEncoderName &&
                            !(isQwenEditEngine
                              ? system?.ggufClips ?? []
                              : system?.textEncoders ?? []
                            ).includes(textEncoderName) && (
                              <option value={textEncoderName}>
                                {textEncoderName} {t("inspector.base.notDetected")}
                              </option>
                            )}
                        </select>
                      </div>

                      <div className="field">
                        <label>{t("inspector.base.vae")} ({system?.vaes?.length ?? 0})</label>
                        <select value={vaeName} onChange={(e) => setVaeName(e.target.value)}>
                          {(system?.vaes ?? []).map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                          {vaeName &&
                            vaeName.toLowerCase() !== "baked" &&
                            !(system?.vaes ?? []).includes(vaeName) && (
                              <option value={vaeName}>
                                {vaeName} {t("inspector.base.notDetected")}
                              </option>
                            )}
                        </select>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="field">
                        <label>{t("inspector.base.checkpoint")} ({system?.checkpoints.length ?? 0})</label>
                        <select value={checkpoint} onChange={(e) => handleCheckpointChange(e.target.value)}>
                          {system?.checkpoints.map((ck) => (
                            <option key={ck} value={ck}>
                              {ck}
                            </option>
                          ))}
                        </select>
                      </div>

                      <StudioTooltip
                        title={tip("param_vpred").title}
                        text={tip("param_vpred").text}
                        tip={tip("param_vpred").tip}
                      >
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={isVPred}
                            onChange={(e) => setIsVPred(e.target.checked)}
                          />
                          <span>{t("inspector.base.vpred")}</span>
                        </label>
                      </StudioTooltip>

                      <div className="field">
                        <StudioTooltip title={tip("param_vae").title} text={tip("param_vae").text}>
                          <label>{t("inspector.base.vae")} ({system?.vaes?.length ?? 0})</label>
                        </StudioTooltip>
                        <select value={vaeName} onChange={(e) => setVaeName(e.target.value)}>
                          <option value="baked">{t("inspector.base.bakedVae")}</option>
                          {(system?.vaes ?? []).map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                          {vaeName !== "baked" && !(system?.vaes ?? []).includes(vaeName) && (
                            <option value={vaeName}>
                              {vaeName} {t("inspector.base.notDetected")}
                            </option>
                          )}
                        </select>
                      </div>
                    </>
                  )}
                </div>

                <div className="section-card">
                  <span className="section-title">{t("inspector.base.resolution")}</span>
                  <div className="row-2">
                    <div className="field">
                      <label>{lang === "en" ? "Width" : "Largura"}</label>
                      <input type="number" step={64} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
                    </div>
                    <div className="field">
                      <label>{lang === "en" ? "Height" : "Altura"}</label>
                      <input type="number" step={64} value={height} onChange={(e) => setHeight(Number(e.target.value))} />
                    </div>
                  </div>
                  <div className="chips">
                    {(isZImageEngine
                      ? ZIMAGE_RESOLUTION_PRESETS
                      : isUnetEngine
                        ? ANIMA_RESOLUTION_PRESETS
                        : RESOLUTION_PRESETS
                    ).map((p) => (
                      <button
                        key={p.label}
                        className={`chip ${width === p.w && height === p.h ? "active-chip" : ""}`}
                        onClick={() => {
                          setWidth(p.w);
                          setHeight(p.h);
                        }}
                      >
                        {p.w}×{p.h}
                      </button>
                    ))}
                  </div>

                  {isUnetEngine ? (
                    <div className="row-2">
                      <div className="field">
                        <StudioTooltip
                          title={tip("param_steps").title}
                          text={tip("param_steps").text}
                          tip={tip("param_steps").tip}
                        >
                          <label>{t("inspector.base.steps")}</label>
                        </StudioTooltip>
                        <input type="number" className="tabular-nums" value={steps} onChange={(e) => setSteps(Number(e.target.value))} />
                      </div>
                      <div className="field">
                        <StudioTooltip
                          title={tip("param_cfg").title}
                          text={tip("param_cfg").text}
                          tip={tip("param_cfg").tip}
                        >
                          <label>{t("inspector.base.cfg")}</label>
                        </StudioTooltip>
                        <input type="number" className="tabular-nums" step={0.5} value={cfg} onChange={(e) => setCfg(Number(e.target.value))} />
                      </div>
                    </div>
                  ) : (
                    <div className="row-3">
                      <div className="field">
                        <StudioTooltip
                          title={tip("param_steps").title}
                          text={tip("param_steps").text}
                          tip={tip("param_steps").tip}
                        >
                          <label>{t("inspector.base.steps")}</label>
                        </StudioTooltip>
                        <input type="number" className="tabular-nums" value={steps} onChange={(e) => setSteps(Number(e.target.value))} />
                      </div>
                      <div className="field">
                        <StudioTooltip
                          title={tip("param_cfg").title}
                          text={tip("param_cfg").text}
                          tip={tip("param_cfg").tip}
                        >
                          <label>{t("inspector.base.cfg")}</label>
                        </StudioTooltip>
                        <input type="number" className="tabular-nums" step={0.5} value={cfg} onChange={(e) => setCfg(Number(e.target.value))} />
                      </div>
                      <div className="field">
                        <StudioTooltip
                          title={tip("param_clip_skip").title}
                          text={tip("param_clip_skip").text}
                          tip={tip("param_clip_skip").tip}
                        >
                          <label>{t("inspector.base.clipSkip")}</label>
                        </StudioTooltip>
                        <input type="number" className="tabular-nums" value={clipSkip} onChange={(e) => setClipSkip(Number(e.target.value))} />
                      </div>
                    </div>
                  )}

                  <div className="row-2">
                    <div className="field">
                      <StudioTooltip
                        title={tip("param_sampler").title}
                        text={tip("param_sampler").text}
                        tip={tip("param_sampler").tip}
                      >
                        <label>{t("inspector.base.sampler")}</label>
                      </StudioTooltip>
                      <select value={sampler} onChange={(e) => setSampler(e.target.value)}>
                        {(system?.samplers ?? [sampler]).map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <StudioTooltip title={tip("param_scheduler").title} text={tip("param_scheduler").text}>
                        <label>{t("inspector.base.scheduler")}</label>
                      </StudioTooltip>
                      <select value={scheduler} onChange={(e) => setScheduler(e.target.value)}>
                        {(system?.schedulers ?? [scheduler]).map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="row-2">
                    <div className="field">
                      <StudioTooltip title={tip("param_seed").title} text={tip("param_seed").text}>
                        <label>{t("inspector.base.seed")}</label>
                      </StudioTooltip>
                      <input type="number" className="tabular-nums" value={seed} onChange={(e) => setSeed(Number(e.target.value))} />
                    </div>
                    <div className="field">
                      <StudioTooltip title={tip("param_denoise").title} text={tip("param_denoise").text}>
                        <label>{t("inspector.base.denoise")}</label>
                      </StudioTooltip>
                      <input
                        type="number"
                        className="tabular-nums"
                        step={0.05}
                        min={0.05}
                        max={1}
                        value={denoise}
                        onChange={(e) => setDenoise(Number(e.target.value))}
                      />
                    </div>
                  </div>

                  <div className="row-2">
                    <button className="small" onClick={() => setSeed(-1)}>
                      {t("inspector.base.randomSeed")} (-1)
                    </button>
                    <button
                      className="small"
                      onClick={() => setSeed(Math.floor(Math.random() * 2147483647) + 1)}
                    >
                      {lang === "en" ? "Roll Fixed Seed" : "Sortear Seed Fixa"}
                    </button>
                  </div>

                  <div className="field">
                    <label>{t("inspector.base.prefix")}</label>
                    <input
                      type="text"
                      value={filenamePrefix}
                      onChange={(e) => setFilenamePrefix(e.target.value)}
                    />
                  </div>
                </div>
              </>
            )}

            {showSection("loras") && (
                <LoraStackPanel
                  availableLoras={system?.loras ?? []}
                  comfyConnected={Boolean(system?.connected)}
                  activeFamily={activeFamily}
                  loraCatalog={loraCatalog}
                  offlineMode={Boolean(config?.offlineMode)}
                  scanningLoras={scanningLoras}
                  onScanLocalLoras={handleScanLocalLoras}
                  onLookupLoraCivitai={handleLookupLoraCivitai}
                  onUpdateLoraEntry={handleUpdateLoraEntry}
                  onToggleLoraFavorite={handleToggleLoraFavorite}
                  onInjectTriggersToPrompt={handleInjectTriggersToPrompt}
                  manualPromptOverride={manualPromptOverride}
                  onRemoveMissingLoraFromEntity={handleRemoveMissingLoraFromEntity}
                  styleLoras={activeStyleLoras}
                  characterLoras={activeCharacterLoras}
                  outfitLoras={activeOutfitLoras}
                  slotLoraGroups={slotLoraGroups}
                  manualLoras={manualLoras}
                  inheritedOverrides={inheritedLoraOverrides}
                  onChangeManualLoras={setManualLoras}
                  onUpdateInheritedOverride={handleUpdateInheritedLoraOverride}
                  onResetInheritedOverrides={() => setInheritedLoraOverrides({})}
                  onBindLoraToEntity={handleBindLoraToEntity}
                  canBindStyle={Boolean(selectedStyle)}
                  canBindCharacter={workMode === "solo" && Boolean(selectedCharacter)}
                  canBindOutfit={workMode === "solo" && Boolean(selectedOutfit)}
                  styleName={selectedStyle?.name}
                  characterName={selectedCharacter?.name}
                  outfitName={selectedOutfit?.name}
                />
            )}

            {showSection("rmbg") && (
                <SpriteCutoutCard
                  spriteCutout={spriteCutout}
                  onChangeSpriteCutout={setSpriteCutout}
                  spriteRemover={spriteRemover}
                  onChangeSpriteRemover={setSpriteRemover}
                  rmbgAvailable={Boolean(system?.rmbgAvailable)}
                  hasComfyRmbg={Boolean(system?.hasComfyRmbg)}
                  rmbgModels={system?.rmbgModels ?? []}
                  birefnetModels={system?.birefnetModels ?? []}
                  rmbgCatalog={library?.rmbgCatalog ?? []}
                  rmbgNode={system?.rmbgNode}
                  rmbgDetailMethods={system?.rmbgDetailMethods}
                  currentUpscaler={hiresFix.upscaler}
                  availableUpscalers={system?.upscalers ?? []}
                  onSwitchUpscaler={(upscalerName) =>
                    setHiresFix((prev) => ({ ...prev, upscaler: upscalerName }))
                  }
                />
            )}

            {showSection("lut") && (
              <>
                <div className="section-card">
                  <div className="section-header">
                    <span className="section-title">{t("inspector.lut.title")}</span>
                    <span className={`pp-node-pill ${system?.lutNodeType ? "" : "off"}`}>
                      {system?.lutNodeType
                        ? `${system.luts.length} LUTs · ${system.lutNodeType}`
                        : t("common.unavailable")}
                    </span>
                  </div>

                  <label
                    className={`checkbox-row ${!system?.lutNodeType ? "disabled-label" : ""}`}
                  >
                    <input
                      type="checkbox"
                      disabled={!system?.lutNodeType || (system?.luts?.length ?? 0) === 0}
                      checked={Boolean(system?.lutNodeType && lut.enabled)}
                      onChange={(e) =>
                        setLut((prev) => ({ ...prev, enabled: e.target.checked }))
                      }
                    />
                    <span>{t("inspector.lut.enable")}</span>
                  </label>

                  {system?.lutNodeType && lut.enabled && (() => {
                    const availableLuts = system.luts ?? [];
                    const catalog: LutCatalogItem[] = library?.lutsCatalog ?? [];
                    const catalogByFile = new Map(
                      catalog.map((c) => [c.fileName.toLowerCase(), c])
                    );
                    const availableSet = new Set(availableLuts.map((f) => f.toLowerCase()));
                    const activeLutMeta = catalogByFile.get(lut.fileName.toLowerCase());
                    const uncataloguedLuts = availableLuts.filter(
                      (f) => !catalogByFile.has(f.toLowerCase())
                    );

                    const handleSelectLut = (nextFile: string) => {
                      const meta = catalogByFile.get(nextFile.toLowerCase());
                      setLut((prev) => ({
                        ...prev,
                        fileName: nextFile,
                        strength: meta?.recommendedStrength ?? prev.strength
                      }));
                    };

                    return (
                      <div className="pp-subbox">
                        <div className="field">
                          <label>Arquivo LUT (.cube)</label>
                          <select
                            value={lut.fileName}
                            onChange={(e) => handleSelectLut(e.target.value)}
                          >
                            {LUT_GROUP_DEFS.map((grp) => {
                              const items = catalog.filter(
                                (item) =>
                                  item.group === grp.key &&
                                  (availableSet.size === 0 ||
                                    availableSet.has(item.fileName.toLowerCase()))
                              );
                              if (items.length === 0) return null;
                              return (
                                <optgroup key={grp.key} label={grp.label}>
                                  {items.map((item) => (
                                    <option key={item.fileName} value={item.fileName}>
                                      {item.label} [{item.moodTag}]
                                    </option>
                                  ))}
                                </optgroup>
                              );
                            })}
                            {uncataloguedLuts.length > 0 && (
                              <optgroup label="Outros (.cube)">
                                {uncataloguedLuts.map((f) => (
                                  <option key={f} value={f}>
                                    {f}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {lut.fileName &&
                              availableLuts.length > 0 &&
                              !availableLuts.includes(lut.fileName) && (
                                <option value={lut.fileName}>
                                  {lut.fileName} (não detectado)
                                </option>
                              )}
                          </select>
                        </div>

                        <div className="field">
                          <div className="pm-field-head">
                            <label>Intensidade (Strength)</label>
                            <span className="pm-val">{lut.strength.toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.01}
                            value={lut.strength}
                            onChange={(e) =>
                              setLut((prev) => ({
                                ...prev,
                                strength: Number(e.target.value)
                              }))
                            }
                          />
                        </div>

                        {activeLutMeta && (
                          <div className="lut-meta-tip">
                            <span className="lut-mood-badge">{activeLutMeta.moodTag}</span>
                            <span>{activeLutMeta.bestFor}</span>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className="section-card">
                  <div className="section-header">
                    <span className="section-title">Granulação de Filme (Film Grain — Kodak Portra)</span>
                    <span className={`pp-node-pill ${system?.hasFilmGrainNode ? "" : "off"}`}>
                      {system?.hasFilmGrainNode ? system.filmGrainNodeType || "Grain OK" : "Indisponível"}
                    </span>
                  </div>

                  {!system?.hasFilmGrainNode && (
                    <div className="pp-warning">
                      Nenhum nó de Film Grain detectado no ComfyUI. Instale opcionalmente{" "}
                      <code>comfyui-propost</code> ou <code>ComfyUI_LayerStyle</code> no ComfyUI Manager.
                    </div>
                  )}

                  <label
                    className={`checkbox-row ${!system?.hasFilmGrainNode ? "disabled-label" : ""}`}
                  >
                    <input
                      type="checkbox"
                      disabled={!system?.hasFilmGrainNode}
                      checked={Boolean(system?.hasFilmGrainNode && filmGrain.enabled)}
                      onChange={(e) =>
                        setFilmGrain((prev) => ({ ...prev, enabled: e.target.checked }))
                      }
                    />
                    <span>Ativar Film Grain (Acabamento Analógico)</span>
                  </label>

                  {system?.hasFilmGrainNode && filmGrain.enabled && (
                    <div className="pp-subbox">
                      <div className="field">
                        <div className="pm-field-head">
                          <label>Intensidade do Grão</label>
                          <span className="pm-val">{filmGrain.intensity.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={0.5}
                          step={0.01}
                          value={filmGrain.intensity}
                          onChange={(e) =>
                            setFilmGrain((prev) => ({
                              ...prev,
                              intensity: Number(e.target.value)
                            }))
                          }
                        />
                      </div>
                      <div className="field">
                        <div className="pm-field-head">
                          <label>Escala do Grão</label>
                          <span className="pm-val">{(filmGrain.size ?? 1.0).toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={2.5}
                          step={0.1}
                          value={filmGrain.size ?? 1.0}
                          onChange={(e) =>
                            setFilmGrain((prev) => ({
                              ...prev,
                              size: Number(e.target.value)
                            }))
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {showSection("upscale") && (
                <div className="section-card">
                  <div className="section-header">
                    <span className="section-title">{t("inspector.upscale.title")}</span>
                    <span className={`pp-node-pill ${system?.upscaleAvailable ? "" : "off"}`}>
                      {system?.upscaleAvailable ? `${system.upscalers.length} upscalers` : t("common.unavailable")}
                    </span>
                  </div>

                  <label className={`checkbox-row ${!system?.upscaleAvailable ? "disabled-label" : ""}`}>
                    <input
                      type="checkbox"
                      disabled={!system?.upscaleAvailable}
                      checked={Boolean(system?.upscaleAvailable && hiresFix.enabled)}
                      onChange={(e) =>
                        setHiresFix((prev) => ({
                          ...prev,
                          enabled: e.target.checked,
                          upscaler:
                            prev.upscaler ||
                            selectedStyle?.defaultUpscaler ||
                            system?.upscalers?.[0] ||
                            ""
                        }))
                      }
                    />
                    <span>{t("inspector.upscale.enable")}</span>
                  </label>

                  {system?.upscaleAvailable && hiresFix.enabled && (
                    <div className="pp-subbox">
                      <div className="field">
                        <div className="pm-field-head">
                          <label>Modelo Upscaler</label>
                          <span className="upscaler-quick-hint">
                            {spriteCutout.enabled ? "Sprite PNG ativo" : selectedStyle?.name?.split("—")[0]?.trim() || "Estilo atual"}
                          </span>
                        </div>
                        <select
                          className="upscaler-rich-select"
                          value={hiresFix.upscaler}
                          onChange={(e) =>
                            setHiresFix((prev) => ({ ...prev, upscaler: e.target.value }))
                          }
                        >
                          {orderedUpscalers.map((u) => {
                            const info = upscalersCatalogMap.get(u.toLowerCase());
                            const labelText = info ? `[${info.label}] ${u}` : u;
                            return (
                              <option key={u} value={u}>
                                {labelText}
                              </option>
                            );
                          })}
                          {hiresFix.upscaler && !orderedUpscalers.includes(hiresFix.upscaler) && (
                            <option value={hiresFix.upscaler}>
                              ⚠ {hiresFix.upscaler} (ausente — fallback automático)
                            </option>
                          )}
                        </select>

                        <div className="upscaler-quick-bar">
                          <button
                            type="button"
                            className={`chip ${
                              hiresFix.upscaler === resolveQuickUpscaler("auto") ? "active-chip" : ""
                            }`}
                            onClick={() => handleApplyQuickUpscaler("auto")}
                            title="Escolhe automaticamente o melhor upscaler para o estilo atual (ou RealESRGAN Anime 6B se Modo Sprite PNG estiver ativo)."
                          >
                            Auto (Estilo Atual)
                          </button>
                          <button
                            type="button"
                            className={`chip ${
                              hiresFix.upscaler === resolveQuickUpscaler("max_quality") ? "active-chip" : ""
                            }`}
                            onClick={() => handleApplyQuickUpscaler("max_quality")}
                            title="Seleciona o modelo DAT2 de máxima qualidade para o estilo atual."
                          >
                            Máxima Qualidade
                          </button>
                          <button
                            type="button"
                            className={`chip ${
                              hiresFix.upscaler === resolveQuickUpscaler("fast_2x") ? "active-chip" : ""
                            }`}
                            onClick={() => handleApplyQuickUpscaler("fast_2x")}
                            title="Seleciona 2xNomosUni_span_multijpg.safetensors (2x SPAN ultra-rápido)."
                          >
                            2x Rápido
                          </button>
                        </div>

                        {activeUpscalerInfo && (
                          <div className="upscaler-info-card">
                            <div className="upscaler-info-badges">
                              <span className="upscaler-badge scale">{activeUpscalerInfo.scale}</span>
                              <span className="upscaler-badge arch">{activeUpscalerInfo.architecture}</span>
                              <span className={`upscaler-badge speed-${activeUpscalerInfo.speedTier}`}>
                                {activeUpscalerInfo.speedTier === "ultra_fast"
                                  ? "Ultra Rápido"
                                  : activeUpscalerInfo.speedTier === "fast"
                                    ? "Rápido"
                                    : "Máx. Qualidade"}
                              </span>
                            </div>
                            <div className="upscaler-info-line">
                              <strong>Melhor para:</strong> {activeUpscalerInfo.bestFor}
                            </div>
                            <div className="upscaler-info-line engines">
                              <strong>Motores ideais:</strong>{" "}
                              {activeUpscalerInfo.recommendedEngines.join(", ")}
                            </div>
                            <div className="upscaler-info-line vram">
                              <strong>Dica RTX 3060:</strong> {activeUpscalerInfo.vramTip}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="field">
                        <div className="pm-field-head">
                          <label>Fator (Upscale By)</label>
                          <span className="pm-val">{hiresFix.upscaleBy.toFixed(2)}x</span>
                        </div>
                        <input
                          type="range"
                          min={1.2}
                          max={2.0}
                          step={0.05}
                          value={hiresFix.upscaleBy}
                          onChange={(e) =>
                            setHiresFix((prev) => ({ ...prev, upscaleBy: Number(e.target.value) }))
                          }
                        />
                      </div>

                      <div className="row-2">
                        <div className="field">
                          <div className="pm-field-head">
                            <label>Steps</label>
                            <span className="pm-val">{hiresFix.steps}</span>
                          </div>
                          <input
                            type="range"
                            min={8}
                            max={40}
                            step={1}
                            value={hiresFix.steps}
                            onChange={(e) =>
                              setHiresFix((prev) => ({ ...prev, steps: Number(e.target.value) }))
                            }
                          />
                        </div>

                        <div className="field">
                          <div className="pm-field-head">
                            <label>Denoise</label>
                            <span className="pm-val">{hiresFix.denoise.toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min={0.1}
                            max={0.6}
                            step={0.05}
                            value={hiresFix.denoise}
                            onChange={(e) =>
                              setHiresFix((prev) => ({ ...prev, denoise: Number(e.target.value) }))
                            }
                          />
                        </div>
                      </div>

                      <label
                        className={`checkbox-row ${!system?.colorMatchAvailable ? "disabled-label" : ""}`}
                      >
                        <input
                          type="checkbox"
                          disabled={!system?.colorMatchAvailable}
                          checked={Boolean(system?.colorMatchAvailable && hiresFix.colorMatchEnabled)}
                          onChange={(e) =>
                            setHiresFix((prev) => ({
                              ...prev,
                              colorMatchEnabled: e.target.checked
                            }))
                          }
                        />
                        <span>ColorMatch (Preserva Pele/Cores)</span>
                      </label>

                      {system?.colorMatchAvailable && hiresFix.colorMatchEnabled && (
                        <div className="field">
                          <div className="pm-field-head">
                            <label>Força ColorMatch</label>
                            <span className="pm-val">{hiresFix.colorMatchStrength.toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={hiresFix.colorMatchStrength}
                            onChange={(e) =>
                              setHiresFix((prev) => ({
                                ...prev,
                                colorMatchStrength: Number(e.target.value)
                              }))
                            }
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
            )}

            {showSection("detailers") && (
                <DetailerSuitePanel
                  detailer={detailer}
                  onChangeDetailer={setDetailer}
                  detailerAvailable={Boolean(system?.detailerAvailable)}
                  samAvailable={Boolean(system?.samAvailable)}
                  sams={system?.sams ?? []}
                  samDeviceModes={system?.samDeviceModes ?? ["AUTO", "Prefer GPU", "CPU"]}
                  samsCatalog={library?.samsCatalog ?? []}
                  samModelName={samModelName}
                  onChangeSamModelName={setSamModelName}
                  samDeviceMode={samDeviceMode}
                  onChangeSamDeviceMode={setSamDeviceMode}
                  detectors={system?.detectors ?? []}
                  detectorsCatalog={library?.detectorsCatalog ?? []}
                  selectedStyle={selectedStyle}
                  activeFamily={activeFamily}
                  checkpoints={system?.checkpoints ?? []}
                  hasDmd2Lora={Boolean(system?.hasDmd2Lora)}
                  dmd2LoraName={system?.dmd2LoraName}
                  crossEngine={crossEngineDetailer}
                  onChangeCrossEngine={setCrossEngineDetailer}
                  tagStatus={tagStatus}
                  replaceUnderscore={replaceUnderscore}
                  onToggleReplaceUnderscore={toggleReplaceUnderscore}
                  onRequestImportTags={() => void handleImportTagCsvs()}
                />
            )}

            {showSection("refs") && (
              <ReferenceControlPanel
                workMode={workMode}
                activeFamily={activeFamily}
                isAnimaMode={isUnetEngine}
                recommendedIpAdapter={selectedStyle?.recommendedIpAdapter}
                ipAdapter={ipAdapter}
                onChangeIpAdapter={setIpAdapter}
                ipAdapterAvailable={Boolean(system?.ipAdapterAvailable)}
                ipAdapters={system?.ipAdapters ?? []}
                clipVisions={system?.clipVisions ?? []}
                ipAdapterWeightTypes={
                  system?.ipAdapterWeightTypes ?? [
                    "linear",
                    "ease in",
                    "ease out",
                    "ease in-out",
                    "reverse in-out",
                    "weak input",
                    "weak output",
                    "weak middle",
                    "strong middle",
                    "style transfer",
                    "composition",
                    "strong style transfer"
                  ]
                }
                ipAdapterCatalog={library?.ipAdapterCatalog ?? []}
                characterFaceRef={selectedCharacter?.faceRefImage}
                characterName={selectedCharacter?.name}
                stageFaceRefCount={stageFaceRefCount}
                controlNet={controlNet}
                onChangeControlNet={setControlNet}
                controlNetAvailable={Boolean(system?.controlNetAvailable)}
                controlNets={system?.controlNets ?? []}
                modelPatches={system?.modelPatches ?? []}
                hasZImageFunControlnet={Boolean(system?.hasZImageFunControlnet)}
                hasAnimaLLLiteApply={Boolean(system?.hasAnimaLLLiteApply)}
                controlNetCatalog={library?.controlNetCatalog ?? []}
                modelPatchesCatalog={library?.modelPatchesCatalog ?? []}
                controlNetPreprocessors={system?.controlNetPreprocessors ?? []}
                unionControlNetAvailable={Boolean(system?.unionControlNetAvailable)}
                unionControlNetTypes={
                  system?.unionControlNetTypes ?? [
                    "auto",
                    "openpose",
                    "depth",
                    "hed/pidi/scribble/ted",
                    "canny/lineart/anime_lineart/mlsd",
                    "normal",
                    "segment",
                    "tile",
                    "repaint"
                  ]
                }
                adetailerActive={activeDetailerCount > 0}
              />
            )}

            {showSection("raw") && (
              <>
                <div className="section-card">
                  <span className="section-title">{t("inspector.raw.title")}</span>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={manualPromptOverride}
                      onChange={(e) => {
                        const next = e.target.checked;
                        if (next) {
                          setRawPositive(compiled.positive);
                          setRawNegative(compiled.negative);
                        }
                        setManualPromptOverride(next);
                      }}
                    />
                    <span>{t("inspector.raw.manualPrompt")}</span>
                  </label>

                  <div className="field">
                    <div className="prompt-field-header">
                      <label>{t("inspector.raw.positive")}</label>
                      {manualPromptOverride && (
                        <QuickTranslateBar
                          compact
                          value={rawPositive}
                          onChange={setRawPositive}
                          provider={translatorProvider}
                          onChangeProvider={setTranslatorProvider}
                          targetFamily={activeFamily}
                        />
                      )}
                    </div>
                    <TagPromptInput
                      multiline
                      className="mono"
                      style={{ minHeight: 110 }}
                      value={effectivePositive}
                      readOnly={!manualPromptOverride}
                      onChange={setRawPositive}
                      tagStatus={tagStatus}
                      replaceUnderscore={replaceUnderscore}
                      onToggleReplaceUnderscore={toggleReplaceUnderscore}
                      onRequestImportTags={() => void handleImportTagCsvs()}
                    />
                  </div>

                  <div className="field">
                    <div className="prompt-field-header">
                      <label>{t("inspector.raw.negative")}</label>
                      {manualPromptOverride && (
                        <QuickTranslateBar
                          compact
                          value={rawNegative}
                          onChange={setRawNegative}
                          provider={translatorProvider}
                          onChangeProvider={setTranslatorProvider}
                          targetFamily={activeFamily}
                        />
                      )}
                    </div>
                    <TagPromptInput
                      multiline
                      className="mono"
                      style={{ minHeight: 80 }}
                      value={effectiveNegative}
                      readOnly={!manualPromptOverride}
                      onChange={setRawNegative}
                      tagStatus={tagStatus}
                      replaceUnderscore={replaceUnderscore}
                      onToggleReplaceUnderscore={toggleReplaceUnderscore}
                      onRequestImportTags={() => void handleImportTagCsvs()}
                    />
                  </div>
                </div>

                <div className="section-card">
                  <div className="section-header">
                    <span className="section-title">{t("inspector.raw.jsonLabel")}</span>
                    <button className="small primary" onClick={handlePreviewWorkflow}>
                      {t("inspector.raw.previewBtn")}
                    </button>
                  </div>

                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={useRawWorkflow}
                      onChange={(e) => setUseRawWorkflow(e.target.checked)}
                    />
                    <span>{t("inspector.raw.useRawWorkflow")}</span>
                  </label>

                  <textarea
                    className="mono"
                    style={{ minHeight: 220 }}
                    value={rawWorkflowJson}
                    onChange={(e) => setRawWorkflowJson(e.target.value)}
                    placeholder="Clique em 'Carregar JSON Atual' para inspecionar ou editar qualquer nó antes de gerar..."
                  />
                </div>
              </>
            )}
              </div>
            </aside>
          </>
        )}
      </main>
      </div>

      <StatusBar
        system={system}
        bridgeStatus={bridgeStatus}
        activeBridgeJobsCount={activeBridgeJobsCount}
        offlineMode={Boolean(config?.offlineMode)}
        pipelineLoad={pipelineLoad}
        onRefreshComfy={handleRefreshComfy}
        onOpenProjects={() => setActiveSection("projects")}
        onRestartBridge={handleRestartBridge}
        onFreeMemory={handleFreeMemory}
        onToggleOffline={handleToggleOffline}
      />

      {entityModal && (
        <EntityModal
          kind={entityModal.kind}
          initial={entityModal.initial}
          availableLoras={system?.loras ?? []}
          onClose={() => setEntityModal(null)}
          onSave={handleSaveEntity}
        />
      )}

      {portraitModal && (
        <PortraitCreatorModal
          initialCharacter={portraitModal.initial}
          availableLoras={system?.loras ?? []}
          onClose={() => setPortraitModal(null)}
          onSaveCharacter={async (char: CharacterProfile) => {
            await handleSaveEntity("characters", char);
          }}
          onSaveOutfit={async (outfit: OutfitProfile) => {
            await handleSaveEntity("outfits", outfit);
          }}
          onApplySceneDirectives={(directives: string) => {
            setPoseAndExpression(directives);
          }}
        />
      )}

      {showCharacterFinder && (
        <CharacterFinderModal
          offlineMode={config?.offlineMode ?? true}
          tagStatus={tagStatus}
          replaceUnderscore={replaceUnderscore}
          onClose={() => setShowCharacterFinder(false)}
          onRequestImportTags={handleImportTagCsvs}
          onSaveCharacterAndOutfit={async (char, outfit) => {
            let latestLib = await window.studioAPI.saveEntity("characters", char);
            setCharacterId(char.id);
            if (outfit) {
              latestLib = await window.studioAPI.saveEntity("outfits", outfit);
              setOutfitId(outfit.id);
            }
            setLibrary(latestLib);
            showTempNotice(
              outfit
                ? `Personagem "${char.name}" e roupa "${outfit.name}" salvos e selecionados!`
                : `Personagem "${char.name}" salvo e selecionado!`,
              3500
            );
          }}
          onApplyToSceneOnly={(payload) => {
            const useNatural = selectedStyle?.promptMode === "natural";
            const parts = useNatural
              ? [payload.bodyNatural, payload.faceNatural, payload.hairNatural, payload.outfitNatural]
              : [payload.bodyTags, payload.faceTags, payload.hairTags, payload.outfitTags];
            const joined = parts.map((p) => p.trim()).filter(Boolean).join(useNatural ? ". " : ", ");

            setCharacterId("");
            setOutfitId("");
            setExtraPositive(joined);
            if (payload.fixedNegative) {
              setExtraNegative((prev) => {
                const clean = prev.trim();
                if (!clean) return payload.fixedNegative;
                return `${clean}, ${payload.fixedNegative}`;
              });
            }
            showTempNotice(`"${payload.displayName}" aplicado só nesta cena (sem salvar ficha).`, 3500);
          }}
        />
      )}

      {showImageReader && (
        <ImageReaderModal
          comfyConnected={Boolean(system?.connected)}
          system={system}
          replaceUnderscore={replaceUnderscore}
          initialRefPath={imageReaderInitialRef}
          onClose={() => {
            setShowImageReader(false);
            setImageReaderInitialRef(null);
          }}
          onMemoryFreed={handleRefreshComfy}
          onSaveCharacter={async (char) => {
            const updatedLib = await window.studioAPI.saveEntity("characters", char);
            setLibrary(updatedLib);
            setCharacterId(char.id);
            showTempNotice(
              `Personagem "${char.name}" salvo (Corpo + Rosto + Cabelo) e selecionado!`,
              3500
            );
          }}
          onSaveOutfit={async (outfit) => {
            const updatedLib = await window.studioAPI.saveEntity("outfits", outfit);
            setLibrary(updatedLib);
            setOutfitId(outfit.id);
            showTempNotice(`Roupa "${outfit.name}" salva separadamente e selecionada!`, 3500);
          }}
          onApplyAllToScene={(payload) => {
            const useNatural = selectedStyle?.promptMode === "natural";
            const charAndOutfitParts = useNatural
              ? [payload.bodyNatural, payload.faceNatural, payload.hairNatural, payload.outfitNatural]
              : [payload.bodyTags, payload.faceTags, payload.hairTags, payload.outfitTags];
            const sceneText = useNatural
              ? payload.sceneNatural || payload.sceneTags
              : payload.sceneTags;

            setCharacterId("");
            setOutfitId("");
            setSceneId("");
            setPoseAndExpression(sceneText.trim());
            setExtraPositive(
              charAndOutfitParts
                .map((p) => p.trim())
                .filter(Boolean)
                .join(useNatural ? ". " : ", ")
            );
            showTempNotice(
              `Todos os blocos de "${payload.characterName}" aplicados na cena atual!`,
              3500
            );
          }}
        />
      )}

      {showPromptConverter && (
        <PromptConverterModal
          config={config}
          activeFamily={activeFamily}
          promptMode={selectedStyle?.promptMode ?? "tags"}
          onClose={() => setShowPromptConverter(false)}
          onSaveEndpoint={async (endpoint) => {
            if (!config) return;
            const saved = await window.studioAPI.saveConfig({
              ...config,
              localLlm: {
                endpoint,
                model: config.localLlm?.model ?? "",
                temperature: config.localLlm?.temperature ?? 0.3
              }
            });
            setConfig(saved);
          }}
          onApplyToScene={({ pose, extraPositive: pos, extraNegative: neg }) => {
            if (pose) setPoseAndExpression(pose);
            if (pos) setExtraPositive(pos);
            if (neg) setExtraNegative(neg);
            setManualPromptOverride(false);
            showTempNotice("Conversão PT-BR aplicada em Pose + Prompt Extra da cena!", 3500);
          }}
          onApplyAsRaw={({ positive: pos, negative: neg }) => {
            setRawPositive(pos);
            if (neg) setRawNegative(neg);
            setManualPromptOverride(true);
            focusInspectorSection("raw");
            showTempNotice("Conversão PT-BR aplicada como Prompt Raw (Override)!", 3500);
          }}
          onCreateCharacterAndOutfit={async (char, outfit) => {
            let latestLib = await window.studioAPI.saveEntity("characters", char);
            setCharacterId(char.id);
            if (outfit) {
              latestLib = await window.studioAPI.saveEntity("outfits", outfit);
              setOutfitId(outfit.id);
            }
            setLibrary(latestLib);
            showTempNotice(
              outfit
                ? `Ficha "${char.name}" e roupa "${outfit.name}" criadas em runtime/data/!`
                : `Ficha "${char.name}" criada em runtime/data/!`,
              3500
            );
          }}
        />
      )}

      {showGalleryModal && (
        <GalleryModal
          onClose={() => setShowGalleryModal(false)}
          onRestoreEntry={handleRestoreFromGallery}
          onSendToImg2Img={async (entry) => {
            if (!entry.previewUrl) return;
            await handleSendImageToImg2Img({
              filename: entry.filename,
              subfolder: entry.subfolder,
              type: entry.type,
              url: entry.previewUrl,
              seed: entry.seed ?? -1,
              timestamp: entry.createdAt
            });
          }}
          onGalleryChanged={() => void refreshGalleryStrip()}
        />
      )}

      {showBackupModal && (
        <BackupModal
          onClose={() => setShowBackupModal(false)}
          onRestored={(lib, cfg) => {
            setLibrary(lib);
            setConfig(cfg);
            void refreshGalleryStrip();
            showTempNotice("Backup restaurado e fichas recarregadas!", 4000);
          }}
        />
      )}

      {showNetworkModal && config && (
        <NetworkModal
          config={config}
          onClose={() => setShowNetworkModal(false)}
          onSaveConfig={async (cfg) => {
            const saved = await window.studioAPI.saveConfig(cfg);
            setConfig(saved);
            if (saved.defaultTranslatorProvider) {
              setTranslatorProvider(saved.defaultTranslatorProvider);
            }
            await handleRefreshComfy();
          }}
        />
      )}
      {studioLightboxIndex !== null && (gallery.length > 0 || activeImage) && (
        <ImageLightboxModal
          items={(gallery.length > 0 ? gallery : activeImage ? [activeImage] : []).map(
            (img): LightboxImageItem => ({
              url: img.url,
              filename: img.filename,
              title: img.filename,
              seed: img.seed,
              engine: selectedStyle?.family?.toUpperCase(),
              width,
              height,
              prompt: effectivePositive,
              isSprite: activeSpriteOn
            })
          )}
          initialIndex={studioLightboxIndex}
          onClose={() => setStudioLightboxIndex(null)}
          onNotify={(msg) => showTempNotice(msg, 3500)}
          onError={(msg) => setErrorMsg(msg)}
        />
      )}

      {showCommandPalette && (
        <CommandPaletteModal
          items={commandPaletteItems}
          onClose={() => setShowCommandPalette(false)}
        />
      )}

      {studioContextMenu && (
        <ImageContextMenu
          x={studioContextMenu.x}
          y={studioContextMenu.y}
          context="studio"
          imageUrl={studioContextMenu.img.url}
          filename={studioContextMenu.img.filename}
          prompt={effectivePositive}
          seed={studioContextMenu.img.seed}
          onClose={() => setStudioContextMenu(null)}
          onViewFullscreen={() => setStudioLightboxIndex(studioContextMenu.index)}
          onSendToImg2Img={() => handleSendImageToImg2Img(studioContextMenu.img)}
          onNotify={(msg) => showTempNotice(msg, 3500)}
          onError={(msg) => setErrorMsg(msg)}
        />
      )}
    </div>
  );
};
