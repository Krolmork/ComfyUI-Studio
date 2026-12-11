import React from "react";
import { ModelFamily, SpriteRemoverConfig } from "../../../shared/types";
import { StudioTooltip } from "../common/StudioTooltip";

export type InspectorSectionId =
  | "base"
  | "loras"
  | "refs"
  | "detailers"
  | "upscale"
  | "rmbg"
  | "lut"
  | "raw"
  | "slot_2d";

export interface PipelineLoadInput {
  activeFamily: ModelFamily;
  width: number;
  height: number;
  activeLoraCount: number;
  ipAdapterEnabled: boolean;
  controlNetEnabled: boolean;
  activeDetailerCount: number;
  samModelName: string;
  crossEngineEnabled: boolean;
  hiresEnabled: boolean;
  hiresUpscaleBy: number;
  spriteEnabled: boolean;
  spriteUnloadModel: boolean;
  lutEnabled: boolean;
  filmGrainEnabled: boolean;
}

export interface PipelineLoadEstimate {
  level: "light" | "moderate" | "heavy";
  label: string;
  cssClass: "ok" | "info" | "warn";
  reasons: string[];
  tip: string;
}

export function estimatePipelineLoad(input: PipelineLoadInput): PipelineLoadEstimate {
  const reasons: string[] = [];
  let score = 0;

  const isQwen = input.activeFamily === "qwen_edit";
  const isZImage = input.activeFamily === "zimage";
  const isAnima = input.activeFamily === "anima";
  const samLower = (input.samModelName || "").toLowerCase();
  const isSamH = samLower.includes("vit_h");
  const isSamL = samLower.includes("vit_l");

  if (isQwen) {
    score += 3;
    reasons.push("Motor Qwen Edit GGUF");
  } else if (isZImage) {
    score += 2;
    reasons.push("Motor Z-Image AuraFlow");
  } else if (isAnima) {
    score += 2;
    reasons.push("Motor Anima DiT");
  }

  if (input.activeDetailerCount > 0) {
    if (input.activeDetailerCount >= 3) {
      score += 2;
      reasons.push(`${input.activeDetailerCount} Detailers simultâneos`);
    } else {
      score += 1;
      reasons.push(`${input.activeDetailerCount} Detailer(s)`);
    }
    if (isSamH) {
      score += 3;
      reasons.push("SAM ViT-H (~2.5 GB VRAM)");
    } else if (isSamL) {
      score += 1;
      reasons.push("SAM ViT-L");
    }
    if (input.crossEngineEnabled) {
      score += 3;
      reasons.push("Cross-Engine SDXL (2º checkpoint)");
    }
  }

  if (input.hiresEnabled) {
    score += input.hiresUpscaleBy >= 1.8 ? 3 : 2;
    reasons.push(`HiRes Fix ${input.hiresUpscaleBy.toFixed(1)}x`);
  }

  if (input.ipAdapterEnabled) {
    score += 1;
    reasons.push("IP-Adapter + CLIP Vision");
  }

  if (input.controlNetEnabled) {
    score += 1;
    reasons.push("ControlNet");
  }

  if (input.spriteEnabled && !input.spriteUnloadModel) {
    score += 1;
    reasons.push("RMBG mantido em VRAM");
  }

  if (input.width * input.height >= 1344 * 1024) {
    score += 1;
    reasons.push(`Resolução alta (${input.width}×${input.height})`);
  }

  const isKnownHeavyCombo =
    (isQwen && input.activeDetailerCount > 0 && isSamH) ||
    (isZImage && input.crossEngineEnabled && input.activeDetailerCount > 0) ||
    (input.ipAdapterEnabled &&
      input.controlNetEnabled &&
      input.hiresEnabled &&
      input.activeDetailerCount >= 3);

  if (isKnownHeavyCombo || score >= 6) {
    return {
      level: "heavy",
      label: "Alto (12GB)",
      cssClass: "warn",
      reasons: reasons.length > 0 ? reasons : ["Combinação pesada de módulos"],
      tip: "Dica RTX 3060 (12 GB): prefira sam_vit_b_01ec64.pth ou clique em Limpar VRAM antes de gerar."
    };
  }

  if (score >= 2) {
    return {
      level: "moderate",
      label: "Moderado",
      cssClass: "info",
      reasons: reasons.length > 0 ? reasons : ["Base + módulos extras ativos"],
      tip: "Carga equilibrada para RTX 3060 (12 GB VRAM / 16 GB RAM)."
    };
  }

  return {
    level: "light",
    label: "Leve",
    cssClass: "ok",
    reasons:
      reasons.length > 0
        ? reasons
        : [
            `Motor base${input.activeLoraCount > 0 ? ` + ${input.activeLoraCount} LoRA(s)` : ""}${
              input.lutEnabled || input.filmGrainEnabled ? " + Cor/LUT" : ""
            }${input.spriteEnabled ? " + RMBG (unload)" : ""}`
          ],
    tip: "Execução leve e rápida na RTX 3060 (12 GB)."
  };
}

export interface PipelineRibbonProps {
  activeSection: InspectorSectionId;
  onSelectSection: (section: InspectorSectionId) => void;
  activeFamily: ModelFamily;
  steps: number;
  cfg: number;
  activeLoraCount: number;
  hasLoraMismatch: boolean;
  ipAdapterEnabled: boolean;
  controlNetEnabled: boolean;
  activeDetailerCount: number;
  samModelName: string;
  crossEngineEnabled: boolean;
  hiresEnabled: boolean;
  hiresUpscaleBy: number;
  spriteEnabled: boolean;
  spriteEngine: SpriteRemoverConfig["engine"];
  lutEnabled: boolean;
  filmGrainEnabled: boolean;
  colorMatchEnabled: boolean;
  rawOverrideActive: boolean;
}

function formatRmbgBadge(engine: SpriteRemoverConfig["engine"]): string {
  switch (engine) {
    case "rmbg_20":
      return "RMBG-2.0";
    case "birefnet_hr":
      return "BiRefNet";
    case "ben2":
      return "BEN2";
    case "rmbg_14_legacy":
      return "1.4";
    default:
      return "RMBG";
  }
}

function formatSamShort(samModelName: string): string {
  const lower = (samModelName || "").toLowerCase();
  if (lower.includes("vit_h")) return "SAM-h";
  if (lower.includes("vit_l")) return "SAM-l";
  if (lower.includes("vit_b")) return "SAM-b";
  return "SAM";
}

export const PipelineRibbon: React.FC<PipelineRibbonProps> = ({
  activeSection,
  onSelectSection,
  activeFamily,
  steps,
  cfg,
  activeLoraCount,
  hasLoraMismatch,
  ipAdapterEnabled,
  controlNetEnabled,
  activeDetailerCount,
  samModelName,
  crossEngineEnabled,
  hiresEnabled,
  hiresUpscaleBy,
  spriteEnabled,
  spriteEngine,
  lutEnabled,
  filmGrainEnabled,
  colorMatchEnabled,
  rawOverrideActive
}) => {
  const isQwen = activeFamily === "qwen_edit";
  const isZImage = activeFamily === "zimage";
  const isAnima = activeFamily === "anima";
  const isNonSdxl = isQwen || isZImage || isAnima;

  const baseSummary = isQwen
    ? `${steps}st · Qwen`
    : isZImage
      ? `${steps}st · ZiT`
      : isAnima
        ? `${steps}st · DiT`
        : `${steps}st · CFG ${cfg}`;

  const refsActiveParts: string[] = [];
  if (!isNonSdxl && ipAdapterEnabled) refsActiveParts.push("IPA");
  if (!isQwen && controlNetEnabled) refsActiveParts.push("CN");
  const refsSummary = isQwen
    ? "N/A"
    : refsActiveParts.length > 0
      ? refsActiveParts.join("+")
      : "Off";

  const refsTooltipText = isQwen
    ? "Qwen Edit GGUF já usa a imagem base diretamente via comando de texto; IP-Adapter e ControlNet não se aplicam."
    : isNonSdxl
      ? `IP-Adapter SDXL não se aplica a ${isZImage ? "Z-Image" : "Anima DiT"}, mas ControlNet nativo está disponível nesta seção.`
      : "Controla IP-Adapter (rosto/estilo) e ControlNet (pose/estrutura) no Inspetor Direito.";

  const colorParts: string[] = [];
  if (lutEnabled) colorParts.push("LUT");
  if (filmGrainEnabled) colorParts.push("Grain");
  if (colorMatchEnabled) colorParts.push("CM");
  const colorActive = colorParts.length > 0;

  return (
    <div className="pipeline-ribbon" role="toolbar" aria-label="Pipeline de execução na GPU">
      <StudioTooltip
        title="1. Motor Base & Amostragem"
        text="Define Checkpoint/UNET, VAE, Resolução, Steps, CFG, Sampler e Seed. Clique para abrir no Inspetor."
      >
        <button
          type="button"
          className={`pipeline-chip enabled ${activeSection === "base" ? "focused" : ""}`}
          onClick={() => onSelectSection("base")}
        >
          <span className="pipeline-dot ok" />
          <span className="pipeline-name">Base</span>
          <span className="pipeline-meta tabular-nums">{baseSummary}</span>
        </button>
      </StudioTooltip>

      <span className="pipeline-arrow" aria-hidden="true">→</span>

      <StudioTooltip
        title="2. Pilha de LoRAs"
        text={
          hasLoraMismatch
            ? "Atenção: há LoRA incompatível com o motor atual. Clique para revisar na seção LoRAs."
            : "LoRAs herdadas (Estilo/Personagem/Roupa) e manuais aplicadas ao modelo. Clique para gerenciar."
        }
        alwaysShow={hasLoraMismatch}
      >
        <button
          type="button"
          className={`pipeline-chip ${activeLoraCount > 0 ? "enabled" : ""} ${
            hasLoraMismatch ? "warn" : ""
          } ${activeSection === "loras" ? "focused" : ""}`}
          onClick={() => onSelectSection("loras")}
        >
          <span className={`pipeline-dot ${hasLoraMismatch ? "warn" : activeLoraCount > 0 ? "ok" : "off"}`} />
          <span className="pipeline-name">LoRAs</span>
          <span className="pipeline-meta tabular-nums">({activeLoraCount})</span>
        </button>
      </StudioTooltip>

      <span className="pipeline-arrow" aria-hidden="true">→</span>

      <StudioTooltip title="3. Referências (IP-Adapter & ControlNet)" text={refsTooltipText}>
        <button
          type="button"
          className={`pipeline-chip ${refsActiveParts.length > 0 ? "enabled" : ""} ${
            isQwen ? "blocked" : ""
          } ${activeSection === "refs" ? "focused" : ""}`}
          onClick={() => onSelectSection("refs")}
        >
          <span className={`pipeline-dot ${isQwen ? "off" : refsActiveParts.length > 0 ? "ok" : "off"}`} />
          <span className="pipeline-name">Refs</span>
          <span className="pipeline-meta">{refsSummary}</span>
        </button>
      </StudioTooltip>

      <span className="pipeline-arrow" aria-hidden="true">→</span>

      <StudioTooltip
        title="4. ADetailer & SAM"
        text="Refinamento automático de rosto, olhos, mãos e anatomia (até 24 detectores + SAM b/l/h e Cross-Engine SDXL)."
      >
        <button
          type="button"
          className={`pipeline-chip ${activeDetailerCount > 0 ? "enabled" : ""} ${
            activeSection === "detailers" ? "focused" : ""
          }`}
          onClick={() => onSelectSection("detailers")}
        >
          <span className={`pipeline-dot ${activeDetailerCount > 0 ? "ok" : "off"}`} />
          <span className="pipeline-name">Detail</span>
          <span className="pipeline-meta tabular-nums">
            ({activeDetailerCount}
            {activeDetailerCount > 0
              ? ` · ${crossEngineEnabled ? "Cross" : formatSamShort(samModelName)}`
              : ""}
            )
          </span>
        </button>
      </StudioTooltip>

      <span className="pipeline-arrow" aria-hidden="true">→</span>

      <StudioTooltip
        title="5. HiRes Fix / Upscale"
        text="Amplia resolução e refina detalhes com UltimateSDUpscale + ColorMatch opcional."
      >
        <button
          type="button"
          className={`pipeline-chip ${hiresEnabled ? "enabled" : ""} ${
            activeSection === "upscale" ? "focused" : ""
          }`}
          onClick={() => onSelectSection("upscale")}
        >
          <span className={`pipeline-dot ${hiresEnabled ? "ok" : "off"}`} />
          <span className="pipeline-name">Upscale</span>
          <span className="pipeline-meta tabular-nums">
            {hiresEnabled ? `${hiresUpscaleBy.toFixed(1)}x` : "Off"}
          </span>
        </button>
      </StudioTooltip>

      <span className="pipeline-arrow" aria-hidden="true">→</span>

      <StudioTooltip
        title="6. Recorte Sprite PNG (RMBG)"
        text="Remove o fundo automaticamente gerando PNG transparente (RMBG-2.0, BiRefNet-HR, BEN2 ou 1.4)."
      >
        <button
          type="button"
          className={`pipeline-chip ${spriteEnabled ? "enabled" : ""} ${
            activeSection === "rmbg" ? "focused" : ""
          }`}
          onClick={() => onSelectSection("rmbg")}
        >
          <span className={`pipeline-dot ${spriteEnabled ? "ok" : "off"}`} />
          <span className="pipeline-name">RMBG</span>
          <span className="pipeline-meta">
            {spriteEnabled ? formatRmbgBadge(spriteEngine) : "Off"}
          </span>
        </button>
      </StudioTooltip>

      <span className="pipeline-arrow" aria-hidden="true">→</span>

      <StudioTooltip
        title="7. LUT .cube & Acabamento de Cor"
        text="Aplica gradação cinematográfica (.cube), granulação Kodak Portra (Film Grain) e ColorMatch."
      >
        <button
          type="button"
          className={`pipeline-chip ${colorActive ? "enabled" : ""} ${
            activeSection === "lut" ? "focused" : ""
          }`}
          onClick={() => onSelectSection("lut")}
        >
          <span className={`pipeline-dot ${colorActive ? "ok" : "off"}`} />
          <span className="pipeline-name">LUT/Cor</span>
          <span className="pipeline-meta">{colorActive ? colorParts.join("+") : "Off"}</span>
        </button>
      </StudioTooltip>

      <span className="pipeline-arrow" aria-hidden="true">→</span>

      <StudioTooltip
        title="8. Modo Raw / Override"
        text={
          rawOverrideActive
            ? "Atenção: Override manual de Prompt ou Workflow JSON está ATIVO! Clique para revisar ou desligar."
            : "Inspecione o prompt compilado ou envie um workflow JSON customizado diretamente ao ComfyUI."
        }
        alwaysShow={rawOverrideActive}
      >
        <button
          type="button"
          className={`pipeline-chip ${rawOverrideActive ? "warn enabled" : ""} ${
            activeSection === "raw" ? "focused" : ""
          }`}
          onClick={() => onSelectSection("raw")}
        >
          <span className={`pipeline-dot ${rawOverrideActive ? "warn" : "off"}`} />
          <span className="pipeline-name">Raw</span>
          {rawOverrideActive && <span className="pipeline-meta">ON</span>}
        </button>
      </StudioTooltip>
    </div>
  );
};
