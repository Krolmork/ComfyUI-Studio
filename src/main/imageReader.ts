import * as fs from "fs";
import * as path from "path";
import {
  ImageReadEngine,
  ImageReadProgressEvent,
  ImageReadRequest,
  ImageReadResult
} from "../shared/types";
import { ComfyBridge } from "./comfyBridge";
import { FileStore } from "./fileStore";
import { PromptAssistant } from "./promptAssistant";
import { TagEngine } from "./tagEngine";

interface CategoryRule {
  keywords: string[];
  regex: string[];
}

interface TagCategoriesFile {
  version: number;
  priorityOrder?: string[];
  ignoreForCharacter?: CategoryRule;
  buckets?: {
    body?: CategoryRule;
    face?: CategoryRule;
    hair?: CategoryRule;
    outfit?: CategoryRule;
    scene?: CategoryRule;
  };
}

interface CompiledRule {
  keywords: Set<string>;
  regexes: RegExp[];
}

function compileRule(rule?: CategoryRule): CompiledRule {
  const keywords = new Set<string>(
    (rule?.keywords ?? []).map((k) => k.trim().toLowerCase().replace(/\s+/g, "_")).filter(Boolean)
  );
  const regexes: RegExp[] = [];
  for (const pattern of rule?.regex ?? []) {
    try {
      regexes.push(new RegExp(pattern, "i"));
    } catch {
      // Ignora regex inválida editada pelo usuário
    }
  }
  return { keywords, regexes };
}

function matchesRule(tag: string, rule: CompiledRule): boolean {
  if (rule.keywords.has(tag)) return true;
  for (const rx of rule.regexes) {
    if (rx.test(tag)) return true;
  }
  return false;
}

function guessMimeType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "image/png";
}

function formatCharacterDisplayName(rawTag: string): string {
  const clean = rawTag.trim();
  if (!clean) return "";
  const parenMatch = clean.match(/^(.+?)_\((.+)\)$/);
  const baseName = parenMatch ? parenMatch[1] : clean;
  const copyrightRaw = parenMatch ? parenMatch[2] : undefined;

  const titleCase = (s: string) =>
    s
      .replace(/_/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");

  const displayName = titleCase(baseName);
  const copyright = copyrightRaw ? titleCase(copyrightRaw) : undefined;
  return copyright ? `${displayName} (${copyright})` : displayName;
}

function parseRawTagsFromOutputs(texts: string[]): string[] {
  const seen = new Set<string>();
  const list: string[] = [];

  for (const chunk of texts) {
    const parts = chunk.split(/[\r\n,]+/);
    for (const part of parts) {
      const cleaned = part.trim().replace(/^"+|"+$/g, "");
      if (!cleaned) continue;
      const normalized = cleaned
        .replace(/\\([()])/g, "$1")
        .toLowerCase()
        .replace(/\s+/g, "_");
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      list.push(normalized);
    }
  }
  return list;
}

function toNaturalList(tags: string[]): string {
  return tags.map((t) => t.replace(/_/g, " ")).join(", ");
}

function dedupeStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = item.trim();
    if (!clean) continue;
    const norm = clean.toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push(clean);
  }
  return out;
}

const ENGLISH_CLAUSE_RULES: Record<
  "hair" | "face" | "outfit" | "body" | "scene",
  RegExp[]
> = {
  hair: [
    /\b(hair|bangs|ponytail|twintails|braid|braided|bun|locks|tresses|waves|curls|bob cut|fringe|ahoge|hairpin|hairband)\b/i
  ],
  face: [
    /\b(eyes?|iris|pupils?|eyelashes|eyebrows?|lips?|lipstick|mouth|smile|smiling|smirk|expression|gaze|looking|staring|freckles|blush|cheeks?|nose|makeup|eyeshadow|eyeliner|glasses|sunglasses|face|facial|frown|wink)\b/i
  ],
  outfit: [
    /\b(wearing|dressed|outfit|clothes|clothing|dress|gown|shirt|blouse|t-shirt|jacket|coat|hoodie|sweater|skirt|miniskirt|pants|jeans|shorts|trousers|armor|armour|pauldrons|corset|lingerie|bra|panties|bikini|swimsuit|bodysuit|kimono|uniform|suit|blazer|tie|necktie|cloak|cape|boots|shoes|heels|sandals|stockings|thighhighs|pantyhose|socks|gloves|belt|choker|necklace|earrings|bracelet|ring|hat|cap|helmet|scarf|leather|lace|denim|velvet|silk|fabric|sleeves|collar|zipper|straps|harness|sword|gun|pistol|weapon|staff|bow)\b/i
  ],
  body: [
    /\b(woman|girl|female|man|boy|male|person|figure|body|skin|pale|tanned|fair|dark skin|athletic|slender|slim|curvy|hourglass|muscular|tall|petite|breasts?|bust|cleavage|hips|waist|thighs|legs|arms|shoulders|hands|fingers|feet|nude|naked|topless|tattoo|scar|elf|ears|wings|horns|tail|build|physique|age|young|mature)\b/i
  ],
  scene: [
    /\b(background|backdrop|standing|sitting|seated|lying|kneeling|crouching|walking|running|pose|posing|leaning|camera|shot|angle|portrait|full body|upper body|close-up|cowboy shot|lighting|light|shadows?|sunlight|moonlight|neon|candlelight|studio|bokeh|depth of field|indoors?|outdoors?|room|bedroom|office|street|alley|city|forest|woods|castle|tavern|library|beach|ocean|sky|clouds?|rain|snow|fog|mist|night|day|sunset|sunrise|window|wall|floor|chair|bed|table|render|3d|cgi|photograph|photo|illustration|anime|cinematic)\b/i
  ]
};

const QUICK_TAG_EXTRACTORS: Array<{
  bucket: "body" | "face" | "hair" | "outfit" | "scene";
  rx: RegExp;
  tag: string;
}> = [
  { bucket: "body", rx: /\b(young woman|woman|girl|female)\b/i, tag: "1girl, solo" },
  { bucket: "body", rx: /\b(young man|man|boy|male)\b/i, tag: "1boy, solo" },
  { bucket: "body", rx: /\b(pale|fair) skin\b/i, tag: "pale skin" },
  { bucket: "body", rx: /\b(tanned|tan|sun-kissed) skin\b/i, tag: "tanned skin" },
  { bucket: "body", rx: /\b(dark|brown) skin\b/i, tag: "dark skin" },
  { bucket: "body", rx: /\b(athletic|toned|fit)\b/i, tag: "athletic build" },
  { bucket: "body", rx: /\b(curvy|hourglass|voluptuous)\b/i, tag: "curvy" },
  { bucket: "body", rx: /\b(slender|slim)\b/i, tag: "slender" },
  { bucket: "body", rx: /\b(large breasts?|full bust)\b/i, tag: "large breasts" },
  { bucket: "body", rx: /\b(nude|naked)\b/i, tag: "nude" },
  { bucket: "body", rx: /\b(topless)\b/i, tag: "topless" },
  { bucket: "hair", rx: /\blong\b[^.,;]{0,20}\bhair\b/i, tag: "long hair" },
  { bucket: "hair", rx: /\bshort\b[^.,;]{0,20}\bhair\b/i, tag: "short hair" },
  { bucket: "hair", rx: /\b(medium|shoulder-length)\b[^.,;]{0,20}\bhair\b/i, tag: "medium hair" },
  { bucket: "hair", rx: /\b(black|dark)\b[^.,;]{0,16}\bhair\b/i, tag: "black hair" },
  { bucket: "hair", rx: /\b(blonde|blond|golden)\b[^.,;]{0,16}\bhair\b/i, tag: "blonde hair" },
  { bucket: "hair", rx: /\b(red|ginger|auburn)\b[^.,;]{0,16}\bhair\b/i, tag: "red hair" },
  { bucket: "hair", rx: /\b(brown|brunette|chestnut)\b[^.,;]{0,16}\bhair\b/i, tag: "brown hair" },
  { bucket: "hair", rx: /\b(white|silver|platinum)\b[^.,;]{0,16}\bhair\b/i, tag: "silver hair" },
  { bucket: "hair", rx: /\b(wavy)\b[^.,;]{0,16}\bhair\b/i, tag: "wavy hair" },
  { bucket: "hair", rx: /\b(curly)\b[^.,;]{0,16}\bhair\b/i, tag: "curly hair" },
  { bucket: "hair", rx: /\bponytail\b/i, tag: "ponytail" },
  { bucket: "hair", rx: /\bbangs\b/i, tag: "bangs" },
  { bucket: "face", rx: /\bblue eyes?\b/i, tag: "blue eyes" },
  { bucket: "face", rx: /\bgreen eyes?\b/i, tag: "green eyes" },
  { bucket: "face", rx: /\bbrown eyes?\b/i, tag: "brown eyes" },
  { bucket: "face", rx: /\bred eyes?\b/i, tag: "red eyes" },
  { bucket: "face", rx: /\b(amber|golden|yellow) eyes?\b/i, tag: "amber eyes" },
  { bucket: "face", rx: /\b(purple|violet) eyes?\b/i, tag: "purple eyes" },
  { bucket: "face", rx: /\b(smile|smiling)\b/i, tag: "smile" },
  { bucket: "face", rx: /\bsmirk\b/i, tag: "smirk" },
  { bucket: "face", rx: /\b(serious|stoic)\b/i, tag: "serious expression" },
  { bucket: "face", rx: /\b(freckles)\b/i, tag: "freckles" },
  { bucket: "face", rx: /\b(red lipstick|red lips)\b/i, tag: "red lips" },
  { bucket: "face", rx: /\b(looking at (the )?(viewer|camera))\b/i, tag: "looking at viewer" },
  { bucket: "outfit", rx: /\bleather jacket\b/i, tag: "leather jacket" },
  { bucket: "outfit", rx: /\bleather pants\b/i, tag: "leather pants" },
  { bucket: "outfit", rx: /\bblack dress\b/i, tag: "black dress" },
  { bucket: "outfit", rx: /\bred dress\b/i, tag: "red dress" },
  { bucket: "outfit", rx: /\bwhite dress\b/i, tag: "white dress" },
  { bucket: "outfit", rx: /\b(armor|armour)\b/i, tag: "armor" },
  { bucket: "outfit", rx: /\bcorset\b/i, tag: "corset" },
  { bucket: "outfit", rx: /\blingerie\b/i, tag: "lingerie" },
  { bucket: "outfit", rx: /\bbikini\b/i, tag: "bikini" },
  { bucket: "outfit", rx: /\bjeans\b/i, tag: "jeans" },
  { bucket: "outfit", rx: /\b(miniskirt|short skirt)\b/i, tag: "miniskirt" },
  { bucket: "outfit", rx: /\bboots\b/i, tag: "boots" },
  { bucket: "outfit", rx: /\bhigh heels\b/i, tag: "high heels" },
  { bucket: "outfit", rx: /\bgloves\b/i, tag: "gloves" },
  { bucket: "outfit", rx: /\bchoker\b/i, tag: "choker" },
  { bucket: "outfit", rx: /\b(thigh-?highs?|stockings)\b/i, tag: "thighhighs" },
  { bucket: "scene", rx: /\bfull[- ]body\b/i, tag: "full body" },
  { bucket: "scene", rx: /\b(upper[- ]body|waist[- ]up)\b/i, tag: "upper body" },
  { bucket: "scene", rx: /\bportrait\b/i, tag: "portrait" },
  { bucket: "scene", rx: /\bstanding\b/i, tag: "standing" },
  { bucket: "scene", rx: /\bsitting|seated\b/i, tag: "sitting" },
  { bucket: "scene", rx: /\blying\b/i, tag: "lying" },
  { bucket: "scene", rx: /\b(white|plain|neutral|simple|solid) (studio )?background\b/i, tag: "simple background" },
  { bucket: "scene", rx: /\bneon\b/i, tag: "neon lights" },
  { bucket: "scene", rx: /\bmoonlight\b/i, tag: "moonlight" },
  { bucket: "scene", rx: /\bsunset|golden hour\b/i, tag: "sunset, golden hour" },
  { bucket: "scene", rx: /\bforest|woods\b/i, tag: "forest" },
  { bucket: "scene", rx: /\bnight\b/i, tag: "night" },
  { bucket: "scene", rx: /\b(studio lighting|softbox)\b/i, tag: "studio lighting" },
  { bucket: "scene", rx: /\b(bokeh|shallow depth of field|blurred background)\b/i, tag: "depth of field, bokeh" }
];

export class ImageReaderService {
  private readonly store: FileStore;
  private readonly comfy: ComfyBridge;
  private readonly tagEngine: TagEngine;
  private readonly promptAssistant?: PromptAssistant;
  private readonly categoriesPath: string;

  constructor(
    store: FileStore,
    comfy: ComfyBridge,
    tagEngine: TagEngine,
    promptAssistant?: PromptAssistant
  ) {
    this.store = store;
    this.comfy = comfy;
    this.tagEngine = tagEngine;
    this.promptAssistant = promptAssistant;
    this.categoriesPath = path.join(store.runtimeDir, "data", "dictionary", "tag_categories.json");
  }

  private loadCompiledCategories(): {
    priority: Array<"outfit" | "hair" | "face" | "body" | "scene">;
    buckets: Record<"outfit" | "hair" | "face" | "body" | "scene", CompiledRule>;
    ignoreAsScene: CompiledRule;
  } {
    const empty: CompiledRule = { keywords: new Set(), regexes: [] };
    if (!fs.existsSync(this.categoriesPath)) {
      return {
        priority: ["outfit", "hair", "face", "body", "scene"],
        buckets: { outfit: empty, hair: empty, face: empty, body: empty, scene: empty },
        ignoreAsScene: empty
      };
    }

    const raw = fs.readFileSync(this.categoriesPath, "utf-8");
    const parsed = JSON.parse(raw) as TagCategoriesFile;
    return {
      priority: ["outfit", "hair", "face", "body", "scene"],
      buckets: {
        outfit: compileRule(parsed.buckets?.outfit),
        hair: compileRule(parsed.buckets?.hair),
        face: compileRule(parsed.buckets?.face),
        body: compileRule(parsed.buckets?.body),
        scene: compileRule(parsed.buckets?.scene)
      },
      ignoreAsScene: compileRule(parsed.ignoreForCharacter)
    };
  }

  private classifyTags(rawTags: string[]): ImageReadResult["groups"] {
    const cats = this.loadCompiledCategories();
    const character: string[] = [];
    const body: string[] = [];
    const face: string[] = [];
    const hair: string[] = [];
    const outfit: string[] = [];
    const scene: string[] = [];
    const other: string[] = [];

    const bucketMap = { body, face, hair, outfit, scene };

    for (const tag of rawTags) {
      const known = this.tagEngine.getTag(tag);
      if (known?.category === 4) {
        character.push(tag);
        continue;
      }

      let matched = false;
      for (const key of cats.priority) {
        if (matchesRule(tag, cats.buckets[key])) {
          bucketMap[key].push(tag);
          matched = true;
          break;
        }
      }
      if (matched) continue;

      if (matchesRule(tag, cats.ignoreAsScene)) {
        scene.push(tag);
        continue;
      }

      if (
        /^[a-z0-9_'-]+_\([a-z0-9_':.-]+\)$/.test(tag) &&
        !tag.endsWith("_(medium)") &&
        !tag.endsWith("_(cosplay)")
      ) {
        character.push(tag);
        continue;
      }

      other.push(tag);
    }

    return { character, body, face, hair, outfit, scene, other };
  }

  private splitNaturalEnglishHeuristically(captionText: string): {
    body: { tags: string; natural: string };
    face: { tags: string; natural: string };
    hair: { tags: string; natural: string };
    outfit: { tags: string; natural: string };
    scene: { tags: string; natural: string };
    extractedTags: {
      body: string[];
      face: string[];
      hair: string[];
      outfit: string[];
      scene: string[];
    };
  } {
    const clean = captionText.replace(/\s+/g, " ").trim();
    const sentences = clean
      .split(/(?<=[.!?;])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const clauses: string[] = [];
    for (const sent of sentences) {
      if (sent.length > 150) {
        const sub = sent
          .split(/,\s+(?=(?:wearing|with|standing|sitting|in the|against|her |his |she |he |the background|the lighting))/i)
          .map((x) => x.trim())
          .filter(Boolean);
        clauses.push(...sub);
      } else {
        clauses.push(sent);
      }
    }

    const natBuckets: Record<"body" | "face" | "hair" | "outfit" | "scene", string[]> = {
      body: [],
      face: [],
      hair: [],
      outfit: [],
      scene: []
    };

    const order: Array<"outfit" | "hair" | "face" | "body" | "scene"> = [
      "outfit",
      "hair",
      "face",
      "body",
      "scene"
    ];

    for (const clause of clauses) {
      let bestKey: "body" | "face" | "hair" | "outfit" | "scene" = "scene";
      let bestScore = 0;

      for (const key of order) {
        let score = 0;
        for (const rx of ENGLISH_CLAUSE_RULES[key]) {
          const globalRx = new RegExp(rx.source, "gi");
          const matches = clause.match(globalRx);
          if (matches) score += matches.length;
        }
        if (score > bestScore) {
          bestScore = score;
          bestKey = key;
        }
      }

      natBuckets[bestKey].push(clause);
    }

    const tagBuckets: Record<"body" | "face" | "hair" | "outfit" | "scene", string[]> = {
      body: [],
      face: [],
      hair: [],
      outfit: [],
      scene: []
    };

    for (const rule of QUICK_TAG_EXTRACTORS) {
      if (rule.rx.test(clean)) {
        for (const t of rule.tag.split(",")) {
          tagBuckets[rule.bucket].push(t.trim());
        }
      }
    }

    const extractedTags = {
      body: dedupeStrings(tagBuckets.body),
      face: dedupeStrings(tagBuckets.face),
      hair: dedupeStrings(tagBuckets.hair),
      outfit: dedupeStrings(tagBuckets.outfit),
      scene: dedupeStrings(tagBuckets.scene)
    };

    return {
      body: {
        tags: extractedTags.body.join(", "),
        natural: natBuckets.body.join(" ")
      },
      face: {
        tags: extractedTags.face.join(", "),
        natural: natBuckets.face.join(" ")
      },
      hair: {
        tags: extractedTags.hair.join(", "),
        natural: natBuckets.hair.join(" ")
      },
      outfit: {
        tags: extractedTags.outfit.join(", "),
        natural: natBuckets.outfit.join(" ")
      },
      scene: {
        tags: extractedTags.scene.join(", "),
        natural: natBuckets.scene.join(" ")
      },
      extractedTags
    };
  }

  public async readImage(
    req: ImageReadRequest,
    onProgress?: (ev: ImageReadProgressEvent) => void
  ): Promise<ImageReadResult> {
    const engine: ImageReadEngine = req.engine ?? "wd14";

    let buffer: Buffer;
    let fileName: string;
    let mimeType: string;

    const resolvedLocalPath = req.filePath
      ? fs.existsSync(req.filePath)
        ? req.filePath
        : this.store.resolveRefAbsolutePath(req.filePath)
      : null;

    if (resolvedLocalPath && fs.existsSync(resolvedLocalPath)) {
      buffer = await fs.promises.readFile(resolvedLocalPath);
      fileName = req.fileName || path.basename(resolvedLocalPath);
      mimeType = guessMimeType(fileName);
    } else if (req.imageBase64) {
      const dataUrlMatch = req.imageBase64.match(/^data:([^;]+);base64,(.+)$/);
      if (dataUrlMatch) {
        mimeType = dataUrlMatch[1];
        buffer = Buffer.from(dataUrlMatch[2], "base64");
      } else {
        mimeType = guessMimeType(req.fileName || "image.png");
        buffer = Buffer.from(req.imageBase64, "base64");
      }
      fileName = req.fileName || `imagem_${Date.now()}.png`;
    } else {
      throw new Error("Nenhuma imagem válida foi enviada para análise.");
    }

    // 0. Proteção de VRAM antes de carregar VLMs pesados (Florence-2 / JoyCaption)
    if (engine !== "wd14" && req.freeBeforeRead !== false) {
      onProgress?.({
        stage: "freeing",
        message: "Liberando VRAM antes de carregar o modelo de visão (VLM)..."
      });
      await this.comfy.freeMemory();
    }

    // 1. Upload para o ComfyUI (input/)
    onProgress?.({ stage: "uploading", message: `Enviando "${fileName}" para o ComfyUI...` });
    const uploaded = await this.comfy.uploadImage(buffer, fileName, mimeType);
    const comfyImageRef = uploaded.subfolder ? `${uploaded.subfolder}/${uploaded.name}` : uploaded.name;

    // 2. Seleciona workflow editável conforme o motor
    const defaultWorkflowId =
      engine === "florence2"
        ? "leitor_florence2"
        : engine === "joycaption"
          ? "leitor_joycaption"
          : "leitor_wd14";
    const workflowId = req.workflowId || defaultWorkflowId;
    const { map, workflow } = this.store.loadWorkflowWithMap(workflowId);
    const payload = JSON.parse(JSON.stringify(workflow)) as Record<string, any>;

    let values: Record<string, unknown> = { image: comfyImageRef };
    let modelUsed = map.defaultModel || engine;

    if (engine === "wd14") {
      const threshold =
        typeof req.threshold === "number" && Number.isFinite(req.threshold) ? req.threshold : 0.35;
      const characterThreshold =
        typeof req.characterThreshold === "number" && Number.isFinite(req.characterThreshold)
          ? req.characterThreshold
          : 0.85;
      values = {
        image: comfyImageRef,
        model: req.model?.trim() || map.defaultModel || "wd-v1-4-moat-tagger-v2",
        threshold,
        characterThreshold,
        excludeTags: req.excludeTags ?? ""
      };
      modelUsed = String(values.model);
    } else if (engine === "florence2") {
      values = {
        image: comfyImageRef,
        model: req.florenceModel?.trim() || map.defaultModel || "microsoft/Florence-2-large-ft",
        task: req.florenceTask?.trim() || "more_detailed_caption"
      };
      modelUsed = `${values.model} (${values.task})`;
    } else if (engine === "joycaption") {
      values = {
        image: comfyImageRef,
        model:
          req.joyModel?.trim() || map.defaultModel || "fancyfeast/llama-joycaption-beta-one-hf-llava",
        quantization: req.joyQuantization?.trim() || "nf4",
        captionType: req.joyCaptionType?.trim() || "Descriptive",
        captionLength: req.joyCaptionLength?.trim() || "long",
        includeLighting: req.joyExtraOptions?.includeLighting ?? true,
        includeCameraAngle: req.joyExtraOptions?.includeCameraAngle ?? true,
        includeNsfw: req.joyExtraOptions?.includeNsfw ?? true,
        avoidMeta: req.joyExtraOptions?.avoidMeta ?? true
      };
      modelUsed = `${values.model} [${values.quantization}] (${values.captionType})`;
    }

    for (const [key, binding] of Object.entries(map.bindings)) {
      if (values[key] !== undefined && payload[binding.nodeId]?.inputs) {
        payload[binding.nodeId].inputs[binding.inputKey] = values[key];
      }
    }

    // 3. Executa workflow de leitura via API do ComfyUI
    onProgress?.({ stage: "running", message: `Analisando imagem com ${modelUsed}...` });
    const execResult = await this.comfy.executeTextWorkflow(payload, map.outputNodeId, (msg) => {
      onProgress?.({ stage: "running", message: msg });
    });

    // 4. Libera VRAM/RAM automaticamente após leitura (padrão true)
    let memoryFreed = false;
    if (req.autoFreeMemory !== false) {
      onProgress?.({ stage: "freeing", message: "Liberando VRAM/RAM do ComfyUI após a leitura..." });
      const freeRes = await this.comfy.freeMemory();
      memoryFreed = freeRes.ok;
    }

    const baseCharName =
      path.parse(fileName).name.replace(/[_-]+/g, " ").trim() || "Personagem Extraído";

    // === MODO TAGS (WD14 ou JoyCaption/Florence em modo tag list) ===
    const isTagListVlm =
      (engine === "florence2" && req.florenceTask === "prompt_gen_tags") ||
      (engine === "joycaption" && /tag list/i.test(req.joyCaptionType ?? ""));

    if (engine === "wd14" || isTagListVlm) {
      onProgress?.({
        stage: "classifying",
        message: "Separando tags em Corpo, Rosto, Cabelo, Roupa e Cenário..."
      });
      const rawTags = parseRawTagsFromOutputs(execResult.texts);
      const groups = this.classifyTags(rawTags);
      const primaryCharTag = groups.character[0] ?? "";
      const suggestedCharName = primaryCharTag
        ? formatCharacterDisplayName(primaryCharTag)
        : baseCharName;

      const bodyTags = groups.body.join(", ");
      const faceTags = groups.face.join(", ");
      const hairTags = groups.hair.join(", ");
      const outfitTags = groups.outfit.join(", ");
      const sceneTags = groups.scene.join(", ");

      const bodyNaturalBase = toNaturalList(groups.body);
      const outfitNaturalBase = toNaturalList(groups.outfit);

      const result: ImageReadResult = {
        engineUsed: engine,
        rawNaturalDescription: execResult.texts.join("\n").trim() || undefined,
        splitMethod: "wd14_rules",
        previewUrl: uploaded.url,
        uploadedFilename: comfyImageRef,
        modelUsed,
        memoryFreed,
        rawTags,
        groups,
        suggested: {
          characterName: suggestedCharName,
          characterTag: primaryCharTag,
          body: {
            tags: bodyTags,
            natural:
              primaryCharTag && bodyNaturalBase
                ? `${suggestedCharName}, ${bodyNaturalBase}`
                : bodyNaturalBase || (primaryCharTag ? suggestedCharName : "")
          },
          face: {
            tags: faceTags,
            natural: toNaturalList(groups.face)
          },
          hair: {
            tags: hairTags,
            natural: toNaturalList(groups.hair)
          },
          outfit: {
            tags: outfitTags,
            natural: outfitNaturalBase ? `wearing ${outfitNaturalBase}` : ""
          },
          scene: {
            tags: sceneTags,
            natural: toNaturalList(groups.scene)
          }
        }
      };

      onProgress?.({
        stage: "done",
        message: `Leitura concluída (${engine.toUpperCase()}): ${rawTags.length} tags extraídas e separadas.`
      });
      return result;
    }

    // === MODO VLM DESCRITIVO (Florence-2 / JoyCaption em Linguagem Natural) ===
    const rawNaturalDescription = execResult.texts
      .map((t) => t.trim())
      .filter(Boolean)
      .join("\n\n")
      .trim();

    onProgress?.({
      stage: "classifying",
      message: req.splitWithLocalLlm
        ? "Separando descrição natural em 5 blocos + gerando tags..."
        : "Classificando sentenças nos 5 blocos (Heurística Offline)..."
    });

    let splitMethod: "local_llm" | "offline_heuristic" = "offline_heuristic";
    let llmSplit: Awaited<ReturnType<PromptAssistant["splitEnglishCaptionWithLocalLlm"]>> = null;

    if (req.splitWithLocalLlm && this.promptAssistant && rawNaturalDescription) {
      llmSplit = await this.promptAssistant.splitEnglishCaptionWithLocalLlm(rawNaturalDescription);
      if (llmSplit) {
        splitMethod = "local_llm";
      }
    }

    const heuristic = this.splitNaturalEnglishHeuristically(rawNaturalDescription);
    const chosen = llmSplit ?? {
      body: heuristic.body,
      face: heuristic.face,
      hair: heuristic.hair,
      outfit: heuristic.outfit,
      scene: heuristic.scene
    };

    const splitCsv = (s: string) =>
      s
        .split(",")
        .map((x) => x.trim().toLowerCase().replace(/\s+/g, "_"))
        .filter(Boolean);

    const groups: ImageReadResult["groups"] = {
      character: [],
      body: splitCsv(chosen.body.tags),
      face: splitCsv(chosen.face.tags),
      hair: splitCsv(chosen.hair.tags),
      outfit: splitCsv(chosen.outfit.tags),
      scene: splitCsv(chosen.scene.tags),
      other: []
    };

    const rawTags = dedupeStrings([
      ...groups.body,
      ...groups.face,
      ...groups.hair,
      ...groups.outfit,
      ...groups.scene
    ]);

    const result: ImageReadResult = {
      engineUsed: engine,
      rawNaturalDescription,
      splitMethod,
      previewUrl: uploaded.url,
      uploadedFilename: comfyImageRef,
      modelUsed,
      memoryFreed,
      rawTags,
      groups,
      suggested: {
        characterName: baseCharName,
        characterTag: "",
        body: chosen.body,
        face: chosen.face,
        hair: chosen.hair,
        outfit: chosen.outfit,
        scene: chosen.scene
      }
    };

    onProgress?.({
      stage: "done",
      message: `Leitura VLM (${engine}) concluída e separada via ${
        splitMethod === "local_llm" ? "LLM Local" : "Heurística Offline"
      }.`
    });
    return result;
  }
}
