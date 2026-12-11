import React, { useEffect, useState } from "react";
import {
  CharacterProfile,
  ComfySystemInfo,
  ImageReadEngine,
  ImageReadProgressEvent,
  ImageReadResult,
  OutfitProfile,
  Wd14Info
} from "../../shared/types";
import { useI18n } from "../i18n";

export interface ImageReaderScenePayload {
  characterName: string;
  bodyTags: string;
  bodyNatural: string;
  faceTags: string;
  faceNatural: string;
  hairTags: string;
  hairNatural: string;
  outfitTags: string;
  outfitNatural: string;
  sceneTags: string;
  sceneNatural: string;
}

interface Props {
  comfyConnected: boolean;
  system: ComfySystemInfo | null;
  replaceUnderscore: boolean;
  initialRefPath?: string | null;
  onClose: () => void;
  onSaveCharacter: (char: CharacterProfile) => Promise<void>;
  onSaveOutfit: (outfit: OutfitProfile) => Promise<void>;
  onApplyAllToScene: (payload: ImageReaderScenePayload) => void;
  onMemoryFreed?: () => Promise<void>;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function formatTag(tag: string, replaceUnderscore: boolean): string {
  return replaceUnderscore ? tag.replace(/_/g, " ") : tag;
}

function joinFormatted(tags: string[], replaceUnderscore: boolean): string {
  return tags.map((t) => formatTag(t, replaceUnderscore)).join(", ");
}

const DEFAULT_FLORENCE_MODELS = [
  "microsoft/Florence-2-large-ft",
  "microsoft/Florence-2-base-ft",
  "MiaoshouAI/Florence-2-large-PromptGen-v2.0",
  "MiaoshouAI/Florence-2-base-PromptGen-v2.0"
];

const DEFAULT_FLORENCE_TASKS = [
  "more_detailed_caption",
  "detailed_caption",
  "caption",
  "prompt_gen_mixed_caption_plus",
  "prompt_gen_mixed_caption",
  "prompt_gen_tags",
  "prompt_gen_analyze"
];

const DEFAULT_JOY_TYPES = [
  "Descriptive",
  "Descriptive (Casual)",
  "Straightforward",
  "Stable Diffusion Prompt",
  "Danbooru tag list",
  "Booru-like tag list"
];

export const ImageReaderModal: React.FC<Props> = ({
  comfyConnected,
  system,
  replaceUnderscore,
  initialRefPath,
  onClose,
  onSaveCharacter,
  onSaveOutfit,
  onApplyAllToScene,
  onMemoryFreed
}) => {
  const { bi } = useI18n();
  // Seletor de Motor (WD14 / Florence-2 / JoyCaption)
  const [engine, setEngine] = useState<ImageReadEngine>("wd14");

  // WD14
  const [wd14Info, setWd14Info] = useState<Wd14Info | null>(null);
  const [model, setModel] = useState("wd-v1-4-moat-tagger-v2");
  const [threshold, setThreshold] = useState(0.35);
  const [characterThreshold, setCharacterThreshold] = useState(0.85);

  // Florence-2
  const florenceModels =
    system?.florence2Models && system.florence2Models.length > 0
      ? system.florence2Models
      : DEFAULT_FLORENCE_MODELS;
  const florenceTasks =
    system?.florence2Tasks && system.florence2Tasks.length > 0
      ? system.florence2Tasks
      : DEFAULT_FLORENCE_TASKS;
  const [florenceModel, setFlorenceModel] = useState(
    florenceModels.includes("microsoft/Florence-2-large-ft")
      ? "microsoft/Florence-2-large-ft"
      : florenceModels[0]
  );
  const [florenceTask, setFlorenceTask] = useState(
    florenceTasks.includes("more_detailed_caption") ? "more_detailed_caption" : florenceTasks[0]
  );

  // JoyCaption
  const joyModels =
    system?.joyCaptionModels && system.joyCaptionModels.length > 0
      ? system.joyCaptionModels
      : ["fancyfeast/llama-joycaption-beta-one-hf-llava"];
  const joyTypes =
    system?.joyCaptionTypes && system.joyCaptionTypes.length > 0
      ? system.joyCaptionTypes
      : DEFAULT_JOY_TYPES;
  const [joyModel, setJoyModel] = useState(joyModels[0]);
  const [joyQuantization, setJoyQuantization] = useState("nf4");
  const [joyCaptionType, setJoyCaptionType] = useState(
    joyTypes.includes("Descriptive") ? "Descriptive" : joyTypes[0]
  );
  const [joyCaptionLength, setJoyCaptionLength] = useState("long");
  const [joyIncludeLighting, setJoyIncludeLighting] = useState(true);
  const [joyIncludeCamera, setJoyIncludeCamera] = useState(true);
  const [joyIncludeNsfw, setJoyIncludeNsfw] = useState(true);
  const [joyAvoidMeta, setJoyAvoidMeta] = useState(true);

  // Proteção de VRAM + LLM Local
  const [freeBeforeAndAfter, setFreeBeforeAndAfter] = useState(true);
  const [splitWithLocalLlm, setSplitWithLocalLlm] = useState(true);

  // Imagem selecionada antes/depois da análise
  const [pickedFilePath, setPickedFilePath] = useState<string | null>(null);
  const [pickedBase64, setPickedBase64] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Estado da análise
  const [analyzing, setAnalyzing] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string>("");
  const [result, setResult] = useState<ImageReadResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [showRawTags, setShowRawTags] = useState(false);
  const [showNaturalFields, setShowNaturalFields] = useState(true);

  // Descrição Natural Completa + 5 Blocos editáveis separados
  const [fullNaturalDesc, setFullNaturalDesc] = useState("");
  const [charName, setCharName] = useState("");
  const [outfitName, setOutfitName] = useState("");
  const [includeCharTag, setIncludeCharTag] = useState(true);

  const [bodyTags, setBodyTags] = useState("");
  const [bodyNatural, setBodyNatural] = useState("");
  const [faceTags, setFaceTags] = useState("");
  const [faceNatural, setFaceNatural] = useState("");
  const [hairTags, setHairTags] = useState("");
  const [hairNatural, setHairNatural] = useState("");
  const [outfitTags, setOutfitTags] = useState("");
  const [outfitNatural, setOutfitNatural] = useState("");
  const [sceneTags, setSceneTags] = useState("");
  const [sceneNatural, setSceneNatural] = useState("");

  const [savingChar, setSavingChar] = useState(false);
  const [savingOutfit, setSavingOutfit] = useState(false);

  useEffect(() => {
    let active = true;
    void window.studioAPI.getWd14Info().then((info) => {
      if (!active) return;
      setWd14Info(info);
      if (info.defaultModel) setModel(info.defaultModel);
    });

    const unsub = window.studioAPI.onImageReadProgress((ev: ImageReadProgressEvent) => {
      setProgressMsg(ev.message);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Pré-carrega imagem enviada diretamente do modo IMG2IMG / Inpaint
  useEffect(() => {
    let active = true;
    if (!initialRefPath?.trim()) return;
    void window.studioAPI.resolveRefPreview(initialRefPath).then((res) => {
      if (!active || !res) return;
      setPickedFilePath(res.absolutePath);
      setPickedBase64(null);
      setFileName(res.relativePath.split(/[\\/]/).pop() || res.relativePath);
      setPreviewUrl(res.previewDataUrl);
    });
    return () => {
      active = false;
    };
  }, [initialRefPath]);

  const handlePickNativeFile = async () => {
    setErrorMsg(null);
    try {
      const picked = await window.studioAPI.pickImageFile();
      if (!picked) return;
      setPickedFilePath(picked.filePath);
      setPickedBase64(null);
      setFileName(picked.fileName);
      setPreviewUrl(picked.previewDataUrl);
      setResult(null);
      setActionNotice(null);
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
    }
  };

  const handleDroppedFile = (file: File) => {
    setErrorMsg(null);
    const valid = /\.(png|jpe?g|webp)$/i.test(file.name) || file.type.startsWith("image/");
    if (!valid) {
      setErrorMsg(
        bi(
          "Invalid format. Drag a PNG, JPG, JPEG, or WEBP image.",
          "Formato inválido. Arraste uma imagem PNG, JPG, JPEG ou WEBP."
        )
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : null;
      if (!dataUrl) {
        setErrorMsg(
          bi(
            "Could not read the bytes of the dropped image.",
            "Não foi possível ler os bytes da imagem arrastada."
          )
        );
        return;
      }
      setPickedFilePath(null);
      setPickedBase64(dataUrl);
      setFileName(file.name);
      setPreviewUrl(dataUrl);
      setResult(null);
      setActionNotice(null);
    };
    reader.onerror = () => {
      setErrorMsg(bi("Error reading the dropped file.", "Erro ao ler o arquivo arrastado."));
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyze = async () => {
    if (!comfyConnected) {
      setErrorMsg(
        bi(
          "ComfyUI disconnected. Open local ComfyUI (127.0.0.1:8188) before analyzing.",
          "ComfyUI desconectado. Abra o ComfyUI local (127.0.0.1:8188) antes de analisar."
        )
      );
      return;
    }
    if (!pickedFilePath && !pickedBase64) {
      setErrorMsg(bi("Choose or drag an image first.", "Escolha ou arraste uma imagem primeiro."));
      return;
    }

    setErrorMsg(null);
    setActionNotice(null);
    setAnalyzing(true);
    setProgressMsg(
      bi(
        `Preparing reading with ${engine.toUpperCase()}...`,
        `Preparando leitura com ${engine.toUpperCase()}...`
      )
    );

    try {
      const res = await window.studioAPI.readImage({
        engine,
        filePath: pickedFilePath ?? undefined,
        imageBase64: pickedBase64 ?? undefined,
        fileName: fileName || undefined,
        model,
        threshold,
        characterThreshold,
        florenceModel,
        florenceTask,
        joyModel,
        joyQuantization,
        joyCaptionType,
        joyCaptionLength,
        joyExtraOptions: {
          includeLighting: joyIncludeLighting,
          includeCameraAngle: joyIncludeCamera,
          includeNsfw: joyIncludeNsfw,
          avoidMeta: joyAvoidMeta
        },
        freeBeforeRead: freeBeforeAndAfter,
        autoFreeMemory: freeBeforeAndAfter,
        splitWithLocalLlm
      });

      setResult(res);
      if (res.previewUrl) {
        setPreviewUrl(res.previewUrl);
      }

      setFullNaturalDesc(res.rawNaturalDescription ?? "");
      setCharName(res.suggested.characterName || bi("Extracted Character", "Personagem Extraído"));
      setOutfitName(
        bi(
          `Outfit — ${res.suggested.characterName || "Extracted"}`,
          `Roupa — ${res.suggested.characterName || "Extraída"}`
        )
      );
      setIncludeCharTag(Boolean(res.suggested.characterTag));

      setBodyTags(res.suggested.body.tags ? res.suggested.body.tags : joinFormatted(res.groups.body, replaceUnderscore));
      setBodyNatural(res.suggested.body.natural);
      setFaceTags(res.suggested.face.tags ? res.suggested.face.tags : joinFormatted(res.groups.face, replaceUnderscore));
      setFaceNatural(res.suggested.face.natural);
      setHairTags(res.suggested.hair.tags ? res.suggested.hair.tags : joinFormatted(res.groups.hair, replaceUnderscore));
      setHairNatural(res.suggested.hair.natural);
      setOutfitTags(res.suggested.outfit.tags ? res.suggested.outfit.tags : joinFormatted(res.groups.outfit, replaceUnderscore));
      setOutfitNatural(res.suggested.outfit.natural);
      setSceneTags(res.suggested.scene.tags ? res.suggested.scene.tags : joinFormatted(res.groups.scene, replaceUnderscore));
      setSceneNatural(res.suggested.scene.natural);

      if (res.memoryFreed && onMemoryFreed) {
        void onMemoryFreed();
      }
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
    } finally {
      setAnalyzing(false);
    }
  };

  const appendTagToBlock = (
    block: "body" | "face" | "hair" | "outfit" | "scene",
    rawTag: string
  ) => {
    const formatted = formatTag(rawTag, replaceUnderscore);
    const naturalWord = rawTag.replace(/_/g, " ");
    const appendText = (prev: string, item: string) => {
      const clean = prev.trim();
      if (!clean) return item;
      if (clean.toLowerCase().includes(item.toLowerCase())) return prev;
      return `${clean}, ${item}`;
    };

    if (block === "body") {
      setBodyTags((p) => appendText(p, formatted));
      setBodyNatural((p) => appendText(p, naturalWord));
    } else if (block === "face") {
      setFaceTags((p) => appendText(p, formatted));
      setFaceNatural((p) => appendText(p, naturalWord));
    } else if (block === "hair") {
      setHairTags((p) => appendText(p, formatted));
      setHairNatural((p) => appendText(p, naturalWord));
    } else if (block === "outfit") {
      setOutfitTags((p) => appendText(p, formatted));
      setOutfitNatural((p) => appendText(p, naturalWord));
    } else if (block === "scene") {
      setSceneTags((p) => appendText(p, formatted));
      setSceneNatural((p) => appendText(p, naturalWord));
    }
  };

  const buildFinalBodyTags = (): string => {
    const parts: string[] = [];
    if (includeCharTag && result?.suggested.characterTag) {
      parts.push(formatTag(result.suggested.characterTag, replaceUnderscore));
    }
    if (bodyTags.trim()) {
      parts.push(bodyTags.trim());
    }
    return parts.join(", ");
  };

  const handleSaveCharacterClick = async () => {
    if (!result) return;
    const cleanName =
      charName.trim() ||
      result.suggested.characterName ||
      bi("Extracted Character", "Personagem Extraído");
    setSavingChar(true);
    setErrorMsg(null);
    try {
      const id =
        slugify(result.suggested.characterTag || cleanName) || `char_img_${Date.now()}`;
      const profile: CharacterProfile = {
        id,
        name: cleanName,
        body: {
          tags: buildFinalBodyTags(),
          natural: bodyNatural.trim()
        },
        face: {
          tags: faceTags.trim(),
          natural: faceNatural.trim()
        },
        hair: {
          tags: hairTags.trim(),
          natural: hairNatural.trim()
        },
        fixedNegative: ""
      };
      await onSaveCharacter(profile);
      setActionNotice(
        bi(
          `Character "${cleanName}" saved to runtime/data/characters/ (tags + natural) and selected!`,
          `Personagem "${cleanName}" salvo em runtime/data/characters/ (tags + natural) e selecionado!`
        )
      );
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
    } finally {
      setSavingChar(false);
    }
  };

  const handleSaveOutfitClick = async () => {
    if (!result) return;
    if (!outfitTags.trim() && !outfitNatural.trim()) {
      setErrorMsg(
        bi(
          "The Outfit & Accessories block is empty. Add or move tags before saving.",
          "O bloco de Roupa e Acessórios está vazio. Adicione ou mova tags antes de salvar."
        )
      );
      return;
    }
    const cleanName =
      outfitName.trim() ||
      bi(`Outfit — ${charName.trim() || "Extracted"}`, `Roupa — ${charName.trim() || "Extraída"}`);
    setSavingOutfit(true);
    setErrorMsg(null);
    try {
      const id = slugify(cleanName) || `outfit_img_${Date.now()}`;
      const outfit: OutfitProfile = {
        id,
        name: cleanName,
        tags: outfitTags.trim(),
        natural: outfitNatural.trim()
      };
      await onSaveOutfit(outfit);
      setActionNotice(
        bi(
          `Outfit "${cleanName}" saved separately to runtime/data/outfits/ (tags + natural)!`,
          `Roupa "${cleanName}" salva separadamente em runtime/data/outfits/ (tags + natural)!`
        )
      );
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
    } finally {
      setSavingOutfit(false);
    }
  };

  const handleApplyAllClick = () => {
    if (!result) return;
    onApplyAllToScene({
      characterName: charName.trim() || result.suggested.characterName,
      bodyTags: buildFinalBodyTags(),
      bodyNatural: bodyNatural.trim(),
      faceTags: faceTags.trim(),
      faceNatural: faceNatural.trim(),
      hairTags: hairTags.trim(),
      hairNatural: hairNatural.trim(),
      outfitTags: outfitTags.trim(),
      outfitNatural: outfitNatural.trim(),
      sceneTags: sceneTags.trim(),
      sceneNatural: sceneNatural.trim()
    });
    onClose();
  };

  const wd14Avail = wd14Info ? wd14Info.available : true;
  const florenceAvail = Boolean(system?.florence2Available);
  const joyAvail = Boolean(system?.joyCaptionAvailable);
  const hasImage = Boolean(pickedFilePath || pickedBase64);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal ir-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>
            {bi(
              "VLM Image Reader — WD14 · Florence-2 · JoyCaption",
              "Leitor de Imagens VLM — WD14 · Florence-2 · JoyCaption"
            )}
          </span>
          <button className="small" onClick={onClose}>
            {bi("Close", "Fechar")}
          </button>
        </div>

        {/* Seletor de Motor de Leitura */}
        <div className="vlm-engine-bar">
          <button
            type="button"
            className={`vlm-engine-card ${engine === "wd14" ? "active" : ""}`}
            disabled={!wd14Avail}
            onClick={() => setEngine("wd14")}
          >
            <div className="vlm-engine-title">
              <strong>WD14 Tagger</strong>
              <span className="guide-badge">{bi("Fast · Light", "Rápido · Leve")}</span>
            </div>
            <div className="vlm-engine-desc">
              {bi(
                "Ideal for Danbooru Tags (Anime & 2.5D)",
                "Ideal p/ Tags Danbooru (Anime & 2.5D)"
              )}
            </div>
          </button>

          <button
            type="button"
            className={`vlm-engine-card ${engine === "florence2" ? "active" : ""}`}
            disabled={!florenceAvail}
            onClick={() => setEngine("florence2")}
            title={
              florenceAvail
                ? bi(
                    "DownloadAndLoadFlorence2Model + Florence2Run detected",
                    "DownloadAndLoadFlorence2Model + Florence2Run detectados"
                  )
                : bi(
                    "Florence-2 nodes not detected in ComfyUI",
                    "Nós Florence-2 não detectados no ComfyUI"
                  )
            }
          >
            <div className="vlm-engine-title">
              <strong>Florence-2</strong>
              <span className={`guide-badge ${florenceAvail ? "fam-illustrious" : ""}`}>
                {florenceAvail ? "~2 GB VRAM" : bi("Unavailable", "Indisponível")}
              </span>
            </div>
            <div className="vlm-engine-desc">
              {bi(
                "Fast Natural Description for 3D & Photos",
                "Descrição Natural Rápida p/ 3D & Fotos"
              )}
            </div>
          </button>

          <button
            type="button"
            className={`vlm-engine-card ${engine === "joycaption" ? "active" : ""}`}
            disabled={!joyAvail}
            onClick={() => setEngine("joycaption")}
            title={
              joyAvail
                ? bi(
                    "LayerUtility: LoadJoyCaptionBeta1Model (NF4 4-bit) + JoyCaptionBeta1 detected",
                    "LayerUtility: LoadJoyCaptionBeta1Model (NF4 4-bit) + JoyCaptionBeta1 detectados"
                  )
                : bi(
                    "JoyCaption nodes not detected in ComfyUI",
                    "Nós JoyCaption não detectados no ComfyUI"
                  )
            }
          >
            <div className="vlm-engine-title">
              <strong>JoyCaption Beta 1</strong>
              <span className={`guide-badge ${joyAvail ? "fam-noobai" : ""}`}>
                {joyAvail ? "~5-7 GB VRAM (NF4)" : bi("Unavailable", "Indisponível")}
              </span>
            </div>
            <div className="vlm-engine-desc">
              {bi(
                "Best for 3D Games, Realism & Full Details",
                "Melhor p/ 3D Jogos, Realismo e Detalhes Completos"
              )}
            </div>
          </button>
        </div>

        {/* Controles Específicos do Motor */}
        <div className="ir-controls-bar">
          {engine === "wd14" && (
            <>
              <div className="ir-control-group">
                <label>
                  {bi("General Threshold:", "Threshold Geral:")}{" "}
                  <strong>{threshold.toFixed(2)}</strong>
                </label>
                <input
                  type="range"
                  min={0.1}
                  max={0.9}
                  step={0.05}
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                />
              </div>

              <div className="ir-control-group">
                <label>
                  {bi("Character Threshold:", "Threshold Personagem:")}{" "}
                  <strong>{characterThreshold.toFixed(2)}</strong>
                </label>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={characterThreshold}
                  onChange={(e) => setCharacterThreshold(Number(e.target.value))}
                />
              </div>

              <div className="ir-control-group" style={{ minWidth: 200 }}>
                <label>{bi("WD14 Model", "Modelo WD14")}</label>
                <select value={model} onChange={(e) => setModel(e.target.value)}>
                  {(wd14Info?.models ?? [model]).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {engine === "florence2" && (
            <>
              <div className="ir-control-group" style={{ minWidth: 240 }}>
                <label>{bi("Florence-2 Model", "Modelo Florence-2")}</label>
                <select value={florenceModel} onChange={(e) => setFlorenceModel(e.target.value)}>
                  {florenceModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="ir-control-group" style={{ minWidth: 200 }}>
                <label>{bi("Task", "Tarefa (Task)")}</label>
                <select value={florenceTask} onChange={(e) => setFlorenceTask(e.target.value)}>
                  {florenceTasks.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {engine === "joycaption" && (
            <>
              <div className="ir-control-group" style={{ minWidth: 220 }}>
                <label>{bi("JoyCaption Model", "Modelo JoyCaption")}</label>
                <select value={joyModel} onChange={(e) => setJoyModel(e.target.value)}>
                  {joyModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="ir-control-group" style={{ minWidth: 110 }}>
                <label>{bi("Quantization", "Quantização")}</label>
                <select value={joyQuantization} onChange={(e) => setJoyQuantization(e.target.value)}>
                  <option value="nf4">nf4 (4-bit · 12GB)</option>
                  <option value="int8">int8 (8-bit)</option>
                  <option value="bf16">bf16 (16-bit)</option>
                </select>
              </div>
              <div className="ir-control-group" style={{ minWidth: 170 }}>
                <label>{bi("Caption Type", "Tipo de Caption")}</label>
                <select value={joyCaptionType} onChange={(e) => setJoyCaptionType(e.target.value)}>
                  {joyTypes.map((ct) => (
                    <option key={ct} value={ct}>
                      {ct}
                    </option>
                  ))}
                </select>
              </div>
              <div className="ir-control-group" style={{ minWidth: 120 }}>
                <label>{bi("Length", "Tamanho")}</label>
                <select value={joyCaptionLength} onChange={(e) => setJoyCaptionLength(e.target.value)}>
                  <option value="short">{bi("Short", "Curta")}</option>
                  <option value="medium-length">{bi("Medium", "Média")}</option>
                  <option value="long">{bi("Long", "Longa")}</option>
                  <option value="very long">{bi("Very Long", "Muito Longa")}</option>
                </select>
              </div>
            </>
          )}

          <div className="vlm-flags-row">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={freeBeforeAndAfter}
                onChange={(e) => setFreeBeforeAndAfter(e.target.checked)}
              />
              <span>
                {bi(
                  "Clear VRAM before and after reading (Recommended 12 GB)",
                  "Limpar VRAM antes e depois da leitura (Recomendado 12 GB)"
                )}
              </span>
            </label>

            {engine !== "wd14" && (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={splitWithLocalLlm}
                  onChange={(e) => setSplitWithLocalLlm(e.target.checked)}
                />
                <span>
                  {bi(
                    "Split into blocks + generate Tags with Local LLM (if open)",
                    "Separar em blocos + gerar Tags com LLM Local (se aberto)"
                  )}
                </span>
              </label>
            )}

            {engine === "joycaption" && (
              <div className="chips">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={joyIncludeLighting}
                    onChange={(e) => setJoyIncludeLighting(e.target.checked)}
                  />
                  <span>{bi("Lighting", "Luz")}</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={joyIncludeCamera}
                    onChange={(e) => setJoyIncludeCamera(e.target.checked)}
                  />
                  <span>{bi("Camera", "Câmera")}</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={joyIncludeNsfw}
                    onChange={(e) => setJoyIncludeNsfw(e.target.checked)}
                  />
                  <span>{bi("Unrestricted NSFW", "NSFW livre")}</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={joyAvoidMeta}
                    onChange={(e) => setJoyAvoidMeta(e.target.checked)}
                  />
                  <span>{bi("No meta-phrases", "Sem meta-frases")}</span>
                </label>
              </div>
            )}
          </div>

          <button
            className="primary"
            onClick={() => void handleAnalyze()}
            disabled={analyzing || !hasImage || !comfyConnected}
            style={{ padding: "8px 14px", marginLeft: "auto" }}
          >
            {analyzing
              ? bi("Analyzing...", "Analisando...")
              : bi(`Analyze with ${engine.toUpperCase()}`, `Analisar com ${engine.toUpperCase()}`)}
          </button>
        </div>

        {analyzing && (
          <div className="ir-progress-strip">
            <div className="ir-spinner" />
            <span>{progressMsg || bi("Processing image in ComfyUI...", "Processando imagem no ComfyUI...")}</span>
          </div>
        )}

        {actionNotice && (
          <div style={{ padding: "8px 14px 0 14px" }}>
            <div className="ok-banner">{actionNotice}</div>
          </div>
        )}

        {errorMsg && (
          <div style={{ padding: "8px 14px 0 14px" }}>
            <div className="error-banner">{errorMsg}</div>
          </div>
        )}

        <div className="ir-layout">
          {/* Coluna Esquerda */}
          <div className="ir-left">
            <div
              className={`ir-dropzone ${isDragging ? "dragging" : ""} ${previewUrl ? "has-image" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) handleDroppedFile(dropped);
              }}
              onClick={() => void handlePickNativeFile()}
            >
              {previewUrl ? (
                <img src={previewUrl} alt={fileName || bi("Preview", "Prévia")} />
              ) : (
                <div className="ir-drop-placeholder">
                  <strong>{bi("Drag and drop an image here", "Arraste e solte uma imagem aqui")}</strong>
                  <span>
                    {bi(
                      "or click to choose a file (.png, .jpg, .jpeg, .webp)",
                      "ou clique para escolher um arquivo (.png, .jpg, .jpeg, .webp)"
                    )}
                  </span>
                </div>
              )}
            </div>

            <div style={{ display: "flex", gap: 6, alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: 11, color: "#93a1b8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {fileName
                  ? bi(`File: ${fileName}`, `Arquivo: ${fileName}`)
                  : bi("No image selected", "Nenhuma imagem selecionada")}
              </span>
              <button className="small" onClick={() => void handlePickNativeFile()}>
                {bi("Choose File...", "Escolher Arquivo...")}
              </button>
            </div>

            {result && (
              <>
                <div className="section-card" style={{ gap: 6 }}>
                  <div className="section-header">
                    <span className="section-title">
                      {bi("Extraction Summary", "Resumo da Extração")}
                    </span>
                    <span className={`badge ${result.memoryFreed ? "ok" : ""}`} style={{ fontSize: 10 }}>
                      {result.memoryFreed
                        ? bi("VRAM Freed", "VRAM Liberada")
                        : `${result.rawTags.length} tags`}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: "#93a1b8" }}>
                    {bi("Engine:", "Motor:")}{" "}
                    <strong>{(result.engineUsed || engine).toUpperCase()}</strong> ·{" "}
                    {bi("Split:", "Separação:")}{" "}
                    <strong>
                      {result.splitMethod === "local_llm"
                        ? bi("Local LLM", "LLM Local")
                        : result.splitMethod === "offline_heuristic"
                          ? bi("Offline Heuristic", "Heurística Offline")
                          : bi("WD14 Rules", "Regras WD14")}
                    </strong>
                    <br />
                    {bi("Model:", "Modelo:")} <code>{result.modelUsed}</code>
                  </div>

                  {result.groups.character.length > 0 && (
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={includeCharTag}
                        onChange={(e) => setIncludeCharTag(e.target.checked)}
                      />
                      <span>
                        {bi("Detected character:", "Personagem detectado:")}{" "}
                        <strong>{formatTag(result.suggested.characterTag, replaceUnderscore)}</strong>
                      </span>
                    </label>
                  )}

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button className="small" onClick={() => setShowRawTags((v) => !v)}>
                      {showRawTags
                        ? bi("Hide Raw Tags", "Ocultar Tags Brutas")
                        : bi(`Raw Tags (${result.rawTags.length})`, `Tags Brutas (${result.rawTags.length})`)}
                    </button>
                    <button className="small" onClick={() => setShowNaturalFields((v) => !v)}>
                      {showNaturalFields
                        ? bi("Hide Natural Fields", "Ocultar Campos Naturais")
                        : bi("Show Natural Fields", "Mostrar Campos Naturais")}
                    </button>
                  </div>

                  {showRawTags && (
                    <textarea
                      className="mono"
                      readOnly
                      style={{ minHeight: 84, fontSize: 11 }}
                      value={joinFormatted(result.rawTags, replaceUnderscore)}
                    />
                  )}
                </div>

                {result.groups.other.length > 0 && (
                  <div className="section-card" style={{ gap: 6 }}>
                    <span className="section-title">
                      {bi(
                        `Extra / Unclassified Tags (${result.groups.other.length})`,
                        `Tags Extras / Não Classificadas (${result.groups.other.length})`
                      )}
                    </span>
                    <div className="ir-other-chips">
                      {result.groups.other.map((tag) => (
                        <span key={tag} className="tag-rel-chip" style={{ cursor: "default" }} title={tag}>
                          <span>{formatTag(tag, replaceUnderscore)}</span>
                          <button type="button" className="small" style={{ padding: "1px 4px", fontSize: 10 }} title={bi("Add to Body", "Adicionar em Corpo")} onClick={() => appendTagToBlock("body", tag)}>{bi("+Bd", "+Co")}</button>
                          <button type="button" className="small" style={{ padding: "1px 4px", fontSize: 10 }} title={bi("Add to Face", "Adicionar em Rosto")} onClick={() => appendTagToBlock("face", tag)}>{bi("+Fc", "+Ro")}</button>
                          <button type="button" className="small" style={{ padding: "1px 4px", fontSize: 10 }} title={bi("Add to Hair", "Adicionar em Cabelo")} onClick={() => appendTagToBlock("hair", tag)}>{bi("+Hr", "+Ca")}</button>
                          <button type="button" className="small" style={{ padding: "1px 4px", fontSize: 10 }} title={bi("Add to Outfit", "Adicionar em Roupa")} onClick={() => appendTagToBlock("outfit", tag)}>{bi("+Ot", "+Rp")}</button>
                          <button type="button" className="small" style={{ padding: "1px 4px", fontSize: 10 }} title={bi("Add to Scenery", "Adicionar em Cenário")} onClick={() => appendTagToBlock("scene", tag)}>{bi("+Sc", "+Cn")}</button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Coluna Direita: Descrição Natural Completa + 5 blocos editáveis separados */}
          <div className="ir-right">
            {!result ? (
              <div className="ir-empty-right">
                <strong>
                  {bi("Multi-Engine Image Reader (V1.2)", "Leitor de Imagens Multi-Motor (V1.2)")}
                </strong>
                <p>
                  • <strong>WD14 Tagger</strong>:{" "}
                  {bi(
                    "ultra-fast for extracting Danbooru tags from anime/2.5D.",
                    "ultrarrápido para extrair tags Danbooru de anime/2.5D."
                  )}
                  <br />
                  • <strong>Florence-2</strong>:{" "}
                  {bi(
                    "lightweight VLM (~2 GB VRAM) for fast natural descriptions of 3D and photos.",
                    "VLM leve (~2 GB VRAM) para descrição natural rápida de 3D e fotos."
                  )}
                  <br />
                  • <strong>JoyCaption Beta 1 (NF4)</strong>:{" "}
                  {bi(
                    "detailed uncensored description for 3D games, realism, lighting, and complex outfits.",
                    "descrição detalhada sem censura para 3D jogos, realismo, iluminação e roupas complexas."
                  )}
                </p>
              </div>
            ) : (
              <>
                {fullNaturalDesc && (
                  <div className="section-card">
                    <div className="section-header">
                      <span className="section-title">
                        {bi("Full Natural Description (VLM)", "Descrição Natural Completa (VLM)")}
                      </span>
                      <button
                        type="button"
                        className="small"
                        onClick={() => void navigator.clipboard?.writeText(fullNaturalDesc)}
                      >
                        {bi("Copy Text", "Copiar Texto")}
                      </button>
                    </div>
                    <textarea
                      value={fullNaturalDesc}
                      onChange={(e) => setFullNaturalDesc(e.target.value)}
                      style={{ minHeight: 82 }}
                    />
                  </div>
                )}

                <div className="section-card">
                  <div className="row-2">
                    <div className="field">
                      <label>
                        {bi(
                          "Name to Save Character (Body + Face + Hair)",
                          "Nome para Salvar o Personagem (Corpo + Rosto + Cabelo)"
                        )}
                      </label>
                      <input
                        type="text"
                        value={charName}
                        onChange={(e) => setCharName(e.target.value)}
                        placeholder={bi(
                          "E.g., Frieren / Reference Character",
                          "Ex.: Frieren / Personagem Referência"
                        )}
                      />
                    </div>
                    <div className="field">
                      <label>
                        {bi("Name to Save Separate Outfit", "Nome para Salvar a Roupa Separada")}
                      </label>
                      <input
                        type="text"
                        value={outfitName}
                        onChange={(e) => setOutfitName(e.target.value)}
                        placeholder={bi(
                          "E.g., Cyberpunk Jacket / White Dress",
                          "Ex.: Jaqueta Cyberpunk / Vestido Branco"
                        )}
                      />
                    </div>
                  </div>
                </div>

                <div className="ir-blocks-grid">
                  <div className="section-card">
                    <div className="section-header">
                      <span className="section-title">
                        1. {bi("Body / Physique", "Corpo / Fisionomia")}
                      </span>
                      <button className="small" onClick={() => { setBodyTags(""); setBodyNatural(""); }}>
                        {bi("Clear", "Limpar")}
                      </button>
                    </div>
                    <div className="field">
                      <label>Tags</label>
                      <textarea value={bodyTags} onChange={(e) => setBodyTags(e.target.value)} style={{ minHeight: 54 }} />
                    </div>
                    {showNaturalFields && (
                      <div className="field">
                        <label>{bi("Natural (Realistic / 3D)", "Natural (Realista / 3D)")}</label>
                        <textarea value={bodyNatural} onChange={(e) => setBodyNatural(e.target.value)} style={{ minHeight: 46 }} />
                      </div>
                    )}
                  </div>

                  <div className="section-card">
                    <div className="section-header">
                      <span className="section-title">2. {bi("Face / Eyes", "Rosto / Olhos")}</span>
                      <button className="small" onClick={() => { setFaceTags(""); setFaceNatural(""); }}>
                        {bi("Clear", "Limpar")}
                      </button>
                    </div>
                    <div className="field">
                      <label>Tags</label>
                      <textarea value={faceTags} onChange={(e) => setFaceTags(e.target.value)} style={{ minHeight: 54 }} />
                    </div>
                    {showNaturalFields && (
                      <div className="field">
                        <label>Natural</label>
                        <textarea value={faceNatural} onChange={(e) => setFaceNatural(e.target.value)} style={{ minHeight: 46 }} />
                      </div>
                    )}
                  </div>

                  <div className="section-card">
                    <div className="section-header">
                      <span className="section-title">3. {bi("Hair", "Cabelo")}</span>
                      <button className="small" onClick={() => { setHairTags(""); setHairNatural(""); }}>
                        {bi("Clear", "Limpar")}
                      </button>
                    </div>
                    <div className="field">
                      <label>Tags</label>
                      <textarea value={hairTags} onChange={(e) => setHairTags(e.target.value)} style={{ minHeight: 54 }} />
                    </div>
                    {showNaturalFields && (
                      <div className="field">
                        <label>Natural</label>
                        <textarea value={hairNatural} onChange={(e) => setHairNatural(e.target.value)} style={{ minHeight: 46 }} />
                      </div>
                    )}
                  </div>

                  <div className="section-card ir-outfit-card">
                    <div className="section-header">
                      <span className="section-title">
                        4. {bi("Outfit & Accessories", "Roupa e Acessórios")}
                      </span>
                      <button className="small" onClick={() => { setOutfitTags(""); setOutfitNatural(""); }}>
                        {bi("Clear", "Limpar")}
                      </button>
                    </div>
                    <div className="field">
                      <label>{bi("Tags (separate from body)", "Tags (separado do corpo)")}</label>
                      <textarea value={outfitTags} onChange={(e) => setOutfitTags(e.target.value)} style={{ minHeight: 54 }} />
                    </div>
                    {showNaturalFields && (
                      <div className="field">
                        <label>Natural</label>
                        <textarea value={outfitNatural} onChange={(e) => setOutfitNatural(e.target.value)} style={{ minHeight: 46 }} />
                      </div>
                    )}
                  </div>

                  <div className="section-card ir-scene-card">
                    <div className="section-header">
                      <span className="section-title">
                        5. {bi("Scenery / Pose / Lighting", "Cenário / Pose / Iluminação")}
                      </span>
                      <button className="small" onClick={() => { setSceneTags(""); setSceneNatural(""); }}>
                        {bi("Clear", "Limpar")}
                      </button>
                    </div>
                    <div className="field">
                      <label>Tags</label>
                      <textarea value={sceneTags} onChange={(e) => setSceneTags(e.target.value)} style={{ minHeight: 54 }} />
                    </div>
                    {showNaturalFields && (
                      <div className="field">
                        <label>Natural</label>
                        <textarea value={sceneNatural} onChange={(e) => setSceneNatural(e.target.value)} style={{ minHeight: 46 }} />
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="modal-footer ir-footer">
          <button onClick={onClose}>{bi("Close", "Fechar")}</button>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <button
              onClick={() => void handleSaveOutfitClick()}
              disabled={!result || savingOutfit}
              title={bi(
                "Saves only block 4 (tags + natural) to runtime/data/outfits/",
                "Grava somente o bloco 4 (tags + natural) em runtime/data/outfits/"
              )}
            >
              {savingOutfit
                ? bi("Saving Outfit...", "Salvando Roupa...")
                : bi("Save Separate Outfit", "Salvar Roupa Separada")}
            </button>
            <button
              onClick={handleApplyAllClick}
              disabled={!result}
              title={bi(
                "Fills the current generation fields with all extracted blocks",
                "Preenche os campos da geração atual com todos os blocos extraídos"
              )}
            >
              {bi("Apply All to Current Scene", "Aplicar tudo na Cena Atual")}
            </button>
            <button
              className="primary"
              onClick={() => void handleSaveCharacterClick()}
              disabled={!result || savingChar}
              title={bi(
                "Saves Body + Face + Hair (tags + natural) to runtime/data/characters/",
                "Grava Corpo + Rosto + Cabelo (tags + natural) em runtime/data/characters/"
              )}
            >
              {savingChar
                ? bi("Saving Character...", "Salvando Personagem...")
                : bi(
                    "Save Character (Body + Face + Hair)",
                    "Salvar Personagem (Corpo + Rosto + Cabelo)"
                  )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
