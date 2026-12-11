import React, { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n";

export interface LightboxImageItem {
  url: string;
  filename: string;
  title?: string;
  seed?: number;
  engine?: string;
  width?: number;
  height?: number;
  prompt?: string;
  isOfficial?: boolean;
  isSprite?: boolean;
  localPathOrUrl?: string;
  canApprove?: boolean;
  onApprove?: () => void | Promise<void>;
  onOpenInStudio?: () => void | Promise<void>;
}

interface ImageLightboxModalProps {
  items: LightboxImageItem[];
  initialIndex?: number;
  onClose: () => void;
  onNotify?: (msg: string) => void;
  onError?: (msg: string) => void;
}

type LightboxBg = "checkerboard" | "dark" | "light";

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({
  items,
  initialIndex = 0,
  onClose,
  onNotify,
  onError
}) => {
  const { bi } = useI18n();
  const safeInit = Math.max(0, Math.min(initialIndex, Math.max(0, items.length - 1)));
  const [index, setIndex] = useState(safeInit);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const [bgMode, setBgMode] = useState<LightboxBg>(
    items[safeInit]?.isSprite ? "checkerboard" : "dark"
  );
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const current = items[index] ?? items[0] ?? null;

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setNaturalSize(null);
    if (items[index]?.isSprite !== undefined) {
      setBgMode(items[index].isSprite ? "checkerboard" : "dark");
    }
  }, [index, items]);

  const goPrev = useCallback(() => {
    if (items.length <= 1) return;
    setIndex((prev) => (prev - 1 + items.length) % items.length);
  }, [items.length]);

  const goNext = useCallback(() => {
    if (items.length <= 1) return;
    setIndex((prev) => (prev + 1) % items.length);
  }, [items.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (e.key === "+" || e.key === "=") {
        setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))));
      } else if (e.key === "-") {
        setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))));
      } else if (e.key === "0") {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, goPrev, goNext]);

  if (!current) return null;

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.15 : -0.15;
    setZoom((prev) => {
      const next = Math.max(0.25, Math.min(4, Number((prev + delta).toFixed(2))));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || zoom <= 1) return;
    e.preventDefault();
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragging) return;
    setPan({
      x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y)
    });
  };

  const handleMouseUp = () => {
    setDragging(false);
  };

  const handleDownload = async (stripMetadata: boolean) => {
    setBusyAction(true);
    try {
      const res = await window.studioAPI.saveImageAs({
        imageUrl: current.localPathOrUrl || current.url,
        defaultFilename: current.filename || "comfyui_studio.png",
        stripMetadata
      });
      if (res.error) {
        onError?.(res.error);
      } else if (res.saved) {
        onNotify?.(
          stripMetadata
            ? bi(
                `Clean PNG saved without metadata (${res.strippedChunks ?? 0} chunks removed)!`,
                `PNG limpo salvo sem metadados (${res.strippedChunks ?? 0} chunks removidos)!`
              )
            : bi("Original PNG saved successfully!", "PNG original salvo com sucesso!")
        );
      }
    } catch (err: any) {
      onError?.(err?.message ?? String(err));
    } finally {
      setBusyAction(false);
    }
  };

  const dimsW = current.width || naturalSize?.w;
  const dimsH = current.height || naturalSize?.h;

  return (
    <div
      className="studio-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={bi("Fullscreen Viewer", "Visualizador em Tela Cheia")}
      onClick={onClose}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      {/* Topo */}
      <div className="studio-lightbox-topbar" onClick={(e) => e.stopPropagation()}>
        <div className="studio-lightbox-title">
          <strong>{current.title || current.filename}</strong>
          {items.length > 1 && (
            <span className="studio-lightbox-counter">
              {index + 1} / {items.length}
            </span>
          )}
          {current.isOfficial && (
            <span className="proj-status-badge official">{bi("★ Official", "★ Oficial")}</span>
          )}
        </div>

        <div className="studio-lightbox-controls">
          <div className="studio-lightbox-group" title="Zoom">
            <button
              type="button"
              className="small"
              onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
            >
              −
            </button>
            <button
              type="button"
              className="small"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
            >
              {bi(`Fit (${Math.round(zoom * 100)}%)`, `Ajustar (${Math.round(zoom * 100)}%)`)}
            </button>
            <button
              type="button"
              className="small"
              onClick={() => {
                setZoom(1.5);
                setPan({ x: 0, y: 0 });
              }}
            >
              150%
            </button>
            <button
              type="button"
              className="small"
              onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
            >
              +
            </button>
          </div>

          <div className="studio-lightbox-group" title={bi("Background", "Fundo")}>
            <button
              type="button"
              className={`small ${bgMode === "checkerboard" ? "primary" : ""}`}
              onClick={() => setBgMode("checkerboard")}
            >
              {bi("Checkerboard", "Quadriculado")}
            </button>
            <button
              type="button"
              className={`small ${bgMode === "dark" ? "primary" : ""}`}
              onClick={() => setBgMode("dark")}
            >
              {bi("Dark", "Escuro")}
            </button>
            <button
              type="button"
              className={`small ${bgMode === "light" ? "primary" : ""}`}
              onClick={() => setBgMode("light")}
            >
              {bi("Light", "Claro")}
            </button>
          </div>

          <button
            type="button"
            className="small danger"
            onClick={onClose}
            title={bi("Close (ESC)", "Fechar (ESC)")}
          >
            {bi("✕ Close", "✕ Fechar")}
          </button>
        </div>
      </div>

      {/* Área Central da Imagem */}
      <div
        className={`studio-lightbox-stage bg-${bgMode} ${zoom > 1 ? "can-pan" : ""} ${
          dragging ? "is-panning" : ""
        }`}
        onClick={(e) => e.stopPropagation()}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
      >
        {items.length > 1 && (
          <button
            type="button"
            className="studio-lightbox-nav prev"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            title={bi("Previous (←)", "Anterior (←)")}
          >
            ◀
          </button>
        )}

        <img
          src={current.url}
          alt={current.title || current.filename}
          draggable={false}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth && img.naturalHeight) {
              setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
            }
          }}
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`
          }}
        />

        {items.length > 1 && (
          <button
            type="button"
            className="studio-lightbox-nav next"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            title={bi("Next (→)", "Próxima (→)")}
          >
            ▶
          </button>
        )}
      </div>

      {/* Rodapé Compacto */}
      <div className="studio-lightbox-footer" onClick={(e) => e.stopPropagation()}>
        <div className="studio-lightbox-meta">
          {current.seed !== undefined && (
            <span>
              Seed: <strong>{current.seed}</strong>
            </span>
          )}
          {current.engine && (
            <span>
              {bi("Engine:", "Motor:")} <strong>{current.engine}</strong>
            </span>
          )}
          {dimsW && dimsH && (
            <span>
              {bi("Dimensions:", "Dimensões:")} <strong>{dimsW}×{dimsH}</strong>
            </span>
          )}
        </div>

        <div className="studio-lightbox-actions">
          <button
            type="button"
            className="small"
            disabled={busyAction}
            onClick={() => void handleDownload(false)}
          >
            {bi("💾 Download Original", "💾 Baixar Original")}
          </button>
          <button
            type="button"
            className="small"
            disabled={busyAction}
            onClick={() => void handleDownload(true)}
          >
            {bi("🧼 Download Clean PNG", "🧼 Baixar PNG Limpo")}
          </button>
          {current.canApprove && !current.isOfficial && current.onApprove && (
            <button
              type="button"
              className="small proj-btn-approve"
              disabled={busyAction}
              onClick={async () => {
                setBusyAction(true);
                try {
                  await current.onApprove?.();
                } finally {
                  setBusyAction(false);
                }
              }}
            >
              {bi("★ Approve Official", "★ Aprovar Oficial")}
            </button>
          )}
          {current.onOpenInStudio && (
            <button
              type="button"
              className="small primary"
              disabled={busyAction}
              onClick={async () => {
                await current.onOpenInStudio?.();
                onClose();
              }}
            >
              {bi("🎨 Open in Studio", "🎨 Abrir no Estúdio")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
