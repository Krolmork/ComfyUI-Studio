import React, { useState } from "react";

export interface ResizablePanelDividerProps {
  side: "left" | "right";
  onResizeDelta: (deltaPx: number) => void;
  onReset: () => void;
  title?: string;
}

export const ResizablePanelDivider: React.FC<ResizablePanelDividerProps> = ({
  side,
  onResizeDelta,
  onReset,
  title = "Arraste para redimensionar · Duplo clique para restaurar largura padrão"
}) => {
  const [dragging, setDragging] = useState(false);

  const handlePointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    setDragging(true);
    let lastX = ev.clientX;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (moveEv: PointerEvent) => {
      const dx = moveEv.clientX - lastX;
      if (dx === 0) return;
      lastX = moveEv.clientX;
      onResizeDelta(side === "left" ? dx : -dx);
    };

    const onUp = () => {
      setDragging(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={side === "left" ? "Redimensionar painel esquerdo" : "Redimensionar painel direito"}
      tabIndex={0}
      title={title}
      className={`resizable-divider ${dragging ? "dragging" : ""}`}
      onPointerDown={handlePointerDown}
      onDoubleClick={onReset}
      onKeyDown={(ev) => {
        if (ev.key === "ArrowLeft") {
          ev.preventDefault();
          onResizeDelta(side === "left" ? -16 : 16);
        } else if (ev.key === "ArrowRight") {
          ev.preventDefault();
          onResizeDelta(side === "left" ? 16 : -16);
        } else if (ev.key === "Enter" || ev.key === "0") {
          ev.preventDefault();
          onReset();
        }
      }}
    >
      <div className="resizable-divider-line" />
    </div>
  );
};
