import * as crypto from "crypto";
import WebSocket from "ws";
import {
  ComfySystemInfo,
  DetailerPassKey,
  GeneratedImageInfo,
  GenerationProgressEvent,
  GenerationRequest,
  IpAdapterCatalogItem,
  PortraitCatalog,
  PortraitFieldSpec,
  Wd14Info,
  WorkflowMap
} from "../shared/types";
import { NetworkGuard } from "./networkGuard";

const PORTRAIT_MASTER_NODES = [
  "PortraitMasterBaseCharacter",
  "PortraitMasterSkinDetails",
  "PortraitMasterStylePose",
  "PortraitMasterMakeup"
];

const IGNORED_PM_KEYS = new Set(["active", "load_preset", "save_preset_as", "save_preset"]);

const RMBG_CANDIDATES = [
  "LayerMask: RmBgUltra V2",
  "LayerMask: RemBgUltra",
  "easy imageRemBg"
] as const;

const FILM_GRAIN_CANDIDATES = [
  "ProPostFilmGrain",
  "LayerFilter: AddGrain",
  "Image Film Grain",
  "FilmGrain"
] as const;

const LUT_CANDIDATES = [
  { classType: "ProPostApplyLUT", inputKey: "lut_name" },
  { classType: "LayerColor: LUT Apply", inputKey: "LUT" },
  { classType: "ImageApplyLUT+", inputKey: "lut_file" }
] as const;

function normalizeLegacySamModel(rawName?: string): string {
  const clean = (rawName ?? "").trim();
  if (!clean) return "";
  const lower = clean.toLowerCase();
  if (lower === "sam_hq_vit_h.pth") return "sam_vit_h_4b8939.pth";
  if (lower === "sam_hq_vit_l.pth") return "sam_vit_l_0b3195.pth";
  if (lower === "sam_hq_vit_b.pth") return "sam_vit_b_01ec64.pth";
  return clean;
}

const CONTROLNET_PREPROCESSOR_CANDIDATES = [
  "DWPreprocessor",
  "OpenposePreprocessor",
  "CannyEdgePreprocessor",
  "DepthAnythingV2Preprocessor",
  "DepthAnythingPreprocessor",
  "LineArtPreprocessor",
  "AnimeLineArtPreprocessor"
] as const;

const DEFAULT_IPADAPTER_WEIGHT_TYPES = [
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
];

const DEFAULT_UNION_CONTROLNET_TYPES = [
  "auto",
  "openpose",
  "depth",
  "hed/pidi/scribble/ted",
  "canny/lineart/anime_lineart/mlsd",
  "normal",
  "segment",
  "tile",
  "repaint"
];

type NodeLink = [string, number];

function isNodeLink(val: unknown): val is NodeLink {
  return Array.isArray(val) && val.length === 2 && typeof val[0] === "string" && typeof val[1] === "number";
}

function clampNum(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function extractComboOptions(spec: unknown): string[] {
  if (!Array.isArray(spec)) return [];
  if (Array.isArray(spec[0])) {
    return spec[0].map((v) => String(v));
  }
  if (spec[0] === "COMBO" && spec[1] && typeof spec[1] === "object" && Array.isArray((spec[1] as any).options)) {
    return (spec[1] as any).options.map((v: unknown) => String(v));
  }
  return [];
}

function resolveFilenamePlaceholder(rawPath: string, uploadedMap?: Record<string, string>): string {
  const trimmed = rawPath.trim();
  if (uploadedMap && uploadedMap[trimmed]) {
    return uploadedMap[trimmed];
  }
  const parts = trimmed.split(/[\\/]/);
  return parts[parts.length - 1] || trimmed;
}

export class ComfyBridge {
  private baseUrl: string;
  private guard: NetworkGuard;
  private detectedRmbgNode: string | null = "LayerMask: RmBgUltra V2";
  private detectedRmbgDetailMethods: string[] = [
    "VITMatte",
    "VITMatte(local)",
    "vitmatte-base-composition-1k",
    "PyMatting",
    "GuidedFilter"
  ];
  private detectedRmbgReturnsImage = true;
  private detectedIpAdapterHasAttnMask = true;
  private detectedIpAdapterWeightTypes: string[] = [...DEFAULT_IPADAPTER_WEIGHT_TYPES];
  private detectedUnionControlNetAvailable = true;
  private detectedUnionControlNetTypes: string[] = [...DEFAULT_UNION_CONTROLNET_TYPES];
  private detectedSamAvailable = true;
  private detectedSamModel = "sam_vit_b_01ec64.pth";
  private detectedSamModels: string[] = [];
  private detectedSamDeviceModes: string[] = ["AUTO", "Prefer GPU", "CPU"];
  private detectedHasComfyRmbg = false;
  private detectedRmbgModels: string[] = [];
  private detectedBirefnetModels: string[] = [];
  private detectedUpscaleAvailable = true;
  private detectedColorMatchAvailable = true;
  private cachedLoras: string[] = [];
  private cachedLorasLoaded = false;
  private cachedDetectors: string[] = [];
  private cachedDetectorsLoaded = false;
  private cachedUpscalers: string[] = [];
  private cachedUpscalersLoaded = false;
  private cachedUnets: string[] = [];
  private cachedCheckpoints: string[] = [];
  private cachedGgufUnets: string[] = [];
  private cachedGgufClips: string[] = [];
  private detectedGgufAvailable = false;
  private detectedFilmGrainNode: string | null = null;
  private detectedLutNodeType: string | null = null;
  private detectedLuts: string[] = [];
  private detectedDmd2Lora: string | null = null;
  private cachedClipVisions: string[] = [];
  private cachedControlNets: string[] = [];
  private cachedModelPatches: string[] = [];
  private detectedHasZImageFunControlnet = false;
  private detectedHasAnimaLLLiteApply = false;
  private ipAdapterCatalog: IpAdapterCatalogItem[] = [];
  private lastSkippedLoras: string[] = [];
  private lastBuildWarnings: string[] = [];

  constructor(baseUrl: string, guard: NetworkGuard) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.guard = guard;
  }

  public setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\/+$/, "");
  }

  public setIpAdapterCatalog(catalog: IpAdapterCatalogItem[]): void {
    this.ipAdapterCatalog = Array.isArray(catalog) ? catalog : [];
  }

  private async fetchObjectInfoNode(classType: string): Promise<any | null> {
    try {
      const res = await this.guard.guardedFetch(
        `${this.baseUrl}/object_info/${encodeURIComponent(classType)}`
      );
      if (!res.ok) return null;
      const json = (await res.json()) as any;
      return json?.[classType] ?? null;
    } catch {
      return null;
    }
  }

  private async fetchEmbeddingsList(): Promise<string[]> {
    try {
      const res = await this.guard.guardedFetch(`${this.baseUrl}/embeddings`);
      if (!res.ok) return [];
      const json = (await res.json()) as unknown;
      if (!Array.isArray(json)) return [];
      return json.map((item) => String(item).trim()).filter(Boolean);
    } catch {
      return [];
    }
  }

  public async getSystemInfo(): Promise<ComfySystemInfo> {
    try {
      const statsRes = await this.guard.guardedFetch(`${this.baseUrl}/system_stats`);
      if (!statsRes.ok) throw new Error(`HTTP ${statsRes.status}`);
      const stats = (await statsRes.json()) as any;

      const [
        ckptNode,
        unetNode,
        clipLoaderNode,
        ggufUnetNode,
        ggufClipNode,
        vaeNode,
        upscaleLoaderNode,
        ultimateUpscaleNode,
        colorMatchNode,
        samLoaderNode,
        inpaintCropNode,
        inpaintStitchNode,
        inpaintCondNode,
        florenceLoaderNode,
        florenceRunNode,
        joyLoaderNode,
        joyRunNode,
        samplerNode,
        loraNode,
        detectorNode,
        faceDetailerNode,
        ipaLoaderNode,
        clipVisionNode,
        ipaAdvNode,
        cnLoaderNode,
        cnApplyNode,
        unionCnNode,
        modelPatchLoaderNode,
        zImageFunCnNode,
        animaLLLiteNode,
        comfyRmbgNode,
        birefnetRmbgNode,
        embeddingsList,
        ...extraNodes
      ] = await Promise.all([
        this.fetchObjectInfoNode("CheckpointLoaderSimple"),
        this.fetchObjectInfoNode("UNETLoader"),
        this.fetchObjectInfoNode("CLIPLoader"),
        this.fetchObjectInfoNode("UnetLoaderGGUF"),
        this.fetchObjectInfoNode("CLIPLoaderGGUF"),
        this.fetchObjectInfoNode("VAELoader"),
        this.fetchObjectInfoNode("UpscaleModelLoader"),
        this.fetchObjectInfoNode("UltimateSDUpscale"),
        this.fetchObjectInfoNode("ColorMatch"),
        this.fetchObjectInfoNode("SAMLoader"),
        this.fetchObjectInfoNode("InpaintCropImproved"),
        this.fetchObjectInfoNode("InpaintStitchImproved"),
        this.fetchObjectInfoNode("InpaintModelConditioning"),
        this.fetchObjectInfoNode("DownloadAndLoadFlorence2Model"),
        this.fetchObjectInfoNode("Florence2Run"),
        this.fetchObjectInfoNode("LayerUtility: LoadJoyCaptionBeta1Model"),
        this.fetchObjectInfoNode("LayerUtility: JoyCaptionBeta1"),
        this.fetchObjectInfoNode("KSampler"),
        this.fetchObjectInfoNode("LoraLoader"),
        this.fetchObjectInfoNode("UltralyticsDetectorProvider"),
        this.fetchObjectInfoNode("FaceDetailer"),
        this.fetchObjectInfoNode("IPAdapterModelLoader"),
        this.fetchObjectInfoNode("CLIPVisionLoader"),
        this.fetchObjectInfoNode("IPAdapterAdvanced"),
        this.fetchObjectInfoNode("ControlNetLoader"),
        this.fetchObjectInfoNode("ControlNetApplyAdvanced"),
        this.fetchObjectInfoNode("SetUnionControlNetType"),
        this.fetchObjectInfoNode("ModelPatchLoader"),
        this.fetchObjectInfoNode("ZImageFunControlnet"),
        this.fetchObjectInfoNode("AnimaLLLiteApply"),
        this.fetchObjectInfoNode("RMBG"),
        this.fetchObjectInfoNode("BiRefNetRMBG"),
        this.fetchEmbeddingsList(),
        ...RMBG_CANDIDATES.map((name) => this.fetchObjectInfoNode(name)),
        ...CONTROLNET_PREPROCESSOR_CANDIDATES.map((name) => this.fetchObjectInfoNode(name)),
        ...FILM_GRAIN_CANDIDATES.map((name) => this.fetchObjectInfoNode(name)),
        ...LUT_CANDIDATES.map((cand) => this.fetchObjectInfoNode(cand.classType))
      ]);

      const rmbgNodes = extraNodes.slice(0, RMBG_CANDIDATES.length);
      const preprocessorNodes = extraNodes.slice(
        RMBG_CANDIDATES.length,
        RMBG_CANDIDATES.length + CONTROLNET_PREPROCESSOR_CANDIDATES.length
      );
      const filmGrainStart = RMBG_CANDIDATES.length + CONTROLNET_PREPROCESSOR_CANDIDATES.length;
      const filmGrainNodes = extraNodes.slice(
        filmGrainStart,
        filmGrainStart + FILM_GRAIN_CANDIDATES.length
      );
      const lutNodes = extraNodes.slice(filmGrainStart + FILM_GRAIN_CANDIDATES.length);

      const checkpoints = extractComboOptions(ckptNode?.input?.required?.ckpt_name);
      const unets = extractComboOptions(unetNode?.input?.required?.unet_name);
      const textEncoders = extractComboOptions(clipLoaderNode?.input?.required?.clip_name);
      const ggufUnets = extractComboOptions(ggufUnetNode?.input?.required?.unet_name);
      const ggufClips = extractComboOptions(ggufClipNode?.input?.required?.clip_name);
      const ggufAvailable = Boolean(ggufUnetNode && ggufClipNode);
      const vaes = extractComboOptions(vaeNode?.input?.required?.vae_name);
      if (ckptNode) this.cachedCheckpoints = checkpoints;
      if (unetNode) this.cachedUnets = unets;
      this.cachedGgufUnets = ggufUnets;
      this.cachedGgufClips = ggufClips;
      this.detectedGgufAvailable = ggufAvailable;

      let filmGrainNodeType: string | undefined;
      for (let i = 0; i < FILM_GRAIN_CANDIDATES.length; i++) {
        if (filmGrainNodes[i]) {
          filmGrainNodeType = FILM_GRAIN_CANDIDATES[i];
          break;
        }
      }
      const hasFilmGrainNode = Boolean(filmGrainNodeType);
      this.detectedFilmGrainNode = filmGrainNodeType ?? null;

      let lutNodeType: string | null = null;
      let luts: string[] = [];
      for (let i = 0; i < LUT_CANDIDATES.length; i++) {
        const cand = LUT_CANDIDATES[i];
        const def = lutNodes[i];
        if (!def) continue;
        const foundLuts = extractComboOptions(def?.input?.required?.[cand.inputKey]);
        if (lutNodeType === null || foundLuts.length > luts.length) {
          lutNodeType = cand.classType;
          luts = foundLuts;
        }
      }
      this.detectedLutNodeType = lutNodeType;
      this.detectedLuts = luts;
      const upscalers = extractComboOptions(upscaleLoaderNode?.input?.required?.model_name);
      if (upscaleLoaderNode) {
        this.cachedUpscalers = upscalers;
        this.cachedUpscalersLoaded = true;
      }
      const samModels = extractComboOptions(samLoaderNode?.input?.required?.model_name);
      const samDeviceModes = extractComboOptions(samLoaderNode?.input?.required?.device_mode);
      const samAvailable = Boolean(samLoaderNode && samModels.length > 0);
      const rmbgModels = extractComboOptions(comfyRmbgNode?.input?.required?.model).filter(
        (m) => !/rmbg[-_\s]?3/i.test(m)
      );
      const birefnetModels = extractComboOptions(birefnetRmbgNode?.input?.required?.model).filter(
        (m) => !/rmbg[-_\s]?3/i.test(m)
      );
      const hasComfyRmbg = Boolean(comfyRmbgNode && rmbgModels.length > 0);
      this.detectedHasComfyRmbg = hasComfyRmbg;
      this.detectedRmbgModels = rmbgModels;
      this.detectedBirefnetModels = birefnetModels;
      this.detectedSamModels = samModels;
      if (samDeviceModes.length > 0) {
        this.detectedSamDeviceModes = samDeviceModes;
      }
      const upscaleAvailable = Boolean(upscaleLoaderNode && ultimateUpscaleNode && upscalers.length > 0);
      const colorMatchAvailable = Boolean(colorMatchNode);
      const inpaintAvailable = Boolean(inpaintCropNode && inpaintStitchNode && inpaintCondNode);
      const florence2Models = extractComboOptions(florenceLoaderNode?.input?.required?.model);
      const florence2Tasks = extractComboOptions(florenceRunNode?.input?.required?.task);
      const florence2Available = Boolean(florenceLoaderNode && florenceRunNode && florence2Models.length > 0);
      const joyCaptionModels = extractComboOptions(joyLoaderNode?.input?.required?.model);
      const joyCaptionTypes = extractComboOptions(joyRunNode?.input?.required?.caption_type);
      const joyCaptionAvailable = Boolean(joyLoaderNode && joyRunNode && joyCaptionModels.length > 0);

      this.detectedSamAvailable = samAvailable;
      if (samModels.length > 0) {
        this.detectedSamModel = samModels.includes("sam_vit_b_01ec64.pth")
          ? "sam_vit_b_01ec64.pth"
          : samModels[0];
      }
      this.detectedUpscaleAvailable = upscaleAvailable;
      this.detectedColorMatchAvailable = colorMatchAvailable;
      const rawSamplers = extractComboOptions(samplerNode?.input?.required?.sampler_name);
      const samplers = rawSamplers.length > 0 ? rawSamplers : ["euler", "euler_ancestral", "dpmpp_2m_sde"];
      const rawSchedulers = extractComboOptions(samplerNode?.input?.required?.scheduler);
      const schedulers = rawSchedulers.length > 0 ? rawSchedulers : ["normal", "karras", "simple"];
      const loras = extractComboOptions(loraNode?.input?.required?.lora_name);
      if (loraNode) {
        this.cachedLoras = loras;
        this.cachedLorasLoaded = true;
      }
      const dmd2LoraName = loras.find((l) => /dmd2.*4step|dmd2_sdxl/i.test(l));
      const hasDmd2Lora = Boolean(dmd2LoraName);
      this.detectedDmd2Lora = dmd2LoraName ?? null;
      const detectors = extractComboOptions(detectorNode?.input?.required?.model_name);
      if (detectorNode) {
        this.cachedDetectors = detectors;
        this.cachedDetectorsLoaded = true;
      }
      const detailerAvailable = Boolean(faceDetailerNode && detectorNode && detectors.length > 0);

      const ipAdapters = extractComboOptions(ipaLoaderNode?.input?.required?.ipadapter_file);
      const clipVisions = extractComboOptions(clipVisionNode?.input?.required?.clip_name);
      const ipAdapterWeightTypes = extractComboOptions(ipaAdvNode?.input?.required?.weight_type);
      const ipAdapterHasAttnMask = Boolean(ipaAdvNode?.input?.optional?.attn_mask);
      const ipAdapterAvailable = Boolean(
        ipaLoaderNode && clipVisionNode && ipaAdvNode && ipAdapters.length > 0 && clipVisions.length > 0
      );

      const controlNets = extractComboOptions(cnLoaderNode?.input?.required?.control_net_name);
      const modelPatches = extractComboOptions(modelPatchLoaderNode?.input?.required?.name);
      const hasZImageFunControlnet = Boolean(modelPatchLoaderNode && zImageFunCnNode);
      const hasAnimaLLLiteApply = Boolean(modelPatchLoaderNode && animaLLLiteNode);
      const unionControlNetAvailable = Boolean(unionCnNode);
      const unionControlNetTypes = extractComboOptions(unionCnNode?.input?.required?.type);
      const controlNetPreprocessors: string[] = [];
      for (let i = 0; i < CONTROLNET_PREPROCESSOR_CANDIDATES.length; i++) {
        if (preprocessorNodes[i]) {
          controlNetPreprocessors.push(CONTROLNET_PREPROCESSOR_CANDIDATES[i]);
        }
      }
      const controlNetAvailable = Boolean(cnLoaderNode && cnApplyNode && controlNets.length > 0);

      this.cachedClipVisions = clipVisions;
      this.cachedControlNets = controlNets;
      this.cachedModelPatches = modelPatches;
      this.detectedHasZImageFunControlnet = hasZImageFunControlnet;
      this.detectedHasAnimaLLLiteApply = hasAnimaLLLiteApply;

      this.detectedIpAdapterHasAttnMask = ipAdapterHasAttnMask;
      if (ipAdapterWeightTypes.length > 0) {
        this.detectedIpAdapterWeightTypes = ipAdapterWeightTypes;
      }
      this.detectedUnionControlNetAvailable = unionControlNetAvailable;
      if (unionControlNetTypes.length > 0) {
        this.detectedUnionControlNetTypes = unionControlNetTypes;
      }

      let rmbgNode: string | undefined;
      let rmbgDetailMethods: string[] | undefined;
      let rmbgReturnsImage = true;

      for (let i = 0; i < RMBG_CANDIDATES.length; i++) {
        const candidateName = RMBG_CANDIDATES[i];
        const def = rmbgNodes[i];
        if (!def) continue;
        rmbgNode = candidateName;
        const outputs: string[] = Array.isArray(def?.output) ? def.output.map(String) : [];
        rmbgReturnsImage = outputs.includes("IMAGE");
        const methods = extractComboOptions(def?.input?.required?.detail_method);
        if (methods.length > 0) {
          rmbgDetailMethods = methods;
        }
        break;
      }

      this.detectedRmbgNode = rmbgNode ?? null;
      this.detectedRmbgReturnsImage = rmbgReturnsImage;
      if (rmbgDetailMethods && rmbgDetailMethods.length > 0) {
        this.detectedRmbgDetailMethods = rmbgDetailMethods;
      }

      const device = stats?.devices?.[0];
      const toGb = (bytes?: number) => (typeof bytes === "number" ? Number((bytes / 1024 ** 3).toFixed(2)) : undefined);

      return {
        connected: true,
        comfyVersion: stats?.system?.comfyui_version,
        gpuName: device?.name,
        vramFreeGb: toGb(device?.vram_free),
        vramTotalGb: toGb(device?.vram_total),
        ramFreeGb: toGb(stats?.system?.ram_free),
        ramTotalGb: toGb(stats?.system?.ram_total),
        checkpoints,
        unets,
        textEncoders,
        ggufAvailable,
        ggufUnets,
        ggufClips,
        hasFilmGrainNode,
        filmGrainNodeType,
        embeddings: embeddingsList,
        luts,
        lutNodeType,
        hasDmd2Lora,
        dmd2LoraName,
        vaes,
        upscalers,
        samplers,
        schedulers,
        loras,
        detectors,
        sams: samModels,
        samDeviceModes: samDeviceModes.length > 0 ? samDeviceModes : ["AUTO", "Prefer GPU", "CPU"],
        hasComfyRmbg,
        rmbgModels,
        birefnetModels,
        rmbgAvailable: Boolean(hasComfyRmbg || birefnetModels.length > 0 || rmbgNode),
        detailerAvailable,
        samAvailable,
        upscaleAvailable,
        colorMatchAvailable,
        inpaintAvailable,
        florence2Available,
        florence2Models,
        florence2Tasks,
        joyCaptionAvailable,
        joyCaptionModels,
        joyCaptionTypes,
        rmbgNode,
        rmbgDetailMethods,
        ipAdapters,
        clipVisions,
        controlNets,
        modelPatches,
        hasZImageFunControlnet,
        hasAnimaLLLiteApply,
        controlNetPreprocessors,
        ipAdapterAvailable,
        controlNetAvailable,
        ipAdapterWeightTypes:
          ipAdapterWeightTypes.length > 0 ? ipAdapterWeightTypes : [...DEFAULT_IPADAPTER_WEIGHT_TYPES],
        ipAdapterHasAttnMask,
        unionControlNetAvailable,
        unionControlNetTypes:
          unionControlNetTypes.length > 0 ? unionControlNetTypes : [...DEFAULT_UNION_CONTROLNET_TYPES]
      };
    } catch (err: any) {
      return {
        connected: false,
        checkpoints: [],
        unets: [],
        textEncoders: [],
        ggufAvailable: false,
        ggufUnets: [],
        ggufClips: [],
        hasFilmGrainNode: false,
        embeddings: [],
        luts: [],
        lutNodeType: null,
        hasDmd2Lora: false,
        vaes: [],
        upscalers: [],
        samplers: ["euler_ancestral", "dpmpp_2m_sde"],
        schedulers: ["normal", "karras"],
        loras: [],
        detectors: [],
        sams: [],
        samDeviceModes: ["AUTO", "Prefer GPU", "CPU"],
        hasComfyRmbg: false,
        rmbgModels: [],
        birefnetModels: [],
        rmbgAvailable: false,
        detailerAvailable: false,
        samAvailable: false,
        upscaleAvailable: false,
        colorMatchAvailable: false,
        inpaintAvailable: false,
        florence2Available: false,
        florence2Models: [],
        florence2Tasks: [],
        joyCaptionAvailable: false,
        joyCaptionModels: [],
        joyCaptionTypes: [],
        ipAdapters: [],
        clipVisions: [],
        controlNets: [],
        modelPatches: [],
        hasZImageFunControlnet: false,
        hasAnimaLLLiteApply: false,
        controlNetPreprocessors: [],
        ipAdapterAvailable: false,
        controlNetAvailable: false,
        error: err?.message ?? String(err)
      };
    }
  }

  public async fetchPortraitCatalog(): Promise<PortraitCatalog | null> {
    const fields: Record<string, PortraitFieldSpec> = {};
    let loadedAny = false;

    for (const nodeName of PORTRAIT_MASTER_NODES) {
      try {
        const res = await this.guard.guardedFetch(`${this.baseUrl}/object_info/${nodeName}`);
        if (!res.ok) continue;
        const json = (await res.json()) as any;
        const required = json?.[nodeName]?.input?.required;
        if (!required || typeof required !== "object") continue;

        loadedAny = true;
        for (const [key, def] of Object.entries(required) as Array<[string, any]>) {
          if (IGNORED_PM_KEYS.has(key) || !Array.isArray(def)) continue;
          const rawType = def[0];
          const meta = (def[1] && typeof def[1] === "object" ? def[1] : {}) as Record<string, any>;

          if (Array.isArray(rawType)) {
            const options = rawType.map((x) => String(x));
            fields[key] = {
              key,
              nodeName,
              kind: "select",
              options,
              defaultValue: meta.default !== undefined ? String(meta.default) : options[0] ?? "-"
            };
          } else if (rawType === "FLOAT" || rawType === "INT") {
            const defaultVal = typeof meta.default === "number" ? meta.default : key.endsWith("_weight") ? 1 : 0;
            fields[key] = {
              key,
              nodeName,
              kind: "float",
              min: typeof meta.min === "number" ? meta.min : 0,
              max: typeof meta.max === "number" ? meta.max : 2,
              step: typeof meta.step === "number" && meta.step > 0 ? meta.step : 0.05,
              defaultValue: defaultVal
            };
          } else if (rawType === "BOOLEAN") {
            fields[key] = {
              key,
              nodeName,
              kind: "boolean",
              defaultValue: Boolean(meta.default ?? false)
            };
          }
        }
      } catch (err) {
        console.warn(`[ComfyBridge] Falha ao consultar ${nodeName}:`, err);
      }
    }

    if (!loadedAny) return null;
    return {
      source: "comfyui",
      updatedAt: new Date().toISOString(),
      fields
    };
  }

  public async freeMemory(): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await this.guard.guardedFetch(`${this.baseUrl}/free`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unload_models: true, free_memory: true })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message ?? String(err) };
    }
  }

  public async getWd14Info(classType = "WD14Tagger|pysssss"): Promise<Wd14Info> {
    const fallbackModel = "wd-v1-4-moat-tagger-v2";
    try {
      const res = await this.guard.guardedFetch(
        `${this.baseUrl}/object_info/${encodeURIComponent(classType)}`
      );
      if (!res.ok) {
        return {
          available: false,
          classType,
          models: [fallbackModel],
          defaultModel: fallbackModel
        };
      }
      const json = (await res.json()) as any;
      const nodeDef = json?.[classType];
      const modelSpec = nodeDef?.input?.required?.model;
      const models: string[] = Array.isArray(modelSpec?.[0])
        ? modelSpec[0].map((m: unknown) => String(m))
        : [fallbackModel];
      const defaultModel =
        typeof modelSpec?.[1]?.default === "string"
          ? modelSpec[1].default
          : models[0] ?? fallbackModel;

      return {
        available: Boolean(nodeDef),
        classType,
        models: models.length > 0 ? models : [fallbackModel],
        defaultModel
      };
    } catch {
      return {
        available: false,
        classType,
        models: [fallbackModel],
        defaultModel: fallbackModel
      };
    }
  }

  public async uploadImage(
    fileBuffer: Buffer,
    filename: string,
    mimeType = "image/png"
  ): Promise<{ name: string; subfolder: string; type: string; url: string }> {
    const safeFilename = filename.replace(/[\\/:*?"<>|]/g, "_") || `upload_${Date.now()}.png`;
    const form = new FormData();
    const blob = new Blob([new Uint8Array(fileBuffer)], { type: mimeType });
    form.append("image", blob, safeFilename);
    form.append("type", "input");
    form.append("overwrite", "true");

    const res = await this.guard.guardedFetch(`${this.baseUrl}/upload/image`, {
      method: "POST",
      body: form
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Falha ao enviar imagem ao ComfyUI (HTTP ${res.status}): ${errText}`);
    }

    const json = (await res.json()) as { name?: string; subfolder?: string; type?: string };
    const name = json.name || safeFilename;
    const subfolder = json.subfolder ?? "";
    const type = json.type ?? "input";

    return {
      name,
      subfolder,
      type,
      url: this.makeImageUrl({ filename: name, subfolder, type })
    };
  }

  public async uploadMaskDataUrl(maskDataUrl: string): Promise<string> {
    const clean = (maskDataUrl || "").trim();
    const match = clean.match(/^data:([^;]+);base64,(.+)$/);
    const base64Data = match ? match[2] : clean;
    if (!base64Data) {
      throw new Error("Máscara de Inpaint vazia ou inválida.");
    }
    const buf = Buffer.from(base64Data, "base64");
    const uploaded = await this.uploadImage(buf, "studio_inpaint_mask.png", "image/png");
    return uploaded.subfolder ? `${uploaded.subfolder}/${uploaded.name}` : uploaded.name;
  }

  private extractTextStringsFromOutput(nodeOut: any): string[] {
    if (!nodeOut || typeof nodeOut !== "object") return [];
    const results: string[] = [];
    const candidateKeys = ["tags", "text", "string", "result", "captions", "caption"];

    for (const key of candidateKeys) {
      const val = nodeOut[key];
      if (typeof val === "string" && val.trim()) {
        results.push(val.trim());
      } else if (Array.isArray(val)) {
        for (const item of val) {
          if (typeof item === "string" && item.trim()) {
            results.push(item.trim());
          }
        }
      }
    }

    if (results.length === 0) {
      for (const val of Object.values(nodeOut)) {
        if (typeof val === "string" && val.trim()) {
          results.push(val.trim());
        } else if (Array.isArray(val) && val.every((x) => typeof x === "string")) {
          for (const item of val) {
            if (item.trim()) results.push(item.trim());
          }
        }
      }
    }

    return results;
  }

  private async fetchTextFromHistory(
    promptId: string,
    outputNodeId?: string
  ): Promise<{ texts: string[]; rawOutputs: Record<string, any> }> {
    const res = await this.guard.guardedFetch(`${this.baseUrl}/history/${promptId}`);
    if (!res.ok) return { texts: [], rawOutputs: {} };
    const data = (await res.json()) as any;
    const outputs = (data?.[promptId]?.outputs ?? {}) as Record<string, any>;

    if (outputNodeId && outputs[outputNodeId]) {
      const preferred = this.extractTextStringsFromOutput(outputs[outputNodeId]);
      if (preferred.length > 0) {
        return { texts: preferred, rawOutputs: outputs };
      }
    }

    const collected: string[] = [];
    for (const nodeOut of Object.values(outputs)) {
      collected.push(...this.extractTextStringsFromOutput(nodeOut));
    }
    return { texts: collected, rawOutputs: outputs };
  }

  public async executeTextWorkflow(
    payload: Record<string, any>,
    outputNodeId?: string,
    onStatus?: (message: string) => void
  ): Promise<{ promptId: string; texts: string[]; rawOutputs: Record<string, any> }> {
    const clientId = crypto.randomUUID();
    const wsUrl = this.baseUrl.replace(/^http/i, "ws") + `/ws?clientId=${clientId}`;

    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      let activePromptId: string | null = null;
      let finished = false;
      const collectedOutputs: Record<string, any> = {};

      const cleanup = () => {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      };

      const finishWithSuccess = async () => {
        if (finished) return;
        finished = true;
        try {
          let texts: string[] = [];
          if (outputNodeId && collectedOutputs[outputNodeId]) {
            texts = this.extractTextStringsFromOutput(collectedOutputs[outputNodeId]);
          }
          if (texts.length === 0) {
            for (const out of Object.values(collectedOutputs)) {
              texts.push(...this.extractTextStringsFromOutput(out));
            }
          }

          let rawOutputs = collectedOutputs;
          if (texts.length === 0 && activePromptId) {
            // Garante leitura mesmo quando ComfyUI reutiliza resultado em cache (execution_cached)
            const hist = await this.fetchTextFromHistory(activePromptId, outputNodeId);
            texts = hist.texts;
            if (Object.keys(hist.rawOutputs).length > 0) {
              rawOutputs = hist.rawOutputs;
            }
          }

          cleanup();
          resolve({
            promptId: activePromptId ?? "",
            texts,
            rawOutputs
          });
        } catch (err) {
          cleanup();
          reject(err);
        }
      };

      ws.on("open", async () => {
        try {
          onStatus?.("Enviando workflow de leitura para o ComfyUI...");
          const queueRes = await this.guard.guardedFetch(`${this.baseUrl}/prompt`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ prompt: payload, client_id: clientId })
          });
          const queueJson = (await queueRes.json()) as any;
          if (!queueRes.ok || queueJson?.error) {
            const detail = JSON.stringify(queueJson?.node_errors || queueJson?.error || queueRes.statusText);
            throw new Error(`ComfyUI recusou o workflow do leitor: ${detail}`);
          }
          activePromptId = queueJson.prompt_id;
          onStatus?.("Executando WD14 Tagger no ComfyUI...");
        } catch (err: any) {
          if (!finished) {
            finished = true;
            cleanup();
            reject(err);
          }
        }
      });

      ws.on("message", (raw: WebSocket.RawData, isBinary: boolean) => {
        if (isBinary) return;
        try {
          const msg = JSON.parse(raw.toString("utf8"));
          const d = msg?.data ?? {};
          if (activePromptId && d.prompt_id && d.prompt_id !== activePromptId) return;

          if (msg.type === "executing") {
            if (d.node === null) {
              void finishWithSuccess();
            } else {
              onStatus?.(`Executando nó ${d.node} no ComfyUI...`);
            }
          } else if (msg.type === "executed" && d?.node && d?.output) {
            collectedOutputs[String(d.node)] = d.output;
          } else if (msg.type === "execution_error") {
            if (!finished) {
              finished = true;
              cleanup();
              const errText = `${d.node_type ?? "Node"}: ${d.exception_message ?? "Erro de execução"}`;
              reject(new Error(errText));
            }
          }
        } catch {
          // Ignora pacotes não-JSON
        }
      });

      ws.on("error", (err) => {
        if (!finished) {
          finished = true;
          cleanup();
          reject(new Error(`Erro WebSocket ComfyUI: ${err.message}`));
        }
      });
    });
  }

  private findFirstNodeIdByClass(workflow: Record<string, any>, classTypes: string[]): string | null {
    for (const [id, node] of Object.entries(workflow)) {
      if (node && typeof node === "object" && classTypes.includes(String(node.class_type))) {
        return id;
      }
    }
    return null;
  }

  private replaceLinkInNodes(
    workflow: Record<string, any>,
    nodeIds: string[],
    excludeNodeId: string,
    fromNodeId: string,
    fromSlot: number,
    replacement: NodeLink
  ): void {
    for (const nodeId of nodeIds) {
      if (nodeId === excludeNodeId) continue;
      const inputs = workflow[nodeId]?.inputs;
      if (!inputs || typeof inputs !== "object") continue;
      for (const [inputKey, val] of Object.entries(inputs)) {
        if (isNodeLink(val) && val[0] === fromNodeId && val[1] === fromSlot) {
          inputs[inputKey] = [replacement[0], replacement[1]];
        }
      }
    }
  }

  private buildPreprocessorNode(
    preprocessor: string,
    imageRef: NodeLink,
    resolution: number
  ): { class_type: string; inputs: Record<string, any> } {
    const img: NodeLink = [imageRef[0], imageRef[1]];
    switch (preprocessor) {
      case "DWPreprocessor":
        return {
          class_type: "DWPreprocessor",
          inputs: {
            image: img,
            detect_hand: "enable",
            detect_body: "enable",
            detect_face: "enable",
            resolution,
            bbox_detector: "yolox_l.onnx",
            pose_estimator: "dw-ll_ucoco_384_bs5.torchscript.pt",
            scale_stick_for_xinsr_cn: "disable"
          }
        };
      case "OpenposePreprocessor":
        return {
          class_type: "OpenposePreprocessor",
          inputs: {
            image: img,
            detect_hand: "enable",
            detect_body: "enable",
            detect_face: "enable",
            resolution,
            scale_stick_for_xinsr_cn: "disable"
          }
        };
      case "CannyEdgePreprocessor":
        return {
          class_type: "CannyEdgePreprocessor",
          inputs: {
            image: img,
            low_threshold: 100,
            high_threshold: 200,
            resolution
          }
        };
      case "DepthAnythingV2Preprocessor":
        return {
          class_type: "DepthAnythingV2Preprocessor",
          inputs: {
            image: img,
            ckpt_name: "depth_anything_v2_vitl.pth",
            resolution
          }
        };
      case "DepthAnythingPreprocessor":
        return {
          class_type: "DepthAnythingPreprocessor",
          inputs: {
            image: img,
            ckpt_name: "depth_anything_vitl14.pth",
            resolution
          }
        };
      case "LineArtPreprocessor":
        return {
          class_type: "LineArtPreprocessor",
          inputs: {
            image: img,
            coarse: "disable",
            resolution
          }
        };
      case "AnimeLineArtPreprocessor":
        return {
          class_type: "AnimeLineArtPreprocessor",
          inputs: {
            image: img,
            resolution
          }
        };
      default:
        return {
          class_type: preprocessor,
          inputs: {
            image: img,
            resolution
          }
        };
    }
  }

  public async ensureCachedLoras(forceRefresh = false): Promise<string[]> {
    if (!forceRefresh && this.cachedLorasLoaded && this.cachedLoras.length > 0) {
      return this.cachedLoras;
    }
    const loraNode =
      (await this.fetchObjectInfoNode("LoraLoader")) ??
      (await this.fetchObjectInfoNode("LoraLoaderModelOnly"));
    if (loraNode) {
      this.cachedLoras = extractComboOptions(loraNode?.input?.required?.lora_name);
      this.cachedLorasLoaded = true;
      const dmd2 = this.cachedLoras.find((l) => /dmd2.*4step|dmd2_sdxl/i.test(l));
      this.detectedDmd2Lora = dmd2 ?? null;
    }
    return this.cachedLoras;
  }

  public async ensureCachedDetectors(): Promise<string[]> {
    if (this.cachedDetectorsLoaded && this.cachedDetectors.length > 0) {
      return this.cachedDetectors;
    }
    const detectorNode = await this.fetchObjectInfoNode("UltralyticsDetectorProvider");
    if (detectorNode) {
      this.cachedDetectors = extractComboOptions(detectorNode?.input?.required?.model_name);
      this.cachedDetectorsLoaded = true;
    }
    return this.cachedDetectors;
  }

  public async ensureCachedUpscalers(): Promise<string[]> {
    if (this.cachedUpscalersLoaded && this.cachedUpscalers.length > 0) {
      return this.cachedUpscalers;
    }
    const upscaleNode = await this.fetchObjectInfoNode("UpscaleModelLoader");
    if (upscaleNode) {
      this.cachedUpscalers = extractComboOptions(upscaleNode?.input?.required?.model_name);
      this.cachedUpscalersLoaded = true;
    }
    return this.cachedUpscalers;
  }

  private resolveUpscalerModelName(requested: string): { modelName: string | null; fallbackFrom?: string } {
    const clean = requested.trim();
    if (!clean) return { modelName: null };
    if (!this.cachedUpscalersLoaded && this.cachedUpscalers.length === 0) {
      return { modelName: clean };
    }
    if (this.cachedUpscalers.includes(clean)) {
      return { modelName: clean };
    }
    const lower = clean.replace(/\\/g, "/").toLowerCase();
    const exactCI = this.cachedUpscalers.find((u) => u.replace(/\\/g, "/").toLowerCase() === lower);
    if (exactCI) {
      return { modelName: exactCI };
    }

    // Mapeamento de fallback moderno para upscalers legados removidos
    const pickAvailable = (candidates: string[]): string | null => {
      for (const cand of candidates) {
        if (this.cachedUpscalers.includes(cand)) return cand;
      }
      return this.cachedUpscalers[0] ?? null;
    };

    let replacement: string | null = null;
    if (/fatal_anime|illustrationjanai|anime/i.test(lower)) {
      replacement = pickAvailable([
        "4x_IllustrationJaNai_V1_ESRGAN_135k.pth",
        "4x_IllustrationJaNai_V1_DAT2_190k.pth",
        "RealESRGAN_x4plus_anime_6B.pth"
      ]);
    } else if (/ultrasharp/i.test(lower)) {
      replacement = pickAvailable([
        "4x-UltraSharpV2.safetensors",
        "4xNomos2_hq_dat2.safetensors"
      ]);
    } else if (/realesrgan_x2|(?:^|[\\/_-])2x/i.test(lower)) {
      replacement = pickAvailable([
        "2xNomosUni_span_multijpg.safetensors",
        "4x-UltraSharpV2.safetensors"
      ]);
    } else if (/remacri|nmkd|siax|nomos2/i.test(lower)) {
      replacement = pickAvailable([
        "4xNomos2_hq_dat2.safetensors",
        "4x-UltraSharpV2.safetensors"
      ]);
    } else if (/face/i.test(lower)) {
      replacement = pickAvailable([
        "4xFaceUpDAT.safetensors",
        "4xNomos2_hq_dat2.safetensors"
      ]);
    } else {
      replacement = pickAvailable([
        "4x_IllustrationJaNai_V1_ESRGAN_135k.pth",
        "4x-UltraSharpV2.safetensors",
        "2xNomosUni_span_multijpg.safetensors"
      ]);
    }

    return { modelName: replacement, fallbackFrom: clean };
  }

  private resolveControlNetModelName(rawName: string): { modelName: string; redirectedFrom?: string } {
    const clean = (rawName || "").trim();
    const proMaxDefault = "SDXL_ControlNet_Union_ProMax.safetensors";

    if (/diffusion_pytorch_model_promax|control-lora-canny-rank256/i.test(clean)) {
      const target =
        this.cachedControlNets.find((c) => c === proMaxDefault) ??
        this.cachedControlNets.find((c) => /promax|union/i.test(c)) ??
        proMaxDefault;
      return { modelName: target, redirectedFrom: clean };
    }

    if (this.cachedControlNets.length === 0) {
      return { modelName: clean || proMaxDefault };
    }
    if (this.cachedControlNets.includes(clean)) {
      return { modelName: clean };
    }
    const lower = clean.replace(/\\/g, "/").toLowerCase();
    const ciMatch = this.cachedControlNets.find((c) => c.replace(/\\/g, "/").toLowerCase() === lower);
    if (ciMatch) {
      return { modelName: ciMatch };
    }
    const fallback =
      this.cachedControlNets.find((c) => c === proMaxDefault) ??
      this.cachedControlNets.find((c) => /promax|union/i.test(c)) ??
      this.cachedControlNets[0];
    return { modelName: fallback, redirectedFrom: clean || "(vazio)" };
  }

  private resolvePairedClipVision(
    ipAdapterModel: string,
    requestedClipVision?: string
  ): { clipVision: string; autoCorrectedFrom?: string } {
    const modelClean = (ipAdapterModel || "").trim();
    const reqClean = (requestedClipVision || "").trim();
    const modelLower = modelClean.toLowerCase();

    const pickInstalled = (desired: string, fallbackRegex: RegExp): string => {
      if (this.cachedClipVisions.length === 0) return desired;
      const exact = this.cachedClipVisions.find((c) => c === desired);
      if (exact) return exact;
      const ci = this.cachedClipVisions.find((c) => c.toLowerCase() === desired.toLowerCase());
      if (ci) return ci;
      const regexMatch = this.cachedClipVisions.find((c) => fallbackRegex.test(c));
      return regexMatch ?? desired;
    };

    const catalogEntry = this.ipAdapterCatalog.find(
      (item) => item.modelName.toLowerCase() === modelLower
    );

    let requiredClip = "";
    if (catalogEntry?.requiredClipVision) {
      const isBigG = /bigg|big-g|big_g/i.test(catalogEntry.requiredClipVision);
      requiredClip = pickInstalled(
        catalogEntry.requiredClipVision,
        isBigG ? /bigg|big-g|big_g/i : /vit-h|vith/i
      );
    } else if (/noob|mark1|bigg|big_g/.test(modelLower)) {
      requiredClip = pickInstalled(
        "CLIP-ViT-bigG-14-laion2B-39B-b160k.safetensors",
        /bigg|big-g|big_g/i
      );
    } else if (/vit-h|vith|plus-face|plus_sdxl|_sdxl_vit-h/.test(modelLower)) {
      requiredClip = pickInstalled(
        "CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors",
        /vit-h|vith/i
      );
    } else {
      requiredClip = reqClean || this.cachedClipVisions[0] || "";
    }

    if (reqClean && requiredClip && reqClean.toLowerCase() !== requiredClip.toLowerCase()) {
      return { clipVision: requiredClip, autoCorrectedFrom: reqClean };
    }
    return { clipVision: requiredClip };
  }

  private resolveAvailableLoraName(rawName: string): string | null {
    const trimmed = rawName.trim();
    if (!trimmed) return null;
    if (!this.cachedLorasLoaded) {
      return trimmed;
    }
    // (a) Match exato com a lista de /object_info
    if (this.cachedLoras.includes(trimmed)) {
      return trimmed;
    }
    // (b) Match normalizando \ e / (case-insensitive)
    const norm = trimmed.replace(/\//g, "\\").toLowerCase();
    const matchedNormalized = this.cachedLoras.find(
      (candidate) => candidate.replace(/\//g, "\\").toLowerCase() === norm
    );
    if (matchedNormalized) {
      return matchedNormalized;
    }
    // (c) Basename Auto-Heal: fichas antigas salvas antes da organização em 2 níveis
    const extractBase = (p: string): string => {
      const parts = p.replace(/\//g, "\\").split("\\");
      return (parts[parts.length - 1] || p).toLowerCase();
    };
    const targetBase = extractBase(trimmed);
    if (targetBase) {
      const matchedByBase = this.cachedLoras.find(
        (candidate) => extractBase(candidate) === targetBase
      );
      if (matchedByBase) {
        console.log(
          `[ComfyBridge] Basename Auto-Heal LoRA: "${trimmed}" -> "${matchedByBase}"`
        );
        return matchedByBase;
      }
    }
    return null;
  }

  public buildWorkflowPayload(
    req: GenerationRequest,
    map: WorkflowMap,
    baseWorkflow: Record<string, any>,
    uploadedImageMap?: Record<string, string>
  ): Record<string, any> {
    this.lastSkippedLoras = [];
    this.lastBuildWarnings = [];

    if (req.useRawWorkflow && req.rawWorkflowJson?.trim()) {
      return JSON.parse(req.rawWorkflowJson);
    }

    const cloned = JSON.parse(JSON.stringify(baseWorkflow)) as Record<string, any>;
    const engineType = map.engineType ?? "checkpoint";
    const isUnetEngine = engineType === "unet" || engineType === "zimage" || engineType === "qwen_edit";
    const isAnimaEngine = engineType === "unet";
    const isZImageEngine = engineType === "zimage";
    const isQwenEditEngine = engineType === "qwen_edit";
    const requestedUnet = req.unetName?.trim() || "";

    if (isQwenEditEngine && uploadedImageMap) {
      if (!this.detectedGgufAvailable) {
        throw new Error(
          `O pacote ComfyUI-GGUF (city96) não está instalado no ComfyUI (nós UnetLoaderGGUF / CLIPLoaderGGUF ausentes). Instale "ComfyUI-GGUF" no ComfyUI Manager, reinicie o ComfyUI e clique em Atualizar (↻).`
        );
      }
      if (requestedUnet && !this.cachedGgufUnets.includes(requestedUnet)) {
        throw new Error(
          `Arquivo ${requestedUnet} ainda não encontrado em ComfyUI/models/diffusion_models/. Conclua o download e clique em Atualizar (↻).`
        );
      }
      if (!req.img2img?.sourceImagePath?.trim()) {
        throw new Error(
          "O motor Qwen-Image-Edit exige uma imagem de entrada. Carregue uma imagem no modo IMG2IMG / Inpaint (ou clique em 'Enviar p/ IMG2IMG' na galeria) antes de gerar."
        );
      }
    }

    if (
      (engineType === "unet" || isZImageEngine) &&
      requestedUnet &&
      this.cachedUnets.length > 0 &&
      !this.cachedUnets.includes(requestedUnet) &&
      this.cachedCheckpoints.includes(requestedUnet)
    ) {
      throw new Error(
        `O modelo "${requestedUnet}" foi encontrado em models/checkpoints/, mas o nó UNETLoader exige que ele esteja em ComfyUI/models/diffusion_models/. Mova o arquivo para models/diffusion_models/ e clique em Atualizar (↻).`
      );
    }

    const basePrefix = (req.filenamePrefix || "ComfyUI_Studio").trim() || "ComfyUI_Studio";
    const requestedVae = (req.vaeName ?? "baked").trim();
    const fallbackVaeForEngine = isZImageEngine ? "ae.safetensors" : "qwen_image_vae.safetensors";
    const resolvedUnetVae =
      requestedVae && requestedVae.toLowerCase() !== "baked"
        ? requestedVae
        : fallbackVaeForEngine;

    const fallbackTeForEngine = isZImageEngine
      ? "qwen3_4b_fp8_scaled.safetensors"
      : isQwenEditEngine
        ? this.cachedGgufClips[0] || "Qwen2.5-VL-7B-Instruct-abliterated-Q4_K_M.gguf"
        : "qwen_3_06b_base.safetensors";

    const qwenInputImageName =
      isQwenEditEngine && req.img2img?.sourceImagePath?.trim()
        ? resolveFilenamePlaceholder(req.img2img.sourceImagePath, uploadedImageMap)
        : undefined;

    const values: Record<string, unknown> = {
      checkpoint: req.checkpoint,
      unet: requestedUnet || undefined,
      textEncoder: req.textEncoderName?.trim() || fallbackTeForEngine,
      vae: isUnetEngine
        ? resolvedUnetVae
        : requestedVae && requestedVae.toLowerCase() !== "baked"
          ? requestedVae
          : undefined,
      inputImage: qwenInputImageName,
      clipSkip: req.clipSkip,
      positive: req.positivePrompt,
      negative: req.negativePrompt,
      width: req.width,
      height: req.height,
      seed: req.seed,
      steps: req.steps,
      cfg: req.cfg,
      sampler: req.sampler,
      scheduler: req.scheduler,
      denoise: req.denoise,
      filenamePrefix: basePrefix
    };

    for (const [key, binding] of Object.entries(map.bindings)) {
      if (values[key] !== undefined && cloned[binding.nodeId]?.inputs) {
        cloned[binding.nodeId].inputs[binding.inputKey] = values[key];
      }
    }

    // ID numérico inicial livre para nós injetados dinamicamente
    const numericIds = Object.keys(cloned)
      .map((k) => Number(k))
      .filter((n) => Number.isFinite(n));
    let nextId = Math.max(...numericIds, 9000) + 1;
    const allocId = (): string => String(nextId++);

    const preExistingIds = Object.keys(cloned);

    // === 1. Motor Base (Checkpoint vs UNET/Z-Image/Qwen-Edit) ===
    const ckptBindingId = map.bindings.checkpoint?.nodeId;
    const ckptNodeId = isUnetEngine
      ? null
      : (ckptBindingId && cloned[ckptBindingId] ? ckptBindingId : null) ??
        this.findFirstNodeIdByClass(cloned, ["CheckpointLoaderSimple"]);

    const unetBindingId = map.bindings.unet?.nodeId;
    const unetNodeId = isUnetEngine
      ? (unetBindingId && cloned[unetBindingId] ? unetBindingId : null) ??
        this.findFirstNodeIdByClass(cloned, ["UNETLoader", "UnetLoaderGGUF"])
      : null;

    const clipLoaderBindingId = map.bindings.textEncoder?.nodeId;
    const clipLoaderNodeId = isUnetEngine
      ? (clipLoaderBindingId && cloned[clipLoaderBindingId] ? clipLoaderBindingId : null) ??
        this.findFirstNodeIdByClass(cloned, ["CLIPLoader", "CLIPLoaderGGUF"])
      : null;

    const vaeLoaderBindingId = map.bindings.vae?.nodeId;
    const baseVaeLoaderNodeId = isUnetEngine
      ? (vaeLoaderBindingId && cloned[vaeLoaderBindingId] ? vaeLoaderBindingId : null) ??
        this.findFirstNodeIdByClass(cloned, ["VAELoader"])
      : null;

    let customVaeRef: NodeLink | null = baseVaeLoaderNodeId ? [baseVaeLoaderNodeId, 0] : null;
    if (!isUnetEngine && requestedVae && requestedVae.toLowerCase() !== "baked") {
      const vaeNodeId = allocId();
      cloned[vaeNodeId] = {
        class_type: "VAELoader",
        inputs: {
          vae_name: requestedVae
        }
      };
      customVaeRef = [vaeNodeId, 0];
      if (ckptNodeId) {
        this.replaceLinkInNodes(cloned, preExistingIds, vaeNodeId, ckptNodeId, 2, customVaeRef);
      }
    }

    // === 2. Cadeia Dinâmica de LoRAs (com proteção contra arquivos apagados) ===
    let lastModelRef: NodeLink | null = isUnetEngine
      ? unetNodeId
        ? [unetNodeId, 0]
        : null
      : ckptNodeId
        ? [ckptNodeId, 0]
        : null;
    let lastClipRef: NodeLink | null = isUnetEngine
      ? clipLoaderNodeId
        ? [clipLoaderNodeId, 0]
        : null
      : ckptNodeId
        ? [ckptNodeId, 1]
        : null;

    const enabledLoras = (req.loras ?? []).filter((l) => l.enabled && l.name && l.name.trim().length > 0);
    const validLoras: Array<{ lora: (typeof enabledLoras)[number]; resolvedName: string }> = [];

    for (const lora of enabledLoras) {
      const resolvedName = this.resolveAvailableLoraName(lora.name);
      if (!resolvedName) {
        const missingName = lora.name.trim();
        this.lastSkippedLoras.push(missingName);
        console.warn(
          `[ComfyBridge] LoRA ausente no ComfyUI ignorada automaticamente para evitar erro 'Value not in list': "${missingName}"`
        );
        continue;
      }
      validLoras.push({ lora, resolvedName });
    }

    if (validLoras.length > 0 && isUnetEngine && unetNodeId) {
      let prevModelRef: NodeLink = [unetNodeId, 0];

      for (const { lora, resolvedName } of validLoras) {
        const loraNodeId = allocId();
        const rawModel = Number(lora.strengthModel);
        const strengthModel = Number.isFinite(rawModel) ? Math.max(-2, Math.min(2, rawModel)) : 1;

        cloned[loraNodeId] = {
          class_type: "LoraLoaderModelOnly",
          inputs: {
            model: [prevModelRef[0], prevModelRef[1]],
            lora_name: resolvedName,
            strength_model: strengthModel
          }
        };

        prevModelRef = [loraNodeId, 0];
      }

      this.replaceLinkInNodes(cloned, preExistingIds, unetNodeId, unetNodeId, 0, prevModelRef);
      lastModelRef = prevModelRef;
    } else if (validLoras.length > 0 && !isUnetEngine && ckptNodeId) {
      let prevModelRef: NodeLink = [ckptNodeId, 0];
      let prevClipRef: NodeLink = [ckptNodeId, 1];

      for (const { lora, resolvedName } of validLoras) {
        const loraNodeId = allocId();
        const rawModel = Number(lora.strengthModel);
        const rawClip = Number(lora.strengthClip);
        const strengthModel = Number.isFinite(rawModel) ? Math.max(-2, Math.min(2, rawModel)) : 1;
        const strengthClip = Number.isFinite(rawClip) ? Math.max(-2, Math.min(2, rawClip)) : 1;

        cloned[loraNodeId] = {
          class_type: "LoraLoader",
          inputs: {
            model: [prevModelRef[0], prevModelRef[1]],
            clip: [prevClipRef[0], prevClipRef[1]],
            lora_name: resolvedName,
            strength_model: strengthModel,
            strength_clip: strengthClip
          }
        };

        prevModelRef = [loraNodeId, 0];
        prevClipRef = [loraNodeId, 1];
      }

      this.replaceLinkInNodes(cloned, preExistingIds, ckptNodeId, ckptNodeId, 0, prevModelRef);
      this.replaceLinkInNodes(cloned, preExistingIds, ckptNodeId, ckptNodeId, 1, prevClipRef);

      lastModelRef = prevModelRef;
      lastClipRef = prevClipRef;
    }

    // === 2.1. Localizar SaveImage final e referências ativas (já com VAE + LoRAs) ===
    const saveBindingId = map.bindings.filenamePrefix?.nodeId;
    const saveNodeId =
      (saveBindingId && cloned[saveBindingId]?.class_type === "SaveImage" ? saveBindingId : null) ??
      this.findFirstNodeIdByClass(cloned, ["SaveImage"]);

    let currentImageRef: NodeLink | null =
      saveNodeId && isNodeLink(cloned[saveNodeId]?.inputs?.images)
        ? [cloned[saveNodeId].inputs.images[0], cloned[saveNodeId].inputs.images[1]]
        : null;

    const samplerCandidateId = map.bindings.seed?.nodeId ?? map.bindings.steps?.nodeId;
    const samplerNodeId =
      (samplerCandidateId && cloned[samplerCandidateId] ? samplerCandidateId : null) ??
      this.findFirstNodeIdByClass(cloned, ["KSampler", "KSamplerAdvanced"]);

    const samplerInputs = samplerNodeId ? cloned[samplerNodeId]?.inputs : null;
    let activeModelRef: NodeLink | null = isNodeLink(samplerInputs?.model)
      ? [samplerInputs.model[0], samplerInputs.model[1]]
      : lastModelRef;
    let activePositiveRef: NodeLink | null = isNodeLink(samplerInputs?.positive)
      ? [samplerInputs.positive[0], samplerInputs.positive[1]]
      : null;
    let activeNegativeRef: NodeLink | null = isNodeLink(samplerInputs?.negative)
      ? [samplerInputs.negative[0], samplerInputs.negative[1]]
      : null;

    const clipSkipBindingId = map.bindings.clipSkip?.nodeId;
    const clipSkipNodeId = isUnetEngine
      ? null
      : (clipSkipBindingId && cloned[clipSkipBindingId]?.class_type === "CLIPSetLastLayer"
          ? clipSkipBindingId
          : null) ?? this.findFirstNodeIdByClass(cloned, ["CLIPSetLastLayer"]);

    const activeClipRef: NodeLink | null = isUnetEngine
      ? (clipLoaderNodeId ? [clipLoaderNodeId, 0] : null) ??
        (activePositiveRef && isNodeLink(cloned[activePositiveRef[0]]?.inputs?.clip)
          ? [cloned[activePositiveRef[0]].inputs.clip[0], cloned[activePositiveRef[0]].inputs.clip[1]]
          : lastClipRef)
      : clipSkipNodeId
        ? [clipSkipNodeId, 0]
        : activePositiveRef && isNodeLink(cloned[activePositiveRef[0]]?.inputs?.clip)
          ? [cloned[activePositiveRef[0]].inputs.clip[0], cloned[activePositiveRef[0]].inputs.clip[1]]
          : lastClipRef;

    const vaeDecodeId = this.findFirstNodeIdByClass(cloned, ["VAEDecode", "VAEDecodeTiled"]);
    const activeVaeRef: NodeLink | null =
      customVaeRef ??
      (vaeDecodeId && isNodeLink(cloned[vaeDecodeId]?.inputs?.vae)
        ? [cloned[vaeDecodeId].inputs.vae[0], cloned[vaeDecodeId].inputs.vae[1]]
        : ckptNodeId
          ? [ckptNodeId, 2]
          : null);

    // === 3. Injeção de V-Pred (ModelSamplingDiscrete — exclusivo de SDXL/NoobAI, ignorado no Anima) ===
    if (!isUnetEngine && req.isVPred === true && activeModelRef) {
      const prevModelRef: NodeLink = [activeModelRef[0], activeModelRef[1]];
      const vpredNodeId = allocId();
      cloned[vpredNodeId] = {
        class_type: "ModelSamplingDiscrete",
        inputs: {
          model: [prevModelRef[0], prevModelRef[1]],
          sampling: "v_prediction",
          zsnr: true
        }
      };
      activeModelRef = [vpredNodeId, 0];
      this.replaceLinkInNodes(cloned, preExistingIds, vpredNodeId, prevModelRef[0], prevModelRef[1], activeModelRef);
      if (samplerNodeId && cloned[samplerNodeId]?.inputs) {
        cloned[samplerNodeId].inputs.model = [activeModelRef[0], activeModelRef[1]];
      }
    }

    // === 2.5. Composição Espacial do Palco 2D (ConditioningSetAreaPercentage + ConditioningCombine) ===
    if (
      req.workMode === "stage2d" &&
      req.stage2d?.slots &&
      req.stage2d.slots.length > 0 &&
      activeClipRef &&
      activePositiveRef
    ) {
      let combinedPosRef: NodeLink = [activePositiveRef[0], activePositiveRef[1]];

      for (const slot of req.stage2d.slots) {
        const slotPrompt = (slot.prompt ?? "").trim();
        if (!slotPrompt) continue;

        const slotClipId = allocId();
        cloned[slotClipId] = {
          class_type: "CLIPTextEncode",
          inputs: {
            text: slotPrompt,
            clip: [activeClipRef[0], activeClipRef[1]]
          }
        };

        const w = clampNum(Number(slot.w) || 0.5, 0.05, 1);
        const h = clampNum(Number(slot.h) || 1, 0.05, 1);
        const x = clampNum(Number(slot.x) || 0, 0, Math.max(0, 1 - w));
        const y = clampNum(Number(slot.y) || 0, 0, Math.max(0, 1 - h));
        const strength = clampNum(Number(slot.strength) || 1, 0.1, 2);

        const areaId = allocId();
        cloned[areaId] = {
          class_type: "ConditioningSetAreaPercentage",
          inputs: {
            conditioning: [slotClipId, 0],
            width: Number(w.toFixed(4)),
            height: Number(h.toFixed(4)),
            x: Number(x.toFixed(4)),
            y: Number(y.toFixed(4)),
            strength: Number(strength.toFixed(2))
          }
        };

        const combineId = allocId();
        cloned[combineId] = {
          class_type: "ConditioningCombine",
          inputs: {
            conditioning_1: [combinedPosRef[0], combinedPosRef[1]],
            conditioning_2: [areaId, 0]
          }
        };

        combinedPosRef = [combineId, 0];
      }

      activePositiveRef = combinedPosRef;
      if (samplerNodeId && cloned[samplerNodeId]?.inputs) {
        cloned[samplerNodeId].inputs.positive = [activePositiveRef[0], activePositiveRef[1]];
      }
    }

    // === 2.6. IP-Adapter (pós-LoRAs, pré-KSampler — exclusivo SDXL, ignorado automaticamente em Anima/Z-Image/Qwen Edit) ===
    if (isUnetEngine && req.ipAdapter?.enabled) {
      const engLabel = isZImageEngine ? "Z-Image Turbo" : isQwenEditEngine ? "Qwen Edit" : "Anima DiT";
      const msg = `Aviso: IP-Adapter SDXL foi ignorado automaticamente no motor ${engLabel}.`;
      this.lastBuildWarnings.push(msg);
      console.warn(`[ComfyBridge] ${msg}`);
    }

    let pendingFaceDetailerIpAdapter: {
      modelName: string;
      clipVision: string;
      imagePath: string;
      weight: number;
      startAt: number;
      endAt: number;
    } | null = null;

    if (
      !isUnetEngine &&
      req.ipAdapter?.enabled &&
      req.ipAdapter.modelName?.trim() &&
      activeModelRef
    ) {
      const pairedClip = this.resolvePairedClipVision(
        req.ipAdapter.modelName.trim(),
        req.ipAdapter.clipVisionName
      );
      if (pairedClip.autoCorrectedFrom) {
        const msg = `IP-Adapter: CLIP Vision pareado automaticamente para "${pairedClip.clipVision}" (evitando conflito de dimensão com "${pairedClip.autoCorrectedFrom}").`;
        this.lastBuildWarnings.push(msg);
        console.warn(`[ComfyBridge] ${msg}`);
      }

      const faceRefMode = req.ipAdapter.faceRefMode;
      if (pairedClip.clipVision && faceRefMode === "face_detailer_only" && req.ipAdapter.imagePath?.trim()) {
        // Modo Cirúrgico: NÃO aplica IP-Adapter no KSampler base; aplica exclusivamente no FaceDetailer de Rosto
        pendingFaceDetailerIpAdapter = {
          modelName: req.ipAdapter.modelName.trim(),
          clipVision: pairedClip.clipVision,
          imagePath: req.ipAdapter.imagePath.trim(),
          weight: clampNum(
            Number.isFinite(Number(req.ipAdapter.weight)) ? Number(req.ipAdapter.weight) : 0.68,
            -1,
            5
          ),
          startAt: 0.0,
          endAt: 0.85
        };
      } else if (pairedClip.clipVision) {
        interface IpPass {
          imagePath: string;
          region?: { x: number; y: number; w: number; h: number };
        }

        const ipPasses: IpPass[] = [];
        if (req.workMode === "stage2d" && req.stage2d?.slots && req.stage2d.slots.length > 0) {
          for (const slot of req.stage2d.slots) {
            if (slot.faceRefPath?.trim()) {
              ipPasses.push({
                imagePath: slot.faceRefPath.trim(),
                region: { x: slot.x, y: slot.y, w: slot.w, h: slot.h }
              });
            }
          }
          if (ipPasses.length === 0 && req.ipAdapter.imagePath?.trim()) {
            ipPasses.push({ imagePath: req.ipAdapter.imagePath.trim() });
          }
        } else if (req.ipAdapter.imagePath?.trim()) {
          ipPasses.push({ imagePath: req.ipAdapter.imagePath.trim() });
        }

        if (ipPasses.length > 0) {
          const ipaLoaderId = allocId();
          cloned[ipaLoaderId] = {
            class_type: "IPAdapterModelLoader",
            inputs: {
              ipadapter_file: req.ipAdapter.modelName.trim()
            }
          };

          const clipVisLoaderId = allocId();
          cloned[clipVisLoaderId] = {
            class_type: "CLIPVisionLoader",
            inputs: {
              clip_name: pairedClip.clipVision
            }
          };

          let weightType: string;
          if (faceRefMode === "sprite_safe") {
            weightType = this.detectedIpAdapterWeightTypes.includes("weak input")
              ? "weak input"
              : this.detectedIpAdapterWeightTypes.includes("ease in")
                ? "ease in"
                : this.detectedIpAdapterWeightTypes[0] ?? "linear";
          } else {
            const requestedWeightType = req.ipAdapter.weightType?.trim() || "linear";
            weightType = this.detectedIpAdapterWeightTypes.includes(requestedWeightType)
              ? requestedWeightType
              : this.detectedIpAdapterWeightTypes[0] ?? "linear";
          }

          const weight = clampNum(
            Number.isFinite(Number(req.ipAdapter.weight))
              ? Number(req.ipAdapter.weight)
              : faceRefMode === "sprite_safe"
                ? 0.55
                : 0.65,
            -1,
            5
          );
          const rawStartAt = Number(req.ipAdapter.startAt);
          const rawEndAt = Number(req.ipAdapter.endAt);
          const startAt = clampNum(
            faceRefMode === "sprite_safe" && (!Number.isFinite(rawStartAt) || rawStartAt < 0.2)
              ? 0.25
              : Number.isFinite(rawStartAt)
                ? rawStartAt
                : 0,
            0,
            1
          );
          const endAt = clampNum(
            faceRefMode === "sprite_safe" && (!Number.isFinite(rawEndAt) || rawEndAt <= startAt)
              ? 0.9
              : Number.isFinite(rawEndAt)
                ? rawEndAt
                : 0.85,
            0,
            1
          );

          const canvasW = Math.max(64, Math.round(Number(req.width) || 832));
          const canvasH = Math.max(64, Math.round(Number(req.height) || 1216));

          for (const pass of ipPasses) {
            const loadImgId = allocId();
            cloned[loadImgId] = {
              class_type: "LoadImage",
              inputs: {
                image: resolveFilenamePlaceholder(pass.imagePath, uploadedImageMap)
              }
            };

            let attnMaskRef: NodeLink | undefined;
            if (pass.region && this.detectedIpAdapterHasAttnMask) {
              const wNorm = clampNum(Number(pass.region.w) || 0.5, 0.05, 1);
              const hNorm = clampNum(Number(pass.region.h) || 1, 0.05, 1);
              const xNorm = clampNum(Number(pass.region.x) || 0, 0, Math.max(0, 1 - wNorm));
              const yNorm = clampNum(Number(pass.region.y) || 0, 0, Math.max(0, 1 - hNorm));

              const pxW = Math.max(1, Math.min(canvasW, Math.round(wNorm * canvasW)));
              const pxH = Math.max(1, Math.min(canvasH, Math.round(hNorm * canvasH)));
              const pxX = Math.max(0, Math.min(canvasW - pxW, Math.round(xNorm * canvasW)));
              const pxY = Math.max(0, Math.min(canvasH - pxH, Math.round(yNorm * canvasH)));

              const baseMaskId = allocId();
              cloned[baseMaskId] = {
                class_type: "SolidMask",
                inputs: {
                  value: 0,
                  width: canvasW,
                  height: canvasH
                }
              };

              const regionMaskId = allocId();
              cloned[regionMaskId] = {
                class_type: "SolidMask",
                inputs: {
                  value: 1,
                  width: pxW,
                  height: pxH
                }
              };

              const compMaskId = allocId();
              cloned[compMaskId] = {
                class_type: "MaskComposite",
                inputs: {
                  destination: [baseMaskId, 0],
                  source: [regionMaskId, 0],
                  x: pxX,
                  y: pxY,
                  operation: "add"
                }
              };
              attnMaskRef = [compMaskId, 0];
            }

            const ipaApplyId = allocId();
            const ipaInputs: Record<string, any> = {
              model: [activeModelRef[0], activeModelRef[1]],
              ipadapter: [ipaLoaderId, 0],
              image: [loadImgId, 0],
              weight,
              weight_type: weightType,
              combine_embeds: "concat",
              start_at: startAt,
              end_at: endAt,
              embeds_scaling: "V only",
              clip_vision: [clipVisLoaderId, 0]
            };
            if (attnMaskRef) {
              ipaInputs.attn_mask = attnMaskRef;
            }

            cloned[ipaApplyId] = {
              class_type: "IPAdapterAdvanced",
              inputs: ipaInputs
            };

            activeModelRef = [ipaApplyId, 0];
          }

          if (samplerNodeId && cloned[samplerNodeId]?.inputs) {
            cloned[samplerNodeId].inputs.model = [activeModelRef[0], activeModelRef[1]];
          }
        }
      }
    }

    // Preserva condicionamentos limpos para o FaceDetailer (antes do ControlNet de quadro inteiro)
    const detailerPositiveRef: NodeLink | null = activePositiveRef
      ? [activePositiveRef[0], activePositiveRef[1]]
      : null;
    const detailerNegativeRef: NodeLink | null = activeNegativeRef
      ? [activeNegativeRef[0], activeNegativeRef[1]]
      : null;

    // === 2.7. ControlNet / Model Patches Multi-Motor (SDXL, Z-Image Turbo, Anima DiT) ===
    if (req.controlNet?.enabled && req.controlNet.imagePath?.trim()) {
      const prepareControlGuideImage = (): NodeLink => {
        const cnLoadImgId = allocId();
        cloned[cnLoadImgId] = {
          class_type: "LoadImage",
          inputs: {
            image: resolveFilenamePlaceholder(req.controlNet!.imagePath!, uploadedImageMap)
          }
        };
        let cnImageRef: NodeLink = [cnLoadImgId, 0];
        const prepName = req.controlNet!.preprocessor?.trim() || "none";
        if (prepName !== "none") {
          const minSide = Math.min(Number(req.width) || 832, Number(req.height) || 1216);
          const prepRes = Math.max(512, Math.min(1024, Math.round(minSide / 64) * 64));
          const prepId = allocId();
          cloned[prepId] = this.buildPreprocessorNode(prepName, cnImageRef, prepRes);
          cnImageRef = [prepId, 0];
        }
        return cnImageRef;
      };

      if (isQwenEditEngine) {
        const msg =
          "Aviso: Qwen Edit já controla a cena diretamente pela imagem de referência e instrução de texto (ControlNet ignorado).";
        this.lastBuildWarnings.push(msg);
        console.warn(`[ComfyBridge] ${msg}`);
      } else if (isZImageEngine) {
        if (!this.detectedHasZImageFunControlnet && uploadedImageMap) {
          const msg =
            "Aviso: Nó ZImageFunControlnet ou ModelPatchLoader não detectado no ComfyUI (controle de cena Z-Image ignorado com segurança).";
          this.lastBuildWarnings.push(msg);
          console.warn(`[ComfyBridge] ${msg}`);
        } else if (activeModelRef && activeVaeRef) {
          const requestedPatch = (req.controlNet.modelName || "").trim();
          const defaultZPatch =
            this.cachedModelPatches.find((p) => /z-image.*controlnet/i.test(p)) ??
            "Z-Image-Turbo-Fun-Controlnet-Union-2.1-2602-8steps.safetensors";
          const patchName =
            requestedPatch &&
            (/z-image|fun-controlnet/i.test(requestedPatch) ||
              this.cachedModelPatches.includes(requestedPatch))
              ? requestedPatch
              : defaultZPatch;

          const patchLoaderId = allocId();
          cloned[patchLoaderId] = {
            class_type: "ModelPatchLoader",
            inputs: {
              name: patchName
            }
          };

          const cnImageRef = prepareControlGuideImage();
          const zcnApplyId = allocId();
          cloned[zcnApplyId] = {
            class_type: "ZImageFunControlnet",
            inputs: {
              model: [activeModelRef[0], activeModelRef[1]],
              model_patch: [patchLoaderId, 0],
              vae: [activeVaeRef[0], activeVaeRef[1]],
              image: cnImageRef,
              strength: clampNum(Number(req.controlNet.strength), -10, 10),
              start_percent: clampNum(Number(req.controlNet.startPercent), 0, 1),
              end_percent: clampNum(Number(req.controlNet.endPercent), 0, 1)
            }
          };

          activeModelRef = [zcnApplyId, 0];
          if (samplerNodeId && cloned[samplerNodeId]?.inputs) {
            cloned[samplerNodeId].inputs.model = [activeModelRef[0], activeModelRef[1]];
          }
        }
      } else if (isAnimaEngine) {
        if (!this.detectedHasAnimaLLLiteApply) {
          const msg =
            "Aviso: Nó AnimaLLLiteApply não detectado nesta build do ComfyUI — atualize o ComfyUI ou instale kohya-ss/ComfyUI-Anima-LLLite no Manager (controle ignorado sem crash).";
          this.lastBuildWarnings.push(msg);
          console.warn(`[ComfyBridge] ${msg}`);
        } else if (activeModelRef) {
          const requestedPatch = (req.controlNet.modelName || "").trim();
          const defaultAnimaPatch = this.cachedModelPatches.find((p) => /anima-lllite/i.test(p));
          const patchName =
            requestedPatch &&
            (/anima-lllite/i.test(requestedPatch) || this.cachedModelPatches.includes(requestedPatch))
              ? requestedPatch
              : defaultAnimaPatch;

          if (!patchName) {
            const msg =
              "Aviso: Nenhum patch anima-lllite-*.safetensors encontrado em models/model_patches/ (controle Anima ignorado).";
            this.lastBuildWarnings.push(msg);
            console.warn(`[ComfyBridge] ${msg}`);
          } else {
            const patchLoaderId = allocId();
            cloned[patchLoaderId] = {
              class_type: "ModelPatchLoader",
              inputs: {
                name: patchName
              }
            };

            const cnImageRef = prepareControlGuideImage();
            const animaApplyId = allocId();
            cloned[animaApplyId] = {
              class_type: "AnimaLLLiteApply",
              inputs: {
                model: [activeModelRef[0], activeModelRef[1]],
                model_patch: [patchLoaderId, 0],
                image: cnImageRef,
                strength: clampNum(Number(req.controlNet.strength), -10, 10),
                start_percent: clampNum(Number(req.controlNet.startPercent), 0, 1),
                end_percent: clampNum(Number(req.controlNet.endPercent), 0, 1)
              }
            };

            activeModelRef = [animaApplyId, 0];
            if (samplerNodeId && cloned[samplerNodeId]?.inputs) {
              cloned[samplerNodeId].inputs.model = [activeModelRef[0], activeModelRef[1]];
            }
          }
        }
      } else if (
        !isUnetEngine &&
        req.controlNet.modelName?.trim() &&
        activePositiveRef &&
        activeNegativeRef
      ) {
        const resolvedCn = this.resolveControlNetModelName(req.controlNet.modelName);
        if (resolvedCn.redirectedFrom) {
          const msg = `ControlNet legado "${resolvedCn.redirectedFrom}" redirecionado automaticamente para "${resolvedCn.modelName}".`;
          this.lastBuildWarnings.push(msg);
          console.warn(`[ComfyBridge] ${msg}`);
        }
        const cnModelName = resolvedCn.modelName;

        const cnLoaderId = allocId();
        cloned[cnLoaderId] = {
          class_type: "ControlNetLoader",
          inputs: {
            control_net_name: cnModelName
          }
        };

        let cnRef: NodeLink = [cnLoaderId, 0];
        const requestedUnion = req.controlNet.unionType?.trim() || "auto";
        if (
          this.detectedUnionControlNetAvailable &&
          /promax|union/i.test(cnModelName) &&
          requestedUnion !== "auto" &&
          this.detectedUnionControlNetTypes.includes(requestedUnion)
        ) {
          const unionId = allocId();
          cloned[unionId] = {
            class_type: "SetUnionControlNetType",
            inputs: {
              control_net: cnRef,
              type: requestedUnion
            }
          };
          cnRef = [unionId, 0];
        }

        const cnImageRef = prepareControlGuideImage();

        const cnApplyId = allocId();
        const cnApplyInputs: Record<string, any> = {
          positive: [activePositiveRef[0], activePositiveRef[1]],
          negative: [activeNegativeRef[0], activeNegativeRef[1]],
          control_net: cnRef,
          image: cnImageRef,
          strength: clampNum(Number(req.controlNet.strength), 0, 10),
          start_percent: clampNum(Number(req.controlNet.startPercent), 0, 1),
          end_percent: clampNum(Number(req.controlNet.endPercent), 0, 1)
        };
        if (activeVaeRef) {
          cnApplyInputs.vae = [activeVaeRef[0], activeVaeRef[1]];
        }

        cloned[cnApplyId] = {
          class_type: "ControlNetApplyAdvanced",
          inputs: cnApplyInputs
        };

        activePositiveRef = [cnApplyId, 0];
        activeNegativeRef = [cnApplyId, 1];

        if (samplerNodeId && cloned[samplerNodeId]?.inputs) {
          cloned[samplerNodeId].inputs.positive = [activePositiveRef[0], activePositiveRef[1]];
          cloned[samplerNodeId].inputs.negative = [activeNegativeRef[0], activeNegativeRef[1]];
        }
      }
    }

    // === 4.5. Modo IMG2IMG (Remake / Troca de Estilo) & Inpaint Localizado com Máscara ===
    // Nota: no motor qwen_edit, o próprio workflow base_qwen_edit.json já conecta LoadImage -> TextEncodeQwenImageEditPlus + VAEEncode.
    if (
      !isQwenEditEngine &&
      req.workMode === "img2img" &&
      req.img2img?.sourceImagePath?.trim() &&
      samplerNodeId &&
      cloned[samplerNodeId]?.inputs &&
      activeVaeRef
    ) {
      const cfg = req.img2img;
      const sourceComfyName = resolveFilenamePlaceholder(cfg.sourceImagePath, uploadedImageMap);

      if (cfg.subMode === "remake") {
        const loadSrcId = allocId();
        cloned[loadSrcId] = {
          class_type: "LoadImage",
          inputs: {
            image: sourceComfyName
          }
        };

        let imgRef: NodeLink = [loadSrcId, 0];
        if (cfg.resizeMode === "target") {
          const scaleId = allocId();
          cloned[scaleId] = {
            class_type: "ImageScale",
            inputs: {
              image: [imgRef[0], imgRef[1]],
              upscale_method: "lanczos",
              width: Math.max(64, Math.round(Number(req.width) || 1024)),
              height: Math.max(64, Math.round(Number(req.height) || 1024)),
              crop: "center"
            }
          };
          imgRef = [scaleId, 0];
        }

        const vaeEncodeId = allocId();
        cloned[vaeEncodeId] = {
          class_type: "VAEEncode",
          inputs: {
            pixels: [imgRef[0], imgRef[1]],
            vae: [activeVaeRef[0], activeVaeRef[1]]
          }
        };

        cloned[samplerNodeId].inputs.latent_image = [vaeEncodeId, 0];
        cloned[samplerNodeId].inputs.denoise = clampNum(Number(cfg.denoise) || 0.5, 0.01, 1);
      } else if (cfg.subMode === "inpaint" && activePositiveRef && activeNegativeRef && currentImageRef) {
        // Exige máscara desenhada em execução real (permite placeholder no Preview JSON)
        if (!cfg.maskDataUrl?.trim() && uploadedImageMap) {
          throw new Error("Pinte a área desejada com o pincel antes de gerar no modo Inpaint.");
        }

        const maskComfyName = uploadedImageMap?.["__inpaint_mask__"] || "studio_inpaint_mask.png";

        const loadBaseImgId = allocId();
        cloned[loadBaseImgId] = {
          class_type: "LoadImage",
          inputs: {
            image: sourceComfyName
          }
        };

        const loadMaskImgId = allocId();
        cloned[loadMaskImgId] = {
          class_type: "LoadImage",
          inputs: {
            image: maskComfyName
          }
        };

        const imgToMaskId = allocId();
        cloned[imgToMaskId] = {
          class_type: "ImageToMask",
          inputs: {
            image: [loadMaskImgId, 0],
            channel: "red"
          }
        };

        const cropId = allocId();
        cloned[cropId] = {
          class_type: "InpaintCropImproved",
          inputs: {
            image: [loadBaseImgId, 0],
            mask: [imgToMaskId, 0],
            downscale_algorithm: "bilinear",
            upscale_algorithm: "bicubic",
            preresize: true,
            preresize_mode: "ensure minimum resolution",
            preresize_min_width: 1024,
            preresize_min_height: 1024,
            preresize_max_width: 16384,
            preresize_max_height: 16384,
            mask_fill_holes: true,
            mask_expand_pixels: Math.max(0, Math.min(256, Math.round(Number(cfg.maskExpandPixels) || 0))),
            mask_invert: Boolean(cfg.maskInvert),
            mask_blend_pixels: Math.max(
              0,
              Math.min(256, Math.round(Number.isFinite(Number(cfg.maskBlendPixels)) ? Number(cfg.maskBlendPixels) : 32))
            ),
            mask_hipass_filter: 0.1,
            extend_for_outpainting: false,
            extend_up_factor: 1,
            extend_down_factor: 1,
            extend_left_factor: 1,
            extend_right_factor: 1,
            context_from_mask_extend_factor: clampNum(Number(cfg.contextFactor) || 2.0, 1, 10),
            output_resize_to_target_size: true,
            output_target_width: 1024,
            output_target_height: 1024,
            output_padding: "32",
            device_mode: "gpu (much faster)"
          }
        };

        const inpaintCondId = allocId();
        cloned[inpaintCondId] = {
          class_type: "InpaintModelConditioning",
          inputs: {
            positive: [activePositiveRef[0], activePositiveRef[1]],
            negative: [activeNegativeRef[0], activeNegativeRef[1]],
            vae: [activeVaeRef[0], activeVaeRef[1]],
            pixels: [cropId, 1],
            mask: [cropId, 2],
            noise_mask: true
          }
        };

        cloned[samplerNodeId].inputs.positive = [inpaintCondId, 0];
        cloned[samplerNodeId].inputs.negative = [inpaintCondId, 1];
        cloned[samplerNodeId].inputs.latent_image = [inpaintCondId, 2];
        cloned[samplerNodeId].inputs.denoise = clampNum(Number(cfg.denoise) || 0.42, 0.01, 1);

        const stitchId = allocId();
        cloned[stitchId] = {
          class_type: "InpaintStitchImproved",
          inputs: {
            stitcher: [cropId, 0],
            inpainted_image: [currentImageRef[0], currentImageRef[1]]
          }
        };
        currentImageRef = [stitchId, 0];

        if (cfg.colorMatchAfterInpaint && this.detectedColorMatchAvailable) {
          const cmId = allocId();
          const cmStrength = Number.isFinite(Number(cfg.colorMatchStrength))
            ? clampNum(Number(cfg.colorMatchStrength), 0, 10)
            : 0.15;
          cloned[cmId] = {
            class_type: "ColorMatch",
            inputs: {
              image_ref: [loadBaseImgId, 0],
              image_target: [currentImageRef[0], currentImageRef[1]],
              method: "mkl",
              strength: cmStrength,
              multithread: true
            }
          };
          currentImageRef = [cmId, 0];
        }
      }
    }

    // === 5. Módulo Opcional HiRes Fix + UltimateSDUpscale + ColorMatch ===
    if (
      req.hiresFix?.enabled &&
      req.hiresFix.upscaler?.trim() &&
      this.detectedUpscaleAvailable &&
      currentImageRef &&
      activeModelRef &&
      activePositiveRef &&
      activeNegativeRef &&
      activeVaeRef
    ) {
      const resolvedUpscaler = this.resolveUpscalerModelName(req.hiresFix.upscaler);
      if (!resolvedUpscaler.modelName) {
        const msg = `Aviso: HiRes Fix ignorado pois o upscaler "${req.hiresFix.upscaler.trim()}" não foi encontrado e nenhum upscaler está disponível no ComfyUI.`;
        this.lastBuildWarnings.push(msg);
        console.warn(`[ComfyBridge] ${msg}`);
      } else {
        if (resolvedUpscaler.fallbackFrom) {
          const msg = `Aviso: Upscaler legado "${resolvedUpscaler.fallbackFrom}" não encontrado no ComfyUI; substituído automaticamente por "${resolvedUpscaler.modelName}".`;
          this.lastBuildWarnings.push(msg);
          console.warn(`[ComfyBridge] ${msg}`);
        }
        const preUpscaleImageRef: NodeLink = [currentImageRef[0], currentImageRef[1]];

        const upscaleModelId = allocId();
        cloned[upscaleModelId] = {
          class_type: "UpscaleModelLoader",
          inputs: {
            model_name: resolvedUpscaler.modelName
          }
        };

        const usdUpscaleId = allocId();
        cloned[usdUpscaleId] = {
          class_type: "UltimateSDUpscale",
          inputs: {
            image: [currentImageRef[0], currentImageRef[1]],
            model: [activeModelRef[0], activeModelRef[1]],
            positive: [activePositiveRef[0], activePositiveRef[1]],
            negative: [activeNegativeRef[0], activeNegativeRef[1]],
            vae: [activeVaeRef[0], activeVaeRef[1]],
            upscale_by: clampNum(Number(req.hiresFix.upscaleBy) || 1.5, 0.05, 4),
            seed: Math.max(0, Math.floor(Number(req.seed) || 0)),
            steps: Math.max(1, Math.round(Number(req.hiresFix.steps) || 16)),
            cfg: Math.max(0, Number(req.cfg) || 6.0),
            sampler_name: req.sampler,
            scheduler: req.scheduler,
            denoise: clampNum(Number(req.hiresFix.denoise) || 0.25, 0.01, 1),
            upscale_model: [upscaleModelId, 0],
            mode_type: "Linear",
            tile_width: 1024,
            tile_height: 1024,
            mask_blur: 8,
            tile_padding: 64,
            seam_fix_mode: "None",
            seam_fix_denoise: 1,
            seam_fix_width: 64,
            seam_fix_mask_blur: 8,
            seam_fix_padding: 16,
            force_uniform_tiles: true,
            tiled_decode: false,
            batch_size: 1
          }
        };

        currentImageRef = [usdUpscaleId, 0];

        if (req.hiresFix.colorMatchEnabled && this.detectedColorMatchAvailable) {
          const colorMatchId = allocId();
          const cmStrength = Number.isFinite(Number(req.hiresFix.colorMatchStrength))
            ? clampNum(Number(req.hiresFix.colorMatchStrength), 0, 10)
            : 0.35;
          cloned[colorMatchId] = {
            class_type: "ColorMatch",
            inputs: {
              image_ref: [preUpscaleImageRef[0], preUpscaleImageRef[1]],
              image_target: [currentImageRef[0], currentImageRef[1]],
              method: "mkl",
              strength: cmStrength,
              multithread: true
            }
          };
          currentImageRef = [colorMatchId, 0];
        }
      }
    }

    // === 6. Pós-Processamento Opcional: Suíte Completa de 24 Detailers (BBOX+SAM / SEGM Nativo) ===
    if (
      (req.detailer || pendingFaceDetailerIpAdapter) &&
      currentImageRef &&
      activeModelRef &&
      activeClipRef &&
      activeVaeRef &&
      detailerPositiveRef &&
      detailerNegativeRef
    ) {
      // Ordem anatômica: corpo/roupas/cabeça primeiro, detalhes finos (rosto/olhos/boca/unhas/mamilos) depois
      const passOrder: DetailerPassKey[] = [
        "person",
        "clothes",
        "footwear",
        "head_hair",
        "hair",
        "face",
        "eyes",
        "nose_tzone",
        "mouth_lips",
        "teeth",
        "glasses",
        "animal_ears",
        "jewelry",
        "tattoo",
        "hands",
        "nails",
        "armpit",
        "feet",
        "anime_nsfw_aio",
        "breasts",
        "nipples",
        "ass",
        "vagina",
        "penis"
      ];
      const defaultDenoiseByPass: Record<DetailerPassKey, number> = {
        person: 0.4,
        clothes: 0.45,
        footwear: 0.4,
        head_hair: 0.4,
        hair: 0.42,
        face: 0.38,
        eyes: 0.35,
        nose_tzone: 0.32,
        mouth_lips: 0.34,
        teeth: 0.32,
        glasses: 0.34,
        animal_ears: 0.38,
        jewelry: 0.3,
        tattoo: 0.3,
        hands: 0.42,
        nails: 0.3,
        armpit: 0.36,
        feet: 0.42,
        anime_nsfw_aio: 0.45,
        breasts: 0.45,
        nipples: 0.42,
        ass: 0.45,
        vagina: 0.45,
        penis: 0.45
      };

      // Retrocompatibilidade com presets/pedidos antigos que usavam "nose" e "lips"
      const rawDetailerMap = (req.detailer ?? {}) as unknown as Record<string, any>;
      const getPassConfig = (passKey: DetailerPassKey) => {
        if (rawDetailerMap[passKey]) return rawDetailerMap[passKey];
        if (passKey === "nose_tzone" && rawDetailerMap["nose"]) return rawDetailerMap["nose"];
        if (passKey === "mouth_lips" && rawDetailerMap["lips"]) return rawDetailerMap["lips"];
        return undefined;
      };

      // Blindagem: valida estritamente contra os detectores existentes em system.detectors (cachedDetectors)
      const resolveExistingDetectorName = (requested: string): string | null => {
        const clean = requested.trim();
        if (!clean) return null;
        if (!this.cachedDetectorsLoaded && this.cachedDetectors.length === 0) {
          return clean;
        }
        if (this.cachedDetectors.includes(clean)) return clean;
        const norm = clean.replace(/\\/g, "/").toLowerCase();
        const exactNorm = this.cachedDetectors.find(
          (d) => d.replace(/\\/g, "/").toLowerCase() === norm
        );
        return exactNorm ?? null;
      };

      const resolvedActivePasses: Array<{
        passKey: DetailerPassKey;
        pass: NonNullable<GenerationRequest["detailer"]>[DetailerPassKey];
        detectorName: string;
        isSegm: boolean;
      }> = [];

      for (const passKey of passOrder) {
        const pass = getPassConfig(passKey);
        if (!pass || !pass.enabled || !pass.detector?.trim()) continue;
        const resolvedName = resolveExistingDetectorName(pass.detector);
        if (!resolvedName) {
          const msg = `Aviso: Detailer "${passKey}" ignorado automaticamente pois o modelo "${pass.detector.trim()}" não existe em system.detectors.`;
          this.lastBuildWarnings.push(msg);
          console.warn(`[ComfyBridge] ${msg}`);
          continue;
        }
        const isSegm = resolvedName.replace(/\\/g, "/").toLowerCase().startsWith("segm/");
        resolvedActivePasses.push({
          passKey,
          pass,
          detectorName: resolvedName,
          isSegm
        });
      }

      // Garante automaticamente 1 passe de FaceDetailer de Rosto quando IP-Adapter está em modo 'face_detailer_only'
      if (pendingFaceDetailerIpAdapter && !resolvedActivePasses.some((p) => p.passKey === "face")) {
        const isAnimeFamily =
          req.metadata?.family === "illustrious" ||
          req.metadata?.family === "noobai" ||
          req.metadata?.family === "pony" ||
          req.metadata?.family === "anima";
        const preferredDetectors = isAnimeFamily
          ? ["segm/Anzhc Face seg 640 v4 y11n.pt", "bbox/yolov8x6_animeface.pt", "bbox/face_yolov9c.pt"]
          : ["bbox/face_yolov9c.pt", "segm/Anzhc Face seg 640 v4 y11n.pt", "bbox/yolov8x6_animeface.pt"];
        let chosenDetector: string | null = null;
        for (const cand of preferredDetectors) {
          const hit = resolveExistingDetectorName(cand);
          if (hit) {
            chosenDetector = hit;
            break;
          }
        }
        if (!chosenDetector && this.cachedDetectors.length > 0) {
          chosenDetector =
            this.cachedDetectors.find((d) => /face/i.test(d)) ?? this.cachedDetectors[0];
        }
        if (!chosenDetector) {
          chosenDetector = preferredDetectors[0];
        }
        resolvedActivePasses.unshift({
          passKey: "face",
          pass: {
            enabled: true,
            detector: chosenDetector,
            denoise: 0.48,
            steps: Math.min(20, Math.max(14, Math.round(Number(req.steps) * 0.7) || 16)),
            cfg: Math.max(1, Number(req.cfg) || 5.5),
            guideSize: 512,
            bboxThreshold: 0.5,
            feather: 10
          },
          detectorName: chosenDetector,
          isSegm: chosenDetector.replace(/\\/g, "/").toLowerCase().startsWith("segm/")
        });
      }

      if (resolvedActivePasses.length > 0) {
        // Só instancia o SAMLoader compartilhado quando ao menos 1 slot ativo usar modelo bbox/
        const needsSamForBbox = resolvedActivePasses.some((item) => !item.isSegm);
        let samNodeId: string | null = null;
        if (needsSamForBbox && this.detectedSamAvailable) {
          const requestedSam = normalizeLegacySamModel(req.samModelName);
          const validSam =
            requestedSam && (this.detectedSamModels.length === 0 || this.detectedSamModels.includes(requestedSam))
              ? requestedSam
              : this.detectedSamModels.includes("sam_vit_l_0b3195.pth")
                ? "sam_vit_l_0b3195.pth"
                : this.detectedSamModels.includes("sam_vit_b_01ec64.pth")
                  ? "sam_vit_b_01ec64.pth"
                  : this.detectedSamModel || this.detectedSamModels[0] || "sam_vit_b_01ec64.pth";
          const requestedDeviceMode = (req.samDeviceMode ?? "").trim();
          const validDeviceMode =
            requestedDeviceMode && this.detectedSamDeviceModes.includes(requestedDeviceMode)
              ? requestedDeviceMode
              : "AUTO";

          samNodeId = allocId();
          cloned[samNodeId] = {
            class_type: "SAMLoader",
            inputs: {
              model_name: validSam,
              device_mode: validDeviceMode
            }
          };
        }

        const safeBaseSeed = Math.max(0, Math.floor(Number(req.seed) || 0));

        // === Detailer SDXL Cross-Engine (Checkpoint SDXL dedicado + LoRA DMD2 4-step opcional + 2 Passes) ===
        const useCrossEngine = Boolean(
          req.crossEngineDetailer?.enabled && req.crossEngineDetailer.checkpointName?.trim()
        );
        let detModelRef: NodeLink = [activeModelRef[0], activeModelRef[1]];
        let detClipRef: NodeLink = [activeClipRef[0], activeClipRef[1]];
        let detVaeRef: NodeLink = [activeVaeRef[0], activeVaeRef[1]];
        let detBasePosRef: NodeLink = [detailerPositiveRef[0], detailerPositiveRef[1]];
        let detBaseNegRef: NodeLink = [detailerNegativeRef[0], detailerNegativeRef[1]];
        let useCrossDmd2 = false;
        const useCrossTwoPass = Boolean(useCrossEngine && req.crossEngineDetailer?.twoPass);

        if (useCrossEngine && req.crossEngineDetailer) {
          const crossCkptId = allocId();
          cloned[crossCkptId] = {
            class_type: "CheckpointLoaderSimple",
            inputs: {
              ckpt_name: req.crossEngineDetailer.checkpointName.trim()
            }
          };
          detModelRef = [crossCkptId, 0];
          detClipRef = [crossCkptId, 1];
          detVaeRef = [crossCkptId, 2];

          const dmd2Available = Boolean(this.detectedDmd2Lora);
          if (req.crossEngineDetailer.useDmd2Lora && dmd2Available && this.detectedDmd2Lora) {
            const dmd2Id = allocId();
            cloned[dmd2Id] = {
              class_type: "LoraLoader",
              inputs: {
                model: [detModelRef[0], detModelRef[1]],
                clip: [detClipRef[0], detClipRef[1]],
                lora_name: this.detectedDmd2Lora,
                strength_model: 1.0,
                strength_clip: 1.0
              }
            };
            detModelRef = [dmd2Id, 0];
            detClipRef = [dmd2Id, 1];
            useCrossDmd2 = true;
          }

          const crossPosText =
            req.positivePrompt?.trim() || "detailed natural skin texture, high detail, photorealistic";
          const crossNegText =
            req.negativePrompt?.trim() ||
            "worst quality, low quality, blurry, deformed, bad anatomy, plastic skin, jpeg artifacts";

          const crossPosId = allocId();
          cloned[crossPosId] = {
            class_type: "CLIPTextEncode",
            inputs: {
              text: crossPosText,
              clip: [detClipRef[0], detClipRef[1]]
            }
          };
          const crossNegId = allocId();
          cloned[crossNegId] = {
            class_type: "CLIPTextEncode",
            inputs: {
              text: crossNegText,
              clip: [detClipRef[0], detClipRef[1]]
            }
          };
          detBasePosRef = [crossPosId, 0];
          detBaseNegRef = [crossNegId, 0];
        }

        for (let i = 0; i < resolvedActivePasses.length; i++) {
          const { passKey, pass, detectorName, isSegm } = resolvedActivePasses[i];

          const detNodeId = allocId();
          cloned[detNodeId] = {
            class_type: "UltralyticsDetectorProvider",
            inputs: {
              model_name: detectorName
            }
          };

          // Se IP-Adapter estiver em modo 'face_detailer_only', injeta IPAdapterAdvanced exclusivamente no model do FaceDetailer de Rosto
          let passModelRef: NodeLink = [detModelRef[0], detModelRef[1]];
          if (passKey === "face" && pendingFaceDetailerIpAdapter && !useCrossEngine) {
            const ipaFaceLoaderId = allocId();
            cloned[ipaFaceLoaderId] = {
              class_type: "IPAdapterModelLoader",
              inputs: {
                ipadapter_file: pendingFaceDetailerIpAdapter.modelName
              }
            };
            const ipaFaceClipId = allocId();
            cloned[ipaFaceClipId] = {
              class_type: "CLIPVisionLoader",
              inputs: {
                clip_name: pendingFaceDetailerIpAdapter.clipVision
              }
            };
            const ipaFaceImgId = allocId();
            cloned[ipaFaceImgId] = {
              class_type: "LoadImage",
              inputs: {
                image: resolveFilenamePlaceholder(pendingFaceDetailerIpAdapter.imagePath, uploadedImageMap)
              }
            };
            const ipaFaceApplyId = allocId();
            cloned[ipaFaceApplyId] = {
              class_type: "IPAdapterAdvanced",
              inputs: {
                model: [detModelRef[0], detModelRef[1]],
                ipadapter: [ipaFaceLoaderId, 0],
                image: [ipaFaceImgId, 0],
                weight: pendingFaceDetailerIpAdapter.weight,
                weight_type: "linear",
                combine_embeds: "concat",
                start_at: pendingFaceDetailerIpAdapter.startAt,
                end_at: pendingFaceDetailerIpAdapter.endAt,
                embeds_scaling: "V only",
                clip_vision: [ipaFaceClipId, 0]
              }
            };
            passModelRef = [ipaFaceApplyId, 0];
          }

          let passPositiveRef: NodeLink = [detBasePosRef[0], detBasePosRef[1]];
          if (pass.promptOverride?.trim()) {
            const overrideEncodeId = allocId();
            cloned[overrideEncodeId] = {
              class_type: "CLIPTextEncode",
              inputs: {
                text: pass.promptOverride.trim(),
                clip: [detClipRef[0], detClipRef[1]]
              }
            };
            passPositiveRef = [overrideEncodeId, 0];
          }

          const defaultDenoise = defaultDenoiseByPass[passKey];

          // Conecta SEGM_DETECTOR (saída 1) para modelos segm/ (sem SAM), ou SAMLoader opcional para modelos bbox/
          const attachDetectorMaskInputs = (inputs: Record<string, any>) => {
            inputs.bbox_detector = [detNodeId, 0];
            if (isSegm) {
              inputs.segm_detector_opt = [detNodeId, 1];
            } else if (samNodeId) {
              inputs.sam_model_opt = [samNodeId, 0];
            }
          };

          if (useCrossEngine) {
            const crossSteps = useCrossDmd2 ? 8 : 20;
            const crossCfg = useCrossDmd2 ? 1.0 : 5.0;
            const crossSampler = useCrossDmd2 ? "lcm" : "euler_ancestral";
            const crossScheduler = useCrossDmd2 ? "exponential" : "normal";
            const rawGuide = Number(pass.guideSize) || 1024;
            const crossGuideSize = clampNum(rawGuide <= 512 ? 1024 : rawGuide, 512, 1280);
            const crossMaxSize = Math.max(1024, crossGuideSize);

            const makeCrossDetailerInputs = (
              imgIn: NodeLink,
              denoiseVal: number,
              seedVal: number,
              dilationVal: number,
              featherVal: number
            ): Record<string, any> => {
              const inputs: Record<string, any> = {
                image: [imgIn[0], imgIn[1]],
                model: [detModelRef[0], detModelRef[1]],
                clip: [detClipRef[0], detClipRef[1]],
                vae: [detVaeRef[0], detVaeRef[1]],
                guide_size: crossGuideSize,
                guide_size_for: true,
                max_size: crossMaxSize,
                seed: seedVal,
                steps: crossSteps,
                cfg: crossCfg,
                sampler_name: crossSampler,
                scheduler: crossScheduler,
                positive: passPositiveRef,
                negative: [detBaseNegRef[0], detBaseNegRef[1]],
                denoise: denoiseVal,
                feather: featherVal,
                noise_mask: true,
                force_inpaint: true,
                bbox_threshold: Math.max(0.05, Math.min(1, Number(pass.bboxThreshold) || 0.5)),
                bbox_dilation: dilationVal,
                bbox_crop_factor: 3,
                sam_detection_hint: "center-1",
                sam_dilation: 0,
                sam_threshold: 0.93,
                sam_bbox_expansion: 0,
                sam_mask_hint_threshold: 0.7,
                sam_mask_hint_use_negative: "False",
                drop_size: 10,
                wildcard: "",
                cycle: 1
              };
              attachDetectorMaskInputs(inputs);
              return inputs;
            };

            if (useCrossTwoPass) {
              const pass1Id = allocId();
              cloned[pass1Id] = {
                class_type: "FaceDetailer",
                inputs: makeCrossDetailerInputs(
                  currentImageRef,
                  0.55,
                  safeBaseSeed + i * 2 + 1,
                  70,
                  35
                )
              };
              const pass2Id = allocId();
              cloned[pass2Id] = {
                class_type: "FaceDetailer",
                inputs: makeCrossDetailerInputs(
                  [pass1Id, 0],
                  0.3,
                  safeBaseSeed + i * 2 + 2,
                  70,
                  35
                )
              };
              currentImageRef = [pass2Id, 0];
            } else {
              const singleId = allocId();
              cloned[singleId] = {
                class_type: "FaceDetailer",
                inputs: makeCrossDetailerInputs(
                  currentImageRef,
                  Math.max(0.01, Math.min(1, Number(pass.denoise) || defaultDenoise)),
                  safeBaseSeed + i + 1,
                  32,
                  Math.max(15, Math.round(Number(pass.feather ?? 15)))
                )
              };
              currentImageRef = [singleId, 0];
            }
            continue;
          }

          const detailerNodeId = allocId();
          const guideSize = Math.max(64, Math.min(16384, Number(pass.guideSize) || 512));
          const featherVal = Math.max(0, Math.min(1024, Math.round(Number(pass.feather ?? 5))));
          const detailerInputs: Record<string, any> = {
            image: [currentImageRef[0], currentImageRef[1]],
            model: [passModelRef[0], passModelRef[1]],
            clip: [detClipRef[0], detClipRef[1]],
            vae: [detVaeRef[0], detVaeRef[1]],
            guide_size: guideSize,
            guide_size_for: true,
            max_size: Math.max(1024, guideSize),
            seed: safeBaseSeed + i + 1,
            steps: Math.max(1, Math.round(Number(pass.steps) || 20)),
            cfg: Math.max(0, Number(pass.cfg) || 6.0),
            sampler_name: req.sampler,
            scheduler: req.scheduler,
            positive: passPositiveRef,
            negative: [detBaseNegRef[0], detBaseNegRef[1]],
            denoise: Math.max(0.01, Math.min(1, Number(pass.denoise) || defaultDenoise)),
            feather: featherVal,
            noise_mask: true,
            force_inpaint: true,
            bbox_threshold: Math.max(0.05, Math.min(1, Number(pass.bboxThreshold) || 0.5)),
            bbox_dilation: 10,
            bbox_crop_factor: 3,
            sam_detection_hint: "center-1",
            sam_dilation: 0,
            sam_threshold: 0.93,
            sam_bbox_expansion: 0,
            sam_mask_hint_threshold: 0.7,
            sam_mask_hint_use_negative: "False",
            drop_size: 10,
            wildcard: "",
            cycle: 1
          };

          attachDetectorMaskInputs(detailerInputs);

          cloned[detailerNodeId] = {
            class_type: "FaceDetailer",
            inputs: detailerInputs
          };

          currentImageRef = [detailerNodeId, 0];
        }
      }
    }

    // === 6.4. Pós-Processamento Opcional: Gradação de Cor Cinematográfica (LUT .cube) ===
    // Roda após Detailers / HiRes Fix e ANTES do Film Grain e do RMBG (para não tingir transparência Alpha no Sprite PNG)
    if (req.lut?.enabled && req.lut.fileName?.trim() && currentImageRef) {
      const lutClass = this.detectedLutNodeType;
      const requestedLut = req.lut.fileName.trim();
      const validLut =
        this.detectedLuts.length === 0
          ? requestedLut
          : this.detectedLuts.includes(requestedLut)
            ? requestedLut
            : null;

      if (lutClass && validLut) {
        const strength = clampNum(Number(req.lut.strength ?? 0.7), 0, 1);
        const lutNodeId = allocId();

        if (lutClass === "ProPostApplyLUT") {
          cloned[lutNodeId] = {
            class_type: "ProPostApplyLUT",
            inputs: {
              image: [currentImageRef[0], currentImageRef[1]],
              lut_name: validLut,
              strength: Number(strength.toFixed(2)),
              log: false
            }
          };
        } else if (lutClass === "LayerColor: LUT Apply") {
          cloned[lutNodeId] = {
            class_type: "LayerColor: LUT Apply",
            inputs: {
              image: [currentImageRef[0], currentImageRef[1]],
              LUT: validLut,
              color_space: "linear",
              strength: Math.round(strength * 100)
            }
          };
        } else {
          cloned[lutNodeId] = {
            class_type: "ImageApplyLUT+",
            inputs: {
              image: [currentImageRef[0], currentImageRef[1]],
              lut_file: validLut,
              gamma_correction: true,
              clip_values: true,
              strength: Number(strength.toFixed(2))
            }
          };
        }
        currentImageRef = [lutNodeId, 0];
      } else if (!lutClass) {
        this.lastBuildWarnings.push(
          "Aviso: LUT cinematográfico ignorado pois nenhum nó de aplicação de LUT foi detectado no ComfyUI."
        );
      } else {
        this.lastBuildWarnings.push(
          `Aviso: Arquivo LUT '${requestedLut}' não encontrado no ComfyUI (${lutClass}).`
        );
      }
    }

    // === 6.5. Pós-Processamento Analógico Opcional: Film Grain (Kodak Portra) ===
    if (req.filmGrain?.enabled && currentImageRef) {
      const grainClass = this.detectedFilmGrainNode;
      if (grainClass) {
        const intensity = clampNum(Number(req.filmGrain.intensity) || 0.18, 0.01, 1.0);
        const grainSize = clampNum(Number(req.filmGrain.size) || 1.0, 0.2, 5.0);
        const grainSeed = Math.max(1, Math.floor(Number(req.seed) || 1));
        const grainNodeId = allocId();

        if (grainClass === "ProPostFilmGrain") {
          cloned[grainNodeId] = {
            class_type: "ProPostFilmGrain",
            inputs: {
              image: [currentImageRef[0], currentImageRef[1]],
              gray_scale: false,
              grain_type: "Fine",
              grain_sat: 0.5,
              grain_power: Number(intensity.toFixed(2)),
              shadows: 0.2,
              highs: 0.2,
              scale: Number(grainSize.toFixed(2)),
              sharpen: 0,
              src_gamma: 1.0,
              seed: grainSeed
            }
          };
        } else if (grainClass === "LayerFilter: AddGrain") {
          cloned[grainNodeId] = {
            class_type: "LayerFilter: AddGrain",
            inputs: {
              image: [currentImageRef[0], currentImageRef[1]],
              grain_power: Number(intensity.toFixed(2)),
              grain_scale: Number(grainSize.toFixed(1)),
              grain_sat: 0.5
            }
          };
        } else if (grainClass === "Image Film Grain") {
          cloned[grainNodeId] = {
            class_type: "Image Film Grain",
            inputs: {
              image: [currentImageRef[0], currentImageRef[1]],
              density: 0.5,
              intensity: Number(intensity.toFixed(2)),
              highlights: 1.0,
              supersample_factor: 2
            }
          };
        } else {
          cloned[grainNodeId] = {
            class_type: "FilmGrain",
            inputs: {
              image: [currentImageRef[0], currentImageRef[1]],
              intensity: Math.round(intensity * 100),
              grain_size: Number(Math.max(0.5, grainSize * 1.5).toFixed(1)),
              monochrome: false,
              apply_type: "apply_all"
            }
          };
        }
        currentImageRef = [grainNodeId, 0];
      } else {
        this.lastBuildWarnings.push(
          "Aviso: Film Grain ignorado pois nenhum nó de Film Grain foi detectado no ComfyUI."
        );
      }
    }

    // === 7. Pós-Processamento Opcional: Modo Sprite PNG (ComfyUI-RMBG 2.0 / BiRefNet-HR / LayerMask Legado) ===
    const spriteEnabled = Boolean(req.spriteCutout?.enabled || req.spriteMode);
    if (spriteEnabled && saveNodeId && currentImageRef) {
      if (req.spriteCutout?.keepOriginal) {
        const originalSaveId = allocId();
        cloned[originalSaveId] = {
          class_type: "SaveImage",
          inputs: {
            images: [currentImageRef[0], currentImageRef[1]],
            filename_prefix: `${basePrefix}_original`
          }
        };
      }

      const rawEngine = req.spriteRemover?.engine;
      const requestedEngine =
        rawEngine && !/rmbg[-_\s]?3/i.test(rawEngine)
          ? rawEngine
          : this.detectedHasComfyRmbg
            ? "rmbg_20"
            : "rmbg_14_legacy";

      const rmbgNodeId = allocId();
      const refineFg = req.spriteRemover?.refineForeground ?? true;
      const unloadModel = req.spriteRemover?.unloadModel ?? true;
      const sensitivity = clampNum(Number(req.spriteRemover?.sensitivity ?? 1.0), 0, 1);
      const rawProcessRes = Number(req.spriteRemover?.processRes ?? 1024);
      const processRes = clampNum(Math.round(rawProcessRes / 128) * 128, 256, 2048);

      const useModernRmbg =
        (requestedEngine === "rmbg_20" || requestedEngine === "ben2" || requestedEngine === "ben3") &&
        this.detectedHasComfyRmbg;
      const useModernBirefnet =
        requestedEngine === "birefnet_hr" && this.detectedBirefnetModels.length > 0;

      if (useModernRmbg) {
        const desiredModel =
          requestedEngine === "ben3"
            ? "BEN3"
            : requestedEngine === "ben2"
              ? "BEN2"
              : "RMBG-2.0";
        const resolvedModel = this.detectedRmbgModels.includes(desiredModel)
          ? desiredModel
          : this.detectedRmbgModels.includes("RMBG-2.0")
            ? "RMBG-2.0"
            : this.detectedRmbgModels[0] ?? "RMBG-2.0";

        cloned[rmbgNodeId] = {
          class_type: "RMBG",
          inputs: {
            image: [currentImageRef[0], currentImageRef[1]],
            model: resolvedModel,
            sensitivity,
            process_res: processRes,
            mask_blur: 0,
            mask_offset: 0,
            invert_output: false,
            refine_foreground: refineFg,
            unload_model: unloadModel,
            background: "Alpha",
            background_color: "#222222"
          }
        };
        currentImageRef = [rmbgNodeId, 0];
      } else if (useModernBirefnet) {
        const resolvedModel = this.detectedBirefnetModels.includes("BiRefNet-HR")
          ? "BiRefNet-HR"
          : this.detectedBirefnetModels.includes("BiRefNet-general")
            ? "BiRefNet-general"
            : this.detectedBirefnetModels[0] ?? "BiRefNet-HR";

        cloned[rmbgNodeId] = {
          class_type: "BiRefNetRMBG",
          inputs: {
            image: [currentImageRef[0], currentImageRef[1]],
            model: resolvedModel,
            sensitivity,
            mask_blur: 0,
            mask_offset: 0,
            invert_output: false,
            refine_foreground: refineFg,
            unload_model: unloadModel,
            background: "Alpha",
            background_color: "#222222"
          }
        };
        currentImageRef = [rmbgNodeId, 0];
      } else {
        const rmbgClass = this.detectedRmbgNode ?? "LayerMask: RmBgUltra V2";

        if (rmbgClass === "LayerMask: RmBgUltra V2") {
          const requestedEdge = (req.spriteCutout?.edgeDetail ?? "PyMatting").trim();
          const isDirectNoDetail = requestedEdge.toLowerCase() === "none";
          const detailMethod = isDirectNoDetail
            ? "PyMatting"
            : requestedEdge && this.detectedRmbgDetailMethods.includes(requestedEdge)
              ? requestedEdge
              : this.detectedRmbgDetailMethods.includes("PyMatting")
                ? "PyMatting"
                : this.detectedRmbgDetailMethods[0] ?? "PyMatting";

          cloned[rmbgNodeId] = {
            class_type: "LayerMask: RmBgUltra V2",
            inputs: {
              image: [currentImageRef[0], currentImageRef[1]],
              detail_method: detailMethod,
              detail_erode: 4,
              detail_dilate: 4,
              black_point: 0.05,
              white_point: 0.98,
              process_detail: !isDirectNoDetail,
              device: "cuda",
              max_megapixels: 4
            }
          };
          // Output 0 ("image") já retorna PNG RGBA transparente pronto para SaveImage
          currentImageRef = [rmbgNodeId, 0];
        } else if (rmbgClass === "LayerMask: RemBgUltra") {
          cloned[rmbgNodeId] = {
            class_type: "LayerMask: RemBgUltra",
            inputs: {
              image: [currentImageRef[0], currentImageRef[1]],
              detail_range: 8,
              black_point: 0.01,
              white_point: 0.99,
              process_detail: true
            }
          };
          currentImageRef = [rmbgNodeId, 0];
        } else if (rmbgClass === "easy imageRemBg") {
          cloned[rmbgNodeId] = {
            class_type: "easy imageRemBg",
            inputs: {
              images: [currentImageRef[0], currentImageRef[1]],
              rem_mode: "RMBG-1.4",
              image_output: "Hide",
              save_prefix: `${basePrefix}_rmbg_tmp`,
              add_background: "none"
            }
          };
          currentImageRef = [rmbgNodeId, 0];
        } else {
          // Fallback genérico para nós que retornam apenas MASK
          cloned[rmbgNodeId] = {
            class_type: rmbgClass,
            inputs: {
              image: [currentImageRef[0], currentImageRef[1]]
            }
          };
          if (this.detectedRmbgReturnsImage) {
            currentImageRef = [rmbgNodeId, 0];
          } else {
            const invertId = allocId();
            cloned[invertId] = {
              class_type: "InvertMask",
              inputs: {
                mask: [rmbgNodeId, 0]
              }
            };
            const joinId = allocId();
            cloned[joinId] = {
              class_type: "JoinImageWithAlpha",
              inputs: {
                image: [currentImageRef[0], currentImageRef[1]],
                alpha: [invertId, 0]
              }
            };
            currentImageRef = [joinId, 0];
          }
        }
      }

      cloned[saveNodeId].inputs.images = [currentImageRef[0], currentImageRef[1]];
      cloned[saveNodeId].inputs.filename_prefix = `${basePrefix}_sprite`;
    } else if (saveNodeId && currentImageRef) {
      cloned[saveNodeId].inputs.images = [currentImageRef[0], currentImageRef[1]];
    }

    return cloned;
  }

  private makeImageUrl(img: { filename: string; subfolder?: string; type?: string }): string {
    const params = new URLSearchParams({
      filename: img.filename,
      subfolder: img.subfolder ?? "",
      type: img.type ?? "output"
    });
    return `${this.baseUrl}/view?${params.toString()}`;
  }

  private async fetchImagesFromHistory(promptId: string, seed: number): Promise<GeneratedImageInfo[]> {
    const res = await this.guard.guardedFetch(`${this.baseUrl}/history/${promptId}`);
    if (!res.ok) return [];
    const data = (await res.json()) as any;
    const outputs = data?.[promptId]?.outputs ?? {};
    const collected: GeneratedImageInfo[] = [];

    for (const nodeOut of Object.values(outputs) as any[]) {
      if (Array.isArray(nodeOut?.images)) {
        for (const img of nodeOut.images) {
          collected.push({
            filename: img.filename,
            subfolder: img.subfolder ?? "",
            type: img.type ?? "output",
            url: this.makeImageUrl(img),
            seed,
            timestamp: new Date().toLocaleTimeString("pt-BR")
          });
        }
      }
    }
    return collected;
  }

  public async generate(
    req: GenerationRequest,
    map: WorkflowMap,
    baseWorkflow: Record<string, any>,
    onEvent: (ev: GenerationProgressEvent) => void,
    uploadedImageMap?: Record<string, string>
  ): Promise<GeneratedImageInfo[]> {
    await Promise.all([
      this.ensureCachedLoras(),
      this.ensureCachedDetectors(),
      this.ensureCachedUpscalers()
    ]);
    const clientId = crypto.randomUUID();
    const payload = this.buildWorkflowPayload(req, map, baseWorkflow, uploadedImageMap);
    const skippedLoras = [...this.lastSkippedLoras];
    const buildWarnings = [...this.lastBuildWarnings];
    const wsUrl = this.baseUrl.replace(/^http/i, "ws") + `/ws?clientId=${clientId}`;

    return new Promise<GeneratedImageInfo[]>((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      let activePromptId: string | null = null;
      let finished = false;
      const collectedImages: GeneratedImageInfo[] = [];

      const cleanup = () => {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      };

      const finishWithSuccess = async () => {
        if (finished) return;
        finished = true;
        try {
          let finalImages = collectedImages;
          if (finalImages.length === 0 && activePromptId) {
            finalImages = await this.fetchImagesFromHistory(activePromptId, req.seed);
          }
          cleanup();
          onEvent({ stage: "done", promptId: activePromptId ?? undefined, images: finalImages });
          resolve(finalImages);
        } catch (err: any) {
          cleanup();
          reject(err);
        }
      };

      ws.on("open", async () => {
        try {
          const queueRes = await this.guard.guardedFetch(`${this.baseUrl}/prompt`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ prompt: payload, client_id: clientId })
          });
          const queueJson = (await queueRes.json()) as any;
          if (!queueRes.ok || queueJson?.error) {
            const detail = JSON.stringify(queueJson?.node_errors || queueJson?.error || queueRes.statusText);
            throw new Error(`ComfyUI recusou o workflow: ${detail}`);
          }
          activePromptId = queueJson.prompt_id;
          const notices: string[] = [...buildWarnings];
          if (skippedLoras.length > 0) {
            notices.push(
              `Aviso: ${skippedLoras.length} LoRA(s) ausente(s) no disco foram ignoradas automaticamente (${skippedLoras.join(", ")}).`
            );
          }
          const queuedMessage = notices.length > 0 ? notices.join(" | ") : "Na fila do ComfyUI...";
          onEvent({ stage: "queued", promptId: activePromptId ?? undefined, message: queuedMessage });
        } catch (err: any) {
          if (!finished) {
            finished = true;
            cleanup();
            onEvent({ stage: "error", message: err?.message ?? String(err) });
            reject(err);
          }
        }
      });

      ws.on("message", (raw: WebSocket.RawData, isBinary: boolean) => {
        if (isBinary) return;
        try {
          const msg = JSON.parse(raw.toString("utf8"));
          const d = msg?.data ?? {};
          if (activePromptId && d.prompt_id && d.prompt_id !== activePromptId) return;

          if (msg.type === "progress") {
            onEvent({
              stage: "progress",
              promptId: d.prompt_id,
              step: d.value,
              maxSteps: d.max,
              node: d.node
            });
          } else if (msg.type === "executing") {
            if (d.node === null) {
              void finishWithSuccess();
            } else {
              onEvent({
                stage: "running",
                promptId: d.prompt_id,
                node: d.node,
                message: `Executando nó ${d.node}...`
              });
            }
          } else if (msg.type === "executed" && Array.isArray(d?.output?.images)) {
            for (const img of d.output.images) {
              collectedImages.push({
                filename: img.filename,
                subfolder: img.subfolder ?? "",
                type: img.type ?? "output",
                url: this.makeImageUrl(img),
                seed: req.seed,
                timestamp: new Date().toLocaleTimeString("pt-BR")
              });
            }
          } else if (msg.type === "execution_error") {
            if (!finished) {
              finished = true;
              cleanup();
              const rawMsg = String(d.exception_message ?? "Erro de execução");
              const errText = /guidedFilter/i.test(rawMsg)
                ? "GuidedFilter requer opencv-contrib-python no ComfyUI. Troque 'Refino de Borda' para 'PyMatting' ou 'Direto (Sem Refino)' para recortar imediatamente sem erro."
                : `${d.node_type ?? "Node"}: ${rawMsg}`;
              onEvent({ stage: "error", message: errText });
              reject(new Error(errText));
            }
          }
        } catch {
          // Ignora pacotes nao-JSON
        }
      });

      ws.on("error", (err) => {
        if (!finished) {
          finished = true;
          cleanup();
          onEvent({ stage: "error", message: `Erro WebSocket ComfyUI: ${err.message}` });
          reject(err);
        }
      });
    });
  }
}