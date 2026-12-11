import React, { useEffect, useState } from "react";
import {
  CharacterLookupDetails,
  CharacterLookupMode,
  CharacterProfile,
  CharacterSearchResult,
  OutfitProfile,
  TagEngineStatus
} from "../../shared/types";

interface Props {
  offlineMode: boolean;
  tagStatus: TagEngineStatus | null;
  replaceUnderscore: boolean;
  onClose: () => void;
  onRequestImportTags: () => Promise<void>;
  onSaveCharacterAndOutfit: (char: CharacterProfile, outfit: OutfitProfile | null) => Promise<void>;
  onApplyToSceneOnly: (payload: {
    displayName: string;
    characterTag: string;
    includeCharTag: boolean;
    bodyTags: string;
    bodyNatural: string;
    faceTags: string;
    faceNatural: string;
    hairTags: string;
    hairNatural: string;
    outfitTags: string;
    outfitNatural: string;
    fixedNegative: string;
  }) => void;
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

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export const CharacterFinderModal: React.FC<Props> = ({
  offlineMode,
  tagStatus,
  replaceUnderscore,
  onClose,
  onRequestImportTags,
  onSaveCharacterAndOutfit,
  onApplyToSceneOnly
}) => {
  const [mode, setMode] = useState<CharacterLookupMode>("offline");
  const [includeWiki, setIncludeWiki] = useState(true);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<CharacterSearchResult[]>([]);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [details, setDetails] = useState<CharacterLookupDetails | null>(null);
  const [sourceNotice, setSourceNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Campos editáveis dos 4 blocos separados
  const [charName, setCharName] = useState("");
  const [includeCharTag, setIncludeCharTag] = useState(true);
  const [bodyTags, setBodyTags] = useState("");
  const [bodyNatural, setBodyNatural] = useState("");
  const [faceTags, setFaceTags] = useState("");
  const [faceNatural, setFaceNatural] = useState("");
  const [hairTags, setHairTags] = useState("");
  const [hairNatural, setHairNatural] = useState("");
  const [outfitTags, setOutfitTags] = useState("");
  const [outfitNatural, setOutfitNatural] = useState("");
  const [fixedNegative, setFixedNegative] = useState("");

  const [saveSeparateOutfit, setSaveSeparateOutfit] = useState(true);
  const [outfitName, setOutfitName] = useState("");

  const runSearch = async (searchText: string, searchMode: CharacterLookupMode) => {
    setErrorMsg(null);
    setSourceNotice(null);
    if (searchMode === "online" && !searchText.trim()) {
      setResults([]);
      return;
    }
    if (searchMode === "offline" && !tagStatus?.tagsCsvExists) {
      setResults([]);
      return;
    }
    setSearching(true);
    try {
      const resp = await window.studioAPI.characterSearch(searchText, searchMode, 25);
      const hits = Array.isArray(resp) ? resp : resp?.results ?? [];
      setResults(hits);
      if (!Array.isArray(resp) && resp?.sourceNotice) {
        setSourceNotice(resp.sourceNotice);
      }
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  // No modo offline, carrega os personagens populares iniciais automaticamente
  useEffect(() => {
    if (mode === "offline" && tagStatus?.tagsCsvExists) {
      void runSearch(query, "offline");
    } else if (mode === "online") {
      setResults([]);
      setErrorMsg(null);
    }
  }, [mode, tagStatus?.tagsCsvExists]);

  const handleSelectCharacter = async (item: CharacterSearchResult) => {
    setSelectedTag(item.tag);
    setLoadingDetails(true);
    setErrorMsg(null);
    try {
      const info = await window.studioAPI.characterDetails(item.tag, mode, includeWiki);
      setDetails(info);
      if (info.sourceNotice) {
        setSourceNotice(info.sourceNotice);
      }
      setCharName(info.displayName);
      setOutfitName(`Traje Padrão — ${info.displayName}`);
      setIncludeCharTag(true);

      const joinBucket = (arr: Array<{ tag: string }>) =>
        arr.map((x) => formatTag(x.tag, replaceUnderscore)).join(", ");

      setBodyTags(joinBucket(info.body));
      setFaceTags(joinBucket(info.face));
      setHairTags(joinBucket(info.hair));
      setOutfitTags(joinBucket(info.outfit));

      setBodyNatural(info.naturalSummary.body);
      setFaceNatural(info.naturalSummary.face);
      setHairNatural(info.naturalSummary.hair);
      setOutfitNatural(info.naturalSummary.outfit);
      setFixedNegative("");
      setSaveSeparateOutfit(info.outfit.length > 0);
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
    } finally {
      setLoadingDetails(false);
    }
  };

  const appendTagToBucket = (bucket: "body" | "face" | "hair" | "outfit", rawTag: string) => {
    const formatted = formatTag(rawTag, replaceUnderscore);
    const append = (prev: string) => {
      const clean = prev.trim();
      if (!clean) return formatted;
      if (clean.toLowerCase().includes(formatted.toLowerCase())) return prev;
      return `${clean}, ${formatted}`;
    };
    if (bucket === "body") setBodyTags(append);
    if (bucket === "face") setFaceTags(append);
    if (bucket === "hair") setHairTags(append);
    if (bucket === "outfit") setOutfitTags(append);
  };

  const buildFinalBodyTags = (): string => {
    const parts: string[] = [];
    if (includeCharTag && details?.characterTag) {
      parts.push(formatTag(details.characterTag, replaceUnderscore));
    }
    if (bodyTags.trim()) {
      parts.push(bodyTags.trim());
    }
    return parts.join(", ");
  };

  const handleSave = async () => {
    if (!details) return;
    const cleanName = charName.trim() || details.displayName;
    setSaving(true);
    try {
      const charId = slugify(details.characterTag) || slugify(cleanName) || `char_${Date.now()}`;
      const charProfile: CharacterProfile = {
        id: charId,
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
        fixedNegative: fixedNegative.trim()
      };

      let outfitProfile: OutfitProfile | null = null;
      if (saveSeparateOutfit && (outfitTags.trim() || outfitNatural.trim())) {
        const cleanOutfitName = outfitName.trim() || `Roupa de ${cleanName}`;
        outfitProfile = {
          id: slugify(cleanOutfitName) || `outfit_${charId}`,
          name: cleanOutfitName,
          tags: outfitTags.trim(),
          natural: outfitNatural.trim()
        };
      }

      await onSaveCharacterAndOutfit(charProfile, outfitProfile);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleApplyScene = () => {
    if (!details) return;
    onApplyToSceneOnly({
      displayName: charName.trim() || details.displayName,
      characterTag: details.characterTag,
      includeCharTag,
      bodyTags: buildFinalBodyTags(),
      bodyNatural: bodyNatural.trim(),
      faceTags: faceTags.trim(),
      faceNatural: faceNatural.trim(),
      hairTags: hairTags.trim(),
      hairNatural: hairNatural.trim(),
      outfitTags: outfitTags.trim(),
      outfitNatural: outfitNatural.trim(),
      fixedNegative: fixedNegative.trim()
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal cf-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Buscador de Personagens Existentes (Offline Instantâneo + Online Pull-Only)</span>
          <button className="small" onClick={onClose}>
            Fechar
          </button>
        </div>

        <div className="cf-mode-bar">
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <button
              className={mode === "offline" ? "primary" : ""}
              onClick={() => setMode("offline")}
            >
              Offline (CSV Local)
            </button>
            <button
              className={mode === "online" ? "primary" : ""}
              onClick={() => setMode("online")}
            >
              Online (Danbooru / Wiki)
            </button>
            {mode === "online" && (
              <label className="checkbox-row" style={{ marginLeft: 6 }}>
                <input
                  type="checkbox"
                  checked={includeWiki}
                  onChange={(e) => setIncludeWiki(e.target.checked)}
                />
                <span>Buscar resumo natural na Wikipedia</span>
              </label>
            )}
          </div>

          <div style={{ fontSize: 11, color: "#93a1b8" }}>
            {mode === "offline" ? (
              tagStatus?.tagsCsvExists ? (
                <span>
                  Local: {tagStatus.totalTags.toLocaleString("pt-BR")} tags | Índice:{" "}
                  {tagStatus.indexReady
                    ? "Pronto"
                    : tagStatus.indexing
                      ? `Indexando (${tagStatus.indexingProgress}%)`
                      : "Sem co-ocorrência"}
                </span>
              ) : (
                <button className="small primary" onClick={() => void onRequestImportTags()}>
                  Importar CSVs do Autocomplete-Plus
                </button>
              )
            ) : offlineMode ? (
              <span className="badge danger">Air-Gap ativo — desative Offline Total na barra superior</span>
            ) : (
              <span className="badge ok">Pull-Only via NetworkGuard (Danbooru / Wikipedia)</span>
            )}
          </div>
        </div>

        {sourceNotice && (
          <div style={{ padding: "8px 14px 0 14px" }}>
            <div className="info-banner">{sourceNotice}</div>
          </div>
        )}

        {errorMsg && (
          <div style={{ padding: "8px 14px 0 14px" }}>
            <div className="error-banner">{errorMsg}</div>
          </div>
        )}

        <div className="cf-layout">
          <div className="cf-left">
            <form
              style={{ display: "flex", gap: 6 }}
              onSubmit={(e) => {
                e.preventDefault();
                void runSearch(query, mode);
              }}
            >
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  const val = e.target.value;
                  setQuery(val);
                  if (mode === "offline" && tagStatus?.tagsCsvExists) {
                    void runSearch(val, "offline");
                  }
                }}
                placeholder={
                  mode === "offline"
                    ? "Digite o personagem (ex.: frieren, rem, tifa)..."
                    : "Pesquisar no Danbooru e teclar Enter..."
                }
              />
              <button type="submit" className="primary" disabled={searching}>
                {searching ? "..." : "Buscar"}
              </button>
            </form>

            {mode === "offline" && !tagStatus?.tagsCsvExists && (
              <div className="section-card" style={{ fontSize: 12, color: "#cbd5e1" }}>
                <div>Os CSVs de tags ainda não estão em <code>runtime/data/dictionary/</code>.</div>
                <button className="primary" onClick={() => void onRequestImportTags()}>
                  Importar 1-Clique (Autocomplete-Plus)
                </button>
              </div>
            )}

            <div className="cf-results">
              {results.length === 0 && !searching && (
                <div style={{ fontSize: 12, color: "#93a1b8", padding: 8 }}>
                  {mode === "online"
                    ? "Digite o nome do personagem e clique em Buscar."
                    : "Nenhum personagem encontrado para este filtro."}
                </div>
              )}

              {results.map((item) => (
                <button
                  key={`${item.source}-${item.tag}`}
                  type="button"
                  className={`cf-result-item ${selectedTag === item.tag ? "active" : ""}`}
                  onClick={() => void handleSelectCharacter(item)}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 6, width: "100%" }}>
                    <strong style={{ fontSize: 12, color: "#e6ecf5" }}>{item.displayName}</strong>
                    <span style={{ fontSize: 11, color: "#a5b4fc", flexShrink: 0 }}>
                      {formatCount(item.count)}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: "#93a1b8" }}>{item.tag}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="cf-right">
            {loadingDetails ? (
              <div style={{ padding: 30, textAlign: "center", color: "#93a1b8" }}>
                Extraindo traços físicos e roupa padrão do personagem...
              </div>
            ) : !details ? (
              <div style={{ padding: 30, textAlign: "center", color: "#93a1b8", lineHeight: 1.6 }}>
                <strong>Selecione um personagem na lista à esquerda.</strong>
                <br />
                As tags mais frequentes serão separadas automaticamente em{" "}
                <strong>Corpo</strong>, <strong>Rosto/Olhos</strong>, <strong>Cabelo</strong> e{" "}
                <strong>Roupa Padrão</strong> usando <code>runtime/data/dictionary/tag_categories.json</code>.
              </div>
            ) : (
              <>
                <div className="section-card">
                  <div className="row-2">
                    <div className="field">
                      <label>Nome da Ficha do Personagem</label>
                      <input
                        type="text"
                        value={charName}
                        onChange={(e) => setCharName(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label>Negativos Fixos (opcional)</label>
                      <input
                        type="text"
                        value={fixedNegative}
                        onChange={(e) => setFixedNegative(e.target.value)}
                        placeholder="Ex.: wrong hair color, glasses..."
                      />
                    </div>
                  </div>

                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={includeCharTag}
                      onChange={(e) => setIncludeCharTag(e.target.checked)}
                    />
                    <span>
                      Incluir tag principal do personagem:{" "}
                      <strong>{formatTag(details.characterTag, replaceUnderscore)}</strong>{" "}
                      <span style={{ color: "#93a1b8" }}>({details.characterTag})</span>
                    </span>
                  </label>

                  {details.wikiSummary && (
                    <div className="cf-wiki-box">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                        <strong style={{ fontSize: 11, color: "#a5b4fc" }}>Resumo Natural (Wiki)</strong>
                        <button
                          type="button"
                          className="small"
                          onClick={() => setBodyNatural(details.wikiSummary ?? "")}
                        >
                          Usar no Corpo Natural
                        </button>
                      </div>
                      <div>{details.wikiSummary}</div>
                    </div>
                  )}
                </div>

                <div className="cf-buckets-grid">
                  <div className="section-card">
                    <div className="section-header">
                      <span className="section-title">1. Corpo ({details.body.length})</span>
                    </div>
                    <div className="field">
                      <label>Tags (Anime / Illustrious / Pony)</label>
                      <textarea
                        value={bodyTags}
                        onChange={(e) => setBodyTags(e.target.value)}
                        style={{ minHeight: 58 }}
                      />
                    </div>
                    <div className="field">
                      <label>Linguagem Natural (Realista / 3D)</label>
                      <input
                        type="text"
                        value={bodyNatural}
                        onChange={(e) => setBodyNatural(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="section-card">
                    <div className="section-header">
                      <span className="section-title">2. Rosto / Olhos ({details.face.length})</span>
                    </div>
                    <div className="field">
                      <label>Tags</label>
                      <textarea
                        value={faceTags}
                        onChange={(e) => setFaceTags(e.target.value)}
                        style={{ minHeight: 58 }}
                      />
                    </div>
                    <div className="field">
                      <label>Linguagem Natural</label>
                      <input
                        type="text"
                        value={faceNatural}
                        onChange={(e) => setFaceNatural(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="section-card">
                    <div className="section-header">
                      <span className="section-title">3. Cabelo ({details.hair.length})</span>
                    </div>
                    <div className="field">
                      <label>Tags</label>
                      <textarea
                        value={hairTags}
                        onChange={(e) => setHairTags(e.target.value)}
                        style={{ minHeight: 58 }}
                      />
                    </div>
                    <div className="field">
                      <label>Linguagem Natural</label>
                      <input
                        type="text"
                        value={hairNatural}
                        onChange={(e) => setHairNatural(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="section-card">
                    <div className="section-header">
                      <span className="section-title">4. Roupa Padrão ({details.outfit.length})</span>
                    </div>
                    <div className="field">
                      <label>Tags da Roupa</label>
                      <textarea
                        value={outfitTags}
                        onChange={(e) => setOutfitTags(e.target.value)}
                        style={{ minHeight: 58 }}
                      />
                    </div>
                    <div className="field">
                      <label>Linguagem Natural</label>
                      <input
                        type="text"
                        value={outfitNatural}
                        onChange={(e) => setOutfitNatural(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                {details.other.length > 0 && (
                  <div className="section-card">
                    <div className="section-header">
                      <span className="section-title">
                        Outras Tags Frequentes ({details.other.length}) — clique para adicionar a um bloco
                      </span>
                    </div>
                    <div className="cf-tag-chips">
                      {details.other.slice(0, 24).map((item) => (
                        <span
                          key={item.tag}
                          className="tag-rel-chip"
                          style={{ cursor: "default" }}
                          title={`${item.tag} (${item.percent}%)`}
                        >
                          <span>{formatTag(item.tag, replaceUnderscore)}</span>
                          <span className="tag-rel-pct">{item.percent}%</span>
                          <button
                            type="button"
                            className="small"
                            style={{ padding: "1px 4px", fontSize: 10 }}
                            onClick={() => appendTagToBucket("body", item.tag)}
                            title="Adicionar em Corpo"
                          >
                            +C
                          </button>
                          <button
                            type="button"
                            className="small"
                            style={{ padding: "1px 4px", fontSize: 10 }}
                            onClick={() => appendTagToBucket("outfit", item.tag)}
                            title="Adicionar em Roupa"
                          >
                            +R
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="section-card">
                  <div className="row-2" style={{ alignItems: "end" }}>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={saveSeparateOutfit}
                        onChange={(e) => setSaveSeparateOutfit(e.target.checked)}
                      />
                      <span>Salvar também a Roupa Separada em runtime/data/outfits/</span>
                    </label>
                    {saveSeparateOutfit && (
                      <div className="field">
                        <label>Nome do Arquivo de Roupa</label>
                        <input
                          type="text"
                          value={outfitName}
                          onChange={(e) => setOutfitName(e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button onClick={onClose}>Cancelar</button>
          <button onClick={handleApplyScene} disabled={!details}>
            Aplicar só nesta Cena
          </button>
          <button className="primary" onClick={() => void handleSave()} disabled={!details || saving}>
            {saving
              ? "Salvando..."
              : saveSeparateOutfit
                ? "Salvar Personagem (+ Roupa Separada)"
                : "Salvar Personagem"}
          </button>
        </div>
      </div>
    </div>
  );
};
