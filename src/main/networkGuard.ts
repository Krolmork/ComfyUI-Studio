import { net, Session } from "electron";
import { NetworkLogEntry } from "../shared/types";

const LOCAL_PROTOCOLS = new Set([
  "file:",
  "studio-file:",
  "data:",
  "blob:",
  "devtools:",
  "chrome:",
  "chrome-extension:"
]);
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

export class NetworkGuard {
  private offlineMode = true;
  private allowedDomains: string[] = [];
  private logs: NetworkLogEntry[] = [];
  private readonly maxLogs = 200;

  constructor(offlineMode: boolean, allowedDomains: string[]) {
    this.offlineMode = offlineMode;
    this.allowedDomains = allowedDomains.map((d) => d.toLowerCase().trim()).filter(Boolean);
  }

  public setPolicy(offlineMode: boolean, allowedDomains: string[]): void {
    this.offlineMode = offlineMode;
    this.allowedDomains = allowedDomains.map((d) => d.toLowerCase().trim()).filter(Boolean);
  }

  public isOfflineMode(): boolean {
    return this.offlineMode;
  }

  public getLogs(): NetworkLogEntry[] {
    return [...this.logs];
  }

  private pushLog(entry: NetworkLogEntry): void {
    this.logs.unshift(entry);
    if (this.logs.length > this.maxLogs) {
      this.logs.length = this.maxLogs;
    }
  }

  public evaluateUrl(rawUrl: string, source: "renderer" | "main"): { allowed: boolean; reason: string } {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return { allowed: false, reason: "URL inválida" };
    }

    if (LOCAL_PROTOCOLS.has(parsed.protocol)) {
      return { allowed: true, reason: "Recurso local interno" };
    }

    const host = parsed.hostname.toLowerCase();
    if (LOOPBACK_HOSTS.has(host)) {
      return { allowed: true, reason: "Loopback local (ComfyUI / Dev)" };
    }

    if (this.offlineMode) {
      this.pushLog({
        timestamp: new Date().toLocaleTimeString("pt-BR"),
        url: rawUrl,
        host,
        status: "blocked",
        reason: "Bloqueado: Modo Offline Total (Air-Gap)",
        source
      });
      return { allowed: false, reason: "Modo Offline Total (Air-Gap)" };
    }

    const isWhitelisted = this.allowedDomains.some(
      (domain) => host === domain || host.endsWith("." + domain)
    );

    if (isWhitelisted) {
      this.pushLog({
        timestamp: new Date().toLocaleTimeString("pt-BR"),
        url: rawUrl,
        host,
        status: "allowed",
        reason: "Domínio aprovado na Whitelist",
        source
      });
      return { allowed: true, reason: "Whitelist" };
    }

    this.pushLog({
      timestamp: new Date().toLocaleTimeString("pt-BR"),
      url: rawUrl,
      host,
      status: "blocked",
      reason: "Bloqueado: Domínio fora da Whitelist",
      source
    });
    return { allowed: false, reason: "Fora da Whitelist" };
  }

  public installOnSession(ses: Session): void {
    ses.webRequest.onBeforeRequest((details, callback) => {
      const verdict = this.evaluateUrl(details.url, "renderer");
      callback({ cancel: !verdict.allowed });
    });
  }

  public async guardedFetch(url: string, init?: RequestInit): Promise<Response> {
    const verdict = this.evaluateUrl(url, "main");
    if (!verdict.allowed) {
      throw new Error(`Acesso de rede bloqueado pelo Firewall (${verdict.reason}): ${url}`);
    }

    let isLoopback = false;
    try {
      const parsed = new URL(url);
      isLoopback = LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
    } catch {
      isLoopback = false;
    }

    if (isLoopback) {
      return globalThis.fetch(url, init);
    }

    // Domínios externos usam a pilha Chromium do Electron (evita bloqueios Cloudflare HTTP 403 do undici)
    return net.fetch(url, init as Parameters<typeof net.fetch>[1]);
  }
}