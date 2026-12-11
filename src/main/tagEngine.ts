import * as fs from "fs";
import * as path from "path";
import * as readline from "readline";
import { RelatedTagEntry, TagEngineStatus, TagEntry } from "../shared/types";

export const DEFAULT_AUTOCOMPLETE_DATA_DIR = "";

const INDEX_VERSION = 1;
const DEFAULT_TOP_K = 30;
const CHARACTER_TOP_K = 60;

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

export function normalizeTagKey(raw: string): string {
  let s = raw.trim();
  if (!s) return "";
  // Remove envoltórios de peso tipo (blue eyes:1.2), [tag], ((tag))
  while ((s.startsWith("(") && s.endsWith(")")) || (s.startsWith("[") && s.endsWith("]"))) {
    s = s.slice(1, -1).trim();
  }
  const weightMatch = s.match(/^(.+?):\s*-?\d+(?:\.\d+)?$/);
  if (weightMatch) {
    s = weightMatch[1].trim();
  }
  // Remove barras de escape comuns em prompts Danbooru: \( -> (
  s = s.replace(/\\([()])/g, "$1");
  return s.toLowerCase().replace(/\s+/g, "_");
}

interface InternalTagRecord {
  tag: string;
  category: number;
  count: number;
  alias: string;
  aliasLower: string;
}

export class TagEngine {
  private readonly dictionaryDir: string;
  private readonly cacheDir: string;
  private readonly tagsCsvPath: string;
  private readonly coCsvPath: string;
  private readonly indexPath: string;

  private tags: InternalTagRecord[] = [];
  private tagToId: Map<string, number> = new Map();
  private sortedByCountIds: Int32Array = new Int32Array(0);

  // Índice CSR compacto em RAM (sem objetos JS por par)
  private coOffsets: Int32Array = new Int32Array(0);
  private coPairs: Int32Array = new Int32Array(0);
  private indexedTagCount = 0;
  private indexReady = false;

  private indexing = false;
  private indexingProgress = 0;
  private indexingMessage = "";
  private lastError: string | undefined;
  private buildPromise: Promise<void> | null = null;
  private onProgressCb?: (status: TagEngineStatus) => void;

  constructor(runtimeDir: string, onProgress?: (status: TagEngineStatus) => void) {
    this.dictionaryDir = path.join(runtimeDir, "data", "dictionary");
    this.cacheDir = path.join(runtimeDir, "data", "cache");
    this.tagsCsvPath = path.join(this.dictionaryDir, "danbooru_tags.csv");
    this.coCsvPath = path.join(this.dictionaryDir, "danbooru_tags_cooccurrence.csv");
    this.indexPath = path.join(this.cacheDir, "cooccurrence_index.json");
    this.onProgressCb = onProgress;
  }

  private emitProgress(): void {
    if (this.onProgressCb) {
      this.onProgressCb(this.getStatus());
    }
  }

  public getStatus(): TagEngineStatus {
    return {
      tagsCsvExists: fs.existsSync(this.tagsCsvPath),
      cooccurrenceCsvExists: fs.existsSync(this.coCsvPath),
      indexReady: this.indexReady,
      indexing: this.indexing,
      indexingProgress: this.indexingProgress,
      indexingMessage: this.indexingMessage,
      totalTags: this.tags.length,
      indexedTagCount: this.indexedTagCount,
      defaultSourceDir: DEFAULT_AUTOCOMPLETE_DATA_DIR,
      error: this.lastError
    };
  }

  public async initialize(): Promise<void> {
    this.lastError = undefined;
    if (!fs.existsSync(this.tagsCsvPath)) {
      this.tags = [];
      this.tagToId.clear();
      this.sortedByCountIds = new Int32Array(0);
      this.coOffsets = new Int32Array(0);
      this.coPairs = new Int32Array(0);
      this.indexReady = false;
      this.indexedTagCount = 0;
      return;
    }

    await this.loadTagsCsv();

    // Tenta carregar índice compacto do disco primeiro
    const loadedCache = await this.tryLoadIndexCache();
    if (loadedCache) {
      return;
    }

    // Se o CSV de co-ocorrência existir, constrói o índice compacto em streaming em segundo plano
    if (fs.existsSync(this.coCsvPath)) {
      void this.ensureIndexBuilt();
    }
  }

  private async loadTagsCsv(): Promise<void> {
    const records: InternalTagRecord[] = [];
    const map = new Map<string, number>();

    const stream = fs.createReadStream(this.tagsCsvPath, { encoding: "utf8", highWaterMark: 128 * 1024 });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

    let lineNum = 0;
    for await (const rawLine of rl) {
      lineNum++;
      const line = lineNum === 1 ? rawLine.replace(/^\uFEFF/, "").trim() : rawLine.trim();
      if (!line) continue;

      const cols = parseCsvLine(line);
      if (cols.length < 3) continue;

      const tag = cols[0].trim().toLowerCase();
      if (!tag) continue;

      const catNum = Number(cols[1].trim());
      const countNum = Number(cols[2].trim());
      if (lineNum === 1 && (Number.isNaN(catNum) || Number.isNaN(countNum))) {
        // Cabeçalho CSV (tag,category,count,alias)
        continue;
      }

      if (map.has(tag)) continue;

      const alias = (cols[3] ?? "").trim();
      const id = records.length;
      map.set(tag, id);
      records.push({
        tag,
        category: Number.isFinite(catNum) ? catNum : 0,
        count: Number.isFinite(countNum) ? countNum : 0,
        alias,
        aliasLower: alias.toLowerCase()
      });
    }

    // Pré-ordena IDs por contagem decrescente para buscas rápidas
    const ids = Array.from({ length: records.length }, (_, i) => i);
    ids.sort((a, b) => records[b].count - records[a].count);

    this.tags = records;
    this.tagToId = map;
    this.sortedByCountIds = Int32Array.from(ids);
  }

  private async tryLoadIndexCache(): Promise<boolean> {
    if (!fs.existsSync(this.indexPath) || this.tags.length === 0) return false;

    try {
      const tagsStat = fs.statSync(this.tagsCsvPath);
      const coExists = fs.existsSync(this.coCsvPath);
      const coStat = coExists ? fs.statSync(this.coCsvPath) : null;

      const tempEntries: Array<Int32Array | null> = new Array(this.tags.length).fill(null);
      let version = 0;
      let cachedTagCount = -1;
      let cachedSourceSize = -1;
      let cachedSourceMtime = -1;
      let cachedTagsMtime = -1;
      let inEntries = false;
      let totalInts = 0;
      let nonEmptyTags = 0;

      const stream = fs.createReadStream(this.indexPath, { encoding: "utf8", highWaterMark: 256 * 1024 });
      const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

      for await (const rawLine of rl) {
        const line = rawLine.trim();
        if (!line) continue;

        if (!inEntries) {
          if (line.startsWith('"version"')) {
            const m = line.match(/:\s*(\d+)/);
            if (m) version = Number(m[1]);
          } else if (line.startsWith('"tagCount"')) {
            const m = line.match(/:\s*(\d+)/);
            if (m) cachedTagCount = Number(m[1]);
          } else if (line.startsWith('"sourceSize"')) {
            const m = line.match(/:\s*(\d+)/);
            if (m) cachedSourceSize = Number(m[1]);
          } else if (line.startsWith('"sourceMtimeMs"')) {
            const m = line.match(/:\s*(\d+)/);
            if (m) cachedSourceMtime = Number(m[1]);
          } else if (line.startsWith('"tagsMtimeMs"')) {
            const m = line.match(/:\s*(\d+)/);
            if (m) cachedTagsMtime = Number(m[1]);
          } else if (line.startsWith('"entries"')) {
            // Valida metadados antes de carregar as entradas
            if (version !== INDEX_VERSION || cachedTagCount !== this.tags.length) {
              rl.close();
              stream.destroy();
              return false;
            }
            if (Math.abs(cachedTagsMtime - Math.floor(tagsStat.mtimeMs)) > 2000) {
              rl.close();
              stream.destroy();
              return false;
            }
            if (
              coStat &&
              (cachedSourceSize !== coStat.size || Math.abs(cachedSourceMtime - Math.floor(coStat.mtimeMs)) > 2000)
            ) {
              rl.close();
              stream.destroy();
              return false;
            }
            inEntries = true;
          }
          continue;
        }

        if (line === "}" || line === "},") {
          break;
        }

        // Linha no formato: "123":[45,9800,12,4100],
        const colonIdx = line.indexOf(":");
        if (colonIdx <= 1) continue;
        const idStr = line.slice(0, colonIdx).replace(/"/g, "").trim();
        const tagId = Number(idStr);
        if (!Number.isInteger(tagId) || tagId < 0 || tagId >= this.tags.length) continue;

        const openBracket = line.indexOf("[", colonIdx);
        const closeBracket = line.lastIndexOf("]");
        if (openBracket < 0 || closeBracket <= openBracket) continue;

        const numsRaw = line.slice(openBracket + 1, closeBracket).trim();
        if (!numsRaw) continue;

        const parts = numsRaw.split(",");
        const arr = new Int32Array(parts.length);
        for (let i = 0; i < parts.length; i++) {
          arr[i] = Number(parts[i]) | 0;
        }
        tempEntries[tagId] = arr;
        totalInts += arr.length;
        nonEmptyTags++;
      }

      if (!inEntries || nonEmptyTags === 0) {
        return false;
      }

      // Compacta em CSR contíguo (zero overhead de objetos JS)
      const offsets = new Int32Array(this.tags.length + 1);
      const pairs = new Int32Array(totalInts);
      let cursor = 0;
      for (let id = 0; id < this.tags.length; id++) {
        offsets[id] = cursor;
        const entry = tempEntries[id];
        if (entry) {
          pairs.set(entry, cursor);
          cursor += entry.length;
          tempEntries[id] = null;
        }
      }
      offsets[this.tags.length] = cursor;

      this.coOffsets = offsets;
      this.coPairs = pairs;
      this.indexedTagCount = nonEmptyTags;
      this.indexReady = true;
      this.indexingProgress = 100;
      this.indexingMessage = `Índice pronto (${nonEmptyTags.toLocaleString("pt-BR")} tags indexadas)`;
      this.emitProgress();
      return true;
    } catch (err) {
      console.warn("[TagEngine] Falha ao ler cache de co-ocorrência, será reconstruído:", err);
      return false;
    }
  }

  public async ensureIndexBuilt(): Promise<void> {
    if (this.buildPromise) return this.buildPromise;
    this.buildPromise = this.buildCooccurrenceIndex().finally(() => {
      this.buildPromise = null;
    });
    return this.buildPromise;
  }

  private async buildCooccurrenceIndex(): Promise<void> {
    if (this.tags.length === 0) {
      if (fs.existsSync(this.tagsCsvPath)) {
        await this.loadTagsCsv();
      } else {
        return;
      }
    }
    if (!fs.existsSync(this.coCsvPath)) return;

    this.indexing = true;
    this.indexReady = false;
    this.indexingProgress = 0;
    this.indexingMessage = "Preparando índice compacto em streaming...";
    this.lastError = undefined;
    this.emitProgress();

    try {
      const n = this.tags.length;
      const tagsStat = fs.statSync(this.tagsCsvPath);
      const coStat = fs.statSync(this.coCsvPath);
      const totalBytes = Math.max(coStat.size, 1);

      // Aloca buffers planos em TypedArrays (Top 30 geral, Top 60 para personagens -> ~14-20 MB RAM)
      const slotOffsets = new Int32Array(n + 1);
      for (let i = 0; i < n; i++) {
        const cap = this.tags[i].category === 4 ? CHARACTER_TOP_K : DEFAULT_TOP_K;
        slotOffsets[i + 1] = slotOffsets[i] + cap;
      }
      const totalSlots = slotOffsets[n];
      const slotIds = new Int32Array(totalSlots);
      const slotCounts = new Int32Array(totalSlots);
      const slotLen = new Uint8Array(n);
      const slotMin = new Int32Array(n);

      const insertPair = (ownerId: number, partnerId: number, count: number) => {
        const base = slotOffsets[ownerId];
        const cap = slotOffsets[ownerId + 1] - base;
        const len = slotLen[ownerId];

        if (len === cap && count <= slotMin[ownerId]) {
          return;
        }

        // Verifica se já existe no top-K (evita duplicatas caso o CSV tenha A,B e B,A)
        for (let i = 0; i < len; i++) {
          if (slotIds[base + i] === partnerId) {
            if (count > slotCounts[base + i]) {
              slotCounts[base + i] = count;
              if (len === cap) {
                let minV = slotCounts[base];
                for (let j = 1; j < cap; j++) {
                  if (slotCounts[base + j] < minV) minV = slotCounts[base + j];
                }
                slotMin[ownerId] = minV;
              }
            }
            return;
          }
        }

        if (len < cap) {
          slotIds[base + len] = partnerId;
          slotCounts[base + len] = count;
          const newLen = len + 1;
          slotLen[ownerId] = newLen;
          if (newLen === cap) {
            let minV = slotCounts[base];
            for (let j = 1; j < cap; j++) {
              if (slotCounts[base + j] < minV) minV = slotCounts[base + j];
            }
            slotMin[ownerId] = minV;
          }
          return;
        }

        // Substitui o menor elemento atual
        let minIdx = 0;
        let minV = slotCounts[base];
        for (let j = 1; j < cap; j++) {
          const v = slotCounts[base + j];
          if (v < minV) {
            minV = v;
            minIdx = j;
          }
        }
        slotIds[base + minIdx] = partnerId;
        slotCounts[base + minIdx] = count;

        // Recalcula mínimo
        let nextMin = slotCounts[base];
        for (let j = 1; j < cap; j++) {
          const v = slotCounts[base + j];
          if (v < nextMin) nextMin = v;
        }
        slotMin[ownerId] = nextMin;
      };

      const stream = fs.createReadStream(this.coCsvPath, { encoding: "utf8", highWaterMark: 256 * 1024 });
      let bytesRead = 0;
      let lastReportTime = Date.now();
      let lastPct = -1;

      stream.on("data", (chunk: string | Buffer) => {
        bytesRead += typeof chunk === "string" ? Buffer.byteLength(chunk, "utf8") : chunk.length;
      });

      const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
      let lineNum = 0;

      for await (const rawLine of rl) {
        lineNum++;
        const line = lineNum === 1 ? rawLine.replace(/^\uFEFF/, "").trim() : rawLine.trim();
        if (!line) continue;

        const firstComma = line.indexOf(",");
        if (firstComma <= 0) continue;
        const secondComma = line.indexOf(",", firstComma + 1);
        if (secondComma <= firstComma + 1) continue;

        const tagA = line.slice(0, firstComma).trim().toLowerCase();
        const tagB = line.slice(firstComma + 1, secondComma).trim().toLowerCase();
        const countStr = line.slice(secondComma + 1).trim();
        const count = Number(countStr);

        if (lineNum === 1 && Number.isNaN(count)) {
          continue; // cabeçalho tag_a,tag_b,count
        }
        if (!Number.isFinite(count) || count <= 0) continue;

        const idA = this.tagToId.get(tagA);
        const idB = this.tagToId.get(tagB);
        if (idA === undefined || idB === undefined || idA === idB) continue;

        insertPair(idA, idB, count | 0);
        insertPair(idB, idA, count | 0);

        if ((lineNum & 65535) === 0) {
          const now = Date.now();
          const pct = Math.min(92, Math.floor((bytesRead / totalBytes) * 92));
          if (pct !== lastPct && now - lastReportTime >= 250) {
            lastPct = pct;
            lastReportTime = now;
            this.indexingProgress = pct;
            this.indexingMessage = `Indexando co-ocorrências em streaming (${pct}%)...`;
            this.emitProgress();
          }
        }
      }

      this.indexingProgress = 94;
      this.indexingMessage = "Ordenando e gravando índice compacto em disco...";
      this.emitProgress();

      // Ordena cada tag por contagem decrescente e calcula tamanho final do CSR
      let totalPairInts = 0;
      let nonEmptyTags = 0;
      const csrOffsets = new Int32Array(n + 1);

      for (let id = 0; id < n; id++) {
        csrOffsets[id] = totalPairInts;
        const len = slotLen[id];
        if (len > 0) {
          nonEmptyTags++;
          totalPairInts += len * 2;
          const base = slotOffsets[id];
          // Insertion sort in-place para len <= 60 (muito rápido e sem alocações)
          for (let i = 1; i < len; i++) {
            const keyId = slotIds[base + i];
            const keyCount = slotCounts[base + i];
            let j = i - 1;
            while (j >= 0 && slotCounts[base + j] < keyCount) {
              slotIds[base + j + 1] = slotIds[base + j];
              slotCounts[base + j + 1] = slotCounts[base + j];
              j--;
            }
            slotIds[base + j + 1] = keyId;
            slotCounts[base + j + 1] = keyCount;
          }
        }
      }
      csrOffsets[n] = totalPairInts;

      const csrPairs = new Int32Array(totalPairInts);
      for (let id = 0; id < n; id++) {
        const len = slotLen[id];
        if (len === 0) continue;
        const srcBase = slotOffsets[id];
        let dst = csrOffsets[id];
        for (let i = 0; i < len; i++) {
          csrPairs[dst++] = slotIds[srcBase + i];
          csrPairs[dst++] = slotCounts[srcBase + i];
        }
      }

      // Salva índice compacto em disco via stream (JSON válido, 1 entrada por linha)
      if (!fs.existsSync(this.cacheDir)) {
        fs.mkdirSync(this.cacheDir, { recursive: true });
      }
      const tmpPath = `${this.indexPath}.tmp`;
      await new Promise<void>((resolve, reject) => {
        const out = fs.createWriteStream(tmpPath, { encoding: "utf8", highWaterMark: 256 * 1024 });
        out.on("error", reject);
        out.on("finish", resolve);

        out.write("{\n");
        out.write(`  "version": ${INDEX_VERSION},\n`);
        out.write(`  "sourceMtimeMs": ${Math.floor(coStat.mtimeMs)},\n`);
        out.write(`  "sourceSize": ${coStat.size},\n`);
        out.write(`  "tagsMtimeMs": ${Math.floor(tagsStat.mtimeMs)},\n`);
        out.write(`  "tagCount": ${n},\n`);
        out.write(`  "topK": ${DEFAULT_TOP_K},\n`);
        out.write(`  "charTopK": ${CHARACTER_TOP_K},\n`);
        out.write('  "entries": {\n');

        let written = 0;
        let id = 0;

        const writeChunk = () => {
          let ok = true;
          while (id < n && ok) {
            const start = csrOffsets[id];
            const end = csrOffsets[id + 1];
            if (end > start) {
              const vals: number[] = [];
              for (let p = start; p < end; p++) {
                vals.push(csrPairs[p]);
              }
              const comma = written < nonEmptyTags - 1 ? "," : "";
              written++;
              ok = out.write(`    "${id}":[${vals.join(",")}]${comma}\n`);
            }
            id++;
          }
          if (id < n) {
            out.once("drain", writeChunk);
          } else {
            out.write("  }\n}\n");
            out.end();
          }
        };

        writeChunk();
      });

      fs.renameSync(tmpPath, this.indexPath);

      this.coOffsets = csrOffsets;
      this.coPairs = csrPairs;
      this.indexedTagCount = nonEmptyTags;
      this.indexReady = true;
      this.indexingProgress = 100;
      this.indexingMessage = `Índice concluído (${nonEmptyTags.toLocaleString("pt-BR")} tags indexadas)`;
    } catch (err: any) {
      this.lastError = err?.message ?? String(err);
      this.indexingMessage = `Erro ao indexar: ${this.lastError}`;
      console.error("[TagEngine] Erro na indexação:", err);
    } finally {
      this.indexing = false;
      this.emitProgress();
    }
  }

  public async importFromDirectory(sourceDir?: string): Promise<TagEngineStatus> {
    const dir = (sourceDir ?? DEFAULT_AUTOCOMPLETE_DATA_DIR).trim();
    if (!dir) {
      throw new Error("Nenhum diretório de origem informado para importar danbooru_tags.csv.");
    }
    const srcTags = path.join(dir, "danbooru_tags.csv");
    const srcCo = path.join(dir, "danbooru_tags_cooccurrence.csv");

    if (!fs.existsSync(srcTags)) {
      throw new Error(`Arquivo danbooru_tags.csv não encontrado em: ${dir}`);
    }

    if (!fs.existsSync(this.dictionaryDir)) {
      fs.mkdirSync(this.dictionaryDir, { recursive: true });
    }

    this.indexing = true;
    this.indexingProgress = 2;
    this.indexingMessage = "Copiando CSVs para runtime/data/dictionary/...";
    this.lastError = undefined;
    this.emitProgress();

    try {
      await fs.promises.copyFile(srcTags, this.tagsCsvPath);
      if (fs.existsSync(srcCo)) {
        this.indexingMessage = "Copiando danbooru_tags_cooccurrence.csv (~98 MB)...";
        this.emitProgress();
        await fs.promises.copyFile(srcCo, this.coCsvPath);
      }

      this.indexingMessage = "Carregando tabela de tags...";
      this.emitProgress();
      await this.loadTagsCsv();
    } catch (err: any) {
      this.indexing = false;
      this.lastError = err?.message ?? String(err);
      this.emitProgress();
      throw err;
    }

    if (fs.existsSync(this.coCsvPath)) {
      this.indexing = false;
      await this.ensureIndexBuilt();
    } else {
      this.indexing = false;
      this.indexReady = false;
      this.indexingProgress = 100;
      this.indexingMessage = "Tags carregadas (arquivo de co-ocorrência não encontrado na pasta de origem).";
      this.emitProgress();
    }

    return this.getStatus();
  }

  public search(query: string, categoryFilter?: number | null, limit = 25): TagEntry[] {
    if (this.tags.length === 0) return [];

    const maxResults = Math.max(1, Math.min(limit, 100));
    const qRaw = query.trim().toLowerCase();
    const qNorm = qRaw.replace(/\s+/g, "_");
    const hasCatFilter = typeof categoryFilter === "number" && Number.isFinite(categoryFilter);

    if (!qNorm) {
      const out: TagEntry[] = [];
      for (let i = 0; i < this.sortedByCountIds.length && out.length < maxResults; i++) {
        const rec = this.tags[this.sortedByCountIds[i]];
        if (hasCatFilter && rec.category !== categoryFilter) continue;
        out.push({ tag: rec.tag, category: rec.category, count: rec.count, alias: rec.alias });
      }
      return out;
    }

    // Coleta candidatos por faixa de relevância (0=exato, 1=prefixo, 2=palavra após _, 3=substring, 4=alias)
    const buckets: InternalTagRecord[][] = [[], [], [], [], []];
    const qToken = `_${qNorm}`;
    const qAliasSpace = qRaw.replace(/_/g, " ");

    // Como sortedByCountIds já está ordenado por count desc, cada bucket já fica em ordem de popularidade!
    for (let i = 0; i < this.sortedByCountIds.length; i++) {
      const rec = this.tags[this.sortedByCountIds[i]];
      if (hasCatFilter && rec.category !== categoryFilter) continue;

      const t = rec.tag;
      if (t === qNorm) {
        buckets[0].push(rec);
      } else if (t.startsWith(qNorm)) {
        if (buckets[1].length < maxResults) buckets[1].push(rec);
      } else if (t.includes(qToken)) {
        if (buckets[2].length < maxResults) buckets[2].push(rec);
      } else if (t.includes(qNorm)) {
        if (buckets[3].length < maxResults) buckets[3].push(rec);
      } else if (
        rec.aliasLower &&
        (rec.aliasLower.includes(qNorm) || (qAliasSpace !== qNorm && rec.aliasLower.includes(qAliasSpace)))
      ) {
        if (buckets[4].length < maxResults) buckets[4].push(rec);
      }

      if (buckets[0].length + buckets[1].length >= maxResults && i > 15000) {
        // Já temos resultados exatos/prefixos suficientes entre as tags mais populares
        break;
      }
    }

    const results: TagEntry[] = [];
    for (const bucket of buckets) {
      for (const rec of bucket) {
        results.push({
          tag: rec.tag,
          category: rec.category,
          count: rec.count,
          alias: rec.alias
        });
        if (results.length >= maxResults) return results;
      }
    }
    return results;
  }

  public getTag(rawTag: string): TagEntry | null {
    const norm = normalizeTagKey(rawTag);
    if (!norm) return null;
    const id = this.tagToId.get(norm);
    if (id === undefined) return null;
    const rec = this.tags[id];
    return { tag: rec.tag, category: rec.category, count: rec.count, alias: rec.alias };
  }

  public getRelated(rawTag: string, limit = 30): RelatedTagEntry[] {
    if (!this.indexReady || this.tags.length === 0) return [];
    const norm = normalizeTagKey(rawTag);
    if (!norm) return [];

    let id = this.tagToId.get(norm);
    if (id === undefined) {
      // Fallback: tenta achar por alias exato
      for (let i = 0; i < this.tags.length; i++) {
        const al = this.tags[i].aliasLower;
        if (!al) continue;
        if (al === norm || al.split(",").some((p) => p.trim() === norm)) {
          id = i;
          break;
        }
      }
    }
    if (id === undefined) return [];

    const baseCount = this.tags[id].count;
    const start = this.coOffsets[id];
    const end = this.coOffsets[id + 1];
    if (end <= start) return [];

    const maxItems = Math.max(1, Math.min(limit, 60));
    const results: RelatedTagEntry[] = [];

    for (let p = start; p < end && results.length < maxItems; p += 2) {
      const partnerId = this.coPairs[p];
      const coCount = this.coPairs[p + 1];
      const partner = this.tags[partnerId];
      if (!partner) continue;

      const pctRaw = baseCount > 0 ? Math.min(100, (coCount / baseCount) * 100) : 0;
      results.push({
        tag: partner.tag,
        category: partner.category,
        count: partner.count,
        coCount,
        percent: Number(pctRaw.toFixed(1))
      });
    }

    return results;
  }
}
