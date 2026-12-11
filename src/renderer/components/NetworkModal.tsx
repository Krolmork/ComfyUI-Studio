import React, { useEffect, useState } from "react";
import {
  AppConfig,
  NetworkLogEntry,
  OnlineTranslateResult,
  OnlineTranslatorProvider
} from "../../shared/types";
import { TRANSLATOR_PROVIDER_OPTIONS } from "./QuickTranslateBar";

interface Props {
  config: AppConfig;
  onClose: () => void;
  onSaveConfig: (cfg: AppConfig) => Promise<void>;
}

export const NetworkModal: React.FC<Props> = ({ config, onClose, onSaveConfig }) => {
  const [comfyUrl, setComfyUrl] = useState(config.comfyUrl);
  const [comfyLorasDir, setComfyLorasDir] = useState(config.comfyLorasDir ?? "");
  const [comfyOutputDir, setComfyOutputDir] = useState(config.comfyOutputDir ?? "");
  const [llmEndpoint, setLlmEndpoint] = useState(
    config.localLlm?.endpoint ?? "http://127.0.0.1:1234/v1"
  );
  const [offlineMode, setOfflineMode] = useState(config.offlineMode);
  const [domainsText, setDomainsText] = useState(config.allowedDomains.join("\n"));
  const [defaultTranslatorProvider, setDefaultTranslatorProvider] =
    useState<OnlineTranslatorProvider>(config.defaultTranslatorProvider ?? "auto_free");
  const [myMemoryEmail, setMyMemoryEmail] = useState(config.myMemoryEmail ?? "");
  const [testingTranslator, setTestingTranslator] = useState(false);
  const [translatorTestResult, setTranslatorTestResult] = useState<OnlineTranslateResult | null>(null);
  const [logs, setLogs] = useState<NetworkLogEntry[]>([]);
  const [saving, setSaving] = useState(false);

  const loadLogs = async () => {
    const data = await window.studioAPI.getNetworkLogs();
    setLogs(data);
  };

  useEffect(() => {
    void loadLogs();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const allowedDomains = domainsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      await onSaveConfig({
        ...config,
        comfyUrl: comfyUrl.trim() || "http://127.0.0.1:8188",
        comfyLorasDir: comfyLorasDir.trim() || undefined,
        comfyOutputDir: comfyOutputDir.trim() || undefined,
        localLlm: {
          endpoint: llmEndpoint.trim() || "http://127.0.0.1:1234/v1",
          model: config.localLlm?.model ?? "",
          temperature: config.localLlm?.temperature ?? 0.3
        },
        offlineMode,
        allowedDomains,
        defaultTranslatorProvider,
        myMemoryEmail: myMemoryEmail.trim()
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleTestTranslator = async () => {
    setTestingTranslator(true);
    setTranslatorTestResult(null);
    try {
      const res = await window.studioAPI.translateText({
        text: "Uma guerreira de cabelo prateado olhando para a câmera, (olhos brilhantes:1.2), @artista",
        sourceLang: "pt",
        targetLang: "en",
        provider: defaultTranslatorProvider,
        preservePromptSyntax: true
      });
      setTranslatorTestResult(res);
    } catch (err: any) {
      setTranslatorTestResult({
        ok: false,
        translatedText: "",
        providerUsed: "erro",
        elapsedMs: 0,
        fallbackTriggered: false,
        error: err?.message ?? String(err)
      });
    } finally {
      setTestingTranslator(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Firewall de Privacidade &amp; Configuração de Rede</span>
          <button className="small" onClick={onClose}>Fechar</button>
        </div>

        <div className="modal-body">
          <div className="field">
            <label>Endereço Local do ComfyUI</label>
            <input
              type="text"
              value={comfyUrl}
              onChange={(e) => setComfyUrl(e.target.value)}
            />
          </div>

          <div className="field">
            <label>Pasta Local das LoRAs do ComfyUI (para Scanner Offline de Cabeçalhos)</label>
            <input
              type="text"
              value={comfyLorasDir}
              onChange={(e) => setComfyLorasDir(e.target.value)}
              placeholder="Ex.: C:\Path\To\ComfyUI\models\loras"
            />
          </div>

          <div className="field">
            <label>Pasta de Saída do ComfyUI (para Galeria Permanente Offline)</label>
            <input
              type="text"
              value={comfyOutputDir}
              onChange={(e) => setComfyOutputDir(e.target.value)}
              placeholder="Ex.: C:\Path\To\ComfyUI\output"
            />
          </div>

          <div className="field">
            <label>Servidor LLM Local OpenAI-Compatible (LM Studio :1234 / Ollama :11434 / KoboldCpp :5001)</label>
            <input
              type="text"
              value={llmEndpoint}
              onChange={(e) => setLlmEndpoint(e.target.value)}
              placeholder="http://127.0.0.1:1234/v1"
            />
          </div>

          <div className="section-card">
            <div className="section-header">
              <span className="section-title">Tradutores Online Gratuitos (PT → EN)</span>
              <button
                type="button"
                className="small primary"
                disabled={testingTranslator}
                onClick={() => void handleTestTranslator()}
              >
                {testingTranslator ? "Testando..." : "Testar Tradução Agora"}
              </button>
            </div>

            <div className="row-2">
              <div className="field">
                <label>Provedor Padrão</label>
                <select
                  value={defaultTranslatorProvider}
                  onChange={(e) =>
                    setDefaultTranslatorProvider(e.target.value as OnlineTranslatorProvider)
                  }
                >
                  {TRANSLATOR_PROVIDER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>E-mail para MyMemory (opcional — sobe cota grátis p/ 50.000 chars/dia)</label>
                <input
                  type="email"
                  value={myMemoryEmail}
                  onChange={(e) => setMyMemoryEmail(e.target.value)}
                  placeholder="seu@email.com (opcional)"
                />
              </div>
            </div>

            {translatorTestResult && (
              <div
                className={`qtrans-pill ${
                  !translatorTestResult.ok
                    ? "error"
                    : translatorTestResult.fallbackTriggered
                      ? "warn"
                      : "ok"
                }`}
                style={{ marginTop: 4 }}
              >
                <span>
                  {translatorTestResult.ok ? (
                    <>
                      <strong>{translatorTestResult.providerUsed}</strong> (
                      {(translatorTestResult.elapsedMs / 1000).toFixed(2)}s):{" "}
                      <code>{translatorTestResult.translatedText}</code>
                    </>
                  ) : (
                    translatorTestResult.error || "Falha no teste de tradução."
                  )}
                </span>
              </div>
            )}
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={offlineMode}
              onChange={(e) => setOfflineMode(e.target.checked)}
            />
            <span><strong>Modo Offline Total (Air-Gap):</strong> bloqueia 100% da internet externa e libera apenas 127.0.0.1 / localhost.</span>
          </label>

          <div className="field">
            <label>Domínios Permitidos (Whitelist quando Online — um por linha)</label>
            <textarea
              className="mono"
              value={domainsText}
              onChange={(e) => setDomainsText(e.target.value)}
            />
          </div>

          <div className="section-card">
            <div className="section-header">
              <span className="section-title">Auditoria de Conexões Externas ({logs.length})</span>
              <button className="small" onClick={() => void loadLogs()}>Atualizar Log</button>
            </div>
            {logs.length === 0 ? (
              <div style={{ color: "#93a1b8", fontSize: 12 }}>
                Nenhuma requisição externa detectada nesta sessão. Todo o tráfego permaneceu 100% local.
              </div>
            ) : (
              <table className="log-table">
                <thead>
                  <tr>
                    <th>Hora</th>
                    <th>Status</th>
                    <th>Host</th>
                    <th>Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((entry, idx) => (
                    <tr key={`${entry.timestamp}-${idx}`}>
                      <td>{entry.timestamp}</td>
                      <td style={{ color: entry.status === "blocked" ? "#fca5a5" : "#86efac" }}>
                        {entry.status.toUpperCase()}
                      </td>
                      <td>{entry.host}</td>
                      <td>{entry.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button onClick={onClose}>Cancelar</button>
          <button className="primary" onClick={handleSave} disabled={saving}>
            {saving ? "Salvando..." : "Salvar em runtime/config.json"}
          </button>
        </div>
      </div>
    </div>
  );
};