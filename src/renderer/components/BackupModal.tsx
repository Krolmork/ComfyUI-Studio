import React, { useState } from "react";
import { AppConfig, BackupInspectResult, LibraryData } from "../../shared/types";

interface Props {
  onClose: () => void;
  onRestored: (library: LibraryData, config: AppConfig) => void;
}

export const BackupModal: React.FC<Props> = ({ onClose, onRestored }) => {
  const [includeHistory, setIncludeHistory] = useState(true);
  const [includeTagCsvs, setIncludeTagCsvs] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [inspected, setInspected] = useState<BackupInspectResult | null>(null);
  const [restoreMode, setRestoreMode] = useState<"merge" | "replace">("merge");
  const [restoring, setRestoring] = useState(false);

  const [creatingShortcut, setCreatingShortcut] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleExport = async () => {
    setExporting(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await window.studioAPI.backupExport({
        includeHistory,
        includeTagCsvs
      });
      if (res.error) {
        setErrorMsg(res.error);
      } else if (res.saved) {
        setNotice(
          `Backup exportado com sucesso (${res.fileCount ?? 0} arquivo(s)) em: ${res.filePath}`
        );
      }
    } finally {
      setExporting(false);
    }
  };

  const handleInspect = async () => {
    setErrorMsg(null);
    setNotice(null);
    const res = await window.studioAPI.backupInspect();
    if (res.canceled) return;
    if (res.error) {
      setErrorMsg(`Erro ao inspecionar backup: ${res.error}`);
      return;
    }
    setInspected(res);
  };

  const handleConfirmRestore = async () => {
    if (!inspected?.zipPath) return;
    setRestoring(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await window.studioAPI.backupRestore(inspected.zipPath, restoreMode);
      if (!res.ok) {
        setErrorMsg(res.error ?? "Falha ao restaurar backup.");
        return;
      }
      if (res.library && res.config) {
        onRestored(res.library, res.config);
      }
      setNotice(
        `Restauração concluída (${res.restoredFiles ?? 0} arquivo(s) no modo ${
          restoreMode === "merge" ? "Mesclar" : "Substituir"
        }). Snapshot de segurança salvo em: ${res.safetyBackupPath}`
      );
      setInspected(null);
    } finally {
      setRestoring(false);
    }
  };

  const handleCreateShortcut = async () => {
    setCreatingShortcut(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await window.studioAPI.createDesktopShortcut();
      if (!res.ok) {
        setErrorMsg(res.error ?? "Falha ao criar atalho na Área de Trabalho.");
      } else {
        setNotice(`Atalho criado na Área de Trabalho: ${res.shortcutPath}`);
      }
    } finally {
      setCreatingShortcut(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Backup, Restauração das Fichas &amp; Atalho do Windows</span>
          <button className="small" onClick={onClose}>
            Fechar
          </button>
        </div>

        <div className="modal-body">
          {notice && <div className="ok-banner">{notice}</div>}
          {errorMsg && <div className="error-banner">{errorMsg}</div>}

          {/* 1. Exportar Backup */}
          <div className="section-card">
            <span className="section-title">1. Exportar Backup Completo (.zip)</span>
            <div style={{ fontSize: 11.5, color: "#94a3b8", lineHeight: 1.4 }}>
              Compacta <code>config.json</code>, workflows, estilos, personagens, roupas, cenários, imagens de referência, dicionários editáveis (poses/PT-BR) e catálogo de LoRAs.
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={includeHistory}
                onChange={(e) => setIncludeHistory(e.target.checked)}
              />
              <span>Incluir Histórico da Galeria (<code>gallery_index.json</code>)</span>
            </label>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={includeTagCsvs}
                onChange={(e) => setIncludeTagCsvs(e.target.checked)}
              />
              <span>Incluir CSVs pesados de Tags Danbooru (~100 MB — desmarcado mantém backup leve)</span>
            </label>

            <div>
              <button
                type="button"
                className="primary"
                disabled={exporting}
                onClick={() => void handleExport()}
              >
                {exporting ? "Gerando .zip..." : "Exportar Backup (.zip)"}
              </button>
            </div>
          </div>

          {/* 2. Restaurar Backup */}
          <div className="section-card">
            <span className="section-title">2. Restaurar Backup (.zip)</span>
            <div>
              <button type="button" onClick={() => void handleInspect()}>
                Selecionar Arquivo .zip...
              </button>
            </div>

            {inspected?.counts && (
              <div className="pp-subbox">
                <div style={{ fontSize: 11.5, color: "#e2e8f0" }}>
                  <strong>Arquivo selecionado:</strong> <code>{inspected.zipPath}</code>
                </div>
                {inspected.createdAt && (
                  <div style={{ fontSize: 11, color: "#94a3b8" }}>
                    Criado em: {new Date(inspected.createdAt).toLocaleString("pt-BR")}
                    {inspected.appVersion ? ` (v${inspected.appVersion})` : ""}
                  </div>
                )}
                <div className="backup-counts-grid">
                  <span><strong>{inspected.counts.characters}</strong> Personagens</span>
                  <span><strong>{inspected.counts.outfits}</strong> Roupas</span>
                  <span><strong>{inspected.counts.scenes}</strong> Cenários</span>
                  <span><strong>{inspected.counts.styles}</strong> Estilos</span>
                  <span><strong>{inspected.counts.workflows}</strong> Workflows</span>
                  <span><strong>{inspected.counts.refs}</strong> Imagens Ref</span>
                  <span><strong>{inspected.counts.history}</strong> Histórico</span>
                </div>

                <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 4 }}>
                  <label className="checkbox-row">
                    <input
                      type="radio"
                      name="restoreMode"
                      checked={restoreMode === "merge"}
                      onChange={() => setRestoreMode("merge")}
                    />
                    <span><strong>Mesclar (Recomendado)</strong> — mantém fichas extras deste PC</span>
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="radio"
                      name="restoreMode"
                      checked={restoreMode === "replace"}
                      onChange={() => setRestoreMode("replace")}
                    />
                    <span><strong>Substituir</strong> — sobrescreve pastas de dados pelo backup</span>
                  </label>
                </div>

                <div className="guide-box guide-warn">
                  <strong>Proteção Automática:</strong> Antes de extrair qualquer arquivo, um snapshot de segurança automático será salvo em{" "}
                  <code>runtime/data/backups/pre_restore_*.zip</code>.
                </div>

                <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                  <button type="button" className="small" onClick={() => setInspected(null)}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="small primary"
                    disabled={restoring}
                    onClick={() => void handleConfirmRestore()}
                  >
                    {restoring ? "Restaurando..." : "Confirmar Restauração"}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 3. Atalho do Windows */}
          <div className="section-card">
            <span className="section-title">3. Atalho do Windows</span>
            <div style={{ fontSize: 11.5, color: "#94a3b8" }}>
              Cria o atalho <code>ComfyUI Studio.lnk</code> com o ícone oficial na sua Área de Trabalho apontando para o executável portátil.
            </div>
            <div>
              <button
                type="button"
                className="accent-btn"
                disabled={creatingShortcut}
                onClick={() => void handleCreateShortcut()}
              >
                {creatingShortcut ? "Criando atalho..." : "Criar Atalho na Área de Trabalho"}
              </button>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button onClick={onClose}>Fechar</button>
        </div>
      </div>
    </div>
  );
};
