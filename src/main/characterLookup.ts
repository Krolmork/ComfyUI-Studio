import * as fs from "fs";
import * as path from "path";
import {
  AppConfig,
  CharacterLookupDetails,
  CharacterLookupMode,
  CharacterLookupProvider,
  CharacterSearchResponse,
  CharacterSearchResult,
  CharacterTagBucketItem
} from "../shared/types";
import { NetworkGuard } from "./networkGuard";
import { TagEngine } from "./tagEngine";

interface CategoryRule {
  keywords: string[];
  regex: string[];
}

interface TagCategoriesFile {
  version: number;
  description?: string;
  priorityOrder?: Array<"body" | "face" | "hair" | "outfit">;
  ignoreForCharacter?: CategoryRule;
  buckets: {
    body: CategoryRule;
    face: CategoryRule;
    hair: CategoryRule;
    outfit: CategoryRule;
    scene?: CategoryRule;
  };
}

interface CompiledRule {
  keywords: Set<string>;
  regexes: RegExp[];
}

interface CompiledCategories {
  priorityOrder: Array<"body" | "face" | "hair" | "outfit">;
  ignore: CompiledRule;
  buckets: Record<"body" | "face" | "hair" | "outfit", CompiledRule>;
}

const DEFAULT_HEADERS: Record<string, string> = {
  Accept: "application/json",
  "User-Agent": "ComfyUIStudio/0.3 (Desktop Local App)"
};

function formatCharacterDisplayName(rawTag: string): { displayName: string; copyright?: string } {
  const clean = rawTag.trim();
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
  return {
    displayName: copyright ? `${displayName} (${copyright})` : displayName,
    copyright
  };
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
      // Ignora regex inválida editada manualmente pelo usuário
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

function buildNaturalSummary(
  displayName: string,
  body: CharacterTagBucketItem[],
  face: CharacterTagBucketItem[],
  hair: CharacterTagBucketItem[],
  outfit: CharacterTagBucketItem[],
  fallbackWikiText?: string
): { body: string; face: string; hair: string; outfit: string } {
  const toPhrases = (items: CharacterTagBucketItem[], max = 8) =>
    items
      .slice(0, max)
      .map((i) => i.tag.replace(/_/g, " "))
      .join(", ");

  const bodyRaw = toPhrases(body);
  const faceRaw = toPhrases(face);
  const hairRaw = toPhrases(hair);
  const outfitRaw = toPhrases(outfit);

  let naturalBody = bodyRaw ? `${displayName}, ${bodyRaw}` : displayName;
  if (!bodyRaw && fallbackWikiText) {
    const firstSentence = fallbackWikiText.split(/(?<=[.!?])\s+/)[0]?.trim();
    if (firstSentence) {
      naturalBody = `${displayName}. ${firstSentence}`.slice(0, 260);
    }
  }

  return {
    body: naturalBody,
    face: faceRaw,
    hair: hairRaw,
    outfit: outfitRaw ? `wearing ${outfitRaw}` : ""
  };
}

function extractTraitTagsFromText(text: string): CharacterTagBucketItem[] {
  if (!text.trim()) return [];
  const lower = text.toLowerCase();
  const found = new Set<string>();

  const colorList =
    "(black|white|silver|blonde|blond|golden|brown|red|crimson|pink|blue|cyan|green|emerald|purple|violet|orange|grey|gray|amber|yellow)";

  const patterns: Array<{ rx: RegExp; build: (m: RegExpMatchArray) => string }> = [
    { rx: new RegExp(`\\b(long|short|medium|shoulder[-\\s]length|waist[-\\s]length|curly|wavy|straight|spiky|messy)\\s+${colorList}\\s+hair\\b`, "gi"), build: (m) => `${m[1].replace(/\s+/g, "_")}_hair,${m[2]}_hair` },
    { rx: new RegExp(`\\b${colorList}\\s+hair\\b`, "gi"), build: (m) => `${m[1]}_hair` },
    { rx: new RegExp(`\\b(long|short|medium|curly|wavy|straight|braided|spiky|fluffy)\\s+hair\\b`, "gi"), build: (m) => `${m[1]}_hair` },
    { rx: new RegExp(`\\b${colorList}\\s+eyes\\b`, "gi"), build: (m) => `${m[1]}_eyes` },
    { rx: /\b(ponytail|twintails|twin\s+tails|braid|braids|hair\s+bun|bangs|sidelocks|bob\s+cut)\b/gi, build: (m) => m[1].replace(/\s+/g, "_") },
    { rx: /\b(elf|pointy\s+ears|pointed\s+ears|cat\s+ears|fox\s+ears|horns|wings|tail|freckles|glasses|eyepatch|scar|tattoo|muscular|slender|petite|tall|pale\s+skin|dark\s+skin|tanned\s+skin)\b/gi, build: (m) => m[1].replace(/\s+/g, "_") },
    { rx: new RegExp(`\\b${colorList}\\s+(dress|coat|jacket|cloak|cape|shirt|skirt|armor|suit|uniform|hat|scarf|ribbon|boots|gloves|kimono|hoodie|sweater|robe)\\b`, "gi"), build: (m) => `${m[1]}_${m[2]}` },
    { rx: /\b(school\s+uniform|military\s+uniform|maid|kimono|armor|breastplate|jacket|coat|cloak|cape|dress|miniskirt|skirt|shorts|jeans|boots|gloves|hat|scarf|choker|necklace|earrings|tiara|crown|ribbon|bow|glasses|sunglasses)\b/gi, build: (m) => m[1].replace(/\s+/g, "_") }
  ];

  for (const p of patterns) {
    let m: RegExpExecArray | null;
    while ((m = p.rx.exec(lower)) !== null) {
      const built = p.build(m);
      for (const part of built.split(",")) {
        const clean = part.trim().toLowerCase().replace(/\s+/g, "_");
        if (clean) found.add(clean);
      }
    }
  }

  return [...found].map((tag) => ({ tag, count: 1, percent: 100 }));
}

function parseDTextSummary(body?: string): string {
  if (typeof body !== "string" || !body.trim()) return "";
  const firstParagraph = body
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/h[1-6]\.\s*/gi, "")
    .split(/\r?\n\r?\n/)
    .map((p) => p.trim())
    .find((p) => p.length > 20 && !p.startsWith("*"));
  return firstParagraph ? firstParagraph.slice(0, 420) : "";
}

export class CharacterLookupService {
  private readonly categoriesPath: string;
  private readonly tagEngine: TagEngine;
  private readonly guard: NetworkGuard;
  private readonly getConfig: () => AppConfig;

  constructor(
    runtimeDir: string,
    tagEngine: TagEngine,
    guard: NetworkGuard,
    getConfig: () => AppConfig
  ) {
    this.categoriesPath = path.join(runtimeDir, "data", "dictionary", "tag_categories.json");
    this.tagEngine = tagEngine;
    this.guard = guard;
    this.getConfig = getConfig;
  }

  private getBooruHeaders(isDanbooru: boolean): Record<string, string> {
    const headers: Record<string, string> = { ...DEFAULT_HEADERS };
    if (isDanbooru) {
      const cfg = this.getConfig();
      const login = cfg.danbooruLogin?.trim();
      const apiKey = cfg.danbooruApiKey?.trim();
      if (login && apiKey) {
        const token = Buffer.from(`${login}:${apiKey}`, "utf8").toString("base64");
        headers.Authorization = `Basic ${token}`;
      }
    }
    return headers;
  }

  private loadCategories(): CompiledCategories {
    const emptyRule: CompiledRule = { keywords: new Set(), regexes: [] };
    if (!fs.existsSync(this.categoriesPath)) {
      return {
        priorityOrder: ["outfit", "hair", "face", "body"],
        ignore: emptyRule,
        buckets: {
          body: emptyRule,
          face: emptyRule,
          hair: emptyRule,
          outfit: emptyRule
        }
      };
    }

    const raw = fs.readFileSync(this.categoriesPath, "utf-8");
    const parsed = JSON.parse(raw) as TagCategoriesFile;
    const allowedPriority = new Set(["body", "face", "hair", "outfit"]);
    const filteredPriority = (parsed.priorityOrder ?? []).filter((k): k is "body" | "face" | "hair" | "outfit" =>
      allowedPriority.has(k)
    );
    const priorityOrder =
      filteredPriority.length > 0
        ? filteredPriority
        : (["outfit", "hair", "face", "body"] as Array<"body" | "face" | "hair" | "outfit">);

    return {
      priorityOrder,
      ignore: compileRule(parsed.ignoreForCharacter),
      buckets: {
        body: compileRule(parsed.buckets?.body),
        face: compileRule(parsed.buckets?.face),
        hair: compileRule(parsed.buckets?.hair),
        outfit: compileRule(parsed.buckets?.outfit)
      }
    };
  }

  private classifyTags(items: CharacterTagBucketItem[]): {
    body: CharacterTagBucketItem[];
    face: CharacterTagBucketItem[];
    hair: CharacterTagBucketItem[];
    outfit: CharacterTagBucketItem[];
    other: CharacterTagBucketItem[];
  } {
    const cats = this.loadCategories();
    const body: CharacterTagBucketItem[] = [];
    const face: CharacterTagBucketItem[] = [];
    const hair: CharacterTagBucketItem[] = [];
    const outfit: CharacterTagBucketItem[] = [];
    const other: CharacterTagBucketItem[] = [];

    const bucketMap = { body, face, hair, outfit };

    for (const item of items) {
      const tag = item.tag.trim().toLowerCase().replace(/\s+/g, "_");
      if (!tag) continue;

      if (matchesRule(tag, cats.ignore)) {
        other.push({ ...item, tag });
        continue;
      }

      let matched = false;
      for (const bucketKey of cats.priorityOrder) {
        if (matchesRule(tag, cats.buckets[bucketKey])) {
          bucketMap[bucketKey].push({ ...item, tag });
          matched = true;
          break;
        }
      }

      if (!matched) {
        other.push({ ...item, tag });
      }
    }

    return { body, face, hair, outfit, other };
  }

  private async fetchBooruTags(
    baseHost: "danbooru.donmai.us" | "safebooru.donmai.us",
    normalizedPattern: string,
    limit: number
  ): Promise<{ ok: boolean; status?: number; error?: string; results: CharacterSearchResult[] }> {
    const url =
      `https://${baseHost}/tags.json?search[name_matches]=*${encodeURIComponent(normalizedPattern)}*` +
      `&search[category]=4&search[order]=count&limit=${Math.min(Math.max(limit, 1), 25)}`;
    try {
      const res = await this.guard.guardedFetch(url, {
        headers: this.getBooruHeaders(baseHost === "danbooru.donmai.us")
      });
      if (!res.ok) {
        return { ok: false, status: res.status, error: `HTTP ${res.status}`, results: [] };
      }
      const data = (await res.json()) as Array<{ name?: string; post_count?: number }>;
      if (!Array.isArray(data)) {
        return { ok: true, status: res.status, results: [] };
      }
      const provider: CharacterLookupProvider =
        baseHost === "danbooru.donmai.us" ? "danbooru" : "safebooru";
      const results: CharacterSearchResult[] = data
        .filter((item) => typeof item?.name === "string" && item.name.trim().length > 0)
        .map((item) => {
          const tag = String(item.name).trim().toLowerCase();
          const meta = formatCharacterDisplayName(tag);
          return {
            tag,
            displayName: meta.displayName,
            copyright: meta.copyright,
            count: Number(item.post_count ?? 0),
            source: "online",
            provider
          };
        });
      return { ok: true, status: res.status, results };
    } catch (err: any) {
      return { ok: false, error: err?.message ?? String(err), results: [] };
    }
  }

  private async fetchWikipediaSummary(
    titleQuery: string,
    lang: "en" | "pt" = "en"
  ): Promise<{ title: string; extract: string } | null> {
    const clean = titleQuery.trim().replace(/_/g, " ");
    if (!clean) return null;

    const wikiTitle = clean
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join("_");

    try {
      const directUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle)}`;
      const res = await this.guard.guardedFetch(directUrl, { headers: DEFAULT_HEADERS });
      if (res.ok) {
        const json = (await res.json()) as { title?: string; extract?: string; type?: string };
        if (json?.type !== "disambiguation" && typeof json?.extract === "string" && json.extract.trim()) {
          return {
            title: json.title || clean,
            extract: json.extract.trim().slice(0, 520)
          };
        }
      }
    } catch {
      // Segue para opensearch
    }

    try {
      const openUrl =
        `https://${lang}.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(clean)}` +
        `&limit=5&format=json`;
      const openRes = await this.guard.guardedFetch(openUrl, { headers: DEFAULT_HEADERS });
      if (openRes.ok) {
        const arr = (await openRes.json()) as [string, string[], string[], string[]];
        const titles = Array.isArray(arr?.[1]) ? arr[1] : [];
        for (const candidate of titles.slice(0, 3)) {
          const candUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
            candidate.replace(/\s+/g, "_")
          )}`;
          const candRes = await this.guard.guardedFetch(candUrl, { headers: DEFAULT_HEADERS }).catch(() => null);
          if (candRes && candRes.ok) {
            const json = (await candRes.json()) as { title?: string; extract?: string; type?: string };
            if (json?.type !== "disambiguation" && typeof json?.extract === "string" && json.extract.trim()) {
              return {
                title: json.title || candidate,
                extract: json.extract.trim().slice(0, 520)
              };
            }
          }
        }
      }
    } catch {
      // Ignora erro da Wikipedia
    }

    return null;
  }

  private async searchWikipediaCandidates(spaceQuery: string): Promise<CharacterSearchResult[]> {
    const results: CharacterSearchResult[] = [];
    for (const lang of ["en", "pt"] as const) {
      try {
        const url =
          `https://${lang}.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(spaceQuery)}` +
          `&limit=5&format=json`;
        const res = await this.guard.guardedFetch(url, { headers: DEFAULT_HEADERS });
        if (!res.ok) continue;
        const arr = (await res.json()) as [string, string[], string[], string[]];
        const titles = Array.isArray(arr?.[1]) ? arr[1] : [];
        const descs = Array.isArray(arr?.[2]) ? arr[2] : [];
        for (let i = 0; i < titles.length; i++) {
          const title = titles[i]?.trim();
          if (!title) continue;
          const tag = title.toLowerCase().replace(/\s+/g, "_");
          if (results.some((r) => r.tag === tag)) continue;
          results.push({
            tag,
            displayName: title,
            count: 0,
            source: "online",
            provider: "wikipedia",
            summary: descs[i] || undefined
          });
        }
        if (results.length > 0) break;
      } catch {
        // Continua para o próximo idioma
      }
    }
    return results;
  }

  private async searchJikanCandidates(spaceQuery: string): Promise<CharacterSearchResult[]> {
    try {
      const url = `https://api.jikan.moe/v4/characters?q=${encodeURIComponent(spaceQuery)}&limit=5`;
      const res = await this.guard.guardedFetch(url, { headers: DEFAULT_HEADERS });
      if (!res.ok) return [];
      const json = (await res.json()) as {
        data?: Array<{ name?: string; favorites?: number; about?: string }>;
      };
      if (!Array.isArray(json?.data)) return [];
      return json.data
        .filter((item) => typeof item?.name === "string" && item.name.trim().length > 0)
        .map((item) => {
          const name = String(item.name).trim();
          return {
            tag: name.toLowerCase().replace(/\s+/g, "_"),
            displayName: name,
            count: Number(item.favorites ?? 0),
            source: "online",
            provider: "jikan",
            summary: typeof item.about === "string" ? item.about.trim().slice(0, 260) : undefined
          };
        });
    } catch {
      return [];
    }
  }

  public async searchCharacters(
    query: string,
    mode: CharacterLookupMode,
    limit = 20
  ): Promise<CharacterSearchResponse> {
    const q = query.trim();

    if (mode === "offline") {
      const hits = this.tagEngine.search(q, 4, limit);
      const results: CharacterSearchResult[] = hits.map((entry) => {
        const meta = formatCharacterDisplayName(entry.tag);
        return {
          tag: entry.tag,
          displayName: meta.displayName,
          copyright: meta.copyright,
          count: entry.count,
          source: "offline",
          provider: "offline",
          alias: entry.alias || undefined
        };
      });
      return { results, provider: "offline" };
    }

    // Modo Online Pull-Only (sempre passa pelo NetworkGuard)
    if (this.guard.isOfflineMode()) {
      return {
        results: [],
        sourceNotice:
          "Modo Offline Total (Air-Gap) está ativado. Desative o Air-Gap na barra superior ou no Firewall para pesquisar online."
      };
    }

    if (!q) return { results: [] };

    const normalizedBooru = q.toLowerCase().replace(/\s+/g, "_");
    const spaceQuery = q.replace(/_/g, " ").replace(/\s+/g, " ").trim();

    // 1. Tenta Danbooru
    const danbooruAttempt = await this.fetchBooruTags("danbooru.donmai.us", normalizedBooru, limit);
    if (danbooruAttempt.ok) {
      return {
        results: danbooruAttempt.results,
        provider: "danbooru"
      };
    }

    // 2. Fallback: Safebooru (quando Danbooru retornar 403/429/erro)
    const safebooruAttempt = await this.fetchBooruTags("safebooru.donmai.us", normalizedBooru, limit);
    if (safebooruAttempt.ok) {
      return {
        results: safebooruAttempt.results,
        provider: "safebooru",
        sourceNotice: `Danbooru indisponível (${danbooruAttempt.error ?? "bloqueio"}). Resultados carregados automaticamente via Safebooru.`
      };
    }

    // 3. Fallback em cascata final: CSV Offline local + Wikipedia (+ Jikan opcional) sem quebrar a tela
    const offlineHits = this.tagEngine.search(q, 4, limit);
    const combined: CharacterSearchResult[] = offlineHits.map((entry) => {
      const meta = formatCharacterDisplayName(entry.tag);
      return {
        tag: entry.tag,
        displayName: meta.displayName,
        copyright: meta.copyright,
        count: entry.count,
        source: "offline",
        provider: "offline_wiki",
        alias: entry.alias || undefined
      };
    });

    const [wikiHits, wikiTop, jikanHits] = await Promise.all([
      this.searchWikipediaCandidates(spaceQuery),
      this.fetchWikipediaSummary(spaceQuery, "en"),
      this.searchJikanCandidates(spaceQuery)
    ]);

    const seenTags = new Set(combined.map((r) => r.tag));

    if (wikiTop && combined.length > 0 && !combined[0].summary) {
      combined[0].summary = wikiTop.extract;
    }

    for (const item of [...jikanHits, ...wikiHits]) {
      if (!seenTags.has(item.tag)) {
        seenTags.add(item.tag);
        combined.push(item);
      }
    }

    const reasonParts = [
      `Danbooru (${danbooruAttempt.error ?? "erro"})`,
      `Safebooru (${safebooruAttempt.error ?? "erro"})`
    ].join(" e ");

    return {
      results: combined.slice(0, Math.max(limit, 15)),
      provider: "offline_wiki",
      sourceNotice: `${reasonParts} não responderam. Exibindo resultados do CSV Offline local combinados com Wikipedia/Jikan (sem interrupção).`
    };
  }

  private async fetchBooruPostsAndWiki(
    baseHost: "danbooru.donmai.us" | "safebooru.donmai.us",
    normalizedTag: string
  ): Promise<{
    ok: boolean;
    error?: string;
    posts: Array<{ tag_string_general?: string; tag_string_copyright?: string }>;
    wikiText: string;
  }> {
    const headers = this.getBooruHeaders(baseHost === "danbooru.donmai.us");
    const postsUrl = `https://${baseHost}/posts.json?tags=${encodeURIComponent(normalizedTag)}&limit=20`;
    const wikiUrl = `https://${baseHost}/wiki_pages.json?search[title]=${encodeURIComponent(normalizedTag)}`;

    const [postsRes, wikiRes] = await Promise.all([
      this.guard.guardedFetch(postsUrl, { headers }).catch((err: any) => ({
        ok: false,
        status: 0,
        _err: err?.message ?? String(err)
      })),
      this.guard.guardedFetch(wikiUrl, { headers }).catch(() => null)
    ]);

    let wikiText = "";
    if (wikiRes && wikiRes.ok) {
      try {
        const wikiArr = (await wikiRes.json()) as Array<{ body?: string }>;
        wikiText = parseDTextSummary(Array.isArray(wikiArr) ? wikiArr[0]?.body : undefined);
      } catch {
        // Ignora erro de parse da wiki
      }
    }

    if (!postsRes || !postsRes.ok) {
      const status = (postsRes as any)?.status;
      const errMsg = status ? `HTTP ${status}` : (postsRes as any)?._err || "falha de conexão";
      return { ok: false, error: errMsg, posts: [], wikiText };
    }

    try {
      const posts = (await (postsRes as Response).json()) as Array<{
        tag_string_general?: string;
        tag_string_copyright?: string;
      }>;
      return {
        ok: Array.isArray(posts),
        posts: Array.isArray(posts) ? posts : [],
        wikiText
      };
    } catch (err: any) {
      return { ok: false, error: err?.message ?? String(err), posts: [], wikiText };
    }
  }

  public async getCharacterDetails(
    charTag: string,
    mode: CharacterLookupMode,
    includeWiki = true
  ): Promise<CharacterLookupDetails> {
    const normalizedTag = charTag.trim().toLowerCase().replace(/\s+/g, "_");
    const meta = formatCharacterDisplayName(normalizedTag);

    const buildOfflineDetails = (
      extraWikiSummary?: string,
      sourceNotice?: string,
      provider: CharacterLookupProvider = "offline"
    ): CharacterLookupDetails => {
      const related = this.tagEngine.getRelated(normalizedTag, 60);
      let copyright = meta.copyright;
      const generalTags: CharacterTagBucketItem[] = [];

      for (const rel of related) {
        if (rel.category === 3 && !copyright) {
          copyright = formatCharacterDisplayName(rel.tag).displayName;
        }
        if (rel.category === 0) {
          generalTags.push({
            tag: rel.tag,
            percent: rel.percent,
            count: rel.coCount
          });
        }
      }

      // Se o índice local não tiver co-ocorrências para o personagem, extrai traços do texto da Wikipedia/Wiki
      if (generalTags.length === 0 && extraWikiSummary) {
        generalTags.push(...extractTraitTagsFromText(extraWikiSummary));
      }

      const classified = this.classifyTags(generalTags);
      return {
        characterTag: normalizedTag,
        displayName: meta.displayName,
        copyright,
        source: mode,
        provider,
        sourceNotice,
        wikiSummary: extraWikiSummary || undefined,
        ...classified,
        naturalSummary: buildNaturalSummary(
          meta.displayName,
          classified.body,
          classified.face,
          classified.hair,
          classified.outfit,
          extraWikiSummary
        )
      };
    };

    if (mode === "offline") {
      return buildOfflineDetails(undefined, undefined, "offline");
    }

    if (this.guard.isOfflineMode()) {
      return buildOfflineDetails(
        undefined,
        "Modo Offline Total (Air-Gap) está ativo — exibindo dados do índice local de co-ocorrência.",
        "offline"
      );
    }

    // Busca Wikipedia em paralelo se includeWiki estiver ativo (ou como reserva para fallback)
    const baseTitle = normalizedTag.replace(/_\([^)]+\)$/, "").replace(/_/g, " ");
    const wikiPromise = includeWiki
      ? this.fetchWikipediaSummary(baseTitle, "en").then(async (enRes) => {
          if (enRes) return enRes;
          return this.fetchWikipediaSummary(baseTitle, "pt");
        })
      : Promise.resolve(null);

    // 1. Tenta Danbooru posts + wiki
    const danbooru = await this.fetchBooruPostsAndWiki("danbooru.donmai.us", normalizedTag);
    let chosenPosts = danbooru.posts;
    let booruWikiText = danbooru.wikiText;
    let usedProvider: CharacterLookupProvider = "danbooru";
    let sourceNotice: string | undefined;

    // 2. Se Danbooru falhou (ex.: 403/429), tenta Safebooru
    if (!danbooru.ok) {
      const safebooru = await this.fetchBooruPostsAndWiki("safebooru.donmai.us", normalizedTag);
      if (!booruWikiText && safebooru.wikiText) booruWikiText = safebooru.wikiText;

      if (safebooru.ok && safebooru.posts.length > 0) {
        chosenPosts = safebooru.posts;
        usedProvider = "safebooru";
        sourceNotice = `Danbooru /posts.json indisponível (${danbooru.error ?? "403"}). Detalhes obtidos via Safebooru.`;
      } else {
        // 3. Ambos /posts.json falharam -> usa índice local de co-ocorrência + Wikipedia/Wiki sem erro fatal
        const wp = (await wikiPromise) ?? (await this.fetchWikipediaSummary(baseTitle, "en"));
        const combinedWiki = wp?.extract || booruWikiText || undefined;
        const fallbackNotice =
          `Danbooru (${danbooru.error ?? "403"}) e Safebooru (${safebooru.error ?? "sem posts"}) indisponíveis. ` +
          `Campos preenchidos via índice local de co-ocorrência + resumo da Wikipedia/Wiki.`;
        return buildOfflineDetails(combinedWiki, fallbackNotice, "offline_wiki");
      }
    }

    const totalPosts = chosenPosts.length;
    const generalFreq = new Map<string, number>();
    const copyrightFreq = new Map<string, number>();

    for (const post of chosenPosts) {
      const genStr = typeof post?.tag_string_general === "string" ? post.tag_string_general : "";
      const seenInPost = new Set<string>();
      for (const t of genStr.split(/\s+/)) {
        const clean = t.trim().toLowerCase();
        if (clean && !seenInPost.has(clean)) {
          seenInPost.add(clean);
          generalFreq.set(clean, (generalFreq.get(clean) ?? 0) + 1);
        }
      }
      const copyStr = typeof post?.tag_string_copyright === "string" ? post.tag_string_copyright : "";
      for (const c of copyStr.split(/\s+/)) {
        const clean = c.trim().toLowerCase();
        if (clean) {
          copyrightFreq.set(clean, (copyrightFreq.get(clean) ?? 0) + 1);
        }
      }
    }

    const wp = await wikiPromise;
    const wikiSummary = wp?.extract || booruWikiText || undefined;

    // Se o Booru retornou 0 posts para esta tag (ex.: veio da Wikipedia), complementa com local + Wiki
    if (totalPosts === 0) {
      return buildOfflineDetails(
        wikiSummary,
        sourceNotice ??
          "Nenhum post encontrado para essa tag no Booru. Campos preenchidos com índice local + Wikipedia.",
        "offline_wiki"
      );
    }

    let copyright = meta.copyright;
    if (!copyright && copyrightFreq.size > 0) {
      const topCopy = [...copyrightFreq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      if (topCopy) copyright = formatCharacterDisplayName(topCopy).displayName;
    }

    const rankedGeneral: CharacterTagBucketItem[] = [...generalFreq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 65)
      .map(([tag, freq]) => ({
        tag,
        count: freq,
        percent: totalPosts > 0 ? Number(Math.min(100, (freq / totalPosts) * 100).toFixed(1)) : 0
      }));

    const classified = this.classifyTags(rankedGeneral);

    return {
      characterTag: normalizedTag,
      displayName: meta.displayName,
      copyright,
      source: "online",
      provider: usedProvider,
      sourceNotice,
      wikiSummary,
      ...classified,
      naturalSummary: buildNaturalSummary(
        meta.displayName,
        classified.body,
        classified.face,
        classified.hair,
        classified.outfit,
        wikiSummary
      )
    };
  }
}
