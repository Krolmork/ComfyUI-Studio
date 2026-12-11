import * as crypto from "crypto";
import * as fs from "fs";
import * as fsp from "fs/promises";
import * as http from "http";
import * as path from "path";
import { WebSocket, WebSocketServer } from "ws";
import {
  BridgeApiConfig,
  BridgeStatus,
  BridgeWsEvent,
  DEFAULT_BRIDGE_API_CONFIG,
  ProjectExportAckDetails,
  ProjectResolveRequest,
  ProjectSlotApproveInput,
  ProjectSlotRejectInput,
  ProjectSyncPayload,
  UpsertProjectInput
} from "../shared/projectTypes";
import { BridgeJobRunner } from "./bridgeJobRunner";
import { ProjectStore, ProjectStoreError } from "./projectStore";

const MAX_JSON_BODY_BYTES = 2 * 1024 * 1024; // 2 MB
const LOCAL_ORIGIN_REGEX = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

interface TrackedWsClient {
  socket: WebSocket;
  projectIdFilter: string | null;
  alive: boolean;
}

export interface BridgeHealthComfySummary {
  connected: boolean;
  comfyVersion?: string;
  vramFreeGb?: number;
  vramTotalGb?: number;
  ramFreeGb?: number;
}

export interface StudioBridgeServerDeps {
  appVersion: string;
  projectStore: ProjectStore;
  jobRunner: BridgeJobRunner;
  getComfyHealth?: () => Promise<BridgeHealthComfySummary>;
  onStatusChange?: (status: BridgeStatus) => void;
}

function safeTokenEquals(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getContentTypeForImage(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".webp") return "image/webp";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  return "image/png";
}

function isAllowedCorsOrigin(origin?: string): boolean {
  if (!origin) return false;
  if (origin === "null" || origin.startsWith("file://")) return true;
  return LOCAL_ORIGIN_REGEX.test(origin);
}

export class StudioBridgeServer {
  private readonly appVersion: string;
  private readonly projectStore: ProjectStore;
  private readonly jobRunner: BridgeJobRunner;
  private readonly getComfyHealth?: () => Promise<BridgeHealthComfySummary>;
  private readonly onStatusChange?: (status: BridgeStatus) => void;

  private config: BridgeApiConfig = { ...DEFAULT_BRIDGE_API_CONFIG };
  private httpServer: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private readonly wsClients = new Set<TrackedWsClient>();
  private pingTimer: NodeJS.Timeout | null = null;
  private unsubscribeEvents: (() => void) | null = null;
  private running = false;
  private lastError: string | undefined;

  constructor(deps: StudioBridgeServerDeps) {
    this.appVersion = deps.appVersion;
    this.projectStore = deps.projectStore;
    this.jobRunner = deps.jobRunner;
    this.getComfyHealth = deps.getComfyHealth;
    this.onStatusChange = deps.onStatusChange;

    this.unsubscribeEvents = this.jobRunner.subscribe((event) => {
      this.broadcastWsEvent(event);
    });
  }

  public getStatus(): BridgeStatus {
    const metrics = this.jobRunner.getQueueMetrics();
    return {
      enabled: this.config.enabled,
      running: this.running,
      host: "127.0.0.1",
      port: this.config.port,
      authRequired: Boolean(this.config.authToken && this.config.authToken.trim()),
      wsClients: this.wsClients.size,
      activeJobId: metrics.activeJobId,
      queuedCount: metrics.queuedCount,
      totalJobsRecorded: metrics.totalJobsRecorded,
      lastError: this.lastError
    };
  }

  private notifyStatusChange(): void {
    const st = this.getStatus();
    if (this.onStatusChange) {
      try {
        this.onStatusChange(st);
      } catch {
        // ignora erro no callback
      }
    }
  }

  public async start(config?: Partial<BridgeApiConfig>): Promise<BridgeStatus> {
    if (config) {
      const rawPort = Number(config.port);
      this.config = {
        enabled: config.enabled ?? DEFAULT_BRIDGE_API_CONFIG.enabled,
        host: "127.0.0.1",
        port:
          Number.isInteger(rawPort) && rawPort >= 1024 && rawPort <= 65535
            ? rawPort
            : DEFAULT_BRIDGE_API_CONFIG.port,
        authToken: typeof config.authToken === "string" ? config.authToken : "",
        autoStart: config.autoStart ?? DEFAULT_BRIDGE_API_CONFIG.autoStart
      };
    }

    if (this.running) {
      return this.getStatus();
    }

    if (!this.config.enabled) {
      this.lastError = undefined;
      this.notifyStatusChange();
      return this.getStatus();
    }

    const server = http.createServer((req, res) => {
      void this.handleHttpRequest(req, res);
    });
    const wss = new WebSocketServer({ noServer: true });

    server.on("upgrade", (req, socket, head) => {
      this.handleWsUpgrade(req, socket, head, wss);
    });

    const started = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      const onError = (err: NodeJS.ErrnoException) => {
        server.removeListener("listening", onListening);
        const msg =
          err.code === "EADDRINUSE"
            ? `Porta 127.0.0.1:${this.config.port} já está em uso por outro processo.`
            : err.message || String(err);
        resolve({ ok: false, error: msg });
      };

      const onListening = () => {
        server.removeListener("error", onError);
        resolve({ ok: true });
      };

      server.once("error", onError);
      server.once("listening", onListening);
      // Bind ESTRITO em 127.0.0.1 (nunca 0.0.0.0) — 100% compatível com Air-Gap
      server.listen(this.config.port, "127.0.0.1");
    });

    if (!started.ok) {
      this.running = false;
      this.lastError = started.error;
      try {
        wss.close();
        server.close();
      } catch {
        // ignora erro de limpeza
      }
      console.warn(`[StudioBridgeServer] Aviso: não foi possível iniciar a Bridge API: ${started.error}`);
      this.notifyStatusChange();
      return this.getStatus();
    }

    this.httpServer = server;
    this.wss = wss;
    this.running = true;
    this.lastError = undefined;

    this.pingTimer = setInterval(() => {
      for (const client of this.wsClients) {
        if (!client.alive) {
          client.socket.terminate();
          this.wsClients.delete(client);
          this.notifyStatusChange();
          continue;
        }
        client.alive = false;
        try {
          client.socket.ping();
        } catch {
          // ignora
        }
      }
    }, 30_000);

    console.log(
      `[StudioBridgeServer] Bridge API ativa em http://127.0.0.1:${this.config.port} (WS: /ws)`
    );
    this.notifyStatusChange();
    return this.getStatus();
  }

  public async stop(): Promise<void> {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }

    for (const client of this.wsClients) {
      try {
        client.socket.close(1001, "Server shutting down");
      } catch {
        // ignora
      }
    }
    this.wsClients.clear();

    if (this.wss) {
      const currentWss = this.wss;
      this.wss = null;
      await new Promise<void>((resolve) => {
        currentWss.close(() => resolve());
      });
    }

    if (this.httpServer) {
      const currentServer = this.httpServer;
      this.httpServer = null;
      await new Promise<void>((resolve) => {
        currentServer.close(() => resolve());
      });
    }

    this.running = false;
    this.notifyStatusChange();
  }

  public async restart(config?: Partial<BridgeApiConfig>): Promise<BridgeStatus> {
    await this.stop();
    return this.start(config);
  }

  public dispose(): void {
    if (this.unsubscribeEvents) {
      this.unsubscribeEvents();
      this.unsubscribeEvents = null;
    }
    void this.stop();
  }

  // === Autenticação & CORS ===

  private applyCorsHeaders(req: http.IncomingMessage, res: http.ServerResponse): void {
    const origin = req.headers.origin;
    if (origin && isAllowedCorsOrigin(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS, HEAD");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  }

  private isAuthorizedHttp(req: http.IncomingMessage): boolean {
    const expected = (this.config.authToken ?? "").trim();
    if (!expected) return true;
    const authHeader = String(req.headers.authorization ?? "").trim();
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) return false;
    return safeTokenEquals(expected, match[1].trim());
  }

  private isAuthorizedWs(req: http.IncomingMessage, url: URL): boolean {
    const expected = (this.config.authToken ?? "").trim();
    if (!expected) return true;
    const queryToken = (url.searchParams.get("token") ?? "").trim();
    if (queryToken && safeTokenEquals(expected, queryToken)) return true;
    return this.isAuthorizedHttp(req);
  }

  // === WebSocket ===

  private handleWsUpgrade(
    req: http.IncomingMessage,
    socket: any,
    head: Buffer,
    wss: WebSocketServer
  ): void {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(req.url || "/", `http://127.0.0.1:${this.config.port}`);
    } catch {
      socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
      socket.destroy();
      return;
    }

    if (parsedUrl.pathname !== "/ws") {
      socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
      socket.destroy();
      return;
    }

    const origin = req.headers.origin;
    if (origin && !isAllowedCorsOrigin(origin)) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }

    if (!this.isAuthorizedWs(req, parsedUrl)) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }

    const rawProjectFilter = (parsedUrl.searchParams.get("projectId") ?? "").trim() || null;

    wss.handleUpgrade(req, socket, head, (ws) => {
      const tracked: TrackedWsClient = {
        socket: ws,
        projectIdFilter: rawProjectFilter,
        alive: true
      };
      this.wsClients.add(tracked);
      this.notifyStatusChange();

      ws.on("pong", () => {
        tracked.alive = true;
      });

      ws.on("close", () => {
        this.wsClients.delete(tracked);
        this.notifyStatusChange();
      });

      ws.on("error", () => {
        this.wsClients.delete(tracked);
        this.notifyStatusChange();
      });

      const sendHello = async () => {
        let lastSyncAt: string | undefined;
        let pendingExportsCount = 0;
        if (rawProjectFilter) {
          try {
            const proj = await this.projectStore.getProject(rawProjectFilter);
            lastSyncAt = proj?.lastSyncAt;
            const pending = await this.projectStore.listPendingExports(rawProjectFilter, false);
            pendingExportsCount = pending.length;
          } catch {
            // ignora projeto ainda não registrado
          }
        }
        const hello: BridgeWsEvent = {
          type: "bridge.hello",
          projectId: rawProjectFilter ?? undefined,
          timestamp: new Date().toISOString(),
          payload: {
            version: this.appVersion,
            projectIdFilter: rawProjectFilter,
            lastSyncAt,
            pendingExportsCount,
            bridge: this.getStatus()
          }
        };

        try {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(hello));
          }
        } catch {
          // ignora erro imediato
        }
      };

      void sendHello();
    });
  }

  private broadcastWsEvent(event: BridgeWsEvent): void {
    if (this.wsClients.size === 0) return;
    const serialized = JSON.stringify(event);
    for (const client of this.wsClients) {
      if (client.socket.readyState !== WebSocket.OPEN) continue;
      if (
        client.projectIdFilter &&
        event.projectId &&
        client.projectIdFilter !== event.projectId
      ) {
        continue;
      }
      try {
        client.socket.send(serialized);
      } catch {
        // ignora cliente desconectado
      }
    }
  }

  // === Helpers HTTP ===

  private sendJson(res: http.ServerResponse, statusCode: number, data: unknown): void {
    const body = JSON.stringify(data);
    res.statusCode = statusCode;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(body);
  }

  private sendError(
    res: http.ServerResponse,
    statusCode: number,
    error: string,
    code: string
  ): void {
    this.sendJson(res, statusCode, { ok: false, error, code });
  }

  private readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const chunks: Buffer[] = [];
      let total = 0;

      req.on("data", (chunk: Buffer) => {
        total += chunk.length;
        if (total > MAX_JSON_BODY_BYTES) {
          reject(
            new ProjectStoreError(
              `Payload JSON excede o limite seguro de ${Math.round(MAX_JSON_BODY_BYTES / (1024 * 1024))} MB.`,
              413,
              "PAYLOAD_TOO_LARGE"
            )
          );
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });

      req.on("end", () => {
        if (chunks.length === 0) {
          resolve({} as T);
          return;
        }
        try {
          const text = Buffer.concat(chunks).toString("utf8");
          const parsed = JSON.parse(text) as T;
          resolve(parsed);
        } catch {
          reject(new ProjectStoreError("JSON inválido no corpo da requisição.", 400, "INVALID_JSON"));
        }
      });

      req.on("error", (err) => {
        reject(new ProjectStoreError(err.message || "Erro ao ler requisição.", 400, "READ_ERROR"));
      });
    });
  }

  private buildBaseUrl(): string {
    return `http://127.0.0.1:${this.config.port}`;
  }

  // === Roteador REST ===

  private async handleHttpRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<void> {
    this.applyCorsHeaders(req, res);

    const method = (req.method || "GET").toUpperCase();
    if (method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }

    if (!this.isAuthorizedHttp(req)) {
      this.sendError(
        res,
        401,
        "Token de autorização ausente ou inválido (use Authorization: Bearer <token>).",
        "UNAUTHORIZED"
      );
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(req.url || "/", this.buildBaseUrl());
    } catch {
      this.sendError(res, 400, "URL inválida.", "INVALID_URL");
      return;
    }

    const pathname = parsedUrl.pathname.replace(/\/+$/, "") || "/";

    try {
      // GET /api/v1/health
      if (method === "GET" && pathname === "/api/v1/health") {
        let comfyHealth: BridgeHealthComfySummary = { connected: false };
        if (this.getComfyHealth) {
          try {
            comfyHealth = await this.getComfyHealth();
          } catch {
            comfyHealth = { connected: false };
          }
        }
        const status = this.getStatus();
        const queue = this.jobRunner.getQueueMetrics();
        this.sendJson(res, 200, {
          ok: true,
          service: "comfyui-studio-bridge",
          version: this.appVersion,
          bridge: status,
          comfy: comfyHealth,
          queue,
          timestamp: new Date().toISOString()
        });
        return;
      }

      // GET /api/v1/projects
      if (method === "GET" && pathname === "/api/v1/projects") {
        const projects = await this.projectStore.listProjects();
        this.sendJson(res, 200, { ok: true, projects });
        return;
      }

      // POST /api/v1/projects/register
      if (method === "POST" && pathname === "/api/v1/projects/register") {
        const body = await this.readJsonBody<UpsertProjectInput>(req);
        const result = await this.projectStore.upsertProject(body);
        this.jobRunner.emitEvent(
          "project.registered",
          { project: result.project, created: result.created },
          result.project.id
        );
        this.sendJson(res, result.created ? 201 : 200, {
          ok: true,
          created: result.created,
          project: result.project
        });
        return;
      }

      // GET /api/v1/jobs
      if (method === "GET" && pathname === "/api/v1/jobs") {
        const projectIdFilter = (parsedUrl.searchParams.get("projectId") ?? "").trim() || undefined;
        const jobs = this.jobRunner.listJobs(projectIdFilter);
        const metrics = this.jobRunner.getQueueMetrics();
        this.sendJson(res, 200, {
          ok: true,
          jobs,
          activeJobId: metrics.activeJobId,
          queuedCount: metrics.queuedCount
        });
        return;
      }

      // GET /api/v1/jobs/:jobId
      const jobMatch = pathname.match(/^\/api\/v1\/jobs\/([^/]+)$/);
      if (method === "GET" && jobMatch) {
        const jobId = decodeURIComponent(jobMatch[1]);
        const job = this.jobRunner.getJob(jobId);
        if (!job) {
          this.sendError(res, 404, `Job "${jobId}" não encontrado.`, "JOB_NOT_FOUND");
          return;
        }
        this.sendJson(res, 200, { ok: true, job });
        return;
      }

      // GET /api/v1/projects/:projectId/files/:fileName (streaming direto do disco)
      const fileMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/files\/([^/]+)$/);
      if ((method === "GET" || method === "HEAD") && fileMatch) {
        const projectId = decodeURIComponent(fileMatch[1]);
        const fileName = decodeURIComponent(fileMatch[2]);
        const absPath = this.projectStore.resolveAssetAbsolutePath(projectId, fileName);

        let stat: fs.Stats;
        try {
          stat = await fsp.stat(absPath);
        } catch {
          this.sendError(res, 404, `Arquivo "${fileName}" não encontrado.`, "FILE_NOT_FOUND");
          return;
        }
        if (!stat.isFile()) {
          this.sendError(res, 404, `Arquivo "${fileName}" inválido.`, "FILE_NOT_FOUND");
          return;
        }

        res.statusCode = 200;
        res.setHeader("Content-Type", getContentTypeForImage(absPath));
        res.setHeader("Content-Length", String(stat.size));
        res.setHeader("Cache-Control", "no-cache");

        if (method === "HEAD") {
          res.end();
          return;
        }

        const stream = fs.createReadStream(absPath);
        stream.on("error", () => {
          if (!res.headersSent) {
            this.sendError(res, 500, "Erro ao transmitir arquivo.", "STREAM_ERROR");
          } else {
            res.destroy();
          }
        });
        stream.pipe(res);
        return;
      }

      // GET /api/v1/projects/:projectId
      const projectGetMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)$/);
      if (method === "GET" && projectGetMatch) {
        const projectId = decodeURIComponent(projectGetMatch[1]);
        const project = await this.projectStore.requireProject(projectId);
        this.sendJson(res, 200, { ok: true, project });
        return;
      }

      // POST /api/v1/projects/:projectId/sync
      const syncMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/sync$/);
      if (method === "POST" && syncMatch) {
        const projectId = decodeURIComponent(syncMatch[1]);
        const body = await this.readJsonBody<ProjectSyncPayload>(req);
        const result = await this.projectStore.syncProjectEntities(projectId, body);
        this.jobRunner.emitEvent(
          "project.synced",
          {
            syncedCharacters: result.syncedCharacters,
            syncedScenes: result.syncedScenes,
            syncedStoryScenes: result.syncedStoryScenes,
            syncedOutfits: result.syncedOutfits,
            createdCharacters: result.createdCharacters,
            updatedCharacters: result.updatedCharacters,
            createdScenes: result.createdScenes,
            updatedScenes: result.updatedScenes,
            createdStoryScenes: result.createdStoryScenes,
            updatedStoryScenes: result.updatedStoryScenes
          },
          result.project.id
        );
        this.jobRunner.emitEvent(
          "entity.updated",
          {
            reason: "sync",
            syncedCharacters: result.syncedCharacters,
            syncedScenes: result.syncedScenes,
            syncedStoryScenes: result.syncedStoryScenes,
            syncedOutfits: result.syncedOutfits
          },
          result.project.id
        );
        this.sendJson(res, 200, { ok: true, ...result });
        return;
      }

      // GET /api/v1/projects/:projectId/catalog
      const catalogMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/catalog$/);
      if (method === "GET" && catalogMatch) {
        const projectId = decodeURIComponent(catalogMatch[1]);
        const catalog = await this.projectStore.getProjectCatalog(projectId);
        this.sendJson(res, 200, { ok: true, ...catalog });
        return;
      }

      // POST /api/v1/projects/:projectId/resolve
      const resolveMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/resolve$/);
      if (method === "POST" && resolveMatch) {
        const projectId = decodeURIComponent(resolveMatch[1]);
        const body = await this.readJsonBody<ProjectResolveRequest>(req);
        if (!body.targetType || !body.entityId || !body.mode) {
          this.sendError(
            res,
            400,
            "Campos obrigatórios ausentes em /resolve: targetType, entityId e mode.",
            "INVALID_RESOLVE_REQUEST"
          );
          return;
        }
        const resolved = await this.jobRunner.resolveSlot(
          projectId,
          body,
          "external_api",
          this.buildBaseUrl()
        );
        const statusCode = resolved.status === "queued" ? 202 : 200;
        this.sendJson(res, statusCode, { ok: true, ...resolved });
        return;
      }

      // POST /api/v1/projects/:projectId/slots/approve
      const approveMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/slots\/approve$/);
      if (method === "POST" && approveMatch) {
        const projectId = decodeURIComponent(approveMatch[1]);
        const body = await this.readJsonBody<ProjectSlotApproveInput>(req);
        if (!body.targetType || !body.entityId || !body.slotKey || !body.variantId) {
          this.sendError(
            res,
            400,
            "Campos obrigatórios ausentes: targetType, entityId, slotKey e variantId.",
            "INVALID_APPROVE_REQUEST"
          );
          return;
        }
        const result = await this.projectStore.approveSlotVariant(
          projectId,
          body.targetType,
          body.entityId,
          body.slotKey,
          body.variantId
        );
        const fileUrl = this.projectStore.buildFileUrl(
          projectId,
          result.variant.fileName,
          this.buildBaseUrl()
        );
        this.jobRunner.emitEvent(
          "slot.updated",
          {
            action: "approved",
            targetType: body.targetType,
            entityId: body.entityId,
            slotKey: body.slotKey,
            slot: result.slot,
            variant: result.variant,
            fileUrl,
            mirrorResult: result.mirrorResult
          },
          projectId
        );
        this.sendJson(res, 200, { ok: true, ...result, fileUrl });
        return;
      }

      // POST /api/v1/projects/:projectId/slots/reject
      const rejectMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/slots\/reject$/);
      if (method === "POST" && rejectMatch) {
        const projectId = decodeURIComponent(rejectMatch[1]);
        const body = await this.readJsonBody<ProjectSlotRejectInput>(req);
        if (!body.targetType || !body.entityId || !body.slotKey || !body.variantId) {
          this.sendError(
            res,
            400,
            "Campos obrigatórios ausentes: targetType, entityId, slotKey e variantId.",
            "INVALID_REJECT_REQUEST"
          );
          return;
        }
        const result = await this.projectStore.rejectSlotVariant(
          projectId,
          body.targetType,
          body.entityId,
          body.slotKey,
          body.variantId,
          body.deleteFile !== false
        );
        this.jobRunner.emitEvent(
          "slot.updated",
          {
            action: "rejected",
            targetType: body.targetType,
            entityId: body.entityId,
            slotKey: body.slotKey,
            slot: result.slot,
            deletedFile: result.deletedFile
          },
          projectId
        );
        this.sendJson(res, 200, { ok: true, ...result });
        return;
      }

      // GET /api/v1/projects/:projectId/exports
      const exportsListMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/exports$/);
      if (method === "GET" && exportsListMatch) {
        const projectId = decodeURIComponent(exportsListMatch[1]);
        const includeAck = parsedUrl.searchParams.get("includeAcknowledged") === "true";
        const exports = await this.projectStore.listPendingExports(projectId, includeAck);
        this.sendJson(res, 200, { ok: true, exports });
        return;
      }

      // POST /api/v1/projects/:projectId/exports/:exportId/ack
      const exportAckMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/exports\/([^/]+)\/ack$/);
      if (method === "POST" && exportAckMatch) {
        const projectId = decodeURIComponent(exportAckMatch[1]);
        const exportId = decodeURIComponent(exportAckMatch[2]);
        const body = await this.readJsonBody<ProjectExportAckDetails>(req).catch(
          () => ({} as ProjectExportAckDetails)
        );
        const item = await this.projectStore.acknowledgeExport(projectId, exportId, body);
        this.jobRunner.emitEvent(
          "studio.export_acknowledged",
          {
            exportId: item.exportId,
            entityType: item.entityType,
            entityId: item.entityId,
            ackDetails: item.ackDetails,
            acknowledgedAt: item.acknowledgedAt,
            exportItem: item
          },
          projectId
        );
        this.sendJson(res, 200, { ok: true, exportItem: item });
        return;
      }

      // POST /api/v1/projects/:projectId/request-sync
      const requestSyncMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/request-sync$/);
      if (method === "POST" && requestSyncMatch) {
        const projectId = decodeURIComponent(requestSyncMatch[1]);
        await this.projectStore.requireProject(projectId);
        this.jobRunner.emitEvent(
          "bridge.request_sync",
          { projectId, requestedBy: "bridge_api" },
          projectId
        );
        this.sendJson(res, 200, { ok: true, projectId, wsClients: this.wsClients.size });
        return;
      }

      this.sendError(res, 404, `Rota não encontrada: ${method} ${pathname}`, "NOT_FOUND");
    } catch (err: any) {
      if (err instanceof ProjectStoreError) {
        this.sendError(res, err.statusCode, err.message, err.code);
        return;
      }
      console.error("[StudioBridgeServer] Erro interno:", err);
      this.sendError(res, 500, err?.message ?? "Erro interno no servidor Bridge.", "INTERNAL_ERROR");
    }
  }
}
