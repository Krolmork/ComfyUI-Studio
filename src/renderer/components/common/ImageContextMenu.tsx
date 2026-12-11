import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

export type ImageContextKind = "studio" | "gallery" | "project_slot";

export interface ImageContextMenuProps {
  x: number;
  y: number;
  context: ImageContextKind;
  imageUrl: string;
  filename: string;
  localPathOrUrl?: string;
  prompt?: string;
  seed?: number;
  isOfficial?: boolean;
  onClose: () => void;
  onViewFullscreen: () => void;
  onOpenInStudio?: () => void | Promise<void>;
  onSendToImg2Img?: () => void | Promise<void>;
  onDeriveState?: () => void;
  onApproveOfficial?: () => void | Promise<void>;
  onDelete?: () => void | Promise<void>;
  onNotify?: (msg: string) => void;
  onError?: (msg: string) => void;
}

export const ImageContextMenu: React.FC<ImageContextMenuProps> = ({
  x,
  y,
  context,
  imageUrl,
  filename,
  localPathOrUrl,
  prompt,
  seed,
  isOfficial,
  onClose,
  onViewFullscreen,
  onOpenInStudio,
  onSendToImg2Img,
  onDeriveState,
  onApproveOfficial,
  onDelete,
  onNotify,
  onError
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxTop = Math.max(pad, window.innerHeight - rect.height - pad);
    setPos({
      left: Math.max(pad, Math.min(x, maxLeft)),
      top: Math.max(pad, Math.min(y, maxTop))
    });
  }, [x, y]);

  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        onClose();
      }
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    const handleScroll = () => onClose();

    window.addEventListener("mousedown", handleOutside, true);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      window.removeEventListener("mousedown", handleOutside, true);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [onClose]);

  const handleSave = async (stripMetadata: boolean) => {
    onClose();
    try {
      const res = await window.studioAPI.saveImageAs({
        imageUrl: localPathOrUrl || imageUrl,
        defaultFilename: filename || "comfyui_studio.png",
        stripMetadata
      });
      if (res.error) {
        onError?.(res.error);
      } else if (res.saved) {
        onNotify?.(
          stripMetadata
            ? `PNG limpo salvo sem metadados (${res.strippedChunks ?? 0} chunks removidos)!`
            : "PNG original salvo com sucesso!"
        );
      }
    } catch (err: any) {
      onError?.(err?.message ?? String(err));
    }
  };

  const handleCopyPromptSeed = async () => {
    onClose();
    const parts: string[] = [];
    if (prompt?.trim()) parts.push(`Prompt: ${prompt.trim()}`);
    if (seed !== undefined) parts.push(`Seed: ${seed}`);
    const text = parts.join("\n");
    if (!text) {
      onNotify?.("Sem prompt/seed registrados nesta imagem.");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      onNotify?.("Prompt & Seed copiados para a área de transferência!");
    } catch {
      onError?.("Falha ao copiar para a área de transferência.");
    }
  };

  const handleRevealInExplorer = async () => {
    onClose();
    try {
      const res = await window.studioAPI.revealFileInExplorer(localPathOrUrl || imageUrl);
      if (!res.ok) {
        onError?.(res.error || "Não foi possível localizar o arquivo no Windows Explorer.");
      }
    } catch (err: any) {
      onError?.(err?.message ?? String(err));
    }
  };

  return (
    <div
      ref={menuRef}
      className="studio-context-menu"
      role="menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <button
        type="button"
        className="studio-ctx-item"
        role="menuitem"
        onClick={() => {
          onClose();
          onViewFullscreen();
        }}
      >
        <span>🔍</span>
        <span>Ver em Tela Cheia</span>
      </button>

      <div className="studio-ctx-sep" />

      <button
        type="button"
        className="studio-ctx-item"
        role="menuitem"
        onClick={() => void handleSave(false)}
      >
        <span>💾</span>
        <span>Baixar / Salvar PNG Original</span>
      </button>

      <button
        type="button"
        className="studio-ctx-item"
        role="menuitem"
        onClick={() => void handleSave(true)}
      >
        <span>🧼</span>
        <span>Baixar PNG Limpo (Sem Metadados)</span>
      </button>

      {(onOpenInStudio || onSendToImg2Img || onDeriveState || (onApproveOfficial && !isOfficial)) && (
        <div className="studio-ctx-sep" />
      )}

      {context === "project_slot" && onOpenInStudio && (
        <button
          type="button"
          className="studio-ctx-item accent"
          role="menuitem"
          onClick={() => {
            onClose();
            void onOpenInStudio();
          }}
        >
          <span>🎨</span>
          <span>Abrir no Estúdio Completo (vinculado a este Slot)</span>
        </button>
      )}

      {onSendToImg2Img && (
        <button
          type="button"
          className="studio-ctx-item"
          role="menuitem"
          onClick={() => {
            onClose();
            void onSendToImg2Img();
          }}
        >
          <span>🖌️</span>
          <span>Enviar para IMG2IMG / Inpaint</span>
        </button>
      )}

      {context === "project_slot" && onDeriveState && (
        <button
          type="button"
          className="studio-ctx-item"
          role="menuitem"
          onClick={() => {
            onClose();
            onDeriveState();
          }}
        >
          <span>✨</span>
          <span>Derivar Estado a partir desta imagem</span>
        </button>
      )}

      {context === "project_slot" && onApproveOfficial && !isOfficial && (
        <button
          type="button"
          className="studio-ctx-item ok"
          role="menuitem"
          onClick={() => {
            onClose();
            void onApproveOfficial();
          }}
        >
          <span>★</span>
          <span>Aprovar como Oficial</span>
        </button>
      )}

      <div className="studio-ctx-sep" />

      {(prompt || seed !== undefined) && (
        <button
          type="button"
          className="studio-ctx-item"
          role="menuitem"
          onClick={() => void handleCopyPromptSeed()}
        >
          <span>📋</span>
          <span>Copiar Prompt &amp; Seed</span>
        </button>
      )}

      <button
        type="button"
        className="studio-ctx-item"
        role="menuitem"
        onClick={() => void handleRevealInExplorer()}
      >
        <span>📂</span>
        <span>Mostrar arquivo na pasta do Windows</span>
      </button>

      {onDelete && (
        <>
          <div className="studio-ctx-sep" />
          <button
            type="button"
            className="studio-ctx-item danger"
            role="menuitem"
            onClick={() => {
              onClose();
              void onDelete();
            }}
          >
            <span>🗑️</span>
            <span>{context === "project_slot" ? "Descartar variante" : "Apagar imagem"}</span>
          </button>
        </>
      )}
    </div>
  );
};
