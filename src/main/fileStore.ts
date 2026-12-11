import { app, nativeImage } from "electron";
import * as fs from "fs";
import * as path from "path";
import {
  AppConfig,
  CharacterProfile,
  ControlNetCatalogItem,
  DEFAULT_BRIDGE_API_CONFIG,
  DetectorCatalogItem,
  EmbeddingCatalogItem,
  IpAdapterCatalogItem,
  LibraryData,
  LutCatalogItem,
  ModelPatchCatalogItem,
  OutfitProfile,
  PortraitCatalog,
  PoseCatalog,
  RefImageResult,
  RmbgCatalogItem,
  SamCatalogItem,
  SceneProfile,
  StudioFaceRefItem,
  StyleProfile,
  UpscalerCatalogItem,
  WorkflowMap
} from "../shared/types";

export type EntityCategory = "styles" | "characters" | "outfits" | "scenes";

export class FileStore {
  public readonly runtimeDir: string;

  constructor() {
    this.runtimeDir = app.isPackaged
      ? path.join(path.dirname(app.getPath("exe")), "runtime")
      : path.join(process.cwd(), "runtime");

    this.ensureRuntimeLayout();
  }

  private ensureRuntimeLayout(): void {
    const requiredSubdirs = [
      "workflows",
      path.join("data", "styles"),
      path.join("data", "characters"),
      path.join("data", "outfits"),
      path.join("data", "scenes"),
      path.join("data", "refs"),
      path.join("data", "cache"),
      path.join("data", "dictionary"),
      path.join("data", "history"),
      path.join("data", "backups"),
      path.join("data", "projects")
    ];
    this.ensureDir(this.runtimeDir);
    for (const rel of requiredSubdirs) {
      this.ensureDir(path.join(this.runtimeDir, rel));
    }
  }

  private ensureDir(dirPath: string): void {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  private readJsonFile<T>(filePath: string): T {
    const raw = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(raw) as T;
  }

  private writeJsonFile(filePath: string, data: unknown): void {
    this.ensureDir(path.dirname(filePath));
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
  }

  private readAllJsonInFolder<T>(folderPath: string, suffix = ".json"): T[] {
    if (!fs.existsSync(folderPath)) return [];
    const files = fs.readdirSync(folderPath).filter((f) => f.endsWith(suffix));
    const items: T[] = [];
    for (const file of files) {
      try {
        items.push(this.readJsonFile<T>(path.join(folderPath, file)));
      } catch (err) {
        console.error(`[FileStore] Erro ao ler ${file}:`, err);
      }
    }
    return items;
  }

  public loadConfig(): AppConfig {
    const configPath = path.join(this.runtimeDir, "config.json");
    const defaultLorasDir = "";
    const defaultOutputDir = "";
    const defaultLocalLlm = {
      endpoint: "http://127.0.0.1:1234/v1",
      model: "",
      temperature: 0.3
    };
    if (!fs.existsSync(configPath)) {
      const fallback: AppConfig = {
        uiLanguage: "en",
        comfyUrl: "http://127.0.0.1:8188",
        offlineMode: true,
        allowedDomains: [
          "api.github.com",
          "raw.githubusercontent.com",
          "huggingface.co",
          "civitai.com",
          "danbooru.donmai.us",
          "safebooru.donmai.us",
          "en.wikipedia.org",
          "pt.wikipedia.org",
          "api.jikan.moe"
        ],
        defaultWorkflowId: "base_sdxl",
        comfyLorasDir: defaultLorasDir,
        comfyOutputDir: defaultOutputDir,
        localLlm: defaultLocalLlm,
        defaultTranslatorProvider: "auto_free",
        myMemoryEmail: "",
        bridgeApi: { ...DEFAULT_BRIDGE_API_CONFIG }
      };
      this.writeJsonFile(configPath, fallback);
      return fallback;
    }
    const loaded = this.readJsonFile<AppConfig>(configPath);
    if (loaded.uiLanguage !== "en" && loaded.uiLanguage !== "pt-BR") {
      loaded.uiLanguage = "en";
    }
    if (!loaded.comfyLorasDir) {
      loaded.comfyLorasDir = defaultLorasDir;
    }
    if (!loaded.comfyOutputDir) {
      loaded.comfyOutputDir = defaultOutputDir;
    }
    if (!loaded.defaultTranslatorProvider) {
      loaded.defaultTranslatorProvider = "auto_free";
    }
    if (typeof loaded.myMemoryEmail !== "string") {
      loaded.myMemoryEmail = "";
    }
    if (!loaded.localLlm) {
      loaded.localLlm = defaultLocalLlm;
    } else {
      loaded.localLlm = {
        endpoint: loaded.localLlm.endpoint || defaultLocalLlm.endpoint,
        model: loaded.localLlm.model ?? "",
        temperature:
          typeof loaded.localLlm.temperature === "number"
            ? loaded.localLlm.temperature
            : defaultLocalLlm.temperature
      };
    }
    if (!loaded.bridgeApi) {
      loaded.bridgeApi = { ...DEFAULT_BRIDGE_API_CONFIG };
    } else {
      const rawPort = Number(loaded.bridgeApi.port);
      const safePort =
        Number.isInteger(rawPort) && rawPort >= 1024 && rawPort <= 65535
          ? rawPort
          : DEFAULT_BRIDGE_API_CONFIG.port;
      loaded.bridgeApi = {
        enabled:
          typeof loaded.bridgeApi.enabled === "boolean"
            ? loaded.bridgeApi.enabled
            : DEFAULT_BRIDGE_API_CONFIG.enabled,
        host: "127.0.0.1",
        port: safePort,
        authToken:
          typeof loaded.bridgeApi.authToken === "string"
            ? loaded.bridgeApi.authToken
            : "",
        autoStart:
          typeof loaded.bridgeApi.autoStart === "boolean"
            ? loaded.bridgeApi.autoStart
            : DEFAULT_BRIDGE_API_CONFIG.autoStart
      };
    }
    return loaded;
  }

  public saveConfig(config: AppConfig): AppConfig {
    const configPath = path.join(this.runtimeDir, "config.json");
    this.writeJsonFile(configPath, config);
    return config;
  }

  public loadPoseCatalog(): PoseCatalog | undefined {
    const filePath = path.join(this.runtimeDir, "data", "dictionary", "poses_and_angles.json");
    if (!fs.existsSync(filePath)) return undefined;
    try {
      return this.readJsonFile<PoseCatalog>(filePath);
    } catch (err) {
      console.error("[FileStore] Erro ao ler poses_and_angles.json:", err);
      return undefined;
    }
  }

  public loadDetectorsCatalog(): DetectorCatalogItem[] {
    const filePath = path.join(this.runtimeDir, "data", "detectors_catalog.json");
    if (!fs.existsSync(filePath)) return [];
    try {
      const parsed = this.readJsonFile<unknown>(filePath);
      if (Array.isArray(parsed)) {
        return parsed as DetectorCatalogItem[];
      }
      if (parsed && typeof parsed === "object" && Array.isArray((parsed as any).detectors)) {
        return (parsed as any).detectors as DetectorCatalogItem[];
      }
      return [];
    } catch (err) {
      console.error("[FileStore] Erro ao ler detectors_catalog.json:", err);
      return [];
    }
  }

  public loadUpscalersCatalog(): UpscalerCatalogItem[] {
    const filePath = path.join(this.runtimeDir, "data", "upscalers_catalog.json");
    if (!fs.existsSync(filePath)) return [];
    try {
      const parsed = this.readJsonFile<unknown>(filePath);
      if (Array.isArray(parsed)) {
        return parsed as UpscalerCatalogItem[];
      }
      if (parsed && typeof parsed === "object" && Array.isArray((parsed as any).upscalers)) {
        return (parsed as any).upscalers as UpscalerCatalogItem[];
      }
      return [];
    } catch (err) {
      console.error("[FileStore] Erro ao ler upscalers_catalog.json:", err);
      return [];
    }
  }

  public loadRmbgCatalog(): RmbgCatalogItem[] {
    const filePath = path.join(this.runtimeDir, "data", "rmbg_catalog.json");
    if (!fs.existsSync(filePath)) return [];
    try {
      const parsed = this.readJsonFile<unknown>(filePath);
      const list = Array.isArray(parsed)
        ? (parsed as RmbgCatalogItem[])
        : parsed && typeof parsed === "object" && Array.isArray((parsed as any).rmbg)
          ? ((parsed as any).rmbg as RmbgCatalogItem[])
          : [];
      // Bloqueia explicitamente RMBG-3.0
      return list.filter(
        (item) =>
          item &&
          !/rmbg[-_\s]?3/i.test(String(item.id ?? "")) &&
          !/rmbg[-_\s]?3/i.test(String(item.modelName ?? ""))
      );
    } catch (err) {
      console.error("[FileStore] Erro ao ler rmbg_catalog.json:", err);
      return [];
    }
  }

  public loadSamsCatalog(): SamCatalogItem[] {
    const filePath = path.join(this.runtimeDir, "data", "sams_catalog.json");
    if (!fs.existsSync(filePath)) return [];
    try {
      const parsed = this.readJsonFile<unknown>(filePath);
      if (Array.isArray(parsed)) {
        return parsed as SamCatalogItem[];
      }
      if (parsed && typeof parsed === "object" && Array.isArray((parsed as any).sams)) {
        return (parsed as any).sams as SamCatalogItem[];
      }
      return [];
    } catch (err) {
      console.error("[FileStore] Erro ao ler sams_catalog.json:", err);
      return [];
    }
  }

  public loadEmbeddingsCatalog(): EmbeddingCatalogItem[] {
    const filePath = path.join(this.runtimeDir, "data", "embeddings_catalog.json");
    if (!fs.existsSync(filePath)) return [];
    try {
      const parsed = this.readJsonFile<unknown>(filePath);
      if (Array.isArray(parsed)) {
        return parsed as EmbeddingCatalogItem[];
      }
      if (parsed && typeof parsed === "object" && Array.isArray((parsed as any).embeddings)) {
        return (parsed as any).embeddings as EmbeddingCatalogItem[];
      }
      return [];
    } catch (err) {
      console.error("[FileStore] Erro ao ler embeddings_catalog.json:", err);
      return [];
    }
  }

  public loadLutsCatalog(): LutCatalogItem[] {
    const filePath = path.join(this.runtimeDir, "data", "luts_catalog.json");
    if (!fs.existsSync(filePath)) return [];
    try {
      const parsed = this.readJsonFile<unknown>(filePath);
      if (Array.isArray(parsed)) {
        return parsed as LutCatalogItem[];
      }
      if (parsed && typeof parsed === "object" && Array.isArray((parsed as any).luts)) {
        return (parsed as any).luts as LutCatalogItem[];
      }
      return [];
    } catch (err) {
      console.error("[FileStore] Erro ao ler luts_catalog.json:", err);
      return [];
    }
  }

  public loadControlNetCatalog(): ControlNetCatalogItem[] {
    const filePath = path.join(this.runtimeDir, "data", "controlnet_catalog.json");
    if (!fs.existsSync(filePath)) return [];
    try {
      const parsed = this.readJsonFile<unknown>(filePath);
      if (Array.isArray(parsed)) {
        return parsed as ControlNetCatalogItem[];
      }
      if (parsed && typeof parsed === "object" && Array.isArray((parsed as any).controlnets)) {
        return (parsed as any).controlnets as ControlNetCatalogItem[];
      }
      return [];
    } catch (err) {
      console.error("[FileStore] Erro ao ler controlnet_catalog.json:", err);
      return [];
    }
  }

  public loadModelPatchesCatalog(): ModelPatchCatalogItem[] {
    const filePath = path.join(this.runtimeDir, "data", "model_patches_catalog.json");
    if (!fs.existsSync(filePath)) return [];
    try {
      const parsed = this.readJsonFile<unknown>(filePath);
      if (Array.isArray(parsed)) {
        return parsed as ModelPatchCatalogItem[];
      }
      if (parsed && typeof parsed === "object" && Array.isArray((parsed as any).modelPatches)) {
        return (parsed as any).modelPatches as ModelPatchCatalogItem[];
      }
      return [];
    } catch (err) {
      console.error("[FileStore] Erro ao ler model_patches_catalog.json:", err);
      return [];
    }
  }

  public loadIpAdapterCatalog(): IpAdapterCatalogItem[] {
    const filePath = path.join(this.runtimeDir, "data", "ipadapter_catalog.json");
    if (!fs.existsSync(filePath)) return [];
    try {
      const parsed = this.readJsonFile<unknown>(filePath);
      if (Array.isArray(parsed)) {
        return parsed as IpAdapterCatalogItem[];
      }
      if (parsed && typeof parsed === "object" && Array.isArray((parsed as any).ipAdapters)) {
        return (parsed as any).ipAdapters as IpAdapterCatalogItem[];
      }
      return [];
    } catch (err) {
      console.error("[FileStore] Erro ao ler ipadapter_catalog.json:", err);
      return [];
    }
  }

  public loadLibrary(): LibraryData {
    const dataDir = path.join(this.runtimeDir, "data");
    const workflowsDir = path.join(this.runtimeDir, "workflows");

    const allWorkflows = this.readAllJsonInFolder<WorkflowMap>(workflowsDir, ".map.json");

    return {
      styles: this.readAllJsonInFolder<StyleProfile>(path.join(dataDir, "styles")),
      characters: this.readAllJsonInFolder<CharacterProfile>(path.join(dataDir, "characters")),
      outfits: this.readAllJsonInFolder<OutfitProfile>(path.join(dataDir, "outfits")),
      scenes: this.readAllJsonInFolder<SceneProfile>(path.join(dataDir, "scenes")),
      workflows: allWorkflows.filter((w) => w.kind !== "image_reader"),
      poseCatalog: this.loadPoseCatalog(),
      detectorsCatalog: this.loadDetectorsCatalog(),
      upscalersCatalog: this.loadUpscalersCatalog(),
      rmbgCatalog: this.loadRmbgCatalog(),
      samsCatalog: this.loadSamsCatalog(),
      embeddingsCatalog: this.loadEmbeddingsCatalog(),
      lutsCatalog: this.loadLutsCatalog(),
      controlNetCatalog: this.loadControlNetCatalog(),
      modelPatchesCatalog: this.loadModelPatchesCatalog(),
      ipAdapterCatalog: this.loadIpAdapterCatalog()
    };
  }

  public saveEntity(category: EntityCategory, entity: { id: string }): void {
    const safeId = entity.id.trim().replace(/[^a-zA-Z0-9_-]/g, "_");
    if (!safeId) throw new Error("ID inválido para salvar entidade.");
    const filePath = path.join(this.runtimeDir, "data", category, `${safeId}.json`);
    this.writeJsonFile(filePath, { ...entity, id: safeId });
  }

  private resolveSafeEntityFilePath(category: EntityCategory, id: string): string | null {
    const clean = (id ?? "").trim();
    if (!clean || clean.includes("..") || clean.includes("/") || clean.includes("\\") || clean.includes("\0")) {
      return null;
    }
    const baseDir = path.resolve(this.runtimeDir, "data", category);
    const resolved = path.resolve(baseDir, `${clean}.json`);
    if (!resolved.startsWith(baseDir + path.sep)) return null;
    return resolved;
  }

  public deleteEntity(category: EntityCategory, id: string): { ok: boolean; error?: string } {
    const filePath = this.resolveSafeEntityFilePath(category, id);
    if (!filePath) {
      return { ok: false, error: `ID inválido ou inseguro: "${id}".` };
    }
    if (category === "styles") {
      const stylesDir = path.join(this.runtimeDir, "data", "styles");
      const allStyles = fs.existsSync(stylesDir)
        ? fs.readdirSync(stylesDir).filter((f) => f.endsWith(".json"))
        : [];
      if (allStyles.length <= 1) {
        return {
          ok: false,
          error: "Não é possível apagar o único estilo restante do Estúdio Livre."
        };
      }
    }
    if (!fs.existsSync(filePath)) {
      return { ok: false, error: `Item "${id}" não encontrado em ${category}/.` };
    }
    fs.unlinkSync(filePath);
    return { ok: true };
  }

  public duplicateEntity<T extends { id: string; name?: string }>(
    category: EntityCategory,
    id: string,
    newName?: string
  ): { ok: boolean; item?: T; error?: string } {
    const srcPath = this.resolveSafeEntityFilePath(category, id);
    if (!srcPath || !fs.existsSync(srcPath)) {
      return { ok: false, error: `Item "${id}" não encontrado em ${category}/.` };
    }
    try {
      const original = this.readJsonFile<T>(srcPath);
      const baseName = (newName?.trim() || `${original.name || original.id} (Cópia)`).trim();
      const baseSlug = baseName
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 48) || `${id}_copy`;
      const newId = `${baseSlug}_${Date.now().toString(36).slice(-4)}`;
      const cloned: T = {
        ...JSON.parse(JSON.stringify(original)),
        id: newId,
        name: baseName
      };
      this.saveEntity(category, cloned);
      return { ok: true, item: cloned };
    } catch (err: any) {
      return { ok: false, error: err?.message ?? String(err) };
    }
  }

  public deleteCharacter(id: string): { ok: boolean; error?: string } {
    return this.deleteEntity("characters", id);
  }
  public duplicateCharacter(id: string, newName?: string) {
    return this.duplicateEntity<CharacterProfile>("characters", id, newName);
  }
  public deleteOutfit(id: string): { ok: boolean; error?: string } {
    return this.deleteEntity("outfits", id);
  }
  public duplicateOutfit(id: string, newName?: string) {
    return this.duplicateEntity<OutfitProfile>("outfits", id, newName);
  }
  public deleteScene(id: string): { ok: boolean; error?: string } {
    return this.deleteEntity("scenes", id);
  }
  public duplicateScene(id: string, newName?: string) {
    return this.duplicateEntity<SceneProfile>("scenes", id, newName);
  }
  public deleteStyle(id: string): { ok: boolean; error?: string } {
    return this.deleteEntity("styles", id);
  }
  public duplicateStyle(id: string, newName?: string) {
    return this.duplicateEntity<StyleProfile>("styles", id, newName);
  }

  public listFaceRefs(): StudioFaceRefItem[] {
    const refsDir = this.getRefsDir();
    if (!fs.existsSync(refsDir)) return [];
    const allowedExts = new Set([".png", ".jpg", ".jpeg", ".webp"]);
    const characters = this.readAllJsonInFolder<CharacterProfile>(
      path.join(this.runtimeDir, "data", "characters")
    );
    const entries = fs.readdirSync(refsDir, { withFileTypes: true });
    const items: StudioFaceRefItem[] = [];

    for (const ent of entries) {
      if (!ent.isFile()) continue;
      const ext = path.extname(ent.name).toLowerCase();
      if (!allowedExts.has(ext)) continue;
      const absPath = path.join(refsDir, ent.name);
      const stat = fs.statSync(absPath);
      const relPath = `refs/${ent.name}`;
      const lowerName = ent.name.toLowerCase();
      const referencedByCharacters = characters
        .filter((c) => {
          const ref = (c.faceRefImage ?? "").replace(/\\/g, "/").toLowerCase();
          return ref === relPath.toLowerCase() || ref.endsWith(`/${lowerName}`) || ref === lowerName;
        })
        .map((c) => ({ id: c.id, name: c.name }));

      items.push({
        fileName: ent.name,
        relativePath: relPath,
        fileUrl: `studio-file://local?path=${encodeURIComponent(absPath)}`,
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
        referencedByCharacters
      });
    }

    items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return items;
  }

  public deleteFaceRef(fileName: string): { ok: boolean; error?: string } {
    const clean = (fileName ?? "").trim();
    if (
      !clean ||
      clean.includes("..") ||
      clean.includes("/") ||
      clean.includes("\\") ||
      clean.includes("\0") ||
      path.basename(clean) !== clean
    ) {
      return { ok: false, error: `Nome de arquivo inseguro: "${fileName}".` };
    }
    const refsDir = path.resolve(this.getRefsDir());
    const resolved = path.resolve(refsDir, clean);
    if (!resolved.startsWith(refsDir + path.sep)) {
      return { ok: false, error: "Acesso fora de runtime/data/refs/ bloqueado." };
    }
    if (!fs.existsSync(resolved)) {
      return { ok: false, error: `Arquivo "${clean}" não encontrado em refs/.` };
    }
    fs.unlinkSync(resolved);
    return { ok: true };
  }

  public loadWorkflowWithMap(workflowId: string): { map: WorkflowMap; workflow: Record<string, any> } {
    const workflowsDir = path.join(this.runtimeDir, "workflows");
    const maps = this.readAllJsonInFolder<WorkflowMap>(workflowsDir, ".map.json");
    const map = maps.find((m) => m.id === workflowId) ?? maps[0];
    if (!map) {
      throw new Error(`Nenhum arquivo .map.json encontrado em ${workflowsDir}`);
    }
    const wfPath = path.join(workflowsDir, map.workflowFile);
    const workflow = this.readJsonFile<Record<string, any>>(wfPath);
    return { map, workflow };
  }

  public loadPortraitCatalog(): PortraitCatalog | null {
    const filePath = path.join(this.runtimeDir, "data", "dictionary", "portrait_master_catalog.json");
    if (!fs.existsSync(filePath)) return null;
    try {
      const cat = this.readJsonFile<PortraitCatalog>(filePath);
      return { ...cat, source: "cache" };
    } catch {
      return null;
    }
  }

  public savePortraitCatalog(catalog: PortraitCatalog): void {
    const filePath = path.join(this.runtimeDir, "data", "dictionary", "portrait_master_catalog.json");
    this.writeJsonFile(filePath, catalog);
  }

  public getRefsDir(): string {
    const dir = path.join(this.runtimeDir, "data", "refs");
    this.ensureDir(dir);
    return dir;
  }

  private buildThumbnailDataUrl(filePath: string): string {
    try {
      const img = nativeImage.createFromPath(filePath);
      if (!img.isEmpty()) {
        const size = img.getSize();
        const maxDim = 256;
        const resized =
          size.width > maxDim || size.height > maxDim
            ? size.width >= size.height
              ? img.resize({ width: maxDim, quality: "good" })
              : img.resize({ height: maxDim, quality: "good" })
            : img;
        const jpegBuf = resized.toJPEG(82);
        return `data:image/jpeg;base64,${jpegBuf.toString("base64")}`;
      }
    } catch {
      // Fallback para leitura direta
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime =
      ext === ".jpg" || ext === ".jpeg"
        ? "image/jpeg"
        : ext === ".webp"
          ? "image/webp"
          : "image/png";
    const buf = fs.readFileSync(filePath);
    return `data:${mime};base64,${buf.toString("base64")}`;
  }

  private getImageDimensions(filePath: string): { width?: number; height?: number } {
    try {
      const img = nativeImage.createFromPath(filePath);
      if (!img.isEmpty()) {
        const size = img.getSize();
        if (size.width > 0 && size.height > 0) {
          return { width: size.width, height: size.height };
        }
      }
    } catch {
      // Ignora erro ao ler dimensões
    }
    return {};
  }

  public saveRefImageFromFile(sourcePath: string, prefix?: string): RefImageResult {
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Arquivo de referência não encontrado: ${sourcePath}`);
    }
    const refsDir = this.getRefsDir();
    const rawExt = path.extname(sourcePath).toLowerCase();
    const ext = [".png", ".jpg", ".jpeg", ".webp"].includes(rawExt) ? rawExt : ".png";
    const rawBase = (prefix?.trim() || path.basename(sourcePath, rawExt))
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "ref";

    const uniqueFile = `${rawBase}_${Date.now().toString(36)}${ext}`;
    const destPath = path.join(refsDir, uniqueFile);
    fs.copyFileSync(sourcePath, destPath);
    const dims = this.getImageDimensions(destPath);

    return {
      relativePath: `refs/${uniqueFile}`,
      absolutePath: destPath,
      previewDataUrl: this.buildThumbnailDataUrl(destPath),
      ...dims
    };
  }

  public saveRefImageFromBuffer(
    buffer: Buffer,
    ext = ".png",
    prefix = "gallery_ref"
  ): RefImageResult {
    const refsDir = this.getRefsDir();
    const cleanExt = [".png", ".jpg", ".jpeg", ".webp"].includes(ext.toLowerCase())
      ? ext.toLowerCase()
      : ".png";
    const rawBase = (prefix.trim() || "gallery_ref")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "ref";

    const uniqueFile = `${rawBase}_${Date.now().toString(36)}${cleanExt}`;
    const destPath = path.join(refsDir, uniqueFile);
    fs.writeFileSync(destPath, buffer);
    const dims = this.getImageDimensions(destPath);

    return {
      relativePath: `refs/${uniqueFile}`,
      absolutePath: destPath,
      previewDataUrl: this.buildThumbnailDataUrl(destPath),
      ...dims
    };
  }

  public readRefAsFullDataUrl(relativeOrAbsPath: string): {
    relativePath: string;
    absolutePath: string;
    dataUrl: string;
    width?: number;
    height?: number;
  } | null {
    const abs = this.resolveRefAbsolutePath(relativeOrAbsPath);
    if (!abs) return null;
    const ext = path.extname(abs).toLowerCase();
    const mime =
      ext === ".jpg" || ext === ".jpeg"
        ? "image/jpeg"
        : ext === ".webp"
          ? "image/webp"
          : "image/png";
    const buf = fs.readFileSync(abs);
    const dims = this.getImageDimensions(abs);
    const dataRoot = path.join(this.runtimeDir, "data");
    const rel = abs.startsWith(dataRoot)
      ? path.relative(dataRoot, abs).replace(/\\/g, "/")
      : relativeOrAbsPath.replace(/\\/g, "/");
    return {
      relativePath: rel,
      absolutePath: abs,
      dataUrl: `data:${mime};base64,${buf.toString("base64")}`,
      ...dims
    };
  }

  public resolveRefAbsolutePath(relativeOrAbsPath?: string | null): string | null {
    const clean = (relativeOrAbsPath ?? "").trim();
    if (!clean) return null;
    if (path.isAbsolute(clean)) {
      return fs.existsSync(clean) ? clean : null;
    }
    const normalized = clean.replace(/\\/g, "/").replace(/^\/+/, "");
    const candidateInData = path.join(this.runtimeDir, "data", normalized);
    if (fs.existsSync(candidateInData)) return candidateInData;

    const candidateInRefs = path.join(this.runtimeDir, "data", "refs", normalized);
    if (fs.existsSync(candidateInRefs)) return candidateInRefs;

    return null;
  }

  public resolveRefPreview(relativePath: string): RefImageResult | null {
    const abs = this.resolveRefAbsolutePath(relativePath);
    if (!abs) return null;
    const dataRoot = path.join(this.runtimeDir, "data");
    const rel = abs.startsWith(dataRoot)
      ? path.relative(dataRoot, abs).replace(/\\/g, "/")
      : relativePath.replace(/\\/g, "/");
    const dims = this.getImageDimensions(abs);
    return {
      relativePath: rel,
      absolutePath: abs,
      previewDataUrl: this.buildThumbnailDataUrl(abs),
      ...dims
    };
  }
}