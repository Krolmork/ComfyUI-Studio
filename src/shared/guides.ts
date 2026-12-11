import {
  AppLanguage,
  LoraFamily,
  LoraFolderEngine,
  ModelFamily,
  SpriteEdgeDetail,
  StyleProfile
} from "./types";

export interface TechnicalGuideEntry {
  title: string;
  whatItDoes: string;
  whenToUse: string;
  compatibility: string;
  badge?: string;
}

// ============================================================================
// 1. Sprite Mode Edge Detail Guides (LayerMask: RmBgUltra V2)
// ============================================================================
export const SPRITE_EDGE_DETAIL_OPTIONS: Array<{
  value: SpriteEdgeDetail;
  label: string;
}> = [
  { value: "none", label: "Direct / Fast (No Extra Refinement — Zero Errors)" },
  { value: "PyMatting", label: "PyMatting (Recommended / Offline — Great for Hair)" },
  { value: "GuidedFilter", label: "GuidedFilter (Requires opencv-contrib in ComfyUI)" },
  { value: "VITMatte", label: "VITMatte (High precision — Downloads model on 1st run)" },
  { value: "VITMatte(local)", label: "VITMatte (Local — If already downloaded)" },
  {
    value: "vitmatte-base-composition-1k",
    label: "VITMatte Base 1K (Heavier / Maximum detail)"
  }
];

const SPRITE_EDGE_DETAIL_OPTIONS_PT: Array<{
  value: SpriteEdgeDetail;
  label: string;
}> = [
  { value: "none", label: "Direto / Rápido (Sem Refino Extra — Zero Erros)" },
  { value: "PyMatting", label: "PyMatting (Recomendado / Offline — Ótimo p/ Cabelos)" },
  { value: "GuidedFilter", label: "GuidedFilter (Requer opencv-contrib no ComfyUI)" },
  { value: "VITMatte", label: "VITMatte (Alta precisão — Baixa modelo na 1ª vez)" },
  { value: "VITMatte(local)", label: "VITMatte (Local — Se já baixado)" },
  {
    value: "vitmatte-base-composition-1k",
    label: "VITMatte Base 1K (Mais pesado / Maior detalhe)"
  }
];

export function getSpriteEdgeDetailOptions(
  lang: AppLanguage = "en"
): Array<{ value: SpriteEdgeDetail; label: string }> {
  return lang === "pt-BR" ? SPRITE_EDGE_DETAIL_OPTIONS_PT : SPRITE_EDGE_DETAIL_OPTIONS;
}

export const SPRITE_EDGE_DETAIL_GUIDES: Record<SpriteEdgeDetail, TechnicalGuideEntry> = {
  none: {
    title: "Direct / Fast (Pure RMBG-1.4)",
    badge: "Zero Errors · Fastest",
    whatItDoes:
      "Disables edge post-processing (process_detail = false) and cuts out using only the pure RMBG-1.4 network.",
    whenToUse:
      "Use when you want maximum speed, clean silhouettes, or if extra edge-refinement libraries are not installed.",
    compatibility:
      "100% compatible with any portable/offline ComfyUI installation. Zero external dependencies."
  },
  PyMatting: {
    title: "PyMatting (Offline Alpha Matting)",
    badge: "Recommended · Offline",
    whatItDoes:
      "Refines transparency transitions on fine edges (hair strands, lace, fur, and sheer fabrics) using mathematical alpha matting.",
    whenToUse:
      "Best default choice for RPG/Visual Novel sprites (3D, realistic, or anime) without white halos or jagged hair edges.",
    compatibility:
      "100% offline and already included in most ComfyUI LayerStyle packages. Does not require opencv-contrib."
  },
  GuidedFilter: {
    title: "GuidedFilter (OpenCV Guided Filter)",
    badge: "Requires opencv-contrib",
    whatItDoes:
      "Smooths and aligns the alpha mask using the cv2.ximgproc.guidedFilter algorithm with low computational cost.",
    whenToUse:
      "Only if you installed opencv-contrib-python in your ComfyUI's python_embeded environment.",
    compatibility:
      "Warning: default portable ComfyUI only ships opencv-python (without ximgproc) and fails with 'name guidedFilter is not defined'. Prefer PyMatting or Direct."
  },
  VITMatte: {
    title: "VITMatte (High-Precision Transformer)",
    badge: "High Precision · Downloads on 1st run",
    whatItDoes:
      "Runs a dedicated Vision Transformer neural network to generate an ultra-detailed alpha channel on flowing hair and veils.",
    whenToUse:
      "Ideal for high-resolution final sprites with complex backgrounds where PyMatting left minor artifacts.",
    compatibility:
      "Requires initial VITMatte model download by ComfyUI (needs internet on 1st run) and uses more VRAM."
  },
  "VITMatte(local)": {
    title: "VITMatte (Local)",
    badge: "Offline · Requires Local Model",
    whatItDoes:
      "Same neural precision as VITMatte, strictly loading weights already downloaded on disk.",
    whenToUse:
      "When you already downloaded the local VITMatte files and want to run your PC in offline mode.",
    compatibility:
      "Works offline only if local VITMatte weights already exist in ComfyUI's models/vitmatte folder."
  },
  "vitmatte-base-composition-1k": {
    title: "VITMatte Base 1K (Maximum Detail)",
    badge: "Heaviest · Max Detail",
    whatItDoes:
      "Larger version (Base 1K) of the VITMatte model, focused on separating microscopic details of hair, smoke, and sheer fabrics.",
    whenToUse:
      "For final artwork / 2K+ sprites with complex lighting when you have spare VRAM.",
    compatibility:
      "Requires more VRAM and processing time; requires the vitmatte-base-composition-1k model available in ComfyUI."
  }
};

const SPRITE_EDGE_DETAIL_GUIDES_PT: Record<SpriteEdgeDetail, TechnicalGuideEntry> = {
  none: {
    title: "Direto / Rápido (RMBG-1.4 Puro)",
    badge: "Zero Erros · Mais Rápido",
    whatItDoes:
      "Desativa o pós-processamento de borda (process_detail = false) e recorta usando apenas a rede RMBG-1.4 pura.",
    whenToUse:
      "Use quando quiser velocidade máxima, silhuetas limpas ou se qualquer biblioteca extra de refino de borda não estiver instalada.",
    compatibility:
      "100% compatível com qualquer instalação ComfyUI portátil/offline. Zero dependências externas."
  },
  PyMatting: {
    title: "PyMatting (Alpha Matting Offline)",
    badge: "Recomendado · Offline",
    whatItDoes:
      "Refina a transição de transparência nas bordas finas (fios de cabelo, rendas, pelos e transparências) usando alpha matting matemático.",
    whenToUse:
      "Melhor escolha padrão para sprites de RPG/Visual Novel (3D, realista ou anime) sem halos brancos ou serrilhados no cabelo.",
    compatibility:
      "100% offline e já incluso na maioria dos pacotes LayerStyle do ComfyUI. Não requer opencv-contrib."
  },
  GuidedFilter: {
    title: "GuidedFilter (Filtro Guiado OpenCV)",
    badge: "Requer opencv-contrib",
    whatItDoes:
      "Suaviza e alinha a máscara alfa usando o algoritmo cv2.ximgproc.guidedFilter com baixo custo computacional.",
    whenToUse:
      "Somente se você instalou opencv-contrib-python no python_embeded do seu ComfyUI.",
    compatibility:
      "Atenção: o ComfyUI portátil padrão traz apenas opencv-python (sem ximgproc) e falha com 'name guidedFilter is not defined'. Prefira PyMatting ou Direto."
  },
  VITMatte: {
    title: "VITMatte (Transformer de Alta Precisão)",
    badge: "Alta Precisão · Baixa na 1ª vez",
    whatItDoes:
      "Executa uma rede neural Vision Transformer dedicada para gerar um canal alfa ultra-detalhado em cabelos esvoaçantes e véus.",
    whenToUse:
      "Ideal para sprites finais em alta resolução com fundos complexos onde PyMatting deixou pequenos resíduos.",
    compatibility:
      "Requer download inicial do modelo VITMatte pelo ComfyUI (precisa de internet na 1ª execução) e consome mais VRAM."
  },
  "VITMatte(local)": {
    title: "VITMatte (Local)",
    badge: "Offline · Requer Modelo Local",
    whatItDoes:
      "Mesma precisão neural do VITMatte, porém carregando estritamente os pesos já baixados em disco.",
    whenToUse:
      "Quando você já baixou os arquivos locais do VITMatte e quer rodar com o PC em modo offline.",
    compatibility:
      "Funciona offline somente se os pesos locais do VITMatte já existirem na pasta models/vitmatte do ComfyUI."
  },
  "vitmatte-base-composition-1k": {
    title: "VITMatte Base 1K (Detalhe Máximo)",
    badge: "Mais Pesado · Máximo Detalhe",
    whatItDoes:
      "Versão maior (Base 1K) do modelo VITMatte, focada em separar detalhes microscópicos de cabelo, fumaça e tecidos finos.",
    whenToUse:
      "Para artes finais / sprites 2K+ com iluminação complexa quando você tem VRAM sobrando.",
    compatibility:
      "Exige mais VRAM e tempo de processamento; requer o modelo vitmatte-base-composition-1k disponível no ComfyUI."
  }
};

export function getSpriteEdgeDetailGuides(
  lang: AppLanguage = "en"
): Record<SpriteEdgeDetail, TechnicalGuideEntry> {
  return lang === "pt-BR" ? SPRITE_EDGE_DETAIL_GUIDES_PT : SPRITE_EDGE_DETAIL_GUIDES;
}

// ============================================================================
// 2. IP-Adapter 12 weight_type Guides
// ============================================================================
export const IPADAPTER_WEIGHT_TYPE_GUIDES: Record<string, TechnicalGuideEntry> = {
  linear: {
    title: "Linear (Standard Balance)",
    badge: "Best for Face",
    whatItDoes:
      "Applies reference image influence uniformly across all UNet layers (structure, face, texture, and style).",
    whenToUse:
      "First choice for maintaining facial consistency and character identity without distorting the scene.",
    compatibility: "Works with Pony, Illustrious, NoobAI, and SDXL. Ideal weight: 0.65 to 0.85."
  },
  "ease in": {
    title: "Ease In (Focus on Final Details)",
    badge: "More Texture Focus",
    whatItDoes:
      "Starts weak in early layers (structure/pose) and progressively increases in final layers (details, traits, and texture).",
    whenToUse:
      "When you want the prompt to control pose/framing while pulling facial appearance and finish from the reference.",
    compatibility: "Great on Illustrious/NoobAI and Pony to preserve pose freedom."
  },
  "ease out": {
    title: "Ease Out (Focus on Initial Structure)",
    badge: "More Shape Focus",
    whatItDoes:
      "Strong in early silhouette/structure layers and softens in final finishing layers.",
    whenToUse:
      "When you want to inherit silhouette/proportions from the reference while letting the checkpoint freely redraw skin, linework, and lighting.",
    compatibility: "Compatible with all SDXL/Pony/Illustrious models."
  },
  "ease in-out": {
    title: "Ease In-Out (Natural Smooth Curve)",
    badge: "Best for Natural Face",
    whatItDoes:
      "Applies a smooth S-curve transition, reducing rigidity at the extremes and avoiding a 'pasted-on' or artificial look.",
    whenToUse:
      "Excellent alternative to linear for keeping the face identical with new expressions and more natural lighting.",
    compatibility: "Highly recommended for PonyRealism, CyberRealisticPony, and WAI Illustrious."
  },
  "reverse in-out": {
    title: "Reverse In-Out (Strong Extremes, Soft Middle)",
    badge: "Experimental",
    whatItDoes:
      "Inverts the curve: strengthens start/end edges and reduces influence in the middle UNet block.",
    whenToUse:
      "To blend overall composition + final finish from the reference while letting the middle of generation vary more via prompt.",
    compatibility: "Compatible with SDXL/Pony/Illustrious; use moderate weight (0.5 to 0.75)."
  },
  "weak input": {
    title: "Weak Input (Softened Input)",
    badge: "Free Pose",
    whatItDoes:
      "Reduces weight on Input Blocks responsible for macro geometry and framing.",
    whenToUse:
      "When the reference locks pose or camera angle too tightly and you want to free up framing.",
    compatibility: "Great when combining IP-Adapter with new poses or ControlNet OpenPose."
  },
  "weak output": {
    title: "Weak Output (Softened Output)",
    badge: "Free Finish",
    whatItDoes:
      "Reduces weight on Output Blocks responsible for brushwork, colors, and render style.",
    whenToUse:
      "When using a realistic reference on an anime checkpoint (or vice versa) without contaminating the target art style.",
    compatibility: "Very useful for transferring a character across families (e.g., photo → Illustrious Anime)."
  },
  "weak middle": {
    title: "Weak Middle (Softened Middle)",
    badge: "Flexible Semantics",
    whatItDoes:
      "Lowers strength in the central Middle Block, softening heavy conceptual transfer.",
    whenToUse:
      "When the reference imposes unwanted extra outfits or objects into the scene.",
    compatibility: "Works well in Pony and Illustrious when changing outfits while keeping the face."
  },
  "strong middle": {
    title: "Strong Middle (Reinforced Middle)",
    badge: "Strong Concept",
    whatItDoes:
      "Concentrates influence in the neural network's central semantic block.",
    whenToUse:
      "To strongly pull the core identity/concept of the image while keeping the checkpoint's output style.",
    compatibility: "Compatible with all SDXL engines; avoid weight > 1.0."
  },
  "style transfer": {
    title: "Style Transfer",
    badge: "Best for Copying Style",
    whatItDoes:
      "Directs attention specifically to color palette, lighting, texture, and brushwork — ignoring the original composition.",
    whenToUse:
      "When you want to copy the art style/lighting of a reference without copying its character or pose.",
    compatibility: "Works best with general models (ip-adapter-plus_sdxl_vit-h or noobIPAMARK1)."
  },
  composition: {
    title: "Composition (Layout Copy)",
    badge: "Best for Framing",
    whatItDoes:
      "Prioritizes spatial blocks to reproduce the layout, framing, and scene distribution of the reference image.",
    whenToUse:
      "When you want to recreate a scene's framing/layout using different characters and style.",
    compatibility: "Excellent alongside new prompts; works in Pony, Illustrious, and NoobAI."
  },
  "strong style transfer": {
    title: "Strong Style Transfer (Intense Style)",
    badge: "Aggressive Style",
    whatItDoes:
      "More aggressive version of Style Transfer that strongly imposes the reference's palette, contrast, and aesthetic.",
    whenToUse:
      "When regular 'style transfer' is too subtle and you want to radically transform the generation's look.",
    compatibility: "Caution on V-Pred (NoobAI): keep weight between 0.5 and 0.8 to avoid oversaturation."
  }
};

const IPADAPTER_WEIGHT_TYPE_GUIDES_PT: Record<string, TechnicalGuideEntry> = {
  linear: {
    title: "Linear (Equilíbrio Padrão)",
    badge: "Melhor p/ Rosto",
    whatItDoes:
      "Aplica a influência da imagem de referência de forma uniforme em todas as camadas da UNet (estrutura, rosto, textura e estilo).",
    whenToUse:
      "Primeira escolha para manter consistência facial e identidade de personagem sem distorcer a cena.",
    compatibility: "Funciona com Pony, Illustrious, NoobAI e SDXL. Peso ideal: 0.65 a 0.85."
  },
  "ease in": {
    title: "Ease In (Foco em Detalhes Finais)",
    badge: "Mais Foco em Textura",
    whatItDoes:
      "Começa fraco nas camadas iniciais (estrutura/pose) e aumenta progressivamente nas camadas finais (detalhes, traços e textura).",
    whenToUse:
      "Quando você quer que o prompt controle a pose/enquadramento, mas puxando aparência facial e acabamento da referência.",
    compatibility: "Ótimo em Illustrious/NoobAI e Pony para preservar liberdade de pose."
  },
  "ease out": {
    title: "Ease Out (Foco em Estrutura Inicial)",
    badge: "Mais Foco em Forma",
    whatItDoes:
      "Forte nas camadas iniciais de silhueta/estrutura e suaviza nas camadas finais de acabamento.",
    whenToUse:
      "Quando deseja herdar a silhueta/proporções da referência, mas deixar o checkpoint redesenhar livremente pele, traço e iluminação.",
    compatibility: "Compatível com todos os modelos SDXL/Pony/Illustrious."
  },
  "ease in-out": {
    title: "Ease In-Out (Curva Suave Natural)",
    badge: "Melhor p/ Rosto Natural",
    whatItDoes:
      "Aplica transição suave em curva S, reduzindo rigidez nas extremidades e evitando aparência 'colada' ou artificial.",
    whenToUse:
      "Excelente alternativa ao linear para manter o rosto idêntico com expressões novas e iluminação mais natural.",
    compatibility: "Muito recomendado para PonyRealism, CyberRealisticPony e WAI Illustrious."
  },
  "reverse in-out": {
    title: "Reverse In-Out (Extremos Fortes, Meio Suave)",
    badge: "Experimental",
    whatItDoes:
      "Inverte a curva: reforça as bordas inicial/final e reduz a atuação no bloco intermediário da UNet.",
    whenToUse:
      "Para misturar composição geral + acabamento final da referência permitindo que o meio da geração varie mais pelo prompt.",
    compatibility: "Compatível com SDXL/Pony/Illustrious; use peso moderado (0.5 a 0.75)."
  },
  "weak input": {
    title: "Weak Input (Entrada Suavizada)",
    badge: "Pose Livre",
    whatItDoes:
      "Reduz o peso nos blocos de entrada (Input Blocks) responsáveis pela geometria macro e enquadramento.",
    whenToUse:
      "Quando a referência está travando demais a pose ou o ângulo da câmera e você quer soltar o enquadramento.",
    compatibility: "Ótimo ao combinar IP-Adapter com poses novas ou ControlNet OpenPose."
  },
  "weak output": {
    title: "Weak Output (Saída Suavizada)",
    badge: "Acabamento Livre",
    whatItDoes:
      "Reduz o peso nos blocos de saída (Output Blocks) responsáveis por pincelada, cores e estilo de render.",
    whenToUse:
      "Quando usa uma referência realista em checkpoint anime (ou vice-versa) sem contaminar o traço do estilo alvo.",
    compatibility: "Muito útil para transferir personagem entre famílias (ex.: foto → Illustrious Anime)."
  },
  "weak middle": {
    title: "Weak Middle (Meio Suavizado)",
    badge: "Semântica Flexível",
    whatItDoes:
      "Diminui a força no bloco central (Middle Block), suavizando a transferência conceitual pesada.",
    whenToUse:
      "Quando a referência impõe roupas ou objetos extras indesejados na cena.",
    compatibility: "Funciona bem em Pony e Illustrious ao trocar de roupa mantendo o rosto."
  },
  "strong middle": {
    title: "Strong Middle (Meio Reforçado)",
    badge: "Conceito Forte",
    whatItDoes:
      "Concentra a influência no bloco central semântico da rede neural.",
    whenToUse:
      "Para puxar fortemente a identidade/conceito central da imagem mantendo o estilo de saída do checkpoint.",
    compatibility: "Compatível com todos os motores SDXL; evite peso > 1.0."
  },
  "style transfer": {
    title: "Style Transfer (Transferência de Estilo)",
    badge: "Melhor p/ Copiar Estilo",
    whatItDoes:
      "Direciona a atenção especificamente para paleta de cores, iluminação, textura e pincelada — ignorando a composição original.",
    whenToUse:
      "Quando você quer copiar o estilo artístico/iluminação de uma referência sem copiar o personagem ou a pose dela.",
    compatibility: "Funciona melhor com modelos gerais (ip-adapter-plus_sdxl_vit-h ou noobIPAMARK1)."
  },
  composition: {
    title: "Composition (Cópia de Composição)",
    badge: "Melhor p/ Enquadramento",
    whatItDoes:
      "Prioriza os blocos espaciais para reproduzir o layout, enquadramento e distribuição da cena da imagem de referência.",
    whenToUse:
      "Quando deseja recriar o enquadramento/disposição de uma cena usando outros personagens e estilo.",
    compatibility: "Excelente junto com prompts novos; funciona em Pony, Illustrious e NoobAI."
  },
  "strong style transfer": {
    title: "Strong Style Transfer (Estilo Intenso)",
    badge: "Estilo Agressivo",
    whatItDoes:
      "Versão mais agressiva de Style Transfer que impõe fortemente paleta, contraste e estética da referência.",
    whenToUse:
      "Quando 'style transfer' comum ficou sutil demais e você quer transformar radicalmente o visual da geração.",
    compatibility: "Atenção em V-Pred (NoobAI): mantenha o peso entre 0.5 e 0.8 para não saturar."
  }
};

export function getIpAdapterWeightTypeGuides(
  lang: AppLanguage = "en"
): Record<string, TechnicalGuideEntry> {
  return lang === "pt-BR" ? IPADAPTER_WEIGHT_TYPE_GUIDES_PT : IPADAPTER_WEIGHT_TYPE_GUIDES;
}

// ============================================================================
// 3. IP-Adapter Model Guides
// ============================================================================
export function getIpAdapterModelGuide(
  modelName: string,
  lang: AppLanguage = "en"
): TechnicalGuideEntry {
  const isPt = lang === "pt-BR";
  const lower = (modelName || "").toLowerCase();
  if (/noob|mark1/.test(lower)) {
    return isPt
      ? {
          title: "NoobAI / Illustrious IP-Adapter (noobIPAMARK1)",
          badge: "Illustrious & NoobAI",
          whatItDoes:
            "IP-Adapter treinado especificamente no espaço latente Illustrious/NoobAI usando CLIP Vision bigG.",
          whenToUse:
            "Obrigatório para máxima fidelidade de rosto, cabelo e estilo nos perfis Illustrious (WAI, Nova3DCG, Hassaku) e NoobAI V-Pred.",
          compatibility:
            "Par exato: noobIPAMARK1_mark1.safetensors + CLIP-ViT-bigG-14-laion2B-39B-b160k.safetensors."
        }
      : {
          title: "NoobAI / Illustrious IP-Adapter (noobIPAMARK1)",
          badge: "Illustrious & NoobAI",
          whatItDoes:
            "IP-Adapter trained specifically in the Illustrious/NoobAI latent space using CLIP Vision bigG.",
          whenToUse:
            "Essential for maximum fidelity of face, hair, and style on Illustrious (WAI, Nova3DCG, Hassaku) and NoobAI V-Pred profiles.",
          compatibility:
            "Exact pair: noobIPAMARK1_mark1.safetensors + CLIP-ViT-bigG-14-laion2B-39B-b160k.safetensors."
        };
  }
  if (/plus-face|faceid/.test(lower)) {
    return isPt
      ? {
          title: "IP-Adapter Plus Face SDXL (ViT-H)",
          badge: "Pony & SDXL · Rosto",
          whatItDoes:
            "Modelo focado em consistência facial para arquitetura SDXL/Pony, preservando traços do rosto com alta fidelidade.",
          whenToUse:
            "Ideal para manter a identidade facial em CyberRealisticPony v18, PonyRealism v2.2 e modelos SDXL realistas/3D.",
          compatibility:
            "Par exato: ip-adapter-plus-face_sdxl_vit-h.safetensors + CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors."
        }
      : {
          title: "IP-Adapter Plus Face SDXL (ViT-H)",
          badge: "Pony & SDXL · Face",
          whatItDoes:
            "Model focused on facial consistency for SDXL/Pony architecture, preserving facial traits with high fidelity.",
          whenToUse:
            "Ideal for maintaining facial identity on CyberRealisticPony v18, PonyRealism v2.2, and realistic/3D SDXL models.",
          compatibility:
            "Exact pair: ip-adapter-plus-face_sdxl_vit-h.safetensors + CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors."
        };
  }
  if (/plus_sdxl|vit-h/.test(lower)) {
    return isPt
      ? {
          title: "IP-Adapter Plus SDXL Geral (ViT-H)",
          badge: "Pony & SDXL · Geral/Estilo",
          whatItDoes:
            "IP-Adapter versátil para Pony/SDXL que captura personagem completo, roupas, estilo e composição.",
          whenToUse:
            "Recomendado para Pony Anime (Prefect Pony, WAI AniPony, Pony Base) ou para Style Transfer / Composition em Pony.",
          compatibility:
            "Par exato: ip-adapter-plus_sdxl_vit-h.safetensors + CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors."
        }
      : {
          title: "IP-Adapter Plus SDXL General (ViT-H)",
          badge: "Pony & SDXL · General/Style",
          whatItDoes:
            "Versatile IP-Adapter for Pony/SDXL that captures full character, outfits, style, and composition.",
          whenToUse:
            "Recommended for Pony Anime (Prefect Pony, WAI AniPony, Pony Base) or for Style Transfer / Composition on Pony.",
          compatibility:
            "Exact pair: ip-adapter-plus_sdxl_vit-h.safetensors + CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors."
        };
  }
  return isPt
    ? {
        title: modelName || "Modelo IP-Adapter",
        whatItDoes:
          "Injeta características visuais (rosto, estilo ou composição) de uma imagem de referência diretamente na geração.",
        whenToUse:
          "Use para manter consistência entre vários sprites ou transferir estilo visual.",
        compatibility:
          "Illustrious/NoobAI → prefira noobIPAMARK1 + CLIP-ViT-bigG-14. Pony/SDXL → prefira plus-face / plus_sdxl + CLIP-ViT-H-14."
      }
    : {
        title: modelName || "IP-Adapter Model",
        whatItDoes:
          "Injects visual features (face, style, or composition) from a reference image directly into generation.",
        whenToUse:
          "Use to keep consistency across multiple sprites or transfer visual style.",
        compatibility:
          "Illustrious/NoobAI → prefer noobIPAMARK1 + CLIP-ViT-bigG-14. Pony/SDXL → prefer plus-face / plus_sdxl + CLIP-ViT-H-14."
      };
}

export function checkIpAdapterCompatibility(
  family: ModelFamily,
  modelName: string,
  clipVisionName: string,
  lang: AppLanguage = "en"
): {
  compatible: boolean;
  warning?: string;
  recommendedModel: string;
  recommendedClip: string;
} {
  const isPt = lang === "pt-BR";
  if (family === "anima" || family === "zimage" || family === "qwen_edit") {
    const label =
      family === "zimage"
        ? "Z-Image Turbo"
        : family === "qwen_edit"
          ? "Qwen-Image-Edit (GGUF)"
          : "Anima DiT";
    return {
      compatible: false,
      warning: isPt
        ? `Motor ${label} não utiliza IP-Adapter SDXL — o bloco será ignorado automaticamente durante a geração neste motor.`
        : `${label} engine does not use SDXL IP-Adapter — this block will be automatically skipped during generation on this engine.`,
      recommendedModel: "",
      recommendedClip: ""
    };
  }
  const isIllNoob = family === "illustrious" || family === "noobai";
  const recModel = isIllNoob
    ? "noobIPAMARK1_mark1.safetensors"
    : "ip-adapter-plus-face_sdxl_vit-h.safetensors";
  const recClip = isIllNoob
    ? "CLIP-ViT-bigG-14-laion2B-39B-b160k.safetensors"
    : "CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors";

  const mLower = (modelName || "").toLowerCase();
  const cLower = (clipVisionName || "").toLowerCase();
  const isNoobModel = /noob|mark1/.test(mLower);
  const isBigGClip = /bigg|big-g|big_g/.test(cLower);
  const isVitHClip = /vit-h|vith/.test(cLower);

  if (isNoobModel && !isBigGClip) {
    return {
      compatible: false,
      warning: isPt
        ? "Conflito de CLIP Vision: noobIPAMARK1 exige CLIP-ViT-bigG-14 (usar ViT-H gera erro de dimensão no ComfyUI)."
        : "CLIP Vision mismatch: noobIPAMARK1 requires CLIP-ViT-bigG-14 (using ViT-H causes a dimension error in ComfyUI).",
      recommendedModel: recModel,
      recommendedClip: "CLIP-ViT-bigG-14-laion2B-39B-b160k.safetensors"
    };
  }
  if (!isNoobModel && /vit-h|plus-face|plus_sdxl/.test(mLower) && !isVitHClip) {
    return {
      compatible: false,
      warning: isPt
        ? "Conflito de CLIP Vision: IP-Adapter SDXL ViT-H exige CLIP-ViT-H-14 (usar bigG gera erro de dimensão)."
        : "CLIP Vision mismatch: SDXL ViT-H IP-Adapter requires CLIP-ViT-H-14 (using bigG causes a dimension error).",
      recommendedModel: modelName || recModel,
      recommendedClip: "CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors"
    };
  }
  if (isIllNoob && !isNoobModel && mLower) {
    return {
      compatible: false,
      warning: isPt
        ? `Motor ${family.toUpperCase()} rende muito melhor com noobIPAMARK1 + CLIP-ViT-bigG-14 (o modelo atual é voltado para Pony/SDXL).`
        : `${family.toUpperCase()} engine performs much better with noobIPAMARK1 + CLIP-ViT-bigG-14 (current model is geared toward Pony/SDXL).`,
      recommendedModel: recModel,
      recommendedClip: recClip
    };
  }
  if (family === "pony" && isNoobModel) {
    return {
      compatible: false,
      warning: isPt
        ? "Motor PONY rende melhor com ip-adapter-plus-face_sdxl_vit-h (ou plus_sdxl_vit-h) + CLIP-ViT-H-14 (noobIPAMARK1 é treinado para Illustrious/NoobAI)."
        : "PONY engine performs better with ip-adapter-plus-face_sdxl_vit-h (or plus_sdxl_vit-h) + CLIP-ViT-H-14 (noobIPAMARK1 is trained for Illustrious/NoobAI).",
      recommendedModel: recModel,
      recommendedClip: recClip
    };
  }

  return { compatible: true, recommendedModel: recModel, recommendedClip: recClip };
}

// ============================================================================
// 4. ControlNet Preprocessor & Mode Guides
// ============================================================================
export const CONTROLNET_PREPROCESSOR_GUIDES: Record<string, TechnicalGuideEntry> = {
  none: {
    title: "None (Pre-made Guide Image)",
    badge: "Direct",
    whatItDoes:
      "Sends the selected image directly to ControlNet without applying a preprocessor.",
    whenToUse:
      "Use only if your image is already an OpenPose skeleton map, grayscale depth map, or ready-made lineart.",
    compatibility: "Universal. For regular photos or sprites, choose DWPreprocessor, LineArt, or Depth."
  },
  DWPreprocessor: {
    title: "DWPose (Body + Hands + Face Skeleton)",
    badge: "Best for Pose Lock",
    whatItDoes:
      "Extracts the full skeleton (body, finger joints, and facial keypoints) from the reference image.",
    whenToUse:
      "Best option to lock the exact pose of a full-body sprite or scene without copying clothes or face.",
    compatibility:
      "Works seamlessly with ControlNet Union ProMax (type: openpose) on Pony, Illustrious, and NoobAI."
  },
  OpenposePreprocessor: {
    title: "Classic OpenPose",
    badge: "Classic Pose",
    whatItDoes: "Detects main body joints as a colored OpenPose stick figure.",
    whenToUse:
      "Lightweight alternative to DWPose when you only need overall body posture.",
    compatibility: "Compatible with Union ProMax (openpose) and SDXL OpenPose ControlNets."
  },
  CannyEdgePreprocessor: {
    title: "Canny (Hard Edges)",
    badge: "Exact Contour",
    whatItDoes:
      "Detects crisp high-contrast edges (silhouette, clothing folds, architecture, and objects).",
    whenToUse:
      "When you want to redraw an image keeping nearly 100% of the silhouette, clothing, and objects in place.",
    compatibility: "Use with Union ProMax in canny/lineart/anime_lineart/mlsd mode."
  },
  LineArtPreprocessor: {
    title: "LineArt (Realistic / 3D Lines)",
    badge: "Faithful Redraw",
    whatItDoes:
      "Extracts clean, smooth lines from photographs, 3D renders, or detailed illustrations.",
    whenToUse:
      "Ideal for preserving clothing, hair, and proportion contours when changing style or lighting.",
    compatibility: "Use with Union ProMax in canny/lineart/anime_lineart/mlsd mode."
  },
  AnimeLineArtPreprocessor: {
    title: "Anime LineArt",
    badge: "Ideal for Anime",
    whatItDoes:
      "Extracts clean lineart optimized for 2D/anime illustrations, ignoring background textures.",
    whenToUse:
      "Excellent for re-rendering anime sprites or swapping palette/checkpoint while keeping the drawing faithful.",
    compatibility: "Great with WAI Illustrious, Hassaku, NoobAI, and Pony Anime."
  },
  DepthAnythingV2Preprocessor: {
    title: "Depth Anything V2 (3D Depth)",
    badge: "Best for Scenery & Volume",
    whatItDoes:
      "Creates an accurate depth map (closer areas are brighter, farther areas are darker).",
    whenToUse:
      "Ideal for preserving scenery perspective, 3D body volume, and character-to-background distance.",
    compatibility: "Use with Union ProMax in depth mode. Excellent for 3D (Nova3DCG / CyberRealisticPony)."
  },
  DepthAnythingPreprocessor: {
    title: "Depth Anything V1 (Depth)",
    badge: "Classic Depth",
    whatItDoes: "Generates a scene depth map to guide perspective and volume.",
    whenToUse: "Compatible fallback if Depth Anything V2 is not available.",
    compatibility: "Use with Union ProMax in depth mode."
  }
};

const CONTROLNET_PREPROCESSOR_GUIDES_PT: Record<string, TechnicalGuideEntry> = {
  none: {
    title: "Nenhum (Imagem Guia Já Pronta)",
    badge: "Direto",
    whatItDoes:
      "Envia a imagem selecionada diretamente para o ControlNet sem aplicar pré-processador.",
    whenToUse:
      "Use somente se sua imagem já for um mapa de esqueleto OpenPose, mapa de profundidade (cinza) ou lineart pronto.",
    compatibility: "Universal. Para fotos ou sprites comuns, escolha DWPreprocessor, LineArt ou Depth."
  },
  DWPreprocessor: {
    title: "DWPose (Esqueleto Corpo + Mãos + Rosto)",
    badge: "Melhor p/ Travar Pose",
    whatItDoes:
      "Extrai o esqueleto completo (corpo, dedos das mãos e pontos faciais) da imagem de referência.",
    whenToUse:
      "Melhor opção para travar exatamente a pose de um sprite de corpo inteiro ou cena sem copiar roupas nem rosto.",
    compatibility:
      "Funciona perfeitamente com ControlNet Union ProMax (tipo: openpose) em Pony, Illustrious e NoobAI."
  },
  OpenposePreprocessor: {
    title: "OpenPose Clássico",
    badge: "Pose Clássica",
    whatItDoes: "Detecta articulações principais do corpo em formato de boneco colorido OpenPose.",
    whenToUse:
      "Alternativa leve ao DWPose quando você precisa apenas da postura geral do corpo.",
    compatibility: "Compatível com Union ProMax (openpose) e ControlNets OpenPose SDXL."
  },
  CannyEdgePreprocessor: {
    title: "Canny (Bordas Rígidas)",
    badge: "Contorno Exato",
    whatItDoes:
      "Detecta bordas nítidas de alto contraste (silhueta, dobras de roupa, arquitetura e objetos).",
    whenToUse:
      "Quando você quer redesenhar uma imagem mantendo quase 100% da silhueta, roupas e objetos no mesmo lugar.",
    compatibility: "Use com Union ProMax no modo canny/lineart/anime_lineart/mlsd."
  },
  LineArtPreprocessor: {
    title: "LineArt (Traço Realista / 3D)",
    badge: "Redesenho Fiel",
    whatItDoes:
      "Extrai linhas limpas e suaves de fotografias, renders 3D ou ilustrações detalhadas.",
    whenToUse:
      "Ideal para preservar contornos de roupas, cabelos e proporções ao trocar estilo ou iluminação.",
    compatibility: "Use com Union ProMax no modo canny/lineart/anime_lineart/mlsd."
  },
  AnimeLineArtPreprocessor: {
    title: "Anime LineArt (Traço Anime)",
    badge: "Ideal p/ Anime",
    whatItDoes:
      "Extrai lineart limpo otimizado para ilustrações 2D/anime, ignorando texturas de fundo.",
    whenToUse:
      "Excelente para re-renderizar sprites anime ou trocar paleta/checkpoint mantendo o desenho fiel.",
    compatibility: "Ótimo com WAI Illustrious, Hassaku, NoobAI e Pony Anime."
  },
  DepthAnythingV2Preprocessor: {
    title: "Depth Anything V2 (Profundidade 3D)",
    badge: "Melhor p/ Cenários e Volume",
    whatItDoes:
      "Cria um mapa de profundidade preciso (o que está perto fica claro, o que está longe fica escuro).",
    whenToUse:
      "Ideal para preservar perspectiva de cenários, volume corporal 3D e distância entre personagem e fundo.",
    compatibility: "Use com Union ProMax no modo depth. Excelente em 3D (Nova3DCG / CyberRealisticPony)."
  },
  DepthAnythingPreprocessor: {
    title: "Depth Anything V1 (Profundidade)",
    badge: "Profundidade Clássica",
    whatItDoes: "Gera mapa de profundidade da cena para guiar perspectiva e volume.",
    whenToUse: "Alternativa compatível caso Depth Anything V2 não esteja disponível.",
    compatibility: "Use com Union ProMax no modo depth."
  }
};

export function getControlNetPreprocessorGuides(
  lang: AppLanguage = "en"
): Record<string, TechnicalGuideEntry> {
  return lang === "pt-BR" ? CONTROLNET_PREPROCESSOR_GUIDES_PT : CONTROLNET_PREPROCESSOR_GUIDES;
}

// ============================================================================
// 5. Active Style / Checkpoint Compatibility Summary
// ============================================================================
export interface CheckpointCompatibilitySummary {
  familyLabel: string;
  familyBadgeClass: string;
  compatibleLorasHint: string;
  ipAdapterHint: string;
  cfgSamplerHint: string;
}

export function getCheckpointCompatibilitySummary(
  family: ModelFamily,
  isVPred: boolean,
  style?: StyleProfile | null,
  lang: AppLanguage = "en"
): CheckpointCompatibilitySummary {
  const isPt = lang === "pt-BR";
  if (family === "zimage") {
    return {
      familyLabel: "Z-Image Turbo",
      familyBadgeClass: "fam-zimage",
      compatibleLorasHint: isPt
        ? "Aceita apenas LoRAs da família Z-Image (LoRAs SDXL/Pony/Illustrious/Anima não são compatíveis)."
        : "Accepts only Z-Image family LoRAs (SDXL/Pony/Illustrious/Anima LoRAs are incompatible).",
      ipAdapterHint: isPt
        ? "IP-Adapter SDXL desativado no Z-Image. Para pose/estrutura, use Z-Image-Turbo-Fun-Controlnet-Union-2.1 na aba Referências/ControlNet."
        : "SDXL IP-Adapter is disabled on Z-Image. For pose/structure, use Z-Image-Turbo-Fun-Controlnet-Union-2.1 in the References/ControlNet tab.",
      cfgSamplerHint: isPt
        ? "Analog Madness ZiT: 8–12 steps · CFG 1.0 (negativo ignorado) · euler + simple · AuraFlow shift 3.0 · frases naturais em inglês + Film Grain leve."
        : "Analog Madness ZiT: 8–12 steps · CFG 1.0 (negative ignored) · euler + simple · AuraFlow shift 3.0 · natural English sentences + subtle Film Grain."
    };
  }
  if (family === "qwen_edit") {
    return {
      familyLabel: "Qwen Edit GGUF",
      familyBadgeClass: "fam-qwen_edit",
      compatibleLorasHint: isPt
        ? "Aceita apenas LoRAs Qwen-Image/Qwen-Edit (LoRAs SDXL/Pony/Illustrious/Anima são incompatíveis)."
        : "Accepts only Qwen-Image/Qwen-Edit LoRAs (SDXL/Pony/Illustrious/Anima LoRAs are incompatible).",
      ipAdapterHint: isPt
        ? "Edição guiada diretamente pela imagem base no TextEncodeQwenImageEditPlus (IP-Adapter/ControlNet SDXL ignorados)."
        : "Editing guided directly by the base image in TextEncodeQwenImageEditPlus (SDXL IP-Adapter/ControlNet ignored).",
      cfgSamplerHint: isPt
        ? "Rapid-AIO v23 GGUF: 4 steps · CFG 1.0 · euler + simple · AuraFlow shift 3.0 + CFGNorm · carregue imagem em IMG2IMG e escreva o comando em inglês."
        : "Rapid-AIO v23 GGUF: 4 steps · CFG 1.0 · euler + simple · AuraFlow shift 3.0 + CFGNorm · load an image in IMG2IMG and write the edit command in English."
    };
  }
  if (family === "anima") {
    const isMoe = style?.id === "anima_moefussion_v31" || /moefussion/i.test(style?.defaultUnet ?? "");
    return {
      familyLabel: "Anima DiT",
      familyBadgeClass: "fam-anima",
      compatibleLorasHint: isPt
        ? "Aceita apenas LoRAs da família Anima (LoRAs SDXL/Pony/Illustrious/NoobAI não são compatíveis)."
        : "Accepts only Anima family LoRAs (SDXL/Pony/Illustrious/NoobAI LoRAs are incompatible).",
      ipAdapterHint: isPt
        ? "IP-Adapter SDXL desativado no Anima. Para pose/depth/lineart/scribble, use os patches Anima LLLite na aba Referências/ControlNet."
        : "SDXL IP-Adapter is disabled on Anima. For pose/depth/lineart/scribble, use Anima LLLite patches in the References/ControlNet tab.",
      cfgSamplerHint: isMoe
        ? isPt
          ? "MoeFussion v3.1: er_sde + simple · CFG 3.0–4.0 · 30 steps · 832×1144 · prompts longos (>10 tags em minúsculas) + frases naturais · case-sensitive."
          : "MoeFussion v3.1: er_sde + simple · CFG 3.0–4.0 · 30 steps · 832×1144 · long prompts (>10 lowercase tags) + natural sentences · case-sensitive."
        : isPt
          ? "WAI-ANIMA / Anima DiT: euler_ancestral + normal · CFG 4.0–5.0 (1.0 no Turbo) · 1024×1344 · tags com espaço + frases naturais + @artista · sem CLIP Skip."
          : "WAI-ANIMA / Anima DiT: euler_ancestral + normal · CFG 4.0–5.0 (1.0 on Turbo) · 1024×1344 · space-separated tags + natural sentences + @artist · no CLIP Skip."
    };
  }
  if (family === "noobai" || isVPred) {
    return {
      familyLabel: "NoobAI V-Pred",
      familyBadgeClass: "fam-noobai",
      compatibleLorasHint: isPt
        ? "Aceita LoRAs NoobAI e Illustrious (evite LoRAs Pony)."
        : "Accepts NoobAI and Illustrious LoRAs (avoid Pony LoRAs).",
      ipAdapterHint: "noobIPAMARK1_mark1 + CLIP-ViT-bigG-14",
      cfgSamplerHint: isPt
        ? "CFG 4.5–5.5 (máx. 6.0) · euler + normal · Clip Skip -1 · ModelSamplingDiscrete ativo."
        : "CFG 4.5–5.5 (max 6.0) · euler + normal · Clip Skip -1 · ModelSamplingDiscrete active."
    };
  }
  if (family === "illustrious") {
    return {
      familyLabel: "Illustrious XL",
      familyBadgeClass: "fam-illustrious",
      compatibleLorasHint: isPt
        ? "Aceita LoRAs Illustrious e NoobAI (evite LoRAs Pony)."
        : "Accepts Illustrious and NoobAI LoRAs (avoid Pony LoRAs).",
      ipAdapterHint: "noobIPAMARK1_mark1 + CLIP-ViT-bigG-14",
      cfgSamplerHint:
        style?.id === "illustrious_3dcg_nova_v9"
          ? isPt
            ? "Nova3DCG: CFG 3.5–5.0 (evite > 5.5) · euler_ancestral + normal · Clip Skip -2."
            : "Nova3DCG: CFG 3.5–5.0 (avoid > 5.5) · euler_ancestral + normal · Clip Skip -2."
          : "CFG 5.0–6.5 · euler_ancestral / dpmpp_2m_sde · Clip Skip -2."
    };
  }
  if (family === "pony") {
    return {
      familyLabel: "Pony Diffusion XL",
      familyBadgeClass: "fam-pony",
      compatibleLorasHint: isPt
        ? "Aceita LoRAs Pony / PDXL (evite LoRAs Illustrious/NoobAI)."
        : "Accepts Pony / PDXL LoRAs (avoid Illustrious/NoobAI LoRAs).",
      ipAdapterHint:
        style?.category === "anime"
          ? "ip-adapter-plus_sdxl_vit-h + CLIP-ViT-H-14"
          : "ip-adapter-plus-face_sdxl_vit-h + CLIP-ViT-H-14",
      cfgSamplerHint:
        style?.id === "pony_realismo_v22"
          ? isPt
            ? "PonyRealism v2.2: use dpmpp_2m_sde + karras (evite dpmpp_2m + karras) · CFG 6.0–7.0."
            : "PonyRealism v2.2: use dpmpp_2m_sde + karras (avoid dpmpp_2m + karras) · CFG 6.0–7.0."
          : isPt
            ? "Prefixo score_9..7 · CFG 5.0–7.0 · Clip Skip -2."
            : "score_9..7 prefix · CFG 5.0–7.0 · Clip Skip -2."
    };
  }
  return {
    familyLabel: "SDXL Base",
    familyBadgeClass: "fam-sdxl",
    compatibleLorasHint: isPt
      ? "Aceita LoRAs SDXL genéricas."
      : "Accepts generic SDXL LoRAs.",
    ipAdapterHint: "ip-adapter-plus-face_sdxl_vit-h + CLIP-ViT-H-14",
    cfgSamplerHint: "CFG 5.5–7.5 · dpmpp_2m_sde + karras · Clip Skip -2."
  };
}

export function isLoraCompatibleWithFamily(
  loraFamily: LoraFamily | LoraFolderEngine,
  activeFamily: ModelFamily
): "compatible" | "caution" | "incompatible" {
  if (loraFamily === "flux" || loraFamily === "sd15") {
    return "incompatible";
  }
  if (loraFamily === "unknown") {
    return "caution";
  }
  if (activeFamily === "anima") {
    return loraFamily === "anima" ? "compatible" : "incompatible";
  }
  if (activeFamily === "zimage") {
    return loraFamily === "zimage" ? "compatible" : "incompatible";
  }
  if (activeFamily === "qwen_edit") {
    return loraFamily === "qwen_edit" ? "compatible" : "incompatible";
  }
  if (loraFamily === "anima" || loraFamily === "zimage" || loraFamily === "qwen_edit") {
    return "incompatible";
  }
  if (loraFamily === "sdxl") {
    return "compatible";
  }
  if (activeFamily === "illustrious" || activeFamily === "noobai") {
    if (
      loraFamily === "illustrious_noobai" ||
      loraFamily === "illustrious" ||
      loraFamily === "noobai"
    ) {
      return "compatible";
    }
    return "incompatible";
  }
  if (activeFamily === "pony") {
    return loraFamily === "pony" ? "compatible" : "incompatible";
  }
  return "caution";
}

function getEngineDisplayLabel(engine: string, lang: AppLanguage): string {
  if (engine === "unknown") {
    return lang === "pt-BR" ? "Desconhecido" : "Unknown";
  }
  const map: Record<string, string> = {
    illustrious_noobai: "Illustrious/NoobAI",
    illustrious: "Illustrious",
    noobai: "NoobAI",
    pony: "Pony",
    anima: "Anima",
    zimage: "Z-Image",
    qwen_edit: "Qwen Edit",
    sdxl: "SDXL",
    flux: "Flux",
    sd15: "SD 1.5"
  };
  return map[engine] ?? engine;
}

export function getLoraIncompatibilityReason(
  loraEngine: LoraFamily | LoraFolderEngine,
  activeFamily: ModelFamily,
  lang: AppLanguage = "en"
): string | null {
  const compat = isLoraCompatibleWithFamily(loraEngine, activeFamily);
  if (compat !== "incompatible") return null;

  const loraLabel = getEngineDisplayLabel(loraEngine, lang);
  const activeLabel = getEngineDisplayLabel(activeFamily, lang);

  const isTensorMismatch =
    activeFamily === "anima" ||
    activeFamily === "zimage" ||
    activeFamily === "qwen_edit" ||
    loraEngine === "anima" ||
    loraEngine === "zimage" ||
    loraEngine === "qwen_edit" ||
    loraEngine === "flux" ||
    loraEngine === "sd15";

  if (isTensorMismatch) {
    return lang === "pt-BR"
      ? `LoRA ${loraLabel} em motor ${activeLabel} — risco de erro de tensor`
      : `${loraLabel} LoRA on ${activeLabel} engine — tensor mismatch risk`;
  }
  return lang === "pt-BR"
    ? `LoRA ${loraLabel} em motor ${activeLabel} — pode degradar o resultado`
    : `${loraLabel} LoRA on ${activeLabel} engine — may degrade output quality`;
}

export function formatLoraCategoryLabel(
  rawCategory: string,
  lang: AppLanguage = "en"
): string {
  const trimmed = (rawCategory || "").trim();
  if (!trimmed) return lang === "pt-BR" ? "Geral" : "General";

  const exactMapPt: Record<string, string> = {
    personagens: "Personagens",
    estilos: "Estilos",
    roupas_acessorios: "Roupas & Acessórios",
    roupas_poses: "Roupas & Poses",
    poses_acoes: "Poses & Ações",
    conceitos_nsfw: "Conceitos NSFW",
    sliders_detalhes: "Sliders & Detalhes",
    sliders_universais: "Sliders Universais",
    estilos_fotografia: "Estilos & Fotografia",
    aceleracao_lightning: "Aceleração Lightning",
    "acelerador de steps": "Acelerador de Steps",
    edicao_estilos: "Edição & Estilos",
    geral: "Geral"
  };

  const exactMapEn: Record<string, string> = {
    personagens: "Characters",
    estilos: "Styles",
    roupas_acessorios: "Outfits & Accessories",
    roupas_poses: "Outfits & Poses",
    poses_acoes: "Poses & Actions",
    conceitos_nsfw: "NSFW Concepts",
    sliders_detalhes: "Sliders & Details",
    sliders_universais: "Universal Sliders",
    estilos_fotografia: "Styles & Photography",
    aceleracao_lightning: "Lightning Acceleration",
    "acelerador de steps": "Step Accelerator",
    edicao_estilos: "Editing & Styles",
    geral: "General"
  };

  const lower = trimmed.toLowerCase();
  const map = lang === "pt-BR" ? exactMapPt : exactMapEn;
  if (map[lower]) return map[lower];

  return trimmed
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
