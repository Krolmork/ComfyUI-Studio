import React from "react";
import type {
  LutCatalogItem,
  ProjectFinishingConfig,
  UpscalerCatalogItem
} from "../../../shared/types";
import { useI18n } from "../../i18n";
import { StudioTooltip } from "../common/StudioTooltip";

interface ProjectFinishingControlsProps {
  value: ProjectFinishingConfig;
  onChange: (next: ProjectFinishingConfig) => void;
  availableSams: string[];
  availableUpscalers: string[];
  upscalersCatalog?: UpscalerCatalogItem[];
  availableLuts: string[];
  lutsCatalog: LutCatalogItem[];
  isEntityOverride?: boolean;
  projectDefaults?: ProjectFinishingConfig;
}

const DEFAULT_SAMS = [
  "sam_vit_b_01ec64.pth",
  "sam_vit_l_0b3195.pth",
  "sam_vit_h_4b8939.pth"
];

const DEFAULT_UPSCALERS = [
  "2xNomosUni_span_multijpg.safetensors",
  "4x_IllustrationJaNai_V1_ESRGAN_135k.pth",
  "4x-UltraSharpV2.safetensors",
  "4xNomos2_hq_dat2.safetensors"
];

export const ProjectFinishingControls: React.FC<ProjectFinishingControlsProps> = ({
  value,
  onChange,
  availableSams,
  availableUpscalers,
  upscalersCatalog = [],
  availableLuts,
  lutsCatalog,
  isEntityOverride = false,
  projectDefaults
}) => {
  const { bi } = useI18n();
  const samOptions = Array.from(new Set([...DEFAULT_SAMS, ...availableSams])).filter(Boolean);
  const upscalerOptions = Array.from(
    new Set([
      ...upscalersCatalog.map((u) => u.modelName),
      ...availableUpscalers,
      ...DEFAULT_UPSCALERS
    ])
  ).filter(Boolean);

  const lutOptions: Array<{ fileName: string; label: string }> = [];
  const seenLut = new Set<string>();
  for (const item of lutsCatalog) {
    if (!seenLut.has(item.fileName)) {
      seenLut.add(item.fileName);
      lutOptions.push({ fileName: item.fileName, label: `${item.label} (${item.fileName})` });
    }
  }
  for (const fn of availableLuts) {
    if (!seenLut.has(fn)) {
      seenLut.add(fn);
      lutOptions.push({ fileName: fn, label: fn });
    }
  }

  const update = (patch: Partial<ProjectFinishingConfig>) => {
    onChange({ ...value, ...patch });
  };

  return (
    <div className="proj-finishing-box">
      <div className="proj-finishing-head">
        <strong>
          {isEntityOverride
            ? bi(
                "Finishing Override (Optional — Detailers / Upscaler / LUT)",
                "Acabamento Override (Opcional — Detailers / Upscaler / LUT)"
              )
            : bi(
                "Project Default Finishing (Detailers / HiRes Upscaler / LUT)",
                "Acabamento Padrão do Projeto (Detailers / HiRes Upscaler / LUT)"
              )}
        </strong>
        {isEntityOverride && (
          <button
            type="button"
            className="small"
            onClick={() => onChange({})}
            title={bi(
              "Clear overrides and inherit project default finishing",
              "Limpar overrides e herdar o acabamento padrão do projeto"
            )}
          >
            {bi("Inherit from Project", "Herdar do Projeto")}
          </button>
        )}
      </div>

      <div className="proj-finishing-checks">
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={Boolean(value.enableFaceDetailer ?? projectDefaults?.enableFaceDetailer ?? true)}
            onChange={(e) => update({ enableFaceDetailer: e.target.checked })}
          />
          <span>{bi("FaceDetailer (Face)", "FaceDetailer (Rosto)")}</span>
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={Boolean(value.enableEyeDetailer ?? projectDefaults?.enableEyeDetailer ?? false)}
            onChange={(e) => update({ enableEyeDetailer: e.target.checked })}
          />
          <span>{bi("EyeDetailer (Eyes)", "EyeDetailer (Olhos)")}</span>
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={Boolean(value.enableHandDetailer ?? projectDefaults?.enableHandDetailer ?? false)}
            onChange={(e) => update({ enableHandDetailer: e.target.checked })}
          />
          <span>{bi("HandDetailer (Hands)", "HandDetailer (Mãos)")}</span>
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={Boolean(value.enableHiresUpscale ?? projectDefaults?.enableHiresUpscale ?? false)}
            onChange={(e) => update({ enableHiresUpscale: e.target.checked })}
          />
          <span>HiRes Upscale</span>
        </label>
      </div>

      <div className="row-3">
        <div className="field">
          <StudioTooltip tooltipKey="param_sam">
            <label>{bi("SAM Loader (for BBOX)", "SAM Loader (p/ BBOX)")}</label>
          </StudioTooltip>
          <select
            value={value.samModel ?? ""}
            onChange={(e) => update({ samModel: e.target.value || undefined })}
          >
            <option value="">
              {isEntityOverride && projectDefaults?.samModel
                ? `${bi("Inherit", "Herdar")} (${projectDefaults.samModel})`
                : bi("Safe Default (sam_vit_b_01ec64.pth)", "Padrão Seguro (sam_vit_b_01ec64.pth)")}
            </option>
            {samOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <StudioTooltip tooltipKey="param_hires">
            <label>{bi("Upscaler Model", "Modelo Upscaler")}</label>
          </StudioTooltip>
          <select
            value={value.upscalerModel ?? ""}
            onChange={(e) => update({ upscalerModel: e.target.value || undefined })}
          >
            <option value="">
              {isEntityOverride && projectDefaults?.upscalerModel
                ? `${bi("Inherit", "Herdar")} (${projectDefaults.upscalerModel})`
                : bi("Style Default", "Automático do Estilo")}
            </option>
            {upscalerOptions.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>
            {bi("Upscale Factor", "Fator Upscale")} ({(value.upscaleBy ?? projectDefaults?.upscaleBy ?? 1.5).toFixed(2)}x)
          </label>
          <input
            type="range"
            min={1.1}
            max={2.0}
            step={0.1}
            value={value.upscaleBy ?? projectDefaults?.upscaleBy ?? 1.5}
            onChange={(e) => update({ upscaleBy: Number(e.target.value) })}
          />
        </div>
      </div>

      <div className="row-2">
        <div className="field">
          <StudioTooltip tooltipKey="param_lut">
            <label>{bi(".cube LUT (Scenery / Portraits)", "LUT .cube (Cenários / Retratos)")}</label>
          </StudioTooltip>
          <select
            value={value.lutName ?? ""}
            onChange={(e) => update({ lutName: e.target.value || undefined })}
          >
            <option value="">
              {isEntityOverride && projectDefaults?.lutName
                ? `${bi("Inherit", "Herdar")} (${projectDefaults.lutName})`
                : bi("No LUT", "Sem LUT")}
            </option>
            {lutOptions.map((item) => (
              <option key={item.fileName} value={item.fileName}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>
            {bi("LUT Strength", "Força da LUT")} ({Math.round((value.lutStrength ?? projectDefaults?.lutStrength ?? 0.55) * 100)}%)
          </label>
          <input
            type="range"
            min={0.1}
            max={1.0}
            step={0.05}
            value={value.lutStrength ?? projectDefaults?.lutStrength ?? 0.55}
            onChange={(e) => update({ lutStrength: Number(e.target.value) })}
          />
        </div>
      </div>
    </div>
  );
};
