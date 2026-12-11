import React, { useEffect, useMemo, useState } from "react";
import { compilePortraitState } from "../../shared/portraitCompiler";
import {
  CharacterProfile,
  LoraEntry,
  OutfitProfile,
  PortraitBuilderState,
  PortraitCatalog,
  PortraitFieldSpec
} from "../../shared/types";
import { EntityLoraEditor } from "./LoraStackPanel";
import { useI18n } from "../i18n";

interface Props {
  initialCharacter?: CharacterProfile | null;
  availableLoras?: string[];
  onClose: () => void;
  onSaveCharacter: (char: CharacterProfile) => Promise<void>;
  onSaveOutfit: (outfit: OutfitProfile) => Promise<void>;
  onApplySceneDirectives: (directives: string) => void;
}

type TabId = "body" | "face" | "hair" | "skin" | "makeup" | "outfit_scene" | "loras";

interface TabDef {
  id: TabId;
  labelEn: string;
  labelPt: string;
  keys: string[];
}

const TABS: TabDef[] = [
  {
    id: "body",
    labelEn: "1. Body & Base",
    labelPt: "1. Corpo & Base",
    keys: [
      "gender", "age", "nationality_1", "nationality_2", "nationality_mix",
      "androgynous", "body_type", "body_type_weight",
      "breast_size", "breast_size_weight", "butt_size", "butt_size_weight", "neck"
    ]
  },
  {
    id: "face",
    labelEn: "2. Face & Structure",
    labelPt: "2. Rosto & Estrutura",
    keys: [
      "eyes_color", "eyes_shape", "eyes_details", "iris_details", "circular_iris", "circular_pupil",
      "eyebrows_color", "eyebrows_shape", "eyebrows_thickness", "eyebrows_weight",
      "lips_color", "lips_shape",
      "face_shape", "face_shape_weight", "facial_asymmetry", "ordinary_face", "ugly",
      "cheekbones", "cheekbones_weight", "jawline", "jawline_weight",
      "nose_shape", "nose_size",
      "face_symmetry", "face_symmetry_weight", "face_proportions", "face_proportions_weight",
      "face_balance", "face_balance_weight", "face_harmony", "face_harmony_weight"
    ]
  },
  {
    id: "hair",
    labelEn: "3. Hair",
    labelPt: "3. Cabelo",
    keys: ["hair_style", "hair_color", "hair_length", "disheveled", "beard", "beard_color"]
  },
  {
    id: "skin",
    labelEn: "4. Skin & Details",
    labelPt: "4. Pele & Detalhes",
    keys: [
      "skin_tone", "skin_texture", "skin_shine",
      "natural_skin", "bare_face", "washed_face", "dried_face",
      "skin_details", "skin_pores", "dimples", "wrinkles",
      "freckles", "moles", "skin_imperfections", "skin_acne", "tanned_skin"
    ]
  },
  {
    id: "makeup",
    labelEn: "5. Makeup",
    labelPt: "5. Maquiagem",
    keys: [
      "makeup_style", "makeup_color", "makeup",
      "eyeshadow", "eyeshadow_color",
      "eyeliner", "eyeliner_color",
      "mascara", "mascara_color",
      "blush", "blush_color",
      "lipstick", "lipstick_color",
      "lip_gloss", "lip_gloss_color"
    ]
  },
  {
    id: "outfit_scene",
    labelEn: "6. Outfit, Pose & Camera",
    labelPt: "6. Roupa, Pose & Câmera",
    keys: [
      "clothes", "female_lingerie",
      "shot", "shot_weight",
      "facial_expression", "facial_expression_weight",
      "model_pose",
      "light_type", "light_direction", "light_weight",
      "style_1", "style_1_weight", "style_2", "style_2_weight",
      "background", "camera_angle", "camera_distance", "camera_lens", "photorealism_improvement"
    ]
  },
  {
    id: "loras",
    labelEn: "7. LoRAs & Face Ref",
    labelPt: "7. LoRAs & Ref. Facial",
    keys: []
  }
];

const LABELS_EN: Record<string, string> = {
  gender: "Gender",
  age: "Age",
  nationality_1: "Nationality / Ethnicity 1",
  nationality_2: "Nationality / Ethnicity 2 (Mix)",
  nationality_mix: "Mix Weight (1 <-> 2)",
  androgynous: "Androgyny",
  body_type: "Body Type",
  body_type_weight: "Body Type Weight",
  breast_size: "Breast Size",
  breast_size_weight: "Weight (Breast)",
  butt_size: "Hip / Butt Size",
  butt_size_weight: "Weight (Hip)",
  neck: "Neck",
  eyes_color: "Eye Color",
  eyes_shape: "Eye Shape",
  eyes_details: "Eye Details",
  iris_details: "Iris Details",
  circular_iris: "Circular Iris",
  circular_pupil: "Circular Pupil",
  eyebrows_color: "Eyebrow Color",
  eyebrows_shape: "Eyebrow Shape",
  eyebrows_thickness: "Eyebrow Thickness",
  eyebrows_weight: "Eyebrow Weight",
  lips_color: "Lip Color",
  lips_shape: "Lip Shape",
  face_shape: "Face Shape",
  face_shape_weight: "Face Shape Weight",
  facial_asymmetry: "Natural Facial Asymmetry",
  ordinary_face: "Ordinary / Realistic Face",
  ugly: "Unconventional Features",
  cheekbones: "Cheekbones",
  cheekbones_weight: "Weight (Cheekbones)",
  jawline: "Jawline / Chin",
  jawline_weight: "Weight (Jawline)",
  nose_shape: "Nose Shape",
  nose_size: "Nose Size",
  face_symmetry: "Facial Symmetry",
  face_symmetry_weight: "Weight (Symmetry)",
  face_proportions: "Facial Proportions",
  face_proportions_weight: "Weight (Proportions)",
  face_balance: "Facial Balance",
  face_balance_weight: "Weight (Balance)",
  face_harmony: "Facial Harmony",
  face_harmony_weight: "Weight (Harmony)",
  hair_style: "Hair Style",
  hair_color: "Hair Color",
  hair_length: "Hair Length",
  disheveled: "Disheveled Hair",
  beard: "Beard",
  beard_color: "Beard Color",
  skin_tone: "Skin Tone",
  skin_texture: "Skin Texture",
  skin_shine: "Skin Shine / Oiliness",
  natural_skin: "Natural Skin",
  bare_face: "Bare Face (No Makeup)",
  washed_face: "Clean Skin",
  dried_face: "Dry Skin",
  skin_details: "Skin Detail Level",
  skin_pores: "Visible Pores",
  dimples: "Dimples",
  wrinkles: "Wrinkles / Lines",
  freckles: "Freckles",
  moles: "Moles / Beauty Marks",
  skin_imperfections: "Natural Imperfections",
  skin_acne: "Acne / Blemishes",
  tanned_skin: "Tanned Skin",
  makeup_style: "Makeup Style",
  makeup_color: "Color Palette",
  makeup: "Quick Makeup",
  eyeshadow: "Enable Eyeshadow",
  eyeshadow_color: "Eyeshadow Color",
  eyeliner: "Enable Eyeliner",
  eyeliner_color: "Eyeliner Color",
  mascara: "Enable Mascara",
  mascara_color: "Mascara Color",
  blush: "Enable Blush",
  blush_color: "Blush Color",
  lipstick: "Enable Lipstick",
  lipstick_color: "Lipstick Color",
  lip_gloss: "Enable Lip Gloss",
  lip_gloss_color: "Lip Gloss Color",
  clothes: "Main Outfit (Saved Separately)",
  female_lingerie: "Lingerie / Intimate Wear (Saved Separately)",
  shot: "Framing (Shot)",
  shot_weight: "Framing Weight",
  facial_expression: "Facial Expression",
  facial_expression_weight: "Expression Weight",
  model_pose: "Character Pose",
  light_type: "Lighting Type",
  light_direction: "Light Direction",
  light_weight: "Lighting Weight",
  style_1: "Art Style 1",
  style_1_weight: "Weight (Style 1)",
  style_2: "Art Style 2",
  style_2_weight: "Weight (Style 2)",
  background: "Suggested Background",
  camera_angle: "Camera Angle",
  camera_distance: "Camera Distance",
  camera_lens: "Camera Lens",
  photorealism_improvement: "Photorealism Enhancement (Natural)"
};

const LABELS_PT: Record<string, string> = {
  gender: "Gênero",
  age: "Idade",
  nationality_1: "Nacionalidade / Etnia 1",
  nationality_2: "Nacionalidade / Etnia 2 (Mistura)",
  nationality_mix: "Peso da Mistura (1 <-> 2)",
  androgynous: "Androginia",
  body_type: "Biotipo Corporal",
  body_type_weight: "Peso do Biotipo",
  breast_size: "Tamanho dos Seios",
  breast_size_weight: "Peso (Seios)",
  butt_size: "Tamanho do Quadril/Glúteos",
  butt_size_weight: "Peso (Quadril)",
  neck: "Pescoço",
  eyes_color: "Cor dos Olhos",
  eyes_shape: "Formato dos Olhos",
  eyes_details: "Detalhes dos Olhos",
  iris_details: "Detalhes da Íris",
  circular_iris: "Íris Circular",
  circular_pupil: "Pupila Circular",
  eyebrows_color: "Cor das Sobrancelhas",
  eyebrows_shape: "Formato das Sobrancelhas",
  eyebrows_thickness: "Espessura das Sobrancelhas",
  eyebrows_weight: "Peso das Sobrancelhas",
  lips_color: "Cor dos Lábios",
  lips_shape: "Formato dos Lábios",
  face_shape: "Formato do Rosto",
  face_shape_weight: "Peso do Formato do Rosto",
  facial_asymmetry: "Assimetria Facial Natural",
  ordinary_face: "Rosto Comum/Realista",
  ugly: "Traços Não-Convencionais",
  cheekbones: "Maçãs do Rosto",
  cheekbones_weight: "Peso (Maçãs do Rosto)",
  jawline: "Mandíbula / Queixo",
  jawline_weight: "Peso (Mandíbula)",
  nose_shape: "Formato do Nariz",
  nose_size: "Tamanho do Nariz",
  face_symmetry: "Simetria Facial",
  face_symmetry_weight: "Peso (Simetria)",
  face_proportions: "Proporções Faciais",
  face_proportions_weight: "Peso (Proporções)",
  face_balance: "Equilíbrio Facial",
  face_balance_weight: "Peso (Equilíbrio)",
  face_harmony: "Harmonia Facial",
  face_harmony_weight: "Peso (Harmonia)",
  hair_style: "Estilo do Cabelo",
  hair_color: "Cor do Cabelo",
  hair_length: "Comprimento do Cabelo",
  disheveled: "Cabelo Bagunçado",
  beard: "Barba",
  beard_color: "Cor da Barba",
  skin_tone: "Tom de Pele",
  skin_texture: "Textura da Pele",
  skin_shine: "Brilho / Oleosidade",
  natural_skin: "Pele Natural",
  bare_face: "Rosto Sem Maquiagem",
  washed_face: "Pele Limpa",
  dried_face: "Pele Seca",
  skin_details: "Nível de Detalhes da Pele",
  skin_pores: "Poros Visíveis",
  dimples: "Covinhas",
  wrinkles: "Rugas / Linhas",
  freckles: "Sardas",
  moles: "Pintas / Sinais",
  skin_imperfections: "Imperfeições Naturais",
  skin_acne: "Acne / Marcas",
  tanned_skin: "Bronzeado",
  makeup_style: "Estilo de Maquiagem",
  makeup_color: "Paleta de Cores",
  makeup: "Maquiagem Rápida",
  eyeshadow: "Ativar Sombra",
  eyeshadow_color: "Cor da Sombra",
  eyeliner: "Ativar Delineador",
  eyeliner_color: "Cor do Delineador",
  mascara: "Ativar Rímel",
  mascara_color: "Cor do Rímel",
  blush: "Ativar Blush",
  blush_color: "Cor do Blush",
  lipstick: "Ativar Batom",
  lipstick_color: "Cor do Batom",
  lip_gloss: "Ativar Gloss Labial",
  lip_gloss_color: "Cor do Gloss",
  clothes: "Roupa Principal (Salva Separado)",
  female_lingerie: "Lingerie / Traje Íntimo (Salva Separado)",
  shot: "Enquadramento (Shot)",
  shot_weight: "Peso do Enquadramento",
  facial_expression: "Expressão Facial",
  facial_expression_weight: "Peso da Expressão",
  model_pose: "Pose do Personagem",
  light_type: "Tipo de Iluminação",
  light_direction: "Direção da Luz",
  light_weight: "Peso da Iluminação",
  style_1: "Estilo Artístico 1",
  style_1_weight: "Peso (Estilo 1)",
  style_2: "Estilo Artístico 2",
  style_2_weight: "Peso (Estilo 2)",
  background: "Fundo Sugerido",
  camera_angle: "Ângulo da Câmera",
  camera_distance: "Distância da Câmera",
  camera_lens: "Lente da Câmera",
  photorealism_improvement: "Melhoria Fotorealista (Natural)"
};

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function pickRandomOption(options?: string[]): string {
  if (!options) return "-";
  const valid = options.filter((o) => {
    const s = o.trim().toLowerCase();
    return s && s !== "-" && s !== "-- disabled --" && !s.startsWith("random");
  });
  if (valid.length === 0) return "-";
  return valid[Math.floor(Math.random() * valid.length)];
}

export const PortraitCreatorModal: React.FC<Props> = ({
  initialCharacter,
  availableLoras = [],
  onClose,
  onSaveCharacter,
  onSaveOutfit,
  onApplySceneDirectives
}) => {
  const { lang, bi } = useI18n();
  const [catalog, setCatalog] = useState<PortraitCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>("body");
  const [search, setSearch] = useState("");

  const [charName, setCharName] = useState(initialCharacter?.name ?? "");
  const [fixedNegative, setFixedNegative] = useState(initialCharacter?.fixedNegative ?? "");
  const [outfitName, setOutfitName] = useState("");
  const [state, setState] = useState<PortraitBuilderState>(initialCharacter?.portraitState ?? {});
  const [linkedLoras, setLinkedLoras] = useState<LoraEntry[]>(initialCharacter?.loras ?? []);
  const [faceRefImage, setFaceRefImage] = useState(initialCharacter?.faceRefImage ?? "");
  const [faceRefPreview, setFaceRefPreview] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    if (!faceRefImage.trim()) {
      setFaceRefPreview(null);
      return;
    }
    void window.studioAPI.resolveRefPreview(faceRefImage).then((res) => {
      if (active) setFaceRefPreview(res?.previewDataUrl ?? null);
    });
    return () => {
      active = false;
    };
  }, [faceRefImage]);

  const handlePickFaceRef = async () => {
    const prefix = slugify(charName.trim() || initialCharacter?.id || "personagem") + "_face";
    const res = await window.studioAPI.pickAndSaveRefImage(prefix);
    if (res) {
      setFaceRefImage(res.relativePath);
      setFaceRefPreview(res.previewDataUrl);
    }
  };

  const loadCatalog = async (force = false) => {
    setLoading(true);
    try {
      const cat = await window.studioAPI.getPortraitCatalog(force);
      setCatalog(cat);
      if (cat && Object.keys(state).length === 0) {
        const defaults: PortraitBuilderState = {};
        for (const [k, spec] of Object.entries(cat.fields)) {
          defaults[k] = spec.defaultValue;
        }
        setState(defaults);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCatalog(false);
  }, []);

  const compiled = useMemo(() => compilePortraitState(state), [state]);

  const setField = (key: string, value: string | number | boolean) => {
    setState((prev) => ({ ...prev, [key]: value }));
  };

  const resetKeys = (keys: string[]) => {
    if (!catalog) return;
    setState((prev) => {
      const next = { ...prev };
      for (const k of keys) {
        const spec = catalog.fields[k];
        if (!spec) continue;
        if (spec.kind === "select") next[k] = "-";
        else if (spec.kind === "boolean") next[k] = false;
        else next[k] = k.endsWith("_weight") ? 1 : 0;
      }
      return next;
    });
  };

  const randomizeTab = (tabId: TabId) => {
    if (!catalog) return;
    const tab = TABS.find((t) => t.id === tabId);
    if (!tab) return;
    setState((prev) => {
      const next = { ...prev };
      for (const k of tab.keys) {
        const spec = catalog.fields[k];
        if (!spec) continue;
        if (spec.kind === "select") {
          // Evita sortear campos secundarios exagerados juntos
          if (k === "nationality_2" || k === "beard" || k === "beard_color" || k === "style_2") continue;
          next[k] = pickRandomOption(spec.options);
        }
      }
      return next;
    });
  };

  const visibleKeys = useMemo(() => {
    if (!catalog) return [];
    const q = search.trim().toLowerCase();
    if (q) {
      return Object.keys(catalog.fields).filter((k) => {
        const pt = (LABELS_PT[k] ?? k).toLowerCase();
        const en = (LABELS_EN[k] ?? k).toLowerCase();
        return k.toLowerCase().includes(q) || pt.includes(q) || en.includes(q);
      });
    }
    const tab = TABS.find((t) => t.id === activeTab);
    return (tab?.keys ?? []).filter((k) => Boolean(catalog.fields[k]));
  }, [catalog, activeTab, search]);

  const handleSaveCharacter = async () => {
    const cleanName = charName.trim();
    if (!cleanName) {
      setNotice(
        bi(
          "Enter a name for the character before saving.",
          "Digite um nome para o personagem antes de salvar."
        )
      );
      return;
    }
    setSaving(true);
    try {
      const id = initialCharacter?.id || slugify(cleanName) || `char_${Date.now()}`;
      const entity: CharacterProfile = {
        id,
        name: cleanName,
        body: compiled.body,
        face: compiled.face,
        hair: compiled.hair,
        fixedNegative: fixedNegative.trim(),
        portraitState: state,
        ...(linkedLoras.length > 0 ? { loras: linkedLoras } : {}),
        ...(faceRefImage.trim() ? { faceRefImage: faceRefImage.trim() } : {})
      };
      await onSaveCharacter(entity);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOutfitOnly = async () => {
    if (!compiled.outfit.tags) {
      setNotice(
        bi(
          "Choose an Outfit or Lingerie in tab 6 before saving the separate outfit.",
          "Escolha uma Roupa ou Lingerie na aba 6 antes de salvar o traje separado."
        )
      );
      return;
    }
    const label =
      outfitName.trim() ||
      bi(`Outfit_${charName.trim() || "New"}`, `Traje_${charName.trim() || "Novo"}`);
    const entity: OutfitProfile = {
      id: slugify(label) || `outfit_${Date.now()}`,
      name: label,
      tags: compiled.outfit.tags,
      natural: compiled.outfit.natural
    };
    await onSaveOutfit(entity);
    setNotice(
      bi(
        `Outfit "${label}" saved separately to runtime/data/outfits/!`,
        `Roupa "${label}" salva separadamente em runtime/data/outfits/!`
      )
    );
  };

  const handleApplyScene = () => {
    if (!compiled.sceneDirectives.tags) {
      setNotice(
        bi(
          "Set Pose, Expression, Lighting, or Camera in tab 6 to apply to the scene.",
          "Defina Pose, Expressão, Iluminação ou Câmera na aba 6 para aplicar na cena."
        )
      );
      return;
    }
    onApplySceneDirectives(compiled.sceneDirectives.tags);
    setNotice(
      bi(
        "Pose, lighting, and camera applied to the current scene (without altering the character profile).",
        "Pose, iluminação e câmera aplicadas na cena atual (sem alterar a ficha do personagem)."
      )
    );
  };

  const renderField = (spec: PortraitFieldSpec) => {
    const label =
      lang === "pt-BR"
        ? (LABELS_PT[spec.key] ?? spec.key)
        : (LABELS_EN[spec.key] ?? LABELS_PT[spec.key] ?? spec.key);
    const val = state[spec.key] ?? spec.defaultValue;

    if (spec.kind === "select") {
      return (
        <div key={spec.key} className="pm-field">
          <div className="pm-field-head">
            <label title={spec.key}>{label}</label>
            <button
              className="small"
              title={bi("Randomize option", "Sortear opção")}
              onClick={() => setField(spec.key, pickRandomOption(spec.options))}
            >
              {bi("Random", "Sortear")}
            </button>
          </div>
          <select value={String(val)} onChange={(e) => setField(spec.key, e.target.value)}>
            {(spec.options ?? ["-"]).map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (spec.kind === "boolean") {
      return (
        <div key={spec.key} className="pm-field pm-bool">
          <label className="checkbox-row" title={spec.key}>
            <input
              type="checkbox"
              checked={Boolean(val)}
              onChange={(e) => setField(spec.key, e.target.checked)}
            />
            <span>{label}</span>
          </label>
        </div>
      );
    }

    const numeric = typeof val === "number" ? val : Number(val) || 0;
    const min = spec.min ?? 0;
    const max = spec.max ?? 2;
    const step = spec.step ?? 0.05;

    return (
      <div key={spec.key} className="pm-field">
        <div className="pm-field-head">
          <label title={spec.key}>{label}</label>
          <span className="pm-val">{numeric.toFixed(2)}</span>
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={numeric}
          onChange={(e) => setField(spec.key, Number(e.target.value))}
        />
      </div>
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal pm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span>
              {bi(
                "[PM] Detailed Character Creator (Portrait Master Engine)",
                "[PM] Criador Detalhado de Personagem (Motor Portrait Master)"
              )}
            </span>
            {catalog && (
              <span style={{ marginLeft: 10, fontSize: 11, color: "#93a1b8", fontWeight: 400 }}>
                {Object.keys(catalog.fields).length}{" "}
                {bi("controls loaded", "controles carregados")} ({catalog.source})
              </span>
            )}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button className="small" onClick={() => void loadCatalog(true)} disabled={loading}>
              {bi("Sync from ComfyUI", "Sincronizar do ComfyUI")}
            </button>
            <button className="small" onClick={onClose}>
              {bi("Close", "Fechar")}
            </button>
          </div>
        </div>

        <div className="pm-top-controls">
          <div className="field" style={{ flex: 1 }}>
            <label>{bi("Character Name", "Nome do Personagem")}</label>
            <input
              type="text"
              value={charName}
              onChange={(e) => setCharName(e.target.value)}
              placeholder={bi("E.g., Lyra, Kira, Marcus...", "Ex.: Lyra, Kira, Marcus...")}
            />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label>
              {bi(
                "Character Fixed Negatives (optional)",
                "Negativos Fixos do Personagem (opcional)"
              )}
            </label>
            <input
              type="text"
              value={fixedNegative}
              onChange={(e) => setFixedNegative(e.target.value)}
              placeholder={bi(
                "E.g., glasses, beard, short hair",
                "Ex.: glasses, beard, short hair"
              )}
            />
          </div>
          <div className="field" style={{ width: 240 }}>
            <label>
              {bi(
                "Search Control (e.g., eyes, nose, skin)",
                "Buscar Controle (ex.: olhos, nariz, pele)"
              )}
            </label>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={bi("Filter across 100+ controls...", "Filtrar entre 100+ controles...")}
            />
          </div>
        </div>

        {notice && (
          <div style={{ padding: "6px 14px", background: "rgba(99,102,241,0.18)", color: "#c7d2fe", fontSize: 12 }}>
            {notice}
          </div>
        )}

        <div className="pm-tabs-bar">
          <div className="pm-tabs">
            {TABS.map((t) => (
              <button
                key={t.id}
                className={!search && activeTab === t.id ? "active" : ""}
                onClick={() => {
                  setSearch("");
                  setActiveTab(t.id);
                }}
              >
                {bi(t.labelEn, t.labelPt)}
                {t.id === "loras" && linkedLoras.length > 0 ? ` (${linkedLoras.length})` : ""}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button className="small" onClick={() => randomizeTab(activeTab)} disabled={!catalog}>
              {bi("Randomize Tab", "Sortear Aba")}
            </button>
            <button
              className="small"
              onClick={() => {
                const tab = TABS.find((t) => t.id === activeTab);
                if (tab) resetKeys(tab.keys);
              }}
              disabled={!catalog}
            >
              {bi("Clear Tab", "Limpar Aba")}
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ flex: 1 }}>
          {activeTab === "loras" && !search ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="section-card">
                <div className="section-header">
                  <span className="section-title">
                    {bi(
                      "Face Reference (IP-Adapter — runtime/data/refs/)",
                      "Referência Facial (IP-Adapter — runtime/data/refs/)"
                    )}
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" className="small primary" onClick={() => void handlePickFaceRef()}>
                      {faceRefImage
                        ? bi("Change Image", "Trocar Imagem")
                        : bi("Choose Face", "Escolher Rosto")}
                    </button>
                    {faceRefImage && (
                      <button
                        type="button"
                        className="small"
                        onClick={() => {
                          setFaceRefImage("");
                          setFaceRefPreview(null);
                        }}
                      >
                        {bi("Remove", "Remover")}
                      </button>
                    )}
                  </div>
                </div>
                <div className="ref-picker-row">
                  <div className="ref-thumb-box">
                    {faceRefPreview ? (
                      <img src={faceRefPreview} alt={bi("Face Reference", "Referência Facial")} />
                    ) : (
                      <span>{bi("No face", "Sem rosto")}</span>
                    )}
                  </div>
                  <div className="ref-picker-meta">
                    <div className="ref-path-text">
                      {faceRefImage ||
                        bi("No face reference linked", "Nenhuma referência facial vinculada")}
                    </div>
                    <div className="ref-hint">
                      {bi(
                        "Saves a copy in runtime/data/refs/ and automatically links to IP-Adapter in Solo Mode and 2D Stage.",
                        "Salva uma cópia em runtime/data/refs/ e vincula automaticamente ao IP-Adapter no Modo Solo e no Palco 2D."
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <EntityLoraEditor
                availableLoras={availableLoras}
                value={linkedLoras}
                onChange={setLinkedLoras}
                title={bi(
                  "LoRAs Linked to Character (saved in JSON at runtime/data/characters/)",
                  "LoRAs Vinculadas ao Personagem (salvas no JSON em runtime/data/characters/)"
                )}
              />
            </div>
          ) : loading ? (
            <div style={{ padding: 24, textAlign: "center", color: "#93a1b8" }}>
              {bi(
                "Loading official Portrait Master lists directly from your ComfyUI...",
                "Carregando listas oficiais do Portrait Master direto do seu ComfyUI..."
              )}
            </div>
          ) : !catalog ? (
            <div className="error-banner">
              {bi(
                'Could not load Portrait Master fields. Check if ComfyUI is open and click "Sync from ComfyUI".',
                'Não foi possível carregar os campos do Portrait Master. Verifique se o ComfyUI está aberto e clique em "Sincronizar do ComfyUI".'
              )}
            </div>
          ) : (
            <>
              <div className="pm-grid">
                {visibleKeys.map((k) => renderField(catalog.fields[k]))}
              </div>

              {activeTab === "outfit_scene" && !search && (
                <div className="section-card" style={{ marginTop: 8 }}>
                  <div className="section-title">
                    {bi(
                      "Clean Separation (Do Not Mix with Body)",
                      "Separação Limpa (Não Misturar com o Corpo)"
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
                    <div className="field" style={{ flex: 1, minWidth: 200 }}>
                      <label>
                        {bi(
                          "Name to Save Chosen Outfit Separately",
                          "Nome para Salvar a Roupa Escolhida Separadamente"
                        )}
                      </label>
                      <input
                        type="text"
                        value={outfitName}
                        onChange={(e) => setOutfitName(e.target.value)}
                        placeholder={bi(
                          "E.g., Evening Dress, Lace Lingerie...",
                          "Ex.: Vestido Noturno, Lingerie Renda..."
                        )}
                      />
                    </div>
                    <button onClick={handleSaveOutfitOnly}>
                      {bi(
                        "Save Outfit to runtime/data/outfits/",
                        "Salvar Roupa em runtime/data/outfits/"
                      )}
                    </button>
                    <button className="primary" onClick={handleApplyScene}>
                      {bi(
                        "Apply Pose / Lighting / Camera to Current Scene",
                        "Aplicar Pose / Luz / Câmera na Cena Atual"
                      )}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="pm-preview-box">
          <div>
            <strong>{bi("Body:", "Corpo:")}</strong> {compiled.body.tags || bi("(empty)", "(vazio)")}
          </div>
          <div>
            <strong>{bi("Face / Skin / Makeup:", "Rosto / Pele / Maquiagem:")}</strong>{" "}
            {compiled.face.tags || bi("(empty)", "(vazio)")}
          </div>
          <div>
            <strong>{bi("Hair:", "Cabelo:")}</strong> {compiled.hair.tags || bi("(empty)", "(vazio)")}
          </div>
        </div>

        <div className="modal-footer">
          <button onClick={onClose}>{bi("Cancel", "Cancelar")}</button>
          <button className="primary" onClick={handleSaveCharacter} disabled={saving || !charName.trim()}>
            {saving
              ? bi("Saving JSON...", "Salvando JSON...")
              : bi("Save Character Profile (Separate)", "Salvar Ficha do Personagem (Separada)")}
          </button>
        </div>
      </div>
    </div>
  );
};