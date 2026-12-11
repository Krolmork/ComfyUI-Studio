import * as crypto from "crypto";
import * as fs from "fs";
import * as fsp from "fs/promises";
import * as path from "path";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import {
  BridgeEventType,
  BridgeJobRecord,
  BridgeJobSource,
  BridgeWsEvent,
  buildCharacterSlotKey,
  buildSceneSlotKey,
  buildStorySceneSlotKey,
  ConnectedProjectConfig,
  FaceRefMode,
  ProjectCharacterRecord,
  ProjectEntityKind,
  ProjectFinishingConfig,
  ProjectResolveRequest,
  ProjectResolveResponse,
  ProjectSceneRecord,
  ProjectSlotMode,
  ResolvedSlotAsset,
  resolveTagsWithOverride,
  sanitizeProjectSlug
} from "../shared/projectTypes";
import {
  applyModeScopedNegative,
  deduplicateTags,
  flattenTagInputs,
  normalizeTagCore,
  resolveActiveExpressionTags,
  resolveCanonicalSubjectCountTags,
  sanitizeCharacterAppState
} from "../shared/tagSanitizer";
import {
  DetailerConfig,
  DetailerPassKey,
  GeneratedImageInfo,
  GenerationProgressEvent,
  GenerationRequest,
  LoraEntry,
  RmbgEngineId,
  Stage2DRequestSlot,
  StyleProfile
} from "../shared/types";
import { ComfyBridge } from "./comfyBridge";
import { FileStore } from "./fileStore";
import { GalleryStore } from "./galleryStore";
import { NetworkGuard } from "./networkGuard";
import { ProjectStore, ProjectStoreError } from "./projectStore";

const MAX_JOB_HISTORY = 100;
const SCENERY_ANTI_PEOPLE_NEGATIVE =
  "1girl, 1boy, 2girls, people, crowd, human, character, person, figure, portrait, face, hands";
const SPRITE_ANTI_ZOOM_NEGATIVE =
  "(close-up, portrait, upper body, cowboy shot, cropped legs, from above:1.3)";

export type BridgeEventListener = (event: BridgeWsEvent) => void;

export interface UploadRefHelper {
  (
    req: GenerationRequest,
    isNonSdxlEngine: boolean,
    isQwenEditEngine: boolean
  ): Promise<Record<string, string>>;
}

interface QueuedExecution {
  engineSignature: string | null;
  source: BridgeJobSource;
  run: () => Promise<void>;
}

function normalizeTagList(input?: string | string[] | null): string[] {
  return flattenTagInputs(input);
}

function joinUniqueParts(parts: string[], separator: string): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const clean = part.trim().replace(/^,+|,+$/g, "").trim();
    if (!clean) continue;
    const key = clean.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.join(separator);
}

function mapRmbgModelToEngineId(raw?: string): RmbgEngineId {
  const clean = (raw ?? "").trim().toLowerCase();
  if (!clean || /rmbg[-_\s]?3/.test(clean)) return "rmbg_20";
  if (clean.includes("birefnet")) return "birefnet_hr";
  if (clean.includes("ben3")) return "ben3";
  if (clean.includes("ben2")) return "ben2";
  if (clean.includes("1.4") || clean.includes("legacy")) return "rmbg_14_legacy";
  return "rmbg_20";
}

function pickRandomSeedAvoiding(rejectedSeeds: number[]): number {
  const blocked = new Set(rejectedSeeds);
  for (let i = 0; i < 32; i++) {
    const candidate = crypto.randomInt(1, 2147483647);
    if (!blocked.has(candidate)) return candidate;
  }
  return crypto.randomInt(1, 2147483647);
}

async function readImageDimensionsQuick(
  filePath: string
): Promise<{ width?: number; height?: number }> {
  let handle: fsp.FileHandle | null = null;
  try {
    handle = await fsp.open(filePath, "r");
    const header = Buffer.alloc(24);
    const { bytesRead } = await handle.read(header, 0, 24, 0);
    // Assinatura PNG + chunk IHDR (largura em offset 16, altura em offset 20)
    if (
      bytesRead >= 24 &&
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47
    ) {
      const width = header.readUInt32BE(16);
      const height = header.readUInt32BE(20);
      if (width > 0 && height > 0) return { width, height };
    }
  } catch {
    // Fallback silencioso
  } finally {
    await handle?.close().catch(() => undefined);
  }
  return {};
}

function createProjectDetailerConfig(
  style: StyleProfile,
  opts: {
    enableFace: boolean;
    enableEyes: boolean;
    enableHands: boolean;
    faceDenoiseOverride?: number;
  }
): DetailerConfig | undefined {
  if (!opts.enableFace && !opts.enableEyes && !opts.enableHands) return undefined;
  const isAnime =
    style.category === "anime" ||
    style.family === "illustrious" ||
    style.family === "noobai" ||
    style.family === "pony" ||
    style.family === "anima";

  const emptyPass = {
    enabled: false,
    detector: "",
    denoise: 0.35,
    steps: 14,
    cfg: style.defaults.cfg,
    guideSize: 512,
    bboxThreshold: 0.5,
    feather: 8
  };
  const keys: DetailerPassKey[] = [
    "face",
    "head_hair",
    "hair",
    "eyes",
    "nose_tzone",
    "mouth_lips",
    "teeth",
    "animal_ears",
    "person",
    "hands",
    "nails",
    "armpit",
    "feet",
    "clothes",
    "footwear",
    "glasses",
    "jewelry",
    "tattoo",
    "anime_nsfw_aio",
    "breasts",
    "nipples",
    "ass",
    "vagina",
    "penis"
  ];
  const cfg = {} as DetailerConfig;
  for (const key of keys) {
    cfg[key] = { ...emptyPass };
  }

  const baseSteps = Math.min(20, Math.max(12, Math.round(style.defaults.steps * 0.65)));

  if (opts.enableFace) {
    const faceDetector =
      style.defaultFaceDetector?.trim() ||
      (isAnime ? "segm/Anzhc Face seg 640 v4 y11n.pt" : "bbox/face_yolov9c.pt");
    cfg.face = {
      enabled: true,
      detector: faceDetector,
      denoise: opts.faceDenoiseOverride ?? (style.family === "anima" ? 0.32 : 0.38),
      steps: baseSteps,
      cfg: style.defaults.cfg,
      guideSize: 512,
      bboxThreshold: 0.5,
      feather: 10
    };
  }

  if (opts.enableEyes) {
    cfg.eyes = {
      enabled: true,
      detector: "bbox/Eyes.pt",
      denoise: 0.35,
      steps: baseSteps,
      cfg: style.defaults.cfg,
      guideSize: 512,
      bboxThreshold: 0.45,
      feather: 8
    };
  }

  if (opts.enableHands) {
    cfg.hands = {
      enabled: true,
      detector: "bbox/hand_yolov8s.pt",
      denoise: 0.42,
      steps: baseSteps,
      cfg: style.defaults.cfg,
      guideSize: 512,
      bboxThreshold: 0.45,
      feather: 8
    };
  }

  return cfg;
}

function mergeFinishingConfig(
  projectFinishing?: ProjectFinishingConfig,
  entityFinishing?: ProjectFinishingConfig
): ProjectFinishingConfig {
  return {
    ...(projectFinishing ?? {}),
    ...(entityFinishing ?? {})
  };
}

function resolveSafeSamModel(requested: string | undefined, style: StyleProfile): string {
  // Em Qwen/Z-Image respeita sam_vit_b_01ec64.pth para manter RAM/VRAM seguras
  if (style.family === "qwen_edit" || style.family === "zimage") {
    return "sam_vit_b_01ec64.pth";
  }
  return requested?.trim() || "sam_vit_b_01ec64.pth";
}

export class BridgeJobRunner {
  private readonly fileStore: FileStore;
  private readonly projectStore: ProjectStore;
  private readonly comfy: ComfyBridge;
  private readonly guard: NetworkGuard;
  private readonly galleryStore: GalleryStore;
  private readonly uploadRefImages: UploadRefHelper;

  private readonly queue: QueuedExecution[] = [];
  private isProcessing = false;
  private lastEngineSignature: string | null = null;
  private hadExternalJobSinceLastDrain = false;

  private readonly jobsById = new Map<string, BridgeJobRecord>();
  private readonly jobOrder: string[] = [];
  private readonly jobCompletionWaiters = new Map<
    string,
    Array<{
      resolve: (res: { job: BridgeJobRecord; asset?: ResolvedSlotAsset }) => void;
      reject: (err: Error) => void;
    }>
  >();
  private activeJobId: string | null = null;
  private readonly listeners = new Set<BridgeEventListener>();

  constructor(deps: {
    fileStore: FileStore;
    projectStore: ProjectStore;
    comfy: ComfyBridge;
    guard: NetworkGuard;
    galleryStore: GalleryStore;
    uploadRefImages: UploadRefHelper;
  }) {
    this.fileStore = deps.fileStore;
    this.projectStore = deps.projectStore;
    this.comfy = deps.comfy;
    this.guard = deps.guard;
    this.galleryStore = deps.galleryStore;
    this.uploadRefImages = deps.uploadRefImages;
  }

  public subscribe(listener: BridgeEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public emitEvent(
    type: BridgeEventType,
    payload: Record<string, unknown>,
    projectId?: string
  ): void {
    const event: BridgeWsEvent = {
      type,
      projectId,
      timestamp: new Date().toISOString(),
      payload
    };
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        console.warn("[BridgeJobRunner] Erro em listener de evento:", err);
      }
    }
  }

  public getQueueMetrics(): {
    activeJobId: string | null;
    queuedCount: number;
    totalJobsRecorded: number;
    isProcessing: boolean;
  } {
    return {
      activeJobId: this.activeJobId,
      queuedCount: this.queue.length,
      totalJobsRecorded: this.jobOrder.length,
      isProcessing: this.isProcessing
    };
  }

  public getJob(jobId: string): BridgeJobRecord | null {
    return this.jobsById.get(jobId) ?? null;
  }

  public listJobs(projectId?: string): BridgeJobRecord[] {
    const all = this.jobOrder
      .map((id) => this.jobsById.get(id))
      .filter((j): j is BridgeJobRecord => Boolean(j));
    if (!projectId) return all;
    return all.filter((j) => j.projectId === projectId);
  }

  private recordJob(job: BridgeJobRecord): void {
    this.jobsById.set(job.jobId, job);
    this.jobOrder.unshift(job.jobId);
    while (this.jobOrder.length > MAX_JOB_HISTORY) {
      const removed = this.jobOrder.pop();
      if (removed && removed !== this.activeJobId) {
        this.jobsById.delete(removed);
      }
    }
  }

  /**
   * Fila FIFO sequencial unificada: usada tanto pela UI do Studio (`studio:generate`)
   * quanto pelos pedidos da Bridge API para garantir no máximo 1 geração por vez no ComfyUI.
   */
  public runExclusive<T>(
    engineSignature: string | null,
    source: BridgeJobSource,
    task: () => Promise<T>
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        engineSignature,
        source,
        run: async () => {
          try {
            const result = await task();
            resolve(result);
          } catch (err) {
            reject(err);
          }
        }
      });
      void this.drainQueue();
    });
  }

  private async drainQueue(): Promise<void> {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      while (this.queue.length > 0) {
        const next = this.queue.shift()!;
        if (next.source === "external_api") {
          this.hadExternalJobSinceLastDrain = true;
        }

        // Proteção 12 GB VRAM / 16 GB RAM: descarrega modelos ao trocar de motor
        if (
          next.engineSignature &&
          this.lastEngineSignature &&
          next.engineSignature !== this.lastEngineSignature
        ) {
          console.log(
            `[BridgeJobRunner] Troca de motor detectada (${this.lastEngineSignature} -> ${next.engineSignature}). Liberando VRAM/RAM...`
          );
          await this.comfy.freeMemory().catch(() => undefined);
        }

        try {
          await next.run();
        } finally {
          if (next.engineSignature) {
            this.lastEngineSignature = next.engineSignature;
          }
        }
      }

      // Ao finalizar um lote externo, libera VRAM/RAM para evitar OOM no Windows 16 GB RAM
      if (this.hadExternalJobSinceLastDrain) {
        this.hadExternalJobSinceLastDrain = false;
        await this.comfy.freeMemory().catch(() => undefined);
      }
    } finally {
      this.isProcessing = false;
      if (this.queue.length > 0) {
        void this.drainQueue();
      }
    }
  }

  private resolveEffectiveSlotMode(req: ProjectResolveRequest): ProjectSlotMode {
    if (req.mode === "derive_state") {
      if (req.promptContext?.targetMode) return req.promptContext.targetMode;
      return req.targetType === "scene" ? "scenery" : "sprite";
    }
    return req.mode;
  }

  private computeSlotKey(req: ProjectResolveRequest, effectiveMode: ProjectSlotMode): string {
    if (req.targetType === "scene") {
      return buildSceneSlotKey(effectiveMode, req.stationId, req.stateId);
    }
    if (req.targetType === "story_scene") {
      return buildStorySceneSlotKey(
        effectiveMode === "stage_multi" ? "stage_multi" : "scene_solo",
        req.stateId || "main"
      );
    }
    return buildCharacterSlotKey(effectiveMode, req.outfitId, req.stateId);
  }

  public async resolveSlot(
    projectId: string,
    req: ProjectResolveRequest,
    source: BridgeJobSource = "external_api",
    fileUrlBase?: string
  ): Promise<ProjectResolveResponse> {
    const project = await this.projectStore.requireProject(projectId);
    const effectiveMode = this.resolveEffectiveSlotMode(req);
    const slotKey = this.computeSlotKey(req, effectiveMode);

    if (req.targetType === "character") {
      const ch = await this.projectStore.getCharacter(project.id, req.entityId);
      if (!ch) {
        throw new ProjectStoreError(
          `Personagem "${req.entityId}" não encontrado no projeto "${project.id}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }
    } else if (req.targetType === "scene") {
      const sc = await this.projectStore.getScene(project.id, req.entityId);
      if (!sc) {
        throw new ProjectStoreError(
          `Cenário "${req.entityId}" não encontrado no projeto "${project.id}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }
    } else if (req.targetType === "story_scene") {
      const st = await this.projectStore.getStoryScene(project.id, req.entityId);
      if (!st) {
        throw new ProjectStoreError(
          `Cena dinâmica "${req.entityId}" não encontrada no projeto "${project.id}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }
    }

    const shouldCheckExisting =
      !req.forceRegenerate && req.mode !== "derive_state" && req.targetType !== "multi";

    if (
      shouldCheckExisting &&
      (req.targetType === "character" || req.targetType === "scene" || req.targetType === "story_scene")
    ) {
      const existing = await this.projectStore.resolveExistingSlot(project.id, {
        targetType: req.targetType,
        entityId: req.entityId,
        mode: effectiveMode,
        outfitId: req.outfitId,
        stateId: req.stateId,
        stationId: req.stationId,
        allowUnapproved: req.allowUnapproved,
        fileUrlBase
      });

      if (existing && !existing.isFallback) {
        return {
          status: "ready",
          slotKey,
          asset: existing,
          policyApplied: project.resolutionPolicy
        };
      }

      if (existing && existing.isFallback) {
        if (project.resolutionPolicy === "approved_only" && source === "external_api") {
          await this.projectStore.markSlotPendingReview(
            project.id,
            req.targetType,
            req.entityId,
            slotKey,
            effectiveMode,
            { outfitId: req.outfitId, stateId: req.stateId, stationId: req.stationId }
          );
          return {
            status: "fallback",
            slotKey,
            asset: existing,
            policyApplied: project.resolutionPolicy,
            message:
              "Fallback retornado em 0ms; pendência registrada para revisão manual no Studio."
          };
        }

        if (project.resolutionPolicy === "fallback_and_queue") {
          let bgJob: BridgeJobRecord | undefined;
          if (req.queueBackground !== false) {
            bgJob = this.enqueueProjectJob(project, req, effectiveMode, slotKey, source, fileUrlBase);
          } else {
            await this.projectStore.markSlotPendingReview(
              project.id,
              req.targetType,
              req.entityId,
              slotKey,
              effectiveMode,
              { outfitId: req.outfitId, stateId: req.stateId, stationId: req.stationId }
            );
          }
          return {
            status: "fallback",
            slotKey,
            asset: existing,
            job: bgJob,
            policyApplied: project.resolutionPolicy,
            message: bgJob
              ? "Fallback retornado em 0ms e geração do slot exato enfileirada em background."
              : "Fallback retornado em 0ms; pendência registrada no Studio."
          };
        }
      }
    }

    // Sem asset pronto (ou forceRegenerate / derive_state)
    if (project.resolutionPolicy === "approved_only" && source === "external_api") {
      if (
        req.targetType === "character" ||
        req.targetType === "scene" ||
        req.targetType === "story_scene"
      ) {
        await this.projectStore.markSlotPendingReview(
          project.id,
          req.targetType,
          req.entityId,
          slotKey,
          effectiveMode,
          { outfitId: req.outfitId, stateId: req.stateId, stationId: req.stationId }
        );
      }
      return {
        status: "pending_review",
        slotKey,
        policyApplied: project.resolutionPolicy,
        message:
          "Política approved_only ativa: nenhuma geração automática foi disparada; pendência registrada no Studio."
      };
    }

    const job = this.enqueueProjectJob(project, req, effectiveMode, slotKey, source, fileUrlBase);

    if (req.wait) {
      const timeoutMs = Math.min(Math.max(Number(req.timeoutMs) || 180000, 1000), 600000);
      try {
        const waited = await this.waitForJob(job.jobId, timeoutMs);
        if (waited.timedOut) {
          return {
            status: "queued",
            slotKey,
            job: this.getJob(job.jobId) ?? job,
            policyApplied: project.resolutionPolicy,
            message: "Tempo de espera excedido; geração continua na fila. Acompanhe via /api/v1/jobs ou WebSocket."
          };
        }
        return {
          status: "ready",
          slotKey,
          asset: waited.asset,
          job: waited.job,
          policyApplied: project.resolutionPolicy
        };
      } catch (err: any) {
        throw new ProjectStoreError(
          err?.message ?? "Falha ao executar geração na fila.",
          500,
          "GENERATION_FAILED"
        );
      }
    }

    return {
      status: "queued",
      slotKey,
      job,
      policyApplied: project.resolutionPolicy
    };
  }

  private waitForJob(
    jobId: string,
    timeoutMs: number
  ): Promise<{ timedOut: boolean; job: BridgeJobRecord; asset?: ResolvedSlotAsset }> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const list = this.jobCompletionWaiters.get(jobId);
        if (list) {
          const idx = list.findIndex((w) => w.resolve === wrappedResolve);
          if (idx >= 0) list.splice(idx, 1);
        }
        const current = this.getJob(jobId);
        if (current) {
          resolve({ timedOut: true, job: current });
        }
      }, timeoutMs);

      const wrappedResolve = (res: { job: BridgeJobRecord; asset?: ResolvedSlotAsset }) => {
        clearTimeout(timer);
        resolve({ timedOut: false, ...res });
      };

      const wrappedReject = (err: Error) => {
        clearTimeout(timer);
        reject(err);
      };

      const existing = this.jobCompletionWaiters.get(jobId) ?? [];
      existing.push({ resolve: wrappedResolve, reject: wrappedReject });
      this.jobCompletionWaiters.set(jobId, existing);
    });
  }

  private settleJobWaiters(
    jobId: string,
    result?: { job: BridgeJobRecord; asset?: ResolvedSlotAsset },
    error?: Error
  ): void {
    const waiters = this.jobCompletionWaiters.get(jobId);
    if (!waiters || waiters.length === 0) return;
    this.jobCompletionWaiters.delete(jobId);
    for (const w of waiters) {
      if (error) {
        w.reject(error);
      } else if (result) {
        w.resolve(result);
      }
    }
  }

  private resolveDeriveEngine(req: ProjectResolveRequest): "img2img" | "qwen_edit" | undefined {
    if (req.mode !== "derive_state") return undefined;
    const raw = req.deriveEngine ?? req.promptContext?.deriveEngine;
    if (raw === "qwen_edit") return "qwen_edit";
    if (raw === "img2img") return "img2img";
    return undefined;
  }

  private resolveDeriveInstruction(req: ProjectResolveRequest): string {
    return (req.deriveInstruction ?? req.promptContext?.deriveInstruction ?? "").trim();
  }

  private resolveQwenEditStyle(): StyleProfile {
    const library = this.fileStore.loadLibrary();
    const found =
      library.styles.find((s) => s.id === "qwen_edit_rapid_v23") ??
      library.styles.find((s) => s.family === "qwen_edit" || s.defaultWorkflowId === "base_qwen_edit");
    if (found) return found;
    return {
      id: "qwen_edit_rapid_v23",
      name: "Qwen-Image-Edit-2511 Rapid v23",
      category: "realistic",
      family: "qwen_edit",
      isVPred: false,
      promptMode: "natural",
      defaultWorkflowId: "base_qwen_edit",
      defaultCheckpoint: "",
      defaultUnet: "Qwen-Rapid-NSFW-v23_Q3_K.gguf",
      defaultTextEncoder: "Qwen2.5-VL-7B-Instruct-abliterated-Q4_K_M.gguf",
      defaultVae: "qwen_image_vae.safetensors",
      defaultUpscaler: "4xNomos2_hq_dat2.safetensors",
      defaultFaceDetector: "bbox/face_yolov9c.pt",
      recommendedIpAdapter: { modelName: "", clipVisionName: "" },
      positivePrefix: "",
      negativePrefix: "",
      supportsIpAdapter: false,
      supportsControlNet: false,
      defaults: {
        steps: 4,
        cfg: 1.0,
        sampler: "euler",
        scheduler: "simple",
        clipSkip: -1,
        width: 1024,
        height: 1024
      }
    };
  }

  private enqueueProjectJob(
    project: ConnectedProjectConfig,
    req: ProjectResolveRequest,
    effectiveMode: ProjectSlotMode,
    slotKey: string,
    source: BridgeJobSource,
    fileUrlBase?: string
  ): BridgeJobRecord {
    const jobId = `job_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
    const job: BridgeJobRecord = {
      jobId,
      projectId: project.id,
      targetType: req.targetType,
      entityId: req.entityId,
      slotKey,
      mode: req.mode,
      status: "queued",
      progress: 0,
      stage: "Na fila do Studio",
      source,
      requestedAt: new Date().toISOString()
    };

    this.recordJob(job);
    this.emitEvent("job.queued", { job }, project.id);

    const deriveEngine = this.resolveDeriveEngine(req);
    const stylePreview =
      deriveEngine === "qwen_edit"
        ? this.resolveQwenEditStyle()
        : this.resolveStyleForJob(project, req);
    const engineSignature = `${stylePreview.defaultWorkflowId ?? "base_sdxl"}:${stylePreview.family}`;

    void this.runExclusive(engineSignature, source, async () => {
      await this.executeProjectJob(job, project, req, effectiveMode, fileUrlBase);
    }).catch(() => {
      // Erros já tratados e emitidos dentro de executeProjectJob
    });

    return job;
  }

  private resolveStyleForJob(
    project: ConnectedProjectConfig,
    req: ProjectResolveRequest,
    entityStyleOverride?: string
  ): StyleProfile {
    const library = this.fileStore.loadLibrary();
    const desiredId =
      req.promptContext?.styleIdOverride?.trim() ||
      entityStyleOverride?.trim() ||
      project.defaultStyleId?.trim() ||
      "illustrious_anime_wai_v170";

    const found =
      library.styles.find((s) => s.id === desiredId) ??
      library.styles.find((s) => s.id === "illustrious_anime_wai_v170") ??
      library.styles[0];

    if (!found) {
      throw new ProjectStoreError(
        "Nenhum perfil de estilo disponível em runtime/data/styles/.",
        500,
        "STYLE_NOT_FOUND"
      );
    }
    return found;
  }

  private async resolveBaseVariantPath(
    project: ConnectedProjectConfig,
    req: ProjectResolveRequest,
    effectiveMode: ProjectSlotMode,
    entity: ProjectCharacterRecord | ProjectSceneRecord
  ): Promise<{ absPath: string; variantId?: string }> {
    const ctx = req.promptContext;
    const requestedBaseFile = (
      req.baseVariantFileName ??
      ctx?.baseVariantFileName ??
      ctx?.baseVariantFile ??
      ""
    ).trim();

    if (requestedBaseFile) {
      const abs = this.projectStore.resolveAssetAbsolutePath(project.id, requestedBaseFile);
      if (fs.existsSync(abs)) {
        let matchedVariantId = ctx?.baseVariantId;
        if (!matchedVariantId) {
          for (const slot of Object.values(entity.slots || {})) {
            const v = slot.variants.find((item) => item.fileName === requestedBaseFile);
            if (v) {
              matchedVariantId = v.variantId;
              break;
            }
          }
        }
        return { absPath: abs, variantId: matchedVariantId };
      }
    }

    if (ctx?.baseVariantId?.trim()) {
      for (const slot of Object.values(entity.slots || {})) {
        const v = slot.variants.find((item) => item.variantId === ctx.baseVariantId);
        if (v) {
          const abs = this.projectStore.resolveAssetAbsolutePath(project.id, v.fileName);
          if (fs.existsSync(abs)) {
            return { absPath: abs, variantId: v.variantId };
          }
        }
      }
    }

    const candidateKeys: string[] = [];
    if (ctx?.baseSlotKey?.trim()) candidateKeys.push(ctx.baseSlotKey.trim());
    if (req.targetType === "character") {
      candidateKeys.push(buildCharacterSlotKey(effectiveMode, req.outfitId, "normal"));
      candidateKeys.push(buildCharacterSlotKey(effectiveMode, "default", "normal"));
    } else {
      candidateKeys.push(buildSceneSlotKey(effectiveMode, req.stationId, "default"));
      candidateKeys.push(buildSceneSlotKey(effectiveMode, "overview", "default"));
    }

    for (const key of candidateKeys) {
      const slot = entity.slots[key];
      if (!slot) continue;
      const official = slot.officialVariantId
        ? slot.variants.find((v) => v.variantId === slot.officialVariantId && !v.rejected)
        : undefined;
      const chosen = official ?? slot.variants.find((v) => !v.rejected);
      if (chosen) {
        const abs = this.projectStore.resolveAssetAbsolutePath(project.id, chosen.fileName);
        if (fs.existsSync(abs)) {
          return { absPath: abs, variantId: chosen.variantId };
        }
      }
    }

    throw new ProjectStoreError(
      "Nenhuma variante base encontrada em disco para 'derive_state'. Gere ou aprove o estado base primeiro (ou informe baseVariantFile / baseVariantId).",
      400,
      "BASE_VARIANT_NOT_FOUND"
    );
  }

  private mergeLoras(styleLoras?: LoraEntry[], directionLoras?: LoraEntry[]): LoraEntry[] {
    const byName = new Map<string, LoraEntry>();
    for (const l of styleLoras ?? []) {
      if (l?.name?.trim()) byName.set(l.name.trim().toLowerCase(), { ...l });
    }
    for (const l of directionLoras ?? []) {
      if (l?.name?.trim()) byName.set(l.name.trim().toLowerCase(), { ...l });
    }
    return Array.from(byName.values());
  }

  private async buildGenerationRequestForProject(
    project: ConnectedProjectConfig,
    req: ProjectResolveRequest,
    effectiveMode: ProjectSlotMode,
    slotKey: string
  ): Promise<{
    genReq: GenerationRequest;
    style: StyleProfile;
    derivedFromVariantId?: string;
    recordTargetType: ProjectEntityKind;
  }> {
    const ctx = req.promptContext ?? {};

    // === Caso 0: Cena Dinâmica / Interação (story_scene: scene_solo ou stage_multi) ===
    if (req.targetType === "story_scene") {
      const storyScene = await this.projectStore.getStoryScene(project.id, req.entityId);
      if (!storyScene) {
        throw new ProjectStoreError(
          `Cena dinâmica "${req.entityId}" não encontrada no projeto "${project.id}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }

      const style = this.resolveStyleForJob(project, req, storyScene.studioDirection?.styleIdOverride);
      const sep = style.promptMode === "natural" ? ". " : ", ";
      const loras = this.mergeLoras(style.loras, storyScene.studioDirection?.loras);
      const loraTriggers = loras
        .filter((l) => l.enabled && l.triggerWords?.trim())
        .flatMap((l) => normalizeTagList(l.triggerWords));

      const ov = storyScene.studioDirection?.tagOverrides;
      const resolvedPoseTags = resolveTagsWithOverride(
        storyScene.appState.poseTags,
        ov?.poseTags,
        ov?.mode,
        ov?.removedTags
      );
      const resolvedContextTags = resolveTagsWithOverride(
        storyScene.appState.contextTags,
        ov?.contextTags,
        ov?.mode,
        ov?.removedTags
      );
      const resolvedSceneNegTags = resolveTagsWithOverride(
        storyScene.appState.negativeTags,
        ov?.negativeTags,
        ov?.mode,
        ov?.removedTags
      );

      // Carrega cenário/sala vinculada (se houver)
      let roomTags: string[] = [];
      if (storyScene.appState.roomId) {
        const room = await this.projectStore.getScene(project.id, storyScene.appState.roomId);
        if (room) {
          const roomOv = room.studioDirection?.tagOverrides;
          const st = storyScene.appState.stationId
            ? room.appState.stations?.find((s) => s.id === storyScene.appState.stationId)
            : undefined;
          const stOv = st ? roomOv?.stationOverrides?.[st.id] : undefined;
          roomTags = [
            ...resolveTagsWithOverride(room.appState.environmentTags, roomOv?.environmentTags, roomOv?.mode, roomOv?.removedTags),
            ...resolveTagsWithOverride(room.appState.lightingTags, roomOv?.lightingTags, roomOv?.mode, roomOv?.removedTags),
            ...resolveTagsWithOverride(st?.tags, stOv?.tags, stOv?.mode, stOv?.removedTags)
          ];
        }
      }

      // Carrega participantes
      const participantRecords: ProjectCharacterRecord[] = [];
      for (const pid of storyScene.appState.participantIds ?? []) {
        const ch = await this.projectStore.getCharacter(project.id, pid);
        if (ch) participantRecords.push(ch);
      }

      const compileParticipantPrompt = (ch: ProjectCharacterRecord): string[] => {
        const cleanApp = sanitizeCharacterAppState(ch.appState);
        const chOv = ch.studioDirection?.tagOverrides;
        const desiredOutfit = storyScene.appState.outfitOverrides?.[ch.id] || "default";
        const desiredState = storyScene.appState.stateOverrides?.[ch.id] || "normal";
        const outfit =
          cleanApp.outfits.find((o) => o.id === desiredOutfit) ?? cleanApp.outfits[0];
        const st = cleanApp.states.find((s) => s.id === desiredState);
        const outfitOv = outfit ? chOv?.outfitOverrides?.[outfit.id] : undefined;
        const stOv = st ? chOv?.stateOverrides?.[st.id] : undefined;
        const defaultExpr = resolveTagsWithOverride(
          cleanApp.defaultExpressionTags,
          chOv?.defaultExpressionTags,
          chOv?.mode,
          chOv?.removedTags
        );
        const stateExpr = resolveTagsWithOverride(
          st?.expressionTags,
          stOv?.expressionTags,
          stOv?.mode,
          stOv?.removedTags
        );
        const activeExpr = resolveActiveExpressionTags(defaultExpr, desiredState, stateExpr);
        const stateEffects = resolveTagsWithOverride(
          st?.effectTags,
          stOv?.effectTags,
          stOv?.mode,
          stOv?.removedTags
        );
        return deduplicateTags([
          ...resolveTagsWithOverride(cleanApp.identityTags, chOv?.identityTags, chOv?.mode, chOv?.removedTags),
          ...resolveTagsWithOverride(cleanApp.faceTags, chOv?.faceTags, chOv?.mode, chOv?.removedTags),
          ...resolveTagsWithOverride(cleanApp.bodyTags, chOv?.bodyTags, chOv?.mode, chOv?.removedTags),
          ...activeExpr,
          ...stateEffects,
          ...resolveTagsWithOverride(outfit?.tags, outfitOv?.tags, outfitOv?.mode, outfitOv?.removedTags)
        ]).tags;
      };

      const isMulti =
        (effectiveMode === "stage_multi" || storyScene.appState.recommendedMode === "stage_multi") &&
        participantRecords.length >= 2;

      let workMode: GenerationRequest["workMode"] = isMulti ? "stage2d" : "solo";
      let stage2d: GenerationRequest["stage2d"];
      let posParts: string[] = [];
      let ipAdapterPayload: GenerationRequest["ipAdapter"];

      if (isMulti) {
        const count = participantRecords.length;
        const slots: Stage2DRequestSlot[] = participantRecords.map((ch, idx) => {
          // Divisão regional automática: 2 colunas (0..0.55 / 0.45..1.0) ou 3+ colunas
          let x = 0;
          let w = 0.55;
          if (count === 2) {
            x = idx === 0 ? 0 : 0.45;
            w = 0.55;
          } else {
            const step = 1 / count;
            x = Math.max(0, Number((idx * step - 0.04).toFixed(3)));
            w = Math.min(1 - x, Number((step + 0.08).toFixed(3)));
          }
          return {
            x,
            y: 0,
            w,
            h: 1,
            strength: 1.0,
            prompt: joinUniqueParts(compileParticipantPrompt(ch), sep) || ch.appState.name,
            faceRefPath: ch.studioDirection?.faceRefImage
          };
        });

        const globalInteraction = joinUniqueParts(
          [
            ...resolvedPoseTags,
            ...resolvedContextTags,
            ...roomTags,
            ...normalizeTagList(storyScene.studioDirection?.extraPositiveTags),
            ...normalizeTagList(ctx.extraTags)
          ],
          sep
        );

        stage2d = {
          globalSubjectTags: `${count}people`,
          globalInteraction,
          slots
        };

        posParts = [
          ...normalizeTagList(style.positivePrefix),
          `${count}people`,
          ...roomTags,
          ...resolvedPoseTags,
          ...resolvedContextTags,
          ...normalizeTagList(storyScene.studioDirection?.extraPositiveTags),
          ...normalizeTagList(ctx.cameraTags),
          ...normalizeTagList(ctx.extraTags),
          ...loraTriggers
        ];
      } else {
        const leadChar = participantRecords[0];
        const leadTags = leadChar ? compileParticipantPrompt(leadChar) : [];
        posParts = [
          ...normalizeTagList(style.positivePrefix),
          ...leadTags,
          ...roomTags,
          ...resolvedPoseTags,
          ...resolvedContextTags,
          ...normalizeTagList(storyScene.studioDirection?.extraPositiveTags),
          ...normalizeTagList(ctx.poseTags),
          ...normalizeTagList(ctx.cameraTags),
          ...normalizeTagList(ctx.extraTags),
          ...loraTriggers
        ];

        const canUseIpa =
          Boolean(leadChar?.studioDirection?.faceRefImage?.trim()) &&
          style.supportsIpAdapter !== false &&
          (style.defaultWorkflowId || "base_sdxl") === "base_sdxl" &&
          Boolean(style.recommendedIpAdapter?.modelName);

        if (canUseIpa && leadChar) {
          const mode: FaceRefMode = leadChar.studioDirection?.faceRefMode ?? "full_linear";
          const weight =
            typeof leadChar.studioDirection?.faceRefWeight === "number"
              ? leadChar.studioDirection.faceRefWeight
              : mode === "sprite_safe"
                ? 0.55
                : mode === "face_detailer_only"
                  ? 0.68
                  : 0.65;
          ipAdapterPayload = {
            enabled: true,
            modelName: style.recommendedIpAdapter.modelName,
            clipVisionName: style.recommendedIpAdapter.clipVisionName,
            weight,
            weightType: mode === "sprite_safe" ? "weak input" : "linear",
            startAt: mode === "sprite_safe" ? 0.25 : 0.0,
            endAt: mode === "sprite_safe" ? 0.9 : 0.85,
            imagePath: leadChar.studioDirection.faceRefImage,
            faceRefMode: mode
          };
        }
      }

      const negParts: string[] = [
        ...normalizeTagList(style.negativePrefix),
        ...resolvedSceneNegTags,
        ...normalizeTagList(storyScene.studioDirection?.extraNegativeTags),
        ...normalizeTagList(ctx.negativeExtra)
      ];

      const rejectedSeeds = storyScene.slots[slotKey]?.rejectedSeeds ?? [];
      const seed =
        typeof ctx.seed === "number" && ctx.seed >= 0
          ? Math.floor(ctx.seed)
          : !req.forceRegenerate &&
              typeof storyScene.studioDirection?.lockedSeed === "number" &&
              storyScene.studioDirection.lockedSeed > 0
            ? Math.floor(storyScene.studioDirection.lockedSeed)
            : pickRandomSeedAvoiding(rejectedSeeds);

      const finishing = mergeFinishingConfig(project.finishing, storyScene.studioDirection?.finishing);
      const enableFaceDet =
        style.family !== "qwen_edit" &&
        (finishing.enableFaceDetailer === true ||
          (finishing.enableFaceDetailer === undefined && Boolean(style.defaultFaceDetector?.trim())));
      const detailerConfig = createProjectDetailerConfig(style, {
        enableFace: enableFaceDet,
        enableEyes: style.family !== "qwen_edit" && finishing.enableEyeDetailer === true,
        enableHands: style.family !== "qwen_edit" && finishing.enableHandDetailer === true
      });
      // Em stage_multi: prompt facial neutro no FaceDetailer para evitar mistura de cores de cabelo/olhos
      if (isMulti && detailerConfig?.face?.enabled) {
        detailerConfig.face.promptOverride =
          "detailed face, sharp eyes, natural skin texture, clean anatomy, high quality";
      }

      const lutFile = finishing.lutName || project.defaultLutName;
      const lutStrength =
        typeof finishing.lutStrength === "number"
          ? Math.max(0, Math.min(1, finishing.lutStrength))
          : 0.55;
      const hiresEnabled = Boolean(finishing.enableHiresUpscale) && style.family !== "qwen_edit";
      const hiresUpscaler =
        finishing.upscalerModel?.trim() ||
        style.defaultUpscaler ||
        "4x_IllustrationJaNai_V1_ESRGAN_135k.pth";
      const hiresScale =
        typeof finishing.upscaleBy === "number"
          ? Math.max(1.1, Math.min(2.5, finishing.upscaleBy))
          : 1.5;

      const defaultWidth = isMulti ? 1216 : style.defaults.width;
      const defaultHeight = isMulti ? 832 : style.defaults.height;

      const isMultiMode = isMulti || effectiveMode === "stage_multi";
      const finalStoryPosParts = isMultiMode
        ? posParts.filter((t) => normalizeTagCore(t) !== "solo")
        : posParts;
      const finalStoryPositive =
        style.promptMode === "natural"
          ? joinUniqueParts(finalStoryPosParts, sep)
          : deduplicateTags(finalStoryPosParts).tags.join(", ");
      const finalStoryNegative = applyModeScopedNegative(
        negParts,
        isMultiMode ? "stage_multi" : "scene_solo",
        finalStoryPositive
      ).join(", ");

      const genReq: GenerationRequest = {
        workMode,
        workflowId: style.defaultWorkflowId || "base_sdxl",
        checkpoint: style.defaultCheckpoint || "",
        unetName: style.defaultUnet,
        textEncoderName: style.defaultTextEncoder,
        isVPred: Boolean(style.isVPred),
        vaeName: style.defaultVae || "baked",
        hiresFix: {
          enabled: hiresEnabled,
          upscaler: hiresUpscaler,
          upscaleBy: hiresScale,
          steps: 14,
          denoise: 0.35,
          colorMatchEnabled: true,
          colorMatchStrength: 0.2
        },
        positivePrompt: finalStoryPositive,
        negativePrompt: finalStoryNegative,
        width: ctx.width ?? defaultWidth,
        height: ctx.height ?? defaultHeight,
        steps: ctx.steps ?? style.defaults.steps,
        cfg: ctx.cfg ?? style.defaults.cfg,
        sampler: style.defaults.sampler,
        scheduler: style.defaults.scheduler,
        clipSkip: style.defaults.clipSkip,
        seed,
        denoise: 1,
        filenamePrefix: `proj_${project.id}_story_${storyScene.id}_${slotKey}`,
        useRawWorkflow: false,
        loras,
        detailer: detailerConfig,
        samModelName: resolveSafeSamModel(finishing.samModel, style),
        samDeviceMode: "AUTO",
        lut: lutFile ? { enabled: true, fileName: lutFile, strength: lutStrength } : undefined,
        ipAdapter: ipAdapterPayload,
        stage2d,
        metadata: {
          styleId: style.id,
          styleName: style.name,
          family: style.family,
          sceneId: storyScene.id,
          sceneName: storyScene.appState.title
        }
      };

      return { genReq, style, recordTargetType: "story_scene" };
    }

    // === Caso 1: Cenário puro ===
    if (req.targetType === "scene") {
      const scene = await this.projectStore.getScene(project.id, req.entityId);
      if (!scene) {
        throw new ProjectStoreError(
          `Cenário "${req.entityId}" não encontrado no projeto "${project.id}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }

      const deriveEngine = this.resolveDeriveEngine(req);
      const deriveInstruction = this.resolveDeriveInstruction(req);
      const useQwenDerive = req.mode === "derive_state" && deriveEngine === "qwen_edit";
      const style = useQwenDerive
        ? this.resolveQwenEditStyle()
        : this.resolveStyleForJob(project, req, scene.studioDirection?.styleIdOverride);
      const sep = style.promptMode === "natural" ? ". " : ", ";
      const stationSlug = sanitizeProjectSlug(req.stationId || "", "");
      const stateSlug = sanitizeProjectSlug(req.stateId || "", "");
      const station = scene.appState.stations?.find((st) => st.id === stationSlug);
      const sceneState = scene.appState.states?.find((st) => st.id === stateSlug);

      const loras = useQwenDerive ? [] : this.mergeLoras(style.loras, scene.studioDirection?.loras);
      const loraTriggers = loras
        .filter((l) => l.enabled && l.triggerWords?.trim())
        .flatMap((l) => normalizeTagList(l.triggerWords));

      const sceneOverrides = scene.studioDirection?.tagOverrides;
      const stationOv = station ? sceneOverrides?.stationOverrides?.[station.id] : undefined;
      const sceneStateOv = sceneState ? sceneOverrides?.stateOverrides?.[sceneState.id] : undefined;

      const resolvedEnvTags = resolveTagsWithOverride(
        scene.appState.environmentTags,
        sceneOverrides?.environmentTags,
        sceneOverrides?.mode,
        sceneOverrides?.removedTags
      );
      const resolvedLightTags = resolveTagsWithOverride(
        scene.appState.lightingTags,
        sceneOverrides?.lightingTags,
        sceneOverrides?.mode,
        sceneOverrides?.removedTags
      );
      const resolvedStationTags = resolveTagsWithOverride(
        station?.tags,
        stationOv?.tags,
        stationOv?.mode,
        stationOv?.removedTags
      );
      const resolvedSceneStateTags = resolveTagsWithOverride(
        sceneState?.tags,
        sceneStateOv?.tags,
        sceneStateOv?.mode,
        sceneStateOv?.removedTags
      );
      const resolvedSceneNegOverride = resolveTagsWithOverride(
        [],
        sceneOverrides?.negativeTags,
        sceneOverrides?.mode,
        sceneOverrides?.removedTags
      );

      const posParts: string[] = useQwenDerive
        ? [
            deriveInstruction ||
              `Change the scene atmosphere and lighting to ${sceneState?.label || station?.name || stateSlug || "the requested variation"} (${[
                ...resolvedStationTags,
                ...resolvedSceneStateTags
              ].join(", ")}), keeping the exact architecture, layout and camera composition`,
            ...normalizeTagList(ctx.extraTags)
          ]
        : [
            ...normalizeTagList(style.positivePrefix),
            ...resolvedEnvTags,
            ...resolvedLightTags,
            ...resolvedStationTags,
            ...resolvedSceneStateTags,
            ...normalizeTagList(scene.studioDirection?.extraPositiveTags),
            ...normalizeTagList(ctx.cameraTags),
            ...normalizeTagList(ctx.sceneContext),
            ...(deriveInstruction ? [deriveInstruction] : []),
            ...normalizeTagList(ctx.extraTags),
            ...loraTriggers
          ];

      const negParts: string[] = useQwenDerive
        ? [...normalizeTagList(ctx.negativeExtra)]
        : [
            ...normalizeTagList(style.negativePrefix),
            ...normalizeTagList(SCENERY_ANTI_PEOPLE_NEGATIVE),
            ...resolvedSceneNegOverride,
            ...normalizeTagList(scene.studioDirection?.extraNegativeTags),
            ...normalizeTagList(ctx.negativeExtra)
          ];

      const rejectedSeeds = scene.slots[slotKey]?.rejectedSeeds ?? [];
      const seed =
        typeof ctx.seed === "number" && ctx.seed >= 0
          ? Math.floor(ctx.seed)
          : !req.forceRegenerate &&
              typeof scene.studioDirection?.lockedSeed === "number" &&
              scene.studioDirection.lockedSeed > 0
            ? Math.floor(scene.studioDirection.lockedSeed)
            : pickRandomSeedAvoiding(rejectedSeeds);

      const defaultWidth =
        style.defaults.width > style.defaults.height ? style.defaults.width : 1216;
      const defaultHeight =
        style.defaults.width > style.defaults.height ? style.defaults.height : 832;

      const sceneFinishing = mergeFinishingConfig(project.finishing, scene.studioDirection?.finishing);
      const lutFile =
        sceneFinishing.lutName || scene.studioDirection?.lutName || project.defaultLutName;
      const lutStrength =
        typeof sceneFinishing.lutStrength === "number"
          ? Math.max(0, Math.min(1, sceneFinishing.lutStrength))
          : 0.55;
      const hiresEnabled = Boolean(sceneFinishing.enableHiresUpscale) && style.family !== "qwen_edit";
      const hiresUpscaler =
        sceneFinishing.upscalerModel?.trim() ||
        style.defaultUpscaler ||
        "4x_IllustrationJaNai_V1_ESRGAN_135k.pth";
      const hiresScale =
        typeof sceneFinishing.upscaleBy === "number"
          ? Math.max(1.1, Math.min(2.5, sceneFinishing.upscaleBy))
          : 1.5;

      let derivedFromVariantId: string | undefined;
      let img2img: GenerationRequest["img2img"];
      let workMode: GenerationRequest["workMode"] = "scenery";
      let denoise = 1;

      if (req.mode === "derive_state") {
        const base = await this.resolveBaseVariantPath(project, req, effectiveMode, scene);
        derivedFromVariantId = base.variantId;
        workMode = "img2img";
        const isQwenStyle = style.family === "qwen_edit";
        denoise = isQwenStyle
          ? 1.0
          : typeof ctx.denoise === "number"
            ? Math.min(0.75, Math.max(0.25, ctx.denoise))
            : 0.42;
        img2img = {
          subMode: "remake",
          sourceImagePath: base.absPath,
          resizeMode: "keep",
          denoise,
          maskInvert: false,
          maskBlendPixels: 32,
          contextFactor: 2.0,
          maskExpandPixels: 0,
          colorMatchAfterInpaint: false,
          colorMatchStrength: 0.15
        };
      }

      const resolvedSteps =
        style.family === "qwen_edit"
          ? Math.min(6, Math.max(4, Math.round(ctx.steps ?? style.defaults.steps ?? 4)))
          : ctx.steps ?? style.defaults.steps;
      const resolvedCfg = style.family === "qwen_edit" ? 1.0 : ctx.cfg ?? style.defaults.cfg;

      const finalScenePositive =
        style.promptMode === "natural"
          ? joinUniqueParts(posParts, sep)
          : deduplicateTags(posParts).tags.join(", ");
      const finalSceneNegative = useQwenDerive
        ? joinUniqueParts(negParts, ", ")
        : applyModeScopedNegative(negParts, "scenery", finalScenePositive).join(", ");

      const genReq: GenerationRequest = {
        workMode,
        workflowId: style.defaultWorkflowId || "base_sdxl",
        checkpoint: style.defaultCheckpoint || "",
        unetName: style.defaultUnet,
        textEncoderName: style.defaultTextEncoder,
        isVPred: Boolean(style.isVPred),
        vaeName: style.defaultVae || "baked",
        hiresFix: {
          enabled: hiresEnabled,
          upscaler: hiresUpscaler,
          upscaleBy: hiresScale,
          steps: 14,
          denoise: 0.35,
          colorMatchEnabled: true,
          colorMatchStrength: 0.2
        },
        positivePrompt: finalScenePositive,
        negativePrompt: finalSceneNegative,
        width: ctx.width ?? defaultWidth,
        height: ctx.height ?? defaultHeight,
        steps: resolvedSteps,
        cfg: resolvedCfg,
        sampler: style.defaults.sampler,
        scheduler: style.defaults.scheduler,
        clipSkip: style.defaults.clipSkip,
        seed,
        denoise,
        filenamePrefix: `proj_${project.id}_${scene.id}_${slotKey}`,
        useRawWorkflow: false,
        loras,
        samModelName: resolveSafeSamModel(sceneFinishing.samModel, style),
        samDeviceMode: "AUTO",
        lut: lutFile ? { enabled: true, fileName: lutFile, strength: lutStrength } : undefined,
        img2img,
        metadata: {
          styleId: style.id,
          styleName: style.name,
          family: style.family,
          sceneId: scene.id,
          sceneName: scene.appState.name
        }
      };

      return { genReq, style, derivedFromVariantId, recordTargetType: "scene" };
    }

    // === Caso 2: Personagem (sprite / portrait / scene_solo / derive_state / stage_multi) ===
    const character = await this.projectStore.getCharacter(project.id, req.entityId);
    if (!character) {
      throw new ProjectStoreError(
        `Personagem "${req.entityId}" não encontrado no projeto "${project.id}".`,
        404,
        "ENTITY_NOT_FOUND"
      );
    }

    const deriveEngine = this.resolveDeriveEngine(req);
    const deriveInstruction = this.resolveDeriveInstruction(req);
    const useQwenDerive = req.mode === "derive_state" && deriveEngine === "qwen_edit";
    const style = useQwenDerive
      ? this.resolveQwenEditStyle()
      : this.resolveStyleForJob(project, req, character.studioDirection?.styleIdOverride);
    const sep = style.promptMode === "natural" ? ". " : ", ";

    const cleanAppState = sanitizeCharacterAppState(character.appState);
    const outfitSlug = sanitizeProjectSlug(req.outfitId || "default", "default");
    const stateSlug = sanitizeProjectSlug(req.stateId || "normal", "normal");

    const outfit =
      cleanAppState.outfits.find((o) => o.id === outfitSlug) ??
      (outfitSlug === "default" ? cleanAppState.outfits[0] : undefined);
    const charState = cleanAppState.states.find((s) => s.id === stateSlug);

    const loras = useQwenDerive ? [] : this.mergeLoras(style.loras, character.studioDirection?.loras);
    const loraTriggers = loras
      .filter((l) => l.enabled && l.triggerWords?.trim())
      .flatMap((l) => normalizeTagList(l.triggerWords));

    const charOverrides = character.studioDirection?.tagOverrides;
    const outfitOv = outfit ? charOverrides?.outfitOverrides?.[outfit.id] : undefined;
    const stateOv = charState ? charOverrides?.stateOverrides?.[charState.id] : undefined;

    const resolvedIdentityTags = resolveTagsWithOverride(
      cleanAppState.identityTags,
      charOverrides?.identityTags,
      charOverrides?.mode,
      charOverrides?.removedTags
    );
    const resolvedFaceTags = resolveTagsWithOverride(
      cleanAppState.faceTags,
      charOverrides?.faceTags,
      charOverrides?.mode,
      charOverrides?.removedTags
    );
    const resolvedDefaultExprTags = resolveTagsWithOverride(
      cleanAppState.defaultExpressionTags,
      charOverrides?.defaultExpressionTags,
      charOverrides?.mode,
      charOverrides?.removedTags
    );
    const resolvedBodyTags = resolveTagsWithOverride(
      cleanAppState.bodyTags,
      charOverrides?.bodyTags,
      charOverrides?.mode,
      charOverrides?.removedTags
    );
    const resolvedCharNegTags = resolveTagsWithOverride(
      cleanAppState.negativeTags,
      charOverrides?.negativeTags,
      charOverrides?.mode,
      charOverrides?.removedTags
    );
    const resolvedOutfitTags = resolveTagsWithOverride(
      outfit?.tags,
      outfitOv?.tags,
      outfitOv?.mode,
      outfitOv?.removedTags
    );
    const resolvedStateExprTags = resolveTagsWithOverride(
      charState?.expressionTags,
      stateOv?.expressionTags,
      stateOv?.mode,
      stateOv?.removedTags
    );
    const resolvedStateEffectTags = resolveTagsWithOverride(
      charState?.effectTags,
      stateOv?.effectTags,
      stateOv?.mode,
      stateOv?.removedTags
    );

    const activeExpressionTags = resolveActiveExpressionTags(
      resolvedDefaultExprTags,
      stateSlug,
      resolvedStateExprTags
    );

    const isSprite = effectiveMode === "sprite";

    const modeFramingTags =
      isSprite
        ? style.promptMode === "natural"
          ? [
              "full body, standing, head to toe, feet visible",
              "full body character standing upright",
              "isolated against a plain solid neutral background",
              "clean silhouette"
            ]
          : ["full body", "standing", "head to toe", "feet visible", "simple background", "white background"]
        : effectiveMode === "portrait"
          ? style.promptMode === "natural"
            ? ["upper body portrait", "detailed face"]
            : ["upper body", "portrait", "looking at viewer"]
          : [];

    const subjectCountTags = resolveCanonicalSubjectCountTags(
      effectiveMode,
      [...resolvedIdentityTags, ...normalizeTagList(ctx.extraTags)],
      cleanAppState.genderPresentation
    );

    const stateTagSummary = [...activeExpressionTags, ...resolvedStateEffectTags]
      .filter(Boolean)
      .join(", ");

    const canUseIpAdapter =
      Boolean(character.studioDirection?.faceRefImage?.trim()) &&
      style.supportsIpAdapter !== false &&
      (style.defaultWorkflowId || "base_sdxl") === "base_sdxl" &&
      Boolean(style.recommendedIpAdapter?.modelName);

    const faceRefMode: FaceRefMode =
      character.studioDirection?.faceRefMode ?? (isSprite ? "sprite_safe" : "full_linear");
    const faceRefWeight =
      typeof character.studioDirection?.faceRefWeight === "number" &&
      Number.isFinite(character.studioDirection.faceRefWeight)
        ? Math.max(0.2, Math.min(1.0, character.studioDirection.faceRefWeight))
        : undefined;

    const shouldInjectSpriteAntiZoom =
      isSprite && canUseIpAdapter && (faceRefMode === "sprite_safe" || faceRefMode === "face_detailer_only");

    // Ordem Canônica:
    // 1. Prefixo de qualidade do StyleProfile
    // 2. Contagem coerente com o modo (solo, 1girl/1boy; nunca solo em stage_multi)
    // 3. identityTags (nome/identidade no início do prompt)
    // 4. Enquadramento/fundo do modo (Sprite / Portrait)
    // 5. faceTags
    // 6. bodyTags
    // 7. Expressão única resolvida + efeitos do estado
    // 8. outfitTags
    // 9. poseTags / sceneTags / extraPositiveTags / loraTriggers
    const rawPosParts: string[] = useQwenDerive
      ? [
          deriveInstruction ||
            `Edit the character to show the "${charState?.label || stateSlug}" expression and state${
              stateTagSummary ? ` (${stateTagSummary})` : ""
            }, keeping the exact same face, hair, body, pose, outfit, art style and clean background`,
          ...normalizeTagList(ctx.extraTags)
        ]
      : [
          ...normalizeTagList(style.positivePrefix),
          ...subjectCountTags,
          ...resolvedIdentityTags,
          ...modeFramingTags,
          ...resolvedFaceTags,
          ...resolvedBodyTags,
          ...activeExpressionTags,
          ...resolvedStateEffectTags,
          ...resolvedOutfitTags,
          ...normalizeTagList(ctx.poseTags),
          ...normalizeTagList(ctx.cameraTags),
          ...normalizeTagList(ctx.sceneContext),
          ...normalizeTagList(character.studioDirection?.extraPositiveTags),
          ...(deriveInstruction ? [deriveInstruction] : []),
          ...normalizeTagList(ctx.extraTags),
          ...loraTriggers
        ];

    const posParts =
      effectiveMode === "stage_multi"
        ? rawPosParts.filter((t) => normalizeTagCore(t) !== "solo")
        : rawPosParts;

    const negParts: string[] = useQwenDerive
      ? [...normalizeTagList(ctx.negativeExtra)]
      : [
          ...normalizeTagList(style.negativePrefix),
          ...(shouldInjectSpriteAntiZoom ? [SPRITE_ANTI_ZOOM_NEGATIVE] : []),
          ...resolvedCharNegTags,
          ...normalizeTagList(character.studioDirection?.extraNegativeTags),
          ...normalizeTagList(ctx.negativeExtra)
        ];

    const rejectedSeeds = character.slots[slotKey]?.rejectedSeeds ?? [];
    const seed =
      typeof ctx.seed === "number" && ctx.seed >= 0
        ? Math.floor(ctx.seed)
        : !req.forceRegenerate &&
            typeof character.studioDirection?.lockedSeed === "number" &&
            character.studioDirection.lockedSeed > 0
          ? Math.floor(character.studioDirection.lockedSeed)
          : pickRandomSeedAvoiding(rejectedSeeds);

    const rmbgEngine = mapRmbgModelToEngineId(
      character.studioDirection?.preferredRmbg || project.defaultRmbgModel || "RMBG-2.0"
    );

    const charFinishing = mergeFinishingConfig(project.finishing, character.studioDirection?.finishing);
    const lutFile =
      charFinishing.lutName || character.studioDirection?.lutName || project.defaultLutName;
    const lutStrength =
      typeof charFinishing.lutStrength === "number"
        ? Math.max(0, Math.min(1, charFinishing.lutStrength))
        : 0.55;

    let derivedFromVariantId: string | undefined;
    let img2img: GenerationRequest["img2img"];
    let stage2d: GenerationRequest["stage2d"];
    let workMode: GenerationRequest["workMode"] = "solo";
    let denoise = 1;

    if (req.mode === "derive_state") {
      const base = await this.resolveBaseVariantPath(project, req, effectiveMode, character);
      derivedFromVariantId = base.variantId;
      workMode = "img2img";
      const isQwenStyle = style.family === "qwen_edit";
      denoise = isQwenStyle
        ? 1.0
        : typeof ctx.denoise === "number"
          ? Math.min(0.75, Math.max(0.25, ctx.denoise))
          : 0.42;
      img2img = {
        subMode: "remake",
        sourceImagePath: base.absPath,
        resizeMode: "keep",
        denoise,
        maskInvert: false,
        maskBlendPixels: 32,
        contextFactor: 2.0,
        maskExpandPixels: 0,
        colorMatchAfterInpaint: false,
        colorMatchStrength: 0.15
      };
    } else if (req.mode === "stage_multi" && Array.isArray(ctx.stageSlots) && ctx.stageSlots.length > 0) {
      workMode = "stage2d";
      const slots: Stage2DRequestSlot[] = [];
      for (const s of ctx.stageSlots) {
        const slotChar = await this.projectStore.getCharacter(project.id, s.entityId);
        const cleanSlotApp = slotChar ? sanitizeCharacterAppState(slotChar.appState) : null;
        const slotOutfit = cleanSlotApp?.outfits.find(
          (o) => o.id === sanitizeProjectSlug(s.outfitId || "default", "default")
        );
        const slotStateId = sanitizeProjectSlug(s.stateId || "normal", "normal");
        const slotState = cleanSlotApp?.states.find((st) => st.id === slotStateId);
        const slotActiveExpr = resolveActiveExpressionTags(
          cleanSlotApp?.defaultExpressionTags,
          slotStateId,
          slotState?.expressionTags
        );
        const slotPrompt = deduplicateTags([
          ...(cleanSlotApp?.identityTags ?? []),
          ...(cleanSlotApp?.faceTags ?? []),
          ...(cleanSlotApp?.bodyTags ?? []),
          ...slotActiveExpr,
          ...(slotState?.effectTags ?? []),
          ...(slotOutfit?.tags ?? []),
          ...normalizeTagList(s.poseTags)
        ]).tags
          .filter((t) => normalizeTagCore(t) !== "solo")
          .join(sep);
        slots.push({
          x: s.x,
          y: s.y,
          w: s.w,
          h: s.h,
          strength: s.strength ?? 1.0,
          prompt: slotPrompt || s.entityId,
          faceRefPath: slotChar?.studioDirection?.faceRefImage
        });
      }
      stage2d = {
        globalSubjectTags: `${slots.length}people`,
        globalInteraction: joinUniqueParts(
          [...normalizeTagList(ctx.sceneContext), ...normalizeTagList(ctx.extraTags)],
          sep
        ),
        slots
      };
    }

    const isSurgicalFaceIpAdapter = canUseIpAdapter && faceRefMode === "face_detailer_only";
    const enableFaceDet =
      style.family !== "qwen_edit" &&
      (isSurgicalFaceIpAdapter ||
        charFinishing.enableFaceDetailer === true ||
        (charFinishing.enableFaceDetailer === undefined && Boolean(style.defaultFaceDetector?.trim())));
    const enableEyeDet = style.family !== "qwen_edit" && charFinishing.enableEyeDetailer === true;
    const enableHandDet = style.family !== "qwen_edit" && charFinishing.enableHandDetailer === true;

    const detailerConfig = createProjectDetailerConfig(style, {
      enableFace: enableFaceDet,
      enableEyes: enableEyeDet,
      enableHands: enableHandDet,
      faceDenoiseOverride: isSurgicalFaceIpAdapter ? 0.48 : undefined
    });

    const charHiresEnabled = Boolean(charFinishing.enableHiresUpscale) && style.family !== "qwen_edit";
    const charHiresUpscaler =
      charFinishing.upscalerModel?.trim() ||
      style.defaultUpscaler ||
      "4x_IllustrationJaNai_V1_ESRGAN_135k.pth";
    const charHiresScale =
      typeof charFinishing.upscaleBy === "number"
        ? Math.max(1.1, Math.min(2.5, charFinishing.upscaleBy))
        : 1.5;

    const resolvedSteps =
      style.family === "qwen_edit"
        ? Math.min(6, Math.max(4, Math.round(ctx.steps ?? style.defaults.steps ?? 4)))
        : ctx.steps ?? style.defaults.steps;
    const resolvedCfg = style.family === "qwen_edit" ? 1.0 : ctx.cfg ?? style.defaults.cfg;

    const ipAdapterPayload: GenerationRequest["ipAdapter"] = canUseIpAdapter
      ? faceRefMode === "sprite_safe"
        ? {
            enabled: true,
            modelName: style.recommendedIpAdapter.modelName,
            clipVisionName: style.recommendedIpAdapter.clipVisionName,
            weight: faceRefWeight ?? 0.55,
            weightType: "weak input",
            startAt: 0.25,
            endAt: 0.9,
            imagePath: character.studioDirection.faceRefImage,
            faceRefMode: "sprite_safe"
          }
        : faceRefMode === "face_detailer_only"
          ? {
              enabled: true,
              modelName: style.recommendedIpAdapter.modelName,
              clipVisionName: style.recommendedIpAdapter.clipVisionName,
              weight: faceRefWeight ?? 0.68,
              weightType: "linear",
              startAt: 0.0,
              endAt: 0.85,
              imagePath: character.studioDirection.faceRefImage,
              faceRefMode: "face_detailer_only"
            }
          : {
              enabled: true,
              modelName: style.recommendedIpAdapter.modelName,
              clipVisionName: style.recommendedIpAdapter.clipVisionName,
              weight: faceRefWeight ?? 0.65,
              weightType: "linear",
              startAt: 0.0,
              endAt: 0.85,
              imagePath: character.studioDirection.faceRefImage,
              faceRefMode: "full_linear"
            }
      : undefined;

    const finalCharPositive =
      style.promptMode === "natural"
        ? joinUniqueParts(posParts, sep)
        : deduplicateTags(posParts).tags.join(", ");
    const finalCharNegative = useQwenDerive
      ? joinUniqueParts(negParts, ", ")
      : applyModeScopedNegative(negParts, effectiveMode, finalCharPositive).join(", ");

    const genReq: GenerationRequest = {
      workMode,
      workflowId: style.defaultWorkflowId || "base_sdxl",
      checkpoint: style.defaultCheckpoint || "",
      unetName: style.defaultUnet,
      textEncoderName: style.defaultTextEncoder,
      isVPred: Boolean(style.isVPred),
      vaeName: style.defaultVae || "baked",
      hiresFix: {
        enabled: charHiresEnabled,
        upscaler: charHiresUpscaler,
        upscaleBy: charHiresScale,
        steps: 14,
        denoise: 0.35,
        colorMatchEnabled: true,
        colorMatchStrength: 0.2
      },
      positivePrompt: finalCharPositive,
      negativePrompt: finalCharNegative,
      width: ctx.width ?? style.defaults.width,
      height: ctx.height ?? style.defaults.height,
      steps: resolvedSteps,
      cfg: resolvedCfg,
      sampler: style.defaults.sampler,
      scheduler: style.defaults.scheduler,
      clipSkip: style.defaults.clipSkip,
      seed,
      denoise,
      filenamePrefix: `proj_${project.id}_${character.id}_${slotKey}`,
      useRawWorkflow: false,
      loras,
      detailer: detailerConfig,
      samModelName: resolveSafeSamModel(charFinishing.samModel, style),
      samDeviceMode: "AUTO",
      spriteMode: isSprite,
      spriteCutout: isSprite ? { enabled: true, keepOriginal: false } : undefined,
      spriteRemover: isSprite
        ? {
            engine: rmbgEngine,
            processRes: 1024,
            sensitivity: 1.0,
            refineForeground: true,
            unloadModel: true
          }
        : undefined,
      lut: !isSprite && lutFile ? { enabled: true, fileName: lutFile, strength: lutStrength } : undefined,
      ipAdapter: ipAdapterPayload,
      img2img,
      stage2d,
      metadata: {
        styleId: style.id,
        styleName: style.name,
        family: style.family,
        characterId: character.id,
        characterName: character.appState.name,
        outfitId: outfit?.id,
        outfitName: outfit?.name
      }
    };

    return { genReq, style, derivedFromVariantId, recordTargetType: "character" };
  }

  private async streamImageToProjectAssets(
    projectId: string,
    entityId: string,
    slotKey: string,
    imageUrl: string,
    fallbackFilename: string
  ): Promise<{ fileName: string; absPath: string; width?: number; height?: number }> {
    const res = await this.guard.guardedFetch(imageUrl);
    if (!res.ok) {
      throw new Error(`Falha ao baixar imagem gerada pelo ComfyUI (HTTP ${res.status}).`);
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const rawExt = path.extname(fallbackFilename).toLowerCase();
    const ext = contentType.includes("webp")
      ? ".webp"
      : contentType.includes("jpeg") || contentType.includes("jpg")
        ? ".jpg"
        : rawExt === ".jpg" || rawExt === ".jpeg" || rawExt === ".webp"
          ? rawExt
          : ".png";

    const fileName = this.projectStore.buildUniqueAssetFileName(entityId, slotKey, ext);
    const absPath = this.projectStore.resolveAssetAbsolutePath(projectId, fileName);
    await fsp.mkdir(path.dirname(absPath), { recursive: true });

    if (res.body) {
      const nodeStream = Readable.fromWeb(res.body as any);
      const writeStream = fs.createWriteStream(absPath);
      await pipeline(nodeStream, writeStream);
    } else {
      const buf = Buffer.from(await res.arrayBuffer());
      await fsp.writeFile(absPath, buf);
    }

    const dims = await readImageDimensionsQuick(absPath);
    return { fileName, absPath, ...dims };
  }

  private async executeProjectJob(
    job: BridgeJobRecord,
    project: ConnectedProjectConfig,
    req: ProjectResolveRequest,
    effectiveMode: ProjectSlotMode,
    fileUrlBase?: string
  ): Promise<void> {
    this.activeJobId = job.jobId;
    job.status = "running";
    job.startedAt = new Date().toISOString();
    job.progress = 5;
    job.stage = "Preparando workflow";
    this.emitEvent("job.progress", { job }, project.id);

    let shouldFreeAfterJob = false;

    try {
      const { genReq, style, derivedFromVariantId, recordTargetType } =
        await this.buildGenerationRequestForProject(project, req, effectiveMode, job.slotKey);

      const { map, workflow } = this.fileStore.loadWorkflowWithMap(genReq.workflowId);
      const engineType = map.engineType ?? "checkpoint";
      const isNonSdxlEngine =
        engineType === "unet" || engineType === "zimage" || engineType === "qwen_edit";
      const isQwenEditEngine = engineType === "qwen_edit";
      shouldFreeAfterJob = isQwenEditEngine;

      const uploadedImages = await this.uploadRefImages(genReq, isNonSdxlEngine, isQwenEditEngine);

      const images: GeneratedImageInfo[] = await this.comfy.generate(
        genReq,
        map,
        workflow,
        (ev: GenerationProgressEvent) => {
          if (ev.stage === "progress" && ev.maxSteps && ev.maxSteps > 0) {
            const pct = Math.min(95, Math.max(10, Math.round(((ev.step ?? 0) / ev.maxSteps) * 90)));
            job.progress = pct;
            job.stage = `Step ${ev.step ?? 0}/${ev.maxSteps}`;
          } else if (ev.stage === "running") {
            job.stage = ev.message || "Executando no ComfyUI";
          } else if (ev.stage === "queued") {
            job.stage = ev.message || "Na fila do ComfyUI";
          }
          this.emitEvent("job.progress", { job }, project.id);
        },
        uploadedImages
      );

      if (!images || images.length === 0) {
        throw new Error("ComfyUI concluiu sem retornar nenhuma imagem de saída.");
      }

      try {
        this.galleryStore.recordGeneratedImages(genReq, images);
      } catch (err) {
        console.warn("[BridgeJobRunner] Falha ao registrar imagem na Galeria Permanente:", err);
      }

      const chosenImg = images[images.length - 1];
      job.progress = 96;
      job.stage = "Salvando asset no projeto";
      this.emitEvent("job.progress", { job }, project.id);

      const saved = await this.streamImageToProjectAssets(
        project.id,
        req.entityId,
        job.slotKey,
        chosenImg.url,
        chosenImg.filename
      );

      const autoApproveIfFirst =
        req.autoApproveIfFirst !== undefined
          ? req.autoApproveIfFirst
          : project.resolutionPolicy === "on_demand";

      const added = await this.projectStore.addSlotVariant({
        projectId: project.id,
        targetType: recordTargetType,
        entityId: req.entityId,
        slotKey: job.slotKey,
        mode: effectiveMode,
        outfitId: req.outfitId,
        stateId: req.stateId,
        stationId: req.stationId,
        fileName: saved.fileName,
        width: saved.width ?? genReq.width,
        height: saved.height ?? genReq.height,
        seed: genReq.seed,
        engineUsed: style.family,
        styleId: style.id,
        promptUsed: genReq.positivePrompt,
        negativeUsed: genReq.negativePrompt,
        derivedFromVariantId,
        autoApproveIfFirst
      });

      const fileUrl = this.projectStore.buildFileUrl(project.id, saved.fileName, fileUrlBase);

      job.status = "completed";
      job.progress = 100;
      job.stage = "Concluído";
      job.finishedAt = new Date().toISOString();
      job.resultVariantId = added.variant.variantId;
      job.resultFileName = saved.fileName;
      job.resultFileUrl = fileUrl;

      const resolvedAsset: ResolvedSlotAsset = {
        slotKey: job.slotKey,
        variantId: added.variant.variantId,
        fileName: saved.fileName,
        fileUrl,
        absolutePath: saved.absPath,
        seed: added.variant.seed,
        width: added.variant.width,
        height: added.variant.height,
        engineUsed: added.variant.engineUsed,
        styleId: added.variant.styleId,
        isOfficial: added.autoApproved,
        isFallback: false
      };

      this.emitEvent(
        "slot.updated",
        {
          targetType: recordTargetType,
          entityId: req.entityId,
          slotKey: job.slotKey,
          slot: added.slot,
          variant: added.variant,
          autoApproved: added.autoApproved,
          fileUrl
        },
        project.id
      );

      this.emitEvent(
        "job.completed",
        {
          job,
          asset: resolvedAsset
        },
        project.id
      );

      this.settleJobWaiters(job.jobId, { job, asset: resolvedAsset });
    } catch (err: any) {
      const errMsg = err?.message ?? String(err);
      job.status = "failed";
      job.stage = "Falhou";
      job.finishedAt = new Date().toISOString();
      job.error = errMsg;

      this.emitEvent("job.failed", { job, error: errMsg }, project.id);
      this.settleJobWaiters(job.jobId, undefined, err instanceof Error ? err : new Error(errMsg));
    } finally {
      if (shouldFreeAfterJob) {
        await this.comfy.freeMemory().catch(() => undefined);
      }
      if (this.activeJobId === job.jobId) {
        this.activeJobId = null;
      }
    }
  }
}
