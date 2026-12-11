import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  MenuItemConstructorOptions,
  net,
  protocol,
  session,
  shell
} from "electron";
import * as fs from "fs";
import * as path from "path";
import { pathToFileURL } from "url";
import { BackupManager } from "./backupManager";
import { BridgeJobRunner } from "./bridgeJobRunner";
import { CharacterLookupService } from "./characterLookup";
import { ComfyBridge } from "./comfyBridge";
import { EntityCategory, FileStore } from "./fileStore";
import { GalleryStore } from "./galleryStore";
import { ImageReaderService } from "./imageReader";
import { LoraInspector } from "./loraInspector";
import { NetworkGuard } from "./networkGuard";
import { translateTextOnline } from "./onlineTranslator";
import { stripPngMetadataLossless } from "./pngClean";
import { detectExternalProject, writeProjectManifest } from "./projectConnector";
import { ProjectStore } from "./projectStore";
import { PromptAssistant } from "./promptAssistant";
import { StudioBridgeServer } from "./studioBridgeServer";
import { TagEngine } from "./tagEngine";
import {
  AppConfig,
  AppLanguage,
  BackupExportOptions,
  CharacterLookupMode,
  DesktopShortcutResult,
  ExportImageRequest,
  ExportImageResult,
  GalleryQueryFilters,
  GenerationRequest,
  ImageReadRequest,
  LoraCatalogEntryPatch,
  OnlineTranslateRequest,
  ProjectCharacterOutfitAppState,
  ProjectCharacterStateAppState,
  ProjectCharacterStudioDirection,
  ProjectCommitImageToSlotInput,
  ProjectEntityKind,
  ProjectExportAction,
  ProjectExportEntityType,
  ProjectFaceRefPickResult,
  ProjectResolveRequest,
  ProjectSceneStateAppState,
  ProjectSceneStationAppState,
  ProjectSceneStudioDirection,
  ProjectSlotApproveInput,
  ProjectSlotRejectInput,
  ProjectStorySceneDirection,
  ProjectSyncCharacterInput,
  ProjectSyncMirrorResponse,
  ProjectSyncSceneInput,
  ProjectSyncStorySceneInput,
  PromptConvertRequest,
  UpsertProjectInput
} from "../shared/types";

// Trava de instância única (impede múltiplas janelas disputando a porta 127.0.0.1:18189)
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });
}

// Registra protocolo local seguro studio-file:// antes de app.whenReady()
protocol.registerSchemesAsPrivileged([
  {
    scheme: "studio-file",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true
    }
  }
]);

const ALLOWED_STUDIO_IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

let mainWindow: BrowserWindow | null = null;
let store: FileStore;
let guard: NetworkGuard;
let comfy: ComfyBridge;
let tagEngine: TagEngine;
let characterLookup: CharacterLookupService;
let imageReader: ImageReaderService;
let loraInspector: LoraInspector;
let promptAssistant: PromptAssistant;
let galleryStore: GalleryStore;
let backupManager: BackupManager;
let projectStore: ProjectStore;
let bridgeJobRunner: BridgeJobRunner;
let studioBridgeServer: StudioBridgeServer;
let isBridgeClosing = false;

function resolveAllowedStudioFilePath(rawUrlOrPath: string): string | null {
  let rawPath = rawUrlOrPath.trim();
  if (rawPath.startsWith("studio-file://")) {
    try {
      const parsed = new URL(rawPath);
      rawPath = parsed.searchParams.get("path") ?? "";
    } catch {
      return null;
    }
  } else if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/api\/v1\/projects\//i.test(rawPath)) {
    try {
      const parsed = new URL(rawPath);
      const match = parsed.pathname.match(/^\/api\/v1\/projects\/([^/]+)\/files\/([^/]+)$/);
      if (match && projectStore) {
        const projId = decodeURIComponent(match[1]);
        const fileName = decodeURIComponent(match[2]);
        rawPath = projectStore.resolveAssetAbsolutePath(projId, fileName);
      } else {
        return null;
      }
    } catch {
      return null;
    }
  } else if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/view\?/i.test(rawPath)) {
    try {
      const parsed = new URL(rawPath);
      const filename = parsed.searchParams.get("filename") ?? "";
      const subfolder = parsed.searchParams.get("subfolder") ?? "";
      const type = (parsed.searchParams.get("type") ?? "output").toLowerCase();
      const cfg = store.loadConfig();
      if (type === "output" && cfg.comfyOutputDir?.trim() && filename) {
        rawPath = path.join(cfg.comfyOutputDir.trim(), subfolder, filename);
      } else {
        return null;
      }
    } catch {
      return null;
    }
  }
  if (!rawPath) return null;
  const resolved = path.resolve(rawPath);
  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_STUDIO_IMAGE_EXTS.has(ext)) return null;

  const cfg = store.loadConfig();
  const allowedRoots = [store.runtimeDir, cfg.comfyOutputDir]
    .filter((r): r is string => Boolean(r && r.trim()))
    .map((r) => path.resolve(r).toLowerCase());

  const resolvedLower = resolved.toLowerCase();
  const isInside = allowedRoots.some(
    (root) => resolvedLower === root || resolvedLower.startsWith(root + path.sep)
  );
  if (!isInside) return null;
  if (!fs.existsSync(resolved)) return null;
  return resolved;
}

function resolveWindowIconPath(): string | undefined {
  const candidate = app.isPackaged
    ? path.join(process.resourcesPath, "icon.png")
    : path.join(process.cwd(), "build", "icon.png");
  return fs.existsSync(candidate) ? candidate : undefined;
}

function sendMenuAction(action: string): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send("studio:menu-action", action);
}

function normalizeAppLanguage(lang?: string): AppLanguage {
  return lang === "pt-BR" ? "pt-BR" : "en";
}

function buildAppMenu(lang: AppLanguage = "en"): Menu {
  const isPt = lang === "pt-BR";
  const template: MenuItemConstructorOptions[] = [
    {
      label: isPt ? "Arquivo" : "File",
      submenu: [
        {
          label: isPt ? "Abrir pasta runtime/ no Explorer" : "Open runtime/ Folder in Explorer",
          click: () => {
            if (store?.runtimeDir) {
              void shell.openPath(store.runtimeDir);
            }
          }
        },
        {
          label: isPt ? "Backup & Restauração de Fichas..." : "Backup & Restore Profiles...",
          click: () => sendMenuAction("open-backup")
        },
        {
          label: isPt ? "Recarregar Fichas (runtime/)" : "Reload Profiles (runtime/)",
          click: () => sendMenuAction("reload-library")
        },
        { type: "separator" },
        { label: isPt ? "Sair" : "Quit", role: "quit" }
      ]
    },
    {
      label: isPt ? "Editar" : "Edit",
      submenu: [
        { label: isPt ? "Desfazer" : "Undo", role: "undo" },
        { label: isPt ? "Refazer" : "Redo", role: "redo" },
        { type: "separator" },
        { label: isPt ? "Recortar" : "Cut", role: "cut" },
        { label: isPt ? "Copiar" : "Copy", role: "copy" },
        { label: isPt ? "Colar" : "Paste", role: "paste" },
        { label: isPt ? "Selecionar Tudo" : "Select All", role: "selectAll" }
      ]
    },
    {
      label: isPt ? "Exibir" : "View",
      submenu: [
        {
          label: isPt ? "Estúdio" : "Studio",
          accelerator: "CmdOrCtrl+Shift+1",
          click: () => sendMenuAction("nav-studio")
        },
        {
          label: isPt ? "Projetos" : "Projects",
          accelerator: "CmdOrCtrl+Shift+2",
          click: () => sendMenuAction("nav-projects")
        },
        {
          label: isPt ? "Biblioteca" : "Library",
          accelerator: "CmdOrCtrl+Shift+3",
          click: () => sendMenuAction("nav-library")
        },
        { type: "separator" },
        { label: isPt ? "Recarregar Interface" : "Reload Interface", role: "reload", accelerator: "CmdOrCtrl+R" },
        {
          label: isPt ? "Ferramentas de Desenvolvedor" : "Developer Tools",
          role: "toggleDevTools",
          accelerator: "CmdOrCtrl+Shift+I"
        },
        { type: "separator" },
        { label: isPt ? "Zoom Real" : "Actual Size", role: "resetZoom" },
        { label: isPt ? "Aumentar Zoom" : "Zoom In", role: "zoomIn" },
        { label: isPt ? "Diminuir Zoom" : "Zoom Out", role: "zoomOut" },
        { type: "separator" },
        { label: isPt ? "Tela Cheia" : "Toggle Full Screen", role: "togglefullscreen", accelerator: "F11" }
      ]
    },
    {
      label: isPt ? "Ferramentas" : "Tools",
      submenu: [
        {
          label: isPt ? "Limpar VRAM / RAM do ComfyUI (/free)" : "Clear ComfyUI VRAM / RAM (/free)",
          accelerator: "CmdOrCtrl+Shift+F",
          click: () => sendMenuAction("free-memory")
        },
        {
          label: isPt ? "Monitor de Rede & Auditoria..." : "Network Monitor & Audit...",
          click: () => sendMenuAction("open-network-monitor")
        },
        {
          label: isPt
            ? "Alternar Modo Offline (Air-Gap) / Whitelist"
            : "Toggle Offline (Air-Gap) / Whitelist Mode",
          click: () => sendMenuAction("toggle-offline-mode")
        },
        { type: "separator" },
        {
          label: isPt ? "Reiniciar Bridge API (:18189)" : "Restart Bridge API (:18189)",
          click: () => sendMenuAction("restart-bridge")
        }
      ]
    }
  ];

  return Menu.buildFromTemplate(template);
}

function createWindow(): void {
  const iconPath = resolveWindowIconPath();
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: "#0d0f14",
    title: "ComfyUI Studio — v1.4.2",
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  if (!app.isPackaged) {
    void mainWindow.loadURL("http://127.0.0.1:5173");
  } else {
    void mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }
}

if (gotTheLock) {
app.whenReady().then(() => {
  store = new FileStore();
  const config = store.loadConfig();

  guard = new NetworkGuard(config.offlineMode, config.allowedDomains);
  guard.installOnSession(session.defaultSession);

  comfy = new ComfyBridge(config.comfyUrl, guard);
  comfy.setIpAdapterCatalog(store.loadIpAdapterCatalog());

  tagEngine = new TagEngine(store.runtimeDir, (status) => {
    mainWindow?.webContents.send("studio:tags-progress", status);
  });
  void tagEngine.initialize();

  characterLookup = new CharacterLookupService(
    store.runtimeDir,
    tagEngine,
    guard,
    () => store.loadConfig()
  );

  promptAssistant = new PromptAssistant(store.runtimeDir, guard, tagEngine, () => store.loadConfig());
  imageReader = new ImageReaderService(store, comfy, tagEngine, promptAssistant);
  loraInspector = new LoraInspector(store.runtimeDir, guard, () => store.loadConfig());
  galleryStore = new GalleryStore(store.runtimeDir, () => store.loadConfig());
  backupManager = new BackupManager(store);
  projectStore = new ProjectStore(path.join(store.runtimeDir, "data"));

  // Protocolo local seguro studio-file:// (streaming direto sem Base64 na RAM e com proteção anti-traversal)
  protocol.handle("studio-file", async (request) => {
    const allowedPath = resolveAllowedStudioFilePath(request.url);
    if (!allowedPath) {
      return new Response("Forbidden or Not Found", { status: 403 });
    }
    return net.fetch(pathToFileURL(allowedPath).toString());
  });

  ipcMain.handle("studio:init", async () => {
    const cfg = store.loadConfig();
    const library = store.loadLibrary();
    comfy.setIpAdapterCatalog(library.ipAdapterCatalog ?? []);
    const system = await comfy.getSystemInfo();
    try {
      loraInspector.rescanLorasCatalog(system.loras, false);
    } catch (err) {
      console.warn("[Main] Falha no sync leve de LoRAs na inicialização:", err);
    }
    return {
      config: cfg,
      library,
      system,
      runtimeDir: store.runtimeDir,
      tagStatus: tagEngine.getStatus()
    };
  });

  ipcMain.handle("studio:refresh-comfy", async () => {
    const system = await comfy.getSystemInfo();
    try {
      loraInspector.rescanLorasCatalog(system.loras, false);
    } catch (err) {
      console.warn("[Main] Falha no sync leve de LoRAs ao atualizar ComfyUI:", err);
    }
    return system;
  });

  ipcMain.handle("studio:reload-library", async () => {
    const library = store.loadLibrary();
    comfy.setIpAdapterCatalog(library.ipAdapterCatalog ?? []);
    return library;
  });

  ipcMain.handle("studio:save-config", async (_ev, newConfig: AppConfig) => {
    const prev = store.loadConfig();
    const saved = store.saveConfig(newConfig);
    guard.setPolicy(saved.offlineMode, saved.allowedDomains);
    comfy.setBaseUrl(saved.comfyUrl);
    if (prev.uiLanguage !== saved.uiLanguage) {
      Menu.setApplicationMenu(buildAppMenu(normalizeAppLanguage(saved.uiLanguage)));
    }

    const prevBridge = prev.bridgeApi;
    const nextBridge = saved.bridgeApi;
    if (
      studioBridgeServer &&
      (prevBridge?.enabled !== nextBridge?.enabled ||
        prevBridge?.port !== nextBridge?.port ||
        prevBridge?.authToken !== nextBridge?.authToken)
    ) {
      if (nextBridge?.enabled === false) {
        await studioBridgeServer.stop();
      } else {
        await studioBridgeServer.restart(nextBridge);
      }
    }
    return saved;
  });

  ipcMain.handle("app:setLanguage", async (_ev, lang: AppLanguage) => {
    const safeLang = normalizeAppLanguage(lang);
    const current = store.loadConfig();
    const saved = store.saveConfig({ ...current, uiLanguage: safeLang });
    Menu.setApplicationMenu(buildAppMenu(safeLang));
    return saved;
  });

  ipcMain.handle("studio:get-network-logs", async () => {
    return guard.getLogs();
  });

  ipcMain.handle("studio:free-memory", async () => {
    const res = await comfy.freeMemory();
    const system = await comfy.getSystemInfo();
    return { ...res, system };
  });

  const uploadRefImagesForRequest = async (
    req: GenerationRequest,
    isUnetEngine = false,
    isQwenEditEngine = false
  ): Promise<Record<string, string>> => {
    const uploadedMap: Record<string, string> = {};
    if (req.useRawWorkflow) return uploadedMap;

    const pathsToUpload = new Set<string>();
    if (!isUnetEngine && req.ipAdapter?.enabled) {
      if (req.workMode === "stage2d" && req.stage2d?.slots?.length) {
        let hasSlotFace = false;
        for (const slot of req.stage2d.slots) {
          if (slot.faceRefPath?.trim()) {
            pathsToUpload.add(slot.faceRefPath.trim());
            hasSlotFace = true;
          }
        }
        if (!hasSlotFace && req.ipAdapter.imagePath?.trim()) {
          pathsToUpload.add(req.ipAdapter.imagePath.trim());
        }
      } else if (req.ipAdapter.imagePath?.trim()) {
        pathsToUpload.add(req.ipAdapter.imagePath.trim());
      }
    }

    if (!isQwenEditEngine && req.controlNet?.enabled && req.controlNet.imagePath?.trim()) {
      pathsToUpload.add(req.controlNet.imagePath.trim());
    }

    if ((req.workMode === "img2img" || isUnetEngine) && req.img2img?.sourceImagePath?.trim()) {
      const srcPath = req.img2img.sourceImagePath.trim();
      if (/^https?:\/\//i.test(srcPath)) {
        const res = await guard.guardedFetch(srcPath);
        if (!res.ok) {
          throw new Error(`Falha ao baixar imagem fonte do IMG2IMG (HTTP ${res.status}).`);
        }
        const buf = Buffer.from(await res.arrayBuffer());
        const uploaded = await comfy.uploadImage(buf, `studio_img2img_src_${Date.now()}.png`, "image/png");
        uploadedMap[srcPath] = uploaded.subfolder
          ? `${uploaded.subfolder}/${uploaded.name}`
          : uploaded.name;
      } else {
        pathsToUpload.add(srcPath);
      }

      if (req.workMode === "img2img" && req.img2img.subMode === "inpaint" && req.img2img.maskDataUrl?.trim()) {
        const uploadedMask = await comfy.uploadMaskDataUrl(req.img2img.maskDataUrl);
        uploadedMap["__inpaint_mask__"] = uploadedMask;
      }
    }

    const uploadedByAbs = new Map<string, string>();
    for (const rawPath of pathsToUpload) {
      const absPath = store.resolveRefAbsolutePath(rawPath);
      if (!absPath) {
        throw new Error(`Imagem de referência não encontrada em runtime/data/: ${rawPath}`);
      }
      const cached = uploadedByAbs.get(absPath);
      if (cached) {
        uploadedMap[rawPath] = cached;
        continue;
      }

      const fileBuf = await fs.promises.readFile(absPath);
      const ext = path.extname(absPath).toLowerCase();
      const mime =
        ext === ".jpg" || ext === ".jpeg"
          ? "image/jpeg"
          : ext === ".webp"
            ? "image/webp"
            : "image/png";
      const uploaded = await comfy.uploadImage(fileBuf, path.basename(absPath), mime);
      const comfyName = uploaded.subfolder ? `${uploaded.subfolder}/${uploaded.name}` : uploaded.name;
      uploadedByAbs.set(absPath, comfyName);
      uploadedMap[rawPath] = comfyName;
    }

    return uploadedMap;
  };

  bridgeJobRunner = new BridgeJobRunner({
    fileStore: store,
    projectStore,
    comfy,
    guard,
    galleryStore,
    uploadRefImages: uploadRefImagesForRequest
  });

  bridgeJobRunner.subscribe((event) => {
    mainWindow?.webContents.send("studio:bridge-event", event);
  });

  studioBridgeServer = new StudioBridgeServer({
    appVersion: app.getVersion() || "1.4.2",
    projectStore,
    jobRunner: bridgeJobRunner,
    getComfyHealth: async () => {
      const currentCfg = store.loadConfig();
      const baseUrl = (currentCfg.comfyUrl || "http://127.0.0.1:8188").replace(/\/+$/, "");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      try {
        const res = await guard.guardedFetch(`${baseUrl}/system_stats`, {
          signal: controller.signal
        });
        if (!res.ok) return { connected: false };
        const stats = (await res.json()) as any;
        const dev = stats?.devices?.[0];
        const toGb = (bytes?: number) =>
          typeof bytes === "number" ? Number((bytes / 1024 ** 3).toFixed(2)) : undefined;
        return {
          connected: true,
          comfyVersion: stats?.system?.comfyui_version,
          vramFreeGb: toGb(dev?.vram_free),
          vramTotalGb: toGb(dev?.vram_total),
          ramFreeGb: toGb(stats?.system?.ram_free)
        };
      } catch {
        return { connected: false };
      } finally {
        clearTimeout(timer);
      }
    },
    onStatusChange: (status) => {
      mainWindow?.webContents.send("studio:bridge-event", {
        type: "bridge.status",
        timestamp: new Date().toISOString(),
        payload: { status }
      });
    }
  });

  if (config.bridgeApi?.enabled !== false && config.bridgeApi?.autoStart !== false) {
    void studioBridgeServer.start(config.bridgeApi);
  }

  // === Projetos Conectados & Studio Bridge API (V1.3.0-A) ===
  ipcMain.handle("studio:projects-bridge-status", async () => {
    return studioBridgeServer.getStatus();
  });

  ipcMain.handle("studio:projects-bridge-restart", async () => {
    const freshCfg = store.loadConfig();
    return studioBridgeServer.restart(freshCfg.bridgeApi);
  });

  ipcMain.handle("studio:projects-list", async () => {
    return projectStore.listProjects();
  });

  ipcMain.handle("studio:projects-get", async (_ev, projectId: string) => {
    return projectStore.getProject(projectId);
  });

  ipcMain.handle("studio:projects-upsert", async (_ev, input: UpsertProjectInput) => {
    const res = await projectStore.upsertProject(input);
    bridgeJobRunner.emitEvent(
      "project.registered",
      { project: res.project, created: res.created },
      res.project.id
    );
    return res.project;
  });

  ipcMain.handle("studio:projects-catalog", async (_ev, projectId: string) => {
    return projectStore.getProjectCatalog(projectId);
  });

  ipcMain.handle(
    "studio:projects-update-character-direction",
    async (_ev, projectId: string, entityId: string, patch: Partial<ProjectCharacterStudioDirection>) => {
      const updated = await projectStore.updateCharacterDirection(projectId, entityId, patch);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "character", entityId: updated.id, character: updated },
        projectId
      );
      return updated;
    }
  );

  ipcMain.handle(
    "studio:projects-update-scene-direction",
    async (_ev, projectId: string, entityId: string, patch: Partial<ProjectSceneStudioDirection>) => {
      const updated = await projectStore.updateSceneDirection(projectId, entityId, patch);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "scene", entityId: updated.id, scene: updated },
        projectId
      );
      return updated;
    }
  );

  ipcMain.handle(
    "studio:projects-link-studio-entity",
    async (
      _ev,
      projectId: string,
      targetType: "character" | "scene",
      entityId: string,
      linkedStudioId?: string
    ) => {
      const updated = await projectStore.linkStudioEntity(
        projectId,
        targetType,
        entityId,
        linkedStudioId
      );
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType, entityId: updated.id, linkedStudioId },
        projectId
      );
      return updated;
    }
  );

  ipcMain.handle(
    "studio:projects-approve-slot",
    async (_ev, projectId: string, input: ProjectSlotApproveInput) => {
      const res = await projectStore.approveSlotVariant(
        projectId,
        input.targetType,
        input.entityId,
        input.slotKey,
        input.variantId
      );
      const st = studioBridgeServer.getStatus();
      const fileUrl = projectStore.buildFileUrl(
        projectId,
        res.variant.fileName,
        `http://${st.host}:${st.port}`
      );
      bridgeJobRunner.emitEvent(
        "slot.updated",
        {
          action: "approved",
          targetType: input.targetType,
          entityId: input.entityId,
          slotKey: input.slotKey,
          slot: res.slot,
          variant: res.variant,
          fileUrl,
          mirrorResult: res.mirrorResult
        },
        projectId
      );
      return { ...res, fileUrl };
    }
  );

  ipcMain.handle(
    "studio:projects-reject-slot",
    async (_ev, projectId: string, input: ProjectSlotRejectInput) => {
      const res = await projectStore.rejectSlotVariant(
        projectId,
        input.targetType,
        input.entityId,
        input.slotKey,
        input.variantId,
        input.deleteFile !== false
      );
      bridgeJobRunner.emitEvent(
        "slot.updated",
        {
          action: "rejected",
          targetType: input.targetType,
          entityId: input.entityId,
          slotKey: input.slotKey,
          slot: res.slot,
          deletedFile: res.deletedFile
        },
        projectId
      );
      return res;
    }
  );

  ipcMain.handle(
    "studio:projects-request-generation",
    async (_ev, projectId: string, req: ProjectResolveRequest) => {
      const st = studioBridgeServer.getStatus();
      return bridgeJobRunner.resolveSlot(
        projectId,
        req,
        "studio_ui",
        `http://${st.host}:${st.port}`
      );
    }
  );

  ipcMain.handle("studio:projects-list-jobs", async (_ev, projectId?: string) => {
    return bridgeJobRunner.listJobs(projectId);
  });

  ipcMain.handle("studio:projects-pick-mirror-dir", async () => {
    const options: Electron.OpenDialogOptions = {
      title: "Selecione a pasta de espelhamento local 0ms do projeto",
      properties: ["openDirectory", "createDirectory"]
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle(
    "studio:projects-pick-face-ref",
    async (_ev, projectId: string, entityId?: string): Promise<ProjectFaceRefPickResult | null> => {
      const options: Electron.OpenDialogOptions = {
        title: "Selecione a imagem de Rosto Mestre para o personagem",
        defaultPath: store.getRefsDir(),
        properties: ["openFile"],
        filters: [{ name: "Imagens", extensions: ["png", "jpg", "jpeg", "webp"] }]
      };
      const result = mainWindow
        ? await dialog.showOpenDialog(mainWindow, options)
        : await dialog.showOpenDialog(options);
      if (result.canceled || result.filePaths.length === 0) return null;

      const saved = await projectStore.saveFaceRefFromFile(
        projectId,
        result.filePaths[0],
        entityId || "character"
      );
      const st = studioBridgeServer.getStatus();
      const previewUrl = projectStore.buildFileUrl(
        projectId,
        saved.fileName,
        `http://${st.host}:${st.port}`
      );
      return {
        relativePath: saved.relativePath,
        fileName: saved.fileName,
        previewUrl
      };
    }
  );

  ipcMain.handle(
    "studio:projects-import-studio-entity",
    async (
      _ev,
      projectId: string,
      targetType: "character" | "scene",
      studioEntityId: string
    ) => {
      const library = store.loadLibrary();
      const splitTags = (raw?: string) =>
        (raw ?? "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);

      if (targetType === "character") {
        const ch = library.characters.find((c) => c.id === studioEntityId);
        if (!ch) {
          throw new Error(`Personagem "${studioEntityId}" não encontrado no Estúdio Livre.`);
        }
        let projectFaceRef = ch.faceRefImage?.trim() || undefined;
        if (projectFaceRef) {
          const absRef = store.resolveRefAbsolutePath(projectFaceRef);
          if (absRef) {
            try {
              const copied = await projectStore.saveFaceRefFromFile(projectId, absRef, ch.id);
              projectFaceRef = copied.relativePath;
            } catch {
              // Mantém o caminho original em refs/ caso cópia falhe
            }
          }
        }

        const record = await projectStore.upsertManualCharacter(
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

        bridgeJobRunner.emitEvent(
          "entity.updated",
          { targetType: "character", entityId: record.id, character: record, imported: true },
          projectId
        );
        return record;
      }

      const sc = library.scenes.find((s) => s.id === studioEntityId);
      if (!sc) {
        throw new Error(`Cenário "${studioEntityId}" não encontrado no Estúdio Livre.`);
      }

      const record = await projectStore.upsertManualScene(
        projectId,
        {
          id: sc.id,
          name: sc.name,
          environmentTags: splitTags(sc.tags),
          stations: [{ id: "overview", name: "Visão Geral", tags: [] }],
          states: [{ id: "default", label: "Padrão", tags: [] }]
        },
        {
          linkedStudioSceneId: sc.id
        }
      );

      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "scene", entityId: record.id, scene: record, imported: true },
        projectId
      );
      return record;
    }
  );

  ipcMain.handle(
    "studio:projects-upsert-manual-character",
    async (_ev, projectId: string, input: ProjectSyncCharacterInput) => {
      const record = await projectStore.upsertManualCharacter(projectId, input);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "character", entityId: record.id, character: record },
        projectId
      );
      return record;
    }
  );

  ipcMain.handle(
    "studio:projects-upsert-character-outfit",
    async (
      _ev,
      projectId: string,
      entityId: string,
      outfit: ProjectCharacterOutfitAppState
    ) => {
      const record = await projectStore.upsertCharacterOutfit(projectId, entityId, outfit);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "character", entityId: record.id, character: record },
        projectId
      );
      return record;
    }
  );

  ipcMain.handle(
    "studio:projects-upsert-character-state",
    async (
      _ev,
      projectId: string,
      entityId: string,
      state: ProjectCharacterStateAppState
    ) => {
      const record = await projectStore.upsertCharacterState(projectId, entityId, state);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "character", entityId: record.id, character: record },
        projectId
      );
      return record;
    }
  );

  ipcMain.handle(
    "studio:projects-upsert-manual-scene",
    async (_ev, projectId: string, input: ProjectSyncSceneInput) => {
      const record = await projectStore.upsertManualScene(projectId, input);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "scene", entityId: record.id, scene: record },
        projectId
      );
      return record;
    }
  );

  ipcMain.handle(
    "studio:projects-upsert-scene-station",
    async (
      _ev,
      projectId: string,
      entityId: string,
      station: ProjectSceneStationAppState
    ) => {
      const record = await projectStore.upsertSceneStation(projectId, entityId, station);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "scene", entityId: record.id, scene: record },
        projectId
      );
      return record;
    }
  );

  ipcMain.handle(
    "studio:projects-upsert-scene-state",
    async (
      _ev,
      projectId: string,
      entityId: string,
      state: ProjectSceneStateAppState
    ) => {
      const record = await projectStore.upsertSceneState(projectId, entityId, state);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "scene", entityId: record.id, scene: record },
        projectId
      );
      return record;
    }
  );

  ipcMain.handle(
    "studio:projects-sync-mirror",
    async (_ev, projectId: string): Promise<ProjectSyncMirrorResponse> => {
      const res = await projectStore.syncMirrorManifest(projectId);
      return {
        ok: res.ok,
        skipped: res.skipped,
        mirroredCount: res.totalOfficialSlots,
        copiedFiles: res.copiedFiles,
        manifestPath: res.manifestPath,
        mirrorDir: res.mirrorDir,
        error: res.error
      };
    }
  );

  // === Round-Trip: Salvar imagem gerada no Estúdio Livre de volta para um Slot de Projeto ===
  ipcMain.handle(
    "studio:projects-commit-image-to-slot",
    async (_ev, input: ProjectCommitImageToSlotInput) => {
      if (!input?.imageUrl?.trim()) {
        throw new Error("URL da imagem inválida para salvar no slot do projeto.");
      }
      const localAllowed = resolveAllowedStudioFilePath(input.imageUrl);
      let tempFileToClean: string | null = null;
      let sourcePath = localAllowed;

      if (!sourcePath) {
        const res = await guard.guardedFetch(input.imageUrl);
        if (!res.ok) {
          throw new Error(`Falha ao baixar imagem do ComfyUI (HTTP ${res.status}).`);
        }
        const buf = Buffer.from(await res.arrayBuffer());
        const contentType = (res.headers.get("content-type") || "").toLowerCase();
        const rawExt = path.extname(input.defaultFilename || "").toLowerCase();
        const ext = contentType.includes("webp")
          ? ".webp"
          : contentType.includes("jpeg") || contentType.includes("jpg")
            ? ".jpg"
            : rawExt === ".jpg" || rawExt === ".jpeg" || rawExt === ".webp"
              ? rawExt
              : ".png";
        const tmpName = `studio_commit_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
        const tmpPath = path.join(projectStore.getProjectAssetsDir(input.projectId), tmpName);
        await fs.promises.mkdir(path.dirname(tmpPath), { recursive: true });
        await fs.promises.writeFile(tmpPath, buf);
        sourcePath = tmpPath;
        tempFileToClean = tmpPath;
      }

      try {
        const committed = await projectStore.commitImageFileToSlot({
          projectId: input.projectId,
          targetType: input.targetType,
          entityId: input.entityId,
          slotKey: input.slotKey,
          mode: input.mode,
          outfitId: input.outfitId,
          stateId: input.stateId,
          stationId: input.stationId,
          sourceFilePath: sourcePath,
          width: input.width,
          height: input.height,
          seed: input.seed,
          engineUsed: input.engineUsed,
          styleId: input.styleId,
          promptUsed: input.promptUsed,
          negativeUsed: input.negativeUsed,
          approveAsOfficial: input.approveAsOfficial
        });

        const st = studioBridgeServer.getStatus();
        const fileUrl = projectStore.buildFileUrl(
          input.projectId,
          committed.fileName,
          `http://${st.host}:${st.port}`
        );

        bridgeJobRunner.emitEvent(
          "slot.updated",
          {
            action: input.approveAsOfficial ? "approved" : "committed",
            targetType: input.targetType,
            entityId: input.entityId,
            slotKey: input.slotKey,
            slot: committed.slot,
            variant: committed.variant,
            fileUrl,
            mirrorResult: committed.mirrorResult
          },
          input.projectId
        );

        return {
          slot: committed.slot,
          variant: committed.variant,
          fileUrl,
          mirrorResult: committed.mirrorResult
        };
      } finally {
        if (tempFileToClean) {
          await fs.promises.unlink(tempFileToClean).catch(() => undefined);
        }
      }
    }
  );

  ipcMain.handle("studio:preview-workflow", async (_ev, req: GenerationRequest) => {
    const { map, workflow } = store.loadWorkflowWithMap(req.workflowId);
    await Promise.all([
      comfy.ensureCachedLoras().catch(() => []),
      comfy.ensureCachedDetectors().catch(() => []),
      comfy.ensureCachedUpscalers().catch(() => [])
    ]);
    const payload = comfy.buildWorkflowPayload({ ...req, useRawWorkflow: false }, map, workflow);
    return JSON.stringify(payload, null, 2);
  });

  ipcMain.handle("studio:generate", async (_ev, req: GenerationRequest) => {
    const { map, workflow } = store.loadWorkflowWithMap(req.workflowId);
    const engineType = map.engineType ?? "checkpoint";
    const engineSignature = `${req.workflowId}:${req.metadata?.family ?? engineType}`;

    return bridgeJobRunner.runExclusive(engineSignature, "studio_ui", async () => {
      const isNonSdxlEngine =
        engineType === "unet" || engineType === "zimage" || engineType === "qwen_edit";
      const isQwenEditEngine = engineType === "qwen_edit";
      const uploadedImages = await uploadRefImagesForRequest(req, isNonSdxlEngine, isQwenEditEngine);
      const images = await comfy.generate(
        req,
        map,
        workflow,
        (progressEvent) => {
          mainWindow?.webContents.send("studio:generation-event", progressEvent);
        },
        uploadedImages
      );
      if (images.length > 0) {
        try {
          galleryStore.recordGeneratedImages(req, images);
        } catch (err) {
          console.warn("[Main] Falha ao registrar imagens na Galeria Permanente:", err);
        }
      }
      return images;
    });
  });

  ipcMain.handle("studio:save-entity", async (_ev, category: EntityCategory, entity: { id: string }) => {
    store.saveEntity(category, entity);
    return store.loadLibrary();
  });

  // === V1.3.2: Gerenciamento Completo da Biblioteca do Estúdio Livre ===
  ipcMain.handle("studio:library-delete-entity", async (_ev, category: EntityCategory, id: string) => {
    const res = store.deleteEntity(category, id);
    return { ...res, library: res.ok ? store.loadLibrary() : undefined };
  });

  ipcMain.handle(
    "studio:library-duplicate-entity",
    async (_ev, category: EntityCategory, id: string, newName?: string) => {
      const res = store.duplicateEntity(category, id, newName);
      return { ...res, library: res.ok ? store.loadLibrary() : undefined };
    }
  );

  ipcMain.handle("studio:library-list-face-refs", async () => {
    return store.listFaceRefs();
  });

  ipcMain.handle("studio:library-delete-face-ref", async (_ev, fileName: string) => {
    return store.deleteFaceRef(fileName);
  });

  // === V1.3.2: Projetos — Cenas Dinâmicas, Roupas, Exclusões, Exportação Bidirecional & Faxina ===
  ipcMain.handle(
    "studio:projects-upsert-story-scene",
    async (_ev, projectId: string, input: ProjectSyncStorySceneInput) => {
      const rec = await projectStore.upsertManualStoryScene(projectId, input);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "story_scene", entityId: rec.id, storyScene: rec },
        projectId
      );
      return rec;
    }
  );

  ipcMain.handle(
    "studio:projects-update-story-scene-direction",
    async (_ev, projectId: string, entityId: string, patch: Partial<ProjectStorySceneDirection>) => {
      const rec = await projectStore.updateStorySceneDirection(projectId, entityId, patch);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "story_scene", entityId: rec.id, storyScene: rec },
        projectId
      );
      return rec;
    }
  );

  ipcMain.handle(
    "studio:projects-delete-story-scene",
    async (_ev, projectId: string, storySceneId: string, deleteAssets = false) => {
      const res = await projectStore.deleteStoryScene(projectId, storySceneId, deleteAssets);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "story_scene", entityId: storySceneId, deleted: true },
        projectId
      );
      return res;
    }
  );

  ipcMain.handle(
    "studio:projects-delete-character",
    async (_ev, projectId: string, charId: string, deleteAssets = false) => {
      const res = await projectStore.deleteCharacter(projectId, charId, deleteAssets);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "character", entityId: charId, deleted: true },
        projectId
      );
      return res;
    }
  );

  ipcMain.handle(
    "studio:projects-delete-character-outfit",
    async (_ev, projectId: string, charId: string, outfitId: string) => {
      const rec = await projectStore.deleteCharacterOutfit(projectId, charId, outfitId);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "character", entityId: rec.id, character: rec },
        projectId
      );
      return rec;
    }
  );

  ipcMain.handle(
    "studio:projects-delete-character-state",
    async (_ev, projectId: string, charId: string, stateId: string) => {
      const rec = await projectStore.deleteCharacterState(projectId, charId, stateId);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "character", entityId: rec.id, character: rec },
        projectId
      );
      return rec;
    }
  );

  ipcMain.handle(
    "studio:projects-delete-scene",
    async (_ev, projectId: string, sceneId: string, deleteAssets = false) => {
      const res = await projectStore.deleteScene(projectId, sceneId, deleteAssets);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "scene", entityId: sceneId, deleted: true },
        projectId
      );
      return res;
    }
  );

  ipcMain.handle(
    "studio:projects-delete-scene-station",
    async (_ev, projectId: string, sceneId: string, stationId: string) => {
      const rec = await projectStore.deleteSceneStation(projectId, sceneId, stationId);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "scene", entityId: rec.id, scene: rec },
        projectId
      );
      return rec;
    }
  );

  ipcMain.handle(
    "studio:projects-delete-scene-state",
    async (_ev, projectId: string, sceneId: string, stateId: string) => {
      const rec = await projectStore.deleteSceneState(projectId, sceneId, stateId);
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: "scene", entityId: rec.id, scene: rec },
        projectId
      );
      return rec;
    }
  );

  ipcMain.handle("studio:projects-list-outfits", async (_ev, projectId: string) => {
    return projectStore.listProjectOutfits(projectId);
  });

  ipcMain.handle(
    "studio:projects-upsert-outfit",
    async (
      _ev,
      projectId: string,
      outfit: { id: string; name: string; layer?: string; tags: string[]; description?: string; source?: "app" | "studio" },
      applyToCharacterIds?: string[]
    ) => {
      const rec = await projectStore.upsertProjectOutfit(projectId, outfit, applyToCharacterIds);
      bridgeJobRunner.emitEvent("entity.updated", { targetType: "outfit", entityId: rec.id }, projectId);
      return rec;
    }
  );

  ipcMain.handle("studio:projects-delete-outfit", async (_ev, projectId: string, outfitId: string) => {
    const res = await projectStore.deleteProjectOutfit(projectId, outfitId);
    bridgeJobRunner.emitEvent("entity.updated", { targetType: "outfit", entityId: outfitId, deleted: true }, projectId);
    return res;
  });

  ipcMain.handle(
    "studio:projects-mark-seen",
    async (_ev, projectId: string, filter?: { targetType?: ProjectEntityKind; entityId?: string }) => {
      return projectStore.markProjectEntitiesSeen(projectId, filter);
    }
  );

  ipcMain.handle(
    "studio:projects-export-studio-entity",
    async (
      _ev,
      projectId: string,
      entityType: "character" | "outfit" | "scene",
      studioEntityId: string,
      options?: { targetCharacterIds?: string[]; queueForExternalApp?: boolean; layer?: string }
    ) => {
      const lib = store.loadLibrary();
      const found =
        entityType === "character"
          ? lib.characters.find((c) => c.id === studioEntityId)
          : entityType === "outfit"
            ? lib.outfits.find((o) => o.id === studioEntityId)
            : lib.scenes.find((s) => s.id === studioEntityId);
      if (!found) {
        throw new Error(`Entidade "${studioEntityId}" (${entityType}) não encontrada no Estúdio Livre.`);
      }
      const res = await projectStore.exportStudioEntityToProject(projectId, entityType, found, {
        targetCharacterIds: options?.targetCharacterIds,
        queueForExternalApp: options?.queueForExternalApp,
        layer: options?.layer,
        resolveStudioFaceRefAbsPath: (rel) => store.resolveRefAbsolutePath(rel)
      });
      bridgeJobRunner.emitEvent(
        "entity.updated",
        { targetType: entityType, entityId: studioEntityId, exportedFromStudio: true },
        projectId
      );
      if (res.exportItem) {
        bridgeJobRunner.emitEvent(
          "studio.entity_exported",
          { exportItem: res.exportItem },
          projectId
        );
      }
      return res;
    }
  );

  ipcMain.handle(
    "studio:projects-promote-to-studio",
    async (_ev, projectId: string, entityType: "character" | "outfit" | "scene", entityId: string) => {
      const studioEntity = await projectStore.buildStudioEntityFromProject(projectId, entityType, entityId);
      const category: EntityCategory =
        entityType === "character" ? "characters" : entityType === "outfit" ? "outfits" : "scenes";
      store.saveEntity(category, studioEntity);
      return { ok: true, entity: studioEntity, library: store.loadLibrary() };
    }
  );

  ipcMain.handle(
    "studio:projects-queue-export",
    async (
      _ev,
      projectId: string,
      entityType: ProjectExportEntityType,
      entityId: string,
      action: ProjectExportAction,
      payload: Record<string, unknown>
    ) => {
      const item = await projectStore.queueExportToExternalApp(
        projectId,
        entityType,
        entityId,
        action,
        payload
      );
      bridgeJobRunner.emitEvent("studio.entity_exported", { exportItem: item }, projectId);
      return item;
    }
  );

  ipcMain.handle(
    "studio:projects-list-exports",
    async (_ev, projectId: string, includeAcknowledged = false) => {
      return projectStore.listPendingExports(projectId, includeAcknowledged);
    }
  );

  ipcMain.handle("studio:projects-delete-export", async (_ev, projectId: string, exportId: string) => {
    return projectStore.deleteExportItem(projectId, exportId);
  });

  ipcMain.handle("studio:projects-clear-ack-exports", async (_ev, projectId: string) => {
    return projectStore.clearAcknowledgedExports(projectId);
  });

  // === V1.3.3: Conector Universal de Jogos e Ferramentas (Auto-Detector + comfyui-studio.project.json) ===
  ipcMain.handle("studio:projects-pick-and-detect", async () => {
    const options: Electron.OpenDialogOptions = {
      title: "Selecione a pasta raiz do seu Jogo ou App para conectar",
      properties: ["openDirectory"]
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    return detectExternalProject(result.filePaths[0]);
  });

  ipcMain.handle(
    "studio:projects-connect-detected",
    async (_ev, input: UpsertProjectInput, writeManifestToDisk = true) => {
      const res = await projectStore.upsertProject(input);
      let manifestPath: string | undefined;
      if (writeManifestToDisk && res.project.projectRootDir?.trim()) {
        const written = await writeProjectManifest(res.project.projectRootDir, res.project);
        manifestPath = written.manifestPath;
      }
      bridgeJobRunner.emitEvent(
        "project.registered",
        { project: res.project, created: res.created, manifestPath },
        res.project.id
      );
      return { project: res.project, created: res.created, manifestPath };
    }
  );

  ipcMain.handle("studio:projects-export-manifest", async (_ev, projectId: string) => {
    const project = await projectStore.requireProject(projectId);
    if (!project.projectRootDir?.trim()) {
      throw new Error(
        "Defina a pasta raiz do projeto (projectRootDir) antes de salvar comfyui-studio.project.json."
      );
    }
    return writeProjectManifest(project.projectRootDir, project);
  });

  ipcMain.handle(
    "studio:projects-cleanup-variants",
    async (_ev, projectId: string, keepLatestIfNoOfficial = true) => {
      const res = await projectStore.cleanupNonOfficialVariants(projectId, {
        keepLatestIfNoOfficial
      });
      bridgeJobRunner.emitEvent("entity.updated", { reason: "cleanup", ...res }, projectId);
      return res;
    }
  );

  ipcMain.handle("studio:projects-request-sync", async (_ev, projectId: string) => {
    await projectStore.requireProject(projectId);
    const st = studioBridgeServer.getStatus();
    bridgeJobRunner.emitEvent(
      "bridge.request_sync",
      { projectId, requestedBy: "studio_ui" },
      projectId
    );
    return { ok: true, wsClients: st.wsClients };
  });

  ipcMain.handle("studio:open-runtime-folder", async () => {
    await shell.openPath(store.runtimeDir);
    return true;
  });

  ipcMain.handle(
    "studio:reveal-file-in-explorer",
    async (_ev, imageUrlOrPath: string): Promise<{ ok: boolean; filePath?: string; error?: string }> => {
      try {
        if (!imageUrlOrPath?.trim()) {
          return { ok: false, error: "Caminho ou URL de imagem vazio." };
        }
        const resolved = resolveAllowedStudioFilePath(imageUrlOrPath);
        if (!resolved) {
          return {
            ok: false,
            error: "Arquivo não encontrado dentro de runtime/ ou output/ do ComfyUI."
          };
        }
        shell.showItemInFolder(resolved);
        return { ok: true, filePath: resolved };
      } catch (err: any) {
        return { ok: false, error: err?.message ?? String(err) };
      }
    }
  );

  // === Galeria Pro: Exportação Original ou PNG Limpo (Sem Metadados) ===
  ipcMain.handle(
    "studio:export-image",
    async (_ev, req: ExportImageRequest): Promise<ExportImageResult> => {
      try {
        if (!req?.imageUrl?.trim()) {
          return { saved: false, error: "URL da imagem inválida." };
        }

        const rawName = (req.defaultFilename || "comfyui_studio.png")
          .trim()
          .replace(/[\\/:*?"<>|]/g, "_");
        const baseNoExt = rawName.replace(/\.png$/i, "") || "comfyui_studio";
        const suggestedName = req.stripMetadata ? `${baseNoExt}_clean.png` : `${baseNoExt}.png`;

        const saveOptions: Electron.SaveDialogOptions = {
          title: req.stripMetadata
            ? "Exportar PNG Limpo (Sem Metadados / Sem Prompts)"
            : "Salvar PNG Original (Com Metadados)",
          defaultPath: suggestedName,
          filters: [{ name: "Imagem PNG", extensions: ["png"] }]
        };

        const dialogRes = mainWindow
          ? await dialog.showSaveDialog(mainWindow, saveOptions)
          : await dialog.showSaveDialog(saveOptions);

        if (dialogRes.canceled || !dialogRes.filePath) {
          return { saved: false };
        }

        let rawBuffer: Buffer;
        const localAllowed = resolveAllowedStudioFilePath(req.imageUrl);
        if (localAllowed) {
          rawBuffer = await fs.promises.readFile(localAllowed);
        } else if (req.imageUrl.startsWith("studio-file://")) {
          return { saved: false, error: "Arquivo local inacessível ou fora das pastas permitidas." };
        } else {
          const res = await guard.guardedFetch(req.imageUrl);
          if (!res.ok) {
            return {
              saved: false,
              error: `Falha ao baixar imagem do ComfyUI (HTTP ${res.status}).`
            };
          }
          rawBuffer = Buffer.from(await res.arrayBuffer());
        }
        let finalBuffer: Buffer = rawBuffer;
        let strippedChunks = 0;

        if (req.stripMetadata) {
          const cleaned = stripPngMetadataLossless(rawBuffer);
          finalBuffer = cleaned.buffer;
          strippedChunks = cleaned.strippedChunks;
        }

        await fs.promises.writeFile(dialogRes.filePath, finalBuffer);
        return {
          saved: true,
          filePath: dialogRes.filePath,
          strippedChunks
        };
      } catch (err: any) {
        return {
          saved: false,
          error: err?.message ?? String(err)
        };
      }
    }
  );

  // === Imagens de Referência (runtime/data/refs/) ===
  ipcMain.handle("studio:pick-and-save-ref-image", async (_ev, prefix?: string) => {
    const options: Electron.OpenDialogOptions = {
      title: "Selecione uma imagem de referência (Rosto / Pose / Estrutura)",
      properties: ["openFile"],
      filters: [{ name: "Imagens", extensions: ["png", "jpg", "jpeg", "webp"] }]
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    return store.saveRefImageFromFile(result.filePaths[0], prefix);
  });

  ipcMain.handle("studio:save-ref-image-from-path", async (_ev, filePath: string, prefix?: string) => {
    if (!filePath?.trim()) return null;
    return store.saveRefImageFromFile(filePath, prefix);
  });

  ipcMain.handle("studio:resolve-ref-preview", async (_ev, relativePath: string) => {
    if (!relativePath?.trim()) return null;
    return store.resolveRefPreview(relativePath);
  });

  ipcMain.handle("studio:read-ref-full", async (_ev, relativePath: string) => {
    if (!relativePath?.trim()) return null;
    return store.readRefAsFullDataUrl(relativePath);
  });

  ipcMain.handle(
    "studio:save-image-url-as-ref",
    async (_ev, imageUrl: string, prefix = "gallery_img2img") => {
      if (!imageUrl?.trim()) {
        throw new Error("URL de imagem inválida para salvar como referência.");
      }
      if (imageUrl.startsWith("studio-file://")) {
        const localAllowed = resolveAllowedStudioFilePath(imageUrl);
        if (!localAllowed) {
          throw new Error("Arquivo local inacessível ou fora das pastas permitidas.");
        }
        return store.saveRefImageFromFile(localAllowed, prefix);
      }
      const res = await guard.guardedFetch(imageUrl);
      if (!res.ok) {
        throw new Error(`Falha ao baixar imagem do ComfyUI (HTTP ${res.status}).`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      const contentType = res.headers.get("content-type") || "";
      const ext = contentType.includes("jpeg")
        ? ".jpg"
        : contentType.includes("webp")
          ? ".webp"
          : ".png";
      return store.saveRefImageFromBuffer(buf, ext, prefix);
    }
  );

  ipcMain.handle("studio:get-portrait-catalog", async (_ev, forceRefresh = false) => {
    if (!forceRefresh) {
      const cached = store.loadPortraitCatalog();
      if (cached && Object.keys(cached.fields).length > 0) {
        return cached;
      }
    }
    const fresh = await comfy.fetchPortraitCatalog();
    if (fresh) {
      store.savePortraitCatalog(fresh);
      return fresh;
    }
    return store.loadPortraitCatalog();
  });

  // === Motor de Tags + Co-ocorrência (Baixa RAM) ===
  ipcMain.handle("studio:tags-status", async () => {
    return tagEngine.getStatus();
  });

  const handleImportTags = async (_ev: Electron.IpcMainInvokeEvent, sourceDir?: string) => {
    return tagEngine.importFromDirectory(sourceDir);
  };

  ipcMain.handle("studio:tags-import", handleImportTags);
  ipcMain.handle("studio:import-tag-csvs", handleImportTags);

  ipcMain.handle("studio:tags-pick-dir", async () => {
    const options: Electron.OpenDialogOptions = {
      title: "Selecione a pasta contendo danbooru_tags.csv",
      properties: ["openDirectory"]
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle(
    "studio:tags-search",
    async (_ev, query: string, categoryFilter?: number | null, limit = 25) => {
      return tagEngine.search(query, categoryFilter, limit);
    }
  );

  ipcMain.handle("studio:tags-related", async (_ev, tag: string, limit = 30) => {
    return tagEngine.getRelated(tag, limit);
  });

  // === Buscador de Personagens (Offline + Online Pull-Only) ===
  ipcMain.handle(
    "studio:character-search",
    async (_ev, query: string, mode: CharacterLookupMode = "offline", limit = 20) => {
      return characterLookup.searchCharacters(query, mode, limit);
    }
  );

  ipcMain.handle(
    "studio:character-details",
    async (_ev, charTag: string, mode: CharacterLookupMode = "offline", includeWiki = true) => {
      return characterLookup.getCharacterDetails(charTag, mode, includeWiki);
    }
  );

  // === Leitor de Imagens (V0.3-A — WD14 Tagger) ===
  const pickImageWithDialog = async () => {
    const options: Electron.OpenDialogOptions = {
      title: "Selecione uma imagem para extrair tags",
      properties: ["openFile"],
      filters: [{ name: "Imagens", extensions: ["png", "jpg", "jpeg", "webp"] }]
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;

    const filePath = result.filePaths[0];
    const fileName = path.basename(filePath);
    const ext = path.extname(fileName).toLowerCase();
    const mime =
      ext === ".jpg" || ext === ".jpeg"
        ? "image/jpeg"
        : ext === ".webp"
          ? "image/webp"
          : "image/png";
    const buf = await fs.promises.readFile(filePath);
    return {
      filePath,
      fileName,
      previewDataUrl: `data:${mime};base64,${buf.toString("base64")}`
    };
  };

  ipcMain.handle("studio:pick-image-file", async () => {
    return pickImageWithDialog();
  });

  ipcMain.handle("studio:wd14-info", async () => {
    return comfy.getWd14Info();
  });

  ipcMain.handle("studio:read-image", async (_ev, req: ImageReadRequest = {}) => {
    let resolvedReq: ImageReadRequest = { ...req };
    if (!resolvedReq.filePath && !resolvedReq.imageBase64) {
      const picked = await pickImageWithDialog();
      if (!picked) {
        throw new Error("Nenhuma imagem selecionada.");
      }
      resolvedReq = { ...resolvedReq, filePath: picked.filePath, fileName: picked.fileName };
    }
    return imageReader.readImage(resolvedReq, (progressEvent) => {
      mainWindow?.webContents.send("studio:image-read-progress", progressEvent);
    });
  });

  // === Inspetor & Catálogo Aberto de LoRAs em 2 Níveis (runtime/data/loras_catalog.json) ===
  const handleRescanLoras = async () => {
    let comfyLoras: string[] = [];
    try {
      comfyLoras = await comfy.ensureCachedLoras(true);
    } catch {
      comfyLoras = [];
    }
    return loraInspector.rescanLorasCatalog(comfyLoras, true);
  };

  ipcMain.handle("studio:lora-rescan-catalog", handleRescanLoras);
  ipcMain.handle("studio:lora-scan-local", handleRescanLoras);

  ipcMain.handle("studio:lora-get-catalog", async () => {
    return loraInspector.getCatalogFile();
  });

  ipcMain.handle("studio:lora-lookup-civitai", async (_ev, filename: string) => {
    return loraInspector.lookupLoraOnCivitai(filename);
  });

  ipcMain.handle(
    "studio:lora-update-entry",
    async (_ev, keyOrName: string, patch: LoraCatalogEntryPatch) => {
      return loraInspector.updateEntry(keyOrName, patch);
    }
  );

  ipcMain.handle("studio:lora-toggle-favorite", async (_ev, filename: string) => {
    return loraInspector.toggleFavorite(filename);
  });

  // === Conversor Inteligente PT-BR -> Tags Danbooru & EN (100% Local) ===
  ipcMain.handle("studio:llm-check", async (_ev, endpointOverride?: string) => {
    return promptAssistant.checkLocalLlm(endpointOverride);
  });

  ipcMain.handle("studio:convert-pt-prompt", async (_ev, req: PromptConvertRequest) => {
    return promptAssistant.convertPtPrompt(req);
  });

  // === Tradutores Online Gratuitos (Google Free / Lingva / MyMemory + Fallback Offline) ===
  ipcMain.handle("translator:translate", async (_ev, req: OnlineTranslateRequest) => {
    return translateTextOnline(req, {
      defaultProvider: config.defaultTranslatorProvider ?? "auto_free",
      myMemoryEmail: config.myMemoryEmail,
      offlineTranslate: (text, targetFamily) =>
        promptAssistant.translateOfflineQuick(text, targetFamily ?? "illustrious"),
      lmStudioTranslate: async (text, targetFamily) => {
        const fam = targetFamily ?? "illustrious";
        const isNatural = fam === "zimage" || fam === "qwen_edit" || fam === "anima";
        const converted = await promptAssistant.convertPtPrompt({
          textPt: text,
          targetFamily: fam,
          targetMode: isNatural ? "natural" : "tags",
          preferLlm: true,
          provider: "lm_studio"
        });
        if (converted.engineUsed !== "local_llm") return null;
        return {
          text: isNatural ? converted.naturalEn : converted.danbooru.combined || converted.naturalEn,
          modelName: converted.modelName
        };
      }
    });
  });

  // === Galeria Permanente em Disco (runtime/data/history/gallery_index.json) ===
  ipcMain.handle("studio:gallery-list", async (_ev, filters: GalleryQueryFilters = {}) => {
    return galleryStore.listEntries(filters);
  });

  ipcMain.handle("studio:gallery-toggle-favorite", async (_ev, id: string) => {
    return galleryStore.toggleFavorite(id);
  });

  ipcMain.handle(
    "studio:gallery-delete",
    async (_ev, id: string, deleteFileOnDisk = false) => {
      return galleryStore.deleteEntry(id, deleteFileOnDisk);
    }
  );

  ipcMain.handle("studio:gallery-scan-output", async (_ev, limit = 300) => {
    return galleryStore.scanComfyOutputDir(limit);
  });

  // === Backup & Restauração (.zip) ===
  ipcMain.handle("studio:backup-export", async (_ev, options: BackupExportOptions) => {
    return backupManager.exportBackup(options, mainWindow);
  });

  ipcMain.handle("studio:backup-inspect", async () => {
    return backupManager.inspectBackup(mainWindow);
  });

  ipcMain.handle(
    "studio:backup-restore",
    async (_ev, zipPath: string, mode: "merge" | "replace") => {
      const res = await backupManager.restoreBackup(zipPath, mode);
      if (res.ok && res.config) {
        guard.setPolicy(res.config.offlineMode, res.config.allowedDomains);
        comfy.setBaseUrl(res.config.comfyUrl);
      }
      return res;
    }
  );

  // === Atalho Nativo na Área de Trabalho do Windows ===
  ipcMain.handle("studio:create-desktop-shortcut", async (): Promise<DesktopShortcutResult> => {
    try {
      const desktopDir = app.getPath("desktop");
      let targetExe: string;

      if (app.isPackaged) {
        targetExe = app.getPath("exe");
      } else {
        const candidate = path.join(process.cwd(), "release", "win-unpacked", "ComfyUI Studio.exe");
        if (!fs.existsSync(candidate)) {
          return {
            ok: false,
            error:
              "Executável portátil ainda não gerado em release/win-unpacked/ComfyUI Studio.exe. Rode 'npm run dist:portable' primeiro."
          };
        }
        targetExe = candidate;
      }

      const shortcutPath = path.join(desktopDir, "ComfyUI Studio.lnk");
      const ok = shell.writeShortcutLink(shortcutPath, "create", {
        target: targetExe,
        cwd: path.dirname(targetExe),
        description: "ComfyUI Studio — Estúdio Aberto de Criação de Imagens",
        icon: targetExe,
        iconIndex: 0
      });

      if (!ok) {
        return {
          ok: false,
          error: "Windows recusou a criação do atalho (.lnk) na Área de Trabalho."
        };
      }

      return {
        ok: true,
        shortcutPath,
        targetPath: targetExe
      };
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message ?? String(err)
      };
    }
  });

  Menu.setApplicationMenu(buildAppMenu(normalizeAppLanguage(config.uiLanguage)));
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
}

app.on("before-quit", (event) => {
  if (studioBridgeServer && !isBridgeClosing) {
    isBridgeClosing = true;
    event.preventDefault();
    void studioBridgeServer
      .stop()
      .catch(() => undefined)
      .finally(() => {
        app.quit();
      });
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
