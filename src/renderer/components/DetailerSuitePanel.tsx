import React, { useMemo, useState } from "react";
import {
  CrossEngineDetailerConfig,
  DetailerConfig,
  DetailerGroupKey,
  DetailerPassConfig,
  DetailerPassKey,
  DetectorArtStyle,
  DetectorCatalogItem,
  ModelFamily,
  SamCatalogItem,
  StyleProfile,
  TagEngineStatus
} from "../../shared/types";
import { TagPromptInput } from "./TagPromptInput";

export type StyleArtBucket = "anime" | "realistic_3d";

export interface DetailerSlotMeta {
  key: DetailerPassKey;
  group: DetailerGroupKey;
  label: string;
  defaultDenoise: number;
  defaultSteps: number;
  defaultCfg: number;
  defaultGuideSize: number;
  defaultBboxThreshold: number;
  defaultFeather: number;
  fallbackTip: string;
  placeholder: string;
}

export const DETAILER_GROUPS: Array<{
  key: DetailerGroupKey;
  label: string;
  shortLabel: string;
  isNsfw?: boolean;
}> = [
  { key: "head_face", label: "Cabeça & Rosto", shortLabel: "Cabeça & Rosto" },
  { key: "body_extremities", label: "Corpo & Extremidades", shortLabel: "Corpo & Extrem." },
  { key: "clothes_accessories", label: "Roupas & Acessórios", shortLabel: "Roupas & Acess." },
  { key: "nsfw", label: "Anatomia (+18)", shortLabel: "Anatomia (+18)", isNsfw: true }
];

export const DETAILER_SLOTS: DetailerSlotMeta[] = [
  // === Cabeça & Rosto (8) ===
  {
    key: "face",
    group: "head_face",
    label: "Rosto",
    defaultDenoise: 0.38,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.5,
    defaultFeather: 5,
    fallbackTip: "Refina traços faciais, expressão e textura de pele.",
    placeholder: "Ex.: detailed face, natural skin texture, balanced lighting..."
  },
  {
    key: "head_hair",
    group: "head_face",
    label: "Cabeça + Cabelo",
    defaultDenoise: 0.4,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.5,
    defaultFeather: 6,
    fallbackTip: "Refina cabeça e penteado em conjunto sem emendas na franja.",
    placeholder: "Ex.: detailed face and hair, fine hair strands, cohesive lighting..."
  },
  {
    key: "hair",
    group: "head_face",
    label: "Cabelo Isolado",
    defaultDenoise: 0.42,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.45,
    defaultFeather: 6,
    fallbackTip: "Define fios, brilho e textura do cabelo sem alterar o rosto.",
    placeholder: "Ex.: detailed hair, individual hair strands, glossy highlights..."
  },
  {
    key: "eyes",
    group: "head_face",
    label: "Olhos",
    defaultDenoise: 0.35,
    defaultSteps: 18,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.45,
    defaultFeather: 5,
    fallbackTip: "Refina íris, brilho ocular, cílios e simetria do olhar.",
    placeholder: "Ex.: detailed eyes, sparkling iris, crisp eyelashes..."
  },
  {
    key: "nose_tzone",
    group: "head_face",
    label: "Nariz & Sobrancelhas (Zona T)",
    defaultDenoise: 0.32,
    defaultSteps: 18,
    defaultCfg: 6.0,
    defaultGuideSize: 384,
    defaultBboxThreshold: 0.45,
    defaultFeather: 5,
    fallbackTip: "Refina ponte nasal, sobrancelhas e região central do rosto.",
    placeholder: "Ex.: refined nose bridge, natural eyebrows, subtle skin shading..."
  },
  {
    key: "mouth_lips",
    group: "head_face",
    label: "Boca & Lábios",
    defaultDenoise: 0.34,
    defaultSteps: 18,
    defaultCfg: 6.0,
    defaultGuideSize: 384,
    defaultBboxThreshold: 0.45,
    defaultFeather: 5,
    fallbackTip: "Melhora contorno labial, brilho, batom e expressões bucais.",
    placeholder: "Ex.: detailed lips, soft gloss, natural mouth..."
  },
  {
    key: "teeth",
    group: "head_face",
    label: "Dentes / Sorriso",
    defaultDenoise: 0.32,
    defaultSteps: 18,
    defaultCfg: 6.0,
    defaultGuideSize: 384,
    defaultBboxThreshold: 0.45,
    defaultFeather: 4,
    fallbackTip: "Corrige dentes borrados ou desalinhados em sorrisos abertos.",
    placeholder: "Ex.: clean aligned natural teeth, healthy white smile..."
  },
  {
    key: "animal_ears",
    group: "head_face",
    label: "Orelhas de Animal",
    defaultDenoise: 0.38,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.45,
    defaultFeather: 5,
    fallbackTip: "Refina pelos e formato de orelhas kemonomimi (gato, raposa, lobo).",
    placeholder: "Ex.: detailed fluffy animal ears, fine fur texture..."
  },

  // === Corpo & Extremidades (5) ===
  {
    key: "person",
    group: "body_extremities",
    label: "Corpo Inteiro",
    defaultDenoise: 0.4,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 768,
    defaultBboxThreshold: 0.5,
    defaultFeather: 8,
    fallbackTip: "Passada global de detalhamento no personagem isolando o fundo.",
    placeholder: "Ex.: high detail character, clean anatomy, cohesive lighting..."
  },
  {
    key: "hands",
    group: "body_extremities",
    label: "Mãos & Dedos",
    defaultDenoise: 0.42,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.5,
    defaultFeather: 5,
    fallbackTip: "Corrige dedos, articulações e proporções das mãos.",
    placeholder: "Ex.: detailed hands, five fingers, natural hand anatomy..."
  },
  {
    key: "nails",
    group: "body_extremities",
    label: "Unhas (Mãos/Pés)",
    defaultDenoise: 0.3,
    defaultSteps: 18,
    defaultCfg: 6.0,
    defaultGuideSize: 384,
    defaultBboxThreshold: 0.4,
    defaultFeather: 4,
    fallbackTip: "Limpa formato, cutículas e brilho do esmalte nas unhas.",
    placeholder: "Ex.: neat manicured nails, glossy polish, clean nail shape..."
  },
  {
    key: "armpit",
    group: "body_extremities",
    label: "Axilas",
    defaultDenoise: 0.36,
    defaultSteps: 18,
    defaultCfg: 6.0,
    defaultGuideSize: 384,
    defaultBboxThreshold: 0.45,
    defaultFeather: 5,
    fallbackTip: "Refina dobras anatômicas e sombreamento suave das axilas.",
    placeholder: "Ex.: natural armpit anatomy, smooth skin shading..."
  },
  {
    key: "feet",
    group: "body_extremities",
    label: "Pés",
    defaultDenoise: 0.42,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.5,
    defaultFeather: 5,
    fallbackTip: "Corrige dedos dos pés, tornozelos e proporção anatômica.",
    placeholder: "Ex.: detailed feet, five toes, natural foot anatomy..."
  },

  // === Roupas & Acessórios (5) ===
  {
    key: "clothes",
    group: "clothes_accessories",
    label: "Roupas / Moda",
    defaultDenoise: 0.45,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 640,
    defaultBboxThreshold: 0.45,
    defaultFeather: 8,
    fallbackTip: "Aumenta nitidez de tecidos, costuras, estampas e dobras.",
    placeholder: "Ex.: detailed clothing fabric, crisp seams, realistic folds..."
  },
  {
    key: "footwear",
    group: "clothes_accessories",
    label: "Calçados / Sapatos",
    defaultDenoise: 0.4,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.45,
    defaultFeather: 5,
    fallbackTip: "Define cadarços, solados, fivelas e textura de botas ou sapatos.",
    placeholder: "Ex.: detailed footwear, clean soles and laces, realistic material..."
  },
  {
    key: "glasses",
    group: "clothes_accessories",
    label: "Óculos",
    defaultDenoise: 0.34,
    defaultSteps: 18,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.45,
    defaultFeather: 4,
    fallbackTip: "Alinha armações e reflexos das lentes sem distorcer os olhos.",
    placeholder: "Ex.: symmetrical glasses frame, crisp clean lenses..."
  },
  {
    key: "jewelry",
    group: "clothes_accessories",
    label: "Joias",
    defaultDenoise: 0.3,
    defaultSteps: 18,
    defaultCfg: 6.0,
    defaultGuideSize: 384,
    defaultBboxThreshold: 0.4,
    defaultFeather: 4,
    fallbackTip: "Polimento fino em brincos, colares, anéis e gemas.",
    placeholder: "Ex.: intricate detailed jewelry, fine metallic sheen, crisp gemstones..."
  },
  {
    key: "tattoo",
    group: "clothes_accessories",
    label: "Tatuagens",
    defaultDenoise: 0.3,
    defaultSteps: 18,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.4,
    defaultFeather: 5,
    fallbackTip: "Deixa traços de tatuagens mais nítidos e integrados à pele.",
    placeholder: "Ex.: crisp detailed tattoo ink, sharp clean tattoo lines..."
  },

  // === Anatomia (+18) (6) ===
  {
    key: "anime_nsfw_aio",
    group: "nsfw",
    label: "Combo Anime NSFW (v5)",
    defaultDenoise: 0.45,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.45,
    defaultFeather: 8,
    fallbackTip: "Detector segmentado tudo-em-um para anatomia íntima anime.",
    placeholder: "Ex.: detailed anime anatomy, clean shading, natural proportions..."
  },
  {
    key: "breasts",
    group: "nsfw",
    label: "Seios",
    defaultDenoise: 0.45,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.45,
    defaultFeather: 8,
    fallbackTip: "Refinamento anatômico de busto e textura natural de pele.",
    placeholder: "Ex.: detailed breasts, natural skin texture, smooth shading..."
  },
  {
    key: "nipples",
    group: "nsfw",
    label: "Mamilos",
    defaultDenoise: 0.42,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 384,
    defaultBboxThreshold: 0.45,
    defaultFeather: 6,
    fallbackTip: "Detalhamento segmentado exclusivo de mamilos e aréolas.",
    placeholder: "Ex.: detailed nipples, natural areola texture, subtle shading..."
  },
  {
    key: "ass",
    group: "nsfw",
    label: "Glúteos / Lingerie",
    defaultDenoise: 0.45,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.45,
    defaultFeather: 8,
    fallbackTip: "Refina contorno de glúteos, quadris e encaixe de lingerie.",
    placeholder: "Ex.: detailed curves, smooth natural skin shading, crisp lingerie..."
  },
  {
    key: "vagina",
    group: "nsfw",
    label: "Vagina",
    defaultDenoise: 0.45,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.45,
    defaultFeather: 8,
    fallbackTip: "Refinamento anatômico íntimo (NTD11 v5 p/ Anime ou vagina-v4.2 p/ 3D/Real).",
    placeholder: "Ex.: detailed anatomy, natural skin texture, soft lighting..."
  },
  {
    key: "penis",
    group: "nsfw",
    label: "Pênis",
    defaultDenoise: 0.45,
    defaultSteps: 20,
    defaultCfg: 6.0,
    defaultGuideSize: 512,
    defaultBboxThreshold: 0.45,
    defaultFeather: 8,
    fallbackTip: "Refinamento anatômico masculino em cenas anime, 3D ou realistas.",
    placeholder: "Ex.: detailed male anatomy, natural proportions, realistic shading..."
  }
];

export const DETAILER_PASS_KEYS: DetailerPassKey[] = DETAILER_SLOTS.map((s) => s.key);

const SLOT_META_BY_KEY: Record<DetailerPassKey, DetailerSlotMeta> = DETAILER_SLOTS.reduce(
  (acc, slot) => {
    acc[slot.key] = slot;
    return acc;
  },
  {} as Record<DetailerPassKey, DetailerSlotMeta>
);

const PREFERRED_DETECTORS_BY_STYLE: Record<StyleArtBucket, Record<DetailerPassKey, string[]>> = {
  anime: {
    face: [
      "segm/Anzhc Face seg 640 v4 y11n.pt",
      "bbox/yolov8x6_animeface.pt",
      "bbox/face_yolov9c.pt"
    ],
    head_hair: ["segm/Anzhc Head+Hair seg medium no dill.pt"],
    hair: ["segm/Hair_v1.pt", "segm/Anzhc Head+Hair seg medium no dill.pt"],
    eyes: [
      "segm/Anzhc Eyes -seg-hd.pt",
      "bbox/Eyeful_v2-Paired.pt",
      "bbox/Eyeful_v2-Individual.pt"
    ],
    nose_tzone: ["segm/maskdetailer-seg.pt", "segm/Anzhc Face seg 640 v4 y11n.pt"],
    mouth_lips: ["segm/mouth_seg_11n.pt", "bbox/lips_v1.pt"],
    teeth: ["segm/JTeethSeg.pt", "segm/mouth_seg_11n.pt"],
    animal_ears: ["bbox/animal_ears.pt"],
    person: ["segm/person_yolov8m-seg.pt"],
    hands: ["bbox/PitHandDetailer-v2-Test-v9c.pt", "bbox/hand_yolov9c.pt"],
    nails: ["segm/nails_seg_s_yolov8_v1.pt"],
    armpit: ["segm/armpit_seg_v1.1.pt"],
    feet: ["bbox/foot_anime_yolo11m_v3.pt", "bbox/foot_yolov8x_v2.pt"],
    clothes: ["segm/deepfashion2_yolov8s-seg.pt"],
    footwear: ["bbox/footwear.pt"],
    glasses: ["segm/PitGlassesDetailer-v1-seg.pt"],
    jewelry: ["bbox/jewelry_yolov8s.pt"],
    tattoo: ["bbox/tattoo_s_yolov8.pt"],
    anime_nsfw_aio: ["segm/ntd11_anime_nsfw_segm_v5-variant1.pt"],
    breasts: [
      "segm/Anzhc Breasts Seg v1 1024m.pt",
      "bbox/female-breast-v4.7.pt",
      "segm/ntd11_anime_nsfw_segm_v5-variant1.pt"
    ],
    nipples: ["segm/nipples_v2_yolov11s-seg.pt", "segm/Anzhc Breasts Seg v1 1024m.pt"],
    ass: ["segm/assdetailer-seg.pt"],
    vagina: ["segm/ntd11_anime_nsfw_segm_v5-variant1.pt", "bbox/vagina-v4.2.pt"],
    penis: ["bbox/penisV2.pt", "segm/ntd11_anime_nsfw_segm_v5-variant1.pt"]
  },
  realistic_3d: {
    face: [
      "bbox/face_yolov9c.pt",
      "segm/Anzhc Face seg 640 v4 y11n.pt",
      "bbox/yolov8x6_animeface.pt"
    ],
    head_hair: ["segm/Anzhc Head+Hair seg medium no dill.pt"],
    hair: ["segm/Hair_v1.pt", "segm/Anzhc Head+Hair seg medium no dill.pt"],
    eyes: [
      "bbox/Eyeful_v2-Paired.pt",
      "bbox/Eyeful_v2-Individual.pt",
      "segm/Anzhc Eyes -seg-hd.pt"
    ],
    nose_tzone: ["segm/maskdetailer-seg.pt", "bbox/face_yolov9c.pt"],
    mouth_lips: ["bbox/lips_v1.pt", "segm/mouth_seg_11n.pt"],
    teeth: ["segm/JTeethSeg.pt", "bbox/lips_v1.pt"],
    animal_ears: ["bbox/animal_ears.pt"],
    person: ["segm/person_yolov8m-seg.pt"],
    hands: ["bbox/hand_yolov9c.pt", "bbox/PitHandDetailer-v2-Test-v9c.pt"],
    nails: ["segm/nails_seg_s_yolov8_v1.pt"],
    armpit: ["segm/armpit_seg_v1.1.pt"],
    feet: ["bbox/foot_yolov8x_v2.pt", "bbox/foot_anime_yolo11m_v3.pt"],
    clothes: ["segm/deepfashion2_yolov8s-seg.pt"],
    footwear: ["bbox/footwear.pt"],
    glasses: ["segm/PitGlassesDetailer-v1-seg.pt"],
    jewelry: ["bbox/jewelry_yolov8s.pt"],
    tattoo: ["bbox/tattoo_s_yolov8.pt"],
    anime_nsfw_aio: ["segm/ntd11_anime_nsfw_segm_v5-variant1.pt"],
    breasts: ["bbox/female-breast-v4.7.pt", "segm/Anzhc Breasts Seg v1 1024m.pt"],
    nipples: ["segm/nipples_v2_yolov11s-seg.pt", "bbox/female-breast-v4.7.pt"],
    ass: ["segm/assdetailer-seg.pt"],
    vagina: ["bbox/vagina-v4.2.pt", "segm/ntd11_anime_nsfw_segm_v5-variant1.pt"],
    penis: ["bbox/penisV2.pt"]
  }
};

const FUZZY_REGEX: Record<DetailerPassKey, RegExp> = {
  face: /face/i,
  head_hair: /head\+hair|head.*hair/i,
  hair: /hair/i,
  eyes: /eye/i,
  nose_tzone: /maskdetailer|nose|tzone/i,
  mouth_lips: /mouth|lip/i,
  teeth: /teeth|tooth/i,
  animal_ears: /animal_ear|ear/i,
  person: /person/i,
  hands: /hand/i,
  nails: /nail/i,
  armpit: /armpit/i,
  feet: /foot|feet/i,
  clothes: /fashion|cloth/i,
  footwear: /footwear|shoe|boot/i,
  glasses: /glass/i,
  jewelry: /jewelry|jewel/i,
  tattoo: /tattoo/i,
  anime_nsfw_aio: /ntd11|nsfw/i,
  breasts: /breast|boob/i,
  nipples: /nipple/i,
  ass: /assdetailer|ass|butt/i,
  vagina: /vagina|pussy|vulva|ntd11/i,
  penis: /penis|cock|dick/i
};

export function detectStyleArtBucket(
  style: StyleProfile | null | undefined,
  activeFamily: ModelFamily
): StyleArtBucket {
  if (style) {
    const cat = (style.category || "").toLowerCase();
    if (cat === "3d" || cat === "realista" || cat === "realistic" || cat === "semirealista") {
      return "realistic_3d";
    }
    if (cat === "anime") {
      return "anime";
    }
  }
  if (activeFamily === "zimage" || activeFamily === "qwen_edit") {
    return "realistic_3d";
  }
  return "anime";
}

function findCatalogEntry(
  catalog: DetectorCatalogItem[],
  modelName: string
): DetectorCatalogItem | undefined {
  const norm = modelName.replace(/\\/g, "/").toLowerCase();
  return catalog.find((item) => item.modelName.replace(/\\/g, "/").toLowerCase() === norm);
}

export function pickBestDetector(
  detectors: string[],
  kind: DetailerPassKey,
  artBucket: StyleArtBucket = "anime",
  catalog: DetectorCatalogItem[] = []
): string {
  const preferredList = PREFERRED_DETECTORS_BY_STYLE[artBucket][kind] ?? [];
  if (detectors.length === 0) {
    return preferredList[0] ?? "";
  }

  // 1. Prioriza lista calibrada explícita (garante escolhas exatas como Anzhc Face v4 vs face_yolov9c, ntd11 v5 vs vagina-v4.2, etc.)
  for (const cand of preferredList) {
    if (detectors.includes(cand)) return cand;
  }

  // 2. Consulta o catálogo editável runtime/data/detectors_catalog.json
  if (catalog.length > 0) {
    const slotItems = catalog.filter(
      (item) =>
        detectors.includes(item.modelName) &&
        (item.slotId === kind || item.extraSlotIds?.includes(kind))
    );
    const exactStylePrimary = slotItems.find(
      (item) => item.slotId === kind && item.artStyle === artBucket
    );
    if (exactStylePrimary) return exactStylePrimary.modelName;

    const exactStyleExtra = slotItems.find((item) => item.artStyle === artBucket);
    if (exactStyleExtra) return exactStyleExtra.modelName;

    const universalPrimary = slotItems.find(
      (item) => item.slotId === kind && item.artStyle === "universal"
    );
    if (universalPrimary) return universalPrimary.modelName;

    if (slotItems[0]) return slotItems[0].modelName;
  }

  // 3. Fuzzy fallback
  const fuzzy = detectors.find((d) => FUZZY_REGEX[kind].test(d));
  return fuzzy ?? detectors[0];
}

export function createDefaultDetailerConfig(
  detectors: string[] = [],
  artBucket: StyleArtBucket = "anime",
  catalog: DetectorCatalogItem[] = []
): DetailerConfig {
  const result = {} as DetailerConfig;
  for (const slot of DETAILER_SLOTS) {
    const bestDet = pickBestDetector(detectors, slot.key, artBucket, catalog);
    const catItem = bestDet ? findCatalogEntry(catalog, bestDet) : undefined;
    result[slot.key] = {
      enabled: false,
      detector: bestDet,
      denoise: catItem?.recommendedDenoise ?? slot.defaultDenoise,
      steps: slot.defaultSteps,
      cfg: slot.defaultCfg,
      guideSize: slot.defaultGuideSize,
      bboxThreshold: slot.defaultBboxThreshold,
      feather: slot.defaultFeather,
      promptOverride: ""
    };
  }
  return result;
}

export function normalizeDetailerConfig(
  raw: Partial<Record<string, DetailerPassConfig>> | undefined | null,
  detectors: string[] = [],
  artBucket: StyleArtBucket = "anime",
  catalog: DetectorCatalogItem[] = []
): DetailerConfig {
  const base = createDefaultDetailerConfig(detectors, artBucket, catalog);
  if (!raw) return base;

  for (const slot of DETAILER_SLOTS) {
    const legacyFallback =
      slot.key === "nose_tzone"
        ? raw["nose"]
        : slot.key === "mouth_lips"
          ? raw["lips"]
          : undefined;
    const src = raw[slot.key] ?? legacyFallback;
    if (src) {
      base[slot.key] = {
        ...base[slot.key],
        ...src
      };
    }
  }
  return base;
}

export function syncDetailerDetectors(
  prev: DetailerConfig,
  detectors: string[],
  artBucket: StyleArtBucket = "anime",
  catalog: DetectorCatalogItem[] = []
): DetailerConfig {
  const normalized = normalizeDetailerConfig(prev, detectors, artBucket, catalog);
  if (detectors.length === 0) return normalized;
  const next = { ...normalized };
  for (const key of DETAILER_PASS_KEYS) {
    const cur = normalized[key];
    const hasValid = Boolean(cur.detector && detectors.includes(cur.detector));
    const best = hasValid ? cur.detector : pickBestDetector(detectors, key, artBucket, catalog);
    next[key] = {
      ...cur,
      detector: best
    };
  }
  return next;
}

export function autoCalibrateDetailersForStyle(
  prev: DetailerConfig,
  detectors: string[],
  artBucket: StyleArtBucket,
  catalog: DetectorCatalogItem[] = []
): DetailerConfig {
  const normalized = normalizeDetailerConfig(prev, detectors, artBucket, catalog);
  const next = { ...normalized };
  for (const slot of DETAILER_SLOTS) {
    const cur = normalized[slot.key];
    const best = pickBestDetector(detectors, slot.key, artBucket, catalog);
    const catItem = best ? findCatalogEntry(catalog, best) : undefined;
    next[slot.key] = {
      ...cur,
      detector: best,
      denoise: catItem?.recommendedDenoise ?? cur.denoise
    };
  }
  return next;
}

function formatArtStyleTag(artStyle: DetectorArtStyle): string {
  if (artStyle === "anime") return "[Anime]";
  if (artStyle === "realistic_3d") return "[3D/Real]";
  return "[Universal]";
}

function getArtStyleBadgeClass(artStyle: DetectorArtStyle): string {
  if (artStyle === "anime") return "det-badge-anime";
  if (artStyle === "realistic_3d") return "det-badge-real";
  return "det-badge-univ";
}

function isSegmDetector(modelName: string): boolean {
  return modelName.replace(/\\/g, "/").toLowerCase().startsWith("segm/");
}

export interface DetailerSuitePanelProps {
  detailer: DetailerConfig;
  onChangeDetailer: (next: DetailerConfig) => void;
  detailerAvailable: boolean;
  samAvailable: boolean;
  sams: string[];
  samDeviceModes?: string[];
  samsCatalog?: SamCatalogItem[];
  samModelName: string;
  onChangeSamModelName: (next: string) => void;
  samDeviceMode: string;
  onChangeSamDeviceMode: (next: string) => void;
  detectors: string[];
  detectorsCatalog: DetectorCatalogItem[];
  selectedStyle?: StyleProfile | null;
  activeFamily: ModelFamily;
  checkpoints: string[];
  hasDmd2Lora: boolean;
  dmd2LoraName?: string;
  crossEngine: CrossEngineDetailerConfig;
  onChangeCrossEngine: (next: CrossEngineDetailerConfig) => void;
  tagStatus: TagEngineStatus | null;
  replaceUnderscore: boolean;
  onToggleReplaceUnderscore: () => void;
  onRequestImportTags: () => void;
}

export const DetailerSuitePanel: React.FC<DetailerSuitePanelProps> = ({
  detailer,
  onChangeDetailer,
  detailerAvailable,
  samAvailable,
  sams,
  samDeviceModes = ["AUTO", "Prefer GPU", "CPU"],
  samsCatalog = [],
  samModelName,
  onChangeSamModelName,
  samDeviceMode,
  onChangeSamDeviceMode,
  detectors,
  detectorsCatalog,
  selectedStyle,
  activeFamily,
  checkpoints,
  hasDmd2Lora,
  dmd2LoraName,
  crossEngine,
  onChangeCrossEngine,
  tagStatus,
  replaceUnderscore,
  onToggleReplaceUnderscore,
  onRequestImportTags
}) => {
  const [activeGroup, setActiveGroup] = useState<DetailerGroupKey>("head_face");
  const [expanded, setExpanded] = useState<Partial<Record<DetailerPassKey, boolean>>>({});
  const [calibrateNotice, setCalibrateNotice] = useState<string | null>(null);

  const artBucket = useMemo(
    () => detectStyleArtBucket(selectedStyle, activeFamily),
    [selectedStyle, activeFamily]
  );

  const catalogByModel = useMemo(() => {
    const map = new Map<string, DetectorCatalogItem>();
    for (const item of detectorsCatalog) {
      map.set(item.modelName.replace(/\\/g, "/").toLowerCase(), item);
    }
    return map;
  }, [detectorsCatalog]);

  const getCatalogItem = (modelName: string): DetectorCatalogItem | undefined => {
    if (!modelName) return undefined;
    return catalogByModel.get(modelName.replace(/\\/g, "/").toLowerCase());
  };

  const updatePass = (key: DetailerPassKey, patch: Partial<DetailerPassConfig>) => {
    const cur = detailer[key] ?? createDefaultDetailerConfig(detectors, artBucket, detectorsCatalog)[key];
    onChangeDetailer({
      ...detailer,
      [key]: { ...cur, ...patch }
    });
  };

  const handleDetectorChange = (key: DetailerPassKey, nextModel: string) => {
    const catItem = getCatalogItem(nextModel);
    const patch: Partial<DetailerPassConfig> = { detector: nextModel };
    if (catItem && typeof catItem.recommendedDenoise === "number") {
      patch.denoise = catItem.recommendedDenoise;
    }
    updatePass(key, patch);
  };

  const handleAutoSelectForStyle = () => {
    const calibrated = autoCalibrateDetailersForStyle(
      detailer,
      detectors,
      artBucket,
      detectorsCatalog
    );
    onChangeDetailer(calibrated);
    const label = artBucket === "anime" ? "Anime 2D" : "3D / Realismo";
    const msg = `24 slots calibrados para ${label} (modelos e denoise ajustados sem ativar todos).`;
    setCalibrateNotice(msg);
    window.setTimeout(() => {
      setCalibrateNotice((curr) => (curr === msg ? null : curr));
    }, 3600);
  };

  const handleDisableAll = () => {
    const next = { ...detailer };
    for (const k of DETAILER_PASS_KEYS) {
      if (next[k]) {
        next[k] = { ...next[k], enabled: false };
      }
    }
    onChangeDetailer(next);
  };

  const activeCount = DETAILER_PASS_KEYS.filter((k) => detailer[k]?.enabled).length;

  const activeCountByGroup = useMemo(() => {
    const counts: Record<DetailerGroupKey, number> = {
      head_face: 0,
      body_extremities: 0,
      clothes_accessories: 0,
      nsfw: 0
    };
    for (const slot of DETAILER_SLOTS) {
      if (detailer[slot.key]?.enabled) {
        counts[slot.group] += 1;
      }
    }
    return counts;
  }, [detailer]);

  const totalByGroup = useMemo(() => {
    const counts: Record<DetailerGroupKey, number> = {
      head_face: 0,
      body_extremities: 0,
      clothes_accessories: 0,
      nsfw: 0
    };
    for (const slot of DETAILER_SLOTS) {
      counts[slot.group] += 1;
    }
    return counts;
  }, []);

  const recommendCrossEngine =
    activeFamily === "zimage" || activeFamily === "anima" || activeFamily === "qwen_edit";

  const visibleSlots = useMemo(
    () => DETAILER_SLOTS.filter((s) => s.group === activeGroup),
    [activeGroup]
  );

  const renderSlotCard = (slot: DetailerSlotMeta) => {
    const pass =
      detailer[slot.key] ??
      createDefaultDetailerConfig(detectors, artBucket, detectorsCatalog)[slot.key];
    const isExpanded = Boolean(expanded[slot.key]);
    const selectedCatalog = getCatalogItem(pass.detector);
    const selectedIsSegm = isSegmDetector(pass.detector || "");
    const modelMissing =
      Boolean(pass.detector) && detectors.length > 0 && !detectors.includes(pass.detector);

    // Separa detectores recomendados para este slot (com selos [Anime] / [3D/Real] / [Universal]) e os demais
    const recommendedSet = new Set<string>();
    const recommendedOptions: Array<{ modelName: string; label: string; sortRank: number }> = [];

    for (const det of detectors) {
      const cat = getCatalogItem(det);
      const isPrimarySlot = cat?.slotId === slot.key;
      const isExtraSlot = Boolean(cat?.extraSlotIds?.includes(slot.key));
      const isPreferred = (PREFERRED_DETECTORS_BY_STYLE[artBucket][slot.key] ?? []).includes(det);
      if (isPrimarySlot || isExtraSlot || isPreferred) {
        recommendedSet.add(det);
        const tag = cat ? formatArtStyleTag(cat.artStyle) : "[Rec]";
        const friendly = cat ? `${tag} ${cat.label} — ${det}` : `${tag} ${det}`;
        let rank = 3;
        if (cat?.artStyle === artBucket && isPrimarySlot) rank = 0;
        else if (cat?.artStyle === artBucket) rank = 1;
        else if (cat?.artStyle === "universal" && isPrimarySlot) rank = 2;
        recommendedOptions.push({ modelName: det, label: friendly, sortRank: rank });
      }
    }
    recommendedOptions.sort((a, b) => a.sortRank - b.sortRank || a.label.localeCompare(b.label));

    const otherOptions = detectors.filter((det) => !recommendedSet.has(det));

    return (
      <div
        key={slot.key}
        className={`adetailer-pass ${pass.enabled ? "active" : ""} ${
          modelMissing && pass.enabled ? "det-pass-warn" : ""
        }`}
      >
        <div className="adetailer-pass-head">
          <label
            className={`checkbox-row ${!detailerAvailable ? "disabled-label" : ""}`}
            title={selectedCatalog?.bestFor ?? slot.fallbackTip}
          >
            <input
              type="checkbox"
              disabled={!detailerAvailable}
              checked={detailerAvailable && pass.enabled}
              onChange={(e) =>
                updatePass(slot.key, {
                  enabled: e.target.checked,
                  detector:
                    pass.detector || pickBestDetector(detectors, slot.key, artBucket, detectorsCatalog)
                })
              }
            />
            <span className="adetailer-pass-name">{slot.label}</span>
          </label>

          <div className="adetailer-head-right">
            {pass.detector && (
              <span
                className={`det-type-pill ${selectedIsSegm ? "segm" : "bbox"}`}
                title={
                  selectedIsSegm
                    ? "Segmentação YOLO nativa (SEGM_DETECTOR — máscara precisa e mais rápida sem SAM)"
                    : "Detecção BBox (usa SAMLoader compartilhado para recortar a máscara)"
                }
              >
                {selectedIsSegm ? "SEGM" : "BBOX"}
              </span>
            )}
            {selectedCatalog && (
              <span className={`det-style-pill ${getArtStyleBadgeClass(selectedCatalog.artStyle)}`}>
                {selectedCatalog.artStyle === "anime"
                  ? "Anime"
                  : selectedCatalog.artStyle === "realistic_3d"
                    ? "3D/Real"
                    : "Univ."}
              </span>
            )}
            {pass.enabled && (
              <span className="adetailer-mini-meta">
                d:{pass.denoise.toFixed(2)} · {pass.steps}st
              </span>
            )}
            <button
              type="button"
              className="small detailer-expand-btn"
              disabled={!detailerAvailable}
              onClick={() =>
                setExpanded((prev) => ({ ...prev, [slot.key]: !prev[slot.key] }))
              }
              title="Expandir Denoise, Steps e Prompt deste Detailer"
            >
              {isExpanded ? "▾" : "▸"}
            </button>
          </div>
        </div>

        {/* Seletor filtrado sempre acessível + mini-dica do catálogo */}
        {detailerAvailable && (
          <div className="det-quick-row">
            <select
              className="det-model-select"
              value={pass.detector}
              onChange={(e) => handleDetectorChange(slot.key, e.target.value)}
            >
              {recommendedOptions.length > 0 && (
                <optgroup label={`★ Recomendados — ${slot.label}`}>
                  {recommendedOptions.map((opt) => (
                    <option key={opt.modelName} value={opt.modelName}>
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
              )}
              {otherOptions.length > 0 && (
                <optgroup label="Outros detectores disponíveis">
                  {otherOptions.map((det) => {
                    const cat = getCatalogItem(det);
                    const prefix = cat ? `${formatArtStyleTag(cat.artStyle)} ` : "";
                    return (
                      <option key={det} value={det}>
                        {prefix}
                        {det}
                      </option>
                    );
                  })}
                </optgroup>
              )}
              {modelMissing && (
                <option value={pass.detector}>
                  ⚠ {pass.detector} (ausente no ComfyUI — será ignorado)
                </option>
              )}
            </select>

            <div className="det-catalog-hint">
              {selectedCatalog ? (
                <>
                  <strong>Melhor para:</strong> {selectedCatalog.bestFor}{" "}
                  <span className="det-catalog-engines">
                    <strong>· Motores:</strong> {selectedCatalog.recommendedEngines.join(", ")}
                  </span>
                </>
              ) : (
                <>
                  <strong>Melhor para:</strong> {slot.fallbackTip}
                </>
              )}
            </div>
          </div>
        )}

        {isExpanded && detailerAvailable && (
          <div className="adetailer-body">
            <div className="field">
              <div className="pm-field-head">
                <label>Denoise</label>
                <span className="pm-val">{pass.denoise.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.85}
                step={0.01}
                value={pass.denoise}
                onChange={(e) => updatePass(slot.key, { denoise: Number(e.target.value) })}
              />
            </div>

            <div className="row-3">
              <div className="field">
                <label>Steps</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  value={pass.steps}
                  onChange={(e) => updatePass(slot.key, { steps: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>CFG</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  step={0.5}
                  value={pass.cfg}
                  onChange={(e) => updatePass(slot.key, { cfg: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Feather</label>
                <input
                  type="number"
                  min={0}
                  max={64}
                  step={1}
                  value={pass.feather ?? slot.defaultFeather}
                  onChange={(e) => updatePass(slot.key, { feather: Number(e.target.value) })}
                />
              </div>
            </div>

            <div className="row-2">
              <div className="field">
                <label>Guide Size</label>
                <input
                  type="number"
                  min={128}
                  max={1536}
                  step={64}
                  value={pass.guideSize}
                  onChange={(e) => updatePass(slot.key, { guideSize: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>BBox Threshold</label>
                <input
                  type="number"
                  min={0.1}
                  max={0.95}
                  step={0.05}
                  value={pass.bboxThreshold}
                  onChange={(e) =>
                    updatePass(slot.key, { bboxThreshold: Number(e.target.value) })
                  }
                />
              </div>
            </div>

            <div className="field">
              <div className="pm-field-head">
                <label>Prompt específico do Detailer (opcional)</label>
                {selectedCatalog?.defaultPrompt && (
                  <button
                    type="button"
                    className="small det-prompt-suggest-btn"
                    onClick={() =>
                      updatePass(slot.key, { promptOverride: selectedCatalog.defaultPrompt })
                    }
                    title={`Preencher com: ${selectedCatalog.defaultPrompt}`}
                  >
                    + Prompt sugerido
                  </button>
                )}
              </div>
              <TagPromptInput
                value={pass.promptOverride ?? ""}
                onChange={(val) => updatePass(slot.key, { promptOverride: val })}
                placeholder={selectedCatalog?.defaultPrompt || slot.placeholder}
                tagStatus={tagStatus}
                replaceUnderscore={replaceUnderscore}
                onToggleReplaceUnderscore={onToggleReplaceUnderscore}
                onRequestImportTags={onRequestImportTags}
              />
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="section-card">
      <div className="section-header">
        <span className="section-title">
          Suíte de Detailers ({activeCount}/{DETAILER_PASS_KEYS.length} ativos)
        </span>
        <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
          {samAvailable && (
            <span
              className="pp-node-pill"
              title="SAMLoader compartilhado para modelos BBOX (modelos SEGM usam máscara YOLO nativa)"
            >
              SAM OK
            </span>
          )}
          <span className={`pp-node-pill ${detailerAvailable ? "" : "off"}`}>
            {detailerAvailable ? `${detectors.length} modelos` : "Indisponível"}
          </span>
        </div>
      </div>

      {!detailerAvailable && (
        <div className="pp-warning">
          FaceDetailer / UltralyticsDetectorProvider não detectado no ComfyUI.
        </div>
      )}

      {/* 1. Cartão Motor dos Detailers (Cross-Engine SDXL) */}
      {detailerAvailable && (
        <div
          className={`cross-engine-box ${
            crossEngine.enabled ? "active" : recommendCrossEngine ? "suggested" : ""
          }`}
        >
          <div className="cross-engine-head">
            <span className="cross-engine-title">Motor dos Detailers (Cross-Engine SDXL)</span>
            {recommendCrossEngine && (
              <span className="guide-badge fam-zimage">Recomendado neste motor</span>
            )}
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={crossEngine.enabled}
              onChange={(e) => {
                const nextEnabled = e.target.checked;
                const defaultCkpt =
                  crossEngine.checkpointName ||
                  checkpoints.find((c) => /analogmadness.*xl/i.test(c)) ||
                  checkpoints.find((c) => /ponyrealism/i.test(c)) ||
                  checkpoints.find((c) => /cyberrealisticpony/i.test(c)) ||
                  checkpoints[0] ||
                  "";
                onChangeCrossEngine({
                  ...crossEngine,
                  enabled: nextEnabled,
                  checkpointName: defaultCkpt,
                  twoPass: crossEngine.twoPass ?? true
                });
              }}
            />
            <span>
              Usar Checkpoint SDXL dedicado nos Detailers (Recomendado p/ Z-Image, Anima e Qwen)
            </span>
          </label>

          {crossEngine.enabled && (
            <div className="pp-subbox" style={{ marginTop: 4 }}>
              <div className="field">
                <label>Checkpoint SDXL do Detailer ({checkpoints.length} detectados)</label>
                <select
                  value={crossEngine.checkpointName}
                  onChange={(e) =>
                    onChangeCrossEngine({ ...crossEngine, checkpointName: e.target.value })
                  }
                >
                  {checkpoints.map((ck) => (
                    <option key={ck} value={ck}>
                      {ck}
                    </option>
                  ))}
                  {crossEngine.checkpointName &&
                    !checkpoints.includes(crossEngine.checkpointName) && (
                      <option value={crossEngine.checkpointName}>
                        {crossEngine.checkpointName} (não detectado)
                      </option>
                    )}
                </select>
              </div>

              <label
                className="checkbox-row"
                title="Encadeia 2 FaceDetailer em série para cada detalhe ativo (1º passe denoise 0.55 → 2º passe denoise 0.30, dilation 70, feather 35)."
              >
                <input
                  type="checkbox"
                  checked={crossEngine.twoPass !== false}
                  onChange={(e) =>
                    onChangeCrossEngine({ ...crossEngine, twoPass: e.target.checked })
                  }
                />
                <span>Refinamento em 2 Passes (0.55 → 0.30)</span>
              </label>

              <label
                className={`checkbox-row ${!hasDmd2Lora ? "disabled-label" : ""}`}
                title={
                  hasDmd2Lora
                    ? `LoRA detectada: ${dmd2LoraName} (usa 8 steps / CFG 1.0 / lcm + exponential)`
                    : "LoRA dmd2_sdxl_4step_lora_fp16.safetensors não encontrada em models/loras/ (usará 20 steps / CFG 5.0 / euler_ancestral)."
                }
              >
                <input
                  type="checkbox"
                  disabled={!hasDmd2Lora}
                  checked={hasDmd2Lora && Boolean(crossEngine.useDmd2Lora)}
                  onChange={(e) =>
                    onChangeCrossEngine({ ...crossEngine, useDmd2Lora: e.target.checked })
                  }
                />
                <span>
                  Acelerar com LoRA DMD2 4-Step (8 steps / CFG 1)
                  {hasDmd2Lora ? " ✓" : " (não instalada)"}
                </span>
              </label>

              <div className="pp-warning" style={{ marginTop: 4 }}>
                Aviso de VRAM (12 GB): Para evitar pico de RAM/VRAM ao trocar de motor no final,
                feche programas pesados e use <strong>Limpar VRAM</strong> entre sessões.
              </div>
            </div>
          )}
        </div>
      )}

      {/* 1.5. Seletor de Modelo SAM (para detectores bbox/) */}
      {detailerAvailable && samAvailable && sams.length > 0 && (() => {
        const activeSam = samModelName || sams[0] || "";
        const samMeta = samsCatalog.find(
          (item) => item.modelName.toLowerCase() === activeSam.toLowerCase()
        );
        const isHeavyEngine = activeFamily === "zimage" || activeFamily === "qwen_edit";
        const autoTargetSam = isHeavyEngine
          ? sams.includes("sam_vit_b_01ec64.pth")
            ? "sam_vit_b_01ec64.pth"
            : sams[0]
          : sams.includes("sam_vit_l_0b3195.pth")
            ? "sam_vit_l_0b3195.pth"
            : sams.includes("sam_vit_b_01ec64.pth")
              ? "sam_vit_b_01ec64.pth"
              : sams[0];
        const autoEngineLabel = isHeavyEngine
          ? "Z-Image / Qwen Edit → Base Leve (375 MB)"
          : "SDXL / Anima → Large Equilibrado (1.25 GB)";

        return (
          <div className="sam-selector-box">
            <div className="sam-selector-head">
              <span className="sam-selector-title">Máscara SAM (para detectores bbox/)</span>
              <div className="sam-selector-head-actions">
                {samMeta && (
                  <span className={`sam-tier-badge tier-${samMeta.tier}`}>
                    {samMeta.label}
                  </span>
                )}
                <button
                  type="button"
                  className="small ghost sam-auto-btn"
                  onClick={() => onChangeSamModelName(autoTargetSam)}
                  title={`Seleciona automaticamente o SAM ideal para o motor atual: ${autoEngineLabel}`}
                >
                  Auto (Motor Atual)
                </button>
              </div>
            </div>
            <div className="sam-selector-row">
              <select
                value={activeSam}
                onChange={(e) => onChangeSamModelName(e.target.value)}
                title="Modelo SAM usado pelo SAMLoader para refinar detectores bbox/"
              >
                {sams.map((s) => {
                  const meta = samsCatalog.find(
                    (c) => c.modelName.toLowerCase() === s.toLowerCase()
                  );
                  return (
                    <option key={s} value={s}>
                      {meta ? `${s} [${meta.label}]` : s}
                    </option>
                  );
                })}
                {activeSam && !sams.includes(activeSam) && (
                  <option value={activeSam}>{activeSam} (não detectado)</option>
                )}
              </select>
              <select
                className="sam-device-select"
                value={samDeviceMode || "AUTO"}
                onChange={(e) => onChangeSamDeviceMode(e.target.value)}
                title="Modo de dispositivo do SAMLoader (AUTO recomendado)"
              >
                {samDeviceModes.map((dm) => (
                  <option key={dm} value={dm}>
                    {dm}
                  </option>
                ))}
              </select>
            </div>
            {samMeta && (
              <div className="sam-meta-tip">
                <strong>Uso:</strong> {samMeta.bestFor} <span>· {samMeta.ramTip}</span>
              </div>
            )}
            <div className="sam-static-hint">
              Detectores <code>segm/</code> já usam máscara nativa; o SAM refina apenas os detectores{" "}
              <code>bbox/</code>.
            </div>
          </div>
        );
      })()}

      {/* 2. Barra Inteligente de Atalhos (1 clique) */}
      {detailerAvailable && (
        <div className="det-smart-bar">
          <button
            type="button"
            className="small primary det-auto-btn"
            onClick={handleAutoSelectForStyle}
            title="Calibra automaticamente o melhor detector e denoise de todos os 24 slots conforme o estilo ativo (Anime vs 3D/Realismo), sem ligar todos ao mesmo tempo."
          >
            Auto-Selecionar Melhores para Estilo Atual (
            {artBucket === "anime" ? "Anime" : "3D/Real"})
          </button>
          <button
            type="button"
            className="small det-disable-all-btn"
            disabled={activeCount === 0}
            onClick={handleDisableAll}
            title="Desliga todos os detailers ativos em 1 clique"
          >
            Desligar Todos
          </button>
        </div>
      )}

      {calibrateNotice && <div className="det-calibrate-notice">{calibrateNotice}</div>}

      {/* 3. 4 Sub-Abas Limpas por Região com contador de ativos */}
      <div className="det-region-tabs" role="tablist">
        {DETAILER_GROUPS.map((grp) => {
          const isSelected = activeGroup === grp.key;
          const activeInGrp = activeCountByGroup[grp.key];
          const totalInGrp = totalByGroup[grp.key];
          return (
            <button
              key={grp.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`det-region-tab ${isSelected ? "active" : ""} ${
                grp.isNsfw ? "nsfw" : ""
              }`}
              onClick={() => setActiveGroup(grp.key)}
            >
              <span className="det-region-tab-label">{grp.label}</span>
              <span
                className={`det-region-count ${activeInGrp > 0 ? "has-active" : ""}`}
                title={`${activeInGrp} ativo(s) de ${totalInGrp} nesta região`}
              >
                {activeInGrp > 0 ? `${activeInGrp}/${totalInGrp}` : `${totalInGrp}`}
              </span>
            </button>
          );
        })}
      </div>

      {/* 4. Lista de Cartões da Região Ativa */}
      <div className="adetailer-list">{visibleSlots.map(renderSlotCard)}</div>
    </div>
  );
};

// Alias de retrocompatibilidade
export const DetailersPanel = DetailerSuitePanel;
