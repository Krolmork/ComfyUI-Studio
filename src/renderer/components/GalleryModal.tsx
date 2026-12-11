import React, { useCallback, useEffect, useState } from "react";
import {
  GalleryEntry,
  GalleryListResult,
  ModelFamily
} from "../../shared/types";
import { ImageContextMenu } from "./common/ImageContextMenu";
import { ImageLightboxModal, LightboxImageItem } from "./common/ImageLightboxModal";
import { useI18n } from "../i18n";

interface Props {
  onClose: () => void;
  onRestoreEntry: (entry: GalleryEntry) => void;
  onSendToImg2Img: (entry: GalleryEntry) => Promise<void>;
  onGalleryChanged: () => void;
}

export const GalleryModal: React.FC<Props> = ({
  onClose,
  onRestoreEntry,
  onSendToImg2Img,
  onGalleryChanged
}) => {
  const { lang, bi } = useI18n();
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [characterId, setCharacterId] = useState("");
  const [styleId, setStyleId] = useState("");
  const [family, setFamily] = useState<ModelFamily | "">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<GalleryListResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [selected, setSelected] = useState<GalleryEntry | null>(null);
  const [checkerboard, setCheckerboard] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmTrashId, setConfirmTrashId] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    entry: GalleryEntry;
    index: number;
  } | null>(null);

  const loadPage = useCallback(
    async (targetPage = page) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await window.studioAPI.galleryList({
          favoritesOnly,
          characterId: characterId || undefined,
          styleId: styleId || undefined,
          family,
          search: search.trim() || undefined,
          page: targetPage,
          pageSize: 36
        });
        setData(res);
        setSelected((prev) => {
          if (!prev) return res.items[0] ?? null;
          return res.items.find((i) => i.id === prev.id) ?? res.items[0] ?? null;
        });
      } catch (err: any) {
        setErrorMsg(err?.message ?? String(err));
      } finally {
        setLoading(false);
      }
    },
    [favoritesOnly, characterId, styleId, family, search, page]
  );

  useEffect(() => {
    void loadPage(page);
  }, [loadPage, page]);

  const handleScanOutput = async () => {
    setScanning(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await window.studioAPI.galleryScanOutput(300);
      if (!res.dirExists) {
        setErrorMsg(
          bi(
            `ComfyUI output folder not found: ${res.outputDir}. Adjust it in Network / Settings.`,
            `Pasta output do ComfyUI não encontrada: ${res.outputDir}. Ajuste em Rede / Configurações.`
          )
        );
      } else {
        setNotice(
          bi(
            `Scan complete: ${res.scannedFiles} PNG(s) checked, ${res.importedCount} new imported!`,
            `Varredura concluída: ${res.scannedFiles} PNG(s) verificados, ${res.importedCount} novo(s) importado(s)!`
          )
        );
        setPage(1);
        await loadPage(1);
        onGalleryChanged();
      }
    } catch (err: any) {
      setErrorMsg(err?.message ?? String(err));
    } finally {
      setScanning(false);
    }
  };

  const handleToggleFav = async (entry: GalleryEntry) => {
    const updated = await window.studioAPI.galleryToggleFavorite(entry.id);
    if (!updated) return;
    setData((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((it) => (it.id === updated.id ? updated : it))
          }
        : prev
    );
    if (selected?.id === updated.id) {
      setSelected(updated);
    }
    onGalleryChanged();
  };

  const handleDelete = async (entry: GalleryEntry, trashFile: boolean) => {
    setErrorMsg(null);
    const res = await window.studioAPI.galleryDelete(entry.id, trashFile);
    setConfirmTrashId(null);
    if (res.removed) {
      setNotice(
        res.trashedFile
          ? bi(
              `"${entry.filename}" removed from history and moved to Windows Recycle Bin.`,
              `"${entry.filename}" removido do histórico e movido para a Lixeira do Windows.`
            )
          : bi(
              `"${entry.filename}" removed from history (file kept on disk).`,
              `"${entry.filename}" removido do histórico (arquivo mantido no disco).`
            )
      );
      await loadPage(page);
      onGalleryChanged();
    }
  };

  const handleExport = async (entry: GalleryEntry, stripMetadata: boolean) => {
    if (!entry.previewUrl) return;
    setErrorMsg(null);
    const res = await window.studioAPI.exportImage({
      imageUrl: entry.previewUrl,
      defaultFilename: entry.filename,
      stripMetadata
    });
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    if (res.saved) {
      setNotice(
        stripMetadata
          ? bi(
              `Clean PNG exported without metadata (${res.strippedChunks ?? 0} chunks removed)!`,
              `PNG limpo exportado sem metadados (${res.strippedChunks ?? 0} chunks removidos)!`
            )
          : bi("Original PNG saved successfully!", "PNG original salvo com sucesso!")
      );
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal gallery-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span>{bi("Permanent Gallery (Disk History)", "Galeria Permanente (Histórico em Disco)")}</span>
            {data && (
              <span className="guide-badge">
                {bi(`${data.total} image(s)`, `${data.total} imagem(ns)`)}
              </span>
            )}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="small primary"
              disabled={scanning}
              onClick={() => void handleScanOutput()}
              title={bi(
                "Reads only PNG metadata (tEXt/iTXt, zero pixels in RAM) from the last 300 files in ComfyUI's output folder",
                "Lê apenas metadados PNG (tEXt/iTXt, zero pixels na RAM) dos últimos 300 arquivos da pasta output do ComfyUI"
              )}
            >
              {scanning
                ? bi("Importing...", "Importando...")
                : bi("Import ComfyUI PNGs (output/)", "Importar PNGs do ComfyUI (output/)")}
            </button>
            <button className="small" onClick={onClose}>
              {bi("Close", "Fechar")}
            </button>
          </div>
        </div>

        {/* Barra de Filtros */}
        <div className="gallery-filter-bar">
          <button
            type="button"
            className={`small ${favoritesOnly ? "primary" : ""}`}
            onClick={() => {
              setFavoritesOnly((v) => !v);
              setPage(1);
            }}
          >
            {favoritesOnly
              ? bi("★ Favorites Only (ON)", "★ Só Favoritas (ON)")
              : bi("☆ Favorites Only", "☆ Só Favoritas")}
          </button>

          <select
            value={characterId}
            onChange={(e) => {
              setCharacterId(e.target.value);
              setPage(1);
            }}
            style={{ width: 165 }}
          >
            <option value="">{bi("All Characters", "Todos Personagens")}</option>
            {(data?.availableCharacters ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={styleId}
            onChange={(e) => {
              setStyleId(e.target.value);
              setPage(1);
            }}
            style={{ width: 185 }}
          >
            <option value="">{bi("All Styles", "Todos Estilos")}</option>
            {(data?.availableStyles ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            value={family}
            onChange={(e) => {
              setFamily(e.target.value as ModelFamily | "");
              setPage(1);
            }}
            style={{ width: 130 }}
          >
            <option value="">{bi("All Families", "Todas Famílias")}</option>
            <option value="anima">Anima DiT</option>
            <option value="zimage">Z-Image Turbo</option>
            <option value="qwen_edit">Qwen Edit (GGUF)</option>
            <option value="illustrious">Illustrious</option>
            <option value="noobai">NoobAI</option>
            <option value="pony">Pony</option>
            <option value="sdxl">SDXL</option>
          </select>

          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={bi(
              "Search prompt, checkpoint, or file...",
              "Buscar no prompt, checkpoint ou arquivo..."
            )}
            style={{ flex: 1, minWidth: 180 }}
          />
        </div>

        {notice && (
          <div style={{ padding: "6px 14px 0 14px" }}>
            <div className="ok-banner">{notice}</div>
          </div>
        )}
        {errorMsg && (
          <div style={{ padding: "6px 14px 0 14px" }}>
            <div className="error-banner">{errorMsg}</div>
          </div>
        )}

        <div className="gallery-modal-body">
          {/* Grid Responsivo Paginado */}
          <div className="gallery-grid-col">
            {loading && !data ? (
              <div className="gallery-empty">{bi("Loading history...", "Carregando histórico...")}</div>
            ) : !data || data.items.length === 0 ? (
              <div className="gallery-empty">
                <strong>
                  {bi(
                    "No images found for the current filters.",
                    "Nenhuma imagem encontrada para os filtros atuais."
                  )}
                </strong>
                <span>
                  {bi("Generate images in Studio or click ", "Gere imagens no Studio ou clique em ")}
                  <em>
                    &quot;{bi("Import ComfyUI PNGs (output/)", "Importar PNGs do ComfyUI (output/)")}&quot;
                  </em>
                  {bi(
                    " to import your previous generations with metadata!",
                    " para importar suas gerações anteriores com metadados!"
                  )}
                </span>
              </div>
            ) : (
              <div className="gallery-grid">
                {data.items.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className={`gallery-card ${selected?.id === entry.id ? "selected" : ""}`}
                    onClick={() => {
                      setSelected(entry);
                      setCheckerboard(Boolean(entry.isSpriteCutout));
                      setConfirmTrashId(null);
                    }}
                    onDoubleClick={() => {
                      if (entry.previewUrl) setLightboxIndex(idx);
                    }}
                    onContextMenu={(e) => {
                      if (!entry.previewUrl) return;
                      e.preventDefault();
                      setSelected(entry);
                      setContextMenu({ x: e.clientX, y: e.clientY, entry, index: idx });
                    }}
                    title={bi(
                      "Double-click: Fullscreen · Right-click: Actions menu",
                      "Duplo clique: Tela Cheia · Botão direito: Menu de ações"
                    )}
                  >
                    <img
                      src={entry.previewUrl}
                      alt={entry.filename}
                      loading="lazy"
                      decoding="async"
                    />
                    <button
                      type="button"
                      className={`gallery-fav-btn ${entry.favorite ? "fav" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleFav(entry);
                      }}
                      title={
                        entry.favorite
                          ? bi("Remove from favorites", "Remover dos favoritos")
                          : bi("Mark as favorite", "Marcar como favorita")
                      }
                    >
                      {entry.favorite ? "★" : "☆"}
                    </button>
                    <div className="gallery-card-badges">
                      {entry.isSpriteCutout && <span className="g-pill sprite">Sprite</span>}
                      {entry.family && <span className="g-pill">{entry.family.toUpperCase()}</span>}
                    </div>
                    <div className="gallery-card-foot" title={entry.filename}>
                      {entry.characterName || entry.filename}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {data && data.totalPages > 1 && (
              <div className="gallery-pagination">
                <button
                  type="button"
                  className="small"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  {bi("← Previous", "← Anterior")}
                </button>
                <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
                  {bi("Page", "Página")} <strong>{data.page}</strong> {bi("of", "de")}{" "}
                  <strong>{data.totalPages}</strong> ({data.total} {bi("items", "itens")})
                </span>
                <button
                  type="button"
                  className="small"
                  disabled={page >= data.totalPages}
                  onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                >
                  {bi("Next →", "Próxima →")}
                </button>
              </div>
            )}
          </div>

          {/* Painel Lateral de Detalhes */}
          <div className="gallery-detail-col">
            {!selected ? (
              <div className="gallery-empty">
                {bi(
                  "Select an image on the left to view its technical sheet.",
                  "Selecione uma imagem à esquerda para ver a ficha técnica."
                )}
              </div>
            ) : (
              <>
                <div
                  className={`gallery-detail-preview ${checkerboard ? "checkerboard" : ""}`}
                  onDoubleClick={() => {
                    if (!data || !selected) return;
                    const idx = data.items.findIndex((i) => i.id === selected.id);
                    if (idx >= 0) setLightboxIndex(idx);
                  }}
                  onContextMenu={(e) => {
                    if (!data || !selected?.previewUrl) return;
                    e.preventDefault();
                    const idx = Math.max(0, data.items.findIndex((i) => i.id === selected.id));
                    setContextMenu({ x: e.clientX, y: e.clientY, entry: selected, index: idx });
                  }}
                  title={bi(
                    "Double-click: Fullscreen · Right-click: Actions menu",
                    "Duplo clique: Tela Cheia · Botão direito: Menu de ações"
                  )}
                >
                  <button
                    type="button"
                    className={`small viewer-pill gallery-bg-toggle ${checkerboard ? "active" : ""}`}
                    onClick={() => setCheckerboard((v) => !v)}
                  >
                    {bi("Background:", "Fundo:")}{" "}
                    {checkerboard ? bi("Checkerboard", "Xadrez") : bi("Dark", "Escuro")}
                  </button>
                  <img src={selected.previewUrl} alt={selected.filename} />
                </div>

                {/* 5 Ações de 1 Clique */}
                <div className="gallery-detail-actions">
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      onRestoreEntry(selected);
                      onClose();
                    }}
                  >
                    {bi(
                      "1. Reload Prompt, Parameters & Seed",
                      "1. Recarregar Prompt, Parâmetros & Seed"
                    )}
                  </button>

                  <button
                    type="button"
                    className="accent-btn"
                    onClick={async () => {
                      await onSendToImg2Img(selected);
                      onClose();
                    }}
                  >
                    {bi("2. Send to IMG2IMG / Inpaint", "2. Enviar p/ IMG2IMG / Inpaint")}
                  </button>

                  <div className="row-2">
                    <button
                      type="button"
                      className="small"
                      onClick={() => void handleExport(selected, false)}
                    >
                      {bi("3. Save Original PNG", "3. Salvar PNG Original")}
                    </button>
                    <button
                      type="button"
                      className="small"
                      onClick={() => void handleExport(selected, true)}
                    >
                      {bi("Export Clean PNG", "Exportar PNG Limpo")}
                    </button>
                  </div>

                  <div className="row-2">
                    <button
                      type="button"
                      className="small"
                      onClick={() => void handleToggleFav(selected)}
                    >
                      4.{" "}
                      {selected.favorite
                        ? bi("★ Unfavorite", "★ Desfavoritar")
                        : bi("☆ Favorite", "☆ Favoritar")}
                    </button>
                    <button
                      type="button"
                      className="small"
                      onClick={() => void handleDelete(selected, false)}
                    >
                      {bi("5. Remove from History", "5. Remover do Histórico")}
                    </button>
                  </div>

                  {selected.localPath && (
                    confirmTrashId === selected.id ? (
                      <div className="lora-missing-bar">
                        <span className="lora-missing-hint">
                          {bi(
                            "Move actual file to Windows Recycle Bin?",
                            "Mover arquivo real para a Lixeira do Windows?"
                          )}
                        </span>
                        <div style={{ display: "flex", gap: 4 }}>
                          <button
                            type="button"
                            className="small lora-clean-btn"
                            onClick={() => void handleDelete(selected, true)}
                          >
                            {bi("Confirm Recycle Bin", "Confirmar Lixeira")}
                          </button>
                          <button
                            type="button"
                            className="small"
                            onClick={() => setConfirmTrashId(null)}
                          >
                            {bi("Cancel", "Cancelar")}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="small lora-clean-btn"
                        onClick={() => setConfirmTrashId(selected.id)}
                      >
                        {bi("Move File to Windows Recycle Bin", "Mover Arquivo p/ Lixeira do Windows")}
                      </button>
                    )
                  )}
                </div>

                {/* Ficha Técnica Completa */}
                <div className="gallery-tech-sheet">
                  <div className="gallery-tech-row">
                    <strong>{bi("File:", "Arquivo:")}</strong>{" "}
                    {selected.subfolder ? `${selected.subfolder}/` : ""}
                    {selected.filename}
                  </div>
                  <div className="gallery-tech-row">
                    <strong>{bi("Source:", "Origem:")}</strong>{" "}
                    {selected.source === "studio"
                      ? "ComfyUI Studio"
                      : bi("Imported (output/)", "Importado (output/)")}{" "}
                    · {new Date(selected.createdAt).toLocaleString(lang === "en" ? "en-US" : "pt-BR")}
                  </div>
                  {selected.unetName && (
                    <div className="gallery-tech-row">
                      <strong>{bi("Anima Model (UNET):", "Modelo Anima (UNET):")}</strong>{" "}
                      {selected.unetName}
                    </div>
                  )}
                  {selected.textEncoderName && (
                    <div className="gallery-tech-row">
                      <strong>Text Encoder:</strong> {selected.textEncoderName}
                    </div>
                  )}
                  {selected.checkpoint && !selected.unetName && (
                    <div className="gallery-tech-row">
                      <strong>Checkpoint:</strong> {selected.checkpoint}
                    </div>
                  )}
                  <div className="gallery-tech-row">
                    <strong>Params:</strong>{" "}
                    {selected.width && selected.height ? `${selected.width}×${selected.height}` : "?"} ·{" "}
                    {selected.steps ?? "?"}st · CFG {selected.cfg ?? "?"} · {selected.sampler ?? "?"} /{" "}
                    {selected.scheduler ?? "?"}
                  </div>
                  <div className="gallery-tech-row">
                    <strong>Seed:</strong> {selected.seed ?? "?"} · <strong>VAE:</strong>{" "}
                    {selected.vaeName ?? "baked"}
                    {selected.isVPred ? " · V-Pred" : ""}
                  </div>
                  {(selected.styleName || selected.characterName || selected.outfitName) && (
                    <div className="gallery-tech-row">
                      <strong>{bi("Profiles:", "Fichas:")}</strong>{" "}
                      {[selected.styleName, selected.characterName, selected.outfitName, selected.sceneName]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  )}
                  {selected.loras && selected.loras.length > 0 && (
                    <div className="gallery-tech-row">
                      <strong>LoRAs:</strong>{" "}
                      {selected.loras.map((l) => `${l.name} (${l.strengthModel})`).join(", ")}
                    </div>
                  )}
                  {selected.filmGrain?.enabled && (
                    <div className="gallery-tech-row">
                      <strong>Film Grain:</strong> {bi("Intensity", "Intensidade")}{" "}
                      {selected.filmGrain.intensity.toFixed(2)}
                    </div>
                  )}
                  {selected.crossEngineDetailer?.enabled && (
                    <div className="gallery-tech-row">
                      <strong>{bi("Cross-Engine SDXL Detailer:", "Detailer Cross-Engine SDXL:")}</strong>{" "}
                      {selected.crossEngineDetailer.checkpointName}
                      {selected.crossEngineDetailer.twoPass ? bi(" · 2 Passes", " · 2 Passes") : ""}
                      {selected.crossEngineDetailer.useDmd2Lora ? " · DMD2 4-Step" : ""}
                    </div>
                  )}
                  {selected.positivePrompt && (
                    <div className="field" style={{ marginTop: 4 }}>
                      <label>{bi("Positive Prompt", "Prompt Positivo")}</label>
                      <textarea className="mono" readOnly value={selected.positivePrompt} style={{ minHeight: 62 }} />
                    </div>
                  )}
                  {selected.negativePrompt && (
                    <div className="field">
                      <label>{bi("Negative Prompt", "Prompt Negativo")}</label>
                      <textarea className="mono" readOnly value={selected.negativePrompt} style={{ minHeight: 46 }} />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {lightboxIndex !== null && data && data.items.length > 0 && (
        <ImageLightboxModal
          items={data.items.map((item): LightboxImageItem => ({
            url: item.previewUrl || "",
            filename: item.filename,
            title: item.characterName ? `${item.characterName} · ${item.filename}` : item.filename,
            seed: item.seed,
            engine: item.family?.toUpperCase(),
            width: item.width,
            height: item.height,
            prompt: item.positivePrompt,
            isSprite: Boolean(item.isSpriteCutout),
            localPathOrUrl: item.localPath || item.previewUrl,
            onOpenInStudio: () => {
              onRestoreEntry(item);
              onClose();
            }
          }))}
          initialIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onNotify={(msg) => setNotice(msg)}
          onError={(msg) => setErrorMsg(msg)}
        />
      )}

      {contextMenu && (
        <ImageContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          context="gallery"
          imageUrl={contextMenu.entry.previewUrl || ""}
          filename={contextMenu.entry.filename}
          localPathOrUrl={contextMenu.entry.localPath || contextMenu.entry.previewUrl}
          prompt={contextMenu.entry.positivePrompt}
          seed={contextMenu.entry.seed}
          onClose={() => setContextMenu(null)}
          onViewFullscreen={() => setLightboxIndex(contextMenu.index)}
          onSendToImg2Img={async () => {
            await onSendToImg2Img(contextMenu.entry);
            onClose();
          }}
          onDelete={() => handleDelete(contextMenu.entry, false)}
          onNotify={(msg) => setNotice(msg)}
          onError={(msg) => setErrorMsg(msg)}
        />
      )}
    </div>
  );
};
