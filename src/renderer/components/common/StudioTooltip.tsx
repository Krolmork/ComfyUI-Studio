import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getTooltip } from "../../data/tooltips";
import { useI18n } from "../../i18n";

export type TooltipSpeedMode = "fast" | "normal" | "off";

const TOOLTIP_SPEED_STORAGE_KEY = "comfyui_studio_tooltip_speed";
const TOOLTIP_SPEED_EVENT = "studio:tooltip-speed-change";

export function getTooltipSpeedMode(): TooltipSpeedMode {
  try {
    const raw = localStorage.getItem(TOOLTIP_SPEED_STORAGE_KEY);
    if (raw === "fast" || raw === "normal" || raw === "off") return raw;
  } catch {
    // Ignora indisponibilidade de localStorage
  }
  return "normal";
}

export function setTooltipSpeedMode(mode: TooltipSpeedMode): void {
  try {
    localStorage.setItem(TOOLTIP_SPEED_STORAGE_KEY, mode);
  } catch {
    // Ignora indisponibilidade de localStorage
  }
  window.dispatchEvent(new CustomEvent<TooltipSpeedMode>(TOOLTIP_SPEED_EVENT, { detail: mode }));
}

export function resolveTooltipDelayMs(mode: TooltipSpeedMode, explicitDelayMs?: number): number | null {
  if (mode === "off") return null;
  if (typeof explicitDelayMs === "number") return explicitDelayMs;
  return mode === "fast" ? 600 : 1500;
}

interface StudioTooltipProps {
  tooltipKey?: string;
  title?: string;
  text?: string;
  tip?: string;
  shortcut?: string;
  alwaysShow?: boolean;
  delayMs?: number;
  children: React.ReactNode;
  className?: string;
}

export const StudioTooltip: React.FC<StudioTooltipProps> = ({
  tooltipKey,
  title,
  text,
  tip,
  shortcut,
  alwaysShow = false,
  delayMs,
  children,
  className
}) => {
  const { lang } = useI18n();
  const resolved = tooltipKey ? getTooltip(tooltipKey, lang) : null;
  const effTitle = title ?? resolved?.title;
  const effText = text ?? resolved?.text ?? "";
  const effTip = tip ?? resolved?.tip;
  const effShortcut = shortcut ?? resolved?.shortcut;
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const [visible, setVisible] = useState(false);
  const [coords, setCoords] = useState({ left: 0, top: 0 });
  const [speedMode, setSpeedMode] = useState<TooltipSpeedMode>(() => getTooltipSpeedMode());

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    const onSpeedChange = (ev: Event) => {
      const custom = ev as CustomEvent<TooltipSpeedMode>;
      if (custom.detail === "fast" || custom.detail === "normal" || custom.detail === "off") {
        setSpeedMode(custom.detail);
        if (custom.detail === "off" && !alwaysShow) {
          clearTimer();
          setVisible(false);
        }
      }
    };
    window.addEventListener(TOOLTIP_SPEED_EVENT, onSpeedChange);
    return () => {
      window.removeEventListener(TOOLTIP_SPEED_EVENT, onSpeedChange);
      clearTimer();
    };
  }, [alwaysShow]);

  useLayoutEffect(() => {
    if (!visible || !triggerRef.current || !tipRef.current) return;
    const trig = triggerRef.current.getBoundingClientRect();
    const tipRect = tipRef.current.getBoundingClientRect();
    const pad = 10;

    let left = trig.left + trig.width / 2 - tipRect.width / 2;
    left = Math.max(pad, Math.min(left, window.innerWidth - tipRect.width - pad));

    let top = trig.top - tipRect.height - 8;
    if (top < pad) {
      top = trig.bottom + 8;
    }
    top = Math.max(pad, Math.min(top, window.innerHeight - tipRect.height - pad));

    setCoords({ left, top });
  }, [visible, effTitle, effText, effTip, effShortcut]);

  if (!effText?.trim()) {
    return <>{children}</>;
  }

  const scheduleShow = (isKeyboardFocus = false) => {
    clearTimer();
    const effectiveDelay =
      speedMode === "off"
        ? alwaysShow
          ? (delayMs ?? 600)
          : null
        : isKeyboardFocus
          ? Math.min(resolveTooltipDelayMs(speedMode, delayMs) ?? 600, 450)
          : resolveTooltipDelayMs(speedMode, delayMs);
    if (effectiveDelay === null) return;
    timerRef.current = window.setTimeout(() => {
      setVisible(true);
    }, effectiveDelay);
  };

  const hideNow = () => {
    clearTimer();
    setVisible(false);
  };

  return (
    <span
      ref={triggerRef}
      className={className ? `studio-tooltip-trigger ${className}` : "studio-tooltip-trigger"}
      onMouseEnter={() => scheduleShow(false)}
      onMouseLeave={hideNow}
      onMouseDown={hideNow}
      onFocus={() => scheduleShow(true)}
      onBlur={hideNow}
    >
      {children}
      {visible &&
        createPortal(
          <div
            ref={tipRef}
            className="studio-tooltip-bubble"
            role="tooltip"
            style={{ left: coords.left, top: coords.top }}
          >
            {(effTitle || effShortcut) && (
              <div className="studio-tooltip-head">
                {effTitle && <div className="studio-tooltip-title">{effTitle}</div>}
                {effShortcut && <kbd className="studio-tooltip-shortcut">{effShortcut}</kbd>}
              </div>
            )}
            <div className="studio-tooltip-text">{effText}</div>
            {effTip && <div className="studio-tooltip-tip">{effTip}</div>}
          </div>,
          document.body
        )}
    </span>
  );
};
