import React, { useCallback, useEffect, useRef, useState } from "react";
import { TOOLTIPS_PT_BR } from "../data/tooltipsPtBr";
import { GeneratedImageInfo, Img2ImgConfig } from "../../shared/types";
import { StudioTooltip } from "./common/StudioTooltip";

interface Props {
  config: Img2ImgConfig;
  onChange: (next: Img2ImgConfig) => void;
  targetWidth: number;
  targetHeight: number;
  inpaintAvailable: boolean;
  colorMatchAvailable: boolean;
  activeImage: GeneratedImageInfo | null;
  onAutoReadTags: (imagePath: string) => void;
  onPromoteResultToSource: (img: GeneratedImageInfo) => Promise<void>;
}

const MAX_UNDO = 20;

export const Img2ImgInpaintCanvas: React.FC<Props> = ({
  config,
  onChange,
  targetWidth,
  targetHeight,
  inpaintAvailable,
  colorMatchAvailable,
  activeImage,
  onAutoReadTags,
  onPromoteResultToSource
}) => {
  const [sourceDataUrl, setSourceDataUrl] = useState<string | null>(null);
  const [natSize, setNatSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Ferramentas do Pincel (Inpaint)
  const [tool, setTool] = useState<"brush" | "eraser">("brush");
  const [brushSize, setBrushSize] = useState(44);
  const [maskOpacity, setMaskOpacity] = useState(0.55);
  const [hasMaskStrokes, setHasMaskStrokes] = useState(Boolean(config.maskDataUrl));

  // Zoom (50% - 500%) & Pan (Espaço + Arrastar ou Botão do Meio)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const viewportRef = useRef<HTMLDivElement | null>(null);

  // Cursor circular proporcional ao zoom sobre o canvas
  const [cursorInfo, setCursorInfo] = useState<{
    visible: boolean;
    clientX: number;
    clientY: number;
    diameterPx: number;
  }>({ visible: false, clientX: 0, clientY: 0, diameterPx: 44 });

  // Visualização: Editor vs Comparar Antes / Depois
  const [viewMode, setViewMode] = useState<"editor" | "compare">("editor");
  const [compareSplit, setCompareSplit] = useState(50);

  // Refs do Canvas 2D
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const undoStackRef = useRef<ImageData[]>([]);
  const [undoCount, setUndoCount] = useState(0);

  const resetZoomPan = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Reseta zoom/pan quando trocar imagem fonte
  useEffect(() => {
    resetZoomPan();
  }, [config.sourceImagePath, resetZoomPan]);

  // Carrega a imagem fonte em resolução real sempre que sourceImagePath mudar
  useEffect(() => {
    let active = true;
    const raw = (config.sourceImagePath || "").trim();
    if (!raw) {
      setSourceDataUrl(null);
      setNatSize({ w: 0, h: 0 });
      return;
    }

    if (/^https?:\/\//i.test(raw) || raw.startsWith("data:")) {
      setSourceDataUrl(raw);
      return;
    }

    void window.studioAPI.readRefFull(raw).then((res) => {
      if (!active) return;
      if (res?.dataUrl) {
        setSourceDataUrl(res.dataUrl);
        if (res.width && res.height) {
          setNatSize({ w: res.width, h: res.height });
        }
      }
    });

    return () => {
      active = false;
    };
  }, [config.sourceImagePath]);

  // Inicializa / restaura o canvas de máscara quando as dimensões mudam ou ao voltar do modo Comparar
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || natSize.w <= 0 || natSize.h <= 0) return;

    const needsResize = canvas.width !== natSize.w || canvas.height !== natSize.h;
    if (needsResize) {
      canvas.width = natSize.w;
      canvas.height = natSize.h;
    }

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    if (!config.maskDataUrl) {
      if (needsResize) {
        ctx.clearRect(0, 0, natSize.w, natSize.h);
        undoStackRef.current = [];
        setUndoCount(0);
        setHasMaskStrokes(false);
      }
      return;
    }

    // Restaura traços vermelhos visuais a partir da máscara binária salva ao remontar o canvas
    if (needsResize) {
      const maskImg = new Image();
      maskImg.onload = () => {
        const tmp = document.createElement("canvas");
        tmp.width = natSize.w;
        tmp.height = natSize.h;
        const tCtx = tmp.getContext("2d", { willReadFrequently: true });
        if (!tCtx) return;
        tCtx.drawImage(maskImg, 0, 0, natSize.w, natSize.h);
        const srcData = tCtx.getImageData(0, 0, natSize.w, natSize.h).data;
        const visImg = ctx.createImageData(natSize.w, natSize.h);
        const dst = visImg.data;
        for (let i = 0; i < srcData.length; i += 4) {
          if (srcData[i] > 127) {
            dst[i] = 255;
            dst[i + 1] = 45;
            dst[i + 2] = 85;
            dst[i + 3] = 255;
          }
        }
        ctx.putImageData(visImg, 0, 0);
        setHasMaskStrokes(true);
      };
      maskImg.src = config.maskDataUrl;
    }
  }, [natSize.w, natSize.h, config.subMode, viewMode, config.maskDataUrl]);

  const exportMaskToParent = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || canvas.width === 0 || canvas.height === 0) return;

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    // Verifica se há ao menos um pixel pintado (alpha > 0)
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    let hasAnyPixel = false;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 10) {
        hasAnyPixel = true;
        break;
      }
    }

    setHasMaskStrokes(hasAnyPixel);
    if (!hasAnyPixel) {
      onChange({ ...config, maskDataUrl: undefined });
      return;
    }

    // Gera máscara binária limpa: branco (#FFFFFF) onde pintado, sobre fundo preto (#000000)
    const outCanvas = document.createElement("canvas");
    outCanvas.width = canvas.width;
    outCanvas.height = canvas.height;
    const outCtx = outCanvas.getContext("2d");
    if (!outCtx) return;

    const outImg = outCtx.createImageData(canvas.width, canvas.height);
    const outData = outImg.data;
    for (let i = 0; i < data.length; i += 4) {
      const val = data[i + 3] > 10 ? 255 : 0;
      outData[i] = val;
      outData[i + 1] = val;
      outData[i + 2] = val;
      outData[i + 3] = 255;
    }
    outCtx.putImageData(outImg, 0, 0);

    const dataUrl = outCanvas.toDataURL("image/png");
    onChange({ ...config, maskDataUrl: dataUrl });
  }, [config, onChange]);

  const handleUndo = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || undoStackRef.current.length === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const prev = undoStackRef.current.pop();
    setUndoCount(undoStackRef.current.length);
    if (prev) {
      ctx.putImageData(prev, 0, 0);
      exportMaskToParent();
    }
  }, [exportMaskToParent]);

  const handleClearMask = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    if (canvas.width > 0 && canvas.height > 0) {
      const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
      undoStackRef.current.push(snap);
      if (undoStackRef.current.length > MAX_UNDO) undoStackRef.current.shift();
      setUndoCount(undoStackRef.current.length);
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasMaskStrokes(false);
    onChange({ ...config, maskDataUrl: undefined });
  };

  // Atalhos de teclado: Ctrl+Z (Desfazer), [ / ] (Pincel +-4px), 0 (Ajustar), Espaço (Pan)
  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      const tag = (el as HTMLElement | null)?.tagName?.toLowerCase();
      return tag === "input" || tag === "textarea" || tag === "select";
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (viewMode !== "editor" || isTypingTarget(ev.target)) return;

      if (ev.code === "Space") {
        ev.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (ev.key === "0") {
        ev.preventDefault();
        resetZoomPan();
        return;
      }

      if (config.subMode === "inpaint") {
        if (ev.key === "[") {
          ev.preventDefault();
          setBrushSize((s) => Math.max(8, s - 4));
          return;
        }
        if (ev.key === "]") {
          ev.preventDefault();
          setBrushSize((s) => Math.min(140, s + 4));
          return;
        }
        if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") {
          ev.preventDefault();
          handleUndo();
        }
      }
    };

    const onKeyUp = (ev: KeyboardEvent) => {
      if (ev.code === "Space") {
        setSpacePressed(false);
        setIsPanning(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [config.subMode, viewMode, handleUndo, resetZoomPan]);

  const handleViewportWheel = (ev: React.WheelEvent<HTMLDivElement>) => {
    if (viewMode !== "editor" || !sourceDataUrl) return;
    ev.preventDefault();
    const vp = viewportRef.current;
    const factor = ev.deltaY < 0 ? 1.15 : 1 / 1.15;
    const nextZoom = Math.max(0.5, Math.min(5.0, Number((zoom * factor).toFixed(3))));
    if (nextZoom === zoom) return;

    if (vp) {
      const rect = vp.getBoundingClientRect();
      // Ponto do cursor relativo ao centro da viewport
      const cx = ev.clientX - (rect.left + rect.width / 2);
      const cy = ev.clientY - (rect.top + rect.height / 2);
      const ratio = nextZoom / zoom;
      setPan({
        x: cx - (cx - pan.x) * ratio,
        y: cy - (cy - pan.y) * ratio
      });
    }
    setZoom(nextZoom);
  };

  const handleViewportPointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode !== "editor" || !sourceDataUrl) return;
    // Pan com Espaço + botão esquerdo OU botão do meio do mouse
    if (ev.button === 1 || (spacePressed && ev.button === 0)) {
      ev.preventDefault();
      ev.stopPropagation();
      setIsPanning(true);
      panStartRef.current = { x: ev.clientX, y: ev.clientY, panX: pan.x, panY: pan.y };
      ev.currentTarget.setPointerCapture(ev.pointerId);
    }
  };

  const handleViewportPointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning) return;
    setPan({
      x: panStartRef.current.panX + (ev.clientX - panStartRef.current.x),
      y: panStartRef.current.panY + (ev.clientY - panStartRef.current.y)
    });
  };

  const handleViewportPointerUp = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning) return;
    setIsPanning(false);
    try {
      ev.currentTarget.releasePointerCapture(ev.pointerId);
    } catch {
      // ignora
    }
  };

  const getCanvasCoords = (ev: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (ev.clientX - rect.left) * scaleX,
      y: (ev.clientY - rect.top) * scaleY
    };
  };

  const drawSegment = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = brushSize;

    if (tool === "eraser") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "rgba(0,0,0,1)";
      ctx.fillStyle = "rgba(0,0,0,1)";
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = "#ff2d55";
      ctx.fillStyle = "#ff2d55";
    }

    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(to.x, to.y, brushSize / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const updateCursorOverlay = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || canvas.width <= 0) return;
    const rect = canvas.getBoundingClientRect();
    const diameterPx = Math.max(4, brushSize * (rect.width / canvas.width));
    setCursorInfo({
      visible: !spacePressed && !isPanning,
      clientX: ev.clientX,
      clientY: ev.clientY,
      diameterPx
    });
  };

  const handlePointerDown = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    if (spacePressed || isPanning || ev.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas || canvas.width === 0) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    // Salva snapshot para Undo (até 20 passos)
    const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
    undoStackRef.current.push(snap);
    if (undoStackRef.current.length > MAX_UNDO) {
      undoStackRef.current.shift();
    }
    setUndoCount(undoStackRef.current.length);

    ev.currentTarget.setPointerCapture(ev.pointerId);
    isDrawingRef.current = true;
    const pt = getCanvasCoords(ev);
    lastPointRef.current = pt;
    drawSegment(pt, pt);
    updateCursorOverlay(ev);
  };

  const handlePointerMove = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    updateCursorOverlay(ev);
    if (!isDrawingRef.current || !lastPointRef.current || spacePressed || isPanning) return;
    const pt = getCanvasCoords(ev);
    drawSegment(lastPointRef.current, pt);
    lastPointRef.current = pt;
  };

  const handlePointerUp = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPointRef.current = null;
    try {
      ev.currentTarget.releasePointerCapture(ev.pointerId);
    } catch {
      // Ignora caso pointer não estivesse capturado
    }
    exportMaskToParent();
  };

  const handlePickFile = async () => {
    const res = await window.studioAPI.pickAndSaveRefImage("img2img_src");
    if (!res) return;
    setViewMode("editor");
    onChange({
      ...config,
      sourceImagePath: res.relativePath,
      maskDataUrl: undefined
    });
  };

  const handleDropFile = async (ev: React.DragEvent) => {
    ev.preventDefault();
    setIsDraggingFile(false);
    const file = ev.dataTransfer.files?.[0] as (File & { path?: string }) | undefined;
    if (!file?.path) return;
    const res = await window.studioAPI.saveRefImageFromPath(file.path, "img2img_src");
    if (!res) return;
    setViewMode("editor");
    onChange({
      ...config,
      sourceImagePath: res.relativePath,
      maskDataUrl: undefined
    });
  };

  const switchSubMode = (nextSub: "remake" | "inpaint") => {
    const suggestedDenoise = nextSub === "inpaint" ? 0.42 : 0.5;
    onChange({
      ...config,
      subMode: nextSub,
      denoise:
        config.subMode === nextSub
          ? config.denoise
          : suggestedDenoise
    });
    setViewMode("editor");
  };

  return (
    <div className="img2img-container">
      {/* Faixa 1: Modo (Segmented Control) & Arquivo */}
      <div className="img2img-topbar img2img-compact-bar">
        <div className="topbar-mode-segmented" role="tablist" aria-label="Submodo IMG2IMG">
          <StudioTooltip title={TOOLTIPS_PT_BR.img2img_remake.title} text={TOOLTIPS_PT_BR.img2img_remake.text}>
            <button
              type="button"
              role="tab"
              aria-selected={config.subMode === "remake"}
              className={`mode-seg-btn ${config.subMode === "remake" ? "active" : ""}`}
              onClick={() => switchSubMode("remake")}
            >
              Remake / Trocar Estilo
            </button>
          </StudioTooltip>
          <StudioTooltip title={TOOLTIPS_PT_BR.img2img_inpaint.title} text={TOOLTIPS_PT_BR.img2img_inpaint.text}>
            <button
              type="button"
              role="tab"
              aria-selected={config.subMode === "inpaint"}
              className={`mode-seg-btn ${config.subMode === "inpaint" ? "active" : ""}`}
              onClick={() => switchSubMode("inpaint")}
            >
              Inpaint (Pintar Máscara)
            </button>
          </StudioTooltip>
        </div>

        <div className="img2img-top-actions">
          <button type="button" className="small btn-secondary" onClick={() => void handlePickFile()}>
            Carregar
          </button>
          {config.sourceImagePath && (
            <StudioTooltip title={TOOLTIPS_PT_BR.img2img_autoread.title} text={TOOLTIPS_PT_BR.img2img_autoread.text}>
              <button
                type="button"
                className="small btn-secondary"
                onClick={() => onAutoReadTags(config.sourceImagePath)}
              >
                Auto-Ler Tags
              </button>
            </StudioTooltip>
          )}
          {activeImage && sourceDataUrl && (
            <StudioTooltip title={TOOLTIPS_PT_BR.img2img_compare.title} text={TOOLTIPS_PT_BR.img2img_compare.text}>
              <button
                type="button"
                className={`small ${viewMode === "compare" ? "btn-secondary active-chip" : "btn-ghost"}`}
                onClick={() => setViewMode((v) => (v === "compare" ? "editor" : "compare"))}
              >
                {viewMode === "compare" ? "Editor" : "Antes / Depois"}
              </button>
            </StudioTooltip>
          )}
        </div>
      </div>

      {config.subMode === "inpaint" && !inpaintAvailable && (
        <div className="pp-warning">
          Nós <code>InpaintCropImproved</code> / <code>InpaintStitchImproved</code> não detectados no ComfyUI.
        </div>
      )}

      {/* Faixa 2 (Somente Inpaint): Ferramentas de Pintura + Sliders inline + Zoom */}
      {viewMode === "editor" && sourceDataUrl && config.subMode === "inpaint" && (
        <div className="inpaint-brush-bar inpaint-compact-toolbar">
          <div className="inpaint-tool-group">
            <StudioTooltip title={TOOLTIPS_PT_BR.inpaint_brush.title} text={TOOLTIPS_PT_BR.inpaint_brush.text}>
              <button
                type="button"
                className={`small ${tool === "brush" ? "btn-secondary active-chip" : "btn-ghost"}`}
                onClick={() => setTool("brush")}
              >
                Pincel
              </button>
            </StudioTooltip>
            <StudioTooltip title={TOOLTIPS_PT_BR.inpaint_eraser.title} text={TOOLTIPS_PT_BR.inpaint_eraser.text}>
              <button
                type="button"
                className={`small ${tool === "eraser" ? "btn-secondary active-chip" : "btn-ghost"}`}
                onClick={() => setTool("eraser")}
              >
                Borracha
              </button>
            </StudioTooltip>
            <button
              type="button"
              className="small btn-ghost"
              disabled={undoCount === 0}
              onClick={handleUndo}
              title="Desfazer último traço (Ctrl+Z)"
            >
              Desfazer ({undoCount})
            </button>
            <button
              type="button"
              className="small btn-ghost"
              disabled={!hasMaskStrokes}
              onClick={handleClearMask}
              title="Limpar toda a máscara pintada"
            >
              Limpar
            </button>
            <StudioTooltip title={TOOLTIPS_PT_BR.inpaint_mask_invert.title} text={TOOLTIPS_PT_BR.inpaint_mask_invert.text}>
              <button
                type="button"
                className={`small ${config.maskInvert ? "btn-secondary active-chip" : "btn-ghost"}`}
                onClick={() => onChange({ ...config, maskInvert: !config.maskInvert })}
              >
                Inverter
              </button>
            </StudioTooltip>
          </div>

          <div className="inpaint-brush-sliders">
            <StudioTooltip title={TOOLTIPS_PT_BR.inpaint_brush.title} text={TOOLTIPS_PT_BR.inpaint_brush.text}>
              <label className="inpaint-slider-inline">
                <span>Tam: <strong className="tabular-nums">{brushSize}px</strong></span>
                <input
                  type="range"
                  min={8}
                  max={140}
                  step={2}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                />
              </label>
            </StudioTooltip>
            <StudioTooltip title={TOOLTIPS_PT_BR.inpaint_opacity.title} text={TOOLTIPS_PT_BR.inpaint_opacity.text}>
              <label className="inpaint-slider-inline">
                <span>Opac: <strong className="tabular-nums">{Math.round(maskOpacity * 100)}%</strong></span>
                <input
                  type="range"
                  min={0.15}
                  max={0.9}
                  step={0.05}
                  value={maskOpacity}
                  onChange={(e) => setMaskOpacity(Number(e.target.value))}
                />
              </label>
            </StudioTooltip>
          </div>

          <div className="inpaint-zoom-bar">
            <button
              type="button"
              className="btn-icon"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              title="Reduzir zoom"
            >
              −
            </button>
            <button
              type="button"
              className="small btn-ghost tabular-nums"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              title="Voltar para 100%"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="small btn-ghost"
              onClick={resetZoomPan}
              title="Ajustar imagem à tela (atalho: 0)"
            >
              Ajustar
            </button>
            <button
              type="button"
              className="btn-icon"
              onClick={() => setZoom((z) => Math.min(5.0, Number((z + 0.25).toFixed(2))))}
              title="Ampliar zoom (até 500%)"
            >
              +
            </button>
          </div>
        </div>
      )}

      {/* Área Principal do Canvas / Comparador / Dropzone */}
      <div
        className={`img2img-canvas-stage ${isDraggingFile ? "dragging" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={(e) => void handleDropFile(e)}
      >
        {!sourceDataUrl ? (
          <div className="img2img-drop-empty" onClick={() => void handlePickFile()}>
            <strong>Arraste uma imagem aqui ou clique para carregar</strong>
            <span>
              Ou clique em <em>&quot;Enviar p/ IMG2IMG / Inpaint&quot;</em> em qualquer imagem gerada na galeria.
            </span>
          </div>
        ) : viewMode === "compare" && activeImage ? (
          <div className="compare-stage">
            <div className="compare-frame">
              <img src={sourceDataUrl} alt="Antes (Original)" className="compare-img-base" />
              <div
                className="compare-img-after-wrap"
                style={{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }}
              >
                <img src={activeImage.url} alt="Depois (Resultado)" className="compare-img-after" />
              </div>
              <div className="compare-divider" style={{ left: `${compareSplit}%` }} />
              <span className="compare-label left">Depois (Gerado)</span>
              <span className="compare-label right">Antes (Original)</span>
            </div>

            <div className="compare-controls">
              <input
                type="range"
                min={0}
                max={100}
                value={compareSplit}
                onChange={(e) => setCompareSplit(Number(e.target.value))}
              />
              <button
                type="button"
                className="small btn-secondary"
                onClick={async () => {
                  await onPromoteResultToSource(activeImage);
                  setViewMode("editor");
                }}
              >
                Usar Resultado como Nova Fonte
              </button>
            </div>
          </div>
        ) : (
          <div
            ref={viewportRef}
            className={`img2img-surface-wrap ${spacePressed ? "pan-ready" : ""} ${
              isPanning ? "pan-active" : ""
            }`}
            onWheel={handleViewportWheel}
            onPointerDown={handleViewportPointerDown}
            onPointerMove={handleViewportPointerMove}
            onPointerUp={handleViewportPointerUp}
            onPointerCancel={handleViewportPointerUp}
          >
            <div
              className="img2img-image-stack"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: "center center"
              }}
            >
              <img
                src={sourceDataUrl}
                alt="Imagem Fonte"
                draggable={false}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    setNatSize({ w: img.naturalWidth, h: img.naturalHeight });
                  }
                }}
              />
              {config.subMode === "inpaint" && (
                <canvas
                  ref={canvasRef}
                  className={`inpaint-mask-canvas ${tool === "eraser" ? "eraser" : "brush"} ${
                    spacePressed || isPanning ? "pan-mode" : "custom-cursor"
                  }`}
                  style={{ opacity: maskOpacity }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  onPointerLeave={() => setCursorInfo((c) => ({ ...c, visible: false }))}
                />
              )}
            </div>

            {config.subMode === "inpaint" && cursorInfo.visible && (
              <div
                className={`inpaint-brush-cursor ${tool === "eraser" ? "eraser" : "brush"}`}
                style={{
                  left: cursorInfo.clientX,
                  top: cursorInfo.clientY,
                  width: cursorInfo.diameterPx,
                  height: cursorInfo.diameterPx
                }}
              />
            )}

            <div className="img2img-meta-badge">
              {natSize.w > 0 ? `${natSize.w}×${natSize.h} px` : "Carregando..."} ·{" "}
              {Math.round(zoom * 100)}%
              {config.subMode === "inpaint"
                ? hasMaskStrokes
                  ? " · Máscara pronta"
                  : " · Pinte a área com o pincel"
                : " · Remake"}
            </div>
          </div>
        )}
      </div>

      {/* Controles Inferiores Compactos (2 linhas para maximizar altura do Canvas) */}
      <div className="img2img-controls-panel img2img-controls-compact">
        {config.subMode === "remake" ? (
          <div className="remake-controls-compact">
            <div className="remake-compact-row">
              <div className="inpaint-mini-slider">
                <span className="inpaint-mini-label">
                  Denoise <strong className="tabular-nums">{config.denoise.toFixed(2)}</strong>
                </span>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={config.denoise}
                  onChange={(e) => onChange({ ...config, denoise: Number(e.target.value) })}
                />
              </div>
              <div className="chips">
                <button
                  type="button"
                  className={`chip ${config.denoise >= 0.25 && config.denoise <= 0.35 ? "active-chip" : ""}`}
                  onClick={() => onChange({ ...config, denoise: 0.3 })}
                >
                  0.30 Fiel
                </button>
                <button
                  type="button"
                  className={`chip ${config.denoise >= 0.45 && config.denoise <= 0.6 ? "active-chip" : ""}`}
                  onClick={() => onChange({ ...config, denoise: 0.5 })}
                >
                  0.50 Estilo
                </button>
                <button
                  type="button"
                  className={`chip ${config.denoise >= 0.65 && config.denoise <= 0.85 ? "active-chip" : ""}`}
                  onClick={() => onChange({ ...config, denoise: 0.75 })}
                >
                  0.75 Forte
                </button>
              </div>
              <select
                value={config.resizeMode}
                style={{ width: "auto", minWidth: 195, padding: "4px 8px", fontSize: 11.5 }}
                onChange={(e) =>
                  onChange({ ...config, resizeMode: e.target.value as "keep" | "target" })
                }
              >
                <option value="keep">
                  Manter Original ({natSize.w > 0 ? `${natSize.w}×${natSize.h}` : "auto"})
                </option>
                <option value="target">
                  Ajustar ({targetWidth}×{targetHeight})
                </option>
              </select>
            </div>
          </div>
        ) : (
          <div className="inpaint-compact-footer">
            {/* Linha 1: 4 sliders enxutos lado a lado */}
            <div className="inpaint-compact-sliders-row">
              <StudioTooltip title={TOOLTIPS_PT_BR.inpaint_denoise.title} text={TOOLTIPS_PT_BR.inpaint_denoise.text}>
                <label className="inpaint-mini-slider">
                  <span className="inpaint-mini-label">
                    Denoise <strong className="tabular-nums">{config.denoise.toFixed(2)}</strong>
                  </span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.02}
                    value={config.denoise}
                    onChange={(e) => onChange({ ...config, denoise: Number(e.target.value) })}
                  />
                </label>
              </StudioTooltip>

              <StudioTooltip title={TOOLTIPS_PT_BR.inpaint_context_factor.title} text={TOOLTIPS_PT_BR.inpaint_context_factor.text}>
                <label className="inpaint-mini-slider">
                  <span className="inpaint-mini-label">
                    Context <strong className="tabular-nums">{config.contextFactor.toFixed(1)}x</strong>
                  </span>
                  <input
                    type="range"
                    min={1.0}
                    max={4.0}
                    step={0.1}
                    value={config.contextFactor}
                    onChange={(e) => onChange({ ...config, contextFactor: Number(e.target.value) })}
                  />
                </label>
              </StudioTooltip>

              <StudioTooltip title={TOOLTIPS_PT_BR.inpaint_mask_blend.title} text={TOOLTIPS_PT_BR.inpaint_mask_blend.text}>
                <label className="inpaint-mini-slider">
                  <span className="inpaint-mini-label">
                    Blend <strong className="tabular-nums">{config.maskBlendPixels}px</strong>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={64}
                    step={2}
                    value={config.maskBlendPixels}
                    onChange={(e) => onChange({ ...config, maskBlendPixels: Number(e.target.value) })}
                  />
                </label>
              </StudioTooltip>

              <StudioTooltip title={TOOLTIPS_PT_BR.inpaint_mask_expand.title} text={TOOLTIPS_PT_BR.inpaint_mask_expand.text}>
                <label className="inpaint-mini-slider">
                  <span className="inpaint-mini-label">
                    Expandir <strong className="tabular-nums">{config.maskExpandPixels}px</strong>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={32}
                    step={2}
                    value={config.maskExpandPixels}
                    onChange={(e) => onChange({ ...config, maskExpandPixels: Number(e.target.value) })}
                  />
                </label>
              </StudioTooltip>
            </div>

            {/* Linha 2: ColorMatch + Força + Dica de atalhos */}
            <div className="inpaint-compact-toggles-row">
              <StudioTooltip title={TOOLTIPS_PT_BR.inpaint_colormatch.title} text={TOOLTIPS_PT_BR.inpaint_colormatch.text}>
                <label className={`checkbox-row ${!colorMatchAvailable ? "disabled-label" : ""}`}>
                  <input
                    type="checkbox"
                    disabled={!colorMatchAvailable}
                    checked={colorMatchAvailable && config.colorMatchAfterInpaint}
                    onChange={(e) =>
                      onChange({ ...config, colorMatchAfterInpaint: e.target.checked })
                    }
                  />
                  <span>ColorMatch Pós-Inpaint</span>
                </label>
              </StudioTooltip>

              {colorMatchAvailable && config.colorMatchAfterInpaint && (
                <StudioTooltip title={TOOLTIPS_PT_BR.inpaint_colormatch_strength.title} text={TOOLTIPS_PT_BR.inpaint_colormatch_strength.text}>
                  <label className="inpaint-slider-inline">
                    <span>Força: <strong className="tabular-nums">{config.colorMatchStrength.toFixed(2)}</strong></span>
                    <input
                      type="range"
                      min={0}
                      max={0.6}
                      step={0.05}
                      value={config.colorMatchStrength}
                      onChange={(e) =>
                        onChange({ ...config, colorMatchStrength: Number(e.target.value) })
                      }
                    />
                  </label>
                </StudioTooltip>
              )}

              <span className="inpaint-zoom-hint" style={{ marginLeft: "auto" }}>
                Roda: Zoom • Espaço+Arrastar: Mover • [ / ]: Pincel • 0: Ajustar
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
