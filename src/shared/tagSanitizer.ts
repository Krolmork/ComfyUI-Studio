import type { ProjectCharacterAppState, ProjectSlotMode } from "./projectTypes";

export interface DeduplicateTagsResult {
  tags: string[];
  removedDuplicates: string[];
}

export interface SanitizedCharacterTagsResult {
  identityTags: string[];
  faceTags: string[];
  defaultExpressionTags: string[];
  bodyTags: string[];
  negativeTags: string[];
  removedDuplicates: string[];
  removedModeNegatives: string[];
}

export interface PromptTypoWarning {
  tag: string;
  suggestion: string;
}

const MULTI_SUBJECT_CORES = new Set([
  "2girls",
  "3girls",
  "4girls",
  "5girls",
  "6+girls",
  "multiple girls",
  "2boys",
  "3boys",
  "4boys",
  "multiple boys",
  "couple",
  "2people",
  "3people",
  "multiple people",
  "two girls",
  "two boys"
]);

const MULTI_FEMALE_CORES = new Set([
  "2girls",
  "3girls",
  "4girls",
  "5girls",
  "6+girls",
  "multiple girls",
  "two girls"
]);

const MULTI_MALE_CORES = new Set([
  "2boys",
  "3boys",
  "4boys",
  "multiple boys",
  "two boys"
]);

const MULTI_NEGATIVE_BLOCKLIST = new Set([
  "2girls",
  "3girls",
  "multiple girls",
  "2boys",
  "3boys",
  "multiple boys",
  "couple",
  "2people",
  "3people",
  "multiple people"
]);

const CHARACTER_PERMANENT_NEGATIVE_STRIP = new Set([
  "complex background",
  "detailed background",
  "scenery",
  "furniture",
  "throne",
  "dark background",
  "gradient background",
  "2girls",
  "multiple girls",
  "2boys",
  "multiple boys",
  "multiple views",
  "reference sheet",
  "character sheet",
  "split screen"
]);

const SINGLE_WORD_CONTAINMENT_NOUNS = new Set([
  "smile",
  "smiling",
  "smirk",
  "grin",
  "frown",
  "gaze",
  "glare",
  "stare",
  "pout",
  "blush",
  "tears",
  "expression",
  "eyes",
  "hair",
  "skin",
  "lips",
  "dress",
  "gown",
  "standing",
  "sitting",
  "background",
  "portrait",
  "woman",
  "girl",
  "man",
  "boy"
]);

const EXPRESSION_KEYWORDS_REGEX =
  /\b(expression|expressionless|smile|smiling|smirk|smirking|grin|grinning|frown|frowning|gaze|stare|staring|glare|glaring|scowl|pout|pouting|blush|blushing|tears|teary|crying|weeping|sob|sobbing|sad|happy|cheerful|joyful|angry|furious|annoyed|irritated|serious|stern|calm|composed|stoic|serene|tranquil|placid|melancholic|melancholy|somber|sultry|seductive|flirty|alluring|shy|timid|embarrassed|flustered|nervous|anxious|worried|scared|fearful|terrified|shocked|surprised|astonished|bored|unimpressed|tired|sleepy|drowsy|smug|arrogant|haughty|confident|devoted|affectionate|loving|tender|gentle|warm|cold|icy|aloof|distant|wary|suspicious|guilty|ashamed|hungry|bloodthirsty|feral|manic|crazed|desperate|pleading|submissive|dominant|parted lips|clenched teeth|biting lip|open mouth|closed mouth|averted gaze|downcast eyes|half-closed eyes|narrowed eyes|wide-eyed|bedroom eyes|soft eyes|gentle eyes|warm eyes|cold eyes|fierce eyes|intense eyes|hollow eyes|empty eyes|dead eyes|glowing eyes|red glow eyes|furrowed brow|raised eyebrow)\b/i;

const TRAIT_NOT_EXPRESSION_REGEX =
  /\b(hair|skin|freckles|mole|scar|tattoo|fangs|ears|eyelashes|eyebrows|lips color|lipstick|makeup|eyeshadow|eyeliner|blush sticker|glasses|monocle|eyepatch|jawline|cheekbones|nose|chin|forehead|neck|face shape)\b/i;

const COMMON_PROMPT_TYPOS: Record<string, string> = {
  "1gril": "1girl",
  "1gurl": "1girl",
  "2grils": "2girls",
  "miltiple girls": "multiple girls",
  "miltiple": "multiple",
  "expresion": "expression",
  "expresson": "expression",
  "backgound": "background",
  "bakground": "background",
  "backround": "background",
  "simpel background": "simple background",
  "withe background": "white background",
  "smille": "smile",
  "portait": "portrait",
  "potrait": "portrait",
  "ful body": "full body",
  "charecter": "character",
  "charcter": "character",
  "detialed": "detailed",
  "masterpeice": "masterpiece",
  "mastepeice": "masterpiece",
  "hig quality": "high quality",
  "best qualty": "best quality",
  "eyess": "eyes",
  "blondie hair": "blonde hair",
  "standig": "standing"
};

/**
 * Divide entradas de tags por vírgula respeitando parênteses de peso,
 * ex.: "(2girls, multiple girls:1.25), bad anatomy" -> ["(2girls, multiple girls:1.25)", "bad anatomy"]
 */
export function splitTagsRespectingParens(raw: string): string[] {
  const text = String(raw ?? "");
  const out: string[] = [];
  let depth = 0;
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const prev = i > 0 ? text[i - 1] : "";
    if (ch === "(" && prev !== "\\") {
      depth += 1;
    } else if (ch === ")" && prev !== "\\" && depth > 0) {
      depth -= 1;
    } else if ((ch === "," || ch === "\n") && depth === 0) {
      const piece = text.slice(start, i).trim();
      if (piece) out.push(piece);
      start = i + 1;
    }
  }

  const tail = text.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

export function flattenTagInputs(input?: string | string[] | null): string[] {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input.flatMap((item) => splitTagsRespectingParens(String(item ?? ""))).filter(Boolean);
  }
  return splitTagsRespectingParens(String(input)).filter(Boolean);
}

/**
 * Verifica se a string inteira está envolvida por um par externo de parênteses balanceados (não escapados).
 */
function hasWrappingParens(text: string): boolean {
  if (text.length < 2 || text[0] !== "(" || text[text.length - 1] !== ")") return false;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const prev = i > 0 ? text[i - 1] : "";
    if (ch === "(" && prev !== "\\") {
      depth += 1;
    } else if (ch === ")" && prev !== "\\") {
      depth -= 1;
      if (depth === 0 && i < text.length - 1) {
        return false;
      }
    }
  }
  return depth === 0;
}

/**
 * Extrai o peso numérico se a tag estiver no formato `(tag:1.2)` ou `(tag)`.
 */
export function extractTagWeight(tag: string): number | null {
  const trimmed = String(tag ?? "").trim();
  if (!hasWrappingParens(trimmed)) return null;
  const inner = trimmed.slice(1, -1).trim();
  const weightMatch = inner.match(/^(.*):(\d+(?:\.\d+)?)$/);
  if (weightMatch) {
    const num = Number(weightMatch[2]);
    return Number.isFinite(num) ? num : null;
  }
  return 1.1; // (tag) implícito no ComfyUI/A1111
}

/**
 * Normalização canônica do núcleo da tag:
 * - Remove parênteses externos de peso `(tag:1.2)` / `(tag)`
 * - Converte `_` para espaço
 * - Colapsa espaços múltiplos e passa para lowercase
 */
export function normalizeTagCore(tag: string): string {
  let s = String(tag ?? "").trim();
  while (hasWrappingParens(s)) {
    s = s.slice(1, -1).trim();
    const weightMatch = s.match(/^(.*):(\d+(?:\.\d+)?)$/);
    if (weightMatch) {
      s = weightMatch[1].trim();
    }
  }
  return s
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWholePhrase(haystackCore: string, needleCore: string): boolean {
  if (!needleCore || !haystackCore || needleCore === haystackCore) return false;
  if (needleCore.length >= haystackCore.length) return false;
  // Não comparar grupos compostos com vírgula interna
  if (haystackCore.includes(",") || needleCore.includes(",")) return false;
  const pattern = new RegExp(`(?<![a-z0-9])${escapeRegex(needleCore)}(?![a-z0-9])`, "i");
  return pattern.test(haystackCore);
}

function shouldDropContainedSubTag(shorterCore: string, longerCore: string): boolean {
  if (!containsWholePhrase(longerCore, shorterCore)) return false;
  const words = shorterCore.split(" ").filter(Boolean);
  if (words.length >= 2) return true;
  if (words.length === 1 && SINGLE_WORD_CONTAINMENT_NOUNS.has(words[0])) return true;
  return false;
}

/**
 * Deduplicação semântica inteligente:
 * 1. Remove duplicatas exatas/equivalentes (`short_hair` vs `short hair`, `1girl` vs `(1girl:1.1)` — preservando ponderada).
 * 2. Remove sub-tags redundantes contidas em frases mais específicas (`calm composed expression` contém `composed expression`; `bright green eyes` contém `green eyes`).
 * 3. Normaliza contagem de sujeito (impede `1girl` repetido ou `solo` coexistindo com `2girls`/`multiple girls`/`couple`).
 */
export function deduplicateTags(tags: string[]): DeduplicateTagsResult {
  const flat = flattenTagInputs(tags);
  const removedDuplicates: string[] = [];

  // Passo 1: Deduplicação por núcleo canônico (preservando versão ponderada quando houver conflito)
  interface Entry {
    raw: string;
    core: string;
    weight: number | null;
  }

  const byCore = new Map<string, number>();
  const entries: Entry[] = [];

  for (const raw of flat) {
    const clean = raw.trim().replace(/^,+|,+$/g, "").trim();
    if (!clean) continue;
    const core = normalizeTagCore(clean);
    if (!core) continue;
    const weight = extractTagWeight(clean);

    const existingIdx = byCore.get(core);
    if (existingIdx !== undefined) {
      const existing = entries[existingIdx];
      if (weight !== null && existing.weight === null) {
        removedDuplicates.push(existing.raw);
        entries[existingIdx] = { raw: clean, core, weight };
      } else {
        removedDuplicates.push(clean);
      }
      continue;
    }

    byCore.set(core, entries.length);
    entries.push({ raw: clean, core, weight });
  }

  // Passo 2: Remoção de sub-tags redundantes contidas em frases mais específicas
  const droppedIndices = new Set<number>();
  for (let i = 0; i < entries.length; i++) {
    if (droppedIndices.has(i)) continue;
    for (let j = 0; j < entries.length; j++) {
      if (i === j || droppedIndices.has(j)) continue;
      if (shouldDropContainedSubTag(entries[i].core, entries[j].core)) {
        droppedIndices.add(i);
        removedDuplicates.push(entries[i].raw);
        break;
      }
    }
  }

  const afterContainment = entries.filter((_, idx) => !droppedIndices.has(idx));

  // Passo 3: Normalização de contagem de sujeito
  const hasMultiSubject = afterContainment.some((e) => MULTI_SUBJECT_CORES.has(e.core));
  const hasMultiFemale = afterContainment.some((e) => MULTI_FEMALE_CORES.has(e.core));
  const hasMultiMale = afterContainment.some((e) => MULTI_MALE_CORES.has(e.core));

  const finalTags: string[] = [];
  for (const e of afterContainment) {
    if (hasMultiSubject && e.core === "solo") {
      removedDuplicates.push(e.raw);
      continue;
    }
    if (hasMultiFemale && e.core === "1girl") {
      removedDuplicates.push(e.raw);
      continue;
    }
    if (hasMultiMale && e.core === "1boy") {
      removedDuplicates.push(e.raw);
      continue;
    }
    finalTags.push(e.raw);
  }

  return { tags: finalTags, removedDuplicates };
}

/**
 * Identifica se uma tag descreve expressão/olhar/estado emocional
 * (e não um traço físico fixo como cor dos olhos, cabelo, pele ou sardas).
 */
export function isExpressionTag(tag: string): boolean {
  const core = normalizeTagCore(tag);
  if (!core) return false;
  if (!EXPRESSION_KEYWORDS_REGEX.test(core)) return false;
  // Se menciona traço físico fixo (ex.: "warm brown hair", "pale skin", "sharp jawline")
  // e NÃO contém explicitamente smile/gaze/expression/blush/tears/frown/smirk/pout/glare
  if (
    TRAIT_NOT_EXPRESSION_REGEX.test(core) &&
    !/\b(expression|smile|smirk|grin|frown|gaze|glare|pout|blush|tears|crying)\b/i.test(core)
  ) {
    return false;
  }
  return true;
}

export function isSceneOrSpriteNegativeTag(tag: string): boolean {
  const core = normalizeTagCore(tag);
  if (!core) return false;
  if (CHARACTER_PERMANENT_NEGATIVE_STRIP.has(core)) return true;
  // Também detecta grupo ponderado cujos termos sejam 100% de cenário/sprite
  if (core.includes(",")) {
    const sub = core
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return sub.length > 0 && sub.every((s) => CHARACTER_PERMANENT_NEGATIVE_STRIP.has(s));
  }
  return false;
}

function filterOutExistingCores(
  tags: string[],
  blockedCores: Set<string>,
  removedOut: string[]
): string[] {
  const kept: string[] = [];
  for (const tag of tags) {
    const core = normalizeTagCore(tag);
    if (!core) continue;
    let duplicated = blockedCores.has(core);
    if (!duplicated) {
      for (const existingCore of blockedCores) {
        if (shouldDropContainedSubTag(core, existingCore)) {
          duplicated = true;
          break;
        }
      }
    }
    if (duplicated) {
      removedOut.push(tag);
      continue;
    }
    kept.push(tag);
  }
  return kept;
}

/**
 * Separação estrita de blocos de personagem ao receber/normalizar `appState`:
 * - `identityTags`: deduplicado; remove eventuais duplicatas de expressão.
 * - `faceTags`: remove qualquer tag já presente em `identityTags`; separa tags de expressão
 *   para `defaultExpressionTags` quando `defaultExpressionTags` não vier explícito.
 * - `bodyTags`: remove automaticamente qualquer tag cujo núcleo já exista em `identityTags`,
 *   `faceTags` ou `defaultExpressionTags`.
 * - `negativeTags`: remove tags puramente de cenário/sprite/contagem do negativo permanente do personagem.
 */
export function sanitizeCharacterAppStateTags(input: {
  identityTags?: string[];
  faceTags?: string[];
  defaultExpressionTags?: string[];
  bodyTags?: string[];
  negativeTags?: string[];
}): SanitizedCharacterTagsResult {
  const removedDuplicates: string[] = [];
  const removedModeNegatives: string[] = [];

  const hasExplicitDefaultExpr =
    Array.isArray(input.defaultExpressionTags) &&
    flattenTagInputs(input.defaultExpressionTags).length > 0;

  // 1. identityTags
  const idDedup = deduplicateTags(input.identityTags ?? []);
  removedDuplicates.push(...idDedup.removedDuplicates);

  const extractedExprFromIdentity: string[] = [];
  const cleanIdentity: string[] = [];
  for (const tag of idDedup.tags) {
    if (isExpressionTag(tag)) {
      extractedExprFromIdentity.push(tag);
    } else {
      cleanIdentity.push(tag);
    }
  }
  const identityCores = new Set(cleanIdentity.map(normalizeTagCore));

  // 2. faceTags + defaultExpressionTags
  const faceDedup = deduplicateTags(input.faceTags ?? []);
  removedDuplicates.push(...faceDedup.removedDuplicates);
  const faceWithoutId = filterOutExistingCores(faceDedup.tags, identityCores, removedDuplicates);

  let cleanFace: string[] = [];
  let cleanDefaultExpr: string[] = [];

  if (hasExplicitDefaultExpr) {
    const exprDedup = deduplicateTags(input.defaultExpressionTags ?? []);
    removedDuplicates.push(...exprDedup.removedDuplicates);
    cleanDefaultExpr = filterOutExistingCores(exprDedup.tags, identityCores, removedDuplicates);
    const exprCores = new Set(cleanDefaultExpr.map(normalizeTagCore));
    cleanFace = filterOutExistingCores(faceWithoutId, exprCores, removedDuplicates);
  } else {
    const extractedExprFromFace: string[] = [];
    for (const tag of faceWithoutId) {
      if (isExpressionTag(tag)) {
        extractedExprFromFace.push(tag);
      } else {
        cleanFace.push(tag);
      }
    }
    const mergedExpr = deduplicateTags([...extractedExprFromFace, ...extractedExprFromIdentity]);
    removedDuplicates.push(...mergedExpr.removedDuplicates);
    cleanDefaultExpr = mergedExpr.tags;
  }

  // 3. bodyTags (remove qualquer tag já presente em identity, face ou defaultExpression)
  const usedBeforeBody = new Set<string>([
    ...cleanIdentity.map(normalizeTagCore),
    ...cleanFace.map(normalizeTagCore),
    ...cleanDefaultExpr.map(normalizeTagCore)
  ]);
  const bodyDedup = deduplicateTags(input.bodyTags ?? []);
  removedDuplicates.push(...bodyDedup.removedDuplicates);
  const cleanBody = filterOutExistingCores(bodyDedup.tags, usedBeforeBody, removedDuplicates);

  // 4. negativeTags (remove tags puramente de cenário/sprite controladas pelo modo)
  const negDedup = deduplicateTags(input.negativeTags ?? []);
  removedDuplicates.push(...negDedup.removedDuplicates);
  const cleanNeg: string[] = [];
  for (const tag of negDedup.tags) {
    const stripped = stripTermsFromTagOrGroup(tag, CHARACTER_PERMANENT_NEGATIVE_STRIP, removedModeNegatives);
    if (stripped) cleanNeg.push(stripped);
  }

  return {
    identityTags: cleanIdentity,
    faceTags: cleanFace,
    defaultExpressionTags: cleanDefaultExpr,
    bodyTags: cleanBody,
    negativeTags: cleanNeg,
    removedDuplicates,
    removedModeNegatives
  };
}

/**
 * Normaliza um `ProjectCharacterAppState` inteiro preservando todos os demais campos.
 */
export function sanitizeCharacterAppState(
  appState: ProjectCharacterAppState
): ProjectCharacterAppState {
  const sanitized = sanitizeCharacterAppStateTags({
    identityTags: appState.identityTags,
    faceTags: appState.faceTags,
    defaultExpressionTags: appState.defaultExpressionTags,
    bodyTags: appState.bodyTags,
    negativeTags: appState.negativeTags
  });

  return {
    ...appState,
    identityTags: sanitized.identityTags,
    faceTags: sanitized.faceTags,
    defaultExpressionTags:
      sanitized.defaultExpressionTags.length > 0 ? sanitized.defaultExpressionTags : undefined,
    bodyTags: sanitized.bodyTags,
    negativeTags: sanitized.negativeTags.length > 0 ? sanitized.negativeTags : undefined,
    outfits: Array.isArray(appState.outfits)
      ? appState.outfits.map((o) => ({
          ...o,
          tags: deduplicateTags(o.tags ?? []).tags
        }))
      : [],
    states: Array.isArray(appState.states)
      ? appState.states.map((st) => ({
          ...st,
          expressionTags: deduplicateTags(st.expressionTags ?? []).tags,
          effectTags: st.effectTags ? deduplicateTags(st.effectTags).tags : undefined
        }))
      : []
  };
}

/**
 * Precedência de Expressão:
 * - Se `stateId` for `'normal'` (ou vazio):
 *   - Se a personagem já possui `defaultExpressionTags` não vazio -> usa APENAS `defaultExpressionTags`
 *     (ignora genéricos de fallback como `composed expression, calm gaze`).
 *   - Se `defaultExpressionTags` estiver vazio -> usa `stateExpressionTags` do estado `normal`.
 * - Se `stateId !== 'normal'` e `stateExpressionTags` não estiver vazio:
 *   - As `stateExpressionTags` do estado ativo SUBSTITUEM `defaultExpressionTags`.
 */
export function resolveActiveExpressionTags(
  defaultExpressionTags: string[] | undefined,
  stateId: string | undefined,
  stateExpressionTags: string[] | undefined
): string[] {
  const normState = String(stateId ?? "")
    .trim()
    .toLowerCase();
  const cleanDefault = deduplicateTags(defaultExpressionTags ?? []).tags;
  const cleanState = deduplicateTags(stateExpressionTags ?? []).tags;

  if (!normState || normState === "normal") {
    if (cleanDefault.length > 0) {
      return cleanDefault;
    }
    return cleanState;
  }

  if (cleanState.length > 0) {
    return cleanState;
  }
  return cleanDefault;
}

/**
 * Remove termos específicos de uma tag simples ou de um grupo ponderado `(a, b, c:1.2)`.
 */
function stripTermsFromTagOrGroup(
  tag: string,
  blockedCores: Set<string>,
  removedOut?: string[]
): string | null {
  const trimmed = tag.trim();
  if (!trimmed) return null;

  // Caso de grupo ponderado com vírgulas internas: `(a, b, c:1.2)`
  if (hasWrappingParens(trimmed)) {
    const inner = trimmed.slice(1, -1).trim();
    const weightMatch = inner.match(/^(.*):(\d+(?:\.\d+)?)$/);
    const body = weightMatch ? weightMatch[1].trim() : inner;
    const weightSuffix = weightMatch ? `:${weightMatch[2]}` : "";

    if (body.includes(",")) {
      const parts = body
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      const kept: string[] = [];
      for (const p of parts) {
        const pCore = normalizeTagCore(p);
        if (blockedCores.has(pCore)) {
          removedOut?.push(p);
        } else {
          kept.push(p);
        }
      }
      if (kept.length === 0) return null;
      return `(${kept.join(", ")}${weightSuffix})`;
    }
  }

  const core = normalizeTagCore(trimmed);
  if (blockedCores.has(core)) {
    removedOut?.push(trimmed);
    return null;
  }
  return trimmed;
}

export function positivePromptRequestsMultipleSubjects(positivePrompt?: string): boolean {
  const text = String(positivePrompt ?? "");
  if (!text.trim()) return false;
  return /\b(2girls|3girls|4girls|5girls|multiple[\s_]+girls|2boys|3boys|multiple[\s_]+boys|couple|2people|3people|multiple[\s_]+people|two[\s_]+girls|two[\s_]+boys)\b/i.test(
    text
  );
}

/**
 * Negativo Contextual por Modo:
 * - `sprite`: adiciona anti-múltiplos + anti-cenário (somente se o positivo não pedir 2+ personagens).
 * - `portrait` / `scene_solo`: adiciona anti-múltiplos — NÃO bloqueia `scenery`, `furniture` ou `complex background`.
 * - `stage_multi` (ou quando `positivePrompt` contiver `2girls`/`multiple girls`/`couple`/etc.):
 *   REMOVE explicitamente do negativo qualquer tag de `2girls`, `multiple girls`, `2boys`, `multiple boys`, `couple`, `2people`.
 * - `scenery`: adiciona anti-pessoas `(1girl, 1boy, solo, people, human, person, crowd:1.3)`.
 */
export function applyModeScopedNegative(
  baseNegativeTags: string | string[] | undefined,
  mode: ProjectSlotMode | "solo" | "stage2d" | "img2img",
  positivePrompt?: string
): string[] {
  const baseList = flattenTagInputs(baseNegativeTags);
  const effectiveMode: ProjectSlotMode =
    mode === "stage2d"
      ? "stage_multi"
      : mode === "solo" || mode === "img2img"
        ? "scene_solo"
        : mode;

  const isMulti =
    effectiveMode === "stage_multi" || positivePromptRequestsMultipleSubjects(positivePrompt);

  if (isMulti) {
    const cleaned: string[] = [];
    for (const tag of baseList) {
      const next = stripTermsFromTagOrGroup(tag, MULTI_NEGATIVE_BLOCKLIST);
      if (next) cleaned.push(next);
    }
    return deduplicateTags(cleaned).tags;
  }

  const additions: string[] = [];
  if (effectiveMode === "sprite") {
    additions.push(
      "(2girls, multiple girls, 2boys, multiple views, character sheet, reference sheet, split screen, duplicate:1.25)",
      "(complex background, detailed background, scenery, dark background, gradient background:1.2)"
    );
  } else if (effectiveMode === "portrait" || effectiveMode === "scene_solo") {
    additions.push("(2girls, multiple girls, 2boys, multiple views, split screen, duplicate:1.2)");
  } else if (effectiveMode === "scenery") {
    additions.push("(1girl, 1boy, solo, people, human, person, crowd:1.3)");
  }

  return deduplicateTags([...baseList, ...additions]).tags;
}

/**
 * Infere contagem coerente com o modo para a Ordem Canônica:
 * - Em `stage_multi`: nunca injeta `solo`.
 * - Em `sprite`/`portrait`/`scene_solo`: retorna `["solo", "1girl"]` ou `["solo", "1boy"]` se ainda não houver contagem.
 */
export function resolveCanonicalSubjectCountTags(
  mode: ProjectSlotMode,
  existingTags: string[],
  genderPresentation?: string
): string[] {
  if (mode === "stage_multi" || mode === "scenery") {
    return [];
  }

  const cores = new Set(flattenTagInputs(existingTags).map(normalizeTagCore));
  if (Array.from(cores).some((c) => MULTI_SUBJECT_CORES.has(c))) {
    return [];
  }

  const out: string[] = [];
  if (!cores.has("solo")) {
    out.push("solo");
  }

  const hasSingleGender = cores.has("1girl") || cores.has("1boy") || cores.has("1other");
  if (!hasSingleGender) {
    const g = String(genderPresentation ?? "")
      .trim()
      .toLowerCase();
    if (g.includes("male") && !g.includes("female")) {
      out.push("1boy");
    } else if (g.includes("boy") || g.includes("man") || g.includes("masc")) {
      out.push("1boy");
    } else if (g.includes("female") || g.includes("woman") || g.includes("girl") || g.includes("fem")) {
      out.push("1girl");
    }
  }

  return out;
}

/**
 * Detecta typos comuns em tags digitadas manualmente (para aviso leve na UI).
 */
export function detectCommonTagTypos(tags: string[]): PromptTypoWarning[] {
  const flat = flattenTagInputs(tags);
  const warnings: PromptTypoWarning[] = [];
  const seen = new Set<string>();

  for (const raw of flat) {
    const core = normalizeTagCore(raw);
    const suggestion = COMMON_PROMPT_TYPOS[core];
    if (suggestion && !seen.has(core)) {
      seen.add(core);
      warnings.push({ tag: raw, suggestion });
    }
  }
  return warnings;
}
