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
import { useI18n } from "../i18n";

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
  const { bi } = useI18n();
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
        const outName =
          newOutfitName.trim() || bi(`Outfit (${cleanCharName})`, `Traje (${cleanCharName})`);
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

  const formatProviderLabel = (value: OnlineTranslatorProvider, fallback: string): string => {
    switch (value) {
      case "auto_free":
        return "Auto Free (Google → Lingva → MyMemory)";
      case "google_free":
        return bi("Google Translate (Free)", "Google Translate (Grátis)");
      case "lingva_free":
        return bi("Lingva Open-Source (Free)", "Lingva Open-Source (Grátis)");
      case "mymemory_free":
        return bi("MyMemory (Free)", "MyMemory (Grátis)");
      case "lm_studio":
        return bi("LM Studio (Local LLM)", "LM Studio (LLM Local)");
      case "offline_dict":
        return bi("Offline Dictionary (pt_en_tags.json)", "Dicionário Offline (pt_en_tags.json)");
      default:
        return fallback;
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal llm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span>
              {bi(
                "Prompt Assistant: PT-BR → Danbooru Tags & Natural English (100% Local)",
                "Assistente PT-BR → Tags Danbooru & Inglês Natural (100% Local)"
              )}
            </span>
            <span className="guide-badge">
              {bi("Engine:", "Motor:")} {activeFamily.toUpperCase()}
            </span>
          </div>
          <button className="small" onClick={onClose}>
            {bi("Close", "Fechar")}
          </button>
        </div>

        <div className="modal-body">
          <div className="section-card">
            <div className="section-header">
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span className="section-title">
                  {bi(
                    "Local LLM Server (Optional — 127.0.0.1)",
                    "Servidor LLM Local (Opcional — 127.0.0.1)"
                  )}
                </span>
                <span
                  className={`badge ${
                    llmStatus?.online ? "ok" : checkingLlm ? "warn" : ""
                  }`}
                >
                  <span
                    className={`status-dot ${llmStatus?.online ? "online" : "offline"}`}
                  />
                  {checkingLlm
                    ? bi("Testing...", "Testando...")
                    : llmStatus?.online
                      ? `Online (${llmStatus.models[0] || bi("Ready", "Pronto")})`
                      : bi("Offline (Will Use Local Dictionary)", "Offline (Usará Dicionário Local)")}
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
                {bi("Test Connection", "Testar Conexão")}
              </button>
            </div>

            <div className="field" style={{ marginTop: 6 }}>
              <label>{bi("Translation / Conversion Engine", "Motor de Tradução / Conversão")}</label>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as OnlineTranslatorProvider)}
              >
                {TRANSLATOR_PROVIDER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {formatProviderLabel(opt.value, opt.label)}
                  </option>
                ))}
              </select>
              <span style={{ fontSize: 11, color: "#93a1b8" }}>
                {bi("Use ", "Use ")}
                <strong>Auto Free / Google / Lingva / MyMemory</strong>
                {bi(
                  " to translate without opening LM Studio, or select ",
                  " para traduzir sem abrir o LM Studio, ou selecione "
                )}
                <strong>LM Studio</strong>
                {bi(
                  " for full structuring with a local LLM.",
                  " para estruturação completa com LLM local."
                )}
              </span>
            </div>
          </div>

          <div className="field">
            <label>
              {bi(
                "Describe the scene or character in Portuguese or natural language (unfiltered)",
                "Descreva a cena ou personagem em Português Brasileiro (sem filtros)"
              )}
            </label>
            <textarea
              style={{ minHeight: 96 }}
              value={textPt}
              onChange={(e) => setTextPt(e.target.value)}
              placeholder={bi(
                "E.g., A warrior with long silver hair and amber eyes wearing black leather armor, full body standing confidently looking at the camera, in a dark forest with moonlight and fog...",
                "Ex.: Uma guerreira de cabelo longo prateado e olhos âmbar usando armadura de couro preta, corpo inteiro em pé confiante olhando para a câmera, em uma floresta escura com luz do luar e neblina..."
              )}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 11, color: "#93a1b8" }}>
              {activeFamily === "anima"
                ? bi(
                    "Anima DiT Mode: generates clean lowercase space-separated tags + natural description (supports both together and @artist_name, without duplicating score_7/masterpiece).",
                    "Modo Anima DiT: gera tags limpas em minúsculas com espaço + descrição natural (aceita ambos juntos e @nome_artista, sem duplicar score_7/masterpiece)."
                  )
                : bi(
                    "Style prefixes (score_9 / masterpiece) are not duplicated — Visual Style injects them automatically.",
                    "Prefixos de estilo (score_9 / masterpiece) não são duplicados — o Estilo Visual injeta automaticamente."
                  )}
            </span>
            <button
              type="button"
              className="primary"
              disabled={converting || !textPt.trim()}
              onClick={() => void handleConvert()}
            >
              {converting
                ? bi("Converting...", "Convertendo...")
                : bi(
                    "Convert to Danbooru Tags + Natural English",
                    "Converter para Tags Danbooru + Inglês Natural"
                  )}
            </button>
          </div>

          {errorMsg && <div className="error-banner">{errorMsg}</div>}

          {result && (
            <div className="section-card">
              <div className="section-header">
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <span className="section-title">
                    {bi("Editable Result", "Resultado Editável")}
                  </span>
                  <span className={`badge ${result.engineUsed !== "offline_dictionary" ? "ok" : ""}`}>
                    {result.engineUsed === "local_llm"
                      ? `${bi("Local LLM", "LLM Local")} (${result.modelName || "OpenAI-Compat"})`
                      : result.engineUsed === "google_free"
                        ? "Google Free"
                        : result.engineUsed === "lingva_free"
                          ? "Lingva Free"
                          : result.engineUsed === "mymemory_free"
                            ? "MyMemory Free"
                            : bi(
                                "Offline Dictionary (pt_en_tags.json)",
                                "Dicionário Offline (pt_en_tags.json)"
                              )}
                  </span>
                </div>
                <div className="tabs" style={{ width: 290 }}>
                  <button
                    type="button"
                    className={resultTab === "danbooru" ? "active" : ""}
                    onClick={() => setResultTab("danbooru")}
                  >
                    {bi("Danbooru Tags", "Tags Danbooru")}
                  </button>
                  <button
                    type="button"
                    className={resultTab === "natural" ? "active" : ""}
                    onClick={() => setResultTab("natural")}
                  >
                    {bi("Natural English", "Inglês Natural")}
                  </button>
                </div>
              </div>

              {result.notice && <div className="style-notes-hint">{result.notice}</div>}

              {resultTab === "danbooru" ? (
                <div className="llm-blocks-grid">
                  <div className="field">
                    <label>{bi("Body / Subject / Face / Hair", "Corpo / Sujeito / Rosto / Cabelo")}</label>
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
                    <label>{bi("Outfit / Accessories / Weapons", "Roupa / Acessórios / Armas")}</label>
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
                    <label>{bi("Pose / Framing / Expression", "Pose / Enquadramento / Expressão")}</label>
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
                    <label>{bi("Scenery / Lighting / Atmosphere", "Cenário / Iluminação / Atmosfera")}</label>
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
                    <label>{bi("Combined Tags (Final)", "Tags Combinadas (Final)")}</label>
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
                  <label>
                    {bi(
                      "Natural English Description (Realistic / 3D / Natural Mode)",
                      "Descrição Natural em Inglês (Realista / 3D / Modo Natural)"
                    )}
                  </label>
                  <textarea
                    style={{ minHeight: 96 }}
                    value={naturalEn}
                    onChange={(e) => setNaturalEn(e.target.value)}
                  />
                </div>
              )}

              <div className="field">
                <label>{bi("Suggested Extra Negative (optional)", "Negativo Extra Sugerido (opcional)")}</label>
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
                      <label>{bi("New Character Name", "Nome do Novo Personagem")}</label>
                      <input
                        type="text"
                        value={newCharName}
                        onChange={(e) => setNewCharName(e.target.value)}
                        placeholder={bi("E.g., Lyra Warrior", "Ex.: Lyra Guerreira")}
                      />
                    </div>
                    <div className="field">
                      <label>{bi("Outfit Name (if any)", "Nome da Roupa (se houver)")}</label>
                      <input
                        type="text"
                        value={newOutfitName}
                        onChange={(e) => setNewOutfitName(e.target.value)}
                        placeholder={bi(
                          "Optional (e.g., Leather Armor)",
                          "Opcional (ex.: Armadura de Couro)"
                        )}
                      />
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="small"
                      onClick={() => setShowCreateEntity(false)}
                    >
                      {bi("Cancel", "Cancelar")}
                    </button>
                    <button
                      type="button"
                      className="small primary"
                      disabled={savingEntity || !newCharName.trim()}
                      onClick={() => void handleCreateEntity()}
                    >
                      {savingEntity
                        ? bi("Saving...", "Salvando...")
                        : bi("Save Profile to runtime/data/", "Salvar Ficha em runtime/data/")}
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
                title={bi(
                  "Creates a new separate Character and Outfit profile in runtime/data/",
                  "Cria uma nova ficha de Personagem e Roupa separadas em runtime/data/"
                )}
              >
                {bi("Create New Character / Outfit", "Criar Novo Personagem / Roupa")}
              </button>
              <button type="button" onClick={handleApplyRaw}>
                {bi("Apply as Raw Prompt (Override)", "Aplicar como Prompt Raw (Override)")}
              </button>
              <button type="button" className="primary" onClick={handleApplyScene}>
                {bi(
                  "Apply Pose + Extra Positive to Current Scene",
                  "Aplicar Pose + Extra Positivo na Cena Atual"
                )}
              </button>
            </>
          )}
          {!result && <button onClick={onClose}>{bi("Close", "Fechar")}</button>}
        </div>
      </div>
    </div>
  );
};
