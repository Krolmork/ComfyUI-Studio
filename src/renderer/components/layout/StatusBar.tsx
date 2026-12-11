import React, { useEffect, useState } from "react";
import { BridgeStatus, ComfySystemInfo } from "../../../shared/types";
import { TOOLTIPS_PT_BR } from "../../data/tooltipsPtBr";
import {
  getTooltipSpeedMode,
  setTooltipSpeedMode,
  StudioTooltip,
  TooltipSpeedMode
} from "../common/StudioTooltip";
import { PipelineLoadEstimate } from "../studio/PipelineRibbon";

export interface StatusBarProps {
  system: ComfySystemInfo | null;
  bridgeStatus: BridgeStatus | null;
  activeBridgeJobsCount: number;
  offlineMode: boolean;
  pipelineLoad?: PipelineLoadEstimate;
  onRefreshComfy: () => Promise<void> | void;
  onOpenProjects: () => void;
  onRestartBridge: () => Promise<void> | void;
  onFreeMemory: () => Promise<void> | void;
  onToggleOffline: () => Promise<void> | void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  system,
  bridgeStatus,
  activeBridgeJobsCount,
  offlineMode,
  pipelineLoad,
  onRefreshComfy,
  onOpenProjects,
  onRestartBridge,
  onFreeMemory,
  onToggleOffline
}) => {
  const [freeState, setFreeState] = useState<"idle" | "loading" | "done">("idle");
  const [restartingBridge, setRestartingBridge] = useState(false);
  const [tooltipSpeed, setTooltipSpeed] = useState<TooltipSpeedMode>(() => getTooltipSpeedMode());

  useEffect(() => {
    const sync = () => setTooltipSpeed(getTooltipSpeedMode());
    window.addEventListener("studio:tooltip-speed-change", sync);
    return () => window.removeEventListener("studio:tooltip-speed-change", sync);
  }, []);

  const handleFreeClick = async () => {
    if (!system?.connected || freeState === "loading") return;
    setFreeState("loading");
    try {
      await onFreeMemory();
      setFreeState("done");
      window.setTimeout(() => setFreeState("idle"), 1600);
    } catch {
      setFreeState("idle");
    }
  };

  const handleRestartBridgeClick = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (restartingBridge) return;
    setRestartingBridge(true);
    try {
      await onRestartBridge();
    } finally {
      setRestartingBridge(false);
    }
  };

  const vramFree = typeof system?.vramFreeGb === "number" ? system.vramFreeGb : null;
  const vramTotal = typeof system?.vramTotalGb === "number" ? system.vramTotalGb : null;
  const ramFree = typeof system?.ramFreeGb === "number" ? system.ramFreeGb : null;

  const vramSeverity =
    vramFree !== null ? (vramFree < 1.0 ? "danger" : vramFree < 2.0 ? "warn" : "") : "";
  const ramSeverity = ramFree !== null && ramFree < 1.5 ? "warn" : "";

  return (
    <footer className="studio-statusbar" role="status" aria-label="Barra de status do sistema">
      {/* === GRUPO ESQUERDO: TELEMETRIA === */}
      <div className="statusbar-group">
        <StudioTooltip
          title="ComfyUI Local"
          text={
            system?.connected
              ? `Conectado a ${system.gpuName || "GPU local"}. Clique para atualizar status e lista de modelos.`
              : `${system?.error || "ComfyUI desconectado em 127.0.0.1:8188."} Clique para tentar reconectar.`
          }
        >
          <button
            type="button"
            className={`statusbar-item clickable tabular-nums ${system?.connected ? "ok" : "danger"}`}
            onClick={() => void onRefreshComfy()}
          >
            <span className={`status-dot ${system?.connected ? "online" : "offline"}`} />
            <span>
              ComfyUI {system?.connected ? `v${system.comfyVersion ?? "Online"}` : "Offline"}
            </span>
          </button>
        </StudioTooltip>

        <span className="statusbar-sep" aria-hidden="true" />

        {bridgeStatus && (
          <>
            <StudioTooltip
              title={TOOLTIPS_PT_BR.topbar_bridge.title}
              text={TOOLTIPS_PT_BR.topbar_bridge.text}
              tip="Clique esquerdo: abre Projetos · Botão direito: reinicia a Bridge"
            >
              <button
                type="button"
                className={`statusbar-item clickable tabular-nums ${bridgeStatus.running ? "ok" : "danger"}`}
                onClick={onOpenProjects}
                onContextMenu={(e) => void handleRestartBridgeClick(e)}
              >
                <span className={`status-dot ${bridgeStatus.running ? "online" : "offline"}`} />
                <span>
                  Bridge :{bridgeStatus.port} • {bridgeStatus.wsClients} WS
                  {activeBridgeJobsCount > 0 ? ` • Fila ${activeBridgeJobsCount}` : ""}
                </span>
              </button>
            </StudioTooltip>
            <StudioTooltip title="Reiniciar Bridge API" text="Reinicia o servidor HTTP/WebSocket na porta local configurada.">
              <button
                type="button"
                className="statusbar-item clickable"
                disabled={restartingBridge}
                onClick={() => void handleRestartBridgeClick()}
                aria-label="Reiniciar Bridge API"
              >
                {restartingBridge ? "…" : "↻"}
              </button>
            </StudioTooltip>
          </>
        )}

        {system?.connected && (
          <>
            <span className="statusbar-sep" aria-hidden="true" />
            <span
              className={`statusbar-item tabular-nums ${vramSeverity}`}
              title="VRAM livre / total reportada pela GPU no ComfyUI"
            >
              VRAM {vramFree !== null ? vramFree.toFixed(2) : "?"}/{vramTotal !== null ? vramTotal.toFixed(0) : "?"}G
            </span>
            <span
              className={`statusbar-item tabular-nums ${ramSeverity}`}
              title="Memória RAM livre do sistema reportada pelo ComfyUI"
            >
              RAM Livre {ramFree !== null ? ramFree.toFixed(2) : "?"}G
            </span>
          </>
        )}

        {pipelineLoad && (
          <>
            <span className="statusbar-sep" aria-hidden="true" />
            <StudioTooltip
              title={`Carga Estimada (RTX 3060 12GB): ${pipelineLoad.label}`}
              text={`Ativo agora: ${pipelineLoad.reasons.join(" · ")}.`}
              tip={pipelineLoad.tip}
              alwaysShow={pipelineLoad.level === "heavy"}
            >
              <span className={`statusbar-item ${pipelineLoad.cssClass}`}>
                Carga: {pipelineLoad.label}
              </span>
            </StudioTooltip>
          </>
        )}
      </div>

      {/* === GRUPO DIREITO: AÇÕES RÁPIDAS === */}
      <div className="statusbar-group">
        <StudioTooltip
          title={TOOLTIPS_PT_BR.topbar_free_vram.title}
          text={TOOLTIPS_PT_BR.topbar_free_vram.text}
          shortcut="Ctrl+Shift+F"
        >
          <button
            type="button"
            className={`statusbar-item clickable ${freeState === "done" ? "ok" : ""}`}
            disabled={!system?.connected || freeState === "loading"}
            onClick={() => void handleFreeClick()}
          >
            {freeState === "loading"
              ? "Limpando VRAM…"
              : freeState === "done"
                ? "✓ VRAM Livre"
                : "Limpar VRAM"}
          </button>
        </StudioTooltip>

        <span className="statusbar-sep" aria-hidden="true" />

        <StudioTooltip
          title="Velocidade do Guia Mouse"
          text="Controla quanto tempo o mouse precisa ficar parado sobre um botão para exibir a explicação didática."
          alwaysShow
        >
          <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <select
              className="statusbar-select"
              aria-label="Velocidade do Guia Mouse"
              value={tooltipSpeed}
              onChange={(e) => {
                const next = e.target.value as TooltipSpeedMode;
                setTooltipSpeed(next);
                setTooltipSpeedMode(next);
              }}
            >
              <option value="fast">Guia Mouse: 0.6s</option>
              <option value="normal">Guia Mouse: 1.5s</option>
              <option value="off">Guia Mouse: Off</option>
            </select>
          </label>
        </StudioTooltip>

        <span className="statusbar-sep" aria-hidden="true" />

        <StudioTooltip
          title={TOOLTIPS_PT_BR.topbar_offline.title}
          text={TOOLTIPS_PT_BR.topbar_offline.text}
        >
          <button
            type="button"
            className={`statusbar-item clickable ${offlineMode ? "ok" : "warn"}`}
            onClick={() => void onToggleOffline()}
          >
            {offlineMode ? "Offline (Air-Gap)" : "Online (Whitelist)"}
          </button>
        </StudioTooltip>
      </div>
    </footer>
  );
};
