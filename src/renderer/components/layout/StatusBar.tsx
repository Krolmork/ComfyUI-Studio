import React, { useEffect, useState } from "react";
import { BridgeStatus, ComfySystemInfo } from "../../../shared/types";
import { getTooltip } from "../../data/tooltips";
import { useI18n } from "../../i18n";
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
  const { lang, setLang, t } = useI18n();
  const [freeState, setFreeState] = useState<"idle" | "loading" | "done">("idle");
  const [restartingBridge, setRestartingBridge] = useState(false);
  const [tooltipSpeed, setTooltipSpeed] = useState<TooltipSpeedMode>(() => getTooltipSpeedMode());

  const tipBridge = getTooltip("topbar_bridge", lang);
  const tipFreeVram = getTooltip("topbar_free_vram", lang);
  const tipOffline = getTooltip("topbar_offline", lang);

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
    <footer className="studio-statusbar" role="status" aria-label={t("statusbar.ariaLabel")}>
      {/* === GRUPO ESQUERDO: TELEMETRIA === */}
      <div className="statusbar-group">
        <StudioTooltip
          title={t("statusbar.comfyLocal")}
          text={
            system?.connected
              ? t("statusbar.comfyConnectedText", { gpu: system.gpuName || t("statusbar.localGpu") })
              : t("statusbar.comfyDisconnectedText", {
                  error: system?.error || t("statusbar.comfyDefaultError")
                })
          }
        >
          <button
            type="button"
            className={`statusbar-item clickable tabular-nums ${system?.connected ? "ok" : "danger"}`}
            onClick={() => void onRefreshComfy()}
          >
            <span className={`status-dot ${system?.connected ? "online" : "offline"}`} />
            <span>
              ComfyUI {system?.connected ? `v${system.comfyVersion ?? t("common.online")}` : t("common.offline")}
            </span>
          </button>
        </StudioTooltip>

        <span className="statusbar-sep" aria-hidden="true" />

        {bridgeStatus && (
          <>
            <StudioTooltip
              title={tipBridge.title}
              text={tipBridge.text}
              tip={t("statusbar.bridgeTip")}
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
                  {activeBridgeJobsCount > 0
                    ? ` • ${t("statusbar.bridgeQueue", { count: activeBridgeJobsCount })}`
                    : ""}
                </span>
              </button>
            </StudioTooltip>
            <StudioTooltip title={t("statusbar.restartBridgeTitle")} text={t("statusbar.restartBridgeText")}>
              <button
                type="button"
                className="statusbar-item clickable"
                disabled={restartingBridge}
                onClick={() => void handleRestartBridgeClick()}
                aria-label={t("statusbar.restartBridgeTitle")}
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
              title={t("statusbar.vramTitle")}
            >
              VRAM {vramFree !== null ? vramFree.toFixed(2) : "?"}/{vramTotal !== null ? vramTotal.toFixed(0) : "?"}G
            </span>
            <span
              className={`statusbar-item tabular-nums ${ramSeverity}`}
              title={t("statusbar.ramTitle")}
            >
              {t("statusbar.ramFree")} {ramFree !== null ? ramFree.toFixed(2) : "?"}G
            </span>
          </>
        )}

        {pipelineLoad && (
          <>
            <span className="statusbar-sep" aria-hidden="true" />
            <StudioTooltip
              title={t("statusbar.loadTitle", { label: pipelineLoad.label })}
              text={t("statusbar.loadText", { reasons: pipelineLoad.reasons.join(" · ") })}
              tip={pipelineLoad.tip}
              alwaysShow={pipelineLoad.level === "heavy"}
            >
              <span className={`statusbar-item ${pipelineLoad.cssClass}`}>
                {t("statusbar.loadPrefix")}: {pipelineLoad.label}
              </span>
            </StudioTooltip>
          </>
        )}
      </div>

      {/* === GRUPO DIREITO: AÇÕES RÁPIDAS === */}
      <div className="statusbar-group">
        <StudioTooltip
          title={tipFreeVram.title}
          text={tipFreeVram.text}
          shortcut="Ctrl+Shift+F"
        >
          <button
            type="button"
            className={`statusbar-item clickable ${freeState === "done" ? "ok" : ""}`}
            disabled={!system?.connected || freeState === "loading"}
            onClick={() => void handleFreeClick()}
          >
            {freeState === "loading"
              ? t("statusbar.clearingVram")
              : freeState === "done"
                ? t("statusbar.vramCleared")
                : t("statusbar.clearVram")}
          </button>
        </StudioTooltip>

        <span className="statusbar-sep" aria-hidden="true" />

        <StudioTooltip
          title={t("statusbar.mouseGuideTitle")}
          text={t("statusbar.mouseGuideText")}
          alwaysShow
        >
          <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <select
              className="statusbar-select"
              aria-label={t("statusbar.mouseGuideTitle")}
              value={tooltipSpeed}
              onChange={(e) => {
                const next = e.target.value as TooltipSpeedMode;
                setTooltipSpeed(next);
                setTooltipSpeedMode(next);
              }}
            >
              <option value="fast">{t("statusbar.mouseGuideFast")}</option>
              <option value="normal">{t("statusbar.mouseGuideNormal")}</option>
              <option value="off">{t("statusbar.mouseGuideOff")}</option>
            </select>
          </label>
        </StudioTooltip>

        <span className="statusbar-sep" aria-hidden="true" />

        <StudioTooltip
          title={t("statusbar.langTooltipTitle")}
          text={t("statusbar.langTooltipText")}
          alwaysShow
        >
          <button
            type="button"
            className="statusbar-item clickable"
            aria-label={t("statusbar.langAria")}
            onClick={() => setLang(lang === "en" ? "pt-BR" : "en")}
          >
            🌐 {lang === "en" ? "EN" : "PT-BR"}
          </button>
        </StudioTooltip>

        <span className="statusbar-sep" aria-hidden="true" />

        <StudioTooltip
          title={tipOffline.title}
          text={tipOffline.text}
        >
          <button
            type="button"
            className={`statusbar-item clickable ${offlineMode ? "ok" : "warn"}`}
            onClick={() => void onToggleOffline()}
          >
            {offlineMode ? t("statusbar.offlineMode") : t("statusbar.onlineMode")}
          </button>
        </StudioTooltip>
      </div>
    </footer>
  );
};
