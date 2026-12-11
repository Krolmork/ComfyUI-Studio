import React, { useMemo, useState } from "react";
import {
  buildCharacterSlotKey,
  DeriveStateEngine,
  OnlineTranslatorProvider,
  ProjectCharacterRecord,
  ProjectSlotMode,
  ProjectSlotVariant
} from "../../../shared/types";
import { useI18n } from "../../i18n";
import { buildProjectFileUrl } from "./projectAssetUrl";

export interface DeriveStateModalProps {
  projectId: string;
  bridgePort: number;
  character: ProjectCharacterRecord;
  targetMode: ProjectSlotMode;
  targetOutfitId: string;
  targetOutfitName: string;
  targetStateId: string;
  targetStateLabel: string;
  targetStateExpressionTags: string[];
  targetStateEffectTags?: string[];
  translatorProvider: OnlineTranslatorProvider;
  onClose: () => void;
  onSubmit: (payload: {
    baseVariantId: string;
    baseVariantFileName: string;
    deriveEngine: DeriveStateEngine;
    denoise: number;
    steps?: number;
    deriveInstruction: string;
  }) => Promise<void>;
}

interface BaseCandidateOption {
  slotKey: string;
  variant: ProjectSlotVariant;
  isOfficial: boolean;
  label: string;
  priority: number;
}

const MODE_LABELS: Record<ProjectSlotMode, string> = {
  sprite: "Sprite (PNG RGBA)",
  portrait: "Retrato",
  scene_solo: "Cena Solo",
  scenery: "Cenário",
  stage_multi: "Palco 2D"
};

export const DeriveStateModal: React.FC<DeriveStateModalProps> = ({
  projectId,
  bridgePort,
  character,
  targetMode,
  targetOutfitId,
  targetOutfitName,
  targetStateId,
  targetStateLabel,
  targetStateExpressionTags,
  targetStateEffectTags = [],
  translatorProvider,
  onClose,
  onSubmit
}) => {
  const { bi } = useI18n();
  const modeLabel = (m: ProjectSlotMode) =>
    m === "sprite"
      ? "Sprite (PNG RGBA)"
      : m === "portrait"
        ? bi("Portrait", "Retrato")
        : m === "scene_solo"
          ? bi("Solo Scene", "Cena Solo")
          : m === "scenery"
            ? bi("Scenery", "Cenário")
            : bi("2D Stage", "Palco 2D");

  const candidates = useMemo<BaseCandidateOption[]>(() => {
    const preferredSameOutfitNormal = buildCharacterSlotKey(targetMode, targetOutfitId, "normal");
    const preferredDefaultNormal = buildCharacterSlotKey(targetMode, "default", "normal");
    const list: BaseCandidateOption[] = [];

    for (const [slotKey, slot] of Object.entries(character.slots || {})) {
      const validVariants = (slot.variants || []).filter((v) => !v.rejected);
      for (const v of validVariants) {
        const isOfficial = slot.officialVariantId === v.variantId;
        let priority = 50;
        if (slotKey === preferredSameOutfitNormal && isOfficial) priority = 1;
        else if (slotKey === preferredSameOutfitNormal) priority = 2;
        else if (slot.mode === targetMode && slot.outfitId === targetOutfitId && isOfficial) priority = 3;
        else if (slotKey === preferredDefaultNormal && isOfficial) priority = 4;
        else if (slot.mode === targetMode && isOfficial) priority = 5;
        else if (isOfficial) priority = 10;

        list.push({
          slotKey,
          variant: v,
          isOfficial,
          priority,
          label: `${slotKey} · ${isOfficial ? "★ Oficial" : "Variante"} · seed ${v.seed} (${v.engineUsed})`
        });
      }
    }

    list.sort((a, b) => a.priority - b.priority || b.variant.createdAt.localeCompare(a.variant.createdAt));
    return list;
  }, [character.slots, targetMode, targetOutfitId]);

  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    candidates[0]?.variant.variantId ?? ""
  );
  const [deriveEngine, setDeriveEngine] = useState<DeriveStateEngine>("img2img");
  const [denoise, setDenoise] = useState<number>(0.42);
  const [qwenSteps, setQwenSteps] = useState<number>(4);

  const defaultInstructionHint = useMemo(() => {
    const tags = [...targetStateExpressionTags, ...targetStateEffectTags].filter(Boolean).join(", ");
    if (!tags) return "";
    return `Change the character's expression to ${targetStateLabel} (${tags}), keeping the exact same face, hair, pose, outfit and art style.`;
  }, [targetStateLabel, targetStateExpressionTags, targetStateEffectTags]);

  const [instruction, setInstruction] = useState<string>(defaultInstructionHint);
  const [translating, setTranslating] = useState(false);
  const [translateNotice, setTranslateNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedCandidate = useMemo(
    () => candidates.find((c) => c.variant.variantId === selectedVariantId) ?? candidates[0] ?? null,
    [candidates, selectedVariantId]
  );

  const handleTranslate = async () => {
    const clean = instruction.trim();
    if (!clean) return;
    setTranslating(true);
    setTranslateNotice(null);
    setError(null);
    try {
      const res = await window.studioAPI.translateText({
        text: clean,
        sourceLang: "pt",
        targetLang: "en",
        provider: translatorProvider,
        preservePromptSyntax: true,
        targetFamily: deriveEngine === "qwen_edit" ? "qwen_edit" : "illustrious"
      });
      if (res.ok && res.translatedText.trim()) {
        setInstruction(res.translatedText.trim());
        setTranslateNotice(bi(`Translated via ${res.providerUsed} (${res.elapsedMs} ms)`, `Traduzido via ${res.providerUsed} (${res.elapsedMs} ms)`));
      } else {
        setError(res.error || bi("Could not translate the text.", "Não foi possível traduzir o texto."));
      }
    } catch (err: any) {
      setError(err?.message ?? String(err));
    } finally {
      setTranslating(false);
    }
  };

  const handleConfirm = async () => {
    if (!selectedCandidate) {
      setError(bi("No base variant selected.", "Nenhuma variante base selecionada."));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        baseVariantId: selectedCandidate.variant.variantId,
        baseVariantFileName: selectedCandidate.variant.fileName,
        deriveEngine,
        denoise,
        steps: deriveEngine === "qwen_edit" ? qwenSteps : undefined,
        deriveInstruction: instruction.trim()
      });
      onClose();
    } catch (err: any) {
      setError(err?.message ?? String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card proj-derive-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3>✨ {bi("Derive State", "Derivar Estado")} — {character.appState.name}</h3>
            <div className="proj-muted-hint">
              {bi(
                "Generates the new state preserving face, pose, and outfit from the approved base image.",
                "Gera o novo estado preservando rosto, pose e roupa da imagem base aprovada."
              )}
            </div>
          </div>
          <button type="button" className="small" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="modal-body proj-derive-body">
          <div className="proj-derive-dest-banner">
            <span>
              <strong>{bi("Target:", "Destino:")}</strong> {targetOutfitName} · <strong>{targetStateLabel}</strong>
            </span>
            <span className="proj-pill">{modeLabel(targetMode)}</span>
          </div>

          <div className="proj-derive-grid">
            <div className="proj-derive-preview-col">
              <div className={`proj-derive-preview-box ${targetMode === "sprite" ? "checkerboard" : ""}`}>
                {selectedCandidate ? (
                  <img
                    src={buildProjectFileUrl(
                      bridgePort,
                      projectId,
                      selectedCandidate.variant.fileName,
                      selectedCandidate.variant.createdAt
                    )}
                    alt={bi("Base image", "Imagem base")}
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <div className="proj-muted-hint">{bi("No base image", "Sem imagem base")}</div>
                )}
              </div>
              {selectedCandidate && (
                <div className="proj-muted-hint" style={{ textAlign: "center" }}>
                  Base: {selectedCandidate.slotKey} · Seed {selectedCandidate.variant.seed}
                </div>
              )}
            </div>

            <div className="proj-derive-controls-col">
              <div className="field">
                <label>{bi("Base Image (pre-selected from Normal state of same outfit)", "Imagem Base (pré-selecionada no estado Normal da mesma roupa)")}</label>
                <select
                  value={selectedCandidate?.variant.variantId ?? ""}
                  onChange={(e) => setSelectedVariantId(e.target.value)}
                >
                  {candidates.map((opt) => (
                    <option key={opt.variant.variantId} value={opt.variant.variantId}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>{bi("Derivation Method", "Método de Derivação")}</label>
                <div className="proj-method-grid">
                  <button
                    type="button"
                    className={`proj-method-card ${deriveEngine === "img2img" ? "active" : ""}`}
                    onClick={() => setDeriveEngine("img2img")}
                  >
                    <strong>{bi("IMG2IMG (Same Engine — Fast)", "IMG2IMG (Mesmo Motor — Rápido)")}</strong>
                    <span>{bi("Preserves character art style with controlled denoise and automatic RMBG.", "Mantém o traço/estilo do personagem com denoise controlado e RMBG automático.")}</span>
                  </button>
                  <button
                    type="button"
                    className={`proj-method-card ${deriveEngine === "qwen_edit" ? "active" : ""}`}
                    onClick={() => setDeriveEngine("qwen_edit")}
                  >
                    <strong>{bi("Qwen Edit (Text Command — High Fidelity)", "Qwen Edit (Edição por Comando — Alta Fidelidade)")}</strong>
                    <span>{bi("Qwen-Rapid-NSFW-v23 (4–6 steps, CFG 1.0) with automatic VRAM cleanup on finish.", "Qwen-Rapid-NSFW-v23 (4–6 steps, CFG 1.0) com liberação de VRAM ao concluir.")}</span>
                  </button>
                </div>
              </div>

              {deriveEngine === "img2img" ? (
                <div className="field">
                  <div className="proj-lora-header">
                    <label>{bi("Denoise (change strength)", "Denoise (força da alteração)")}</label>
                    <span className="proj-pill">{denoise.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={0.70}
                    step={0.02}
                    value={denoise}
                    onChange={(e) => setDenoise(Number(e.target.value))}
                  />
                  <div className="proj-muted-hint">
                    {bi(
                      "0.35–0.45 better preserves face and outfit; 0.50–0.65 allows larger pose/expression changes.",
                      "0.35–0.45 preserva melhor rosto e roupa; 0.50–0.65 permite mudanças de pose/expressão maiores."
                    )}
                  </div>
                </div>
              ) : (
                <div className="field">
                  <div className="proj-lora-header">
                    <label>{bi("Qwen Edit Rapid Steps (CFG fixed at 1.0)", "Steps do Qwen Edit Rapid (CFG fixo em 1.0)")}</label>
                    <span className="proj-pill">{qwenSteps} steps</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={6}
                    step={1}
                    value={qwenSteps}
                    onChange={(e) => setQwenSteps(Number(e.target.value))}
                  />
                  <div className="proj-muted-hint">
                    {bi(
                      "Uses Qwen-Rapid-NSFW-v23_Q3_K.gguf (UnetLoaderGGUF + TextEncodeQwenImageEditPlus) and runs POST /free on completion.",
                      "Usa Qwen-Rapid-NSFW-v23_Q3_K.gguf (UnetLoaderGGUF + TextEncodeQwenImageEditPlus) e executa POST /free ao terminar."
                    )}
                  </div>
                </div>
              )}

              <div className="field">
                <div className="proj-lora-header">
                  <label>
                    {deriveEngine === "qwen_edit"
                      ? bi("Edit Instruction (English recommended)", "Instrução de Edição (EN recomendado — escreva em PT-BR e clique em Traduzir)")
                      : bi("Optional Extra Instruction / Tags", "Instrução / Tags Extras Opcionais")}
                  </label>
                  <button
                    type="button"
                    className="small accent-btn"
                    disabled={translating || !instruction.trim()}
                    onClick={() => void handleTranslate()}
                  >
                    {translating ? bi("Translating...", "Traduzindo...") : bi("Translate PT-BR → EN", "Traduzir PT-BR → EN")}
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  placeholder={bi(
                    "e.g., change expression to hungry gaze with subtle fangs, keeping exact face, hair, pose and dress",
                    "Ex.: mudar expressão para olhar faminto com presas sutis e gota de sangue no canto dos lábios, mantendo exatamente o rosto, cabelo, pose e vestido"
                  )}
                />
                {translateNotice && <div className="proj-ok-hint">{translateNotice}</div>}
              </div>

              {error && <div className="proj-error-box">{error}</div>}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" onClick={onClose} disabled={submitting}>
            {bi("Cancel", "Cancelar")}
          </button>
          <button
            type="button"
            className="primary"
            disabled={submitting || !selectedCandidate}
            onClick={() => void handleConfirm()}
          >
            {submitting
              ? bi("Queueing...", "Enfileirando...")
              : bi("✨ Queue Derivation in Bridge", "✨ Enfileirar Derivação na Bridge")}
          </button>
        </div>
      </div>
    </div>
  );
};
