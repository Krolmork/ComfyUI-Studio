import React from "react";
import {
  SPRITE_EDGE_DETAIL_GUIDES,
  SPRITE_EDGE_DETAIL_OPTIONS
} from "../../shared/guides";
import {
  RmbgCatalogItem,
  RmbgEngineId,
  SpriteCutoutConfig,
  SpriteEdgeDetail,
  SpriteRemoverConfig
} from "../../shared/types";

export {
  createDefaultDetailerConfig,
  DETAILER_PASS_KEYS,
  pickBestDetector,
  syncDetailerDetectors
} from "./DetailersPanel";

interface SpriteCutoutCardProps {
  spriteCutout: SpriteCutoutConfig;
  onChangeSpriteCutout: (next: SpriteCutoutConfig) => void;
  spriteRemover: SpriteRemoverConfig;
  onChangeSpriteRemover: (next: SpriteRemoverConfig) => void;
  rmbgAvailable: boolean;
  hasComfyRmbg: boolean;
  rmbgModels: string[];
  birefnetModels: string[];
  rmbgCatalog?: RmbgCatalogItem[];
  rmbgNode?: string;
  rmbgDetailMethods?: string[];
  currentUpscaler?: string;
  availableUpscalers?: string[];
  onSwitchUpscaler?: (upscalerName: string) => void;
}

const RECOMMENDED_SPRITE_UPSCALER = "RealESRGAN_x4plus_anime_6B.pth";

interface EngineOptionMeta {
  id: RmbgEngineId;
  shortTitle: string;
  badge: string;
  available: boolean;
}

export const SpriteCutoutCard: React.FC<SpriteCutoutCardProps> = ({
  spriteCutout,
  onChangeSpriteCutout,
  spriteRemover,
  onChangeSpriteRemover,
  rmbgAvailable,
  hasComfyRmbg,
  rmbgModels,
  birefnetModels,
  rmbgCatalog = [],
  rmbgNode,
  rmbgDetailMethods,
  currentUpscaler,
  availableUpscalers = [],
  onSwitchUpscaler
}) => {
  const selectedEdge = (spriteCutout.edgeDetail || "PyMatting") as SpriteEdgeDetail;
  const legacyGuide = SPRITE_EDGE_DETAIL_GUIDES[selectedEdge] ?? SPRITE_EDGE_DETAIL_GUIDES.PyMatting;

  const hasBen2 = hasComfyRmbg && rmbgModels.includes("BEN2");
  const hasBen3 = hasComfyRmbg && rmbgModels.includes("BEN3");
  const hasBirefnetHr = birefnetModels.length > 0;
  const hasLegacy = Boolean(rmbgNode);

  const engineOptions: EngineOptionMeta[] = [
    {
      id: "rmbg_20",
      shortTitle: "RMBG-2.0",
      badge: "Padrão • Rápido & Cenas Escuras",
      available: hasComfyRmbg
    },
    {
      id: "birefnet_hr",
      shortTitle: "BiRefNet-HR",
      badge: "Cabelo Solto & Detalhes Finos",
      available: hasBirefnetHr
    },
    ...(hasBen2
      ? [
          {
            id: "ben2" as RmbgEngineId,
            shortTitle: "BEN2",
            badge: "Alternativa Bordas Difíceis",
            available: true
          }
        ]
      : []),
    ...(hasBen3
      ? [
          {
            id: "ben3" as RmbgEngineId,
            shortTitle: "BEN3",
            badge: "Bordas Complexas",
            available: true
          }
        ]
      : []),
    {
      id: "rmbg_14_legacy",
      shortTitle: "RMBG-1.4 Clássico",
      badge: "LayerMask Legado",
      available: hasLegacy
    }
  ];

  const activeEngine: RmbgEngineId = spriteRemover.engine || (hasComfyRmbg ? "rmbg_20" : "rmbg_14_legacy");
  const catalogEntry = rmbgCatalog.find((c) => c.id === activeEngine);
  const isModernNode = activeEngine !== "rmbg_14_legacy";
  const supportsProcessRes =
    activeEngine === "rmbg_20" || activeEngine === "ben2" || activeEngine === "ben3";

  const showUpscalerTip =
    rmbgAvailable &&
    spriteCutout.enabled &&
    Boolean(onSwitchUpscaler) &&
    availableUpscalers.includes(RECOMMENDED_SPRITE_UPSCALER) &&
    currentUpscaler !== RECOMMENDED_SPRITE_UPSCALER;

  return (
    <div className="section-card">
      <div className="section-header">
        <span className="section-title">Modo Sprite PNG (Fundo Transparente)</span>
        {rmbgAvailable ? (
          <span
            className="pp-node-pill"
            title={
              hasComfyRmbg
                ? `ComfyUI-RMBG ativo (${rmbgModels.join(", ")})`
                : `Nó detectado: ${rmbgNode || "RMBG"}`
            }
          >
            {hasComfyRmbg ? "RMBG-2.0 OK" : "RMBG OK"}
          </span>
        ) : (
          <span className="pp-node-pill off">Indisponível</span>
        )}
      </div>

      {!rmbgAvailable ? (
        <div className="pp-warning">
          Nenhum nó de remoção de fundo (ComfyUI-RMBG ou LayerMask: RmBgUltra V2) detectado no ComfyUI.
        </div>
      ) : null}

      <label className={`checkbox-row ${!rmbgAvailable ? "disabled-label" : ""}`}>
        <input
          type="checkbox"
          disabled={!rmbgAvailable}
          checked={rmbgAvailable && spriteCutout.enabled}
          onChange={(e) =>
            onChangeSpriteCutout({
              ...spriteCutout,
              enabled: e.target.checked
            })
          }
        />
        <span>Recortar Fundo (PNG Transparente)</span>
      </label>

      {rmbgAvailable && spriteCutout.enabled && (
        <div className="pp-subbox">
          <div className="field">
            <label>Motor de Recorte</label>
            <div className="rmbg-engine-grid">
              {engineOptions.map((opt) => {
                const isSelected = activeEngine === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!opt.available}
                    className={`rmbg-engine-btn ${isSelected ? "active" : ""}`}
                    onClick={() =>
                      onChangeSpriteRemover({
                        ...spriteRemover,
                        engine: opt.id
                      })
                    }
                    title={!opt.available ? "Nó não detectado no ComfyUI" : opt.badge}
                  >
                    <span className="rmbg-engine-title">{opt.shortTitle}</span>
                    <span className="rmbg-engine-badge">{opt.badge}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {catalogEntry && (
            <div className="guide-box">
              <div className="guide-box-head">
                <strong>{catalogEntry.label}</strong>
                <span className="guide-badge">{catalogEntry.nodeType}</span>
              </div>
              <div>
                <strong>Melhor para:</strong> {catalogEntry.bestFor}
              </div>
              <div>
                <strong>Dica VRAM:</strong> {catalogEntry.vramTip}
              </div>
            </div>
          )}

          {isModernNode && (
            <>
              <div className="rmbg-toggles-row">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={spriteRemover.refineForeground ?? true}
                    onChange={(e) =>
                      onChangeSpriteRemover({
                        ...spriteRemover,
                        refineForeground: e.target.checked
                      })
                    }
                  />
                  <span>Refinar Bordas / Cabelo</span>
                </label>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={spriteRemover.unloadModel ?? true}
                    onChange={(e) =>
                      onChangeSpriteRemover({
                        ...spriteRemover,
                        unloadModel: e.target.checked
                      })
                    }
                  />
                  <span>Liberar VRAM após Recorte</span>
                </label>
              </div>

              {supportsProcessRes && (
                <div className="rmbg-res-row">
                  <span className="rmbg-res-label">Resolução de Recorte:</span>
                  <div className="chips">
                    {[1024, 1280].map((resVal) => (
                      <button
                        key={resVal}
                        type="button"
                        className={`chip ${
                          (spriteRemover.processRes ?? 1024) === resVal ? "active-chip" : ""
                        }`}
                        onClick={() =>
                          onChangeSpriteRemover({
                            ...spriteRemover,
                            processRes: resVal
                          })
                        }
                      >
                        {resVal}px {resVal === 1024 ? "(Padrão)" : "(Alta)"}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={spriteCutout.keepOriginal}
              onChange={(e) =>
                onChangeSpriteCutout({
                  ...spriteCutout,
                  keepOriginal: e.target.checked
                })
              }
            />
            <span>Salvar original + recorte</span>
          </label>

          {activeEngine === "rmbg_14_legacy" && (
            <div className="field">
              <label>Refino de Borda ({rmbgNode || "LayerMask: RmBgUltra V2"})</label>
              <select
                value={selectedEdge}
                onChange={(e) =>
                  onChangeSpriteCutout({
                    ...spriteCutout,
                    edgeDetail: e.target.value as SpriteEdgeDetail
                  })
                }
              >
                {SPRITE_EDGE_DETAIL_OPTIONS.filter(
                  (opt) =>
                    opt.value === "none" ||
                    !rmbgDetailMethods ||
                    rmbgDetailMethods.length === 0 ||
                    rmbgDetailMethods.includes(opt.value)
                ).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <div className={`guide-box ${selectedEdge === "GuidedFilter" ? "guide-warn" : ""}`}>
                <div className="guide-box-head">
                  <strong>{legacyGuide.title}</strong>
                  {legacyGuide.badge && <span className="guide-badge">{legacyGuide.badge}</span>}
                </div>
                <div>
                  <strong>O que faz:</strong> {legacyGuide.whatItDoes}
                </div>
                <div>
                  <strong>Quando usar:</strong> {legacyGuide.whenToUse}
                </div>
              </div>
            </div>
          )}

          {showUpscalerTip && (
            <div className="sprite-upscaler-tip">
              <span>
                Dica Sprite: <code>RealESRGAN_x4plus_anime_6B.pth</code> preserva traços limpos sem ruído.
              </span>
              <button
                type="button"
                className="small"
                onClick={() => onSwitchUpscaler?.(RECOMMENDED_SPRITE_UPSCALER)}
              >
                Alternar Upscaler
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
