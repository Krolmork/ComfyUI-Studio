import * as crypto from "crypto";
import * as fs from "fs";
import * as fsp from "fs/promises";
import * as path from "path";
import {
  ConnectedProjectConfig,
  DARK_AGES_DEFAULT_OUTFIT_CATEGORIES,
  DetectedExternalProject,
  ProjectAppType,
  ProjectConnectionMode,
  ProjectNamingConfig,
  ProjectPathsConfig,
  ProjectTaxonomyConfig,
  sanitizeProjectSlug
} from "../shared/projectTypes";

export const STUDIO_PROJECT_MANIFEST_FILENAME = "comfyui-studio.project.json";

export interface StudioProjectManifestFile {
  schemaVersion: "1.3.3";
  id: string;
  name: string;
  appType: ProjectAppType;
  connectionMode: ProjectConnectionMode;
  paths: ProjectPathsConfig;
  taxonomy: ProjectTaxonomyConfig;
  naming: ProjectNamingConfig;
  updatedAt: string;
}

function toPortablePath(projectRootDir: string, maybePath?: string): string | undefined {
  const clean = (maybePath ?? "").trim();
  if (!clean) return undefined;
  const rootAbs = path.resolve(projectRootDir);
  const abs = path.isAbsolute(clean) ? path.resolve(clean) : path.resolve(rootAbs, clean);
  const rootLower = rootAbs.toLowerCase();
  const absLower = abs.toLowerCase();
  if (absLower === rootLower) return ".";
  if (absLower.startsWith(rootLower + path.sep)) {
    return path.relative(rootAbs, abs).replace(/\\/g, "/");
  }
  return clean;
}

function resolveInsideRoot(projectRootDir: string, maybeRel?: string): string | undefined {
  const clean = (maybeRel ?? "").trim();
  if (!clean) return undefined;
  const rootAbs = path.resolve(projectRootDir);
  const resolved = path.isAbsolute(clean) ? path.resolve(clean) : path.resolve(rootAbs, clean);
  if (
    resolved.toLowerCase() !== rootAbs.toLowerCase() &&
    !resolved.toLowerCase().startsWith(rootAbs.toLowerCase() + path.sep)
  ) {
    return undefined;
  }
  return resolved;
}

export async function readProjectManifest(
  folderPath: string
): Promise<StudioProjectManifestFile | null> {
  const rootAbs = path.resolve(folderPath);
  const manifestPath = path.join(rootAbs, STUDIO_PROJECT_MANIFEST_FILENAME);
  try {
    const raw = await fsp.readFile(manifestPath, "utf-8");
    const parsed = JSON.parse(raw) as StudioProjectManifestFile;
    if (!parsed || typeof parsed !== "object" || !parsed.id) return null;
    return parsed;
  } catch (err: any) {
    if (err?.code === "ENOENT") return null;
    throw err;
  }
}

export async function writeProjectManifest(
  folderPath: string,
  config: Pick<
    ConnectedProjectConfig,
    "id" | "name" | "appType" | "connectionMode" | "paths" | "mirrorDir" | "taxonomy" | "naming"
  >
): Promise<{ manifestPath: string; manifest: StudioProjectManifestFile }> {
  const rootAbs = path.resolve(folderPath);
  await fsp.mkdir(rootAbs, { recursive: true });
  const manifestPath = path.join(rootAbs, STUDIO_PROJECT_MANIFEST_FILENAME);

  const portablePaths: ProjectPathsConfig = {
    mirrorDir: toPortablePath(rootAbs, config.paths?.mirrorDir || config.mirrorDir),
    spritesDir: toPortablePath(rootAbs, config.paths?.spritesDir),
    sceneryDir: toPortablePath(rootAbs, config.paths?.sceneryDir),
    outfitsFile: toPortablePath(rootAbs, config.paths?.outfitsFile),
    charactersDir: toPortablePath(rootAbs, config.paths?.charactersDir),
    roomsFile: toPortablePath(rootAbs, config.paths?.roomsFile)
  };

  const manifest: StudioProjectManifestFile = {
    schemaVersion: "1.3.3",
    id: sanitizeProjectSlug(config.id, "project"),
    name: (config.name || config.id).trim(),
    appType: config.appType || "custom",
    connectionMode: config.connectionMode || "folder_sync",
    paths: portablePaths,
    taxonomy: config.taxonomy ?? {
      outfitCategories:
        config.appType === "dark_ages_chronicle"
          ? DARK_AGES_DEFAULT_OUTFIT_CATEGORIES
          : [
              { id: "casual", label: "Casual", color: "#3b82f6" },
              { id: "formal", label: "Formal", color: "#a855f7" },
              { id: "especial", label: "Especial", color: "#f59e0b" }
            ]
    },
    naming: {
      spritePattern: config.naming?.spritePattern || "{entityId}_{outfitId}_{stateId}.{ext}",
      sceneryPattern: config.naming?.sceneryPattern || "{entityId}_{stationId}_{stateId}.{ext}"
    },
    updatedAt: new Date().toISOString()
  };

  const tmpPath = `${manifestPath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fsp.writeFile(tmpPath, JSON.stringify(manifest, null, 2), "utf-8");
  await fsp.rename(tmpPath, manifestPath);
  return { manifestPath, manifest };
}

export async function detectExternalProject(folderPath: string): Promise<DetectedExternalProject> {
  const rootAbs = path.resolve(folderPath);
  const folderName = path.basename(rootAbs) || "projeto";
  const slug = sanitizeProjectSlug(folderName, "projeto");
  const exists = (...parts: string[]) => fs.existsSync(path.join(rootAbs, ...parts));

  // 1. Manifesto existente comfyui-studio.project.json
  const existingManifest = await readProjectManifest(rootAbs);
  if (existingManifest) {
    const mirrorAbs = resolveInsideRoot(rootAbs, existingManifest.paths?.mirrorDir);
    return {
      detectedSource: "manifest",
      engineLabel: `Manifesto (${existingManifest.appType})`,
      id: existingManifest.id,
      name: existingManifest.name || folderName,
      appType: existingManifest.appType || "custom",
      connectionMode: existingManifest.connectionMode || "folder_sync",
      projectRootDir: rootAbs,
      mirrorDir: mirrorAbs,
      paths: {
        projectRootDir: rootAbs,
        ...(existingManifest.paths ?? {})
      },
      taxonomy: existingManifest.taxonomy ?? {
        outfitCategories: DARK_AGES_DEFAULT_OUTFIT_CATEGORIES
      },
      naming: existingManifest.naming ?? {
        spritePattern: "{entityId}_{outfitId}_{stateId}.{ext}",
        sceneryPattern: "{entityId}_{stationId}_{stateId}.{ext}"
      },
      manifestExists: true
    };
  }

  // 2. Dark Ages Chronicle
  if (exists("content", "v20_dark_ages") || exists("server", "studioClient.ts")) {
    return {
      detectedSource: "auto_detector",
      engineLabel: "Dark Ages Chronicle",
      id: sanitizeProjectSlug(folderName, "dark_ages_chronicle"),
      name: folderName === "DarkAgesChronicle" ? "Dark Ages Chronicle" : folderName,
      appType: "dark_ages_chronicle",
      connectionMode: "api_bridge",
      projectRootDir: rootAbs,
      mirrorDir: path.join(rootAbs, "assets", "studio_mirror"),
      paths: {
        projectRootDir: rootAbs,
        mirrorDir: "assets/studio_mirror",
        spritesDir: "assets/characters",
        sceneryDir: "assets/rooms",
        outfitsFile: "content/v20_dark_ages/outfits.json"
      },
      taxonomy: {
        outfitCategories: DARK_AGES_DEFAULT_OUTFIT_CATEGORIES
      },
      naming: {
        spritePattern: "{entityId}_{outfitId}_{stateId}.{ext}",
        sceneryPattern: "{entityId}_{stationId}_{stateId}.{ext}"
      },
      manifestExists: false
    };
  }

  // 3. Ren'Py
  if (
    exists("game", "script.rpy") ||
    exists("game", "options.rpy") ||
    (exists("game") && exists("renpy"))
  ) {
    return {
      detectedSource: "auto_detector",
      engineLabel: "Ren'Py Visual Novel",
      id: slug,
      name: folderName,
      appType: "renpy",
      connectionMode: "folder_sync",
      projectRootDir: rootAbs,
      paths: {
        projectRootDir: rootAbs,
        spritesDir: "game/images/sprites",
        sceneryDir: "game/images/bg"
      },
      taxonomy: {
        outfitCategories: [
          { id: "casual", label: "Casual", color: "#3b82f6" },
          { id: "formal", label: "Formal", color: "#a855f7" },
          { id: "especial", label: "Especial", color: "#f59e0b" }
        ]
      },
      naming: {
        spritePattern: "{entityId}_{outfitId}_{stateId}.{ext}",
        sceneryPattern: "{entityId}_{stationId}_{stateId}.{ext}"
      },
      manifestExists: false
    };
  }

  // 4. RPG Maker MZ / MV
  if (
    exists("game.rmmzproject") ||
    exists("Game.rpgproject") ||
    (exists("data", "Actors.json") && exists("img"))
  ) {
    return {
      detectedSource: "auto_detector",
      engineLabel: "RPG Maker MZ / MV",
      id: slug,
      name: folderName,
      appType: "rpgmaker",
      connectionMode: "folder_sync",
      projectRootDir: rootAbs,
      paths: {
        projectRootDir: rootAbs,
        spritesDir: "img/pictures",
        sceneryDir: "img/battlebacks1"
      },
      taxonomy: {
        outfitCategories: [
          { id: "casual", label: "Casual", color: "#3b82f6" },
          { id: "combate", label: "Combate", color: "#ef4444" },
          { id: "especial", label: "Especial", color: "#f59e0b" }
        ]
      },
      naming: {
        spritePattern: "{entityId}_{outfitId}_{stateId}.{ext}",
        sceneryPattern: "{entityId}_{stationId}_{stateId}.{ext}"
      },
      manifestExists: false
    };
  }

  // 5. Godot
  if (exists("project.godot")) {
    return {
      detectedSource: "auto_detector",
      engineLabel: "Godot Engine",
      id: slug,
      name: folderName,
      appType: "godot",
      connectionMode: "folder_sync",
      projectRootDir: rootAbs,
      paths: {
        projectRootDir: rootAbs,
        spritesDir: "assets/sprites",
        sceneryDir: "assets/backgrounds"
      },
      taxonomy: {
        outfitCategories: [
          { id: "casual", label: "Casual", color: "#3b82f6" },
          { id: "formal", label: "Formal", color: "#a855f7" },
          { id: "especial", label: "Especial", color: "#f59e0b" }
        ]
      },
      naming: {
        spritePattern: "{entityId}_{outfitId}_{stateId}.{ext}",
        sceneryPattern: "{entityId}_{stationId}_{stateId}.{ext}"
      },
      manifestExists: false
    };
  }

  // 6. Unity
  if (exists("Assets") && exists("ProjectSettings")) {
    return {
      detectedSource: "auto_detector",
      engineLabel: "Unity Engine",
      id: slug,
      name: folderName,
      appType: "unity",
      connectionMode: "folder_sync",
      projectRootDir: rootAbs,
      paths: {
        projectRootDir: rootAbs,
        spritesDir: "Assets/Art/Sprites",
        sceneryDir: "Assets/Art/Backgrounds"
      },
      taxonomy: {
        outfitCategories: [
          { id: "casual", label: "Casual", color: "#3b82f6" },
          { id: "formal", label: "Formal", color: "#a855f7" },
          { id: "especial", label: "Especial", color: "#f59e0b" }
        ]
      },
      naming: {
        spritePattern: "{entityId}_{outfitId}_{stateId}.{ext}",
        sceneryPattern: "{entityId}_{stationId}_{stateId}.{ext}"
      },
      manifestExists: false
    };
  }

  // 7. Genérico / Custom
  return {
    detectedSource: "auto_detector",
    engineLabel: "Projeto Custom / Ferramenta Genérica",
    id: slug,
    name: folderName,
    appType: "custom",
    connectionMode: "folder_sync",
    projectRootDir: rootAbs,
    paths: {
      projectRootDir: rootAbs,
      spritesDir: "assets/sprites",
      sceneryDir: "assets/backgrounds"
    },
    taxonomy: {
      outfitCategories: [
        { id: "casual", label: "Casual", color: "#3b82f6" },
        { id: "formal", label: "Formal", color: "#a855f7" },
        { id: "especial", label: "Especial", color: "#f59e0b" }
      ]
    },
    naming: {
      spritePattern: "{entityId}_{outfitId}_{stateId}.{ext}",
      sceneryPattern: "{entityId}_{stationId}_{stateId}.{ext}"
    },
    manifestExists: false
  };
}
