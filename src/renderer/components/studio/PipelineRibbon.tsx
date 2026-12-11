import React from "react";
import { AppLanguage, ModelFamily, SpriteRemoverConfig } from "../../../shared/types";
import { translate, useI18n } from "../../i18n";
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

export function estimatePipelineLoad(
  input: PipelineLoadInput,
  lang: AppLanguage = "en"
): PipelineLoadEstimate {
  const tr = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);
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
    reasons.push(tr("pipeline.load.reason.qwen"));
  } else if (isZImage) {
    score += 2;
    reasons.push(tr("pipeline.load.reason.zimage"));
  } else if (isAnima) {
    score += 2;
    reasons.push(tr("pipeline.load.reason.anima"));
  }

  if (input.activeDetailerCount > 0) {
    if (input.activeDetailerCount >= 3) {
      score += 2;
      reasons.push(tr("pipeline.load.reason.detailersMany", { count: input.activeDetailerCount }));
    } else {
      score += 1;
      reasons.push(tr("pipeline.load.reason.detailersFew", { count: input.activeDetailerCount }));
    }
    if (isSamH) {
      score += 3;
      reasons.push(tr("pipeline.load.reason.samH"));
    } else if (isSamL) {
      score += 1;
      reasons.push(tr("pipeline.load.reason.samL"));
    }
    if (input.crossEngineEnabled) {
      score += 3;
      reasons.push(tr("pipeline.load.reason.crossEngine"));
    }
  }

  if (input.hiresEnabled) {
    score += input.hiresUpscaleBy >= 1.8 ? 3 : 2;
    reasons.push(tr("pipeline.load.reason.hires", { scale: input.hiresUpscaleBy.toFixed(1) }));
  }

  if (input.ipAdapterEnabled) {
    score += 1;
    reasons.push(tr("pipeline.load.reason.ipa"));
  }

  if (input.controlNetEnabled) {
    score += 1;
    reasons.push(tr("pipeline.load.reason.cn"));
  }

  if (input.spriteEnabled && !input.spriteUnloadModel) {
    score += 1;
    reasons.push(tr("pipeline.load.reason.rmbgKeep"));
  }

  if (input.width * input.height >= 1344 * 1024) {
    score += 1;
    reasons.push(tr("pipeline.load.reason.highRes", { w: input.width, h: input.height }));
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
      label: tr("pipeline.load.heavy"),
      cssClass: "warn",
      reasons: reasons.length > 0 ? reasons : [tr("pipeline.load.reason.heavyCombo")],
      tip: tr("pipeline.load.tip.heavy")
    };
  }

  if (score >= 2) {
    return {
      level: "moderate",
      label: tr("pipeline.load.moderate"),
      cssClass: "info",
      reasons: reasons.length > 0 ? reasons : [tr("pipeline.load.reason.moderateBase")],
      tip: tr("pipeline.load.tip.moderate")
    };
  }

  return {
    level: "light",
    label: tr("pipeline.load.light"),
    cssClass: "ok",
    reasons:
      reasons.length > 0
        ? reasons
        : [
            `${tr("pipeline.load.reason.baseEngine")}${input.activeLoraCount > 0 ? ` + ${input.activeLoraCount} LoRA(s)` : ""}${
              input.lutEnabled || input.filmGrainEnabled ? tr("pipeline.load.reason.colorLut") : ""
            }${input.spriteEnabled ? tr("pipeline.load.reason.rmbgUnload") : ""}`
          ],
    tip: tr("pipeline.load.tip.light")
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
  const { t } = useI18n();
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
      : t("common.off");

  const refsTooltipText = isQwen
    ? t("pipeline.step3.qwen")
    : isNonSdxl
      ? t("pipeline.step3.nonSdxl", { engine: isZImage ? "Z-Image" : "Anima DiT" })
      : t("pipeline.step3.sdxl");

  const colorParts: string[] = [];
  if (lutEnabled) colorParts.push("LUT");
  if (filmGrainEnabled) colorParts.push("Grain");
  if (colorMatchEnabled) colorParts.push("CM");
  const colorActive = colorParts.length > 0;

  return (
    <div className="pipeline-ribbon" role="toolbar" aria-label={t("pipeline.ariaLabel")}>
      <StudioTooltip
        title={t("pipeline.step1.title")}
        text={t("pipeline.step1.text")}
      >
        <button
          type="button"
          className={`pipeline-chip enabled ${activeSection === "base" ? "focused" : ""}`}
          onClick={() => onSelectSection("base")}
        >
          <span className="pipeline-dot ok" />
          <span className="pipeline-name">{t("pipeline.step1.name")}</span>
          <span className="pipeline-meta tabular-nums">{baseSummary}</span>
        </button>
      </StudioTooltip>

      <span className="pipeline-arrow" aria-hidden="true">→</span>

      <StudioTooltip
        title={t("pipeline.step2.title")}
        text={hasLoraMismatch ? t("pipeline.step2.mismatch") : t("pipeline.step2.text")}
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
          <span className="pipeline-name">{t("pipeline.step2.name")}</span>
          <span className="pipeline-meta tabular-nums">({activeLoraCount})</span>
        </button>
      </StudioTooltip>

      <span className="pipeline-arrow" aria-hidden="true">→</span>

      <StudioTooltip title={t("pipeline.step3.title")} text={refsTooltipText}>
        <button
          type="button"
          className={`pipeline-chip ${refsActiveParts.length > 0 ? "enabled" : ""} ${
            isQwen ? "blocked" : ""
          } ${activeSection === "refs" ? "focused" : ""}`}
          onClick={() => onSelectSection("refs")}
        >
          <span className={`pipeline-dot ${isQwen ? "off" : refsActiveParts.length > 0 ? "ok" : "off"}`} />
          <span className="pipeline-name">{t("pipeline.step3.name")}</span>
          <span className="pipeline-meta">{refsSummary}</span>
        </button>
      </StudioTooltip>

      <span className="pipeline-arrow" aria-hidden="true">→</span>

      <StudioTooltip
        title={t("pipeline.step4.title")}
        text={t("pipeline.step4.text")}
      >
        <button
          type="button"
          className={`pipeline-chip ${activeDetailerCount > 0 ? "enabled" : ""} ${
            activeSection === "detailers" ? "focused" : ""
          }`}
          onClick={() => onSelectSection("detailers")}
        >
          <span className={`pipeline-dot ${activeDetailerCount > 0 ? "ok" : "off"}`} />
          <span className="pipeline-name">{t("pipeline.step4.name")}</span>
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
        title={t("pipeline.step5.title")}
        text={t("pipeline.step5.text")}
      >
        <button
          type="button"
          className={`pipeline-chip ${hiresEnabled ? "enabled" : ""} ${
            activeSection === "upscale" ? "focused" : ""
          }`}
          onClick={() => onSelectSection("upscale")}
        >
          <span className={`pipeline-dot ${hiresEnabled ? "ok" : "off"}`} />
          <span className="pipeline-name">{t("pipeline.step5.name")}</span>
          <span className="pipeline-meta tabular-nums">
            {hiresEnabled ? `${hiresUpscaleBy.toFixed(1)}x` : t("common.off")}
          </span>
        </button>
      </StudioTooltip>

      <span className="pipeline-arrow" aria-hidden="true">→</span>

      <StudioTooltip
        title={t("pipeline.step6.title")}
        text={t("pipeline.step6.text")}
      >
        <button
          type="button"
          className={`pipeline-chip ${spriteEnabled ? "enabled" : ""} ${
            activeSection === "rmbg" ? "focused" : ""
          }`}
          onClick={() => onSelectSection("rmbg")}
        >
          <span className={`pipeline-dot ${spriteEnabled ? "ok" : "off"}`} />
          <span className="pipeline-name">{t("pipeline.step6.name")}</span>
          <span className="pipeline-meta">
            {spriteEnabled ? formatRmbgBadge(spriteEngine) : t("common.off")}
          </span>
        </button>
      </StudioTooltip>

      <span className="pipeline-arrow" aria-hidden="true">→</span>

      <StudioTooltip
        title={t("pipeline.step7.title")}
        text={t("pipeline.step7.text")}
      >
        <button
          type="button"
          className={`pipeline-chip ${colorActive ? "enabled" : ""} ${
            activeSection === "lut" ? "focused" : ""
          }`}
          onClick={() => onSelectSection("lut")}
        >
          <span className={`pipeline-dot ${colorActive ? "ok" : "off"}`} />
          <span className="pipeline-name">{t("pipeline.step7.name")}</span>
          <span className="pipeline-meta">{colorActive ? colorParts.join("+") : t("common.off")}</span>
        </button>
      </StudioTooltip>

      <span className="pipeline-arrow" aria-hidden="true">→</span>

      <StudioTooltip
        title={t("pipeline.step8.title")}
        text={rawOverrideActive ? t("pipeline.step8.active") : t("pipeline.step8.text")}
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
          <span className="pipeline-name">{t("pipeline.step8.name")}</span>
          {rawOverrideActive && <span className="pipeline-meta">{t("common.on")}</span>}
        </button>
      </StudioTooltip>
    </div>
  );
};
