import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CharacterProfile,
  OutfitProfile,
  StageSlot,
  TagEngineStatus
} from "../../shared/types";
import { useI18n } from "../i18n";
import { TagPromptInput } from "./TagPromptInput";

const SLOT_COLORS = [
  "#6366f1",
  "#22c55e",
  "#f59e0b",
  "#ec4899",
  "#06b6d4",
  "#a855f7"
];

export function suggestGlobalSubjectTags(
  slots: StageSlot[],
  characters: CharacterProfile[]
): string {
  if (slots.length === 0) return "";
  let girls = 0;
  let boys = 0;
  let unknown = 0;

  for (const slot of slots) {
    const ch = characters.find((c) => c.id === slot.characterId);
    const corpus = `${ch?.body.tags ?? ""} ${ch?.body.natural ?? ""} ${slot.poseAndExpression} ${slot.extraPositive}`.toLowerCase();
    const isBoy = /\b(1boy|boy|man|male|guy|masculine)\b/.test(corpus) && !/\b1girl\b/.test(corpus);
    const isGirl = /\b(1girl|girl|woman|female|lady|feminine)\b/.test(corpus);
    if (isBoy) boys += 1;
    else if (isGirl) girls += 1;
    else unknown += 1;
  }

  const parts: string[] = [];
  if (girls > 0) parts.push(girls === 1 ? "1girl" : `${girls}girls`);
  if (boys > 0) parts.push(boys === 1 ? "1boy" : `${boys}boys`);
  if (unknown > 0) {
    if (girls === 0 && boys === 0) {
      parts.push(unknown === 1 ? "1person" : `${unknown}people`);
    } else {
      parts.push(unknown === 1 ? "1other" : `${unknown}others`);
    }
  }
  return parts.join(", ");
}

export function createInitialStageSlots(
  characters: CharacterProfile[],
  outfits: OutfitProfile[]
): StageSlot[] {
  const c1 = characters[0]?.id ?? "";
  const c2 = characters[1]?.id ?? characters[0]?.id ?? "";
  const o1 = outfits[0]?.id ?? "";
  const o2 = outfits[1]?.id ?? "";
  return [
    {
      id: "slot_1",
      label: "Slot 1",
      color: SLOT_COLORS[0],
      x: 0.0,
      y: 0.0,
      w: 0.5,
      h: 1.0,
      strength: 1.0,
      characterId: c1,
      outfitId: o1,
      poseAndExpression: "upper body, standing on the left, looking right, smiling",
      extraPositive: "",
      useFaceRef: Boolean(characters.find((c) => c.id === c1)?.faceRefImage)
    },
    {
      id: "slot_2",
      label: "Slot 2",
      color: SLOT_COLORS[1],
      x: 0.5,
      y: 0.0,
      w: 0.5,
      h: 1.0,
      strength: 1.0,
      characterId: c2,
      outfitId: o2,
      poseAndExpression: "upper body, standing on the right, looking left, confident expression",
      extraPositive: "",
      useFaceRef: Boolean(characters.find((c) => c.id === c2)?.faceRefImage)
    }
  ];
}

interface Props {
  width: number;
  height: number;
  slots: StageSlot[];
  onChangeSlots: (next: StageSlot[]) => void;
  globalSubjectTags: string;
  onChangeGlobalSubjectTags: (val: string) => void;
  globalInteraction: string;
  onChangeGlobalInteraction: (val: string) => void;
  characters: CharacterProfile[];
  outfits: OutfitProfile[];
  tagStatus: TagEngineStatus | null;
  replaceUnderscore: boolean;
  onToggleReplaceUnderscore: () => void;
  onRequestImportTags: () => void;
  /** V1.4.0-B: Controle externo do slot selecionado (Editor no Inspetor Direito) */
  selectedSlotId?: string | null;
  onSelectSlot?: (slotId: string | null) => void;
  /** V1.4.0-B: Oculta editor inline para dar 100% da altura ao Canvas 2D */
  externalInspector?: boolean;
}

interface DragState {
  mode: "move" | "resize";
  slotId: string;
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export const SceneStage2D: React.FC<Props> = ({
  width,
  height,
  slots,
  onChangeSlots,
  globalSubjectTags,
  onChangeGlobalSubjectTags,
  globalInteraction,
  onChangeGlobalInteraction,
  characters,
  outfits,
  tagStatus,
  replaceUnderscore,
  onToggleReplaceUnderscore,
  onRequestImportTags,
  selectedSlotId: controlledSlotId,
  onSelectSlot,
  externalInspector = false
}) => {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [internalSlotId, setInternalSlotId] = useState<string | null>(slots[0]?.id ?? null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [showGrid, setShowGrid] = useState(true);

  const selectedSlotId = controlledSlotId !== undefined ? controlledSlotId : internalSlotId;
  const selectSlot = (id: string | null) => {
    if (onSelectSlot) {
      onSelectSlot(id);
    } else {
      setInternalSlotId(id);
    }
  };

  useEffect(() => {
    if (selectedSlotId && !slots.some((s) => s.id === selectedSlotId)) {
      selectSlot(slots[0]?.id ?? null);
    }
  }, [slots, selectedSlotId]);

  const selectedSlot = useMemo(
    () => (selectedSlotId ? slots.find((s) => s.id === selectedSlotId) ?? null : null),
    [slots, selectedSlotId]
  );

  // Drag e resize suave sobre o canvas 2D
  useEffect(() => {
    if (!dragState) return;

    const handleMove = (ev: MouseEvent) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;

      const dx = (ev.clientX - dragState.startClientX) / rect.width;
      const dy = (ev.clientY - dragState.startClientY) / rect.height;

      onChangeSlots(
        slots.map((slot) => {
          if (slot.id !== dragState.slotId) return slot;
          if (dragState.mode === "move") {
            const nextX = Math.max(0, Math.min(1 - slot.w, round2(dragState.origX + dx)));
            const nextY = Math.max(0, Math.min(1 - slot.h, round2(dragState.origY + dy)));
            return { ...slot, x: nextX, y: nextY };
          } else {
            const maxW = 1 - dragState.origX;
            const maxH = 1 - dragState.origY;
            const nextW = Math.max(0.05, Math.min(maxW, round2(dragState.origW + dx)));
            const nextH = Math.max(0.05, Math.min(maxH, round2(dragState.origH + dy)));
            return { ...slot, w: nextW, h: nextH };
          }
        })
      );
    };

    const handleUp = () => {
      setDragState(null);
    };

    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleUp);
    return () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
    };
  }, [dragState, slots, onChangeSlots]);

  const addSlot = () => {
    const idx = slots.length;
    const newId = `slot_${Date.now().toString(36)}`;
    const color = SLOT_COLORS[idx % SLOT_COLORS.length];
    const defaultChar = characters[idx % Math.max(1, characters.length)]?.id ?? "";
    const offset = (idx % 3) * 0.12;
    const nextSlot: StageSlot = {
      id: newId,
      label: `Slot ${idx + 1}`,
      color,
      x: round2(Math.min(0.6, 0.1 + offset)),
      y: round2(Math.min(0.3, 0.05 + offset * 0.5)),
      w: 0.4,
      h: 0.85,
      strength: 1.0,
      characterId: defaultChar,
      outfitId: "",
      poseAndExpression: "upper body, looking at viewer",
      extraPositive: "",
      useFaceRef: Boolean(characters.find((c) => c.id === defaultChar)?.faceRefImage)
    };
    const nextSlots = [...slots, nextSlot];
    onChangeSlots(nextSlots);
    selectSlot(newId);
    onChangeGlobalSubjectTags(suggestGlobalSubjectTags(nextSlots, characters));
  };

  const removeSlot = (id: string) => {
    const nextSlots = slots.filter((s) => s.id !== id);
    onChangeSlots(nextSlots);
    if (selectedSlotId === id) {
      selectSlot(nextSlots[0]?.id ?? null);
    }
    onChangeGlobalSubjectTags(suggestGlobalSubjectTags(nextSlots, characters));
  };

  const applyPreset = (preset: "side2" | "trio3" | "fgbg") => {
    const makeSlot = (
      idx: number,
      geom: { x: number; y: number; w: number; h: number },
      defaultPose: string
    ): StageSlot => {
      const existing = slots[idx];
      const fallbackChar = characters[idx % Math.max(1, characters.length)]?.id ?? "";
      const charId = existing ? existing.characterId : fallbackChar;
      const charObj = characters.find((c) => c.id === charId);
      return {
        id: existing?.id ?? `slot_${idx + 1}_${Date.now().toString(36)}`,
        label: `Slot ${idx + 1}`,
        color: SLOT_COLORS[idx % SLOT_COLORS.length],
        ...geom,
        strength: existing?.strength ?? 1.0,
        characterId: charId,
        outfitId: existing?.outfitId ?? "",
        poseAndExpression: existing?.poseAndExpression || defaultPose,
        extraPositive: existing?.extraPositive ?? "",
        useFaceRef: existing ? existing.useFaceRef : Boolean(charObj?.faceRefImage),
        faceRefOverridePath: existing?.faceRefOverridePath
      };
    };

    let next: StageSlot[] = [];
    if (preset === "side2") {
      next = [
        makeSlot(0, { x: 0.0, y: 0.0, w: 0.5, h: 1.0 }, "standing on the left, looking right"),
        makeSlot(1, { x: 0.5, y: 0.0, w: 0.5, h: 1.0 }, "standing on the right, looking left")
      ];
    } else if (preset === "trio3") {
      next = [
        makeSlot(0, { x: 0.0, y: 0.0, w: 0.34, h: 1.0 }, "standing on the left"),
        makeSlot(1, { x: 0.33, y: 0.0, w: 0.34, h: 1.0 }, "standing in the center"),
        makeSlot(2, { x: 0.66, y: 0.0, w: 0.34, h: 1.0 }, "standing on the right")
      ];
    } else {
      next = [
        makeSlot(0, { x: 0.04, y: 0.12, w: 0.54, h: 0.88 }, "foreground, close-up, looking at viewer"),
        makeSlot(1, { x: 0.52, y: 0.02, w: 0.44, h: 0.72 }, "background, standing further back")
      ];
    }

    onChangeSlots(next);
    selectSlot(next[0]?.id ?? null);
    onChangeGlobalSubjectTags(suggestGlobalSubjectTags(next, characters));
  };

  const safeW = Math.max(256, Number(width) || 1216);
  const safeH = Math.max(256, Number(height) || 832);

  return (
    <div className={`stage2d-container ${externalInspector ? "stage2d-canvas-first" : ""}`}>
      {/* Mini-barra superior enxuta */}
      <div className="stage2d-top-bar stage2d-compact-bar">
        <div className="stage2d-presets">
          <button type="button" className="small btn-ghost" onClick={() => applyPreset("side2")}>
            {t("stage2d.preset.side2")}
          </button>
          <button type="button" className="small btn-ghost" onClick={() => applyPreset("trio3")}>
            {t("stage2d.preset.trio3")}
          </button>
          <button type="button" className="small btn-ghost" onClick={() => applyPreset("fgbg")}>
            {t("stage2d.preset.fgbg")}
          </button>
          <button type="button" className="small btn-secondary" onClick={addSlot}>
            {t("stage2d.addSlot")}
          </button>
        </div>

        <div className="stage2d-global-inline">
          <input
            type="text"
            className="stage2d-subject-input"
            value={globalSubjectTags}
            onChange={(e) => onChangeGlobalSubjectTags(e.target.value)}
            placeholder="2girls, 1boy..."
            title={t("stage2d.subjectTitle")}
          />
          <button
            type="button"
            className="small btn-ghost"
            onClick={() => onChangeGlobalSubjectTags(suggestGlobalSubjectTags(slots, characters))}
            title={t("stage2d.autoTitle")}
          >
            {t("common.auto")}
          </button>
          <button
            type="button"
            className={`small ${showGrid ? "btn-secondary active-chip" : "btn-ghost"}`}
            onClick={() => setShowGrid((prev) => !prev)}
            title={t("stage2d.gridTitle")}
          >
            {t("stage2d.grid")}
          </button>
        </div>
      </div>

      {/* Canvas 2D proporcional ocupando todo o espaço restante sem cortes */}
      <div className="stage2d-canvas-fullframe" onMouseDown={() => selectSlot(null)}>
        <div
          ref={canvasRef}
          className={`stage2d-canvas ${showGrid ? "with-grid" : ""}`}
          style={{ aspectRatio: `${safeW} / ${safeH}` }}
        >
          <div className="stage2d-res-badge tabular-nums">
            {safeW} × {safeH}
          </div>

          {slots.map((slot, index) => {
            const char = characters.find((c) => c.id === slot.characterId);
            const outfit = outfits.find((o) => o.id === slot.outfitId);
            const isSelected = slot.id === selectedSlot?.id;
            const displayName = char?.name || slot.label || `Slot ${index + 1}`;
            const hasFace = Boolean(
              slot.useFaceRef && (slot.faceRefOverridePath?.trim() || char?.faceRefImage?.trim())
            );

            return (
              <div
                key={slot.id}
                className={`stage2d-box ${isSelected ? "selected" : ""}`}
                style={{
                  left: `${slot.x * 100}%`,
                  top: `${slot.y * 100}%`,
                  width: `${slot.w * 100}%`,
                  height: `${slot.h * 100}%`,
                  borderColor: isSelected ? "var(--accent-primary)" : slot.color,
                  backgroundColor: `${slot.color}26`
                }}
                onMouseDown={(ev) => {
                  ev.stopPropagation();
                  selectSlot(slot.id);
                  setDragState({
                    mode: "move",
                    slotId: slot.id,
                    startClientX: ev.clientX,
                    startClientY: ev.clientY,
                    origX: slot.x,
                    origY: slot.y,
                    origW: slot.w,
                    origH: slot.h
                  });
                }}
              >
                <div className="stage2d-box-head" style={{ backgroundColor: `${slot.color}cc` }}>
                  <span className="stage2d-box-title">
                    {index + 1}. {displayName}
                    {hasFace ? " [IP]" : ""}
                  </span>
                  <button
                    type="button"
                    className="stage2d-box-del"
                    title={t("stage2d.removeSlotTitle")}
                    onMouseDown={(ev) => ev.stopPropagation()}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      removeSlot(slot.id);
                    }}
                  >
                    ×
                  </button>
                </div>

                <div className="stage2d-box-info tabular-nums">
                  <div>
                    X:{Math.round(slot.x * 100)}% Y:{Math.round(slot.y * 100)}%
                  </div>
                  <div>
                    {Math.round(slot.w * 100)}% × {Math.round(slot.h * 100)}% · F:{slot.strength.toFixed(2)}
                  </div>
                  {outfit && <div className="stage2d-box-sub">{outfit.name}</div>}
                </div>

                <div
                  className="stage2d-resize-handle"
                  style={{ backgroundColor: slot.color }}
                  title={t("stage2d.resizeTitle")}
                  onMouseDown={(ev) => {
                    ev.stopPropagation();
                    selectSlot(slot.id);
                    setDragState({
                      mode: "resize",
                      slotId: slot.id,
                      startClientX: ev.clientX,
                      startClientY: ev.clientY,
                      origX: slot.x,
                      origY: slot.y,
                      origW: slot.w,
                      origH: slot.h
                    });
                  }}
                />
              </div>
            );
          })}

          {slots.length === 0 && (
            <div className="stage2d-empty">{t("stage2d.empty")}</div>
          )}
        </div>
      </div>

      {!externalInspector && (
        <StageSlotInspector
          slots={slots}
          selectedSlotId={selectedSlotId}
          onSelectSlot={selectSlot}
          onChangeSlots={onChangeSlots}
          globalInteraction={globalInteraction}
          onChangeGlobalInteraction={onChangeGlobalInteraction}
          onChangeGlobalSubjectTags={onChangeGlobalSubjectTags}
          characters={characters}
          outfits={outfits}
          tagStatus={tagStatus}
          replaceUnderscore={replaceUnderscore}
          onToggleReplaceUnderscore={onToggleReplaceUnderscore}
          onRequestImportTags={onRequestImportTags}
        />
      )}
    </div>
  );
};

export interface StageSlotInspectorProps {
  slots: StageSlot[];
  selectedSlotId: string | null;
  onSelectSlot: (slotId: string | null) => void;
  onChangeSlots: (next: StageSlot[]) => void;
  globalInteraction: string;
  onChangeGlobalInteraction: (val: string) => void;
  onChangeGlobalSubjectTags: (val: string) => void;
  characters: CharacterProfile[];
  outfits: OutfitProfile[];
  tagStatus: TagEngineStatus | null;
  replaceUnderscore: boolean;
  onToggleReplaceUnderscore: () => void;
  onRequestImportTags: () => void;
}

export const StageSlotInspector: React.FC<StageSlotInspectorProps> = ({
  slots,
  selectedSlotId,
  onSelectSlot,
  onChangeSlots,
  globalInteraction,
  onChangeGlobalInteraction,
  onChangeGlobalSubjectTags,
  characters,
  outfits,
  tagStatus,
  replaceUnderscore,
  onToggleReplaceUnderscore,
  onRequestImportTags
}) => {
  const { t } = useI18n();
  const [facePreviewMap, setFacePreviewMap] = useState<Record<string, string>>({});

  const selectedSlotIndex = useMemo(
    () => (selectedSlotId ? slots.findIndex((s) => s.id === selectedSlotId) : -1),
    [slots, selectedSlotId]
  );
  const selectedSlot = selectedSlotIndex >= 0 ? slots[selectedSlotIndex] : null;

  useEffect(() => {
    let active = true;
    const neededPaths = new Set<string>();
    for (const slot of slots) {
      const char = characters.find((c) => c.id === slot.characterId);
      const effPath = slot.faceRefOverridePath?.trim() || char?.faceRefImage?.trim();
      if (effPath && !facePreviewMap[effPath]) {
        neededPaths.add(effPath);
      }
    }
    if (neededPaths.size === 0) return;

    (async () => {
      const updates: Record<string, string> = {};
      for (const rel of neededPaths) {
        try {
          const res = await window.studioAPI.resolveRefPreview(rel);
          if (res?.previewDataUrl) {
            updates[rel] = res.previewDataUrl;
          }
        } catch {
          // Ignora imagem ausente
        }
      }
      if (active && Object.keys(updates).length > 0) {
        setFacePreviewMap((prev) => ({ ...prev, ...updates }));
      }
    })();

    return () => {
      active = false;
    };
  }, [slots, characters, facePreviewMap]);

  const updateSlot = (id: string, patch: Partial<StageSlot>) => {
    onChangeSlots(slots.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const removeSlot = (id: string) => {
    const nextSlots = slots.filter((s) => s.id !== id);
    onChangeSlots(nextSlots);
    if (selectedSlotId === id) {
      onSelectSlot(nextSlots[0]?.id ?? null);
    }
    onChangeGlobalSubjectTags(suggestGlobalSubjectTags(nextSlots, characters));
  };

  const handlePickSlotFaceOverride = async (slot: StageSlot) => {
    const res = await window.studioAPI.pickAndSaveRefImage(`${slot.id}_face`);
    if (res) {
      setFacePreviewMap((prev) => ({ ...prev, [res.relativePath]: res.previewDataUrl }));
      updateSlot(slot.id, { faceRefOverridePath: res.relativePath, useFaceRef: true });
    }
  };

  const selectedChar = selectedSlot
    ? characters.find((c) => c.id === selectedSlot.characterId) ?? null
    : null;
  const selectedEffectiveFacePath = selectedSlot
    ? selectedSlot.faceRefOverridePath?.trim() || selectedChar?.faceRefImage?.trim() || ""
    : "";
  const selectedFaceThumb = selectedEffectiveFacePath
    ? facePreviewMap[selectedEffectiveFacePath] ?? null
    : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Pílulas rápidas de alternância entre slots */}
      <div className="stage2d-slot-pills">
        {slots.map((slot, idx) => {
          const char = characters.find((c) => c.id === slot.characterId);
          return (
            <button
              key={slot.id}
              type="button"
              className={`small stage2d-slot-pill ${slot.id === selectedSlot?.id ? "active" : ""}`}
              style={{ borderLeftColor: slot.color }}
              onClick={() => onSelectSlot(slot.id)}
            >
              #{idx + 1} {char?.name || slot.label}
            </button>
          );
        })}
      </div>

      {selectedSlot ? (
        <div className="section-card stage2d-slot-editor">
          <div className="section-header">
            <span className="section-title" style={{ color: selectedSlot.color }}>
              {t("stage2d.selectedSlot", {
                index: selectedSlotIndex + 1,
                name: selectedChar?.name || selectedSlot.label
              })}
            </span>
            <button
              type="button"
              className="small btn-danger"
              onClick={() => removeSlot(selectedSlot.id)}
              title={t("stage2d.removeSlotBtnTitle")}
            >
              {t("common.remove")}
            </button>
          </div>

          <div className="field">
            <label>{t("stage2d.slotCharacter")}</label>
            <select
              value={selectedSlot.characterId}
              onChange={(e) => {
                const newCharId = e.target.value;
                const ch = characters.find((c) => c.id === newCharId);
                const nextSlots = slots.map((s) =>
                  s.id === selectedSlot.id
                    ? {
                        ...s,
                        characterId: newCharId,
                        useFaceRef: Boolean(s.faceRefOverridePath || ch?.faceRefImage)
                      }
                    : s
                );
                onChangeSlots(nextSlots);
                onChangeGlobalSubjectTags(suggestGlobalSubjectTags(nextSlots, characters));
              }}
            >
              <option value="">{t("stage2d.slotCustomChar")}</option>
              {characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>{t("stage2d.slotOutfit")}</label>
            <select
              value={selectedSlot.outfitId}
              onChange={(e) => updateSlot(selectedSlot.id, { outfitId: e.target.value })}
            >
              <option value="">{t("stage2d.slotNoOutfit")}</option>
              {outfits.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>{t("stage2d.slotPose")}</label>
            <TagPromptInput
              value={selectedSlot.poseAndExpression}
              onChange={(val) => updateSlot(selectedSlot.id, { poseAndExpression: val })}
              placeholder={t("stage2d.slotPosePlaceholder")}
              tagStatus={tagStatus}
              replaceUnderscore={replaceUnderscore}
              onToggleReplaceUnderscore={onToggleReplaceUnderscore}
              onRequestImportTags={onRequestImportTags}
            />
          </div>

          <div className="field">
            <label>{t("stage2d.slotExtras")}</label>
            <TagPromptInput
              value={selectedSlot.extraPositive}
              onChange={(val) => updateSlot(selectedSlot.id, { extraPositive: val })}
              placeholder={t("stage2d.slotExtrasPlaceholder")}
              tagStatus={tagStatus}
              replaceUnderscore={replaceUnderscore}
              onToggleReplaceUnderscore={onToggleReplaceUnderscore}
              onRequestImportTags={onRequestImportTags}
            />
          </div>

          {/* Coordenadas X / Y / W / H precisas */}
          <div className="stage2d-coords-grid">
            <div className="field">
              <label>X (%)</label>
              <input
                type="number"
                className="tabular-nums"
                min={0}
                max={95}
                value={Math.round(selectedSlot.x * 100)}
                onChange={(e) => {
                  const nx = Math.max(0, Math.min(1 - selectedSlot.w, Number(e.target.value) / 100));
                  updateSlot(selectedSlot.id, { x: round2(nx) });
                }}
              />
            </div>
            <div className="field">
              <label>Y (%)</label>
              <input
                type="number"
                className="tabular-nums"
                min={0}
                max={95}
                value={Math.round(selectedSlot.y * 100)}
                onChange={(e) => {
                  const ny = Math.max(0, Math.min(1 - selectedSlot.h, Number(e.target.value) / 100));
                  updateSlot(selectedSlot.id, { y: round2(ny) });
                }}
              />
            </div>
            <div className="field">
              <label>W (%)</label>
              <input
                type="number"
                className="tabular-nums"
                min={5}
                max={100}
                value={Math.round(selectedSlot.w * 100)}
                onChange={(e) => {
                  const nw = Math.max(0.05, Math.min(1 - selectedSlot.x, Number(e.target.value) / 100));
                  updateSlot(selectedSlot.id, { w: round2(nw) });
                }}
              />
            </div>
            <div className="field">
              <label>H (%)</label>
              <input
                type="number"
                className="tabular-nums"
                min={5}
                max={100}
                value={Math.round(selectedSlot.h * 100)}
                onChange={(e) => {
                  const nh = Math.max(0.05, Math.min(1 - selectedSlot.y, Number(e.target.value) / 100));
                  updateSlot(selectedSlot.id, { h: round2(nh) });
                }}
              />
            </div>
          </div>

          <div className="field">
            <div className="pm-field-head">
              <label>{t("stage2d.regionStrength")}</label>
              <span className="pm-val tabular-nums">{selectedSlot.strength.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.5}
              step={0.05}
              value={selectedSlot.strength}
              onChange={(e) => updateSlot(selectedSlot.id, { strength: Number(e.target.value) })}
            />
          </div>

          <div className="stage2d-face-box">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={selectedSlot.useFaceRef}
                onChange={(e) => updateSlot(selectedSlot.id, { useFaceRef: e.target.checked })}
              />
              <span>{t("stage2d.regionalIpAdapter")}</span>
            </label>

            <div className="ref-picker-row">
              <div className="ref-thumb-box small">
                {selectedFaceThumb ? (
                  <img src={selectedFaceThumb} alt={t("stage2d.regionalIpAdapter")} />
                ) : (
                  <span>{t("common.noImage")}</span>
                )}
              </div>
              <div className="ref-picker-meta">
                <div className="ref-path-text">
                  {selectedEffectiveFacePath || t("stage2d.noFaceRef")}
                </div>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                  <button
                    type="button"
                    className="small btn-secondary"
                    onClick={() => void handlePickSlotFaceOverride(selectedSlot)}
                  >
                    {t("stage2d.pickFace")}
                  </button>
                  {selectedSlot.faceRefOverridePath && (
                    <button
                      type="button"
                      className="small btn-ghost"
                      onClick={() => updateSlot(selectedSlot.id, { faceRefOverridePath: undefined })}
                    >
                      {t("stage2d.useProfileFace")}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="lora-empty">{t("stage2d.noSlotSelected")}</div>
      )}

      {/* Interação global entre personagens */}
      <div className="section-card">
        <span className="section-title">{t("stage2d.globalInteraction")}</span>
        <TagPromptInput
          value={globalInteraction}
          onChange={onChangeGlobalInteraction}
          placeholder={t("stage2d.globalInteractionPlaceholder")}
          tagStatus={tagStatus}
          replaceUnderscore={replaceUnderscore}
          onToggleReplaceUnderscore={onToggleReplaceUnderscore}
          onRequestImportTags={onRequestImportTags}
        />
      </div>
    </div>
  );
};
