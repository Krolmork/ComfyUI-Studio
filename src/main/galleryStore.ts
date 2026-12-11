import * as crypto from "crypto";
import { shell } from "electron";
import * as fs from "fs";
import * as path from "path";
import * as zlib from "zlib";
import {
  AppConfig,
  GalleryEntry,
  GalleryListResult,
  GalleryQueryFilters,
  GalleryScanResult,
  GeneratedImageInfo,
  GenerationRequest,
  LoraEntry,
  ModelFamily
} from "../shared/types";

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_TEXT_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB segurança

export function buildStudioFileUrl(absPath: string): string {
  return `studio-file://local?path=${encodeURIComponent(absPath)}`;
}

function inferFamily(modelName?: string): ModelFamily | undefined {
  const lower = (modelName || "").toLowerCase();
  if (!lower) return undefined;
  if (/qwen[-_ ]?rapid|qwen[-_ ]?edit|qwen[-_ ]?image/.test(lower)) {
    return "qwen_edit";
  }
  if (/analogmadness[-_]?zit|z[-_ ]?image|(?:^|[^a-z0-9])zit(?:$|[^a-z0-9])|z[-_]?turbo/.test(lower)) {
    return "zimage";
  }
  if (
    !/animagine/.test(lower) &&
    /(?:^|[^a-z0-9])anima(?:$|[^a-z0-9])|wai[-_]?anima|hassaku[-_]?anima|nova[-_]?anime[-_]?am|moefussion[-_]?v3/.test(
      lower
    )
  ) {
    return "anima";
  }
  if (/noobai|noob[-_ ]?xl|vpred/.test(lower)) return "noobai";
  if (/pony|pdxl|anipony|cyberrealisticpony/.test(lower)) return "pony";
  if (/illustrious|nova3dcg|hassaku|wai.*il/.test(lower)) return "illustrious";
  return "sdxl";
}

function entryDedupKey(filename: string, subfolder: string): string {
  const sub = (subfolder || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").toLowerCase();
  const file = (filename || "").trim().toLowerCase();
  return `${sub}/${file}`;
}

interface ParsedPngMeta {
  width?: number;
  height?: number;
  promptJson?: Record<string, any>;
}

/**
 * Lê apenas os chunks IHDR, tEXt e iTXt de um PNG usando offsets posicionais no descritor,
 * pulando completamente os chunks IDAT (zero carregamento de pixels na RAM!).
 */
function readPngTextChunksOnly(filePath: string): ParsedPngMeta {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, "r");
    const stat = fs.fstatSync(fd);
    if (stat.size < 24) return {};

    const sig = Buffer.allocUnsafe(8);
    if (fs.readSync(fd, sig, 0, 8, 0) < 8 || !sig.equals(PNG_SIG)) {
      return {};
    }

    const result: ParsedPngMeta = {};
    let offset = 8;
    const hdrBuf = Buffer.allocUnsafe(8);

    while (offset + 12 <= stat.size) {
      if (fs.readSync(fd, hdrBuf, 0, 8, offset) < 8) break;
      const length = hdrBuf.readUInt32BE(0);
      const type = hdrBuf.toString("ascii", 4, 8);
      const dataOffset = offset + 8;
      const nextOffset = offset + 12 + length;

      if (nextOffset > stat.size) break;

      if (type === "IHDR" && length >= 8) {
        const ihdr = Buffer.allocUnsafe(8);
        if (fs.readSync(fd, ihdr, 0, 8, dataOffset) === 8) {
          result.width = ihdr.readUInt32BE(0);
          result.height = ihdr.readUInt32BE(4);
        }
      } else if ((type === "tEXt" || type === "iTXt") && length > 0 && length <= MAX_TEXT_CHUNK_BYTES) {
        const dataBuf = Buffer.allocUnsafe(length);
        if (fs.readSync(fd, dataBuf, 0, length, dataOffset) === length) {
          const nulIdx = dataBuf.indexOf(0);
          if (nulIdx > 0) {
            const keyword = dataBuf.toString("latin1", 0, nulIdx);
            if (keyword === "prompt") {
              let textValue = "";
              if (type === "tEXt") {
                textValue = dataBuf.toString("utf8", nulIdx + 1);
              } else {
                // iTXt: keyword\0 compFlag(1) compMethod(1) langTag\0 translatedKeyword\0 text
                const compFlag = dataBuf[nulIdx + 1] ?? 0;
                const afterMethod = nulIdx + 3;
                const langEnd = dataBuf.indexOf(0, afterMethod);
                if (langEnd !== -1) {
                  const transEnd = dataBuf.indexOf(0, langEnd + 1);
                  if (transEnd !== -1) {
                    const payload = dataBuf.subarray(transEnd + 1);
                    try {
                      textValue =
                        compFlag === 1
                          ? zlib.inflateSync(payload).toString("utf8")
                          : payload.toString("utf8");
                    } catch {
                      textValue = "";
                    }
                  }
                }
              }

              if (textValue.trim().startsWith("{")) {
                try {
                  result.promptJson = JSON.parse(textValue) as Record<string, any>;
                } catch {
                  // Ignora prompt JSON malformado
                }
              }
            }
          }
        }
      }

      offset = nextOffset;
      if (type === "IEND") break;
    }

    return result;
  } catch {
    return {};
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignora erro ao fechar fd
      }
    }
  }
}

function extractComfyFieldsFromPrompt(promptJson?: Record<string, any>): Partial<GalleryEntry> {
  if (!promptJson || typeof promptJson !== "object") return {};
  const nodes = Object.values(promptJson).filter(
    (n): n is { class_type: string; inputs?: Record<string, any> } =>
      Boolean(n && typeof n === "object" && typeof n.class_type === "string")
  );

  let workflowId: string | undefined;
  let checkpoint: string | undefined;
  let unetName: string | undefined;
  let textEncoderName: string | undefined;
  let vaeName: string | undefined;
  let isVPred = false;
  let seed: number | undefined;
  let steps: number | undefined;
  let cfg: number | undefined;
  let sampler: string | undefined;
  let scheduler: string | undefined;
  let denoise: number | undefined;
  let clipSkip: number | undefined;
  let positivePrompt: string | undefined;
  let negativePrompt: string | undefined;
  let isSpriteCutout = false;
  let spriteRemover: GalleryEntry["spriteRemover"];
  let samModelName: string | undefined;
  let samDeviceMode: string | undefined;
  let hasAuraFlow = false;
  let filmGrain: GalleryEntry["filmGrain"];
  let lut: GalleryEntry["lut"];
  const loras: LoraEntry[] = [];

  const traceTextFromLink = (link: unknown, depth = 0): string | undefined => {
    if (depth > 5 || !Array.isArray(link) || link.length < 1) return undefined;
    const node = promptJson[String(link[0])];
    if (!node || typeof node !== "object") return undefined;
    if (typeof node.inputs?.text === "string" && node.inputs.text.trim()) {
      return node.inputs.text.trim();
    }
    if (node.inputs?.positive) return traceTextFromLink(node.inputs.positive, depth + 1);
    if (node.inputs?.conditioning) return traceTextFromLink(node.inputs.conditioning, depth + 1);
    if (node.inputs?.conditioning_1) return traceTextFromLink(node.inputs.conditioning_1, depth + 1);
    return undefined;
  };

  for (const node of nodes) {
    const ct = node.class_type;
    const inp = node.inputs ?? {};

    if (ct === "CheckpointLoaderSimple" && typeof inp.ckpt_name === "string" && !checkpoint) {
      checkpoint = inp.ckpt_name;
      if (!workflowId) workflowId = "base_sdxl";
    } else if (ct === "UnetLoaderGGUF" && typeof inp.unet_name === "string" && !unetName) {
      unetName = inp.unet_name;
      workflowId = "base_qwen_edit";
    } else if (ct === "UNETLoader" && typeof inp.unet_name === "string" && !unetName) {
      unetName = inp.unet_name;
      workflowId = inferFamily(unetName) === "zimage" ? "base_zimage" : "base_anima";
    } else if ((ct === "CLIPLoader" || ct === "CLIPLoaderGGUF") && typeof inp.clip_name === "string" && !textEncoderName) {
      textEncoderName = inp.clip_name;
    } else if (ct === "ModelSamplingAuraFlow") {
      hasAuraFlow = true;
    } else if (ct === "ProPostFilmGrain" || ct === "LayerFilter: AddGrain") {
      filmGrain = {
        enabled: true,
        intensity: Number(inp.grain_power ?? 0.18),
        size: Number(inp.scale ?? inp.grain_scale ?? 1.0)
      };
    } else if (ct === "Image Film Grain") {
      filmGrain = { enabled: true, intensity: Number(inp.intensity ?? 0.18), size: 1.0 };
    } else if (ct === "FilmGrain") {
      filmGrain = { enabled: true, intensity: Number(inp.intensity ?? 18) / 100, size: 1.0 };
    } else if (ct === "ProPostApplyLUT" && typeof inp.lut_name === "string") {
      lut = {
        enabled: true,
        fileName: inp.lut_name,
        strength: Number(inp.strength ?? 0.7)
      };
    } else if (ct === "LayerColor: LUT Apply" && typeof inp.LUT === "string") {
      lut = {
        enabled: true,
        fileName: inp.LUT,
        strength: Number(inp.strength ?? 70) / 100
      };
    } else if (ct === "ImageApplyLUT+" && typeof inp.lut_file === "string") {
      lut = {
        enabled: true,
        fileName: inp.lut_file,
        strength: Number(inp.strength ?? 0.7)
      };
    } else if (ct === "VAELoader" && typeof inp.vae_name === "string" && !vaeName) {
      vaeName = inp.vae_name;
    } else if (ct === "ModelSamplingDiscrete" && inp.sampling === "v_prediction") {
      isVPred = true;
    } else if (ct === "CLIPSetLastLayer" && typeof inp.stop_at_clip_layer === "number") {
      clipSkip = inp.stop_at_clip_layer;
    } else if (ct === "LoraLoader" && typeof inp.lora_name === "string") {
      loras.push({
        name: inp.lora_name,
        strengthModel: Number(inp.strength_model ?? 1),
        strengthClip: Number(inp.strength_clip ?? 1),
        enabled: true
      });
    } else if (ct === "LoraLoaderModelOnly" && typeof inp.lora_name === "string") {
      const sm = Number(inp.strength_model ?? 1);
      loras.push({
        name: inp.lora_name,
        strengthModel: sm,
        strengthClip: sm,
        enabled: true
      });
    } else if (ct === "SAMLoader" && typeof inp.model_name === "string") {
      samModelName = inp.model_name;
      if (typeof inp.device_mode === "string") samDeviceMode = inp.device_mode;
    } else if (ct === "RMBG") {
      isSpriteCutout = true;
      const m = String(inp.model ?? "RMBG-2.0");
      spriteRemover = {
        engine: m === "BEN3" ? "ben3" : m === "BEN2" ? "ben2" : "rmbg_20",
        processRes: typeof inp.process_res === "number" ? inp.process_res : undefined,
        sensitivity: typeof inp.sensitivity === "number" ? inp.sensitivity : undefined,
        refineForeground: typeof inp.refine_foreground === "boolean" ? inp.refine_foreground : undefined,
        unloadModel: typeof inp.unload_model === "boolean" ? inp.unload_model : undefined
      };
    } else if (ct === "BiRefNetRMBG") {
      isSpriteCutout = true;
      spriteRemover = {
        engine: "birefnet_hr",
        sensitivity: typeof inp.sensitivity === "number" ? inp.sensitivity : undefined,
        refineForeground: typeof inp.refine_foreground === "boolean" ? inp.refine_foreground : undefined,
        unloadModel: typeof inp.unload_model === "boolean" ? inp.unload_model : undefined
      };
    } else if (/RmBgUltra|RemBgUltra|imageRemBg/i.test(ct)) {
      isSpriteCutout = true;
      spriteRemover = { engine: "rmbg_14_legacy" };
    } else if ((ct === "KSampler" || ct === "KSamplerAdvanced") && seed === undefined) {
      if (typeof inp.seed === "number") seed = inp.seed;
      else if (typeof inp.noise_seed === "number") seed = inp.noise_seed;
      if (typeof inp.steps === "number") steps = inp.steps;
      if (typeof inp.cfg === "number") cfg = inp.cfg;
      if (typeof inp.sampler_name === "string") sampler = inp.sampler_name;
      if (typeof inp.scheduler === "string") scheduler = inp.scheduler;
      if (typeof inp.denoise === "number") denoise = inp.denoise;
      positivePrompt = traceTextFromLink(inp.positive);
      negativePrompt = traceTextFromLink(inp.negative);
    }
  }

  if (workflowId === "base_anima" && hasAuraFlow) {
    workflowId = "base_zimage";
  }

  return {
    workflowId,
    checkpoint,
    unetName,
    textEncoderName,
    family: unetName
      ? workflowId === "base_qwen_edit"
        ? "qwen_edit"
        : workflowId === "base_zimage"
          ? "zimage"
          : inferFamily(unetName) ?? "anima"
      : inferFamily(checkpoint),
    vaeName: vaeName || (checkpoint ? "baked" : undefined),
    isVPred,
    seed,
    steps,
    cfg,
    sampler,
    scheduler,
    denoise,
    clipSkip,
    positivePrompt,
    negativePrompt,
    ...(loras.length > 0 ? { loras } : {}),
    ...(filmGrain ? { filmGrain } : {}),
    ...(lut ? { lut } : {}),
    ...(spriteRemover ? { spriteRemover } : {}),
    ...(samModelName ? { samModelName } : {}),
    ...(samDeviceMode ? { samDeviceMode } : {}),
    isSpriteCutout
  };
}

function collectPngFilesRecursive(
  rootDir: string,
  currentDir: string,
  out: Array<{ absPath: string; relSubfolder: string; filename: string; mtimeMs: number }>
): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectPngFilesRecursive(rootDir, full, out);
    } else if (entry.isFile() && /\.png$/i.test(entry.name)) {
      try {
        const stat = fs.statSync(full);
        const relDir = path.relative(rootDir, currentDir).replace(/\\/g, "/");
        out.push({
          absPath: full,
          relSubfolder: relDir === "." ? "" : relDir,
          filename: entry.name,
          mtimeMs: stat.mtimeMs
        });
      } catch {
        // Ignora arquivo inacessível
      }
    }
  }
}

export class GalleryStore {
  private readonly indexPath: string;
  private readonly getConfig: () => AppConfig;

  constructor(runtimeDir: string, getConfig: () => AppConfig) {
    this.indexPath = path.join(runtimeDir, "data", "history", "gallery_index.json");
    this.getConfig = getConfig;
  }

  private getOutputDir(): string {
    return this.getConfig().comfyOutputDir?.trim() || "";
  }

  private loadRawEntries(): GalleryEntry[] {
    if (!fs.existsSync(this.indexPath)) return [];
    try {
      const raw = fs.readFileSync(this.indexPath, "utf-8");
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as GalleryEntry[]) : [];
    } catch (err) {
      console.error("[GalleryStore] Erro ao ler gallery_index.json:", err);
      return [];
    }
  }

  private saveRawEntriesAtomic(entries: GalleryEntry[]): void {
    const dir = path.dirname(this.indexPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.indexPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(entries, null, 2), "utf-8");
    fs.renameSync(tmpPath, this.indexPath);
  }

  private resolveEntryLocalPath(entry: GalleryEntry): string | undefined {
    if (entry.localPath && fs.existsSync(entry.localPath)) {
      return entry.localPath;
    }
    if (entry.type === "output") {
      const outDir = this.getOutputDir();
      if (outDir && fs.existsSync(outDir)) {
        const candidate = entry.subfolder
          ? path.join(outDir, entry.subfolder, entry.filename)
          : path.join(outDir, entry.filename);
        if (fs.existsSync(candidate)) {
          return candidate;
        }
      }
    }
    return undefined;
  }

  private hydratePreviewUrl(entry: GalleryEntry): GalleryEntry {
    const localPath = this.resolveEntryLocalPath(entry);
    if (localPath) {
      return {
        ...entry,
        localPath,
        previewUrl: buildStudioFileUrl(localPath)
      };
    }
    const baseUrl = (this.getConfig().comfyUrl || "http://127.0.0.1:8188").replace(/\/+$/, "");
    const params = new URLSearchParams({
      filename: entry.filename,
      subfolder: entry.subfolder ?? "",
      type: entry.type ?? "output"
    });
    return {
      ...entry,
      previewUrl: `${baseUrl}/view?${params.toString()}`
    };
  }

  public addEntries(newEntries: GalleryEntry[]): GalleryEntry[] {
    if (newEntries.length === 0) return [];
    const current = this.loadRawEntries();
    const existingKeys = new Set(current.map((e) => entryDedupKey(e.filename, e.subfolder)));

    const toPrepend: GalleryEntry[] = [];
    for (const item of newEntries) {
      const key = entryDedupKey(item.filename, item.subfolder);
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      toPrepend.push(item);
    }

    if (toPrepend.length > 0) {
      const updated = [...toPrepend, ...current];
      this.saveRawEntriesAtomic(updated);
    }

    return toPrepend.map((e) => this.hydratePreviewUrl(e));
  }

  public recordGeneratedImages(
    req: GenerationRequest,
    images: GeneratedImageInfo[]
  ): GalleryEntry[] {
    const now = new Date().toISOString();
    const outDir = this.getOutputDir();
    const meta = req.metadata ?? {};

    const entries: GalleryEntry[] = images.map((img) => {
      const sub = img.subfolder ?? "";
      const candidatePath =
        img.type === "output" && outDir
          ? sub
            ? path.join(outDir, sub, img.filename)
            : path.join(outDir, img.filename)
          : undefined;
      const localPath = candidatePath && fs.existsSync(candidatePath) ? candidatePath : undefined;

      return {
        id: crypto.randomUUID(),
        filename: img.filename,
        subfolder: sub,
        type: img.type === "input" || img.type === "temp" ? img.type : "output",
        ...(localPath ? { localPath } : {}),
        createdAt: now,
        favorite: false,
        source: "studio",
        workMode: req.workMode,
        styleId: meta.styleId,
        styleName: meta.styleName,
        family: meta.family ?? inferFamily(req.unetName || req.checkpoint),
        characterId: meta.characterId,
        characterName: meta.characterName,
        outfitId: meta.outfitId,
        outfitName: meta.outfitName,
        sceneId: meta.sceneId,
        sceneName: meta.sceneName,
        workflowId: req.workflowId,
        checkpoint: req.checkpoint,
        unetName: req.unetName,
        textEncoderName: req.textEncoderName,
        vaeName: req.vaeName,
        isVPred: req.isVPred,
        width: req.width,
        height: req.height,
        steps: req.steps,
        cfg: req.cfg,
        sampler: req.sampler,
        scheduler: req.scheduler,
        clipSkip: req.clipSkip,
        seed: img.seed ?? req.seed,
        denoise: req.workMode === "img2img" && req.img2img ? req.img2img.denoise : req.denoise,
        positivePrompt: req.positivePrompt,
        negativePrompt: req.negativePrompt,
        poseAndExpression: meta.poseAndExpression,
        extraPositive: meta.extraPositive,
        extraNegative: meta.extraNegative,
        loras: (req.loras ?? []).filter((l) => l.enabled),
        ...(req.filmGrain?.enabled ? { filmGrain: { ...req.filmGrain } } : {}),
        ...(req.lut?.enabled && req.lut.fileName ? { lut: { ...req.lut } } : {}),
        ...(req.crossEngineDetailer?.enabled
          ? { crossEngineDetailer: { ...req.crossEngineDetailer } }
          : {}),
        isSpriteCutout: Boolean(
          (req.spriteCutout?.enabled || req.spriteMode) && img.filename.toLowerCase().includes("_sprite")
        ),
        ...(req.spriteRemover ? { spriteRemover: { ...req.spriteRemover } } : {}),
        ...(req.samModelName ? { samModelName: req.samModelName } : {}),
        ...(req.samDeviceMode ? { samDeviceMode: req.samDeviceMode } : {})
      };
    });

    return this.addEntries(entries);
  }

  public listEntries(filters: GalleryQueryFilters = {}): GalleryListResult {
    const all = this.loadRawEntries();

    const charMap = new Map<string, string>();
    const styleMap = new Map<string, string>();
    for (const e of all) {
      if (e.characterId && e.characterName) charMap.set(e.characterId, e.characterName);
      if (e.styleId && e.styleName) styleMap.set(e.styleId, e.styleName);
    }

    const q = (filters.search ?? "").trim().toLowerCase();
    const filtered = all.filter((e) => {
      if (filters.favoritesOnly && !e.favorite) return false;
      if (filters.characterId && e.characterId !== filters.characterId) return false;
      if (filters.styleId && e.styleId !== filters.styleId) return false;
      if (filters.family && e.family !== filters.family) return false;
      if (filters.workMode && e.workMode !== filters.workMode) return false;
      if (q) {
        const hay = [
          e.filename,
          e.subfolder,
          e.characterName,
          e.styleName,
          e.outfitName,
          e.sceneName,
          e.checkpoint,
          e.unetName,
          e.textEncoderName,
          e.positivePrompt,
          e.negativePrompt
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const pageSize = Math.max(1, Math.min(100, Number(filters.pageSize) || 36));
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.max(1, Math.min(totalPages, Number(filters.page) || 1));
    const start = (page - 1) * pageSize;
    const pageItems = filtered.slice(start, start + pageSize).map((e) => this.hydratePreviewUrl(e));

    return {
      items: pageItems,
      total,
      page,
      totalPages,
      availableCharacters: Array.from(charMap.entries())
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      availableStyles: Array.from(styleMap.entries())
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name))
    };
  }

  public toggleFavorite(id: string): GalleryEntry | null {
    const all = this.loadRawEntries();
    let updated: GalleryEntry | null = null;
    for (const item of all) {
      if (item.id === id) {
        item.favorite = !item.favorite;
        updated = item;
        break;
      }
    }
    if (updated) {
      this.saveRawEntriesAtomic(all);
      return this.hydratePreviewUrl(updated);
    }
    return null;
  }

  public async deleteEntry(
    id: string,
    deleteFileOnDisk: boolean
  ): Promise<{ removed: boolean; trashedFile: boolean }> {
    const all = this.loadRawEntries();
    const target = all.find((e) => e.id === id);
    if (!target) return { removed: false, trashedFile: false };

    let trashedFile = false;
    if (deleteFileOnDisk) {
      const absPath = this.resolveEntryLocalPath(target);
      const outDir = path.resolve(this.getOutputDir());
      if (absPath && fs.existsSync(absPath)) {
        const resolved = path.resolve(absPath);
        // Só permite enviar à Lixeira se estiver estritamente dentro de comfyOutputDir
        if (resolved.toLowerCase().startsWith((outDir + path.sep).toLowerCase())) {
          try {
            await shell.trashItem(resolved);
            trashedFile = true;
          } catch (err) {
            console.error("[GalleryStore] Falha ao mover para Lixeira:", err);
          }
        }
      }
    }

    const next = all.filter((e) => e.id !== id);
    this.saveRawEntriesAtomic(next);
    return { removed: true, trashedFile };
  }

  public scanComfyOutputDir(limit = 300): GalleryScanResult {
    const outDir = this.getOutputDir();
    if (!outDir || !fs.existsSync(outDir)) {
      return {
        scannedFiles: 0,
        importedCount: 0,
        outputDir: outDir,
        dirExists: false
      };
    }

    const found: Array<{ absPath: string; relSubfolder: string; filename: string; mtimeMs: number }> = [];
    collectPngFilesRecursive(outDir, outDir, found);
    found.sort((a, b) => b.mtimeMs - a.mtimeMs);
    const slice = found.slice(0, Math.max(1, limit));

    const current = this.loadRawEntries();
    const existingKeys = new Set(current.map((e) => entryDedupKey(e.filename, e.subfolder)));

    const imported: GalleryEntry[] = [];
    for (const file of slice) {
      const key = entryDedupKey(file.filename, file.relSubfolder);
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);

      const pngMeta = readPngTextChunksOnly(file.absPath);
      const fields = extractComfyFieldsFromPrompt(pngMeta.promptJson);

      imported.push({
        id: crypto.randomUUID(),
        filename: file.filename,
        subfolder: file.relSubfolder,
        type: "output",
        localPath: file.absPath,
        createdAt: new Date(file.mtimeMs).toISOString(),
        favorite: false,
        source: "comfy_import",
        width: pngMeta.width,
        height: pngMeta.height,
        ...fields
      });
    }

    if (imported.length > 0) {
      const merged = [...current, ...imported].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      this.saveRawEntriesAtomic(merged);
    }

    return {
      scannedFiles: slice.length,
      importedCount: imported.length,
      outputDir: outDir,
      dirExists: true
    };
  }
}
