export function buildProjectFileUrl(
  bridgePort: number,
  projectId: string,
  fileName: string,
  cacheKey?: string | number
): string {
  const safePort = Number.isInteger(bridgePort) && bridgePort > 0 ? bridgePort : 18189;
  const base = `http://127.0.0.1:${safePort}/api/v1/projects/${encodeURIComponent(
    projectId
  )}/files/${encodeURIComponent(fileName)}`;
  if (cacheKey === undefined || cacheKey === null || cacheKey === "") {
    return base;
  }
  return `${base}?t=${encodeURIComponent(String(cacheKey))}`;
}

export function buildProjectFaceRefUrl(
  bridgePort: number,
  projectId: string,
  faceRefImage?: string,
  cacheKey?: string | number
): string | null {
  const clean = (faceRefImage ?? "").trim().replace(/\\/g, "/");
  if (!clean) return null;

  // Formato padrão salvo pelo pickProjectFaceRef: projects/<projectId>/assets/<fileName>
  const match = clean.match(/^projects\/([^/]+)\/assets\/([^/]+)$/i);
  if (match) {
    return buildProjectFileUrl(bridgePort, match[1], match[2], cacheKey);
  }

  // Se vier apenas o nome do arquivo dentro de assets/ do projeto atual
  if (!clean.includes("/") && /\.(png|jpe?g|webp)$/i.test(clean)) {
    return buildProjectFileUrl(bridgePort, projectId, clean, cacheKey);
  }

  return null;
}

export function getShortFileName(filePath?: string): string {
  if (!filePath) return "";
  const parts = filePath.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || filePath;
}
