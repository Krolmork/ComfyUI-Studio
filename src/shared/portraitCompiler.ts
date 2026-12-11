import { PortraitBuilderState } from "./types";

export interface CompiledPortraitSections {
  body: { tags: string; natural: string };
  face: { tags: string; natural: string };
  hair: { tags: string; natural: string };
  outfit: { tags: string; natural: string };
  sceneDirectives: { tags: string; natural: string };
}

function isActiveOption(val: unknown): val is string {
  if (typeof val !== "string") return false;
  const s = val.trim();
  if (!s || s === "-" || s === "-- disabled --" || s.toLowerCase() === "none") return false;
  if (s.toLowerCase().startsWith("random")) return false;
  return true;
}

function numVal(state: PortraitBuilderState, key: string, fallback = 0): number {
  const v = state[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function boolVal(state: PortraitBuilderState, key: string): boolean {
  return state[key] === true;
}

function cleanWeight(w: number): string {
  return Number(w.toFixed(2)).toString();
}

function withWeight(text: string, weight?: number): string {
  const clean = text.trim();
  if (!clean) return "";
  if (weight !== undefined && Math.abs(weight - 1) > 0.01 && weight > 0) {
    return `(${clean}:${cleanWeight(weight)})`;
  }
  return clean;
}

function sliderTag(state: PortraitBuilderState, key: string, label: string): string {
  const v = numVal(state, key, 0);
  if (v <= 0.01) return "";
  return `(${label}:${cleanWeight(v)})`;
}

function selectWithWeight(
  state: PortraitBuilderState,
  key: string,
  weightKey?: string,
  suffix = ""
): string {
  const v = state[key];
  if (!isActiveOption(v)) return "";
  const base = suffix ? `${v.toLowerCase()} ${suffix}` : v.toLowerCase();
  const w = weightKey ? numVal(state, weightKey, 1) : 1;
  return withWeight(base, w);
}

export function compilePortraitState(state: PortraitBuilderState): CompiledPortraitSections {
  const bodyTags: string[] = [];
  const bodyNat: string[] = [];
  const faceTags: string[] = [];
  const faceNat: string[] = [];
  const hairTags: string[] = [];
  const hairNat: string[] = [];
  const outfitTags: string[] = [];
  const outfitNat: string[] = [];
  const sceneTags: string[] = [];
  const sceneNat: string[] = [];

  // === 1. CORPO & BASE ===
  const gender = isActiveOption(state.gender) ? state.gender.trim() : "";
  const age = isActiveOption(state.age) ? state.age.trim() : "";
  const nat1 = isActiveOption(state.nationality_1) ? state.nationality_1.trim() : "";
  const nat2 = isActiveOption(state.nationality_2) ? state.nationality_2.trim() : "";
  const natMix = numVal(state, "nationality_mix", 0.5);

  if (gender) {
    const gl = gender.toLowerCase();
    if (gl.includes("woman") || gl.includes("female")) {
      bodyTags.push("1girl, solo");
    } else if (gl.includes("man") || gl.includes("male")) {
      bodyTags.push("1boy, solo");
    } else {
      bodyTags.push(gl);
    }
  }

  let nationalityText = "";
  if (nat1 && nat2) {
    nationalityText = `[${nat1.toLowerCase()}:${nat2.toLowerCase()}:${cleanWeight(natMix)}]`;
  } else if (nat1) {
    nationalityText = nat1.toLowerCase();
  } else if (nat2) {
    nationalityText = nat2.toLowerCase();
  }

  if (nationalityText) bodyTags.push(nationalityText);
  if (age) bodyTags.push(`${age}-years-old`);

  const natIntroParts: string[] = [];
  if (nationalityText) natIntroParts.push(nat1 && nat2 ? `${nat1} and ${nat2}` : nat1 || nat2);
  if (gender) natIntroParts.push(gender.toLowerCase());
  if (age) natIntroParts.push(`${age} years old`);
  if (natIntroParts.length > 0) bodyNat.push(natIntroParts.join(" "));

  const bodyDirect = [
    sliderTag(state, "androgynous", "androgynous"),
    selectWithWeight(state, "body_type", "body_type_weight", "body"),
    selectWithWeight(state, "breast_size", "breast_size_weight", "breasts"),
    selectWithWeight(state, "butt_size", "butt_size_weight", "butt"),
    selectWithWeight(state, "neck", undefined, "neck")
  ].filter(Boolean);

  bodyTags.push(...bodyDirect);
  bodyNat.push(...bodyDirect);

  // === 2. ROSTO & ESTRUTURA ===
  const faceDirect = [
    selectWithWeight(state, "eyes_color", undefined, "eyes"),
    selectWithWeight(state, "eyes_shape", undefined, "eyes"),
    sliderTag(state, "eyes_details", "detailed eyes"),
    sliderTag(state, "iris_details", "detailed iris"),
    sliderTag(state, "circular_iris", "circular iris"),
    sliderTag(state, "circular_pupil", "circular pupil"),
    selectWithWeight(state, "eyebrows_color", undefined, "eyebrows"),
    selectWithWeight(state, "eyebrows_shape", "eyebrows_weight", "eyebrows"),
    selectWithWeight(state, "eyebrows_thickness", undefined, "eyebrows"),
    selectWithWeight(state, "lips_color", undefined, "lips"),
    selectWithWeight(state, "lips_shape", undefined, "lips"),
    selectWithWeight(state, "face_shape", "face_shape_weight", "face shape"),
    sliderTag(state, "facial_asymmetry", "facial asymmetry"),
    sliderTag(state, "ordinary_face", "ordinary face"),
    sliderTag(state, "ugly", "unconventional features"),
    selectWithWeight(state, "cheekbones", "cheekbones_weight", "cheekbones"),
    selectWithWeight(state, "jawline", "jawline_weight", "jawline"),
    selectWithWeight(state, "nose_shape", undefined, "nose"),
    selectWithWeight(state, "nose_size", undefined, "nose"),
    selectWithWeight(state, "face_symmetry", "face_symmetry_weight", "face symmetry"),
    selectWithWeight(state, "face_proportions", "face_proportions_weight", "face proportions"),
    selectWithWeight(state, "face_balance", "face_balance_weight", "face balance"),
    selectWithWeight(state, "face_harmony", "face_harmony_weight", "face harmony")
  ].filter(Boolean);

  // === 4. PELE & DETALHES (integrado em face/body) ===
  const skinDirect = [
    selectWithWeight(state, "skin_tone", undefined, "skin tone"),
    selectWithWeight(state, "skin_texture", undefined, "skin texture"),
    selectWithWeight(state, "skin_shine", undefined, "skin"),
    sliderTag(state, "natural_skin", "natural skin"),
    sliderTag(state, "bare_face", "bare face"),
    sliderTag(state, "washed_face", "washed face"),
    sliderTag(state, "dried_face", "dry skin"),
    sliderTag(state, "skin_details", "detailed skin"),
    sliderTag(state, "skin_pores", "skin pores"),
    sliderTag(state, "dimples", "dimples"),
    sliderTag(state, "wrinkles", "wrinkles"),
    sliderTag(state, "freckles", "freckles"),
    sliderTag(state, "moles", "beauty mark, moles"),
    sliderTag(state, "skin_imperfections", "skin imperfections"),
    sliderTag(state, "skin_acne", "acne"),
    sliderTag(state, "tanned_skin", "tanned skin")
  ].filter(Boolean);

  // === 5. MAQUIAGEM ===
  const makeupDirect: string[] = [];
  if (isActiveOption(state.makeup_style)) makeupDirect.push(state.makeup_style.toLowerCase());
  if (isActiveOption(state.makeup_color)) makeupDirect.push(`${state.makeup_color.toLowerCase()} makeup`);
  if (isActiveOption(state.makeup)) makeupDirect.push(`${state.makeup.toLowerCase()} makeup`);

  const makeupPairs: Array<[string, string, string]> = [
    ["eyeshadow", "eyeshadow_color", "eyeshadow"],
    ["eyeliner", "eyeliner_color", "eyeliner"],
    ["mascara", "mascara_color", "mascara"],
    ["blush", "blush_color", "blush"],
    ["lipstick", "lipstick_color", "lipstick"],
    ["lip_gloss", "lip_gloss_color", "lip gloss"]
  ];

  for (const [boolKey, colorKey, label] of makeupPairs) {
    if (boolVal(state, boolKey)) {
      const color = isActiveOption(state[colorKey]) ? `${String(state[colorKey]).toLowerCase()} ` : "";
      makeupDirect.push(`${color}${label}`);
    }
  }

  faceTags.push(...faceDirect, ...skinDirect, ...makeupDirect);
  faceNat.push(...faceDirect, ...skinDirect, ...makeupDirect);

  // === 3. CABELO ===
  const hairDirect = [
    selectWithWeight(state, "hair_length", undefined, "hair"),
    selectWithWeight(state, "hair_color", undefined, "hair"),
    selectWithWeight(state, "hair_style"),
    sliderTag(state, "disheveled", "disheveled hair"),
    selectWithWeight(state, "beard", undefined, "beard"),
    selectWithWeight(state, "beard_color", undefined, "beard")
  ].filter(Boolean);

  hairTags.push(...hairDirect);
  hairNat.push(...hairDirect);

  // === 6A. ROUPA (SEPARADA DO CORPO!) ===
  if (isActiveOption(state.clothes)) {
    outfitTags.push(state.clothes.toLowerCase());
    outfitNat.push(`wearing ${state.clothes.toLowerCase()}`);
  }
  if (isActiveOption(state.female_lingerie)) {
    outfitTags.push(state.female_lingerie.toLowerCase());
    outfitNat.push(`wearing ${state.female_lingerie.toLowerCase()}`);
  }

  // === 6B. POSE, EXPRESSAO, LUZ & CAMERA (CENA ATUAL) ===
  const sceneDirect = [
    selectWithWeight(state, "shot", "shot_weight"),
    selectWithWeight(state, "facial_expression", "facial_expression_weight", "expression"),
    selectWithWeight(state, "model_pose"),
    selectWithWeight(state, "light_type", "light_weight"),
    selectWithWeight(state, "light_direction"),
    selectWithWeight(state, "style_1", "style_1_weight"),
    selectWithWeight(state, "style_2", "style_2_weight"),
    selectWithWeight(state, "background", undefined, "background"),
    selectWithWeight(state, "camera_angle"),
    selectWithWeight(state, "camera_distance"),
    selectWithWeight(state, "camera_lens")
  ].filter(Boolean);

  if (boolVal(state, "photorealism_improvement")) {
    sceneDirect.push("(professional photo, balanced exposure, natural lighting:1.15)");
  }

  sceneTags.push(...sceneDirect);
  sceneNat.push(...sceneDirect);

  return {
    body: { tags: bodyTags.join(", "), natural: bodyNat.join(", ") },
    face: { tags: faceTags.join(", "), natural: faceNat.join(", ") },
    hair: { tags: hairTags.join(", "), natural: hairNat.join(", ") },
    outfit: { tags: outfitTags.join(", "), natural: outfitNat.join(", ") },
    sceneDirectives: { tags: sceneTags.join(", "), natural: sceneNat.join(", ") }
  };
}