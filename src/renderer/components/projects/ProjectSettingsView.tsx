import React, { useEffect, useMemo, useState } from "react";
import {
  BridgeStatus,
  ConnectedProjectConfig,
  getEffectiveOutfitCategories,
  LutCatalogItem,
  ProjectAppType,
  ProjectConnectionMode,
  ProjectFinishingConfig,
  ProjectOutfitCategoryDef,
  ProjectResolutionPolicy,
  sanitizeProjectSlug,
  StyleProfile,
  UpscalerCatalogItem
} from "../../../shared/types";
import { TOOLTIPS_PT_BR } from "../../data/tooltipsPtBr";
import { StudioTooltip } from "../common/StudioTooltip";
import { ProjectFinishingControls } from "./ProjectFinishingControls";

const APP_TYPE_OPTIONS: Array<{ value: ProjectAppType; label: string }> = [
  { value: "dark_ages_chronicle", label: "Dark Ages Chronicle" },
  { value: "renpy", label: "Ren'Py" },
  { value: "rpgmaker", label: "RPG Maker" },
  { value: "godot", label: "Godot" },
  { value: "unity", label: "Unity" },
  { value: "custom", label: "Outro / Customizado" }
];

const RMBG_OPTIONS = ["RMBG-2.0", "BiRefNet-HR", "BEN2", "RMBG-1.4"];

const POLICY_OPTIONS: Array<{
  value: ProjectResolutionPolicy;
  label: string;
  desc: string;
}> = [
  {
    value: "fallback_and_queue",
    label: "Fallback 0ms + Fila em Background (Recomendado)",
    desc: "Retorna o estado 'normal' aprovado em 0ms e enfileira a geração do slot exato sem travar o app."
  },
  {
    value: "on_demand",
    label: "Sob Demanda (Gera Imediatamente)",
    desc: "Se o slot ainda não existir, dispara a geração imediatamente na fila e aprova automaticamente a primeira variante."
  },
  {
    value: "approved_only",
    label: "Somente Aprovados (Sem GPU Automática)",
    desc: "Nunca dispara a GPU por chamadas externas; retorna oficial/fallback e marca pendência para revisão manual no Studio."
  }
];

interface ProjectSettingsViewProps {
  project: ConnectedProjectConfig;
  bridgeStatus: BridgeStatus | null;
  styles: StyleProfile[];
  availableSams: string[];
  availableUpscalers: string[];
  upscalersCatalog?: UpscalerCatalogItem[];
  availableLuts: string[];
  lutsCatalog: LutCatalogItem[];
  onSaved: (updated: ConnectedProjectConfig) => Promise<void>;
  onSyncMirror: () => Promise<void>;
  syncingMirror: boolean;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

export const ProjectSettingsView: React.FC<ProjectSettingsViewProps> = ({
  project,
  bridgeStatus,
  styles,
  availableSams,
  availableUpscalers,
  upscalersCatalog = [],
  availableLuts,
  lutsCatalog,
  onSaved,
  onSyncMirror,
  syncingMirror,
  onNotify,
  onError
}) => {
  const [name, setName] = useState(project.name);
  const [appType, setAppType] = useState<ProjectAppType>(project.appType);
  const [description, setDescription] = useState(project.description ?? "");
  const [defaultStyleId, setDefaultStyleId] = useState(project.defaultStyleId);
  const [defaultRmbgModel, setDefaultRmbgModel] = useState(project.defaultRmbgModel ?? "RMBG-2.0");
  const [defaultLutName, setDefaultLutName] = useState(project.defaultLutName ?? "");
  const [finishing, setFinishing] = useState<ProjectFinishingConfig>(project.finishing ?? {});
  const [resolutionPolicy, setResolutionPolicy] = useState<ProjectResolutionPolicy>(
    project.resolutionPolicy
  );
  const [mirrorDir, setMirrorDir] = useState(project.mirrorDir ?? "");
  const [connectionMode, setConnectionMode] = useState<ProjectConnectionMode>(
    project.connectionMode ?? (project.appType === "dark_ages_chronicle" ? "api_bridge" : "folder_sync")
  );
  const [projectRootDir, setProjectRootDir] = useState(project.projectRootDir ?? "");
  const [spritesDir, setSpritesDir] = useState(project.paths?.spritesDir ?? "");
  const [sceneryDir, setSceneryDir] = useState(project.paths?.sceneryDir ?? "");
  const [outfitCategories, setOutfitCategories] = useState<ProjectOutfitCategoryDef[]>(
    getEffectiveOutfitCategories(project)
  );
  const [newCatLabel, setNewCatLabel] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(project.name);
    setAppType(project.appType);
    setDescription(project.description ?? "");
    setDefaultStyleId(project.defaultStyleId);
    setDefaultRmbgModel(project.defaultRmbgModel ?? "RMBG-2.0");
    setDefaultLutName(project.defaultLutName ?? "");
    setFinishing(project.finishing ?? {});
    setResolutionPolicy(project.resolutionPolicy);
    setMirrorDir(project.mirrorDir ?? "");
    setConnectionMode(
      project.connectionMode ?? (project.appType === "dark_ages_chronicle" ? "api_bridge" : "folder_sync")
    );
    setProjectRootDir(project.projectRootDir ?? "");
    setSpritesDir(project.paths?.spritesDir ?? "");
    setSceneryDir(project.paths?.sceneryDir ?? "");
    setOutfitCategories(getEffectiveOutfitCategories(project));
  }, [project]);

  const lutOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ fileName: string; label: string }> = [];
    for (const item of lutsCatalog) {
      if (!seen.has(item.fileName)) {
        seen.add(item.fileName);
        list.push({ fileName: item.fileName, label: `${item.label} (${item.fileName})` });
      }
    }
    for (const fileName of availableLuts) {
      if (!seen.has(fileName)) {
        seen.add(fileName);
        list.push({ fileName, label: fileName });
      }
    }
    return list;
  }, [lutsCatalog, availableLuts]);

  const port = bridgeStatus?.port ?? 18189;
  const restBaseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}/ws?projectId=${encodeURIComponent(project.id)}`;

  const connectionSnippet = useMemo(() => {
    return JSON.stringify(
      {
        projectId: project.id,
        restBaseUrl,
        wsUrl,
        endpoints: {
          health: `${restBaseUrl}/api/v1/health`,
          sync: `POST ${restBaseUrl}/api/v1/projects/${project.id}/sync`,
          catalog: `GET ${restBaseUrl}/api/v1/projects/${project.id}/catalog`,
          resolve: `POST ${restBaseUrl}/api/v1/projects/${project.id}/resolve`,
          files: `GET ${restBaseUrl}/api/v1/projects/${project.id}/files/<fileName>`
        },
        mirrorManifest: mirrorDir.trim()
          ? `${mirrorDir.trim().replace(/[\\/]+$/, "")}\\studio_manifest.json`
          : null
      },
      null,
      2
    );
  }, [project.id, restBaseUrl, wsUrl, mirrorDir]);

  const handlePickMirrorDir = async () => {
    try {
      const picked = await window.studioAPI.projects.pickMirrorDir();
      if (picked) {
        setMirrorDir(picked);
      }
    } catch (err: any) {
      onError(err?.message ?? String(err));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const updated = await window.studioAPI.projects.upsert({
        id: project.id,
        name: name.trim(),
        appType,
        connectionMode,
        projectRootDir: projectRootDir.trim() || undefined,
        paths: {
          ...(project.paths ?? {}),
          projectRootDir: projectRootDir.trim() || undefined,
          mirrorDir: mirrorDir.trim() || undefined,
          spritesDir: spritesDir.trim() || undefined,
          sceneryDir: sceneryDir.trim() || undefined
        },
        taxonomy: {
          ...(project.taxonomy ?? {}),
          outfitCategories
        },
        description: description.trim(),
        defaultStyleId,
        defaultRmbgModel: defaultRmbgModel.trim(),
        defaultLutName: defaultLutName.trim(),
        finishing,
        resolutionPolicy,
        mirrorDir: mirrorDir.trim()
      });
      await onSaved(updated);
      onNotify(`Configurações do projeto "${updated.name}" salvas!`);
    } catch (err: any) {
      onError(err?.message ?? String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(connectionSnippet);
      onNotify("Snippet de conexão copiado para a área de transferência!");
    } catch {
      onError("Não foi possível copiar para a área de transferência.");
    }
  };

  return (
    <div className="proj-settings-grid">
      {/* === FORMULÁRIO DE CONFIGURAÇÃO DO PROJETO === */}
      <form className="section-card" onSubmit={(e) => void handleSave(e)}>
        <div className="section-header">
          <span className="section-title">Configurações do Projeto</span>
          <button type="submit" className="small primary" disabled={saving}>
            {saving ? "Salvando..." : "Salvar Configurações"}
          </button>
        </div>

        <div className="row-2">
          <div className="field">
            <label>Nome do Projeto</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>Tipo de App / Engine</label>
            <select value={appType} onChange={(e) => setAppType(e.target.value as ProjectAppType)}>
              {APP_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <label>Descrição Opcional</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Resumo do projeto conectado"
          />
        </div>

        <div className="row-3">
          <div className="field">
            <label>Estilo Padrão</label>
            <select
              value={defaultStyleId}
              onChange={(e) => setDefaultStyleId(e.target.value)}
            >
              {styles.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} [{s.family.toUpperCase()}]
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>RMBG Padrão (Sprites)</label>
            <select
              value={defaultRmbgModel}
              onChange={(e) => setDefaultRmbgModel(e.target.value)}
            >
              {RMBG_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>LUT .cube Padrão</label>
            <select
              value={defaultLutName}
              onChange={(e) => setDefaultLutName(e.target.value)}
            >
              <option value="">Sem LUT padrão</option>
              {lutOptions.map((item) => (
                <option key={item.fileName} value={item.fileName}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <ProjectFinishingControls
          value={finishing}
          onChange={setFinishing}
          availableSams={availableSams}
          availableUpscalers={availableUpscalers}
          upscalersCatalog={upscalersCatalog}
          availableLuts={availableLuts}
          lutsCatalog={lutsCatalog}
        />

        <div className="field">
          <StudioTooltip title={TOOLTIPS_PT_BR.proj_policy.title} text={TOOLTIPS_PT_BR.proj_policy.text}>
            <label>Política de Resolução da Bridge API</label>
          </StudioTooltip>
          <div className="proj-policy-list">
            {POLICY_OPTIONS.map((opt) => (
              <label
                key={opt.value}
                className={`proj-policy-option ${resolutionPolicy === opt.value ? "active" : ""}`}
              >
                <input
                  type="radio"
                  name="resolutionPolicy"
                  checked={resolutionPolicy === opt.value}
                  onChange={() => setResolutionPolicy(opt.value)}
                />
                <div>
                  <strong>{opt.label}</strong>
                  <span>{opt.desc}</span>
                </div>
              </label>
            ))}
          </div>
        </div>

        <div className="field">
          <StudioTooltip title={TOOLTIPS_PT_BR.proj_mirror_dir.title} text={TOOLTIPS_PT_BR.proj_mirror_dir.text}>
            <label>Pasta de Espelhamento Local 0ms (mirrorDir + studio_manifest.json)</label>
          </StudioTooltip>
          <div className="proj-mirror-row">
            <input
              type="text"
              value={mirrorDir}
              onChange={(e) => setMirrorDir(e.target.value)}
              placeholder="Ex.: C:\Path\To\YourGame\assets\studio_mirror"
            />
            <button type="button" className="small" onClick={() => void handlePickMirrorDir()}>
              Escolher Pasta
            </button>
            <button
              type="button"
              className="small accent-btn"
              disabled={syncingMirror || (!project.mirrorDir && !project.projectRootDir)}
              onClick={() => void onSyncMirror()}
              title="Salve primeiro se acabou de alterar os caminhos"
            >
              {syncingMirror ? "Sincronizando..." : "Sincronizar Espelho Agora"}
            </button>
          </div>
          <div className="proj-muted-hint">
            Sempre que você aprovar uma imagem como ★ Oficial, o Studio copia o arquivo e atualiza{" "}
            <code>studio_manifest.json</code> para o app externo carregar em 0ms mesmo com o Studio fechado.
          </div>
        </div>

        {/* Conector Universal & Taxonomia de Roupas (V1.3.3) */}
        <div className="proj-finishing-box">
          <div className="proj-finishing-head">
            <strong>🔌 Conector Universal &amp; Taxonomia de Roupas</strong>
            <button
              type="button"
              className="small accent-btn"
              disabled={!project.projectRootDir}
              onClick={async () => {
                try {
                  const res = await window.studioAPI.projects.exportProjectManifest(project.id);
                  onNotify(`Manifesto salvo em ${res.manifestPath}!`);
                } catch (err: any) {
                  onError(err?.message ?? String(err));
                }
              }}
              title="Grava comfyui-studio.project.json na pasta raiz do projeto"
            >
              Salvar comfyui-studio.project.json
            </button>
          </div>

          <div className="row-2">
            <div className="field">
              <label>Modo de Conexão</label>
              <select
                value={connectionMode}
                onChange={(e) => setConnectionMode(e.target.value as ProjectConnectionMode)}
              >
                <option value="api_bridge">API em Tempo Real (REST + WebSocket :18189)</option>
                <option value="folder_sync">Pasta Direta (Ren'Py / RPG Maker / Godot / Unity)</option>
              </select>
            </div>
            <div className="field">
              <label>Pasta Raiz do Projeto (projectRootDir)</label>
              <input
                type="text"
                value={projectRootDir}
                onChange={(e) => setProjectRootDir(e.target.value)}
                placeholder="Ex.: C:\Path\To\YourGame"
              />
            </div>
          </div>

          <div className="row-2">
            <div className="field">
              <label>Pasta de Sprites (folder_sync)</label>
              <input
                type="text"
                value={spritesDir}
                onChange={(e) => setSpritesDir(e.target.value)}
                placeholder="Ex.: game/images/sprites ou assets/characters"
              />
            </div>
            <div className="field">
              <label>Pasta de Cenários (folder_sync)</label>
              <input
                type="text"
                value={sceneryDir}
                onChange={(e) => setSceneryDir(e.target.value)}
                placeholder="Ex.: game/images/bg ou assets/rooms"
              />
            </div>
          </div>

          <div className="field">
            <StudioTooltip
              title={TOOLTIPS_PT_BR.proj_outfit_category.title}
              text={TOOLTIPS_PT_BR.proj_outfit_category.text}
            >
              <label>Categorias / Abas de Roupas ({outfitCategories.length})</label>
            </StudioTooltip>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
              {outfitCategories.map((cat) => (
                <span
                  key={cat.id}
                  className="proj-category-badge"
                  style={cat.color ? { borderColor: cat.color, color: cat.color } : undefined}
                >
                  {cat.label} ({cat.id})
                  <button
                    type="button"
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "inherit",
                      cursor: "pointer",
                      marginLeft: 4,
                      padding: 0
                    }}
                    onClick={() =>
                      setOutfitCategories((prev) => prev.filter((c) => c.id !== cat.id))
                    }
                    title="Remover categoria"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                type="text"
                value={newCatLabel}
                onChange={(e) => setNewCatLabel(e.target.value)}
                placeholder="Nova categoria (ex.: Gala, Armadura...)"
              />
              <button
                type="button"
                className="small"
                onClick={() => {
                  const clean = newCatLabel.trim();
                  if (!clean) return;
                  const id = sanitizeProjectSlug(clean, `cat_${Date.now().toString(36)}`);
                  if (!outfitCategories.some((c) => c.id === id)) {
                    setOutfitCategories((prev) => [...prev, { id, label: clean, color: "#6366f1" }]);
                  }
                  setNewCatLabel("");
                }}
              >
                + Adicionar Categoria
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* === CARTÃO: COMO CONECTAR UM APP EXTERNO === */}
      <div className="section-card">
        <div className="section-header">
          <span className="section-title">Como Conectar um App Externo</span>
          <button
            type="button"
            className="small primary"
            onClick={() => void handleCopySnippet()}
          >
            Copiar Snippet de Conexão
          </button>
        </div>

        <div className="proj-connect-kv">
          <div>
            <span className="proj-sub-label">Project ID</span>
            <code>{project.id}</code>
          </div>
          <div>
            <span className="proj-sub-label">URL REST (Local Loopback)</span>
            <code>{restBaseUrl}</code>
          </div>
          <div>
            <span className="proj-sub-label">URL WebSocket (Eventos em Tempo Real)</span>
            <code>{wsUrl}</code>
          </div>
          <div>
            <span className="proj-sub-label">Status da Bridge</span>
            <span className={`studio-pill ${bridgeStatus?.running ? "ok" : "danger"}`}>
              <span className={`status-dot ${bridgeStatus?.running ? "online" : "offline"}`} />
              {bridgeStatus?.running
                ? `Online :${port} · ${bridgeStatus.wsClients} cliente(s) WS`
                : bridgeStatus?.lastError || "Offline"}
            </span>
          </div>
        </div>

        <div className="field">
          <label>JSON / Endpoints Prontos</label>
          <textarea className="mono" rows={13} readOnly value={connectionSnippet} />
        </div>

        <div className="proj-muted-hint">
          O servidor Bridge escuta exclusivamente em <code>127.0.0.1</code> (100% compatível com o modo Offline / Air-Gap).
        </div>
      </div>
    </div>
  );
};
