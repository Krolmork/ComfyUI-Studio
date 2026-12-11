import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ModelFamily, StyleProfile } from "../../shared/types";
import { StudioTooltip } from "./common/StudioTooltip";

type EngineTabId = "illustrious" | "pony" | "noobai" | "anima" | "zimage" | "qwen_edit" | "sdxl";

interface EngineMeta {
  id: EngineTabId;
  label: string;
  tagline: string;
  lorasLabel: string;
  supportsIpAdapter: boolean;
  supportsControlNet: boolean;
  isVPred?: boolean;
  accentClass: string;
}

const CORE_ENGINE_TABS: EngineMeta[] = [
  {
    id: "illustrious",
    label: "Illustrious",
    tagline: "Anime 2D carro-chefe e 3DCG de jogos com alta aderência a tags Danbooru.",
    lorasLabel: "LoRAs IL/NoobAI",
    supportsIpAdapter: true,
    supportsControlNet: true,
    accentClass: "eng-illustrious"
  },
  {
    id: "pony",
    label: "Pony V6",
    tagline: "3D estilo jogos/DAZ, fotorrealismo cru e anime estilizado (usa prefixo score_9).",
    lorasLabel: "LoRAs Pony",
    supportsIpAdapter: true,
    supportsControlNet: true,
    accentClass: "eng-pony"
  },
  {
    id: "noobai",
    label: "NoobAI V-Pred",
    tagline: "Pretos profundos, cenas noturnas e iluminação dramática (V-Pred + ZSNR).",
    lorasLabel: "LoRAs IL/NoobAI",
    supportsIpAdapter: true,
    supportsControlNet: true,
    isVPred: true,
    accentClass: "eng-noobai"
  },
  {
    id: "anima",
    label: "Anima DiT",
    tagline: "Nova geração para anime, cenários ricos e prompts mistos (tags + frases naturais).",
    lorasLabel: "LoRAs Anima",
    supportsIpAdapter: false,
    supportsControlNet: false,
    accentClass: "eng-anima"
  },
  {
    id: "zimage",
    label: "Z-Image Turbo",
    tagline: "Realismo fotográfico analógico (Kodak Portra) em 8–12 steps com linguagem natural.",
    lorasLabel: "LoRAs Z-Image",
    supportsIpAdapter: false,
    supportsControlNet: false,
    accentClass: "eng-zimage"
  },
  {
    id: "qwen_edit",
    label: "Qwen Edit (GGUF)",
    tagline: "Edição inteligente de imagem existente por comando de texto em 4 steps (sem máscara).",
    lorasLabel: "LoRAs Qwen Edit",
    supportsIpAdapter: false,
    supportsControlNet: false,
    accentClass: "eng-qwen_edit"
  }
];

const SDXL_EXTRA_TAB: EngineMeta = {
  id: "sdxl",
  label: "SDXL Base",
  tagline: "Checkpoints SDXL genéricos com suporte a IP-Adapter e ControlNet SDXL.",
  lorasLabel: "LoRAs SDXL",
  supportsIpAdapter: true,
  supportsControlNet: true,
  accentClass: "eng-sdxl"
};

export interface EngineStyleSelectorProps {
  styles: StyleProfile[];
  selectedStyleId: string;
  onSelectStyle: (styleId: string) => void;
  availableCheckpoints: string[];
  availableUnets: string[];
  availableGgufUnets?: string[];
  ggufAvailable?: boolean;
  comfyConnected: boolean;
  activeFamilyBadgeLabel?: string;
  activeFamilyBadgeClass?: string;
  /** V1.4.0-A: Renderiza gatilho compacto no topo do Inspetor Direito abrindo Modal completo */
  compact?: boolean;
  currentSteps?: number;
  currentCfg?: number;
  currentWidth?: number;
  currentHeight?: number;
  modalOpen?: boolean;
  onModalOpenChange?: (open: boolean) => void;
}

function resolveStyleEngineTab(style: StyleProfile): EngineTabId {
  if (style.family === "qwen_edit" || style.defaultWorkflowId === "base_qwen_edit") return "qwen_edit";
  if (style.family === "zimage" || style.defaultWorkflowId === "base_zimage") return "zimage";
  if (style.family === "anima" || style.defaultWorkflowId === "base_anima") return "anima";
  if (style.family === "noobai" || style.isVPred) return "noobai";
  if (style.family === "pony") return "pony";
  if (style.family === "illustrious") return "illustrious";
  return "sdxl";
}

function getCategoryBadge(style: StyleProfile): { label: string; cls: string } {
  const idLower = style.id.toLowerCase();
  const nameLower = style.name.toLowerCase();
  if (/qwen_edit|rapid_v23/.test(`${idLower} ${nameLower}`)) {
    return { label: "Edição Texto", cls: "cat-edit" };
  }
  if (/moefussion|cenario|cenário/.test(`${idLower} ${nameLower}`)) {
    return { label: "Cenários", cls: "cat-scenery" };
  }
  switch (style.category) {
    case "3d":
      return { label: "3D Jogos", cls: "cat-3d" };
    case "realista":
    case "realistic":
      return { label: "Realismo", cls: "cat-real" };
    case "semirealista":
      return { label: "Semi-Real", cls: "cat-semi" };
    default:
      return { label: "Anime", cls: "cat-anime" };
  }
}

function getShortCardTitle(style: StyleProfile): string {
  return style.name
    .replace(/^Illustrious\s+/i, "")
    .replace(/^Pony\s+/i, "")
    .replace(/^NoobAI V-Pred\s*—\s*/i, "NoobAI V-Pred · ")
    .trim();
}

function checkModelInstalled(
  style: StyleProfile,
  availableCheckpoints: string[],
  availableUnets: string[],
  availableGgufUnets: string[],
  comfyConnected: boolean
): { status: "installed" | "missing" | "offline"; targetFile: string } {
  const tab = resolveStyleEngineTab(style);
  const isGguf = tab === "qwen_edit";
  const isUnet = tab === "anima" || tab === "zimage";
  const targetFile = (isGguf || isUnet ? style.defaultUnet : style.defaultCheckpoint)?.trim() || "";
  if (!comfyConnected) {
    return { status: "offline", targetFile };
  }
  if (!targetFile) {
    return { status: "missing", targetFile: "(não definido)" };
  }
  const pool = isGguf ? availableGgufUnets : isUnet ? availableUnets : availableCheckpoints;
  const targetNorm = targetFile.toLowerCase();
  const found = pool.some((item) => item.toLowerCase() === targetNorm);
  return { status: found ? "installed" : "missing", targetFile };
}

export const EngineStyleSelector: React.FC<EngineStyleSelectorProps> = ({
  styles,
  selectedStyleId,
  onSelectStyle,
  availableCheckpoints,
  availableUnets,
  availableGgufUnets = [],
  ggufAvailable = false,
  comfyConnected,
  activeFamilyBadgeLabel,
  activeFamilyBadgeClass,
  compact = false,
  currentSteps,
  currentCfg,
  currentWidth,
  currentHeight,
  modalOpen,
  onModalOpenChange
}) => {
  const selectedStyle = useMemo(
    () => styles.find((s) => s.id === selectedStyleId) ?? null,
    [styles, selectedStyleId]
  );

  const selectedEngineTab: EngineTabId = selectedStyle
    ? resolveStyleEngineTab(selectedStyle)
    : "illustrious";

  const [activeTab, setActiveTab] = useState<EngineTabId>(selectedEngineTab);
  const [showDetails, setShowDetails] = useState(true);
  const [internalOpen, setInternalOpen] = useState(false);

  const isModalOpen = typeof modalOpen === "boolean" ? modalOpen : internalOpen;
  const setModalOpen = (next: boolean) => {
    if (onModalOpenChange) {
      onModalOpenChange(next);
    } else {
      setInternalOpen(next);
    }
  };

  useEffect(() => {
    if (selectedStyle) {
      setActiveTab(resolveStyleEngineTab(selectedStyle));
    }
  }, [selectedStyle?.id]);

  // Fecha o modal com ESC
  useEffect(() => {
    if (!compact || !isModalOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        setModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [compact, isModalOpen]);

  const groupedByEngine = useMemo(() => {
    const map: Record<EngineTabId, StyleProfile[]> = {
      illustrious: [],
      pony: [],
      noobai: [],
      anima: [],
      zimage: [],
      qwen_edit: [],
      sdxl: []
    };
    for (const style of styles) {
      map[resolveStyleEngineTab(style)].push(style);
    }
    return map;
  }, [styles]);

  const tabs = useMemo(() => {
    return groupedByEngine.sdxl.length > 0
      ? [...CORE_ENGINE_TABS, SDXL_EXTRA_TAB]
      : CORE_ENGINE_TABS;
  }, [groupedByEngine.sdxl.length]);

  const activeMeta = useMemo(
    () => tabs.find((t) => t.id === activeTab) ?? tabs[0],
    [tabs, activeTab]
  );

  const selectedEngineMeta = useMemo(
    () => tabs.find((t) => t.id === selectedEngineTab) ?? tabs[0],
    [tabs, selectedEngineTab]
  );

  const tabStyles = groupedByEngine[activeTab] ?? [];

  const activeModelInstall = selectedStyle
    ? checkModelInstalled(
        selectedStyle,
        availableCheckpoints,
        availableUnets,
        availableGgufUnets,
        comfyConnected
      )
    : null;

  const isSelectedTabDifferent = Boolean(selectedStyle && selectedEngineTab !== activeTab);

  const renderSelectorContent = (inModal: boolean) => (
    <>
      {/* 1. Abas de Motor no Topo */}
      <div className="engine-tabs-grid" role="tablist" aria-label="Selecionar motor de IA">
        {tabs.map((tab) => {
          const count = groupedByEngine[tab.id].length;
          const isOpen = activeTab === tab.id;
          const hasSelectedStyle = selectedEngineTab === tab.id && Boolean(selectedStyle);
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isOpen}
              className={`engine-tab-btn ${tab.accentClass} ${isOpen ? "active" : ""} ${
                hasSelectedStyle ? "has-selected" : ""
              }`}
              onClick={() => setActiveTab(tab.id)}
              title={tab.tagline}
            >
              <span className="engine-tab-name">
                {hasSelectedStyle && <span className="engine-active-dot" title="Motor ativo" />}
                {tab.label}
              </span>
              <span className="engine-tab-count">{count}</span>
            </button>
          );
        })}
      </div>

      {/* 2. Faixa Explicativa do Motor Selecionado */}
      <div className={`engine-info-strip ${activeMeta.accentClass}`}>
        <div className="engine-info-tagline">{activeMeta.tagline}</div>
        <div className="engine-support-badges">
          <span className="eng-pill ok">{activeMeta.lorasLabel}</span>
          <span className={`eng-pill ${activeMeta.supportsIpAdapter ? "ok" : "off"}`}>
            IP-Adapter {activeMeta.supportsIpAdapter ? "✓" : "✕"}
          </span>
          <span className={`eng-pill ${activeMeta.supportsControlNet ? "ok" : "off"}`}>
            ControlNet {activeMeta.supportsControlNet ? "✓" : "✕"}
          </span>
          {activeMeta.isVPred && <span className="eng-pill vpred">V-Pred + ZSNR</span>}
        </div>
      </div>

      {/* Aviso dedicado para Qwen Edit (GGUF) caso nó ou arquivo ainda não esteja instalado */}
      {activeTab === "qwen_edit" && comfyConnected && (!ggufAvailable || availableGgufUnets.length === 0) && (
        <div className="engine-qwen-notice">
          {!ggufAvailable ? (
            <>
              <strong>ComfyUI-GGUF não detectado:</strong> instale o pacote <code>ComfyUI-GGUF</code> (city96) pelo ComfyUI Manager, reinicie o ComfyUI e clique em Atualizar (↻).
            </>
          ) : (
            <>
              <strong>Aguardando download (Qwen-Rapid-NSFW-v23_Q3_K.gguf):</strong> salve o arquivo em{" "}
              <code>ComfyUI\models\diffusion_models\</code> e o encoder{" "}
              <code>Qwen2.5-VL-7B-Instruct-abliterated*.gguf</code> em <code>ComfyUI\models\text_encoders\</code>, depois clique em Atualizar (↻).
            </>
          )}
        </div>
      )}

      {/* 3. Lista / Grade de Cartões de Checkpoint / Estilo daquele Motor */}
      <div
        className={inModal ? "engine-modal-style-grid" : "engine-style-list"}
        role="listbox"
        aria-label={`Modelos de ${activeMeta.label}`}
      >
        {tabStyles.length === 0 ? (
          <div className="engine-style-empty">
            Nenhum perfil cadastrado para {activeMeta.label} em <code>runtime/data/styles/</code>.
          </div>
        ) : (
          tabStyles.map((style) => {
            const isSelected = style.id === selectedStyleId;
            const catBadge = getCategoryBadge(style);
            const install = checkModelInstalled(
              style,
              availableCheckpoints,
              availableUnets,
              availableGgufUnets,
              comfyConnected
            );
            const isQwenWaiting = activeTab === "qwen_edit" && install.status === "missing";
            const statusTitle =
              install.status === "installed"
                ? `Instalado no ComfyUI: ${install.targetFile}`
                : isQwenWaiting
                  ? `Aguardando download em ComfyUI\\models\\diffusion_models\\${install.targetFile}`
                  : install.status === "missing"
                    ? `Falta baixar / colocar na pasta do ComfyUI: ${install.targetFile}`
                    : `ComfyUI offline — arquivo esperado: ${install.targetFile}`;

            return (
              <button
                key={style.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`engine-style-card ${activeMeta.accentClass} ${isSelected ? "selected" : ""}`}
                onClick={() => onSelectStyle(style.id)}
                title={statusTitle}
              >
                <div className="engine-style-card-top">
                  <span className="engine-style-card-title">{getShortCardTitle(style)}</span>
                  <div className="engine-style-card-meta">
                    <span className={`engine-cat-badge ${catBadge.cls}`}>{catBadge.label}</span>
                    <span
                      className={`engine-install-pill ${install.status}`}
                      title={statusTitle}
                    >
                      <span className="engine-install-dot" />
                      {install.status === "installed"
                        ? "Instalado"
                        : isQwenWaiting
                          ? "Aguardando download"
                          : install.status === "missing"
                            ? "Falta baixar"
                            : "Offline"}
                    </span>
                  </div>
                </div>
                <div className="engine-style-card-bestfor">
                  {style.bestFor || style.promptNotes || "Perfil editável em runtime/data/styles/."}
                </div>
              </button>
            );
          })
        )}
      </div>

      {isSelectedTabDifferent && selectedStyle && (
        <div className="engine-browsing-hint">
          Navegando em <strong>{activeMeta.label}</strong> — clique em um cartão acima para trocar (ativo agora:{" "}
          <strong>{getShortCardTitle(selectedStyle)}</strong>).
        </div>
      )}

      {/* 4. Card Colapsável / Compacto "Detalhes & Dicas deste Modelo" */}
      {selectedStyle && (
        <div className="engine-details-box">
          <button
            type="button"
            className="engine-details-toggle"
            onClick={() => setShowDetails((prev) => !prev)}
            aria-expanded={showDetails}
          >
            <span className="engine-details-title">
              Detalhes &amp; Dicas deste Modelo
              {activeModelInstall?.status === "missing" && (
                <span className="engine-details-warn-dot" title="Arquivo ausente no ComfyUI">
                  !
                </span>
              )}
            </span>
            <span className="engine-details-chevron">{showDetails ? "▾ Ocultar" : "▸ Expandir"}</span>
          </button>

          {showDetails && (
            <div className="engine-details-body">
              <div className="engine-params-row">
                <span className="eng-param-chip tabular-nums">{selectedStyle.defaults.steps} steps</span>
                <span className="eng-param-chip tabular-nums">CFG {selectedStyle.defaults.cfg}</span>
                <span className="eng-param-chip">
                  {selectedStyle.defaults.sampler} + {selectedStyle.defaults.scheduler}
                </span>
                <span className="eng-param-chip tabular-nums">
                  {selectedStyle.defaults.width}×{selectedStyle.defaults.height}
                </span>
                {selectedStyle.isVPred && <span className="eng-param-chip vpred">V-Pred</span>}
                {selectedStyle.family === "anima" && (
                  <span className="eng-param-chip anima">UNET DiT</span>
                )}
                {selectedStyle.family === "zimage" && (
                  <span className="eng-param-chip zimage">Z-Image AuraFlow</span>
                )}
                {selectedStyle.family === "qwen_edit" && (
                  <span className="eng-param-chip qwen_edit">GGUF 4-Steps</span>
                )}
              </div>

              {selectedStyle.strengths && selectedStyle.strengths.length > 0 && (
                <div className="engine-detail-block">
                  <strong>Pontos Fortes:</strong>
                  <ul className="engine-strengths-list">
                    {selectedStyle.strengths.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedStyle.avoidFor && (
                <div className="engine-detail-block warn">
                  <strong>Evitar para:</strong> {selectedStyle.avoidFor}
                </div>
              )}

              {selectedStyle.spriteTip && (
                <div className="engine-detail-block tip">
                  <strong>Dica de Sprite:</strong> {selectedStyle.spriteTip}
                </div>
              )}

              {selectedStyle.promptNotes && (
                <div className="engine-detail-block note">
                  <strong>Nota de Prompt:</strong> {selectedStyle.promptNotes}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );

  if (compact) {
    const stepsDisp = currentSteps ?? selectedStyle?.defaults.steps ?? 26;
    const cfgDisp = currentCfg ?? selectedStyle?.defaults.cfg ?? 6.5;
    const wDisp = currentWidth ?? selectedStyle?.defaults.width ?? 832;
    const hDisp = currentHeight ?? selectedStyle?.defaults.height ?? 1216;

    return (
      <>
        <StudioTooltip
          title={`Motor Ativo: ${selectedEngineMeta.label}`}
          text={`${selectedEngineMeta.tagline} Compatível com ${selectedEngineMeta.lorasLabel}.`}
          tip="Clique para trocar o motor ou checkpoint e ver as dicas do modelo."
          shortcut="Ctrl+M"
          className="engine-compact-tooltip-wrap"
        >
          <button
            type="button"
            className="engine-compact-trigger"
            onClick={() => setModalOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={isModalOpen}
          >
            <div className="engine-compact-left">
              <div className="engine-compact-top">
                <span className={`guide-badge ${activeFamilyBadgeClass ?? ""}`}>
                  {activeFamilyBadgeLabel ?? selectedEngineMeta.label}
                </span>
                <span className="engine-compact-name">
                  {selectedStyle ? getShortCardTitle(selectedStyle) : "Selecionar Estilo / Motor"}
                </span>
              </div>
              <div className="engine-compact-meta">
                {stepsDisp}st • CFG {cfgDisp} • {wDisp}×{hDisp}
                {activeModelInstall?.status === "missing" ? " • ⚠ Falta baixar" : ""}
              </div>
            </div>
            <span className="engine-compact-action">▾ Trocar</span>
          </button>
        </StudioTooltip>

        {isModalOpen &&
          createPortal(
            <div
              className="engine-modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Selecionar Motor e Checkpoint"
              onClick={() => setModalOpen(false)}
            >
              <div className="engine-modal-card" onClick={(e) => e.stopPropagation()}>
                <div className="engine-modal-header">
                  <div className="engine-modal-title-wrap">
                    <h3>Motor de IA &amp; Perfis de Checkpoint</h3>
                    {activeFamilyBadgeLabel && (
                      <span className={`guide-badge ${activeFamilyBadgeClass ?? ""}`}>
                        {activeFamilyBadgeLabel}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-secondary small"
                    onClick={() => setModalOpen(false)}
                  >
                    Concluir (Esc)
                  </button>
                </div>
                <div className="engine-modal-body">{renderSelectorContent(true)}</div>
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }

  return (
    <div className="section-card engine-selector-card">
      <div className="section-header">
        <span className="section-title">Estilo Visual &amp; Motor</span>
        {activeFamilyBadgeLabel && (
          <span className={`guide-badge ${activeFamilyBadgeClass ?? ""}`}>
            {activeFamilyBadgeLabel}
          </span>
        )}
      </div>
      {renderSelectorContent(false)}
    </div>
  );
};

export function getEngineDisplayName(family: ModelFamily): string {
  switch (family) {
    case "illustrious":
      return "Illustrious";
    case "pony":
      return "Pony V6";
    case "noobai":
      return "NoobAI V-Pred";
    case "anima":
      return "Anima DiT";
    case "zimage":
      return "Z-Image Turbo";
    case "qwen_edit":
      return "Qwen Edit (GGUF)";
    default:
      return "SDXL";
  }
}
