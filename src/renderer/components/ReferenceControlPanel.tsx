import React, { useEffect, useMemo, useState } from "react";
import {
  checkIpAdapterCompatibility,
  CONTROLNET_PREPROCESSOR_GUIDES,
  getIpAdapterModelGuide,
  IPADAPTER_WEIGHT_TYPE_GUIDES
} from "../../shared/guides";
import {
  ControlNetCatalogItem,
  ControlNetConfig,
  FaceRefMode,
  IpAdapterCatalogItem,
  IpAdapterConfig,
  ModelFamily,
  ModelPatchCatalogItem,
  WorkMode
} from "../../shared/types";
import { getTooltip } from "../data/tooltips";
import { useI18n } from "../i18n";
import { StudioTooltip } from "./common/StudioTooltip";

export function suggestClipVisionForIpAdapter(
  ipAdapterModel: string,
  clipVisions: string[],
  ipAdapterCatalog?: IpAdapterCatalogItem[]
): string {
  if (clipVisions.length === 0) return "";
  const lower = (ipAdapterModel || "").toLowerCase();

  if (ipAdapterCatalog && ipAdapterCatalog.length > 0) {
    const entry = ipAdapterCatalog.find((item) => item.modelName.toLowerCase() === lower);
    if (entry?.requiredClipVision) {
      const exact = clipVisions.find((c) => c === entry.requiredClipVision);
      if (exact) return exact;
      const ci = clipVisions.find((c) => c.toLowerCase() === entry.requiredClipVision.toLowerCase());
      if (ci) return ci;
    }
  }

  if (/noob|bigg|big_g|mark1/.test(lower)) {
    const bigG = clipVisions.find((c) => /bigg|big-g|big_g/i.test(c));
    if (bigG) return bigG;
  }
  if (/vit-h|vith|plus-face|plus_sdxl|_sdxl_vit-h/.test(lower)) {
    const vitH = clipVisions.find((c) => /vit-h|vith/i.test(c));
    if (vitH) return vitH;
  }
  return clipVisions[0];
}

function getClipVisionShortLabel(
  clipVisionName: string,
  ipAdapterModel: string,
  ipAdapterCatalog?: IpAdapterCatalogItem[]
): string {
  const entry = ipAdapterCatalog?.find(
    (item) => item.modelName.toLowerCase() === (ipAdapterModel || "").toLowerCase()
  );
  if (entry?.clipVisionShort) return entry.clipVisionShort;
  const combined = `${clipVisionName} ${ipAdapterModel}`.toLowerCase();
  if (/bigg|big-g|big_g|noob|mark1/.test(combined)) return "CLIP-ViT-bigG";
  if (/vit-h|vith|plus-face|plus_sdxl/.test(combined)) return "CLIP-ViT-H";
  return clipVisionName || "Auto";
}

function getControlNetBadge(modelName: string, catalogItem?: ControlNetCatalogItem): string {
  if (catalogItem?.badge) return catalogItem.badge;
  const lower = modelName.toLowerCase();
  if (/promax|union/.test(lower)) return "ProMax Union";
  if (/openpose|pose/.test(lower)) return "NoobAI Pose";
  if (/depth/.test(lower)) return "NoobAI Depth";
  if (/lineart/.test(lower)) return "NoobAI Lineart";
  if (/canny/.test(lower)) return "NoobAI Canny";
  return "SDXL ControlNet";
}

function getModelPatchBadge(modelName: string, catalogItem?: ModelPatchCatalogItem): string {
  if (catalogItem?.badge) return catalogItem.badge;
  const lower = modelName.toLowerCase();
  if (/z-image/.test(lower)) return "8 Steps • Z-Image";
  if (/pose/.test(lower)) return "Anima Pose";
  if (/depth/.test(lower)) return "Anima Depth";
  if (/lineart/.test(lower)) return "Anima Lineart";
  if (/scribble/.test(lower)) return "Anima Scribble";
  if (/inpaint/.test(lower)) return "Anima Inpainting v2";
  if (/any/.test(lower)) return "Anima Any v2";
  return "Model Patch";
}

function inferUnionTypeFromPreprocessor(preprocessor: string): string {
  switch (preprocessor) {
    case "DWPreprocessor":
    case "OpenposePreprocessor":
      return "openpose";
    case "DepthAnythingV2Preprocessor":
    case "DepthAnythingPreprocessor":
      return "depth";
    case "CannyEdgePreprocessor":
    case "LineArtPreprocessor":
    case "AnimeLineArtPreprocessor":
      return "canny/lineart/anime_lineart/mlsd";
    default:
      return "auto";
  }
}

const PREPROCESSOR_LABELS: Record<string, string> = {
  none: "Nenhum (Imagem já pronta)",
  DWPreprocessor: "DWPose (Corpo + Mãos + Rosto — Recomendado)",
  OpenposePreprocessor: "OpenPose (Esqueleto Clássico)",
  CannyEdgePreprocessor: "Canny (Bordas / Contornos)",
  DepthAnythingV2Preprocessor: "Depth Anything V2 (Profundidade)",
  DepthAnythingPreprocessor: "Depth Anything V1 (Profundidade)",
  LineArtPreprocessor: "LineArt (Traço Realista)",
  AnimeLineArtPreprocessor: "Anime LineArt (Traço Anime)"
};

const UNION_TYPE_LABELS: Record<string, string> = {
  auto: "auto (Detecção automática)",
  openpose: "openpose (Pose / Esqueleto)",
  depth: "depth (Profundidade)",
  "canny/lineart/anime_lineart/mlsd": "canny / lineart / anime_lineart",
  "hed/pidi/scribble/ted": "hed / pidi / scribble / ted",
  normal: "normal (Mapa Normal)",
  segment: "segment (Segmentação)",
  tile: "tile (Detalhamento / Upscale)",
  repaint: "repaint (Inpaint / Outpaint)"
};

interface Props {
  workMode: WorkMode;
  activeFamily: ModelFamily;
  isAnimaMode?: boolean;
  recommendedIpAdapter?: { modelName: string; clipVisionName: string };
  ipAdapter: IpAdapterConfig;
  onChangeIpAdapter: (next: IpAdapterConfig) => void;
  ipAdapterAvailable: boolean;
  ipAdapters: string[];
  clipVisions: string[];
  ipAdapterWeightTypes: string[];
  ipAdapterCatalog?: IpAdapterCatalogItem[];
  characterFaceRef?: string;
  characterName?: string;
  stageFaceRefCount: number;
  controlNet: ControlNetConfig;
  onChangeControlNet: (next: ControlNetConfig) => void;
  controlNetAvailable: boolean;
  controlNets: string[];
  modelPatches: string[];
  hasZImageFunControlnet: boolean;
  hasAnimaLLLiteApply: boolean;
  controlNetCatalog?: ControlNetCatalogItem[];
  modelPatchesCatalog?: ModelPatchCatalogItem[];
  controlNetPreprocessors: string[];
  unionControlNetAvailable: boolean;
  unionControlNetTypes: string[];
  adetailerActive: boolean;
}

export const ReferenceControlPanel: React.FC<Props> = ({
  workMode,
  activeFamily,
  isAnimaMode = false,
  recommendedIpAdapter,
  ipAdapter,
  onChangeIpAdapter,
  ipAdapterAvailable,
  ipAdapters,
  clipVisions,
  ipAdapterWeightTypes,
  ipAdapterCatalog = [],
  characterFaceRef,
  characterName,
  stageFaceRefCount,
  controlNet,
  onChangeControlNet,
  controlNetAvailable,
  controlNets,
  modelPatches,
  hasZImageFunControlnet,
  hasAnimaLLLiteApply,
  controlNetCatalog = [],
  modelPatchesCatalog = [],
  controlNetPreprocessors,
  unionControlNetAvailable,
  unionControlNetTypes,
  adetailerActive
}) => {
  const { lang, t } = useI18n();
  const tip = (key: string) => getTooltip(key, lang);
  const getPrepLabel = (prep: string) => {
    const k = `refs.prep.${prep}`;
    const res = t(k);
    return res === k ? PREPROCESSOR_LABELS[prep] ?? prep : res;
  };
  const getUnionLabel = (ut: string) => {
    const mapKey: Record<string, string> = {
      auto: "refs.union.auto",
      openpose: "refs.union.openpose",
      depth: "refs.union.depth",
      "canny/lineart/anime_lineart/mlsd": "refs.union.canny",
      "hed/pidi/scribble/ted": "refs.union.hed",
      normal: "refs.union.normal",
      segment: "refs.union.segment",
      tile: "refs.union.tile",
      repaint: "refs.union.repaint"
    };
    return mapKey[ut] ? t(mapKey[ut]) : UNION_TYPE_LABELS[ut] ?? ut;
  };
  const [ipaPreview, setIpaPreview] = useState<string | null>(null);
  const [cnPreview, setCnPreview] = useState<string | null>(null);
  const [cnDragging, setCnDragging] = useState(false);

  const isZImageActive = activeFamily === "zimage";
  const isQwenEditActive = activeFamily === "qwen_edit";
  const isAnimaActive = activeFamily === "anima" || (isAnimaMode && !isZImageActive && !isQwenEditActive);
  const isNonSdxlActive = isAnimaActive || isZImageActive || isQwenEditActive;

  const activeNonSdxlName = isZImageActive
    ? "Z-Image Turbo"
    : isQwenEditActive
      ? "Qwen-Image-Edit (GGUF)"
      : "Anima DiT";

  const effectiveIpaPath =
    workMode === "solo"
      ? ipAdapter.imagePath?.trim() || characterFaceRef?.trim() || ""
      : ipAdapter.imagePath?.trim() || "";

  useEffect(() => {
    let active = true;
    if (!effectiveIpaPath) {
      setIpaPreview(null);
      return;
    }
    void window.studioAPI.resolveRefPreview(effectiveIpaPath).then((res) => {
      if (active) setIpaPreview(res?.previewDataUrl ?? null);
    });
    return () => {
      active = false;
    };
  }, [effectiveIpaPath]);

  useEffect(() => {
    let active = true;
    if (!controlNet.imagePath?.trim()) {
      setCnPreview(null);
      return;
    }
    void window.studioAPI.resolveRefPreview(controlNet.imagePath).then((res) => {
      if (active) setCnPreview(res?.previewDataUrl ?? null);
    });
    return () => {
      active = false;
    };
  }, [controlNet.imagePath]);

  // === Catálogo e lista filtrada por motor ativo ===
  const zImagePatches = useMemo(() => {
    const installed = modelPatches.filter((p) => /z-image|fun-controlnet/i.test(p));
    if (installed.length > 0) return installed;
    return modelPatchesCatalog
      .filter((item) => item.targetEngine === "z_image")
      .map((item) => item.modelName);
  }, [modelPatches, modelPatchesCatalog]);

  const animaPatches = useMemo(() => {
    const installed = modelPatches.filter((p) => /anima-lllite/i.test(p));
    if (installed.length > 0) return installed;
    return modelPatchesCatalog
      .filter((item) => item.targetEngine === "anima")
      .map((item) => item.modelName);
  }, [modelPatches, modelPatchesCatalog]);

  const sdxlControlNetOptions = useMemo(() => {
    const list = controlNets.length > 0 ? controlNets : controlNetCatalog.map((c) => c.modelName);
    if (activeFamily === "pony") {
      // Destaca ProMax primeiro para Pony V6
      return [...list].sort((a, b) => {
        const aPro = /promax|union/i.test(a) ? 0 : 1;
        const bPro = /promax|union/i.test(b) ? 0 : 1;
        return aPro - bPro;
      });
    }
    if (activeFamily === "noobai") {
      // Destaca os 4 NoobAI primeiro para NoobAI V-Pred
      return [...list].sort((a, b) => {
        const aNoob = /noob|openpose_pre/i.test(a) ? 0 : 1;
        const bNoob = /noob|openpose_pre/i.test(b) ? 0 : 1;
        return aNoob - bNoob;
      });
    }
    return list;
  }, [controlNets, controlNetCatalog, activeFamily]);

  const activeControlOptions = isZImageActive
    ? zImagePatches
    : isAnimaActive
      ? animaPatches
      : isQwenEditActive
        ? []
        : sdxlControlNetOptions;

  const isControlModeAvailable = isQwenEditActive
    ? false
    : isZImageActive
      ? hasZImageFunControlnet && zImagePatches.length > 0
      : isAnimaActive
        ? hasAnimaLLLiteApply && animaPatches.length > 0
        : controlNetAvailable;

  const selectedSdxlCatalog = useMemo(
    () =>
      controlNetCatalog.find(
        (c) => c.modelName.toLowerCase() === (controlNet.modelName || "").toLowerCase()
      ),
    [controlNetCatalog, controlNet.modelName]
  );

  const selectedPatchCatalog = useMemo(
    () =>
      modelPatchesCatalog.find(
        (c) => c.modelName.toLowerCase() === (controlNet.modelName || "").toLowerCase()
      ),
    [modelPatchesCatalog, controlNet.modelName]
  );

  const selectedIpCatalog = useMemo(
    () =>
      ipAdapterCatalog.find(
        (c) => c.modelName.toLowerCase() === (ipAdapter.modelName || "").toLowerCase()
      ),
    [ipAdapterCatalog, ipAdapter.modelName]
  );

  const pairedClipShort = getClipVisionShortLabel(
    ipAdapter.clipVisionName,
    ipAdapter.modelName,
    ipAdapterCatalog
  );

  const handlePickIpAdapterImage = async () => {
    const res = await window.studioAPI.pickAndSaveRefImage("ipadapter_ref");
    if (res) {
      setIpaPreview(res.previewDataUrl);
      onChangeIpAdapter({ ...ipAdapter, imagePath: res.relativePath });
    }
  };

  const handlePickControlNetImage = async () => {
    const res = await window.studioAPI.pickAndSaveRefImage("controlnet_guide");
    if (res) {
      setCnPreview(res.previewDataUrl);
      onChangeControlNet({ ...controlNet, imagePath: res.relativePath });
    }
  };

  const handleDropControlNet = async (ev: React.DragEvent) => {
    ev.preventDefault();
    setCnDragging(false);
    const file = ev.dataTransfer.files?.[0] as (File & { path?: string }) | undefined;
    if (!file) return;
    if (file.path) {
      const res = await window.studioAPI.saveRefImageFromPath(file.path, "controlnet_guide");
      if (res) {
        setCnPreview(res.previewDataUrl);
        onChangeControlNet({ ...controlNet, imagePath: res.relativePath });
      }
    }
  };

  const handleAutoSelectControlNet = () => {
    const prep = controlNet.preprocessor || "none";
    if (isZImageActive) {
      const zPatch = zImagePatches[0];
      if (!zPatch) return;
      const cat = modelPatchesCatalog.find((c) => c.modelName === zPatch);
      onChangeControlNet({
        ...controlNet,
        modelName: zPatch,
        strength: cat?.recommendedStrength ?? 0.75
      });
      return;
    }

    if (isAnimaActive) {
      let desiredRegex = /anima-lllite-pose/i;
      if (prep === "DepthAnythingV2Preprocessor" || prep === "DepthAnythingPreprocessor") {
        desiredRegex = /anima-lllite-depth/i;
      } else if (prep === "AnimeLineArtPreprocessor" || prep === "LineArtPreprocessor") {
        desiredRegex = /anima-lllite-lineart/i;
      } else if (prep === "CannyEdgePreprocessor") {
        desiredRegex = /anima-lllite-any/i;
      }
      const picked =
        animaPatches.find((p) => desiredRegex.test(p)) ??
        animaPatches.find((p) => /anima-lllite-pose/i.test(p)) ??
        animaPatches[0];
      if (!picked) return;
      const cat = modelPatchesCatalog.find((c) => c.modelName === picked);
      onChangeControlNet({
        ...controlNet,
        modelName: picked,
        strength: cat?.recommendedStrength ?? 0.8
      });
      return;
    }

    // SDXL / Pony / Illustrious / NoobAI
    const proMax = sdxlControlNetOptions.find((c) => /promax|union/i.test(c));
    let picked = proMax ?? sdxlControlNetOptions[0] ?? controlNet.modelName;

    if (activeFamily === "noobai" || activeFamily === "illustrious") {
      const poseModel = sdxlControlNetOptions.find((c) => /openpose_pre/i.test(c));
      const depthModel = sdxlControlNetOptions.find((c) => /noob.*depth/i.test(c));
      const lineartModel = sdxlControlNetOptions.find((c) => /noob.*lineart/i.test(c));
      const cannyModel = sdxlControlNetOptions.find((c) => /noob.*canny/i.test(c));

      if ((prep === "DWPreprocessor" || prep === "OpenposePreprocessor") && poseModel) {
        picked = poseModel;
      } else if (
        (prep === "DepthAnythingV2Preprocessor" || prep === "DepthAnythingPreprocessor") &&
        depthModel
      ) {
        picked = depthModel;
      } else if (
        (prep === "AnimeLineArtPreprocessor" || prep === "LineArtPreprocessor") &&
        lineartModel
      ) {
        picked = lineartModel;
      } else if (prep === "CannyEdgePreprocessor" && cannyModel) {
        picked = cannyModel;
      } else if (activeFamily === "noobai" && poseModel) {
        picked = poseModel;
      } else if (proMax) {
        picked = proMax;
      }
    }

    const cat = controlNetCatalog.find((c) => c.modelName === picked);
    const nextUnionType =
      cat?.needsUnionTypeNode || /promax|union/i.test(picked)
        ? inferUnionTypeFromPreprocessor(prep)
        : "auto";
    onChangeControlNet({
      ...controlNet,
      modelName: picked,
      unionType: nextUnionType,
      strength: cat?.recommendedStrength ?? 0.75
    });
  };

  const isUnionModel = !isNonSdxlActive && /promax|union/i.test(controlNet.modelName || "");
  const showVramWarning =
    !isNonSdxlActive && ipAdapter.enabled && (controlNet.enabled || adetailerActive);

  const ipaModelGuide = getIpAdapterModelGuide(ipAdapter.modelName);
  const ipaCompat = checkIpAdapterCompatibility(
    activeFamily,
    ipAdapter.modelName,
    ipAdapter.clipVisionName
  );
  const weightTypeGuide = IPADAPTER_WEIGHT_TYPE_GUIDES[ipAdapter.weightType];
  const cnPrepGuide =
    CONTROLNET_PREPROCESSOR_GUIDES[controlNet.preprocessor] ??
    CONTROLNET_PREPROCESSOR_GUIDES.none;

  const handleApplyRecommendedIpAdapter = () => {
    const desiredModel = recommendedIpAdapter?.modelName || ipaCompat.recommendedModel;
    const desiredClip = recommendedIpAdapter?.clipVisionName || ipaCompat.recommendedClip;
    const matchedModel =
      ipAdapters.find((m) => m === desiredModel) ??
      ipAdapters.find((m) =>
        activeFamily === "illustrious" || activeFamily === "noobai"
          ? /noob|mark1/i.test(m)
          : /plus-face|plus_sdxl/i.test(m)
      ) ??
      ipAdapter.modelName;
    const matchedClip =
      clipVisions.find((c) => c === desiredClip) ??
      suggestClipVisionForIpAdapter(matchedModel, clipVisions, ipAdapterCatalog) ??
      ipAdapter.clipVisionName;
    onChangeIpAdapter({
      ...ipAdapter,
      modelName: matchedModel,
      clipVisionName: matchedClip
    });
  };

  const controlSectionTitle = isZImageActive
    ? t("refs.cn.titleZimage")
    : isAnimaActive
      ? t("refs.cn.titleAnima")
      : isQwenEditActive
        ? t("refs.cn.titleQwen")
        : t("refs.cn.titleSdxl");

  const controlHeaderBadge = isQwenEditActive
    ? t("refs.cn.badgeQwen")
    : isZImageActive
      ? isControlModeAvailable
        ? "8 Steps • Z-Image"
        : t("refs.cn.badgePatchMissing")
      : isAnimaActive
        ? hasAnimaLLLiteApply
          ? t("refs.cn.badgeAnimaPatches", { count: animaPatches.length })
          : t("refs.cn.badgeNodeMissing")
        : controlNetAvailable
          ? t("common.modelsCount", { count: sdxlControlNetOptions.length })
          : t("common.unavailable");

  const activeControlValue = activeControlOptions.includes(controlNet.modelName)
    ? controlNet.modelName
    : activeControlOptions[0] ?? controlNet.modelName;

  const recommendationHint =
    activeFamily === "pony"
      ? t("refs.cn.recPony")
      : activeFamily === "noobai"
        ? t("refs.cn.recNoob")
        : activeFamily === "illustrious"
          ? t("refs.cn.recIllustrious")
          : isZImageActive
            ? t("refs.cn.recZimage")
            : isAnimaActive
              ? t("refs.cn.recAnima")
              : "";

  return (
    <>
      {/* ============================================================
          CARTÃO 1 — IP-ADAPTER (COM TRAVA DE SEGURANÇA POR MOTOR)
         ============================================================ */}
      <div className="section-card">
        <div className="section-header">
          <StudioTooltip title={tip("param_ipadapter").title} text={tip("param_ipadapter").text}>
            <span className="section-title">{t("refs.ipa.title")}</span>
          </StudioTooltip>
          {isNonSdxlActive ? (
            <span className="pp-node-pill off">{t("refs.ipa.sdxlOnly")}</span>
          ) : (
            <span className={`pp-node-pill ${ipAdapterAvailable ? "" : "off"}`}>
              {ipAdapterAvailable ? t("common.modelsCount", { count: ipAdapters.length }) : t("common.unavailable")}
            </span>
          )}
        </div>

        {isNonSdxlActive ? (
          <div className="ref-hint" style={{ padding: "4px 2px", lineHeight: 1.45 }}>
            {t("refs.ipa.nonSdxlHint", { engine: activeNonSdxlName })}
          </div>
        ) : (
          <>
            {!ipAdapterAvailable && (
              <div className="pp-warning">{t("refs.ipa.nodesMissing")}</div>
            )}

            <label className={`checkbox-row ${!ipAdapterAvailable ? "disabled-label" : ""}`}>
              <input
                type="checkbox"
                disabled={!ipAdapterAvailable}
                checked={ipAdapterAvailable && ipAdapter.enabled}
                onChange={(e) => onChangeIpAdapter({ ...ipAdapter, enabled: e.target.checked })}
              />
              <span>{t("refs.ipa.enable")}</span>
            </label>

            {showVramWarning && (
              <div className="pp-warning">
                {t("refs.ipa.vramWarn", {
                  others: [controlNet.enabled ? "ControlNet" : "", adetailerActive ? "ADetailer" : ""]
                    .filter(Boolean)
                    .join(" + ")
                })}
              </div>
            )}

            {ipAdapterAvailable && ipAdapter.enabled && (
              <div className="pp-subbox">
                <div className="field">
                  <div className="pm-field-head">
                    <label>{t("refs.ipa.modelLabel")}</label>
                    <span className="guide-badge" title={`CLIP Vision: ${ipAdapter.clipVisionName}`}>
                      {t("refs.ipa.autoPaired", { clip: pairedClipShort })}
                    </span>
                  </div>
                  <select
                    value={ipAdapter.modelName}
                    onChange={(e) => {
                      const newModel = e.target.value;
                      const suggestedClip = suggestClipVisionForIpAdapter(
                        newModel,
                        clipVisions,
                        ipAdapterCatalog
                      );
                      onChangeIpAdapter({
                        ...ipAdapter,
                        modelName: newModel,
                        clipVisionName: suggestedClip || ipAdapter.clipVisionName
                      });
                    }}
                  >
                    {ipAdapters.map((m) => {
                      const cat = ipAdapterCatalog.find(
                        (c) => c.modelName.toLowerCase() === m.toLowerCase()
                      );
                      return (
                        <option key={m} value={m}>
                          {cat ? `${cat.label} — ${m}` : m}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="guide-box">
                  <div className="guide-box-head">
                    <strong>{selectedIpCatalog?.label ?? ipaModelGuide.title}</strong>
                    <span className="guide-badge">{t("refs.ipa.autoPaired", { clip: pairedClipShort })}</span>
                  </div>
                  <div>
                    <strong>{t("refs.ipa.bestFor")}</strong>{" "}
                    {selectedIpCatalog?.bestFor ?? ipaModelGuide.whenToUse}
                  </div>
                  <div style={{ fontSize: 11, opacity: 0.85, marginTop: 2 }}>
                    <strong>{t("refs.ipa.reqClip")}</strong>{" "}
                    <code>{selectedIpCatalog?.requiredClipVision ?? ipAdapter.clipVisionName}</code>
                  </div>
                </div>

                <div className="field">
                  <label>{t("refs.ipa.clipLabel")}</label>
                  <select
                    value={ipAdapter.clipVisionName}
                    onChange={(e) =>
                      onChangeIpAdapter({ ...ipAdapter, clipVisionName: e.target.value })
                    }
                  >
                    {clipVisions.map((cv) => (
                      <option key={cv} value={cv}>
                        {cv}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <StudioTooltip title={tip("param_ipadapter_mode").title} text={tip("param_ipadapter_mode").text}>
                    <label>{t("refs.ipa.modeLabel")}</label>
                  </StudioTooltip>
                  <select
                    value={ipAdapter.faceRefMode ?? "full_linear"}
                    onChange={(e) => {
                      const nextMode = e.target.value as FaceRefMode;
                      if (nextMode === "sprite_safe") {
                        onChangeIpAdapter({
                          ...ipAdapter,
                          faceRefMode: "sprite_safe",
                          weight: 0.55,
                          weightType: ipAdapterWeightTypes.includes("weak input")
                            ? "weak input"
                            : ipAdapterWeightTypes.includes("ease in")
                              ? "ease in"
                              : ipAdapter.weightType,
                          startAt: 0.25,
                          endAt: 0.9
                        });
                      } else if (nextMode === "face_detailer_only") {
                        onChangeIpAdapter({
                          ...ipAdapter,
                          faceRefMode: "face_detailer_only",
                          weight: 0.68,
                          weightType: "linear",
                          startAt: 0.0,
                          endAt: 0.85
                        });
                      } else {
                        onChangeIpAdapter({
                          ...ipAdapter,
                          faceRefMode: "full_linear",
                          weight: 0.65,
                          weightType: "linear",
                          startAt: 0.0,
                          endAt: 0.85
                        });
                      }
                    }}
                  >
                    <option value="sprite_safe">{t("refs.ipa.modeSpriteSafe")}</option>
                    <option value="face_detailer_only">{t("refs.ipa.modeFaceOnly")}</option>
                    <option value="full_linear">{t("refs.ipa.modeFullLinear")}</option>
                  </select>
                </div>

                {!ipaCompat.compatible && ipaCompat.warning && (
                  <div className="guide-box guide-warn">
                    <div className="guide-box-head">
                      <strong>{t("refs.ipa.compatWarn", { family: activeFamily.toUpperCase() })}</strong>
                    </div>
                    <div>{ipaCompat.warning}</div>
                    <div style={{ marginTop: 4 }}>
                      <button
                        type="button"
                        className="small primary"
                        onClick={handleApplyRecommendedIpAdapter}
                      >
                        {t("refs.ipa.applyRecommended")}
                      </button>
                    </div>
                  </div>
                )}

                {workMode === "stage2d" ? (
                  <div className="ref-stage-summary">
                    <strong>{t("refs.ipa.stage2dLabel")}</strong>{" "}
                    {stageFaceRefCount > 0
                      ? t("refs.ipa.stage2dCount", { count: stageFaceRefCount })
                      : t("refs.ipa.stage2dNone")}
                  </div>
                ) : null}

                <div className="ref-picker-row">
                  <div className="ref-thumb-box small">
                    {ipaPreview ? <img src={ipaPreview} alt="Ref IP-Adapter" /> : <span>{t("common.noImage")}</span>}
                  </div>
                  <div className="ref-picker-meta">
                    <div className="ref-path-text">
                      {ipAdapter.imagePath
                        ? t("refs.ipa.manualPath", { path: ipAdapter.imagePath })
                        : workMode === "solo" && characterFaceRef
                          ? t("refs.ipa.fromProfile", {
                              name: characterName || "Character",
                              path: characterFaceRef
                            })
                          : t("refs.ipa.noRefSelected")}
                    </div>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                      <button
                        type="button"
                        className="small"
                        onClick={() => void handlePickIpAdapterImage()}
                      >
                        {effectiveIpaPath ? t("refs.ipa.changeImg") : t("refs.ipa.loadImg")}
                      </button>
                      {ipAdapter.imagePath && (
                        <button
                          type="button"
                          className="small"
                          onClick={() => onChangeIpAdapter({ ...ipAdapter, imagePath: undefined })}
                        >
                          {workMode === "solo" && characterFaceRef ? t("refs.ipa.useFromProfile") : t("common.clear")}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="field">
                  <div className="pm-field-head">
                    <label>{t("refs.ipa.weight")}</label>
                    <span className="pm-val">{ipAdapter.weight.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={ipAdapter.weight}
                    onChange={(e) =>
                      onChangeIpAdapter({ ...ipAdapter, weight: Number(e.target.value) })
                    }
                  />
                </div>

                <div className="field">
                  <label>{t("refs.ipa.weightType")}</label>
                  <select
                    value={ipAdapter.weightType}
                    onChange={(e) => onChangeIpAdapter({ ...ipAdapter, weightType: e.target.value })}
                  >
                    {ipAdapterWeightTypes.map((wt) => (
                      <option key={wt} value={wt}>
                        {wt}
                      </option>
                    ))}
                  </select>
                  {weightTypeGuide && (
                    <div className="guide-box">
                      <div className="guide-box-head">
                        <strong>{weightTypeGuide.title}</strong>
                        {weightTypeGuide.badge && (
                          <span className="guide-badge">{weightTypeGuide.badge}</span>
                        )}
                      </div>
                      <div>
                        <strong>{t("refs.ipa.whatItDoes")}</strong> {weightTypeGuide.whatItDoes}
                      </div>
                      <div>
                        <strong>{t("refs.ipa.whenToUse")}</strong> {weightTypeGuide.whenToUse}
                      </div>
                      <div>
                        <strong>{t("refs.ipa.compatibility")}</strong> {weightTypeGuide.compatibility}
                      </div>
                    </div>
                  )}
                </div>

                <div className="row-2">
                  <div className="field">
                    <div className="pm-field-head">
                      <label>{t("refs.ipa.startAt")}</label>
                      <span className="pm-val">{ipAdapter.startAt.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={ipAdapter.startAt}
                      onChange={(e) =>
                        onChangeIpAdapter({ ...ipAdapter, startAt: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <div className="pm-field-head">
                      <label>{t("refs.ipa.endAt")}</label>
                      <span className="pm-val">{ipAdapter.endAt.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={ipAdapter.endAt}
                      onChange={(e) =>
                        onChangeIpAdapter({ ...ipAdapter, endAt: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ============================================================
          CARTÃO 2 — CONTROLNET / MODEL PATCHES MULTI-MOTOR
         ============================================================ */}
      <div className="section-card">
        <div className="section-header">
          <StudioTooltip title={tip("param_controlnet").title} text={tip("param_controlnet").text}>
            <span className="section-title">{controlSectionTitle}</span>
          </StudioTooltip>
          <span className={`pp-node-pill ${isControlModeAvailable ? "" : "off"}`}>
            {controlHeaderBadge}
          </span>
        </div>

        {isQwenEditActive ? (
          <div className="ref-hint" style={{ padding: "4px 2px", lineHeight: 1.45 }}>
            {t("refs.cn.qwenHint")}
          </div>
        ) : (
          <>
            {isAnimaActive && !hasAnimaLLLiteApply && (
              <div className="pp-warning">
                <code>AnimaLLLiteApply</code> — kohya-ss/ComfyUI-Anima-LLLite
              </div>
            )}

            {isZImageActive && !isControlModeAvailable && (
              <div className="pp-warning">
                <code>ZImageFunControlnet</code> / <code>models/model_patches/</code>
              </div>
            )}

            {!isNonSdxlActive && !controlNetAvailable && (
              <div className="pp-warning">
                ControlNetLoader / ControlNetApplyAdvanced ({t("common.unavailable")})
              </div>
            )}

            <label className={`checkbox-row ${!isControlModeAvailable ? "disabled-label" : ""}`}>
              <input
                type="checkbox"
                disabled={!isControlModeAvailable}
                checked={isControlModeAvailable && controlNet.enabled}
                onChange={(e) => {
                  const checked = e.target.checked;
                  const nextModel =
                    checked && activeControlOptions.length > 0 && !activeControlOptions.includes(controlNet.modelName)
                      ? activeControlOptions[0]
                      : controlNet.modelName;
                  onChangeControlNet({ ...controlNet, enabled: checked, modelName: nextModel });
                }}
              />
              <span>{t("refs.cn.enable")}</span>
            </label>

            {isControlModeAvailable && controlNet.enabled && (
              <div className="pp-subbox">
                <div
                  className={`cn-dropzone ${cnDragging ? "dragging" : ""}`}
                  onClick={() => void handlePickControlNetImage()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setCnDragging(true);
                  }}
                  onDragLeave={() => setCnDragging(false)}
                  onDrop={(e) => void handleDropControlNet(e)}
                >
                  <div className="ref-thumb-box small">
                    {cnPreview ? <img src={cnPreview} alt={t("refs.cn.guideImage")} /> : <span>Pose/Ref</span>}
                  </div>
                  <div className="ref-picker-meta">
                    <div className="ref-path-text">
                      {controlNet.imagePath || t("refs.cn.dropHint")}
                    </div>
                    <div className="ref-hint">runtime/data/refs/</div>
                  </div>
                </div>

                {controlNet.imagePath && (
                  <button
                    type="button"
                    className="small"
                    onClick={() => {
                      setCnPreview(null);
                      onChangeControlNet({ ...controlNet, imagePath: undefined });
                    }}
                  >
                    {t("common.remove")}
                  </button>
                )}

                <div className="field">
                  <div className="pm-field-head">
                    <label>{t("refs.cn.modelLabel")}</label>
                    {!isZImageActive && (
                      <button
                        type="button"
                        className="small primary"
                        onClick={handleAutoSelectControlNet}
                      >
                        {t("refs.cn.autoPick")}
                      </button>
                    )}
                    {isZImageActive && <span className="guide-badge">8 Steps • Z-Image</span>}
                  </div>

                  <select
                    value={activeControlValue}
                    onChange={(e) => {
                      const nextModel = e.target.value;
                      const catPatch = modelPatchesCatalog.find(
                        (c) => c.modelName.toLowerCase() === nextModel.toLowerCase()
                      );
                      const catCn = controlNetCatalog.find(
                        (c) => c.modelName.toLowerCase() === nextModel.toLowerCase()
                      );
                      onChangeControlNet({
                        ...controlNet,
                        modelName: nextModel,
                        strength:
                          catPatch?.recommendedStrength ??
                          catCn?.recommendedStrength ??
                          controlNet.strength
                      });
                    }}
                  >
                    {activeControlOptions.map((itemName) => {
                      if (isZImageActive || isAnimaActive) {
                        const cat = modelPatchesCatalog.find(
                          (c) => c.modelName.toLowerCase() === itemName.toLowerCase()
                        );
                        const badge = getModelPatchBadge(itemName, cat);
                        return (
                          <option key={itemName} value={itemName}>
                            [{badge}] {cat?.label ?? itemName}
                          </option>
                        );
                      }
                      const cat = controlNetCatalog.find(
                        (c) => c.modelName.toLowerCase() === itemName.toLowerCase()
                      );
                      const badge = getControlNetBadge(itemName, cat);
                      return (
                        <option key={itemName} value={itemName}>
                          [{badge}] {cat?.label ?? itemName}
                        </option>
                      );
                    })}
                  </select>

                  {recommendationHint && (
                    <div className="ref-hint" style={{ marginTop: 3 }}>
                      {recommendationHint}
                    </div>
                  )}
                </div>

                {(selectedSdxlCatalog || selectedPatchCatalog) && (
                  <div className="guide-box">
                    <div className="guide-box-head">
                      <strong>
                        {isZImageActive || isAnimaActive
                          ? selectedPatchCatalog?.label
                          : selectedSdxlCatalog?.label}
                      </strong>
                      <span className="guide-badge">
                        {isZImageActive || isAnimaActive
                          ? getModelPatchBadge(activeControlValue, selectedPatchCatalog)
                          : getControlNetBadge(activeControlValue, selectedSdxlCatalog)}
                      </span>
                    </div>
                    <div>
                      <strong>{t("refs.ipa.bestFor")}</strong>{" "}
                      {isZImageActive || isAnimaActive
                        ? selectedPatchCatalog?.bestFor
                        : selectedSdxlCatalog?.bestFor}
                    </div>
                    {!isNonSdxlActive && selectedSdxlCatalog?.recommendedEngines?.length ? (
                      <div style={{ fontSize: 11, opacity: 0.85, marginTop: 2 }}>
                        {selectedSdxlCatalog.recommendedEngines.join(" • ")}
                      </div>
                    ) : null}
                  </div>
                )}

                {unionControlNetAvailable && isUnionModel && (
                  <div className="field">
                    <label>{t("refs.cn.unionType")}</label>
                    <select
                      value={controlNet.unionType}
                      onChange={(e) =>
                        onChangeControlNet({ ...controlNet, unionType: e.target.value })
                      }
                    >
                      {unionControlNetTypes.map((ut) => (
                        <option key={ut} value={ut}>
                          {getUnionLabel(ut)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="field">
                  <label>{t("refs.cn.preprocessor")}</label>
                  <select
                    value={controlNet.preprocessor}
                    onChange={(e) =>
                      onChangeControlNet({ ...controlNet, preprocessor: e.target.value })
                    }
                  >
                    <option value="none">{getPrepLabel("none")}</option>
                    {controlNetPreprocessors.map((prep) => (
                      <option key={prep} value={prep}>
                        {getPrepLabel(prep)}
                      </option>
                    ))}
                  </select>
                  {cnPrepGuide && (
                    <div className="guide-box">
                      <div className="guide-box-head">
                        <strong>{cnPrepGuide.title}</strong>
                        {cnPrepGuide.badge && (
                          <span className="guide-badge">{cnPrepGuide.badge}</span>
                        )}
                      </div>
                      <div>
                        <strong>{t("refs.ipa.whatItDoes")}</strong> {cnPrepGuide.whatItDoes}
                      </div>
                      <div>
                        <strong>{t("refs.ipa.whenToUse")}</strong> {cnPrepGuide.whenToUse}
                      </div>
                    </div>
                  )}
                </div>

                <div className="field">
                  <div className="pm-field-head">
                    <label>{t("refs.cn.strength")}</label>
                    <span className="pm-val">{controlNet.strength.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={controlNet.strength}
                    onChange={(e) =>
                      onChangeControlNet({ ...controlNet, strength: Number(e.target.value) })
                    }
                  />
                </div>

                <div className="row-2">
                  <div className="field">
                    <div className="pm-field-head">
                      <label>{t("refs.cn.startPercent")}</label>
                      <span className="pm-val">{controlNet.startPercent.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={controlNet.startPercent}
                      onChange={(e) =>
                        onChangeControlNet({
                          ...controlNet,
                          startPercent: Number(e.target.value)
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <div className="pm-field-head">
                      <label>{t("refs.cn.endPercent")}</label>
                      <span className="pm-val">{controlNet.endPercent.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={controlNet.endPercent}
                      onChange={(e) =>
                        onChangeControlNet({ ...controlNet, endPercent: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
};
