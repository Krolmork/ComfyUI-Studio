import * as crypto from "crypto";
import * as fs from "fs";
import * as fsp from "fs/promises";
import * as path from "path";
import {
  buildCharacterSlotKey,
  buildSceneSlotKey,
  buildStorySceneSlotKey,
  ConnectedProjectConfig,
  DARK_AGES_DEFAULT_OUTFIT_CATEGORIES,
  ProjectAppType,
  ProjectCatalog,
  ProjectCharacterAppState,
  ProjectCharacterOutfitAppState,
  ProjectCharacterRecord,
  ProjectCharacterStateAppState,
  ProjectCharacterStudioDirection,
  ProjectCleanupResult,
  ProjectEntityKind,
  ProjectExportAckDetails,
  ProjectExportAction,
  ProjectExportEntityType,
  ProjectExportItem,
  ProjectOutfitCatalogEntry,
  ProjectResolutionPolicy,
  ProjectSceneAppState,
  ProjectSceneRecord,
  ProjectSceneStateAppState,
  ProjectSceneStationAppState,
  ProjectSceneStudioDirection,
  ProjectSlotMode,
  ProjectSlotRecord,
  ProjectSlotVariant,
  ProjectStorySceneAppState,
  ProjectStorySceneDirection,
  ProjectStorySceneRecord,
  ProjectSyncCharacterInput,
  ProjectSyncPayload,
  ProjectSyncResult,
  ProjectSyncSceneInput,
  ProjectSyncStorySceneInput,
  ResolvedSlotAsset,
  sanitizeProjectSlug,
  StudioMirrorManifest,
  StudioMirrorManifestEntry,
  UpsertProjectInput
} from "../shared/projectTypes";
import { sanitizeCharacterAppState } from "../shared/tagSanitizer";
import type { CharacterProfile, OutfitProfile, SceneProfile } from "../shared/types";

const SAFE_ID_REGEX = /^[a-z0-9][a-z0-9_-]{0,79}$/;
const ALLOWED_ASSET_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const MAX_ACTIVE_VARIANTS_PER_SLOT = 10;

const VALID_APP_TYPES = new Set<ProjectAppType>([
  "dark_ages_chronicle",
  "renpy",
  "rpgmaker",
  "godot",
  "unity",
  "custom"
]);

const VALID_POLICIES = new Set<ProjectResolutionPolicy>([
  "on_demand",
  "fallback_and_queue",
  "approved_only"
]);

export interface AddSlotVariantInput {
  projectId: string;
  targetType: ProjectEntityKind;
  entityId: string;
  slotKey: string;
  mode: ProjectSlotMode;
  outfitId?: string;
  stateId?: string;
  stationId?: string;
  fileName: string; // já salvo em runtime/data/projects/<projectId>/assets/
  width?: number;
  height?: number;
  seed: number;
  engineUsed: string;
  styleId: string;
  promptUsed: string;
  negativeUsed: string;
  derivedFromVariantId?: string;
  autoApproveIfFirst?: boolean;
}

export interface ResolveExistingSlotQuery {
  targetType: ProjectEntityKind;
  entityId: string;
  mode: ProjectSlotMode;
  outfitId?: string;
  stateId?: string;
  stationId?: string;
  slotKeyOverride?: string;
  allowUnapproved?: boolean;
  fileUrlBase?: string;
}

export interface MirrorSyncResult {
  ok: boolean;
  skipped?: boolean;
  mirrorDir?: string;
  manifestPath?: string;
  copiedFiles: number;
  totalOfficialSlots: number;
  error?: string;
}

export class ProjectStoreError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 400, code = "PROJECT_STORE_ERROR") {
    super(message);
    this.name = "ProjectStoreError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class ProjectStore {
  public readonly projectsRootDir: string;
  private readonly fileLocks = new Map<string, Promise<unknown>>();

  constructor(runtimeDataDir: string) {
    this.projectsRootDir = path.join(path.resolve(runtimeDataDir), "projects");
    if (!fs.existsSync(this.projectsRootDir)) {
      fs.mkdirSync(this.projectsRootDir, { recursive: true });
    }
  }

  public assertSafeSlug(raw: string, label: string): string {
    const clean = (raw ?? "").trim().toLowerCase();
    if (!clean || clean.includes("..") || clean.includes("/") || clean.includes("\\")) {
      throw new ProjectStoreError(`${label} inválido ou inseguro: "${raw}"`, 400, "INVALID_ID");
    }
    if (!SAFE_ID_REGEX.test(clean)) {
      throw new ProjectStoreError(
        `${label} deve conter apenas letras minúsculas, números, '_' ou '-' (1–80 chars): "${raw}"`,
        400,
        "INVALID_ID"
      );
    }
    return clean;
  }

  public normalizeSlugOrThrow(raw: string, label: string): string {
    const rawStr = String(raw ?? "").trim();
    if (!rawStr || rawStr.includes("..") || rawStr.includes("/") || rawStr.includes("\\")) {
      throw new ProjectStoreError(`${label} inválido: "${raw}"`, 400, "INVALID_ID");
    }
    const slug = sanitizeProjectSlug(rawStr);
    if (!slug || !SAFE_ID_REGEX.test(slug)) {
      throw new ProjectStoreError(`${label} inválido após sanitização: "${raw}"`, 400, "INVALID_ID");
    }
    return slug;
  }

  public assertSafeFileName(rawFileName: string): string {
    const clean = (rawFileName ?? "").trim();
    if (
      !clean ||
      clean.includes("..") ||
      clean.includes("/") ||
      clean.includes("\\") ||
      clean.includes("\0") ||
      path.basename(clean) !== clean
    ) {
      throw new ProjectStoreError(`Nome de arquivo inseguro: "${rawFileName}"`, 400, "INVALID_FILENAME");
    }
    const ext = path.extname(clean).toLowerCase();
    if (!ALLOWED_ASSET_EXTS.has(ext)) {
      throw new ProjectStoreError(
        `Extensão de arquivo não permitida (${ext || "nenhuma"}). Permitidas: .png, .jpg, .jpeg, .webp.`,
        400,
        "INVALID_FILE_EXTENSION"
      );
    }
    return clean;
  }

  public getProjectDir(projectId: string): string {
    const safeProjectId = this.assertSafeSlug(projectId, "projectId");
    const resolved = path.resolve(this.projectsRootDir, safeProjectId);
    const rootResolved = path.resolve(this.projectsRootDir);
    if (!resolved.startsWith(rootResolved + path.sep)) {
      throw new ProjectStoreError("Caminho de projeto fora do diretório permitido.", 400, "PATH_TRAVERSAL");
    }
    return resolved;
  }

  public getProjectAssetsDir(projectId: string): string {
    return path.join(this.getProjectDir(projectId), "assets");
  }

  public resolveAssetAbsolutePath(projectId: string, fileName: string): string {
    const safeFile = this.assertSafeFileName(fileName);
    const assetsDir = path.resolve(this.getProjectAssetsDir(projectId));
    const resolved = path.resolve(assetsDir, safeFile);
    if (!resolved.startsWith(assetsDir + path.sep)) {
      throw new ProjectStoreError("Acesso fora da pasta assets/ do projeto.", 403, "PATH_TRAVERSAL");
    }
    return resolved;
  }

  public buildUniqueAssetFileName(entityId: string, slotKey: string, ext = ".png"): string {
    const cleanExt = ALLOWED_ASSET_EXTS.has(ext.toLowerCase()) ? ext.toLowerCase() : ".png";
    const safeEntity = sanitizeProjectSlug(entityId, "entity").slice(0, 32);
    const safeSlot = sanitizeProjectSlug(slotKey, "slot").slice(0, 48);
    const stamp = Date.now().toString(36);
    const rand = crypto.randomBytes(2).toString("hex");
    return `${safeEntity}_${safeSlot}_${stamp}_${rand}${cleanExt}`;
  }

  public buildFileUrl(projectId: string, fileName: string, fileUrlBase?: string): string {
    const safeProject = this.assertSafeSlug(projectId, "projectId");
    const safeFile = this.assertSafeFileName(fileName);
    const rel = `/api/v1/projects/${encodeURIComponent(safeProject)}/files/${encodeURIComponent(safeFile)}`;
    return fileUrlBase ? `${fileUrlBase.replace(/\/+$/, "")}${rel}` : rel;
  }

  private withFileLock<T>(filePath: string, fn: () => Promise<T>): Promise<T> {
    const key = path.resolve(filePath).toLowerCase();
    const previous = this.fileLocks.get(key) ?? Promise.resolve();
    const next = previous.then(fn, fn);
    const tracked = next.finally(() => {
      if (this.fileLocks.get(key) === tracked) {
        this.fileLocks.delete(key);
      }
    });
    this.fileLocks.set(key, tracked);
    return next;
  }

  private async ensureDir(dirPath: string): Promise<void> {
    await fsp.mkdir(dirPath, { recursive: true });
  }

  private async readJsonIfExists<T>(filePath: string): Promise<T | null> {
    try {
      const raw = await fsp.readFile(filePath, "utf-8");
      return JSON.parse(raw) as T;
    } catch (err: any) {
      if (err?.code === "ENOENT") return null;
      throw err;
    }
  }

  private async writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
    const dir = path.dirname(filePath);
    await this.ensureDir(dir);
    const tmpPath = `${filePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    const serialized = JSON.stringify(data, null, 2);
    await fsp.writeFile(tmpPath, serialized, "utf-8");

    // No Windows, rename pode falhar momentaneamente com EPERM/EBUSY se AV/indexer abrir o .tmp
    let lastErr: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        await fsp.rename(tmpPath, filePath);
        return;
      } catch (err: any) {
        lastErr = err;
        if (err?.code !== "EPERM" && err?.code !== "EBUSY" && err?.code !== "EACCES") {
          break;
        }
        await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
      }
    }
    try {
      await fsp.unlink(tmpPath);
    } catch {
      // ignora limpeza se falhou
    }
    throw lastErr;
  }

  private async ensureProjectLayout(projectId: string): Promise<string> {
    const dir = this.getProjectDir(projectId);
    await this.ensureDir(dir);
    await this.ensureDir(path.join(dir, "characters"));
    await this.ensureDir(path.join(dir, "scenes"));
    await this.ensureDir(path.join(dir, "story_scenes"));
    await this.ensureDir(path.join(dir, "assets"));
    return dir;
  }

  // === CRUD de Projetos ===

  public async listProjects(): Promise<ConnectedProjectConfig[]> {
    await this.ensureDir(this.projectsRootDir);
    const entries = await fsp.readdir(this.projectsRootDir, { withFileTypes: true });
    const projects: ConnectedProjectConfig[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (!SAFE_ID_REGEX.test(entry.name)) continue;
      const cfgPath = path.join(this.projectsRootDir, entry.name, "project.json");
      try {
        const cfg = await this.readJsonIfExists<ConnectedProjectConfig>(cfgPath);
        if (cfg && cfg.id) {
          projects.push(cfg);
        }
      } catch (err) {
        console.warn(`[ProjectStore] Erro ao ler projeto ${entry.name}:`, err);
      }
    }

    projects.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
    return projects;
  }

  public async getProject(projectId: string): Promise<ConnectedProjectConfig | null> {
    const safeId = this.assertSafeSlug(projectId, "projectId");
    const cfgPath = path.join(this.getProjectDir(safeId), "project.json");
    return this.readJsonIfExists<ConnectedProjectConfig>(cfgPath);
  }

  public async requireProject(projectId: string): Promise<ConnectedProjectConfig> {
    const project = await this.getProject(projectId);
    if (!project) {
      throw new ProjectStoreError(`Projeto "${projectId}" não encontrado.`, 404, "PROJECT_NOT_FOUND");
    }
    return project;
  }

  public async upsertProject(input: UpsertProjectInput): Promise<{
    project: ConnectedProjectConfig;
    created: boolean;
  }> {
    const safeId = this.normalizeSlugOrThrow(input.id, "projectId");
    const name = (input.name ?? "").trim();
    if (!name) {
      throw new ProjectStoreError("O campo 'name' do projeto é obrigatório.", 400, "INVALID_PROJECT_NAME");
    }

    const projectDir = await this.ensureProjectLayout(safeId);
    const cfgPath = path.join(projectDir, "project.json");

    return this.withFileLock(cfgPath, async () => {
      const existing = await this.readJsonIfExists<ConnectedProjectConfig>(cfgPath);
      const now = new Date().toISOString();

      const appType: ProjectAppType =
        input.appType && VALID_APP_TYPES.has(input.appType)
          ? input.appType
          : existing?.appType ?? "custom";

      const resolutionPolicy: ProjectResolutionPolicy =
        input.resolutionPolicy && VALID_POLICIES.has(input.resolutionPolicy)
          ? input.resolutionPolicy
          : existing?.resolutionPolicy ?? "fallback_and_queue";

      const mirrorDir =
        input.mirrorDir !== undefined
          ? input.mirrorDir.trim() || undefined
          : existing?.mirrorDir;

      const resolvedTaxonomy =
        input.taxonomy !== undefined
          ? input.taxonomy
          : existing?.taxonomy ??
            (appType === "dark_ages_chronicle"
              ? { outfitCategories: DARK_AGES_DEFAULT_OUTFIT_CATEGORIES }
              : undefined);

      const updated: ConnectedProjectConfig = {
        id: safeId,
        name,
        appType,
        connectionMode:
          input.connectionMode !== undefined
            ? input.connectionMode
            : existing?.connectionMode ??
              (appType === "dark_ages_chronicle" ? "api_bridge" : "folder_sync"),
        projectRootDir:
          input.projectRootDir !== undefined
            ? input.projectRootDir.trim() || undefined
            : existing?.projectRootDir,
        paths: input.paths !== undefined ? input.paths : existing?.paths,
        taxonomy: resolvedTaxonomy,
        naming: input.naming !== undefined ? input.naming : existing?.naming,
        description:
          input.description !== undefined ? input.description.trim() || undefined : existing?.description,
        defaultStyleId:
          (input.defaultStyleId ?? "").trim() ||
          existing?.defaultStyleId ||
          "illustrious_anime_wai_v170",
        defaultRmbgModel:
          input.defaultRmbgModel !== undefined
            ? input.defaultRmbgModel.trim() || undefined
            : existing?.defaultRmbgModel ?? "RMBG-2.0",
        defaultLutName:
          input.defaultLutName !== undefined
            ? input.defaultLutName.trim() || undefined
            : existing?.defaultLutName,
        defaultDetailersPreset:
          input.defaultDetailersPreset !== undefined
            ? input.defaultDetailersPreset.trim() || undefined
            : existing?.defaultDetailersPreset,
        finishing:
          input.finishing !== undefined
            ? input.finishing
            : existing?.finishing,
        resolutionPolicy,
        mirrorDir,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        lastSyncAt: existing?.lastSyncAt
      };

      await this.writeJsonAtomic(cfgPath, updated);
      return { project: updated, created: !existing };
    });
  }

  // === Leitura de Entidades ===

  private getEntityFilePath(
    projectId: string,
    targetType: ProjectEntityKind,
    entityId: string
  ): string {
    const safeProject = this.assertSafeSlug(projectId, "projectId");
    const safeEntity = this.normalizeSlugOrThrow(entityId, "entityId");
    const folder =
      targetType === "character"
        ? "characters"
        : targetType === "scene"
          ? "scenes"
          : "story_scenes";
    return path.join(this.getProjectDir(safeProject), folder, `${safeEntity}.json`);
  }

  private normalizeCharacterRecord(rec: ProjectCharacterRecord | null): ProjectCharacterRecord | null {
    if (!rec || !rec.appState) return rec;
    return {
      ...rec,
      appState: sanitizeCharacterAppState(rec.appState)
    };
  }

  public async getCharacter(
    projectId: string,
    entityId: string
  ): Promise<ProjectCharacterRecord | null> {
    const filePath = this.getEntityFilePath(projectId, "character", entityId);
    const rec = await this.readJsonIfExists<ProjectCharacterRecord>(filePath);
    return this.normalizeCharacterRecord(rec);
  }

  public async getScene(projectId: string, entityId: string): Promise<ProjectSceneRecord | null> {
    const filePath = this.getEntityFilePath(projectId, "scene", entityId);
    return this.readJsonIfExists<ProjectSceneRecord>(filePath);
  }

  public async getStoryScene(
    projectId: string,
    entityId: string
  ): Promise<ProjectStorySceneRecord | null> {
    const filePath = this.getEntityFilePath(projectId, "story_scene", entityId);
    return this.readJsonIfExists<ProjectStorySceneRecord>(filePath);
  }

  public async listStoryScenes(projectId: string): Promise<ProjectStorySceneRecord[]> {
    const dir = path.join(this.getProjectDir(projectId), "story_scenes");
    if (!fs.existsSync(dir)) return [];
    const files = (await fsp.readdir(dir)).filter((f) => f.endsWith(".json"));
    const items: ProjectStorySceneRecord[] = [];
    for (const file of files) {
      try {
        const rec = await this.readJsonIfExists<ProjectStorySceneRecord>(path.join(dir, file));
        if (rec && rec.id) items.push(rec);
      } catch (err) {
        console.warn(`[ProjectStore] Erro ao ler storyScene ${file}:`, err);
      }
    }
    items.sort((a, b) => (a.appState?.title || a.id).localeCompare(b.appState?.title || b.id, "pt-BR"));
    return items;
  }

  public async listCharacters(projectId: string): Promise<ProjectCharacterRecord[]> {
    const dir = path.join(this.getProjectDir(projectId), "characters");
    if (!fs.existsSync(dir)) return [];
    const files = (await fsp.readdir(dir)).filter((f) => f.endsWith(".json"));
    const items: ProjectCharacterRecord[] = [];
    for (const file of files) {
      try {
        const rawRec = await this.readJsonIfExists<ProjectCharacterRecord>(path.join(dir, file));
        const rec = this.normalizeCharacterRecord(rawRec);
        if (rec && rec.id) items.push(rec);
      } catch (err) {
        console.warn(`[ProjectStore] Erro ao ler personagem ${file}:`, err);
      }
    }
    items.sort((a, b) => (a.appState?.name || a.id).localeCompare(b.appState?.name || b.id, "pt-BR"));
    return items;
  }

  public async listScenes(projectId: string): Promise<ProjectSceneRecord[]> {
    const dir = path.join(this.getProjectDir(projectId), "scenes");
    if (!fs.existsSync(dir)) return [];
    const files = (await fsp.readdir(dir)).filter((f) => f.endsWith(".json"));
    const items: ProjectSceneRecord[] = [];
    for (const file of files) {
      try {
        const rec = await this.readJsonIfExists<ProjectSceneRecord>(path.join(dir, file));
        if (rec && rec.id) items.push(rec);
      } catch (err) {
        console.warn(`[ProjectStore] Erro ao ler cenário ${file}:`, err);
      }
    }
    items.sort((a, b) => (a.appState?.name || a.id).localeCompare(b.appState?.name || b.id, "pt-BR"));
    return items;
  }

  public async getProjectCatalog(projectId: string): Promise<ProjectCatalog> {
    const project = await this.requireProject(projectId);
    const [characters, scenes, storyScenes, outfitsCatalog, pendingExports] = await Promise.all([
      this.listCharacters(project.id),
      this.listScenes(project.id),
      this.listStoryScenes(project.id),
      this.listProjectOutfits(project.id),
      this.listPendingExports(project.id, false)
    ]);

    let totalSlots = 0;
    let officialSlots = 0;
    let pendingReviewSlots = 0;

    const countSlots = (slots: Record<string, ProjectSlotRecord>) => {
      for (const slot of Object.values(slots || {})) {
        totalSlots += 1;
        if (slot.officialVariantId) officialSlots += 1;
        if (slot.pendingReview) pendingReviewSlots += 1;
      }
    };

    for (const c of characters) countSlots(c.slots);
    for (const s of scenes) countSlots(s.slots);
    for (const st of storyScenes) countSlots(st.slots);

    return {
      project,
      characters,
      scenes,
      storyScenes,
      outfitsCatalog,
      pendingExportsCount: pendingExports.length,
      stats: {
        characterCount: characters.length,
        sceneCount: scenes.length,
        storySceneCount: storyScenes.length,
        outfitsCount: outfitsCatalog.length,
        totalSlots,
        officialSlots,
        pendingReviewSlots
      }
    };
  }

  // === Sync com Split Ownership (dono: App externo atualiza SOMENTE appState) ===

  private cleanStringArray(arr?: unknown[]): string[] {
    if (!Array.isArray(arr)) return [];
    return arr.map((item) => String(item ?? "").trim()).filter(Boolean);
  }

  public async syncProjectEntities(
    projectId: string,
    payload: ProjectSyncPayload
  ): Promise<ProjectSyncResult> {
    const project = await this.requireProject(projectId);
    await this.ensureProjectLayout(project.id);
    const now = new Date().toISOString();

    let createdCharacters = 0;
    let updatedCharacters = 0;
    let createdScenes = 0;
    let updatedScenes = 0;
    let createdStoryScenes = 0;
    let updatedStoryScenes = 0;
    let syncedOutfits = 0;

    if (Array.isArray(payload.characters)) {
      for (const input of payload.characters) {
        const entityId = this.normalizeSlugOrThrow(input.id, "character.id");
        const filePath = this.getEntityFilePath(project.id, "character", entityId);

        const nextAppState: ProjectCharacterAppState = sanitizeCharacterAppState({
          name: (input.name ?? entityId).trim() || entityId,
          summary: input.summary?.trim() || undefined,
          genderPresentation: input.genderPresentation?.trim() || undefined,
          identityTags: this.cleanStringArray(input.identityTags),
          faceTags: this.cleanStringArray(input.faceTags),
          defaultExpressionTags: input.defaultExpressionTags
            ? this.cleanStringArray(input.defaultExpressionTags)
            : undefined,
          bodyTags: this.cleanStringArray(input.bodyTags),
          negativeTags: input.negativeTags ? this.cleanStringArray(input.negativeTags) : undefined,
          outfits: Array.isArray(input.outfits)
            ? input.outfits.map((o) => ({
                id: this.normalizeSlugOrThrow(o.id, "outfit.id"),
                name: (o.name ?? o.id).trim() || o.id,
                layer: o.layer?.trim() || undefined,
                tags: this.cleanStringArray(o.tags),
                description: o.description?.trim() || undefined
              }))
            : [],
          states: Array.isArray(input.states)
            ? input.states.map((st) => ({
                id: this.normalizeSlugOrThrow(st.id, "state.id"),
                label: (st.label ?? st.id).trim() || st.id,
                expressionTags: this.cleanStringArray(st.expressionTags),
                effectTags: st.effectTags ? this.cleanStringArray(st.effectTags) : undefined
              }))
            : [],
          metadata: input.metadata && typeof input.metadata === "object" ? input.metadata : undefined,
          syncedAt: now
        });

        await this.withFileLock(filePath, async () => {
          const existing = await this.readJsonIfExists<ProjectCharacterRecord>(filePath);
          if (existing) {
            // Split Ownership: preserva 100% de studioDirection, linkedStudioCharacterId e slots
            const merged: ProjectCharacterRecord = {
              ...existing,
              id: entityId,
              projectId: project.id,
              appState: nextAppState
            };
            await this.writeJsonAtomic(filePath, merged);
            updatedCharacters += 1;
          } else {
            const fresh: ProjectCharacterRecord = {
              id: entityId,
              projectId: project.id,
              isNew: true,
              appState: nextAppState,
              studioDirection: {},
              slots: {}
            };
            await this.writeJsonAtomic(filePath, fresh);
            createdCharacters += 1;
          }
        });
      }
    }

    if (Array.isArray(payload.scenes)) {
      for (const input of payload.scenes) {
        const entityId = this.normalizeSlugOrThrow(input.id, "scene.id");
        const filePath = this.getEntityFilePath(project.id, "scene", entityId);

        const nextAppState: ProjectSceneAppState = {
          name: (input.name ?? entityId).trim() || entityId,
          description: input.description?.trim() || undefined,
          environmentTags: this.cleanStringArray(input.environmentTags),
          lightingTags: input.lightingTags ? this.cleanStringArray(input.lightingTags) : undefined,
          stations: Array.isArray(input.stations)
            ? input.stations.map((st) => ({
                id: this.normalizeSlugOrThrow(st.id, "station.id"),
                name: (st.name ?? st.id).trim() || st.id,
                tags: this.cleanStringArray(st.tags),
                maskFile: st.maskFile?.trim() || undefined
              }))
            : undefined,
          states: Array.isArray(input.states)
            ? input.states.map((st) => ({
                id: this.normalizeSlugOrThrow(st.id, "sceneState.id"),
                label: (st.label ?? st.id).trim() || st.id,
                tags: this.cleanStringArray(st.tags)
              }))
            : undefined,
          metadata: input.metadata && typeof input.metadata === "object" ? input.metadata : undefined,
          syncedAt: now
        };

        await this.withFileLock(filePath, async () => {
          const existing = await this.readJsonIfExists<ProjectSceneRecord>(filePath);
          if (existing) {
            // Split Ownership: preserva 100% de studioDirection, linkedStudioSceneId e slots
            const merged: ProjectSceneRecord = {
              ...existing,
              id: entityId,
              projectId: project.id,
              appState: nextAppState
            };
            await this.writeJsonAtomic(filePath, merged);
            updatedScenes += 1;
          } else {
            const fresh: ProjectSceneRecord = {
              id: entityId,
              projectId: project.id,
              isNew: true,
              appState: nextAppState,
              studioDirection: {},
              slots: {}
            };
            await this.writeJsonAtomic(filePath, fresh);
            createdScenes += 1;
          }
        });
      }
    }

    if (Array.isArray(payload.storyScenes)) {
      for (const input of payload.storyScenes) {
        const entityId = this.normalizeSlugOrThrow(input.id, "storyScene.id");
        const filePath = this.getEntityFilePath(project.id, "story_scene", entityId);
        const participants = this.cleanStringArray(input.participantIds).map((pid) =>
          sanitizeProjectSlug(pid, pid)
        );
        const recMode =
          input.recommendedMode === "stage_multi" || input.recommendedMode === "scene_solo"
            ? input.recommendedMode
            : participants.length > 1
              ? "stage_multi"
              : "scene_solo";

        const nextAppState: ProjectStorySceneAppState = {
          title: (input.title ?? entityId).trim() || entityId,
          category: (input.category ?? "evento").trim() || "evento",
          description: input.description?.trim() || undefined,
          participantIds: participants,
          roomId: input.roomId?.trim() || undefined,
          stationId: input.stationId?.trim() || undefined,
          outfitOverrides:
            input.outfitOverrides && typeof input.outfitOverrides === "object"
              ? { ...input.outfitOverrides }
              : undefined,
          stateOverrides:
            input.stateOverrides && typeof input.stateOverrides === "object"
              ? { ...input.stateOverrides }
              : undefined,
          poseTags: this.cleanStringArray(input.poseTags),
          contextTags: this.cleanStringArray(input.contextTags),
          negativeTags: input.negativeTags ? this.cleanStringArray(input.negativeTags) : undefined,
          recommendedMode: recMode,
          metadata: input.metadata && typeof input.metadata === "object" ? input.metadata : undefined,
          syncedAt: now
        };

        await this.withFileLock(filePath, async () => {
          const existing = await this.readJsonIfExists<ProjectStorySceneRecord>(filePath);
          if (existing) {
            const merged: ProjectStorySceneRecord = {
              ...existing,
              id: entityId,
              projectId: project.id,
              appState: nextAppState
            };
            await this.writeJsonAtomic(filePath, merged);
            updatedStoryScenes += 1;
          } else {
            const fresh: ProjectStorySceneRecord = {
              id: entityId,
              projectId: project.id,
              isNew: true,
              appState: nextAppState,
              studioDirection: {},
              slots: {}
            };
            await this.writeJsonAtomic(filePath, fresh);
            createdStoryScenes += 1;
          }
        });
      }
    }

    if (Array.isArray(payload.outfitsCatalog)) {
      for (const outfitIn of payload.outfitsCatalog) {
        await this.upsertProjectOutfit(project.id, {
          id: outfitIn.id || outfitIn.name,
          name: outfitIn.name || outfitIn.id,
          layer: outfitIn.layer,
          tags: this.cleanStringArray(outfitIn.tags),
          description: outfitIn.description,
          source: outfitIn.source ?? "app"
        });
        syncedOutfits += 1;
      }
    }

    const cfgPath = path.join(this.getProjectDir(project.id), "project.json");
    const updatedProject = await this.withFileLock(cfgPath, async () => {
      const current = (await this.readJsonIfExists<ConnectedProjectConfig>(cfgPath)) ?? project;
      const next: ConnectedProjectConfig = {
        ...current,
        lastSyncAt: now,
        updatedAt: now
      };
      await this.writeJsonAtomic(cfgPath, next);
      return next;
    });

    return {
      project: updatedProject,
      syncedCharacters: createdCharacters + updatedCharacters,
      syncedScenes: createdScenes + updatedScenes,
      syncedStoryScenes: createdStoryScenes + updatedStoryScenes,
      syncedOutfits,
      createdCharacters,
      createdScenes,
      createdStoryScenes,
      updatedCharacters,
      updatedScenes,
      updatedStoryScenes
    };
  }

  // === Criação/Edição Manual no Studio (compatível com Split Ownership e syncs futuros) ===

  public async upsertManualCharacter(
    projectId: string,
    input: ProjectSyncCharacterInput,
    options?: {
      linkedStudioCharacterId?: string;
      initialDirection?: Partial<ProjectCharacterStudioDirection>;
    }
  ): Promise<ProjectCharacterRecord> {
    const project = await this.requireProject(projectId);
    await this.ensureProjectLayout(project.id);
    const entityId = this.normalizeSlugOrThrow(input.id || input.name, "character.id");
    const filePath = this.getEntityFilePath(project.id, "character", entityId);
    const now = new Date().toISOString();

    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<ProjectCharacterRecord>(filePath);

      const nextOutfits =
        Array.isArray(input.outfits) && input.outfits.length > 0
          ? input.outfits.map((o) => ({
              id: this.normalizeSlugOrThrow(o.id || o.name, "outfit.id"),
              name: (o.name ?? o.id).trim() || o.id,
              layer: o.layer?.trim() || undefined,
              tags: this.cleanStringArray(o.tags),
              description: o.description?.trim() || undefined
            }))
          : existing?.appState.outfits ?? [{ id: "default", name: "Padrão", tags: [] }];

      const nextStates =
        Array.isArray(input.states) && input.states.length > 0
          ? input.states.map((st) => ({
              id: this.normalizeSlugOrThrow(st.id || st.label, "state.id"),
              label: (st.label ?? st.id).trim() || st.id,
              expressionTags: this.cleanStringArray(st.expressionTags),
              effectTags: st.effectTags ? this.cleanStringArray(st.effectTags) : undefined
            }))
          : existing?.appState.states ?? [
              { id: "normal", label: "Normal", expressionTags: [] }
            ];

      const nextAppState: ProjectCharacterAppState = sanitizeCharacterAppState({
        name: (input.name ?? existing?.appState.name ?? entityId).trim() || entityId,
        summary:
          input.summary !== undefined ? input.summary.trim() || undefined : existing?.appState.summary,
        genderPresentation:
          input.genderPresentation !== undefined
            ? input.genderPresentation.trim() || undefined
            : existing?.appState.genderPresentation,
        identityTags:
          input.identityTags !== undefined
            ? this.cleanStringArray(input.identityTags)
            : existing?.appState.identityTags ?? [],
        faceTags:
          input.faceTags !== undefined
            ? this.cleanStringArray(input.faceTags)
            : existing?.appState.faceTags ?? [],
        defaultExpressionTags:
          input.defaultExpressionTags !== undefined
            ? this.cleanStringArray(input.defaultExpressionTags)
            : existing?.appState.defaultExpressionTags,
        bodyTags:
          input.bodyTags !== undefined
            ? this.cleanStringArray(input.bodyTags)
            : existing?.appState.bodyTags ?? [],
        negativeTags:
          input.negativeTags !== undefined
            ? this.cleanStringArray(input.negativeTags)
            : existing?.appState.negativeTags,
        outfits: nextOutfits,
        states: nextStates,
        metadata:
          input.metadata !== undefined ? input.metadata : existing?.appState.metadata,
        syncedAt: existing?.appState.syncedAt ?? now
      });

      const record: ProjectCharacterRecord = existing
        ? {
            ...existing,
            id: entityId,
            projectId: project.id,
            linkedStudioCharacterId:
              options?.linkedStudioCharacterId ?? existing.linkedStudioCharacterId,
            appState: nextAppState,
            studioDirection: options?.initialDirection
              ? {
                  ...options.initialDirection,
                  ...existing.studioDirection,
                  updatedAt: now
                }
              : existing.studioDirection
          }
        : {
            id: entityId,
            projectId: project.id,
            linkedStudioCharacterId: options?.linkedStudioCharacterId,
            appState: nextAppState,
            studioDirection: options?.initialDirection
              ? { ...options.initialDirection, updatedAt: now }
              : {},
            slots: {}
          };

      await this.writeJsonAtomic(filePath, record);
      return record;
    });
  }

  public async upsertCharacterOutfit(
    projectId: string,
    entityId: string,
    outfit: ProjectCharacterOutfitAppState
  ): Promise<ProjectCharacterRecord> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, "character", entityId);
    const safeOutfitId = this.normalizeSlugOrThrow(outfit.id || outfit.name, "outfit.id");
    const cleanOutfit: ProjectCharacterOutfitAppState = {
      id: safeOutfitId,
      name: (outfit.name ?? safeOutfitId).trim() || safeOutfitId,
      layer: outfit.layer?.trim() || undefined,
      tags: this.cleanStringArray(outfit.tags),
      description: outfit.description?.trim() || undefined
    };

    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<ProjectCharacterRecord>(filePath);
      if (!existing) {
        throw new ProjectStoreError(
          `Personagem "${entityId}" não encontrado no projeto "${projectId}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }
      const list = [...(existing.appState.outfits ?? [])];
      const idx = list.findIndex((o) => o.id === safeOutfitId);
      if (idx >= 0) {
        list[idx] = cleanOutfit;
      } else {
        list.push(cleanOutfit);
      }
      const updated: ProjectCharacterRecord = {
        ...existing,
        appState: {
          ...existing.appState,
          outfits: list
        }
      };
      await this.writeJsonAtomic(filePath, updated);
      return updated;
    });
  }

  public async upsertCharacterState(
    projectId: string,
    entityId: string,
    state: ProjectCharacterStateAppState
  ): Promise<ProjectCharacterRecord> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, "character", entityId);
    const safeStateId = this.normalizeSlugOrThrow(state.id || state.label, "state.id");
    const cleanState: ProjectCharacterStateAppState = {
      id: safeStateId,
      label: (state.label ?? safeStateId).trim() || safeStateId,
      expressionTags: this.cleanStringArray(state.expressionTags),
      effectTags: state.effectTags ? this.cleanStringArray(state.effectTags) : undefined
    };

    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<ProjectCharacterRecord>(filePath);
      if (!existing) {
        throw new ProjectStoreError(
          `Personagem "${entityId}" não encontrado no projeto "${projectId}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }
      const list = [...(existing.appState.states ?? [])];
      const idx = list.findIndex((s) => s.id === safeStateId);
      if (idx >= 0) {
        list[idx] = cleanState;
      } else {
        list.push(cleanState);
      }
      const updated: ProjectCharacterRecord = {
        ...existing,
        appState: {
          ...existing.appState,
          states: list
        }
      };
      await this.writeJsonAtomic(filePath, updated);
      return updated;
    });
  }

  public async upsertManualScene(
    projectId: string,
    input: ProjectSyncSceneInput,
    options?: {
      linkedStudioSceneId?: string;
      initialDirection?: Partial<ProjectSceneStudioDirection>;
    }
  ): Promise<ProjectSceneRecord> {
    const project = await this.requireProject(projectId);
    await this.ensureProjectLayout(project.id);
    const entityId = this.normalizeSlugOrThrow(input.id || input.name, "scene.id");
    const filePath = this.getEntityFilePath(project.id, "scene", entityId);
    const now = new Date().toISOString();

    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<ProjectSceneRecord>(filePath);

      const nextStations =
        Array.isArray(input.stations) && input.stations.length > 0
          ? input.stations.map((st) => ({
              id: this.normalizeSlugOrThrow(st.id || st.name, "station.id"),
              name: (st.name ?? st.id).trim() || st.id,
              tags: this.cleanStringArray(st.tags),
              maskFile: st.maskFile?.trim() || undefined
            }))
          : existing?.appState.stations ?? [{ id: "overview", name: "Visão Geral", tags: [] }];

      const nextStates =
        Array.isArray(input.states) && input.states.length > 0
          ? input.states.map((st) => ({
              id: this.normalizeSlugOrThrow(st.id || st.label, "sceneState.id"),
              label: (st.label ?? st.id).trim() || st.id,
              tags: this.cleanStringArray(st.tags)
            }))
          : existing?.appState.states ?? [{ id: "default", label: "Padrão", tags: [] }];

      const nextAppState: ProjectSceneAppState = {
        name: (input.name ?? existing?.appState.name ?? entityId).trim() || entityId,
        description:
          input.description !== undefined
            ? input.description.trim() || undefined
            : existing?.appState.description,
        environmentTags:
          input.environmentTags !== undefined
            ? this.cleanStringArray(input.environmentTags)
            : existing?.appState.environmentTags ?? [],
        lightingTags:
          input.lightingTags !== undefined
            ? this.cleanStringArray(input.lightingTags)
            : existing?.appState.lightingTags,
        stations: nextStations,
        states: nextStates,
        metadata:
          input.metadata !== undefined ? input.metadata : existing?.appState.metadata,
        syncedAt: existing?.appState.syncedAt ?? now
      };

      const record: ProjectSceneRecord = existing
        ? {
            ...existing,
            id: entityId,
            projectId: project.id,
            linkedStudioSceneId: options?.linkedStudioSceneId ?? existing.linkedStudioSceneId,
            appState: nextAppState,
            studioDirection: options?.initialDirection
              ? {
                  ...options.initialDirection,
                  ...existing.studioDirection,
                  updatedAt: now
                }
              : existing.studioDirection
          }
        : {
            id: entityId,
            projectId: project.id,
            linkedStudioSceneId: options?.linkedStudioSceneId,
            appState: nextAppState,
            studioDirection: options?.initialDirection
              ? { ...options.initialDirection, updatedAt: now }
              : {},
            slots: {}
          };

      await this.writeJsonAtomic(filePath, record);
      return record;
    });
  }

  public async upsertSceneStation(
    projectId: string,
    entityId: string,
    station: ProjectSceneStationAppState
  ): Promise<ProjectSceneRecord> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, "scene", entityId);
    const safeStationId = this.normalizeSlugOrThrow(station.id || station.name, "station.id");
    const cleanStation: ProjectSceneStationAppState = {
      id: safeStationId,
      name: (station.name ?? safeStationId).trim() || safeStationId,
      tags: this.cleanStringArray(station.tags),
      maskFile: station.maskFile?.trim() || undefined
    };

    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<ProjectSceneRecord>(filePath);
      if (!existing) {
        throw new ProjectStoreError(
          `Cenário "${entityId}" não encontrado no projeto "${projectId}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }
      const list = [...(existing.appState.stations ?? [])];
      const idx = list.findIndex((s) => s.id === safeStationId);
      if (idx >= 0) {
        list[idx] = cleanStation;
      } else {
        list.push(cleanStation);
      }
      const updated: ProjectSceneRecord = {
        ...existing,
        appState: {
          ...existing.appState,
          stations: list
        }
      };
      await this.writeJsonAtomic(filePath, updated);
      return updated;
    });
  }

  public async upsertSceneState(
    projectId: string,
    entityId: string,
    state: ProjectSceneStateAppState
  ): Promise<ProjectSceneRecord> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, "scene", entityId);
    const safeStateId = this.normalizeSlugOrThrow(state.id || state.label, "sceneState.id");
    const cleanState: ProjectSceneStateAppState = {
      id: safeStateId,
      label: (state.label ?? safeStateId).trim() || safeStateId,
      tags: this.cleanStringArray(state.tags)
    };

    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<ProjectSceneRecord>(filePath);
      if (!existing) {
        throw new ProjectStoreError(
          `Cenário "${entityId}" não encontrado no projeto "${projectId}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }
      const list = [...(existing.appState.states ?? [])];
      const idx = list.findIndex((s) => s.id === safeStateId);
      if (idx >= 0) {
        list[idx] = cleanState;
      } else {
        list.push(cleanState);
      }
      const updated: ProjectSceneRecord = {
        ...existing,
        appState: {
          ...existing.appState,
          states: list
        }
      };
      await this.writeJsonAtomic(filePath, updated);
      return updated;
    });
  }

  public async saveFaceRefFromFile(
    projectId: string,
    sourceFilePath: string,
    entityId = "character"
  ): Promise<{ relativePath: string; fileName: string; absolutePath: string }> {
    const project = await this.requireProject(projectId);
    await this.ensureProjectLayout(project.id);
    if (!fs.existsSync(sourceFilePath)) {
      throw new ProjectStoreError(
        `Arquivo de rosto mestre não encontrado: ${sourceFilePath}`,
        400,
        "FACEREF_NOT_FOUND"
      );
    }
    const rawExt = path.extname(sourceFilePath).toLowerCase();
    const ext = ALLOWED_ASSET_EXTS.has(rawExt) ? rawExt : ".png";
    const fileName = this.buildUniqueAssetFileName(entityId, "faceref", ext);
    const destAbs = this.resolveAssetAbsolutePath(project.id, fileName);
    await fsp.copyFile(sourceFilePath, destAbs);
    return {
      relativePath: `projects/${project.id}/assets/${fileName}`,
      fileName,
      absolutePath: destAbs
    };
  }

  // === Edição pelo Studio (dono: Studio atualiza SOMENTE studioDirection / vínculo) ===

  public async updateCharacterDirection(
    projectId: string,
    entityId: string,
    patch: Partial<ProjectCharacterStudioDirection>
  ): Promise<ProjectCharacterRecord> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, "character", entityId);

    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<ProjectCharacterRecord>(filePath);
      if (!existing) {
        throw new ProjectStoreError(
          `Personagem "${entityId}" não encontrado no projeto "${projectId}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }

      const updated: ProjectCharacterRecord = {
        ...existing,
        studioDirection: {
          ...existing.studioDirection,
          ...patch,
          updatedAt: new Date().toISOString()
        }
      };
      await this.writeJsonAtomic(filePath, updated);
      return updated;
    });
  }

  public async updateSceneDirection(
    projectId: string,
    entityId: string,
    patch: Partial<ProjectSceneStudioDirection>
  ): Promise<ProjectSceneRecord> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, "scene", entityId);

    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<ProjectSceneRecord>(filePath);
      if (!existing) {
        throw new ProjectStoreError(
          `Cenário "${entityId}" não encontrado no projeto "${projectId}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }

      const updated: ProjectSceneRecord = {
        ...existing,
        studioDirection: {
          ...existing.studioDirection,
          ...patch,
          updatedAt: new Date().toISOString()
        }
      };
      await this.writeJsonAtomic(filePath, updated);
      return updated;
    });
  }

  public async linkStudioEntity(
    projectId: string,
    targetType: "character" | "scene",
    entityId: string,
    linkedStudioId?: string
  ): Promise<ProjectCharacterRecord | ProjectSceneRecord> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, targetType, entityId);

    return this.withFileLock(filePath, async () => {
      if (targetType === "character") {
        const existing = await this.readJsonIfExists<ProjectCharacterRecord>(filePath);
        if (!existing) {
          throw new ProjectStoreError(
            `Personagem "${entityId}" não encontrado no projeto "${projectId}".`,
            404,
            "ENTITY_NOT_FOUND"
          );
        }
        const updated: ProjectCharacterRecord = {
          ...existing,
          linkedStudioCharacterId: linkedStudioId?.trim() || undefined
        };
        await this.writeJsonAtomic(filePath, updated);
        return updated;
      } else {
        const existing = await this.readJsonIfExists<ProjectSceneRecord>(filePath);
        if (!existing) {
          throw new ProjectStoreError(
            `Cenário "${entityId}" não encontrado no projeto "${projectId}".`,
            404,
            "ENTITY_NOT_FOUND"
          );
        }
        const updated: ProjectSceneRecord = {
          ...existing,
          linkedStudioSceneId: linkedStudioId?.trim() || undefined
        };
        await this.writeJsonAtomic(filePath, updated);
        return updated;
      }
    });
  }

  // === Gestão de Slots & Variantes ===

  public async markSlotPendingReview(
    projectId: string,
    targetType: ProjectEntityKind,
    entityId: string,
    slotKey: string,
    mode: ProjectSlotMode,
    meta?: { outfitId?: string; stateId?: string; stationId?: string }
  ): Promise<ProjectSlotRecord> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, targetType, entityId);
    const now = new Date().toISOString();

    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<
        ProjectCharacterRecord | ProjectSceneRecord | ProjectStorySceneRecord
      >(filePath);
      if (!existing) {
        throw new ProjectStoreError(
          `Entidade "${entityId}" (${targetType}) não encontrada no projeto "${projectId}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }

      const prevSlot = existing.slots[slotKey];
      const nextSlot: ProjectSlotRecord = prevSlot
        ? {
            ...prevSlot,
            pendingReview: true,
            lastRequestedAt: now,
            updatedAt: now
          }
        : {
            slotKey,
            mode,
            outfitId: meta?.outfitId,
            stateId: meta?.stateId,
            stationId: meta?.stationId,
            variants: [],
            rejectedSeeds: [],
            pendingReview: true,
            lastRequestedAt: now,
            updatedAt: now
          };

      existing.slots[slotKey] = nextSlot;
      await this.writeJsonAtomic(filePath, existing);
      return nextSlot;
    });
  }

  public async addSlotVariant(input: AddSlotVariantInput): Promise<{
    slot: ProjectSlotRecord;
    variant: ProjectSlotVariant;
    autoApproved: boolean;
    mirrorResult?: MirrorSyncResult;
  }> {
    await this.requireProject(input.projectId);
    const safeFileName = this.assertSafeFileName(input.fileName);
    const assetAbsPath = this.resolveAssetAbsolutePath(input.projectId, safeFileName);
    if (!fs.existsSync(assetAbsPath)) {
      throw new ProjectStoreError(
        `Arquivo da variante não encontrado em assets/: ${safeFileName}`,
        400,
        "ASSET_FILE_MISSING"
      );
    }

    const filePath = this.getEntityFilePath(input.projectId, input.targetType, input.entityId);
    const now = new Date().toISOString();
    const variantId = `var_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;

    const variant: ProjectSlotVariant = {
      variantId,
      fileName: safeFileName,
      width: input.width,
      height: input.height,
      seed: input.seed,
      engineUsed: input.engineUsed,
      styleId: input.styleId,
      promptUsed: input.promptUsed,
      negativeUsed: input.negativeUsed,
      derivedFromVariantId: input.derivedFromVariantId,
      createdAt: now
    };

    const { slot, autoApproved } = await this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<
        ProjectCharacterRecord | ProjectSceneRecord | ProjectStorySceneRecord
      >(filePath);
      if (!existing) {
        throw new ProjectStoreError(
          `Entidade "${input.entityId}" (${input.targetType}) não encontrada no projeto "${input.projectId}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }

      const prevSlot: ProjectSlotRecord = existing.slots[input.slotKey] ?? {
        slotKey: input.slotKey,
        mode: input.mode,
        outfitId: input.outfitId,
        stateId: input.stateId,
        stationId: input.stationId,
        variants: [],
        rejectedSeeds: [],
        updatedAt: now
      };

      const nextVariants = [variant, ...(prevSlot.variants ?? [])];

      // Mantém até MAX_ACTIVE_VARIANTS_PER_SLOT variantes não rejeitadas mais recentes (sempre preservando a oficial)
      const activeNonRejected = nextVariants.filter((v) => !v.rejected);
      const keepIds = new Set<string>();
      if (prevSlot.officialVariantId) keepIds.add(prevSlot.officialVariantId);
      for (const v of activeNonRejected) {
        if (keepIds.size >= MAX_ACTIVE_VARIANTS_PER_SLOT) break;
        keepIds.add(v.variantId);
      }
      const trimmedVariants = nextVariants.filter((v) => v.rejected || keepIds.has(v.variantId));

      const shouldAutoApprove = Boolean(input.autoApproveIfFirst && !prevSlot.officialVariantId);
      const updatedSlot: ProjectSlotRecord = {
        ...prevSlot,
        mode: input.mode,
        outfitId: input.outfitId ?? prevSlot.outfitId,
        stateId: input.stateId ?? prevSlot.stateId,
        stationId: input.stationId ?? prevSlot.stationId,
        officialVariantId: shouldAutoApprove ? variant.variantId : prevSlot.officialVariantId,
        variants: trimmedVariants,
        pendingReview: shouldAutoApprove ? false : !prevSlot.officialVariantId,
        lastRequestedAt: now,
        updatedAt: now
      };

      existing.slots[input.slotKey] = updatedSlot;
      await this.writeJsonAtomic(filePath, existing);
      return { slot: updatedSlot, autoApproved: shouldAutoApprove };
    });

    let mirrorResult: MirrorSyncResult | undefined;
    if (autoApproved) {
      mirrorResult = await this.syncMirrorManifest(input.projectId);
    }

    return { slot, variant, autoApproved, mirrorResult };
  }

  public async commitImageFileToSlot(input: {
    projectId: string;
    targetType: ProjectEntityKind;
    entityId: string;
    slotKey: string;
    mode: ProjectSlotMode;
    outfitId?: string;
    stateId?: string;
    stationId?: string;
    sourceFilePath: string;
    width?: number;
    height?: number;
    seed?: number;
    engineUsed?: string;
    styleId?: string;
    promptUsed?: string;
    negativeUsed?: string;
    approveAsOfficial?: boolean;
  }): Promise<{
    slot: ProjectSlotRecord;
    variant: ProjectSlotVariant;
    fileName: string;
    absolutePath: string;
    mirrorResult?: MirrorSyncResult;
  }> {
    const project = await this.requireProject(input.projectId);
    await this.ensureProjectLayout(project.id);
    if (!fs.existsSync(input.sourceFilePath)) {
      throw new ProjectStoreError(
        `Arquivo de imagem fonte não encontrado: ${input.sourceFilePath}`,
        400,
        "ASSET_FILE_MISSING"
      );
    }

    const rawExt = path.extname(input.sourceFilePath).toLowerCase();
    const ext = ALLOWED_ASSET_EXTS.has(rawExt) ? rawExt : ".png";
    const fileName = this.buildUniqueAssetFileName(input.entityId, input.slotKey, ext);
    const destAbs = this.resolveAssetAbsolutePath(project.id, fileName);
    await fsp.mkdir(path.dirname(destAbs), { recursive: true });
    await fsp.copyFile(input.sourceFilePath, destAbs);

    const added = await this.addSlotVariant({
      projectId: project.id,
      targetType: input.targetType,
      entityId: input.entityId,
      slotKey: input.slotKey,
      mode: input.mode,
      outfitId: input.outfitId,
      stateId: input.stateId,
      stationId: input.stationId,
      fileName,
      width: input.width,
      height: input.height,
      seed: typeof input.seed === "number" && Number.isFinite(input.seed) ? Math.floor(input.seed) : 0,
      engineUsed: input.engineUsed || "studio",
      styleId: input.styleId || project.defaultStyleId,
      promptUsed: input.promptUsed || "",
      negativeUsed: input.negativeUsed || "",
      autoApproveIfFirst: false
    });

    if (input.approveAsOfficial) {
      const approved = await this.approveSlotVariant(
        project.id,
        input.targetType,
        input.entityId,
        input.slotKey,
        added.variant.variantId
      );
      return {
        slot: approved.slot,
        variant: approved.variant,
        fileName,
        absolutePath: destAbs,
        mirrorResult: approved.mirrorResult
      };
    }

    return {
      slot: added.slot,
      variant: added.variant,
      fileName,
      absolutePath: destAbs,
      mirrorResult: added.mirrorResult
    };
  }

  public async approveSlotVariant(
    projectId: string,
    targetType: ProjectEntityKind,
    entityId: string,
    slotKey: string,
    variantId: string
  ): Promise<{
    slot: ProjectSlotRecord;
    variant: ProjectSlotVariant;
    mirrorResult: MirrorSyncResult;
  }> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, targetType, entityId);
    const now = new Date().toISOString();

    const { slot, variant } = await this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<
        ProjectCharacterRecord | ProjectSceneRecord | ProjectStorySceneRecord
      >(filePath);
      if (!existing) {
        throw new ProjectStoreError(
          `Entidade "${entityId}" (${targetType}) não encontrada no projeto "${projectId}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }

      const targetSlot = existing.slots[slotKey];
      if (!targetSlot) {
        throw new ProjectStoreError(
          `Slot "${slotKey}" não encontrado em "${entityId}".`,
          404,
          "SLOT_NOT_FOUND"
        );
      }

      const foundVariant = targetSlot.variants.find((v) => v.variantId === variantId);
      if (!foundVariant) {
        throw new ProjectStoreError(
          `Variante "${variantId}" não encontrada no slot "${slotKey}".`,
          404,
          "VARIANT_NOT_FOUND"
        );
      }

      foundVariant.rejected = false;
      targetSlot.officialVariantId = foundVariant.variantId;
      targetSlot.pendingReview = false;
      targetSlot.updatedAt = now;

      await this.writeJsonAtomic(filePath, existing);
      return { slot: targetSlot, variant: foundVariant };
    });

    const mirrorResult = await this.syncMirrorManifest(projectId);
    return { slot, variant, mirrorResult };
  }

  public async rejectSlotVariant(
    projectId: string,
    targetType: ProjectEntityKind,
    entityId: string,
    slotKey: string,
    variantId: string,
    deleteFile = true
  ): Promise<{
    slot: ProjectSlotRecord;
    deletedFile: boolean;
    mirrorResult?: MirrorSyncResult;
  }> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, targetType, entityId);
    const now = new Date().toISOString();

    const { slot, fileToDelete, wasOfficial } = await this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<
        ProjectCharacterRecord | ProjectSceneRecord | ProjectStorySceneRecord
      >(filePath);
      if (!existing) {
        throw new ProjectStoreError(
          `Entidade "${entityId}" (${targetType}) não encontrada no projeto "${projectId}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }

      const targetSlot = existing.slots[slotKey];
      if (!targetSlot) {
        throw new ProjectStoreError(
          `Slot "${slotKey}" não encontrado em "${entityId}".`,
          404,
          "SLOT_NOT_FOUND"
        );
      }

      const foundVariant = targetSlot.variants.find((v) => v.variantId === variantId);
      if (!foundVariant) {
        throw new ProjectStoreError(
          `Variante "${variantId}" não encontrada no slot "${slotKey}".`,
          404,
          "VARIANT_NOT_FOUND"
        );
      }

      const isOfficial = targetSlot.officialVariantId === variantId;
      foundVariant.rejected = true;
      if (isOfficial) {
        targetSlot.officialVariantId = undefined;
      }

      if (
        typeof foundVariant.seed === "number" &&
        Number.isFinite(foundVariant.seed) &&
        foundVariant.seed >= 0 &&
        !targetSlot.rejectedSeeds.includes(foundVariant.seed)
      ) {
        targetSlot.rejectedSeeds.push(foundVariant.seed);
      }

      // Remove variantes rejeitadas da lista ativa para manter o JSON enxuto
      targetSlot.variants = targetSlot.variants.filter((v) => v.variantId !== variantId);
      targetSlot.updatedAt = now;

      await this.writeJsonAtomic(filePath, existing);
      return {
        slot: targetSlot,
        fileToDelete: !isOfficial && deleteFile ? foundVariant.fileName : null,
        wasOfficial: isOfficial
      };
    });

    let deletedFile = false;
    if (fileToDelete) {
      try {
        const abs = this.resolveAssetAbsolutePath(projectId, fileToDelete);
        if (fs.existsSync(abs)) {
          await fsp.unlink(abs);
          deletedFile = true;
        }
      } catch (err) {
        console.warn(`[ProjectStore] Falha ao remover arquivo da variante rejeitada ${fileToDelete}:`, err);
      }
    }

    let mirrorResult: MirrorSyncResult | undefined;
    if (wasOfficial) {
      mirrorResult = await this.syncMirrorManifest(projectId);
    }

    return { slot, deletedFile, mirrorResult };
  }

  // === Resolução de Slot Existente (com Fallback 0ms) ===

  private pickVariantFromSlot(
    projectId: string,
    slot: ProjectSlotRecord | undefined,
    allowUnapproved: boolean
  ): { variant: ProjectSlotVariant; isOfficial: boolean; absolutePath: string } | null {
    if (!slot) return null;

    if (slot.officialVariantId) {
      const official = slot.variants.find(
        (v) => v.variantId === slot.officialVariantId && !v.rejected
      );
      if (official) {
        try {
          const abs = this.resolveAssetAbsolutePath(projectId, official.fileName);
          if (fs.existsSync(abs)) {
            return { variant: official, isOfficial: true, absolutePath: abs };
          }
        } catch {
          // arquivo inválido ou ausente
        }
      }
    }

    if (allowUnapproved) {
      for (const candidate of slot.variants) {
        if (candidate.rejected) continue;
        try {
          const abs = this.resolveAssetAbsolutePath(projectId, candidate.fileName);
          if (fs.existsSync(abs)) {
            return { variant: candidate, isOfficial: false, absolutePath: abs };
          }
        } catch {
          // ignora arquivo ausente
        }
      }
    }

    return null;
  }

  public async resolveExistingSlot(
    projectId: string,
    query: ResolveExistingSlotQuery
  ): Promise<ResolvedSlotAsset | null> {
    const safeProject = this.assertSafeSlug(projectId, "projectId");
    const entity =
      query.targetType === "character"
        ? await this.getCharacter(safeProject, query.entityId)
        : query.targetType === "scene"
          ? await this.getScene(safeProject, query.entityId)
          : await this.getStoryScene(safeProject, query.entityId);

    if (!entity) return null;

    const exactSlotKey =
      query.slotKeyOverride?.trim() ||
      (query.targetType === "character"
        ? buildCharacterSlotKey(query.mode, query.outfitId, query.stateId)
        : query.targetType === "scene"
          ? buildSceneSlotKey(query.mode, query.stationId, query.stateId)
          : buildStorySceneSlotKey(
              query.mode === "stage_multi" ? "stage_multi" : "scene_solo",
              query.stateId || "main"
            ));

    const allowUnapproved = Boolean(query.allowUnapproved);

    const exactHit = this.pickVariantFromSlot(safeProject, entity.slots[exactSlotKey], allowUnapproved);
    if (exactHit) {
      return {
        slotKey: exactSlotKey,
        variantId: exactHit.variant.variantId,
        fileName: exactHit.variant.fileName,
        fileUrl: this.buildFileUrl(safeProject, exactHit.variant.fileName, query.fileUrlBase),
        absolutePath: exactHit.absolutePath,
        seed: exactHit.variant.seed,
        width: exactHit.variant.width,
        height: exactHit.variant.height,
        engineUsed: exactHit.variant.engineUsed,
        styleId: exactHit.variant.styleId,
        isOfficial: exactHit.isOfficial,
        isFallback: false
      };
    }

    // Fallback seguro em 0ms (ex.: estado 'normal' na mesma roupa ou roupa 'default')
    const fallbackKeys: string[] = [];
    if (query.targetType === "character") {
      const stateSlug = sanitizeProjectSlug(query.stateId || "normal", "normal");
      const outfitSlug = sanitizeProjectSlug(query.outfitId || "default", "default");
      if (stateSlug !== "normal") {
        fallbackKeys.push(buildCharacterSlotKey(query.mode, outfitSlug, "normal"));
      }
      if (outfitSlug !== "default") {
        fallbackKeys.push(buildCharacterSlotKey(query.mode, "default", stateSlug));
        if (stateSlug !== "normal") {
          fallbackKeys.push(buildCharacterSlotKey(query.mode, "default", "normal"));
        }
      }
    } else {
      const stateSlug = sanitizeProjectSlug(query.stateId || "default", "default");
      const stationSlug = sanitizeProjectSlug(query.stationId || "overview", "overview");
      if (stateSlug !== "default") {
        fallbackKeys.push(buildSceneSlotKey(query.mode, stationSlug, "default"));
      }
      if (stationSlug !== "overview") {
        fallbackKeys.push(buildSceneSlotKey(query.mode, "overview", "default"));
      }
    }

    for (const fbKey of fallbackKeys) {
      if (fbKey === exactSlotKey) continue;
      const fbHit = this.pickVariantFromSlot(safeProject, entity.slots[fbKey], allowUnapproved);
      if (fbHit) {
        return {
          slotKey: fbKey,
          variantId: fbHit.variant.variantId,
          fileName: fbHit.variant.fileName,
          fileUrl: this.buildFileUrl(safeProject, fbHit.variant.fileName, query.fileUrlBase),
          absolutePath: fbHit.absolutePath,
          seed: fbHit.variant.seed,
          width: fbHit.variant.width,
          height: fbHit.variant.height,
          engineUsed: fbHit.variant.engineUsed,
          styleId: fbHit.variant.styleId,
          isOfficial: fbHit.isOfficial,
          isFallback: true,
          fallbackFromSlotKey: exactSlotKey
        };
      }
    }

    return null;
  }

  // === Espelhamento Local 0ms (mirrorDir + studio_manifest.json) ===

  private async copyFileIfChanged(srcPath: string, destPath: string): Promise<boolean> {
    const srcStat = await fsp.stat(srcPath);
    try {
      const destStat = await fsp.stat(destPath);
      if (destStat.size === srcStat.size && destStat.mtimeMs >= srcStat.mtimeMs) {
        return false;
      }
    } catch {
      // destino ainda não existe
    }
    await fsp.copyFile(srcPath, destPath);
    return true;
  }

  public async syncMirrorManifest(projectId: string): Promise<MirrorSyncResult> {
    let project: ConnectedProjectConfig | null;
    try {
      project = await this.getProject(projectId);
    } catch (err: any) {
      return {
        ok: false,
        copiedFiles: 0,
        totalOfficialSlots: 0,
        error: err?.message ?? String(err)
      };
    }

    if (!project) {
      return {
        ok: true,
        skipped: true,
        copiedFiles: 0,
        totalOfficialSlots: 0
      };
    }

    const hasMirrorDir = Boolean(project.mirrorDir?.trim());
    const hasFolderSync = Boolean(
      project.projectRootDir?.trim() &&
        (project.connectionMode === "folder_sync" ||
          project.paths?.spritesDir?.trim() ||
          project.paths?.sceneryDir?.trim())
    );

    if (!hasMirrorDir && !hasFolderSync) {
      return {
        ok: true,
        skipped: true,
        copiedFiles: 0,
        totalOfficialSlots: 0
      };
    }

    const [characters, scenes, storyScenes] = await Promise.all([
      this.listCharacters(project.id),
      this.listScenes(project.id),
      this.listStoryScenes(project.id)
    ]);

    let copiedFiles = 0;
    let totalOfficialSlots = 0;

    // 1. Espelho direto em pastas de engine (folder_sync — Ren'Py, RPG Maker, Godot, Unity, etc.)
    if (hasFolderSync && project.projectRootDir?.trim()) {
      const rootAbs = path.resolve(project.projectRootDir.trim());
      const resolveUnderRoot = (sub?: string): string | null => {
        const clean = (sub ?? "").trim();
        if (!clean) return null;
        const abs = path.isAbsolute(clean) ? path.resolve(clean) : path.resolve(rootAbs, clean);
        const rLow = rootAbs.toLowerCase();
        const aLow = abs.toLowerCase();
        if (aLow !== rLow && !aLow.startsWith(rLow + path.sep)) return null;
        return abs;
      };

      const spritesDestDir = resolveUnderRoot(project.paths?.spritesDir);
      const sceneryDestDir = resolveUnderRoot(project.paths?.sceneryDir);
      const spritePattern = project.naming?.spritePattern || "{entityId}_{outfitId}_{stateId}.{ext}";
      const sceneryPattern = project.naming?.sceneryPattern || "{entityId}_{stationId}_{stateId}.{ext}";

      const syncEntityToFolder = async (
        kind: ProjectEntityKind,
        entityId: string,
        slots: Record<string, ProjectSlotRecord>
      ) => {
        for (const slot of Object.values(slots || {})) {
          if (!slot.officialVariantId) continue;
          const official = slot.variants.find(
            (v) => v.variantId === slot.officialVariantId && !v.rejected
          );
          if (!official) continue;

          let srcPath: string;
          try {
            srcPath = this.resolveAssetAbsolutePath(project.id, official.fileName);
          } catch {
            continue;
          }
          if (!fs.existsSync(srcPath)) continue;

          const isScenery = kind === "scene" || slot.mode === "scenery";
          const targetDir = isScenery ? sceneryDestDir : spritesDestDir;
          if (!targetDir) continue;

          const ext = path.extname(official.fileName).replace(/^\./, "") || "png";
          const pattern = isScenery ? sceneryPattern : spritePattern;
          const rawOutName = pattern
            .replace(/\{entityId\}/g, sanitizeProjectSlug(entityId, "entity"))
            .replace(/\{outfitId\}/g, sanitizeProjectSlug(slot.outfitId || "default", "default"))
            .replace(/\{stationId\}/g, sanitizeProjectSlug(slot.stationId || "overview", "overview"))
            .replace(/\{stateId\}/g, sanitizeProjectSlug(slot.stateId || "normal", "normal"))
            .replace(/\{mode\}/g, sanitizeProjectSlug(slot.mode, "sprite"))
            .replace(/\{ext\}/g, ext);
          const safeOutName = path.basename(rawOutName.replace(/[\\/:*?"<>|]/g, "_"));
          const destAbs = path.resolve(targetDir, safeOutName);
          if (!destAbs.toLowerCase().startsWith(rootAbs.toLowerCase() + path.sep)) continue;

          await this.ensureDir(targetDir);
          const copied = await this.copyFileIfChanged(srcPath, destAbs);
          if (copied) copiedFiles += 1;
          totalOfficialSlots += 1;
        }
      };

      for (const ch of characters) await syncEntityToFolder("character", ch.id, ch.slots);
      for (const sc of scenes) await syncEntityToFolder("scene", sc.id, sc.slots);
      for (const st of storyScenes) await syncEntityToFolder("story_scene", st.id, st.slots);
    }

    if (!hasMirrorDir) {
      return {
        ok: true,
        mirrorDir: project.projectRootDir,
        copiedFiles,
        totalOfficialSlots
      };
    }

    const mirrorDir = path.resolve(project.mirrorDir!.trim());
    const manifestPath = path.join(mirrorDir, "studio_manifest.json");
    const filesDir = path.join(mirrorDir, "files");

    return this.withFileLock(manifestPath, async () => {
      try {
        await this.ensureDir(filesDir);

        const slotsMap: Record<string, StudioMirrorManifestEntry> = {};

        const processEntity = async (
          kind: ProjectEntityKind,
          entityId: string,
          slots: Record<string, ProjectSlotRecord>
        ) => {
          for (const [slotKey, slot] of Object.entries(slots || {})) {
            if (!slot.officialVariantId) continue;
            const official = slot.variants.find(
              (v) => v.variantId === slot.officialVariantId && !v.rejected
            );
            if (!official) continue;

            let srcPath: string;
            try {
              srcPath = this.resolveAssetAbsolutePath(project.id, official.fileName);
            } catch {
              continue;
            }
            if (!fs.existsSync(srcPath)) continue;

            const destPath = path.join(filesDir, official.fileName);
            const copied = await this.copyFileIfChanged(srcPath, destPath);
            if (copied) copiedFiles += 1;

            const manifestKey = `${kind}:${entityId}:${slotKey}`;
            slotsMap[manifestKey] = {
              file: `files/${official.fileName}`,
              variantId: official.variantId,
              seed: official.seed,
              width: official.width,
              height: official.height,
              updatedAt: slot.updatedAt || official.createdAt
            };
          }
        };

        for (const ch of characters) {
          await processEntity("character", ch.id, ch.slots);
        }
        for (const sc of scenes) {
          await processEntity("scene", sc.id, sc.slots);
        }
        for (const st of storyScenes) {
          await processEntity("story_scene", st.id, st.slots);
        }

        const manifest: StudioMirrorManifest = {
          schemaVersion: "1.3.0",
          projectId: project.id,
          updatedAt: new Date().toISOString(),
          slots: slotsMap
        };

        await this.writeJsonAtomic(manifestPath, manifest);

        return {
          ok: true,
          mirrorDir,
          manifestPath,
          copiedFiles,
          totalOfficialSlots: Object.keys(slotsMap).length
        };
      } catch (err: any) {
        const msg = err?.message ?? String(err);
        console.warn(
          `[ProjectStore] Aviso ao espelhar projeto "${project.id}" em "${mirrorDir}": ${msg}`
        );
        return {
          ok: false,
          mirrorDir,
          manifestPath,
          copiedFiles: 0,
          totalOfficialSlots: 0,
          error: msg
        };
      }
    });
  }

  // === V1.3.2: CRUD de Cenas Dinâmicas (storyScenes) ===

  public async upsertManualStoryScene(
    projectId: string,
    input: ProjectSyncStorySceneInput
  ): Promise<ProjectStorySceneRecord> {
    const project = await this.requireProject(projectId);
    await this.ensureProjectLayout(project.id);
    const entityId = this.normalizeSlugOrThrow(input.id || input.title, "storyScene.id");
    const filePath = this.getEntityFilePath(project.id, "story_scene", entityId);
    const now = new Date().toISOString();

    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<ProjectStorySceneRecord>(filePath);
      const participants =
        input.participantIds !== undefined
          ? this.cleanStringArray(input.participantIds).map((p) => sanitizeProjectSlug(p, p))
          : existing?.appState.participantIds ?? [];
      const recMode =
        input.recommendedMode === "stage_multi" || input.recommendedMode === "scene_solo"
          ? input.recommendedMode
          : participants.length > 1
            ? "stage_multi"
            : "scene_solo";

      const nextAppState: ProjectStorySceneAppState = {
        title: (input.title ?? existing?.appState.title ?? entityId).trim() || entityId,
        category: (input.category ?? existing?.appState.category ?? "evento").trim() || "evento",
        description:
          input.description !== undefined
            ? input.description.trim() || undefined
            : existing?.appState.description,
        participantIds: participants,
        roomId: input.roomId !== undefined ? input.roomId.trim() || undefined : existing?.appState.roomId,
        stationId:
          input.stationId !== undefined ? input.stationId.trim() || undefined : existing?.appState.stationId,
        outfitOverrides:
          input.outfitOverrides !== undefined
            ? { ...input.outfitOverrides }
            : existing?.appState.outfitOverrides,
        stateOverrides:
          input.stateOverrides !== undefined
            ? { ...input.stateOverrides }
            : existing?.appState.stateOverrides,
        poseTags:
          input.poseTags !== undefined
            ? this.cleanStringArray(input.poseTags)
            : existing?.appState.poseTags ?? [],
        contextTags:
          input.contextTags !== undefined
            ? this.cleanStringArray(input.contextTags)
            : existing?.appState.contextTags ?? [],
        negativeTags:
          input.negativeTags !== undefined
            ? this.cleanStringArray(input.negativeTags)
            : existing?.appState.negativeTags,
        recommendedMode: recMode,
        metadata: input.metadata !== undefined ? input.metadata : existing?.appState.metadata,
        syncedAt: existing?.appState.syncedAt ?? now
      };

      const record: ProjectStorySceneRecord = existing
        ? {
            ...existing,
            id: entityId,
            projectId: project.id,
            appState: nextAppState
          }
        : {
            id: entityId,
            projectId: project.id,
            appState: nextAppState,
            studioDirection: {},
            slots: {}
          };

      await this.writeJsonAtomic(filePath, record);
      return record;
    });
  }

  public async updateStorySceneDirection(
    projectId: string,
    entityId: string,
    patch: Partial<ProjectStorySceneDirection>
  ): Promise<ProjectStorySceneRecord> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, "story_scene", entityId);

    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<ProjectStorySceneRecord>(filePath);
      if (!existing) {
        throw new ProjectStoreError(
          `Cena dinâmica "${entityId}" não encontrada no projeto "${projectId}".`,
          404,
          "ENTITY_NOT_FOUND"
        );
      }
      const updated: ProjectStorySceneRecord = {
        ...existing,
        studioDirection: {
          ...existing.studioDirection,
          ...patch,
          updatedAt: new Date().toISOString()
        }
      };
      await this.writeJsonAtomic(filePath, updated);
      return updated;
    });
  }

  // === V1.3.2: Exclusões Seguras no Projeto ===

  private async deleteEntityAssetsIfUnused(
    projectId: string,
    slots: Record<string, ProjectSlotRecord>
  ): Promise<number> {
    let deleted = 0;
    for (const slot of Object.values(slots || {})) {
      for (const v of slot.variants || []) {
        try {
          const abs = this.resolveAssetAbsolutePath(projectId, v.fileName);
          if (fs.existsSync(abs)) {
            await fsp.unlink(abs);
            deleted += 1;
          }
        } catch {
          // ignora arquivo já ausente
        }
      }
    }
    return deleted;
  }

  public async deleteCharacter(
    projectId: string,
    charId: string,
    deleteAssets = false
  ): Promise<{ ok: boolean; deletedAssets: number }> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, "character", charId);
    const existing = await this.readJsonIfExists<ProjectCharacterRecord>(filePath);
    if (!existing) {
      throw new ProjectStoreError(`Personagem "${charId}" não encontrado.`, 404, "ENTITY_NOT_FOUND");
    }
    await fsp.unlink(filePath);
    const deletedAssets = deleteAssets
      ? await this.deleteEntityAssetsIfUnused(projectId, existing.slots)
      : 0;
    await this.syncMirrorManifest(projectId);
    return { ok: true, deletedAssets };
  }

  public async deleteCharacterOutfit(
    projectId: string,
    charId: string,
    outfitId: string
  ): Promise<ProjectCharacterRecord> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, "character", charId);
    const safeOutfit = this.normalizeSlugOrThrow(outfitId, "outfitId");
    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<ProjectCharacterRecord>(filePath);
      if (!existing) {
        throw new ProjectStoreError(`Personagem "${charId}" não encontrado.`, 404, "ENTITY_NOT_FOUND");
      }
      const nextOutfits = (existing.appState.outfits ?? []).filter((o) => o.id !== safeOutfit);
      const updated: ProjectCharacterRecord = {
        ...existing,
        appState: { ...existing.appState, outfits: nextOutfits }
      };
      await this.writeJsonAtomic(filePath, updated);
      return updated;
    });
  }

  public async deleteCharacterState(
    projectId: string,
    charId: string,
    stateId: string
  ): Promise<ProjectCharacterRecord> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, "character", charId);
    const safeState = this.normalizeSlugOrThrow(stateId, "stateId");
    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<ProjectCharacterRecord>(filePath);
      if (!existing) {
        throw new ProjectStoreError(`Personagem "${charId}" não encontrado.`, 404, "ENTITY_NOT_FOUND");
      }
      const nextStates = (existing.appState.states ?? []).filter((s) => s.id !== safeState);
      const updated: ProjectCharacterRecord = {
        ...existing,
        appState: { ...existing.appState, states: nextStates }
      };
      await this.writeJsonAtomic(filePath, updated);
      return updated;
    });
  }

  public async deleteScene(
    projectId: string,
    sceneId: string,
    deleteAssets = false
  ): Promise<{ ok: boolean; deletedAssets: number }> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, "scene", sceneId);
    const existing = await this.readJsonIfExists<ProjectSceneRecord>(filePath);
    if (!existing) {
      throw new ProjectStoreError(`Cenário "${sceneId}" não encontrado.`, 404, "ENTITY_NOT_FOUND");
    }
    await fsp.unlink(filePath);
    const deletedAssets = deleteAssets
      ? await this.deleteEntityAssetsIfUnused(projectId, existing.slots)
      : 0;
    await this.syncMirrorManifest(projectId);
    return { ok: true, deletedAssets };
  }

  public async deleteSceneStation(
    projectId: string,
    sceneId: string,
    stationId: string
  ): Promise<ProjectSceneRecord> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, "scene", sceneId);
    const safeStation = this.normalizeSlugOrThrow(stationId, "stationId");
    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<ProjectSceneRecord>(filePath);
      if (!existing) {
        throw new ProjectStoreError(`Cenário "${sceneId}" não encontrado.`, 404, "ENTITY_NOT_FOUND");
      }
      const nextStations = (existing.appState.stations ?? []).filter((s) => s.id !== safeStation);
      const updated: ProjectSceneRecord = {
        ...existing,
        appState: { ...existing.appState, stations: nextStations }
      };
      await this.writeJsonAtomic(filePath, updated);
      return updated;
    });
  }

  public async deleteSceneState(
    projectId: string,
    sceneId: string,
    stateId: string
  ): Promise<ProjectSceneRecord> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, "scene", sceneId);
    const safeState = this.normalizeSlugOrThrow(stateId, "stateId");
    return this.withFileLock(filePath, async () => {
      const existing = await this.readJsonIfExists<ProjectSceneRecord>(filePath);
      if (!existing) {
        throw new ProjectStoreError(`Cenário "${sceneId}" não encontrado.`, 404, "ENTITY_NOT_FOUND");
      }
      const nextStates = (existing.appState.states ?? []).filter((s) => s.id !== safeState);
      const updated: ProjectSceneRecord = {
        ...existing,
        appState: { ...existing.appState, states: nextStates }
      };
      await this.writeJsonAtomic(filePath, updated);
      return updated;
    });
  }

  public async deleteStoryScene(
    projectId: string,
    storySceneId: string,
    deleteAssets = false
  ): Promise<{ ok: boolean; deletedAssets: number }> {
    await this.requireProject(projectId);
    const filePath = this.getEntityFilePath(projectId, "story_scene", storySceneId);
    const existing = await this.readJsonIfExists<ProjectStorySceneRecord>(filePath);
    if (!existing) {
      throw new ProjectStoreError(
        `Cena dinâmica "${storySceneId}" não encontrada.`,
        404,
        "ENTITY_NOT_FOUND"
      );
    }
    await fsp.unlink(filePath);
    const deletedAssets = deleteAssets
      ? await this.deleteEntityAssetsIfUnused(projectId, existing.slots)
      : 0;
    await this.syncMirrorManifest(projectId);
    return { ok: true, deletedAssets };
  }

  // === V1.3.2: Catálogo de Roupas Independentes do Projeto (outfits.json) ===

  private getProjectOutfitsPath(projectId: string): string {
    return path.join(this.getProjectDir(projectId), "outfits.json");
  }

  public async listProjectOutfits(projectId: string): Promise<ProjectOutfitCatalogEntry[]> {
    await this.requireProject(projectId);
    const filePath = this.getProjectOutfitsPath(projectId);
    const list = await this.readJsonIfExists<ProjectOutfitCatalogEntry[]>(filePath);
    if (!Array.isArray(list)) return [];
    return list.sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id, "pt-BR"));
  }

  public async upsertProjectOutfit(
    projectId: string,
    input: {
      id: string;
      name: string;
      layer?: string;
      tags: string[];
      description?: string;
      source?: "app" | "studio";
    },
    applyToCharacterIds?: string[]
  ): Promise<ProjectOutfitCatalogEntry> {
    await this.requireProject(projectId);
    const filePath = this.getProjectOutfitsPath(projectId);
    const safeId = this.normalizeSlugOrThrow(input.id || input.name, "outfit.id");
    const now = new Date().toISOString();

    const saved = await this.withFileLock(filePath, async () => {
      const existingList = (await this.readJsonIfExists<ProjectOutfitCatalogEntry[]>(filePath)) ?? [];
      const idx = existingList.findIndex((o) => o.id === safeId);
      const entry: ProjectOutfitCatalogEntry = {
        id: safeId,
        name: (input.name ?? safeId).trim() || safeId,
        layer: input.layer?.trim() || undefined,
        tags: this.cleanStringArray(input.tags),
        description: input.description?.trim() || undefined,
        source: input.source ?? existingList[idx]?.source ?? "studio",
        updatedAt: now
      };
      if (idx >= 0) existingList[idx] = entry;
      else existingList.push(entry);
      await this.writeJsonAtomic(filePath, existingList);
      return entry;
    });

    if (Array.isArray(applyToCharacterIds) && applyToCharacterIds.length > 0) {
      for (const charId of applyToCharacterIds) {
        try {
          await this.upsertCharacterOutfit(projectId, charId, {
            id: saved.id,
            name: saved.name,
            layer: saved.layer,
            tags: saved.tags,
            description: saved.description
          });
        } catch {
          // ignora personagem ausente
        }
      }
    }

    return saved;
  }

  public async deleteProjectOutfit(
    projectId: string,
    outfitId: string
  ): Promise<{ ok: boolean }> {
    await this.requireProject(projectId);
    const filePath = this.getProjectOutfitsPath(projectId);
    const safeId = this.normalizeSlugOrThrow(outfitId, "outfitId");
    return this.withFileLock(filePath, async () => {
      const existingList = (await this.readJsonIfExists<ProjectOutfitCatalogEntry[]>(filePath)) ?? [];
      const next = existingList.filter((o) => o.id !== safeId);
      await this.writeJsonAtomic(filePath, next);
      return { ok: true };
    });
  }

  // === V1.3.2: Limpar selo isNew ===

  public async markProjectEntitiesSeen(
    projectId: string,
    filter?: { targetType?: ProjectEntityKind; entityId?: string }
  ): Promise<{ clearedCount: number }> {
    await this.requireProject(projectId);
    let clearedCount = 0;

    const clearOne = async (kind: ProjectEntityKind, entityId: string) => {
      const fp = this.getEntityFilePath(projectId, kind, entityId);
      await this.withFileLock(fp, async () => {
        const rec = await this.readJsonIfExists<any>(fp);
        if (rec && rec.isNew) {
          rec.isNew = false;
          await this.writeJsonAtomic(fp, rec);
          clearedCount += 1;
        }
      });
    };

    if (filter?.targetType && filter?.entityId) {
      await clearOne(filter.targetType, filter.entityId);
      return { clearedCount };
    }

    const kinds: ProjectEntityKind[] = filter?.targetType
      ? [filter.targetType]
      : ["character", "scene", "story_scene"];

    for (const kind of kinds) {
      const list =
        kind === "character"
          ? await this.listCharacters(projectId)
          : kind === "scene"
            ? await this.listScenes(projectId)
            : await this.listStoryScenes(projectId);
      for (const item of list) {
        if (item.isNew) {
          await clearOne(kind, item.id);
        }
      }
    }

    return { clearedCount };
  }

  // === V1.3.2: Fila de Exportação Bidirecional (exports.json) ===

  private getProjectExportsPath(projectId: string): string {
    return path.join(this.getProjectDir(projectId), "exports.json");
  }

  public async queueExportToExternalApp(
    projectId: string,
    entityType: ProjectExportEntityType,
    entityId: string,
    action: ProjectExportAction,
    payload: Record<string, unknown>
  ): Promise<ProjectExportItem> {
    const project = await this.requireProject(projectId);
    const filePath = this.getProjectExportsPath(project.id);
    const safeEntityId = this.normalizeSlugOrThrow(entityId, "entityId");
    const now = new Date().toISOString();

    const item: ProjectExportItem = {
      exportId: `exp_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`,
      projectId: project.id,
      entityType,
      entityId: safeEntityId,
      action,
      payload,
      status: "pending",
      createdAt: now
    };

    return this.withFileLock(filePath, async () => {
      const list = (await this.readJsonIfExists<ProjectExportItem[]>(filePath)) ?? [];
      list.unshift(item);
      // Mantém até 200 registros mais recentes no histórico
      const trimmed = list.slice(0, 200);
      await this.writeJsonAtomic(filePath, trimmed);
      return item;
    });
  }

  public async listPendingExports(
    projectId: string,
    includeAcknowledged = false
  ): Promise<ProjectExportItem[]> {
    await this.requireProject(projectId);
    const filePath = this.getProjectExportsPath(projectId);
    const list = (await this.readJsonIfExists<ProjectExportItem[]>(filePath)) ?? [];
    if (includeAcknowledged) return list;
    return list.filter((item) => item.status === "pending");
  }

  public async acknowledgeExport(
    projectId: string,
    exportId: string,
    ackDetails?: ProjectExportAckDetails
  ): Promise<ProjectExportItem> {
    await this.requireProject(projectId);
    const filePath = this.getProjectExportsPath(projectId);
    return this.withFileLock(filePath, async () => {
      const list = (await this.readJsonIfExists<ProjectExportItem[]>(filePath)) ?? [];
      const found = list.find((it) => it.exportId === exportId);
      if (!found) {
        throw new ProjectStoreError(
          `Exportação "${exportId}" não encontrada no projeto "${projectId}".`,
          404,
          "EXPORT_NOT_FOUND"
        );
      }
      found.status = "acknowledged";
      found.acknowledgedAt = new Date().toISOString();
      if (ackDetails && (ackDetails.savedTo || ackDetails.category || ackDetails.note)) {
        found.ackDetails = {
          savedTo: ackDetails.savedTo?.trim() || undefined,
          category: ackDetails.category?.trim() || undefined,
          note: ackDetails.note?.trim() || undefined
        };
      }
      await this.writeJsonAtomic(filePath, list);
      return found;
    });
  }

  public async clearAcknowledgedExports(projectId: string): Promise<{ removedCount: number }> {
    await this.requireProject(projectId);
    const filePath = this.getProjectExportsPath(projectId);
    return this.withFileLock(filePath, async () => {
      const list = (await this.readJsonIfExists<ProjectExportItem[]>(filePath)) ?? [];
      const remaining = list.filter((it) => it.status !== "acknowledged");
      const removedCount = list.length - remaining.length;
      await this.writeJsonAtomic(filePath, remaining);
      return { removedCount };
    });
  }

  public async deleteExportItem(
    projectId: string,
    exportId: string
  ): Promise<{ ok: boolean }> {
    await this.requireProject(projectId);
    const filePath = this.getProjectExportsPath(projectId);
    return this.withFileLock(filePath, async () => {
      const list = (await this.readJsonIfExists<ProjectExportItem[]>(filePath)) ?? [];
      const next = list.filter((it) => it.exportId !== exportId);
      await this.writeJsonAtomic(filePath, next);
      return { ok: true };
    });
  }

  public async exportStudioEntityToProject(
    projectId: string,
    entityType: "character" | "outfit" | "scene",
    studioEntity: CharacterProfile | OutfitProfile | SceneProfile,
    options?: {
      targetCharacterIds?: string[];
      queueForExternalApp?: boolean;
      layer?: string;
      resolveStudioFaceRefAbsPath?: (rel: string) => string | null;
    }
  ): Promise<{
    entityType: "character" | "outfit" | "scene";
    record: ProjectCharacterRecord | ProjectOutfitCatalogEntry | ProjectSceneRecord;
    exportItem?: ProjectExportItem;
  }> {
    const splitTags = (raw?: string) =>
      (raw ?? "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

    if (entityType === "character") {
      const ch = studioEntity as CharacterProfile;
      let projectFaceRef = ch.faceRefImage?.trim() || undefined;
      if (projectFaceRef && options?.resolveStudioFaceRefAbsPath) {
        const absRef = options.resolveStudioFaceRefAbsPath(projectFaceRef);
        if (absRef) {
          try {
            const copied = await this.saveFaceRefFromFile(projectId, absRef, ch.id);
            projectFaceRef = copied.relativePath;
          } catch {
            // mantém caminho original se cópia falhar
          }
        }
      }

      const record = await this.upsertManualCharacter(
        projectId,
        {
          id: ch.id,
          name: ch.name,
          identityTags: splitTags(ch.hair?.tags),
          faceTags: splitTags(ch.face?.tags),
          bodyTags: splitTags(ch.body?.tags),
          negativeTags: splitTags(ch.fixedNegative),
          outfits: [{ id: "default", name: "Padrão", tags: [] }],
          states: [{ id: "normal", label: "Normal", expressionTags: [] }]
        },
        {
          linkedStudioCharacterId: ch.id,
          initialDirection: {
            faceRefImage: projectFaceRef,
            loras: ch.loras ? ch.loras.map((l) => ({ ...l })) : undefined
          }
        }
      );

      let exportItem: ProjectExportItem | undefined;
      if (options?.queueForExternalApp) {
        exportItem = await this.queueExportToExternalApp(projectId, "character", record.id, "upsert", {
          id: record.id,
          name: record.appState.name,
          identityTags: record.appState.identityTags,
          faceTags: record.appState.faceTags,
          bodyTags: record.appState.bodyTags,
          negativeTags: record.appState.negativeTags,
          outfits: record.appState.outfits,
          states: record.appState.states
        });
      }

      return { entityType, record, exportItem };
    }

    if (entityType === "outfit") {
      const outfit = studioEntity as OutfitProfile;
      const tags = splitTags(outfit.tags);
      const layer = options?.layer?.trim() || undefined;
      const record = await this.upsertProjectOutfit(
        projectId,
        {
          id: outfit.id,
          name: outfit.name,
          layer,
          tags,
          source: "studio"
        },
        options?.targetCharacterIds
      );

      let exportItem: ProjectExportItem | undefined;
      if (options?.queueForExternalApp) {
        exportItem = await this.queueExportToExternalApp(projectId, "outfit", record.id, "upsert", {
          id: record.id,
          name: record.name,
          layer: record.layer,
          category: record.layer,
          tags: record.tags,
          targetCharacterIds: options?.targetCharacterIds ?? []
        });
      }

      return { entityType, record, exportItem };
    }

    const sc = studioEntity as SceneProfile;
    const record = await this.upsertManualScene(
      projectId,
      {
        id: sc.id,
        name: sc.name,
        environmentTags: splitTags(sc.tags),
        stations: [{ id: "overview", name: "Visão Geral", tags: [] }],
        states: [{ id: "default", label: "Padrão", tags: [] }]
      },
      { linkedStudioSceneId: sc.id }
    );

    let exportItem: ProjectExportItem | undefined;
    if (options?.queueForExternalApp) {
      exportItem = await this.queueExportToExternalApp(projectId, "scene", record.id, "upsert", {
        id: record.id,
        name: record.appState.name,
        environmentTags: record.appState.environmentTags,
        lightingTags: record.appState.lightingTags,
        stations: record.appState.stations,
        states: record.appState.states
      });
    }

    return { entityType, record, exportItem };
  }

  public async buildStudioEntityFromProject(
    projectId: string,
    entityType: "character" | "outfit" | "scene",
    entityId: string
  ): Promise<CharacterProfile | OutfitProfile | SceneProfile> {
    if (entityType === "character") {
      const ch = await this.getCharacter(projectId, entityId);
      if (!ch) {
        throw new ProjectStoreError(`Personagem "${entityId}" não encontrado.`, 404, "ENTITY_NOT_FOUND");
      }
      const idTags = (ch.appState.identityTags ?? []).join(", ");
      const faceTags = (ch.appState.faceTags ?? []).join(", ");
      const bodyTags = (ch.appState.bodyTags ?? []).join(", ");
      const negTags = (ch.appState.negativeTags ?? []).join(", ");
      return {
        id: sanitizeProjectSlug(`${ch.id}_from_${projectId}`, ch.id),
        name: ch.appState.name,
        hair: { tags: idTags, natural: idTags },
        face: { tags: faceTags, natural: faceTags },
        body: { tags: bodyTags, natural: bodyTags },
        fixedNegative: negTags,
        loras: ch.studioDirection?.loras ? ch.studioDirection.loras.map((l) => ({ ...l })) : undefined,
        faceRefImage: ch.studioDirection?.faceRefImage
      };
    }

    if (entityType === "outfit") {
      const catalogOutfits = await this.listProjectOutfits(projectId);
      let found = catalogOutfits.find((o) => o.id === entityId);
      if (!found) {
        const chars = await this.listCharacters(projectId);
        for (const ch of chars) {
          const match = (ch.appState.outfits ?? []).find((o) => o.id === entityId);
          if (match) {
            found = { ...match, source: "app", updatedAt: new Date().toISOString() };
            break;
          }
        }
      }
      if (!found) {
        throw new ProjectStoreError(`Roupa "${entityId}" não encontrada.`, 404, "ENTITY_NOT_FOUND");
      }
      const joined = found.tags.join(", ");
      return {
        id: sanitizeProjectSlug(`${found.id}_from_${projectId}`, found.id),
        name: found.name,
        tags: joined,
        natural: joined
      };
    }

    const sc = await this.getScene(projectId, entityId);
    if (!sc) {
      throw new ProjectStoreError(`Cenário "${entityId}" não encontrado.`, 404, "ENTITY_NOT_FOUND");
    }
    const joined = [...(sc.appState.environmentTags ?? []), ...(sc.appState.lightingTags ?? [])]
      .filter(Boolean)
      .join(", ");
    return {
      id: sanitizeProjectSlug(`${sc.id}_from_${projectId}`, sc.id),
      name: sc.appState.name,
      tags: joined,
      natural: joined
    };
  }

  // === V1.3.2: Faxina Segura de Variantes Não-Oficiais ===

  public async cleanupNonOfficialVariants(
    projectId: string,
    options?: { keepLatestIfNoOfficial?: boolean }
  ): Promise<ProjectCleanupResult> {
    const project = await this.requireProject(projectId);
    const keepLatestIfNoOfficial = options?.keepLatestIfNoOfficial !== false;

    const [characters, scenes, storyScenes] = await Promise.all([
      this.listCharacters(project.id),
      this.listScenes(project.id),
      this.listStoryScenes(project.id)
    ]);

    const keepFileNames = new Set<string>();
    let keptOfficialCount = 0;
    let keptLatestCount = 0;

    // Preserva todos os faceRefImage referenciados dentro de projects/<id>/assets/
    for (const ch of characters) {
      const ref = (ch.studioDirection?.faceRefImage ?? "").trim();
      if (ref) {
        keepFileNames.add(path.basename(ref).toLowerCase());
      }
    }

    const pruneEntitySlots = async (
      kind: ProjectEntityKind,
      entity: ProjectCharacterRecord | ProjectSceneRecord | ProjectStorySceneRecord
    ): Promise<string[]> => {
      const candidateFilesToRemove: string[] = [];
      const fp = this.getEntityFilePath(project.id, kind, entity.id);
      await this.withFileLock(fp, async () => {
        const fresh = await this.readJsonIfExists<
          ProjectCharacterRecord | ProjectSceneRecord | ProjectStorySceneRecord
        >(fp);
        if (!fresh) return;
        let mutated = false;

        for (const slot of Object.values(fresh.slots || {})) {
          const variants = slot.variants ?? [];
          if (variants.length === 0) continue;

          const official = slot.officialVariantId
            ? variants.find((v) => v.variantId === slot.officialVariantId && !v.rejected)
            : undefined;

          if (official) {
            keptOfficialCount += 1;
            keepFileNames.add(official.fileName.toLowerCase());
            for (const v of variants) {
              if (v.variantId !== official.variantId) {
                candidateFilesToRemove.push(v.fileName);
              }
            }
            if (variants.length > 1) {
              slot.variants = [official];
              slot.updatedAt = new Date().toISOString();
              mutated = true;
            }
          } else if (keepLatestIfNoOfficial) {
            const latest = variants.find((v) => !v.rejected);
            if (latest) {
              keptLatestCount += 1;
              keepFileNames.add(latest.fileName.toLowerCase());
              for (const v of variants) {
                if (v.variantId !== latest.variantId) {
                  candidateFilesToRemove.push(v.fileName);
                }
              }
              if (variants.length > 1) {
                slot.variants = [latest];
                slot.updatedAt = new Date().toISOString();
                mutated = true;
              }
            } else {
              for (const v of variants) candidateFilesToRemove.push(v.fileName);
              slot.variants = [];
              mutated = true;
            }
          } else {
            for (const v of variants) candidateFilesToRemove.push(v.fileName);
            slot.variants = [];
            mutated = true;
          }
        }

        if (mutated) {
          await this.writeJsonAtomic(fp, fresh);
        }
      });
      return candidateFilesToRemove;
    };

    const allCandidates = new Set<string>();
    for (const ch of characters) {
      for (const f of await pruneEntitySlots("character", ch)) allCandidates.add(f);
    }
    for (const sc of scenes) {
      for (const f of await pruneEntitySlots("scene", sc)) allCandidates.add(f);
    }
    for (const st of storyScenes) {
      for (const f of await pruneEntitySlots("story_scene", st)) allCandidates.add(f);
    }

    let removedFilesCount = 0;
    let freedBytes = 0;

    for (const fileName of allCandidates) {
      if (keepFileNames.has(fileName.toLowerCase())) continue;
      try {
        const abs = this.resolveAssetAbsolutePath(project.id, fileName);
        if (fs.existsSync(abs)) {
          const stat = await fsp.stat(abs);
          await fsp.unlink(abs);
          removedFilesCount += 1;
          freedBytes += stat.size;
        }
      } catch {
        // ignora arquivo já removido ou fora da pasta assets/
      }
    }

    await this.syncMirrorManifest(project.id);

    return {
      removedFilesCount,
      freedBytes,
      keptOfficialCount,
      keptLatestCount
    };
  }
}
