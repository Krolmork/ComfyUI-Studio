import AdmZip from "adm-zip";
import { app, BrowserWindow, dialog } from "electron";
import * as fs from "fs";
import * as path from "path";
import {
  BackupExportOptions,
  BackupExportResult,
  BackupInspectCounts,
  BackupInspectResult,
  BackupRestoreResult
} from "../shared/types";
import { FileStore } from "./fileStore";

const HEAVY_TAG_CSVS = new Set([
  "danbooru_tags.csv",
  "danbooru_tags_cooccurrence.csv"
]);

const REPLACEABLE_SUBDIRS = [
  "workflows",
  path.join("data", "styles"),
  path.join("data", "characters"),
  path.join("data", "outfits"),
  path.join("data", "scenes"),
  path.join("data", "refs")
];

function classifyRelPath(relUnix: string): keyof BackupInspectCounts {
  const norm = relUnix.replace(/^\/+/, "");
  if (norm.startsWith("data/characters/")) return "characters";
  if (norm.startsWith("data/outfits/")) return "outfits";
  if (norm.startsWith("data/scenes/")) return "scenes";
  if (norm.startsWith("data/styles/")) return "styles";
  if (norm.startsWith("workflows/")) return "workflows";
  if (norm.startsWith("data/refs/")) return "refs";
  if (norm.startsWith("data/history/")) return "history";
  return "other";
}

function emptyCounts(): BackupInspectCounts {
  return {
    characters: 0,
    outfits: 0,
    scenes: 0,
    styles: 0,
    workflows: 0,
    refs: 0,
    history: 0,
    other: 0
  };
}

export class BackupManager {
  private readonly store: FileStore;

  constructor(store: FileStore) {
    this.store = store;
  }

  private buildZipFromRuntime(options: BackupExportOptions): {
    zip: AdmZip;
    counts: BackupInspectCounts;
    fileCount: number;
  } {
    const zip = new AdmZip();
    const counts = emptyCounts();
    let fileCount = 0;
    const runtimeRoot = this.store.runtimeDir;

    const addFileIfExists = (relPath: string) => {
      const abs = path.join(runtimeRoot, relPath);
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return;
      const unixRel = relPath.replace(/\\/g, "/");
      const zipDir = path.posix.dirname(unixRel);
      zip.addLocalFile(abs, zipDir === "." ? "" : zipDir);
      counts[classifyRelPath(unixRel)] += 1;
      fileCount += 1;
    };

    const addFolderRecursive = (relDir: string, filterFn?: (fileName: string) => boolean) => {
      const absDir = path.join(runtimeRoot, relDir);
      if (!fs.existsSync(absDir)) return;
      const walk = (currAbs: string, currRel: string) => {
        let entries: fs.Dirent[];
        try {
          entries = fs.readdirSync(currAbs, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          const nextAbs = path.join(currAbs, entry.name);
          const nextRel = path.join(currRel, entry.name);
          if (entry.isDirectory()) {
            walk(nextAbs, nextRel);
          } else if (entry.isFile()) {
            if (filterFn && !filterFn(entry.name)) continue;
            addFileIfExists(nextRel);
          }
        }
      };
      walk(absDir, relDir);
    };

    addFileIfExists("config.json");
    addFolderRecursive("workflows");
    addFolderRecursive(path.join("data", "styles"));
    addFolderRecursive(path.join("data", "characters"));
    addFolderRecursive(path.join("data", "outfits"));
    addFolderRecursive(path.join("data", "scenes"));
    addFolderRecursive(path.join("data", "refs"));
    addFolderRecursive(path.join("data", "dictionary"), (name) => {
      if (!options.includeTagCsvs && HEAVY_TAG_CSVS.has(name.toLowerCase())) {
        return false;
      }
      return true;
    });
    addFileIfExists(path.join("data", "detectors_catalog.json"));
    addFileIfExists(path.join("data", "upscalers_catalog.json"));
    addFileIfExists(path.join("data", "rmbg_catalog.json"));
    addFileIfExists(path.join("data", "sams_catalog.json"));
    addFileIfExists(path.join("data", "embeddings_catalog.json"));
    addFileIfExists(path.join("data", "luts_catalog.json"));
    addFileIfExists(path.join("data", "controlnet_catalog.json"));
    addFileIfExists(path.join("data", "model_patches_catalog.json"));
    addFileIfExists(path.join("data", "ipadapter_catalog.json"));
    addFileIfExists(path.join("data", "cache", "lora_catalog.json"));

    if (options.includeHistory) {
      addFileIfExists(path.join("data", "history", "gallery_index.json"));
    }

    const manifest = {
      appName: "ComfyUI Studio",
      appVersion: app.getVersion(),
      createdAt: new Date().toISOString(),
      includeTagCsvs: options.includeTagCsvs,
      includeHistory: options.includeHistory,
      fileCount,
      counts
    };
    zip.addFile(
      "backup_manifest.json",
      Buffer.from(JSON.stringify(manifest, null, 2), "utf-8")
    );

    return { zip, counts, fileCount };
  }

  public async exportBackup(
    options: BackupExportOptions,
    parentWindow?: BrowserWindow | null
  ): Promise<BackupExportResult> {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const dialogOpts: Electron.SaveDialogOptions = {
        title: "Exportar Backup das Fichas e Configurações (.zip)",
        defaultPath: `ComfyUI_Studio_Backup_${today}.zip`,
        filters: [{ name: "Arquivo ZIP", extensions: ["zip"] }]
      };

      const res = parentWindow
        ? await dialog.showSaveDialog(parentWindow, dialogOpts)
        : await dialog.showSaveDialog(dialogOpts);

      if (res.canceled || !res.filePath) {
        return { saved: false };
      }

      const { zip, fileCount } = this.buildZipFromRuntime(options);
      zip.writeZip(res.filePath);

      return {
        saved: true,
        filePath: res.filePath,
        fileCount
      };
    } catch (err: any) {
      return {
        saved: false,
        error: err?.message ?? String(err)
      };
    }
  }

  public async inspectBackup(
    parentWindow?: BrowserWindow | null
  ): Promise<BackupInspectResult> {
    try {
      const dialogOpts: Electron.OpenDialogOptions = {
        title: "Selecionar Arquivo de Backup (.zip) do ComfyUI Studio",
        properties: ["openFile"],
        filters: [{ name: "Arquivo ZIP", extensions: ["zip"] }]
      };

      const res = parentWindow
        ? await dialog.showOpenDialog(parentWindow, dialogOpts)
        : await dialog.showOpenDialog(dialogOpts);

      if (res.canceled || res.filePaths.length === 0) {
        return { canceled: true };
      }

      const zipPath = res.filePaths[0];
      const zip = new AdmZip(zipPath);
      const entries = zip.getEntries();

      let createdAt: string | undefined;
      let appVersion: string | undefined;
      const counts = emptyCounts();

      for (const entry of entries) {
        if (entry.isDirectory) continue;
        const name = entry.entryName.replace(/\\/g, "/");
        if (name === "backup_manifest.json") {
          try {
            const parsed = JSON.parse(entry.getData().toString("utf-8"));
            createdAt = parsed?.createdAt;
            appVersion = parsed?.appVersion;
          } catch {
            // Ignora manifesto inválido
          }
          continue;
        }
        counts[classifyRelPath(name)] += 1;
      }

      return {
        canceled: false,
        zipPath,
        createdAt,
        appVersion,
        counts
      };
    } catch (err: any) {
      return {
        canceled: false,
        error: err?.message ?? String(err)
      };
    }
  }

  public async restoreBackup(
    zipPath: string,
    mode: "merge" | "replace"
  ): Promise<BackupRestoreResult> {
    try {
      if (!zipPath || !fs.existsSync(zipPath)) {
        return { ok: false, error: "Arquivo de backup .zip não encontrado." };
      }

      const runtimeRoot = path.resolve(this.store.runtimeDir);
      const backupsDir = path.join(runtimeRoot, "data", "backups");
      if (!fs.existsSync(backupsDir)) {
        fs.mkdirSync(backupsDir, { recursive: true });
      }

      // 1. Snapshot automático de segurança antes de qualquer restauração
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const safetyBackupPath = path.join(backupsDir, `pre_restore_${stamp}.zip`);
      const safety = this.buildZipFromRuntime({ includeTagCsvs: false, includeHistory: true });
      safety.zip.writeZip(safetyBackupPath);

      // 2. Abre e valida TODAS as entradas contra Zip Slip antes de gravar qualquer arquivo
      const zip = new AdmZip(zipPath);
      const entries = zip.getEntries();
      const validatedEntries: Array<{ entry: AdmZip.IZipEntry; destPath: string; relUnix: string }> = [];

      for (const entry of entries) {
        if (entry.isDirectory) continue;
        const relUnix = entry.entryName.replace(/\\/g, "/").replace(/^\/+/, "");
        if (!relUnix || relUnix === "backup_manifest.json") continue;
        if (relUnix.includes("..") || path.isAbsolute(relUnix)) {
          throw new Error(`Entrada insegura detectada no ZIP (Zip Slip bloqueado): ${relUnix}`);
        }
        const destPath = path.resolve(runtimeRoot, relUnix);
        if (
          destPath.toLowerCase() !== runtimeRoot.toLowerCase() &&
          !destPath.toLowerCase().startsWith((runtimeRoot + path.sep).toLowerCase())
        ) {
          throw new Error(`Caminho fora de runtime/ bloqueado: ${relUnix}`);
        }
        validatedEntries.push({ entry, destPath, relUnix });
      }

      // 3. No modo replace, limpa as pastas de dados presentes no backup
      if (mode === "replace") {
        for (const relSub of REPLACEABLE_SUBDIRS) {
          const unixPrefix = relSub.replace(/\\/g, "/") + "/";
          const hasInZip = validatedEntries.some((v) => v.relUnix.startsWith(unixPrefix));
          if (!hasInZip) continue;
          const targetDir = path.join(runtimeRoot, relSub);
          if (fs.existsSync(targetDir)) {
            fs.rmSync(targetDir, { recursive: true, force: true });
          }
          fs.mkdirSync(targetDir, { recursive: true });
        }
      }

      // 4. Extrai os arquivos validados
      let restoredFiles = 0;
      for (const { entry, destPath } of validatedEntries) {
        const parentDir = path.dirname(destPath);
        if (!fs.existsSync(parentDir)) {
          fs.mkdirSync(parentDir, { recursive: true });
        }
        fs.writeFileSync(destPath, entry.getData());
        restoredFiles += 1;
      }

      return {
        ok: true,
        safetyBackupPath,
        restoredFiles,
        library: this.store.loadLibrary(),
        config: this.store.loadConfig()
      };
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message ?? String(err)
      };
    }
  }
}
