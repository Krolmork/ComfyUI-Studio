import React from "react";
import { getStoredLanguage, translate } from "../../i18n";

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  componentStack: string;
  copied: boolean;
}

const LAYOUT_LOCALSTORAGE_KEYS = [
  "comfyui_studio_layout_v14",
  "comfyui_studio_accordions_v14",
  "comfyui_studio_tooltip_speed"
];

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      componentStack: "",
      copied: false
    };
  }

  public static getDerivedStateFromError(error: Error): Partial<AppErrorBoundaryState> {
    return {
      hasError: true,
      error
    };
  }

  public componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error("[AppErrorBoundary] Erro capturado na árvore React:", error, info.componentStack);
    this.setState({
      error,
      componentStack: info.componentStack ?? ""
    });
  }

  private buildDetailsText(): string {
    const lang = getStoredLanguage();
    const err = this.state.error;
    const parts = [
      translate(lang, "errorBoundary.reportHeader"),
      `${translate(lang, "errorBoundary.reportMessage")}: ${err?.message ?? translate(lang, "errorBoundary.reportUnknown")}`,
      err?.stack ? `\nStack:\n${err.stack}` : "",
      this.state.componentStack
        ? `\n${translate(lang, "errorBoundary.reportReactTree")}:${this.state.componentStack}`
        : ""
    ];
    return parts.filter(Boolean).join("\n");
  }

  private handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(this.buildDetailsText());
      this.setState({ copied: true });
      window.setTimeout(() => this.setState({ copied: false }), 2200);
    } catch {
      // Fallback caso clipboard não esteja disponível
    }
  };

  private handleResetLayoutAndReload = (): void => {
    try {
      for (const key of LAYOUT_LOCALSTORAGE_KEYS) {
        localStorage.removeItem(key);
      }
    } catch {
      // Ignora indisponibilidade de localStorage
    }
    window.location.reload();
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  public render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const lang = getStoredLanguage();
    const t = (key: string) => translate(lang, key);
    const errMessage = this.state.error?.message || t("errorBoundary.fallbackMessage");
    const detailsText = this.buildDetailsText();

    return (
      <div
        role="alert"
        style={{
          minHeight: "100vh",
          width: "100%",
          background: "var(--bg-base, #0d0f14)",
          color: "var(--text-primary, #e6e9f0)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          fontFamily: "var(--font-ui, 'Segoe UI', system-ui, sans-serif)"
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: 720,
            background: "var(--bg-surface, #141821)",
            border: "1px solid var(--border-strong, #364159)",
            borderRadius: "var(--radius-lg, 12px)",
            padding: 20,
            display: "flex",
            flexDirection: "column",
            gap: 14,
            boxShadow: "0 20px 56px rgba(0, 0, 0, 0.6)"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <div>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: 0.7,
                  color: "var(--status-danger, #ef4444)",
                  marginBottom: 4
                }}
              >
                {t("errorBoundary.eyebrow")}
              </div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                {t("errorBoundary.title")}
              </h2>
            </div>
          </div>

          <div
            style={{
              padding: "10px 12px",
              borderRadius: "var(--radius-sm, 6px)",
              background: "rgba(239, 68, 68, 0.12)",
              border: "1px solid rgba(239, 68, 68, 0.45)",
              color: "#fecaca",
              fontSize: 13,
              fontWeight: 600,
              wordBreak: "break-word"
            }}
          >
            {errMessage}
          </div>

          <pre
            style={{
              margin: 0,
              padding: 12,
              maxHeight: 260,
              overflow: "auto",
              borderRadius: "var(--radius-sm, 6px)",
              background: "var(--bg-base, #0d0f14)",
              border: "1px solid var(--border-subtle, #252c3d)",
              color: "var(--text-secondary, #9aa5bc)",
              fontFamily: "var(--font-mono, Consolas, monospace)",
              fontSize: 11.5,
              lineHeight: 1.45,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word"
            }}
          >
            {detailsText}
          </pre>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void this.handleCopy()}
            >
              {this.state.copied ? t("errorBoundary.copied") : t("errorBoundary.copy")}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={this.handleResetLayoutAndReload}
            >
              {t("errorBoundary.resetLayout")}
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={this.handleReload}
            >
              {t("errorBoundary.reload")}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
