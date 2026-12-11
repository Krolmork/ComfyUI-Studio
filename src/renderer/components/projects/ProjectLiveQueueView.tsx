import React, { useMemo, useState } from "react";
import type { BridgeJobRecord } from "../../../shared/types";

interface ProjectLiveQueueViewProps {
  jobs: BridgeJobRecord[];
  activeProjectId: string;
  onRefreshJobs: () => Promise<void>;
}

const STATUS_LABELS: Record<BridgeJobRecord["status"], string> = {
  queued: "Na fila",
  running: "Executando",
  completed: "Concluído",
  failed: "Falhou",
  cancelled: "Cancelado"
};

export const ProjectLiveQueueView: React.FC<ProjectLiveQueueViewProps> = ({
  jobs,
  activeProjectId,
  onRefreshJobs
}) => {
  const [sourceFilter, setSourceFilter] = useState<"all" | "external_api" | "studio_ui">("all");
  const [onlyCurrentProject, setOnlyCurrentProject] = useState(false);

  const filtered = useMemo(() => {
    return jobs.filter((job) => {
      if (onlyCurrentProject && activeProjectId && job.projectId !== activeProjectId) {
        return false;
      }
      if (sourceFilter !== "all" && job.source !== sourceFilter) {
        return false;
      }
      return true;
    });
  }, [jobs, sourceFilter, onlyCurrentProject, activeProjectId]);

  const runningJobs = useMemo(
    () => filtered.filter((j) => j.status === "running"),
    [filtered]
  );
  const queuedJobs = useMemo(
    () => filtered.filter((j) => j.status === "queued"),
    [filtered]
  );
  const historyJobs = useMemo(
    () => filtered.filter((j) => j.status !== "running" && j.status !== "queued"),
    [filtered]
  );

  return (
    <div className="proj-queue-view">
      <div className="proj-queue-toolbar">
        <div className="mode-segmented" role="tablist" aria-label="Filtro de origem da fila">
          <button
            type="button"
            className={`mode-seg-btn ${sourceFilter === "all" ? "active" : ""}`}
            onClick={() => setSourceFilter("all")}
          >
            Todos ({jobs.length})
          </button>
          <button
            type="button"
            className={`mode-seg-btn ${sourceFilter === "external_api" ? "active" : ""}`}
            onClick={() => setSourceFilter("external_api")}
          >
            API Externa ({jobs.filter((j) => j.source === "external_api").length})
          </button>
          <button
            type="button"
            className={`mode-seg-btn ${sourceFilter === "studio_ui" ? "active" : ""}`}
            onClick={() => setSourceFilter("studio_ui")}
          >
            Studio UI ({jobs.filter((j) => j.source === "studio_ui").length})
          </button>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <label className="checkbox-row" style={{ margin: 0, fontSize: 12 }}>
            <input
              type="checkbox"
              checked={onlyCurrentProject}
              onChange={(e) => setOnlyCurrentProject(e.target.checked)}
            />
            <span>Apenas projeto selecionado</span>
          </label>
          <button type="button" className="small" onClick={() => void onRefreshJobs()}>
            ↻ Atualizar Fila
          </button>
        </div>
      </div>

      {/* === EM EXECUÇÃO === */}
      <div className="section-card">
        <div className="section-header">
          <span className="section-title">Em Execução Agora ({runningJobs.length})</span>
        </div>
        {runningJobs.length === 0 ? (
          <div className="proj-muted-hint">Nenhuma geração em execução no ComfyUI neste momento.</div>
        ) : (
          <div className="proj-queue-cards">
            {runningJobs.map((job) => (
              <div key={job.jobId} className="proj-job-active-card">
                <div className="proj-job-active-top">
                  <div>
                    <strong>
                      {job.projectId} / {job.entityId}
                    </strong>{" "}
                    <span className="proj-pill">{job.slotKey}</span>{" "}
                    <span className="proj-pill">{job.mode}</span>
                  </div>
                  <span className={`proj-source-badge ${job.source}`}>
                    {job.source === "external_api" ? "API Externa" : "Studio UI"}
                  </span>
                </div>
                <div className="proj-progress-track">
                  <div
                    className="proj-progress-fill"
                    style={{ width: `${Math.max(5, job.progress)}%` }}
                  />
                </div>
                <div className="proj-job-active-foot">
                  <span>{job.stage || "Processando..."}</span>
                  <strong>{job.progress}%</strong>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* === AGUARDANDO NA FILA === */}
      {queuedJobs.length > 0 && (
        <div className="section-card">
          <div className="section-header">
            <span className="section-title">Aguardando na Fila ({queuedJobs.length})</span>
          </div>
          <div className="proj-queue-table-wrap">
            <table className="proj-queue-table">
              <thead>
                <tr>
                  <th>Origem</th>
                  <th>Projeto</th>
                  <th>Entidade / Slot</th>
                  <th>Modo</th>
                  <th>Solicitado</th>
                </tr>
              </thead>
              <tbody>
                {queuedJobs.map((job) => (
                  <tr key={job.jobId}>
                    <td>
                      <span className={`proj-source-badge ${job.source}`}>
                        {job.source === "external_api" ? "API Externa" : "Studio UI"}
                      </span>
                    </td>
                    <td><code>{job.projectId}</code></td>
                    <td>
                      <strong>{job.entityId}</strong> · <code>{job.slotKey}</code>
                    </td>
                    <td>{job.mode}</td>
                    <td>{new Date(job.requestedAt).toLocaleTimeString("pt-BR")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* === HISTÓRICO RECENTE === */}
      <div className="section-card" style={{ flex: 1, minHeight: 0 }}>
        <div className="section-header">
          <span className="section-title">Histórico Recente ({historyJobs.length})</span>
        </div>
        {historyJobs.length === 0 ? (
          <div className="proj-muted-hint">
            Nenhum job finalizado ainda nesta sessão. Os pedidos da API externa e da aba Projetos aparecerão aqui em tempo real.
          </div>
        ) : (
          <div className="proj-queue-table-wrap">
            <table className="proj-queue-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Origem</th>
                  <th>Projeto</th>
                  <th>Entidade / Slot</th>
                  <th>Modo</th>
                  <th>Horário</th>
                  <th>Detalhes / Erro</th>
                </tr>
              </thead>
              <tbody>
                {historyJobs.map((job) => (
                  <tr key={job.jobId}>
                    <td>
                      <span className={`proj-job-status ${job.status}`}>
                        {STATUS_LABELS[job.status] || job.status}
                      </span>
                    </td>
                    <td>
                      <span className={`proj-source-badge ${job.source}`}>
                        {job.source === "external_api" ? "API Externa" : "Studio UI"}
                      </span>
                    </td>
                    <td><code>{job.projectId}</code></td>
                    <td>
                      <strong>{job.entityId}</strong> · <code>{job.slotKey}</code>
                    </td>
                    <td>{job.mode}</td>
                    <td>
                      {new Date(job.finishedAt || job.requestedAt).toLocaleTimeString("pt-BR")}
                    </td>
                    <td className="proj-job-detail-cell">
                      {job.error ? (
                        <span className="proj-error-inline" title={job.error}>
                          {job.error}
                        </span>
                      ) : job.resultFileName ? (
                        <code title={job.resultFileName}>{job.resultFileName}</code>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
