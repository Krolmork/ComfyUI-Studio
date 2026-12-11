import type { AppLanguage } from "../../shared/types";
import { TOOLTIPS_EN } from "./tooltipsEn";
import { TOOLTIPS_PT_BR, TooltipSpec } from "./tooltipsPtBr";

export type { TooltipSpec };
export { TOOLTIPS_EN, TOOLTIPS_PT_BR };

export function getTooltip(key: string, lang: AppLanguage): TooltipSpec {
  if (lang === "pt-BR") {
    return TOOLTIPS_PT_BR[key] ?? TOOLTIPS_EN[key] ?? { title: key, text: "" };
  }
  return TOOLTIPS_EN[key] ?? TOOLTIPS_PT_BR[key] ?? { title: key, text: "" };
}
