import {
  ModelFamily,
  OnlineTranslateRequest,
  OnlineTranslateResult,
  OnlineTranslatorProvider
} from "../shared/types";

const DEFAULT_TIMEOUT_MS = 8000;
const CLEAN_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const LINGVA_INSTANCES = [
  "https://lingva.ml",
  "https://translate.plausibility.cloud",
  "https://lingva.lunar.icu"
];

interface ProtectedText {
  masked: string;
  tokens: Array<{ key: string; original: string }>;
}

/**
 * Protege tokens especiais de sintaxe de prompt (LoRAs, @artistas, pesos :1.2, tags score_/source_/rating_)
 * usando marcadores alfanuméricos neutros que tradutores online não traduzem nem corrompem.
 */
export function protectPromptSyntax(input: string): ProtectedText {
  const tokens: Array<{ key: string; original: string }> = [];
  const stash = (match: string): string => {
    const key = `XPRM${tokens.length}X`;
    tokens.push({ key, original: match });
    return key;
  };

  let masked = input;
  // 1. Tags <lora:...> e similares
  masked = masked.replace(/<lora:[^>]+>/gi, stash);
  // 2. Tags de artista @nome_artista
  masked = masked.replace(/(^|[\s,(])(@[a-zA-Z0-9_.-]+)/g, (_m, lead: string, tok: string) => {
    return `${lead}${stash(tok)}`;
  });
  // 3. Tags de score/source/rating (Pony / Illustrious / NoobAI)
  masked = masked.replace(/\b(?:score_[0-9](?:_up)?|source_[a-z0-9_]+|rating_[a-z0-9_]+)\b/gi, stash);
  // 4. Pesos numéricos de ênfase :1.2, :0.85 etc.
  masked = masked.replace(/:\s*\d+(?:\.\d+)?(?=[)\s,]|$)/g, stash);

  return { masked, tokens };
}

export function restorePromptSyntax(translated: string, tokens: Array<{ key: string; original: string }>): string {
  let out = translated;
  for (const { key, original } of tokens) {
    out = out.replace(new RegExp(key, "gi"), original);
  }
  // Remove espaço acidental antes de peso restaurado (ex.: "eyes :1.2)" -> "eyes:1.2)")
  out = out.replace(/\s+(:\s*\d+(?:\.\d+)?)/g, "$1");
  return out;
}

function formatForTargetFamily(text: string, targetFamily?: ModelFamily): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return clean;
  // Famílias tag-based: normaliza vírgulas e minúsculas mantendo tokens protegidos intactos
  if (
    targetFamily === "illustrious" ||
    targetFamily === "pony" ||
    targetFamily === "noobai"
  ) {
    return clean
      .split(",")
      .map((part) => {
        const p = part.trim();
        if (!p) return "";
        if (p.startsWith("<lora:") || p.startsWith("@")) return p;
        return p.toLowerCase();
      })
      .filter(Boolean)
      .join(", ");
  }
  // Para Z-Image, Qwen Edit, Anima e SDXL geral: preserva frase natural fluida em inglês
  return clean;
}

async function fetchWithTimeout(url: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await globalThis.fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: {
        "User-Agent": CLEAN_USER_AGENT,
        Accept: "application/json, text/plain, */*"
      }
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function translateGoogleFree(
  text: string,
  source = "pt",
  target = "en"
): Promise<string> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
    source
  )}&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(text)}`;

  const res = await fetchWithTimeout(url);
  if (res.status === 429) {
    throw new Error("HTTP 429 (limite temporário do Google Translate)");
  }
  if (!res.ok) {
    throw new Error(`Google Free respondeu HTTP ${res.status}`);
  }
  const data = (await res.json()) as any;
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error("Resposta inesperada do Google Free");
  }
  const joined = data[0]
    .map((seg: unknown) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
    .join("")
    .trim();

  if (!joined) {
    throw new Error("Google Free retornou tradução vazia");
  }
  return joined;
}

export async function translateLingvaFree(
  text: string,
  source = "pt",
  target = "en"
): Promise<string> {
  const encodedText = encodeURIComponent(text);
  const errors: string[] = [];

  for (const base of LINGVA_INSTANCES) {
    const url = `${base}/api/v1/${encodeURIComponent(source)}/${encodeURIComponent(target)}/${encodedText}`;
    try {
      const res = await fetchWithTimeout(url);
      if (!res.ok) {
        errors.push(`${base}: HTTP ${res.status}`);
        continue;
      }
      const data = (await res.json()) as any;
      const translation = typeof data?.translation === "string" ? data.translation.trim() : "";
      if (translation) {
        return translation;
      }
      errors.push(`${base}: resposta vazia`);
    } catch (err: any) {
      errors.push(`${base}: ${err?.name === "AbortError" ? "timeout" : err?.message ?? String(err)}`);
    }
  }

  throw new Error(`Lingva Free indisponível (${errors.join(" | ")})`);
}

export async function translateMyMemoryFree(
  text: string,
  source = "pt",
  target = "en",
  email?: string
): Promise<string> {
  let url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
    text
  )}&langpair=${encodeURIComponent(source)}|${encodeURIComponent(target)}`;
  const cleanEmail = (email ?? "").trim();
  if (cleanEmail) {
    url += `&de=${encodeURIComponent(cleanEmail)}`;
  }

  const res = await fetchWithTimeout(url);
  if (!res.ok) {
    throw new Error(`MyMemory Free respondeu HTTP ${res.status}`);
  }
  const data = (await res.json()) as any;
  const status = Number(data?.responseStatus ?? 0);
  const translated = String(data?.responseData?.translatedText ?? "").trim();

  if (status !== 200) {
    throw new Error(
      `MyMemory Free status ${status}: ${String(data?.responseDetails ?? "erro de cota/servidor")}`
    );
  }
  if (
    !translated ||
    /MYMEMORY WARNING|QUERY LENGTH LIMIT|PLEASE SELECT TWO DISTINCT LANGUAGES/i.test(translated)
  ) {
    throw new Error(`MyMemory Free retornou aviso de cota/limite: ${translated.slice(0, 100)}`);
  }

  return translated;
}

export interface TranslateOrchestratorOptions {
  defaultProvider?: OnlineTranslatorProvider;
  myMemoryEmail?: string;
  offlineTranslate?: (text: string, targetFamily?: ModelFamily) => string;
  lmStudioTranslate?: (
    text: string,
    targetFamily?: ModelFamily
  ) => Promise<{ text: string; modelName?: string } | null>;
}

export async function translateTextOnline(
  req: OnlineTranslateRequest,
  options: TranslateOrchestratorOptions = {}
): Promise<OnlineTranslateResult> {
  const startedAt = Date.now();
  const rawText = (req.text ?? "").trim();
  if (!rawText) {
    return {
      ok: false,
      translatedText: "",
      providerUsed: "none",
      elapsedMs: 0,
      fallbackTriggered: false,
      error: "Digite um texto antes de traduzir."
    };
  }

  const sourceLang = (req.sourceLang || "pt").trim();
  const targetLang = (req.targetLang || "en").trim();
  const provider: OnlineTranslatorProvider =
    req.provider || options.defaultProvider || "auto_free";
  const preserveSyntax = req.preservePromptSyntax !== false;

  const { masked, tokens } = preserveSyntax
    ? protectPromptSyntax(rawText)
    : { masked: rawText, tokens: [] };

  const finalize = (rawOut: string): string => {
    const restored = preserveSyntax ? restorePromptSyntax(rawOut, tokens) : rawOut;
    return formatForTargetFamily(restored, req.targetFamily);
  };

  // 1. Modo Dicionário Offline explícito
  if (provider === "offline_dict") {
    const offlineText = options.offlineTranslate
      ? options.offlineTranslate(rawText, req.targetFamily)
      : rawText;
    return {
      ok: true,
      translatedText: offlineText,
      providerUsed: "Dicionário Offline",
      elapsedMs: Date.now() - startedAt,
      fallbackTriggered: false
    };
  }

  // 2. Modo LM Studio explícito
  if (provider === "lm_studio") {
    if (options.lmStudioTranslate) {
      try {
        const llmRes = await options.lmStudioTranslate(rawText, req.targetFamily);
        if (llmRes && llmRes.text.trim()) {
          return {
            ok: true,
            translatedText: llmRes.text.trim(),
            providerUsed: llmRes.modelName ? `LM Studio (${llmRes.modelName})` : "LM Studio",
            elapsedMs: Date.now() - startedAt,
            fallbackTriggered: false
          };
        }
      } catch {
        // cai para fallback abaixo
      }
    }
    const offlineText = options.offlineTranslate
      ? options.offlineTranslate(rawText, req.targetFamily)
      : rawText;
    return {
      ok: true,
      translatedText: offlineText,
      providerUsed: "Dicionário Offline",
      elapsedMs: Date.now() - startedAt,
      fallbackTriggered: true,
      warning: "LM Studio offline ou indisponível — usado Dicionário Offline como fallback."
    };
  }

  // 3. Ordem de tentativas para provedores online gratuitos
  const chain: Array<{
    id: "google_free" | "lingva_free" | "mymemory_free";
    label: string;
    run: () => Promise<string>;
  }> = [];

  if (provider === "auto_free") {
    chain.push(
      {
        id: "google_free",
        label: "Google Free",
        run: () => translateGoogleFree(masked, sourceLang, targetLang)
      },
      {
        id: "lingva_free",
        label: "Lingva Free",
        run: () => translateLingvaFree(masked, sourceLang, targetLang)
      },
      {
        id: "mymemory_free",
        label: "MyMemory Free",
        run: () => translateMyMemoryFree(masked, sourceLang, targetLang, options.myMemoryEmail)
      }
    );
  } else if (provider === "google_free") {
    chain.push({
      id: "google_free",
      label: "Google Free",
      run: () => translateGoogleFree(masked, sourceLang, targetLang)
    });
  } else if (provider === "lingva_free") {
    chain.push({
      id: "lingva_free",
      label: "Lingva Free",
      run: () => translateLingvaFree(masked, sourceLang, targetLang)
    });
  } else if (provider === "mymemory_free") {
    chain.push({
      id: "mymemory_free",
      label: "MyMemory Free",
      run: () => translateMyMemoryFree(masked, sourceLang, targetLang, options.myMemoryEmail)
    });
  }

  const failures: string[] = [];
  for (let i = 0; i < chain.length; i++) {
    const step = chain[i];
    try {
      const translated = await step.run();
      const fallbackTriggered = i > 0;
      return {
        ok: true,
        translatedText: finalize(translated),
        providerUsed: step.label,
        elapsedMs: Date.now() - startedAt,
        fallbackTriggered,
        ...(fallbackTriggered
          ? { warning: `Fallback automático para ${step.label} (${failures[0]}).` }
          : {})
      };
    } catch (err: any) {
      failures.push(`${step.label}: ${err?.name === "AbortError" ? "timeout (8s)" : err?.message ?? String(err)}`);
    }
  }

  // 4. Fallback seguro para dicionário offline se PC estiver sem internet ou provedor falhar
  if (options.offlineTranslate) {
    const offlineText = options.offlineTranslate(rawText, req.targetFamily);
    return {
      ok: true,
      translatedText: offlineText,
      providerUsed: "Dicionário Offline",
      elapsedMs: Date.now() - startedAt,
      fallbackTriggered: true,
      warning: `Tradutores online indisponíveis (${failures[0] || "sem conexão"}). Aplicado Dicionário Offline.`
    };
  }

  return {
    ok: false,
    translatedText: rawText,
    providerUsed: "none",
    elapsedMs: Date.now() - startedAt,
    fallbackTriggered: true,
    error: `Falha na tradução online: ${failures.join(" | ")}`
  };
}
