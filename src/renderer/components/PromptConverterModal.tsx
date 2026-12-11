import React, { useEffect, useState } from "react";
import {
  AppConfig,
  CharacterProfile,
  LlmCheckResult,
  ModelFamily,
  OnlineTranslatorProvider,
  OutfitProfile,
  PromptConvertResult,
  PromptMode
} from "../../shared/types";
import { TRANSLATOR_PROVIDER_OPTIONS } from "./QuickTranslateBar";

interface Props {
  config: AppConfig | null;
  activeFamily: ModelFamily;
  promptMode: PromptMode;
  onClose: () => void;
  onSaveEndpoint: (endpoint: string) => Promise<void>;
  onApplyToScene: (payload: {
    pose: string;
    extraPositive: string;
    extraNegative: string;
  }) => void;
  onApplyAsRaw: (payload: { positive: string; negative: string }) => void;
  onCreateCharacterAndOutfit: (
    char: CharacterProfile,
    outfit: OutfitProfile | null
  ) => Promise<void>;
}

const PORT_PRESETS = [
  { label: "LM Studio (:1234)", url: "http://127.0.0.1:1234/v1" },
  { label: "Ollama (:11434)", url: "http://127.0.0.1:11434/v1" },
  { label: "KoboldCpp (:5001)", url: "http://127.0.0.1:5001/v1" }
];

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export const PromptConverterModal: React.FC<Props> = ({
  config,
  activeFamily,
  promptMode,
  onClose,
  onSaveEndpoint,
  onApplyToScene,
  onApplyAsRaw,
  onCreateCharacterAndOutfit
}) => {
  const [endpoint, setEndpoint] = useState(
    config?.localLlm?.endpoint || "http://127.0.0.1:1234/v1"
  );
  const [provider, setProvider] = useState<OnlineTranslatorProvider>(
    config?.defaultTranslatorProvider ?? "auto_free"
  );
  const [llmStatus, setLlmStatus] = useState<LlmCheckResult | null>(null);
  const [checkingLlm, setCheckingLlm] = useState(false);

  const [textPt, setTextPt] = useState("");
  const [converting, setConverting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [result, setResult] = useState<PromptConvertResult | null>(null);
  const [resultTab, setResultTab] = useState<"danbooru" | "natural">("danbooru");

  // Campos editáveis do resultado
  const [subjectBody, setSubjectBody] = useState("");
  const [outfit, setOutfit] = useState("");
  const [poseExpression, setPoseExpression] = useState("");
  const [sceneLighting, setSceneLighting] = useState("");
  const [combined, setCombined] = useState("");
  const [naturalEn, setNaturalEn] = useState("");
  const [suggestedNegative, setSuggestedNegative] = useState("");

  // Criação rápida de ficha
  const [showCreateEntity, setShowCreateEntity] = useState(false);
  const [newCharName, setNewCharName] = useState("");
  const [newOutfitName, setNewOutfitName] = useState("");
  const [savingEntity, setSavingEntity] = useState(false);

  const runCheck = async (targetUrl?: string) => {
    setCheckingLlm(true);
    try {
      const res = await window.studioAPI.llmCheck(targetUrl ?? endpoint);
      setLlmStatus(res);
    } finally {
      setCheckingLlm(false);
    }
  };

  useEffect(() => {
    void runCheck(endpoint);
  }, []);

  const handleSelectPortPreset = async (url: string) => {
    setEndpoint(url);
    await onSaveEndpoint(url);
    void runCheck(url);
  };

  const handleConvert = async () => {
    if (!textPt.trim()) return;
    setErrorMsg(null);
    setConverting(true);
    try {
      if (endpoint.trim() && endpoint.trim() !== config?.localLlm?.endpoint) {
        await onSaveEndpoint(endpoint.trim());
      }
      const res = await window.studioAPI.convertPtPrompt({
        textPt,
        targetFamily: activeFamily,
        targetMode: promptMode,
        preferLlm: provider === "lm_studio",
        provider,
        endpointOverride: endpoint.trim()
      });
      setResult(res);
      setSubjectBody(res.danbooru.subjectBody);
      setOutfit(res.danbooru.outfit);
      setPoseExpression(res.danbooru.poseExpression);
      setSceneLighting(res.danbooru.sceneLighting);
      setCombined(res.danbooru.combined);
      setNaturalEn(res.naturalEn);
      setSuggestedNegative(res.suggestedNegative);
      setResultTab(promptMode === "natural" ? "natural" : "danbooru");
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
    } finally {
      setConverting(false);
    }
  };

  const rebuildCombined = (s: string, o: string, p: string, sc: string) => {
    return [s, o, p, sc]
      .map((x) => x.trim())
      .filter(Boolean)
      .join(", ");
  };

  const handleApplyScene = () => {
    if (resultTab === "natural") {
      onApplyToScene({
        pose: poseExpression.trim(),
        extraPositive: naturalEn.trim(),
        extraNegative: suggestedNegative.trim()
      });
    } else {
      const extraPos = [subjectBody, outfit, sceneLighting]
        .map((x) => x.trim())
        .filter(Boolean)
        .join(", ");
      onApplyToScene({
        pose: poseExpression.trim(),
        extraPositive: extraPos,
        extraNegative: suggestedNegative.trim()
      });
    }
    onClose();
  };

  const handleApplyRaw = () => {
    const pos =
      resultTab === "natural"
        ? naturalEn.trim()
        : combined.trim() || rebuildCombined(subjectBody, outfit, poseExpression, sceneLighting);
    onApplyAsRaw({
      positive: pos,
      negative: suggestedNegative.trim()
    });
    onClose();
  };

  const handleCreateEntity = async () => {
    const cleanCharName = newCharName.trim();
    if (!cleanCharName) return;
    setSavingEntity(true);
    try {
      const charId = slugify(cleanCharName) || `char_${Date.now()}`;
      const newChar: CharacterProfile = {
        id: charId,
        name: cleanCharName,
        body: { tags: subjectBody.trim(), natural: naturalEn.trim() },
        face: { tags: "", natural: "" },
        hair: { tags: "", natural: "" },
        fixedNegative: ""
      };
      let newOutfit: OutfitProfile | null = null;
      if (outfit.trim()) {
        const outName = newOutfitName.trim() || `Traje (${cleanCharName})`;
        newOutfit = {
          id: slugify(outName) || `outfit_${Date.now()}`,
          name: outName,
          tags: outfit.trim(),
          natural: outfit.trim()
        };
      }
      await onCreateCharacterAndOutfit(newChar, newOutfit);
      onClose();
    } finally {
      setSavingEntity(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal llm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span>Assistente PT-BR → Tags Danbooru &amp; Inglês Natural (100% Local)</span>
            <span className="guide-badge">Motor: {activeFamily.toUpperCase()}</span>
          </div>
          <button className="small" onClick={onClose}>
            Fechar
          </button>
        </div>

        <div className="modal-body">
          <div className="section-card">
            <div className="section-header">
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span className="section-title">Servidor LLM Local (Opcional — 127.0.0.1)</span>
                <span
                  className={`badge ${
                    llmStatus?.online ? "ok" : checkingLlm ? "warn" : ""
                  }`}
                >
                  <span
                    className={`status-dot ${llmStatus?.online ? "online" : "offline"}`}
                  />
                  {checkingLlm
                    ? "Testando..."
                    : llmStatus?.online
                      ? `Online (${llmStatus.models[0] || "Pronto"})`
                      : "Offline (Usará Dicionário Local)"}
                </span>
              </div>

              <div className="chips">
                {PORT_PRESETS.map((p) => (
                  <button
                    key={p.url}
                    type="button"
                    className={`chip ${endpoint === p.url ? "active-chip" : ""}`}
                    onClick={() => void handleSelectPortPreset(p.url)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="llm-endpoint-row">
              <input
                type="text"
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
                placeholder="http://127.0.0.1:1234/v1"
              />
              <button
                type="button"
                className="small"
                disabled={checkingLlm}
                onClick={async () => {
                  await onSaveEndpoint(endpoint.trim());
                  await runCheck(endpoint.trim());
                }}
              >
                Testar Conexão
              </button>
            </div>

            <div className="field" style={{ marginTop: 6 }}>
              <label>Motor de Tradução / Conversão</label>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as OnlineTranslatorProvider)}
              >
                {TRANSLATOR_PROVIDER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <span style={{ fontSize: 11, color: "#93a1b8" }}>
                Use <strong>Auto Free / Google / Lingva / MyMemory</strong> para traduzir sem abrir o LM Studio, ou selecione <strong>LM Studio</strong> para estruturação completa com LLM local.
              </span>
            </div>
          </div>

          <div className="field">
            <label>Descreva a cena ou personagem em Português Brasileiro (sem filtros)</label>
            <textarea
              style={{ minHeight: 96 }}
              value={textPt}
              onChange={(e) => setTextPt(e.target.value)}
              placeholder="Ex.: Uma guerreira de cabelo longo prateado e olhos âmbar usando armadura de couro preta, corpo inteiro em pé confiante olhando para a câmera, em uma floresta escura com luz do luar e neblina..."
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 11, color: "#93a1b8" }}>
              {activeFamily === "anima"
                ? "Modo Anima DiT: gera tags limpas em minúsculas com espaço + descrição natural (aceita ambos juntos e @nome_artista, sem duplicar score_7/masterpiece)."
                : "Prefixos de estilo (score_9 / masterpiece) não são duplicados — o Estilo Visual injeta automaticamente."}
            </span>
            <button
              type="button"
              className="primary"
              disabled={converting || !textPt.trim()}
              onClick={() => void handleConvert()}
            >
              {converting ? "Convertendo..." : "Converter para Tags Danbooru + Inglês Natural"}
            </button>
          </div>

          {errorMsg && <div className="error-banner">{errorMsg}</div>}

          {result && (
            <div className="section-card">
              <div className="section-header">
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <span className="section-title">Resultado Editável</span>
                  <span className={`badge ${result.engineUsed !== "offline_dictionary" ? "ok" : ""}`}>
                    {result.engineUsed === "local_llm"
                      ? `LLM Local (${result.modelName || "OpenAI-Compat"})`
                      : result.engineUsed === "google_free"
                        ? "Google Free"
                        : result.engineUsed === "lingva_free"
                          ? "Lingva Free"
                          : result.engineUsed === "mymemory_free"
                            ? "MyMemory Free"
                            : "Dicionário Offline (pt_en_tags.json)"}
                  </span>
                </div>
                <div className="tabs" style={{ width: 290 }}>
                  <button
                    type="button"
                    className={resultTab === "danbooru" ? "active" : ""}
                    onClick={() => setResultTab("danbooru")}
                  >
                    Tags Danbooru
                  </button>
                  <button
                    type="button"
                    className={resultTab === "natural" ? "active" : ""}
                    onClick={() => setResultTab("natural")}
                  >
                    Inglês Natural
                  </button>
                </div>
              </div>

              {result.notice && <div className="style-notes-hint">{result.notice}</div>}

              {resultTab === "danbooru" ? (
                <div className="llm-blocks-grid">
                  <div className="field">
                    <label>Corpo / Sujeito / Rosto / Cabelo</label>
                    <input
                      type="text"
                      className="mono"
                      value={subjectBody}
                      onChange={(e) => {
                        setSubjectBody(e.target.value);
                        setCombined(rebuildCombined(e.target.value, outfit, poseExpression, sceneLighting));
                      }}
                    />
                  </div>
                  <div className="field">
                    <label>Roupa / Acessórios / Armas</label>
                    <input
                      type="text"
                      className="mono"
                      value={outfit}
                      onChange={(e) => {
                        setOutfit(e.target.value);
                        setCombined(rebuildCombined(subjectBody, e.target.value, poseExpression, sceneLighting));
                      }}
                    />
                  </div>
                  <div className="field">
                    <label>Pose / Enquadramento / Expressão</label>
                    <input
                      type="text"
                      className="mono"
                      value={poseExpression}
                      onChange={(e) => {
                        setPoseExpression(e.target.value);
                        setCombined(rebuildCombined(subjectBody, outfit, e.target.value, sceneLighting));
                      }}
                    />
                  </div>
                  <div className="field">
                    <label>Cenário / Iluminação / Atmosfera</label>
                    <input
                      type="text"
                      className="mono"
                      value={sceneLighting}
                      onChange={(e) => {
                        setSceneLighting(e.target.value);
                        setCombined(rebuildCombined(subjectBody, outfit, poseExpression, e.target.value));
                      }}
                    />
                  </div>
                  <div className="field" style={{ gridColumn: "1 / -1" }}>
                    <label>Tags Combinadas (Final)</label>
                    <textarea
                      className="mono"
                      style={{ minHeight: 58 }}
                      value={combined}
                      onChange={(e) => setCombined(e.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div className="field">
                  <label>Descrição Natural em Inglês (Realista / 3D / Modo Natural)</label>
                  <textarea
                    style={{ minHeight: 96 }}
                    value={naturalEn}
                    onChange={(e) => setNaturalEn(e.target.value)}
                  />
                </div>
              )}

              <div className="field">
                <label>Negativo Extra Sugerido (opcional)</label>
                <input
                  type="text"
                  className="mono"
                  value={suggestedNegative}
                  onChange={(e) => setSuggestedNegative(e.target.value)}
                />
              </div>

              {showCreateEntity && (
                <div className="pp-subbox">
                  <div className="row-2">
                    <div className="field">
                      <label>Nome do Novo Personagem</label>
                      <input
                        type="text"
                        value={newCharName}
                        onChange={(e) => setNewCharName(e.target.value)}
                        placeholder="Ex.: Lyra Guerreira"
                      />
                    </div>
                    <div className="field">
                      <label>Nome da Roupa (se houver)</label>
                      <input
                        type="text"
                        value={newOutfitName}
                        onChange={(e) => setNewOutfitName(e.target.value)}
                        placeholder="Opcional (ex.: Armadura de Couro)"
                      />
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="small"
                      onClick={() => setShowCreateEntity(false)}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="small primary"
                      disabled={savingEntity || !newCharName.trim()}
                      onClick={() => void handleCreateEntity()}
                    >
                      {savingEntity ? "Salvando..." : "Salvar Ficha em runtime/data/"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer" style={{ flexWrap: "wrap" }}>
          {result && (
            <>
              <button
                type="button"
                onClick={() => setShowCreateEntity((v) => !v)}
                title="Cria uma nova ficha de Personagem e Roupa separadas em runtime/data/"
              >
                Criar Novo Personagem / Roupa
              </button>
              <button type="button" onClick={handleApplyRaw}>
                Aplicar como Prompt Raw (Override)
              </button>
              <button type="button" className="primary" onClick={handleApplyScene}>
                Aplicar Pose + Extra Positivo na Cena Atual
              </button>
            </>
          )}
          {!result && <button onClick={onClose}>Fechar</button>}
        </div>
      </div>
    </div>
  );
};
