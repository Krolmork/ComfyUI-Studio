import {
  applyModeScopedNegative,
  deduplicateTags,
  flattenTagInputs,
  normalizeTagCore
} from "./tagSanitizer";
import {
  CharacterProfile,
  LoraEntry,
  OutfitProfile,
  ProjectSlotMode,
  SceneProfile,
  StyleProfile,
  WorkMode
} from "./types";

export interface CompilePromptInput {
  style?: StyleProfile | null;
  character?: CharacterProfile | null;
  outfit?: OutfitProfile | null;
  scene?: SceneProfile | null;
  poseAndExpression: string;
  extraPositive: string;
  extraNegative: string;
  activeLoras?: LoraEntry[];
  workMode?: WorkMode;
  slotMode?: ProjectSlotMode;
  spriteMode?: boolean;
}

function cleanPart(text?: string | null): string {
  return (text ?? "").trim().replace(/^,+|,+$/g, "").trim();
}

export function compilePrompts(input: CompilePromptInput): {
  positive: string;
  negative: string;
  removedDuplicates: string[];
} {
  const mode = input.style?.promptMode ?? "tags";
  const sep = mode === "tags" ? ", " : ". ";

  const posParts: string[] = [];
  const negParts: string[] = [];

  if (input.style?.positivePrefix) posParts.push(cleanPart(input.style.positivePrefix));
  if (input.style?.negativePrefix) negParts.push(cleanPart(input.style.negativePrefix));

  // Ordem canônica no Estúdio Livre: Prefixo -> Personagem (rosto/cabelo/corpo) -> Expressão/Pose -> Roupa -> Cenário -> Extras -> LoRAs
  if (input.character) {
    const face = mode === "tags" ? input.character.face.tags : input.character.face.natural;
    const hair = mode === "tags" ? input.character.hair.tags : input.character.hair.natural;
    const body = mode === "tags" ? input.character.body.tags : input.character.body.natural;
    if (cleanPart(face)) posParts.push(cleanPart(face));
    if (cleanPart(hair)) posParts.push(cleanPart(hair));
    if (cleanPart(body)) posParts.push(cleanPart(body));
    if (cleanPart(input.character.fixedNegative)) negParts.push(cleanPart(input.character.fixedNegative));
  }

  if (cleanPart(input.poseAndExpression)) posParts.push(cleanPart(input.poseAndExpression));

  if (input.outfit) {
    const outfitText = mode === "tags" ? input.outfit.tags : input.outfit.natural;
    if (cleanPart(outfitText)) posParts.push(cleanPart(outfitText));
  }

  if (input.scene) {
    const sceneText = mode === "tags" ? input.scene.tags : input.scene.natural;
    if (cleanPart(sceneText)) posParts.push(cleanPart(sceneText));
  }

  if (cleanPart(input.extraPositive)) posParts.push(cleanPart(input.extraPositive));
  if (cleanPart(input.extraNegative)) negParts.push(cleanPart(input.extraNegative));

  // Injeção de Trigger Words das LoRAs ativas (sem duplicar termos já presentes)
  const activeLoras = (input.activeLoras ?? []).filter(
    (lora) => lora.enabled && lora.name.trim() && cleanPart(lora.triggerWords)
  );
  if (activeLoras.length > 0) {
    const existingCores = new Set(flattenTagInputs(posParts).map(normalizeTagCore));
    const existingJoined = posParts.join(", ").toLowerCase();

    const missingTriggers: string[] = [];
    for (const lora of activeLoras) {
      const chunks = flattenTagInputs(cleanPart(lora.triggerWords));
      for (const chunk of chunks) {
        const norm = normalizeTagCore(chunk);
        if (!norm) continue;
        if (existingCores.has(norm) || existingJoined.includes(norm)) continue;
        existingCores.add(norm);
        missingTriggers.push(chunk);
      }
    }

    if (missingTriggers.length > 0) {
      posParts.push(missingTriggers.join(", "));
    }
  }

  let positive = "";
  let removedDuplicates: string[] = [];

  if (mode === "tags") {
    const dedup = deduplicateTags(posParts);
    positive = dedup.tags.join(", ");
    removedDuplicates = dedup.removedDuplicates;
  } else {
    positive = posParts.filter(Boolean).join(sep);
  }

  // Negativo contextual por modo (quando informado)
  const resolvedNegativeMode: ProjectSlotMode | undefined = input.slotMode
    ? input.slotMode
    : input.workMode === "stage2d"
      ? "stage_multi"
      : input.workMode === "scenery"
        ? "scenery"
        : input.spriteMode
          ? "sprite"
          : input.workMode === "solo"
            ? "scene_solo"
            : undefined;

  const finalNegativeTags = resolvedNegativeMode
    ? applyModeScopedNegative(negParts, resolvedNegativeMode, positive)
    : deduplicateTags(negParts).tags;

  return {
    positive,
    negative: finalNegativeTags.join(", "),
    removedDuplicates
  };
}
