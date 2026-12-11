import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import {
  AppConfig,
  LoraCatalogEntry,
  LoraCatalogEntryPatch,
  LoraCatalogFile,
  LoraCatalogSyncResult,
  LoraFolderEngine
} from "../shared/types";
import { NetworkGuard } from "./networkGuard";

const CATALOG_VERSION = "1.2.9";
const MAX_HEADER_BYTES = 8 * 1024 * 1024; // Limite de segurança: 8 MB

const GENERIC_TRAINING_TAGS = new Set([
  "1girl",
  "1boy",
  "2girls",
  "2boys",
  "multiple girls",
  "multiple boys",
  "solo",
  "solo focus",
  "looking at viewer",
  "looking away",
  "looking back",
  "simple background",
  "white background",
  "black background",
  "grey background",
  "transparent background",
  "masterpiece",
  "best quality",
  "high quality",
  "highres",
  "absurdres",
  "newest",
  "very aesthetic",
  "aesthetic",
  "score_9",
  "score_8_up",
  "score_7_up",
  "score_6_up",
  "score_5_up",
  "score_4_up",
  "source_anime",
  "upper body",
  "full body",
  "cowboy shot",
  "portrait",
  "close-up",
  "standing",
  "sitting",
  "lying",
  "smile",
  "open mouth",
  "closed mouth",
  "blush",
  "long hair",
  "short hair",
  "medium hair",
  "bangs",
  "breasts",
  "large breasts",
  "medium breasts",
  "small breasts",
  "cleavage",
  "navel",
  "thighs",
  "outdoors",
  "indoors",
  "day",
  "night",
  "gloves",
  "jewelry",
  "earrings",
  "hair ornament",
  "parted lips",
  "realistic",
  "photorealistic",
  "3d"
]);

function toForwardSlash(relPath: string): string {
  return (relPath || "").replace(/\\/g, "/").replace(/^\/+/, "").trim();
}

function toBackslash(relPath: string): string {
  return (relPath || "").replace(/\//g, "\\").replace(/^\\+/, "").trim();
}

function canonicalKey(relPath: string): string {
  return toForwardSlash(relPath).toLowerCase();
}

function extractBaseName(relPath: string): string {
  const parts = toForwardSlash(relPath).split("/");
  return parts[parts.length - 1] || relPath.trim();
}

function cleanDisplayName(fileName: string): string {
  return fileName.replace(/\.(safetensors|pt|ckpt)$/i, "").trim() || fileName;
}

function stripHtml(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/p>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return undefined;
  return cleaned.length > 260 ? `${cleaned.slice(0, 257)}...` : cleaned;
}

function inferEngineFromFolder(firstFolder: string): LoraFolderEngine | null {
  const clean = firstFolder.trim().toLowerCase();
  if (!clean) return null;
  if (clean === "illustrious_noobai" || clean === "illustrious" || clean === "noobai") {
    return "illustrious_noobai";
  }
  if (clean === "pony" || clean === "ponyxl" || clean === "pdxl") {
    return "pony";
  }
  if (clean === "anima") {
    return "anima";
  }
  if (clean === "z-image" || clean === "z_image" || clean === "zimage") {
    return "zimage";
  }
  if (clean === "sdxl") {
    return "sdxl";
  }
  if (clean === "qwen_edit" || clean === "qwen-edit" || clean === "qwenedit") {
    return "qwen_edit";
  }
  if (clean === "flux") {
    return "flux";
  }
  if (clean === "sd15" || clean === "sd1.5") {
    return "sd15";
  }
  return null;
}

function classifyEngineFromText(text: string): LoraFolderEngine {
  const lower = (text || "").toLowerCase();
  if (!lower.trim()) return "unknown";

  const withoutAnimagine = lower.replace(/animagine/g, "");
  if (/qwen[-_ ]?image|qwen[-_ ]?edit|(?:^|[\\/])qwen[-_]?edit[\\/]/.test(lower)) {
    return "qwen_edit";
  }
  if (
    /z[-_ ]?image|(?:^|[^a-z0-9])zit(?:$|[^a-z0-9])|z[-_]?turbo|(?:^|[\\/])z[-_]?image[\\/]/.test(
      lower
    )
  ) {
    return "zimage";
  }
  if (
    /(?:^|[^a-z0-9])anima(?:$|[^a-z0-9])|wai[-_]?anima|hassaku[-_]?anima|nova[-_]?anime[-_]?am|moefussion[-_]?v3|(?:^|[\\/])anima[\\/]|cosmos/.test(
      withoutAnimagine
    )
  ) {
    return "anima";
  }
  if (
    /noobai|noob[-_ ]?xl|noob[-_ ]?vpred|v[-_ ]?pred|illustrious|ilxl|(?:^|[^a-z0-9])(ill|il|ilv\d+)(?:[^a-z0-9]|$)|[-_]il(?:[-_.]|$)|^il[-_]/.test(
      lower
    )
  ) {
    return "illustrious_noobai";
  }
  if (/pony|pdxl|(?:^|[^a-z0-9])(pxl|xlp)(?:[^a-z0-9]|$)/.test(lower)) {
    return "pony";
  }
  if (/flux|klein|chroma/.test(lower)) {
    return "flux";
  }
  if (/sdxl|sd_xl_base|sd_xl|(?:^|[^a-z0-9])xl(?:[^a-z0-9]|$)/.test(lower)) {
    return "sdxl";
  }
  if (/sd_v1|sd1\.?5|v1[-_.]?5|runwayml/.test(lower)) {
    return "sd15";
  }
  return "unknown";
}

function mapCivitaiBaseModel(baseModel?: string): LoraFolderEngine {
  const lower = (baseModel ?? "").toLowerCase();
  const withoutAnimagine = lower.replace(/animagine/g, "");
  if (/qwen[-_ ]?image|qwen[-_ ]?edit/.test(lower)) return "qwen_edit";
  if (/z[-_ ]?image|(?:^|[^a-z0-9])zit(?:$|[^a-z0-9])|z[-_]?turbo/.test(lower)) return "zimage";
  if (/(?:^|[^a-z0-9])anima(?:$|[^a-z0-9])|cosmos/.test(withoutAnimagine)) return "anima";
  if (lower.includes("illustrious") || lower.includes("noobai") || lower.includes("noob")) {
    return "illustrious_noobai";
  }
  if (lower.includes("pony")) return "pony";
  if (lower.includes("flux")) return "flux";
  if (lower.includes("sdxl")) return "sdxl";
  if (lower.includes("sd 1.5") || lower.includes("sd 1.4") || lower.includes("sd1")) return "sd15";
  return classifyEngineFromText(lower);
}

function mapLegacyFamilyToEngine(family?: string): LoraFolderEngine {
  const clean = (family ?? "").trim().toLowerCase();
  if (clean === "illustrious" || clean === "noobai" || clean === "illustrious_noobai") {
    return "illustrious_noobai";
  }
  if (
    clean === "pony" ||
    clean === "anima" ||
    clean === "zimage" ||
    clean === "sdxl" ||
    clean === "qwen_edit" ||
    clean === "flux" ||
    clean === "sd15"
  ) {
    return clean;
  }
  return "unknown";
}

function detectIsSlider(category: string, fileName: string): boolean {
  const catLower = (category || "").toLowerCase();
  if (catLower.includes("slider")) return true;
  const nameLower = (fileName || "").toLowerCase();
  return /slider|detailer|add[-_ ]?detail|enhancer|more[-_ ]?detail/i.test(nameLower);
}

function parseTwoLevelPath(normalizedPath: string): {
  folderEngine: LoraFolderEngine | null;
  category: string;
  fileName: string;
} {
  const parts = normalizedPath.split("/").filter(Boolean);
  const fileName = parts[parts.length - 1] || normalizedPath;
  if (parts.length >= 3) {
    return {
      folderEngine: inferEngineFromFolder(parts[0]),
      category: parts[1].trim() || "Geral",
      fileName
    };
  }
  if (parts.length === 2) {
    const engineFromFirst = inferEngineFromFolder(parts[0]);
    return {
      folderEngine: engineFromFirst,
      category: engineFromFirst ? "Geral" : parts[0].trim() || "Geral",
      fileName
    };
  }
  return {
    folderEngine: null,
    category: "Geral",
    fileName
  };
}

function readSafetensorsMetadata(filePath: string): Record<string, any> | null {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, "r");
    const lenBuf = Buffer.allocUnsafe(8);
    const bytesReadLen = fs.readSync(fd, lenBuf, 0, 8, 0);
    if (bytesReadLen < 8) return null;

    const headerLenBig = lenBuf.readBigUInt64LE(0);
    if (headerLenBig <= 0n || headerLenBig > BigInt(MAX_HEADER_BYTES)) {
      return null;
    }

    const headerLen = Number(headerLenBig);
    const headerBuf = Buffer.allocUnsafe(headerLen);
    const bytesReadHeader = fs.readSync(fd, headerBuf, 0, headerLen, 8);
    if (bytesReadHeader < headerLen) return null;

    const parsed = JSON.parse(headerBuf.toString("utf8")) as Record<string, any>;
    const meta = parsed?.__metadata__;
    if (meta && typeof meta === "object") {
      return meta as Record<string, any>;
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignora erro ao fechar descriptor
      }
    }
  }
}

function extractTriggersFromMetadata(meta: Record<string, any>): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  const pushTag = (raw: string) => {
    const clean = raw.trim().replace(/\s+/g, " ");
    if (!clean || clean.length < 2 || clean.length > 80) return;
    const norm = clean.toLowerCase();
    if (seen.has(norm)) return;
    seen.add(norm);
    result.push(clean);
  };

  // 1. modelspec.trigger_phrase (prioridade máxima)
  const triggerPhrase = meta["modelspec.trigger_phrase"] ?? meta.trigger_phrase;
  if (typeof triggerPhrase === "string" && triggerPhrase.trim()) {
    for (const part of triggerPhrase.split(",")) {
      pushTag(part);
    }
  }

  // 2. ss_tag_frequency (agrega contagens entre datasets, filtra genéricas e pega Top 8)
  const rawFreq = meta.ss_tag_frequency;
  if (rawFreq) {
    try {
      const freqObj = typeof rawFreq === "string" ? JSON.parse(rawFreq) : rawFreq;
      if (freqObj && typeof freqObj === "object") {
        const totals = new Map<string, number>();
        for (const bucket of Object.values(freqObj as Record<string, any>)) {
          if (!bucket || typeof bucket !== "object") continue;
          for (const [rawTag, rawCount] of Object.entries(bucket as Record<string, any>)) {
            const count = Number(rawCount);
            if (!Number.isFinite(count) || count <= 0) continue;
            const cleanTag = rawTag.trim().replace(/\s+/g, " ");
            const norm = cleanTag.toLowerCase();
            if (!cleanTag || GENERIC_TRAINING_TAGS.has(norm)) continue;
            if (/^score_\d/i.test(norm) || /^rating[:_]/i.test(norm)) continue;
            totals.set(cleanTag, (totals.get(cleanTag) ?? 0) + count);
          }
        }

        const sorted = Array.from(totals.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8);

        for (const [tag] of sorted) {
          pushTag(tag);
          if (result.length >= 10) break;
        }
      }
    } catch {
      // Ignora JSON malformado em ss_tag_frequency
    }
  }

  return result.slice(0, 10);
}

function collectLoraFilesRecursive(rootDir: string, currentDir: string, out: string[]): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectLoraFilesRecursive(rootDir, full, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (ext === ".safetensors" || ext === ".pt" || ext === ".ckpt") {
        out.push(path.relative(rootDir, full));
      }
    }
  }
}

async function computeFileSha256Streaming(filePath: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex").toUpperCase()));
  });
}

function clampStrength(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(-2, Math.min(2, Math.round(n * 100) / 100));
}

export class LoraInspector {
  private readonly catalogPath: string;
  private readonly legacyCatalogPath: string;
  private readonly guard: NetworkGuard;
  private readonly getConfig: () => AppConfig;

  constructor(runtimeDir: string, guard: NetworkGuard, getConfig: () => AppConfig) {
    this.catalogPath = path.join(runtimeDir, "data", "loras_catalog.json");
    this.legacyCatalogPath = path.join(runtimeDir, "data", "cache", "lora_catalog.json");
    this.guard = guard;
    this.getConfig = getConfig;
  }

  private getLorasDir(): string {
    return this.getConfig().comfyLorasDir?.trim() || "";
  }

  private normalizeEntry(key: string, raw: Record<string, any>): LoraCatalogEntry {
    const normalizedPath = toForwardSlash(raw.normalizedPath || key || raw.comfyName || raw.filename || "");
    const comfyName =
      typeof raw.comfyName === "string" && raw.comfyName.trim()
        ? raw.comfyName.trim()
        : toBackslash(normalizedPath);
    const parsedPath = parseTwoLevelPath(normalizedPath);
    const fileName =
      typeof raw.fileName === "string" && raw.fileName.trim()
        ? raw.fileName.trim()
        : parsedPath.fileName;
    const displayName =
      typeof raw.displayName === "string" && raw.displayName.trim()
        ? raw.displayName.trim()
        : cleanDisplayName(fileName);
    const engine: LoraFolderEngine =
      typeof raw.engine === "string" && raw.engine.trim()
        ? mapLegacyFamilyToEngine(raw.engine)
        : parsedPath.folderEngine ?? classifyEngineFromText(normalizedPath);
    const category =
      typeof raw.category === "string" && raw.category.trim()
        ? raw.category.trim()
        : parsedPath.category;
    const isSlider =
      typeof raw.isSlider === "boolean" ? raw.isSlider : detectIsSlider(category, fileName);

    const triggerWords =
      typeof raw.triggerWords === "string"
        ? raw.triggerWords
        : Array.isArray(raw.triggerWords)
          ? raw.triggerWords.map((t: unknown) => String(t ?? "").trim()).filter(Boolean).join(", ")
          : "";

    const detectedTriggerWords = Array.isArray(raw.detectedTriggerWords)
      ? raw.detectedTriggerWords.map((t: unknown) => String(t ?? "").trim()).filter(Boolean)
      : triggerWords
        ? triggerWords
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : [];

    return {
      comfyName,
      normalizedPath,
      fileName,
      displayName,
      engine,
      category,
      isSlider,
      triggerWords,
      detectedTriggerWords,
      defaultStrengthModel: clampStrength(raw.defaultStrengthModel, 0.75),
      defaultStrengthClip: clampStrength(raw.defaultStrengthClip, 0.75),
      minStrength: typeof raw.minStrength === "number" && Number.isFinite(raw.minStrength) ? raw.minStrength : -1.0,
      maxStrength: typeof raw.maxStrength === "number" && Number.isFinite(raw.maxStrength) ? raw.maxStrength : 1.5,
      notes: typeof raw.notes === "string" ? raw.notes : "",
      favorite: Boolean(raw.favorite),
      userEdited: Boolean(raw.userEdited),
      ...(raw.missingOnDisk === true ? { missingOnDisk: true } : {}),
      ...(typeof raw.baseModelRaw === "string" && raw.baseModelRaw.trim()
        ? { baseModelRaw: raw.baseModelRaw.trim() }
        : {}),
      ...(typeof raw.sha256 === "string" && raw.sha256.trim() ? { sha256: raw.sha256.trim() } : {}),
      ...(raw.source ? { source: raw.source } : {}),
      ...(typeof raw.updatedAt === "string" && raw.updatedAt.trim()
        ? { updatedAt: raw.updatedAt.trim() }
        : {})
    };
  }

  private readLegacyCacheEntries(): Record<string, LoraCatalogEntry> {
    if (!fs.existsSync(this.legacyCatalogPath)) return {};
    try {
      const raw = fs.readFileSync(this.legacyCatalogPath, "utf-8");
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return {};

      const migrated: Record<string, LoraCatalogEntry> = {};
      for (const [oldKey, rawItem] of Object.entries(parsed as Record<string, any>)) {
        if (!rawItem || typeof rawItem !== "object") continue;
        const normalizedPath = toForwardSlash(rawItem.filename || oldKey);
        if (!normalizedPath) continue;

        const parsedPath = parseTwoLevelPath(normalizedPath);
        const triggersArr: string[] = Array.isArray(rawItem.triggerWords)
          ? rawItem.triggerWords.map((t: unknown) => String(t ?? "").trim()).filter(Boolean)
          : [];
        const triggerStr = triggersArr.join(", ");
        const weight = clampStrength(rawItem.recommendedWeight, 0.75);
        const isUserEdited =
          rawItem.source === "manual" ||
          rawItem.userCategoryOverride === true ||
          rawItem.favorite === true;

        migrated[normalizedPath] = {
          comfyName: toBackslash(normalizedPath),
          normalizedPath,
          fileName: parsedPath.fileName,
          displayName: cleanDisplayName(parsedPath.fileName),
          engine: parsedPath.folderEngine ?? mapLegacyFamilyToEngine(rawItem.family),
          category: parsedPath.category,
          isSlider: detectIsSlider(parsedPath.category, parsedPath.fileName),
          triggerWords: triggerStr,
          detectedTriggerWords: triggersArr,
          defaultStrengthModel: weight,
          defaultStrengthClip: weight,
          minStrength: -1.0,
          maxStrength: 1.5,
          notes: typeof rawItem.description === "string" ? rawItem.description : "",
          favorite: Boolean(rawItem.favorite),
          userEdited: isUserEdited,
          ...(typeof rawItem.baseModelRaw === "string" ? { baseModelRaw: rawItem.baseModelRaw } : {}),
          ...(typeof rawItem.sha256 === "string" ? { sha256: rawItem.sha256 } : {}),
          source: rawItem.source ?? "filename_heuristic",
          updatedAt: typeof rawItem.updatedAt === "string" ? rawItem.updatedAt : new Date().toISOString()
        };
      }
      return migrated;
    } catch (err) {
      console.warn("[LoraInspector] Falha ao ler cache legado lora_catalog.json:", err);
      return {};
    }
  }

  public getCatalogFile(): LoraCatalogFile {
    if (fs.existsSync(this.catalogPath)) {
      try {
        const raw = fs.readFileSync(this.catalogPath, "utf-8");
        const parsed = JSON.parse(raw) as Partial<LoraCatalogFile>;
        const entries: Record<string, LoraCatalogEntry> = {};
        if (parsed && typeof parsed === "object" && parsed.entries && typeof parsed.entries === "object") {
          for (const [k, v] of Object.entries(parsed.entries)) {
            if (!v || typeof v !== "object") continue;
            const norm = this.normalizeEntry(k, v as Record<string, any>);
            entries[norm.normalizedPath] = norm;
          }
        }
        return {
          version: typeof parsed?.version === "string" ? parsed.version : CATALOG_VERSION,
          updatedAt: typeof parsed?.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
          entries
        };
      } catch (err) {
        console.error("[LoraInspector] Erro ao ler loras_catalog.json:", err);
      }
    }

    // Migração não-destrutiva do antigo runtime/data/cache/lora_catalog.json
    const legacyEntries = this.readLegacyCacheEntries();
    return {
      version: CATALOG_VERSION,
      updatedAt: new Date().toISOString(),
      entries: legacyEntries
    };
  }

  private saveCatalogFile(file: LoraCatalogFile): void {
    const dir = path.dirname(this.catalogPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const sortedEntries: Record<string, LoraCatalogEntry> = {};
    for (const key of Object.keys(file.entries).sort((a, b) => a.localeCompare(b, "pt-BR"))) {
      sortedEntries[key] = file.entries[key];
    }
    const payload: LoraCatalogFile = {
      version: CATALOG_VERSION,
      updatedAt: new Date().toISOString(),
      entries: sortedEntries
    };
    fs.writeFileSync(this.catalogPath, JSON.stringify(payload, null, 2), "utf-8");
  }

  private findEntryKey(
    entries: Record<string, LoraCatalogEntry>,
    keyOrName: string
  ): string | null {
    const norm = toForwardSlash(keyOrName);
    if (!norm) return null;
    if (entries[norm]) return norm;

    const targetCanon = canonicalKey(norm);
    for (const k of Object.keys(entries)) {
      if (canonicalKey(k) === targetCanon) return k;
      if (canonicalKey(entries[k].comfyName) === targetCanon) return k;
    }

    const targetBase = extractBaseName(norm).toLowerCase();
    for (const k of Object.keys(entries)) {
      if (extractBaseName(k).toLowerCase() === targetBase) return k;
    }
    return null;
  }

  private resolveLoraFilePath(keyOrName: string): string | null {
    const lorasDir = this.getLorasDir();
    if (!lorasDir || !fs.existsSync(lorasDir)) return null;

    const cleanRel = toBackslash(keyOrName);
    const direct = path.join(lorasDir, cleanRel);
    if (fs.existsSync(direct)) return direct;

    const allFiles: string[] = [];
    collectLoraFilesRecursive(lorasDir, lorasDir, allFiles);
    const targetLower = canonicalKey(cleanRel);
    const targetBase = extractBaseName(cleanRel).toLowerCase();

    const exactRel = allFiles.find((f) => canonicalKey(f) === targetLower);
    if (exactRel) return path.join(lorasDir, exactRel);

    const byBase = allFiles.find((f) => extractBaseName(f).toLowerCase() === targetBase);
    if (byBase) return path.join(lorasDir, byBase);

    return null;
  }

  public rescanLorasCatalog(
    comfyLoras?: string[],
    reparseExistingHeaders = false
  ): LoraCatalogSyncResult {
    const lorasDir = this.getLorasDir();
    const dirExists = Boolean(lorasDir) && fs.existsSync(lorasDir);
    const currentFile = this.getCatalogFile();
    const existingEntries = currentFile.entries;
    const legacyEntries = !fs.existsSync(this.catalogPath) ? {} : this.readLegacyCacheEntries();

    // Índice de entradas existentes (por caminho canônico e por basename para migração 1-nível -> 2-níveis)
    const byCanon = new Map<string, LoraCatalogEntry>();
    const byBase = new Map<string, LoraCatalogEntry>();

    const indexSource = (map: Record<string, LoraCatalogEntry>, overwriteOnlyIfUserEdited: boolean) => {
      for (const entry of Object.values(map)) {
        const canon = canonicalKey(entry.normalizedPath);
        const base = extractBaseName(entry.normalizedPath).toLowerCase();
        if (!overwriteOnlyIfUserEdited || !byCanon.has(canon) || entry.userEdited) {
          byCanon.set(canon, entry);
        }
        const prevBase = byBase.get(base);
        if (!prevBase || (entry.userEdited && !prevBase.userEdited)) {
          byBase.set(base, entry);
        }
      }
    };

    indexSource(legacyEntries, false);
    indexSource(existingEntries, false);

    // 1. Coleta arquivos do disco
    const diskRelFiles: string[] = [];
    if (dirExists) {
      collectLoraFilesRecursive(lorasDir, lorasDir, diskRelFiles);
    }

    const diskByCanon = new Map<string, string>();
    const diskByBase = new Map<string, string>();
    for (const rel of diskRelFiles) {
      diskByCanon.set(canonicalKey(rel), rel);
      diskByBase.set(extractBaseName(rel).toLowerCase(), rel);
    }

    // 2. Unifica lista de /object_info/LoraLoader (fonte da verdade para comfyName) + disco
    const comfyList = Array.isArray(comfyLoras) ? comfyLoras.filter((x) => typeof x === "string" && x.trim()) : [];
    const comfySynced = comfyList.length > 0;

    interface Candidate {
      comfyName: string;
      normalizedPath: string;
      diskRelPath: string | null;
    }

    const candidatesByCanon = new Map<string, Candidate>();

    for (const cName of comfyList) {
      const normalizedPath = toForwardSlash(cName);
      const canon = canonicalKey(normalizedPath);
      const base = extractBaseName(normalizedPath).toLowerCase();
      const diskRel = diskByCanon.get(canon) ?? diskByBase.get(base) ?? null;
      candidatesByCanon.set(canon, {
        comfyName: cName,
        normalizedPath,
        diskRelPath: diskRel
      });
    }

    for (const rel of diskRelFiles) {
      const normalizedPath = toForwardSlash(rel);
      const canon = canonicalKey(normalizedPath);
      if (!candidatesByCanon.has(canon)) {
        candidatesByCanon.set(canon, {
          comfyName: toBackslash(normalizedPath),
          normalizedPath,
          diskRelPath: rel
        });
      }
    }

    const nextEntries: Record<string, LoraCatalogEntry> = {};
    const matchedOldCanons = new Set<string>();
    const now = new Date().toISOString();
    let addedCount = 0;

    for (const cand of candidatesByCanon.values()) {
      const canon = canonicalKey(cand.normalizedPath);
      const base = extractBaseName(cand.normalizedPath).toLowerCase();

      const prevExact = byCanon.get(canon);
      const prevByBase = !prevExact ? byBase.get(base) : undefined;
      const prev = prevExact ?? prevByBase;

      if (prev) {
        matchedOldCanons.add(canonicalKey(prev.normalizedPath));
      } else {
        addedCount += 1;
      }

      const parsedPath = parseTwoLevelPath(cand.normalizedPath);
      const needsHeaderRead =
        Boolean(cand.diskRelPath) &&
        (reparseExistingHeaders || !prev || (!prev.baseModelRaw && !prev.detectedTriggerWords?.length));

      let baseModelRaw = prev?.baseModelRaw;
      let detectedTriggerWords: string[] = prev?.detectedTriggerWords ?? [];
      let headerDesc: string | undefined;
      let source: LoraCatalogEntry["source"] = prev?.source ?? "filename_heuristic";

      if (needsHeaderRead && cand.diskRelPath) {
        const fullPath = path.join(lorasDir, cand.diskRelPath);
        if (path.extname(fullPath).toLowerCase() === ".safetensors" && fs.existsSync(fullPath)) {
          const meta = readSafetensorsMetadata(fullPath);
          if (meta) {
            source = prev?.userEdited ? "manual" : "safetensors_header";
            const baseCandidates = [
              meta.ss_base_model_version,
              meta.ss_sd_model_name,
              meta["modelspec.architecture"],
              meta.ss_network_module
            ]
              .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
              .map((v) => v.trim());

            if (baseCandidates.length > 0) {
              baseModelRaw = baseCandidates.join(" | ");
            }
            const extracted = extractTriggersFromMetadata(meta);
            if (extracted.length > 0) {
              detectedTriggerWords = extracted;
            }
            headerDesc = stripHtml(meta["modelspec.description"] ?? meta.ss_output_name);
          }
        }
      }

      // Motor: prioridade 1 = 1ª subpasta oficial; fallback = cabeçalho .safetensors + heurística de nome
      let engine: LoraFolderEngine;
      if (parsedPath.folderEngine) {
        engine = parsedPath.folderEngine;
      } else {
        const fromMeta = baseModelRaw ? classifyEngineFromText(baseModelRaw) : "unknown";
        const fromName = classifyEngineFromText(cand.normalizedPath);
        engine =
          fromMeta !== "unknown" && !(fromMeta === "sdxl" && fromName !== "unknown" && fromName !== "sdxl")
            ? fromMeta
            : fromName !== "unknown"
              ? fromName
              : prev?.engine ?? "unknown";
      }

      const category = parsedPath.category;
      const isSlider = detectIsSlider(category, parsedPath.fileName);
      const isUserEdited = Boolean(prev?.userEdited);

      const defaultTriggers = detectedTriggerWords.join(", ");

      nextEntries[cand.normalizedPath] = {
        comfyName: cand.comfyName,
        normalizedPath: cand.normalizedPath,
        fileName: parsedPath.fileName,
        displayName: isUserEdited && prev?.displayName ? prev.displayName : cleanDisplayName(parsedPath.fileName),
        engine,
        category,
        isSlider,
        triggerWords: isUserEdited
          ? prev?.triggerWords ?? ""
          : prev?.triggerWords?.trim()
            ? prev.triggerWords
            : defaultTriggers,
        detectedTriggerWords,
        defaultStrengthModel: isUserEdited ? clampStrength(prev?.defaultStrengthModel, 0.75) : 0.75,
        defaultStrengthClip: isUserEdited ? clampStrength(prev?.defaultStrengthClip, 0.75) : 0.75,
        minStrength: isUserEdited && typeof prev?.minStrength === "number" ? prev.minStrength : -1.0,
        maxStrength: isUserEdited && typeof prev?.maxStrength === "number" ? prev.maxStrength : 1.5,
        notes: isUserEdited ? prev?.notes ?? "" : prev?.notes || headerDesc || "",
        favorite: Boolean(prev?.favorite),
        userEdited: isUserEdited,
        ...(baseModelRaw ? { baseModelRaw } : {}),
        ...(prev?.sha256 ? { sha256: prev.sha256 } : {}),
        source: isUserEdited ? "manual" : source,
        updatedAt: prev?.updatedAt ?? now
      };
    }

    // Preserva entradas editadas pelo usuário ou favoritas que sumiram do disco marcando missingOnDisk: true
    let missingCount = 0;
    for (const [oldKey, oldEntry] of Object.entries(existingEntries)) {
      const oldCanon = canonicalKey(oldEntry.normalizedPath || oldKey);
      if (matchedOldCanons.has(oldCanon)) continue;
      if (candidatesByCanon.has(oldCanon)) continue;

      missingCount += 1;
      if (oldEntry.userEdited || oldEntry.favorite) {
        nextEntries[oldEntry.normalizedPath] = {
          ...oldEntry,
          missingOnDisk: true
        };
      }
    }

    const updatedFile: LoraCatalogFile = {
      version: CATALOG_VERSION,
      updatedAt: now,
      entries: nextEntries
    };

    this.saveCatalogFile(updatedFile);

    return {
      catalog: updatedFile,
      scannedCount: diskRelFiles.length,
      comfyCount: comfyList.length,
      addedCount,
      missingCount,
      lorasDir,
      dirExists,
      comfySynced
    };
  }

  public updateEntry(keyOrName: string, patch: LoraCatalogEntryPatch): LoraCatalogEntry {
    const file = this.getCatalogFile();
    const existingKey = this.findEntryKey(file.entries, keyOrName);
    const now = new Date().toISOString();

    let targetKey: string;
    let baseEntry: LoraCatalogEntry;

    if (existingKey) {
      targetKey = existingKey;
      baseEntry = file.entries[existingKey];
    } else {
      const normalizedPath = toForwardSlash(keyOrName);
      const parsedPath = parseTwoLevelPath(normalizedPath);
      targetKey = normalizedPath;
      baseEntry = {
        comfyName: toBackslash(normalizedPath),
        normalizedPath,
        fileName: parsedPath.fileName,
        displayName: cleanDisplayName(parsedPath.fileName),
        engine: parsedPath.folderEngine ?? classifyEngineFromText(normalizedPath),
        category: parsedPath.category,
        isSlider: detectIsSlider(parsedPath.category, parsedPath.fileName),
        triggerWords: "",
        detectedTriggerWords: [],
        defaultStrengthModel: 0.75,
        defaultStrengthClip: 0.75,
        minStrength: -1.0,
        maxStrength: 1.5,
        notes: "",
        favorite: false,
        userEdited: true,
        source: "manual",
        updatedAt: now
      };
    }

    const nextCategory =
      typeof patch.category === "string" && patch.category.trim()
        ? patch.category.trim()
        : baseEntry.category;

    const updated: LoraCatalogEntry = {
      ...baseEntry,
      ...(typeof patch.displayName === "string" && patch.displayName.trim()
        ? { displayName: patch.displayName.trim() }
        : {}),
      ...(patch.engine ? { engine: patch.engine } : {}),
      category: nextCategory,
      isSlider:
        typeof patch.isSlider === "boolean"
          ? patch.isSlider
          : detectIsSlider(nextCategory, baseEntry.fileName),
      ...(typeof patch.triggerWords === "string" ? { triggerWords: patch.triggerWords.trim() } : {}),
      ...(patch.defaultStrengthModel !== undefined
        ? { defaultStrengthModel: clampStrength(patch.defaultStrengthModel, baseEntry.defaultStrengthModel) }
        : {}),
      ...(patch.defaultStrengthClip !== undefined
        ? { defaultStrengthClip: clampStrength(patch.defaultStrengthClip, baseEntry.defaultStrengthClip) }
        : {}),
      ...(patch.minStrength !== undefined && Number.isFinite(Number(patch.minStrength))
        ? { minStrength: Number(patch.minStrength) }
        : {}),
      ...(patch.maxStrength !== undefined && Number.isFinite(Number(patch.maxStrength))
        ? { maxStrength: Number(patch.maxStrength) }
        : {}),
      ...(typeof patch.notes === "string" ? { notes: patch.notes } : {}),
      ...(typeof patch.favorite === "boolean" ? { favorite: patch.favorite } : {}),
      userEdited: patch.userEdited !== undefined ? patch.userEdited : true,
      source: "manual",
      updatedAt: now
    };

    file.entries[targetKey] = updated;
    file.updatedAt = now;
    this.saveCatalogFile(file);
    return updated;
  }

  public toggleFavorite(keyOrName: string): LoraCatalogFile {
    const file = this.getCatalogFile();
    const existingKey = this.findEntryKey(file.entries, keyOrName);
    const currentFav = existingKey ? Boolean(file.entries[existingKey].favorite) : false;
    this.updateEntry(existingKey ?? keyOrName, { favorite: !currentFav });
    return this.getCatalogFile();
  }

  public async lookupLoraOnCivitai(keyOrName: string): Promise<LoraCatalogEntry> {
    if (this.guard.isOfflineMode() || this.getConfig().offlineMode) {
      throw new Error(
        "Modo Offline Total (Air-Gap) ativo. Alterne para 'Online (Whitelist)' na barra superior para consultar o Civitai."
      );
    }

    const fullPath = this.resolveLoraFilePath(keyOrName);
    if (!fullPath) {
      throw new Error(
        `Arquivo LoRA "${keyOrName}" não encontrado na pasta configurada (${this.getLorasDir()}).`
      );
    }

    const file = this.getCatalogFile();
    const existingKey = this.findEntryKey(file.entries, keyOrName);
    const prev = existingKey ? file.entries[existingKey] : undefined;

    const sha256 = await computeFileSha256Streaming(fullPath);
    const url = `https://civitai.com/api/v1/model-versions/by-hash/${sha256}`;

    const res = await this.guard.guardedFetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "ComfyUI-Studio-Desktop/1.2.9"
      }
    });

    if (res.status === 404) {
      throw new Error(
        `LoRA não encontrada no Civitai pelo hash SHA-256 (${sha256.slice(0, 12)}...). Ela pode ser privada ou removida.`
      );
    }

    if (!res.ok) {
      throw new Error(`Civitai API retornou HTTP ${res.status}.`);
    }

    const data = (await res.json()) as any;
    const rawTrained: unknown[] = Array.isArray(data?.trainedWords) ? data.trainedWords : [];
    const trainedWords: string[] = [];
    const seen = new Set<string>();
    for (const w of rawTrained) {
      if (typeof w !== "string") continue;
      for (const part of w.split(",")) {
        const clean = part.trim();
        if (!clean) continue;
        const norm = clean.toLowerCase();
        if (!seen.has(norm)) {
          seen.add(norm);
          trainedWords.push(clean);
        }
      }
    }

    const baseModelStr = typeof data?.baseModel === "string" ? data.baseModel.trim() : "";
    const mappedEngine = mapCivitaiBaseModel(baseModelStr);
    const normalizedPath = prev?.normalizedPath ?? toForwardSlash(keyOrName);
    const parsedPath = parseTwoLevelPath(normalizedPath);
    const engine: LoraFolderEngine =
      parsedPath.folderEngine ?? (mappedEngine !== "unknown" ? mappedEngine : prev?.engine ?? "unknown");

    const modelName = typeof data?.model?.name === "string" ? data.model.name.trim() : "";
    const versionName = typeof data?.name === "string" ? data.name.trim() : "";
    const rawDesc = stripHtml(data?.description) ?? "";
    const descParts = [
      modelName ? `${modelName}${versionName ? ` (${versionName})` : ""}` : "",
      rawDesc
    ].filter(Boolean);
    const notes = descParts.join(" — ") || prev?.notes || "";
    const now = new Date().toISOString();

    const updated: LoraCatalogEntry = {
      comfyName: prev?.comfyName ?? toBackslash(normalizedPath),
      normalizedPath,
      fileName: prev?.fileName ?? parsedPath.fileName,
      displayName: prev?.displayName ?? cleanDisplayName(parsedPath.fileName),
      engine,
      category: prev?.category ?? parsedPath.category,
      isSlider: prev?.isSlider ?? detectIsSlider(parsedPath.category, parsedPath.fileName),
      triggerWords: trainedWords.length > 0 ? trainedWords.join(", ") : prev?.triggerWords ?? "",
      detectedTriggerWords:
        trainedWords.length > 0 ? trainedWords : prev?.detectedTriggerWords ?? [],
      defaultStrengthModel: prev?.defaultStrengthModel ?? 0.75,
      defaultStrengthClip: prev?.defaultStrengthClip ?? 0.75,
      minStrength: prev?.minStrength ?? -1.0,
      maxStrength: prev?.maxStrength ?? 1.5,
      notes,
      favorite: Boolean(prev?.favorite),
      userEdited: true,
      baseModelRaw: baseModelStr || prev?.baseModelRaw,
      sha256,
      source: "civitai",
      updatedAt: now
    };

    const storeKey = existingKey ?? normalizedPath;
    file.entries[storeKey] = updated;
    file.updatedAt = now;
    this.saveCatalogFile(file);
    return updated;
  }
}
