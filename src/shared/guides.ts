import { LoraFamily, LoraFolderEngine, ModelFamily, SpriteEdgeDetail, StyleProfile } from "./types";

export interface TechnicalGuideEntry {
  title: string;
  whatItDoes: string;
  whenToUse: string;
  compatibility: string;
  badge?: string;
}

// ============================================================================
// 1. Guias de Refino de Borda do Modo Sprite (LayerMask: RmBgUltra V2)
// ============================================================================
export const SPRITE_EDGE_DETAIL_OPTIONS: Array<{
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

export const SPRITE_EDGE_DETAIL_GUIDES: Record<SpriteEdgeDetail, TechnicalGuideEntry> = {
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

// ============================================================================
// 2. Guias dos 12 weight_type do IP-Adapter
// ============================================================================
export const IPADAPTER_WEIGHT_TYPE_GUIDES: Record<string, TechnicalGuideEntry> = {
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

// ============================================================================
// 3. Guias de Modelos IP-Adapter
// ============================================================================
export function getIpAdapterModelGuide(modelName: string): TechnicalGuideEntry {
  const lower = (modelName || "").toLowerCase();
  if (/noob|mark1/.test(lower)) {
    return {
      title: "NoobAI / Illustrious IP-Adapter (noobIPAMARK1)",
      badge: "Illustrious & NoobAI",
      whatItDoes:
        "IP-Adapter treinado especificamente no espaço latente Illustrious/NoobAI usando CLIP Vision bigG.",
      whenToUse:
        "Obrigatório para máxima fidelidade de rosto, cabelo e estilo nos perfis Illustrious (WAI, Nova3DCG, Hassaku) e NoobAI V-Pred.",
      compatibility:
        "Par exato: noobIPAMARK1_mark1.safetensors + CLIP-ViT-bigG-14-laion2B-39B-b160k.safetensors."
    };
  }
  if (/plus-face|faceid/.test(lower)) {
    return {
      title: "IP-Adapter Plus Face SDXL (ViT-H)",
      badge: "Pony & SDXL · Rosto",
      whatItDoes:
        "Modelo focado em consistência facial para arquitetura SDXL/Pony, preservando traços do rosto com alta fidelidade.",
      whenToUse:
        "Ideal para manter a identidade facial em CyberRealisticPony v18, PonyRealism v2.2 e modelos SDXL realistas/3D.",
      compatibility:
        "Par exato: ip-adapter-plus-face_sdxl_vit-h.safetensors + CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors."
    };
  }
  if (/plus_sdxl|vit-h/.test(lower)) {
    return {
      title: "IP-Adapter Plus SDXL Geral (ViT-H)",
      badge: "Pony & SDXL · Geral/Estilo",
      whatItDoes:
        "IP-Adapter versátil para Pony/SDXL que captura personagem completo, roupas, estilo e composição.",
      whenToUse:
        "Recomendado para Pony Anime (Prefect Pony, WAI AniPony, Pony Base) ou para Style Transfer / Composition em Pony.",
      compatibility:
        "Par exato: ip-adapter-plus_sdxl_vit-h.safetensors + CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors."
    };
  }
  return {
    title: modelName || "Modelo IP-Adapter",
    whatItDoes:
      "Injeta características visuais (rosto, estilo ou composição) de uma imagem de referência diretamente na geração.",
    whenToUse:
      "Use para manter consistência entre vários sprites ou transferir estilo visual.",
    compatibility:
      "Illustrious/NoobAI → prefira noobIPAMARK1 + CLIP-ViT-bigG-14. Pony/SDXL → prefira plus-face / plus_sdxl + CLIP-ViT-H-14."
  };
}

export function checkIpAdapterCompatibility(
  family: ModelFamily,
  modelName: string,
  clipVisionName: string
): {
  compatible: boolean;
  warning?: string;
  recommendedModel: string;
  recommendedClip: string;
} {
  if (family === "anima" || family === "zimage" || family === "qwen_edit") {
    const label =
      family === "zimage"
        ? "Z-Image Turbo"
        : family === "qwen_edit"
          ? "Qwen-Image-Edit (GGUF)"
          : "Anima DiT";
    return {
      compatible: false,
      warning: `Motor ${label} não utiliza IP-Adapter SDXL — o bloco será ignorado automaticamente durante a geração neste motor.`,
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
      warning:
        "Conflito de CLIP Vision: noobIPAMARK1 exige CLIP-ViT-bigG-14 (usar ViT-H gera erro de dimensão no ComfyUI).",
      recommendedModel: recModel,
      recommendedClip: "CLIP-ViT-bigG-14-laion2B-39B-b160k.safetensors"
    };
  }
  if (!isNoobModel && /vit-h|plus-face|plus_sdxl/.test(mLower) && !isVitHClip) {
    return {
      compatible: false,
      warning:
        "Conflito de CLIP Vision: IP-Adapter SDXL ViT-H exige CLIP-ViT-H-14 (usar bigG gera erro de dimensão).",
      recommendedModel: modelName || recModel,
      recommendedClip: "CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors"
    };
  }
  if (isIllNoob && !isNoobModel && mLower) {
    return {
      compatible: false,
      warning: `Motor ${family.toUpperCase()} rende muito melhor com noobIPAMARK1 + CLIP-ViT-bigG-14 (o modelo atual é voltado para Pony/SDXL).`,
      recommendedModel: recModel,
      recommendedClip: recClip
    };
  }
  if (family === "pony" && isNoobModel) {
    return {
      compatible: false,
      warning:
        "Motor PONY rende melhor com ip-adapter-plus-face_sdxl_vit-h (ou plus_sdxl_vit-h) + CLIP-ViT-H-14 (noobIPAMARK1 é treinado para Illustrious/NoobAI).",
      recommendedModel: recModel,
      recommendedClip: recClip
    };
  }

  return { compatible: true, recommendedModel: recModel, recommendedClip: recClip };
}

// ============================================================================
// 4. Guias de Pré-processadores e Modos ControlNet
// ============================================================================
export const CONTROLNET_PREPROCESSOR_GUIDES: Record<string, TechnicalGuideEntry> = {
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

// ============================================================================
// 5. Resumo de Compatibilidade do Estilo / Checkpoint Ativo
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
  style?: StyleProfile | null
): CheckpointCompatibilitySummary {
  if (family === "zimage") {
    return {
      familyLabel: "Z-Image Turbo",
      familyBadgeClass: "fam-zimage",
      compatibleLorasHint:
        "Aceita apenas LoRAs da família Z-Image (LoRAs SDXL/Pony/Illustrious/Anima não são compatíveis).",
      ipAdapterHint:
        "IP-Adapter SDXL desativado no Z-Image. Para pose/estrutura, use Z-Image-Turbo-Fun-Controlnet-Union-2.1 na aba Referências/ControlNet.",
      cfgSamplerHint:
        "Analog Madness ZiT: 8–12 steps · CFG 1.0 (negativo ignorado) · euler + simple · AuraFlow shift 3.0 · frases naturais em inglês + Film Grain leve."
    };
  }
  if (family === "qwen_edit") {
    return {
      familyLabel: "Qwen Edit GGUF",
      familyBadgeClass: "fam-qwen_edit",
      compatibleLorasHint:
        "Aceita apenas LoRAs Qwen-Image/Qwen-Edit (LoRAs SDXL/Pony/Illustrious/Anima são incompatíveis).",
      ipAdapterHint:
        "Edição guiada diretamente pela imagem base no TextEncodeQwenImageEditPlus (IP-Adapter/ControlNet SDXL ignorados).",
      cfgSamplerHint:
        "Rapid-AIO v23 GGUF: 4 steps · CFG 1.0 · euler + simple · AuraFlow shift 3.0 + CFGNorm · carregue imagem em IMG2IMG e escreva o comando em inglês."
    };
  }
  if (family === "anima") {
    const isMoe = style?.id === "anima_moefussion_v31" || /moefussion/i.test(style?.defaultUnet ?? "");
    return {
      familyLabel: "Anima DiT",
      familyBadgeClass: "fam-anima",
      compatibleLorasHint:
        "Aceita apenas LoRAs da família Anima (LoRAs SDXL/Pony/Illustrious/NoobAI não são compatíveis).",
      ipAdapterHint:
        "IP-Adapter SDXL desativado no Anima. Para pose/depth/lineart/scribble, use os patches Anima LLLite na aba Referências/ControlNet.",
      cfgSamplerHint: isMoe
        ? "MoeFussion v3.1: er_sde + simple · CFG 3.0–4.0 · 30 steps · 832×1144 · prompts longos (>10 tags em minúsculas) + frases naturais · case-sensitive."
        : "WAI-ANIMA / Anima DiT: euler_ancestral + normal · CFG 4.0–5.0 (1.0 no Turbo) · 1024×1344 · tags com espaço + frases naturais + @artista · sem CLIP Skip."
    };
  }
  if (family === "noobai" || isVPred) {
    return {
      familyLabel: "NoobAI V-Pred",
      familyBadgeClass: "fam-noobai",
      compatibleLorasHint: "Aceita LoRAs NoobAI e Illustrious (evite LoRAs Pony).",
      ipAdapterHint: "noobIPAMARK1_mark1 + CLIP-ViT-bigG-14",
      cfgSamplerHint: "CFG 4.5–5.5 (máx. 6.0) · euler + normal · Clip Skip -1 · ModelSamplingDiscrete ativo."
    };
  }
  if (family === "illustrious") {
    return {
      familyLabel: "Illustrious XL",
      familyBadgeClass: "fam-illustrious",
      compatibleLorasHint: "Aceita LoRAs Illustrious e NoobAI (evite LoRAs Pony).",
      ipAdapterHint: "noobIPAMARK1_mark1 + CLIP-ViT-bigG-14",
      cfgSamplerHint:
        style?.id === "illustrious_3dcg_nova_v9"
          ? "Nova3DCG: CFG 3.5–5.0 (evite > 5.5) · euler_ancestral + normal · Clip Skip -2."
          : "CFG 5.0–6.5 · euler_ancestral / dpmpp_2m_sde · Clip Skip -2."
    };
  }
  if (family === "pony") {
    return {
      familyLabel: "Pony Diffusion XL",
      familyBadgeClass: "fam-pony",
      compatibleLorasHint: "Aceita LoRAs Pony / PDXL (evite LoRAs Illustrious/NoobAI).",
      ipAdapterHint:
        style?.category === "anime"
          ? "ip-adapter-plus_sdxl_vit-h + CLIP-ViT-H-14"
          : "ip-adapter-plus-face_sdxl_vit-h + CLIP-ViT-H-14",
      cfgSamplerHint:
        style?.id === "pony_realismo_v22"
          ? "PonyRealism v2.2: use dpmpp_2m_sde + karras (evite dpmpp_2m + karras) · CFG 6.0–7.0."
          : "Prefixo score_9..7 · CFG 5.0–7.0 · Clip Skip -2."
    };
  }
  return {
    familyLabel: "SDXL Base",
    familyBadgeClass: "fam-sdxl",
    compatibleLorasHint: "Aceita LoRAs SDXL genéricas.",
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

const ENGINE_DISPLAY_LABEL: Record<string, string> = {
  illustrious_noobai: "Illustrious/NoobAI",
  illustrious: "Illustrious",
  noobai: "NoobAI",
  pony: "Pony",
  anima: "Anima",
  zimage: "Z-Image",
  qwen_edit: "Qwen Edit",
  sdxl: "SDXL",
  flux: "Flux",
  sd15: "SD 1.5",
  unknown: "Desconhecido"
};

export function getLoraIncompatibilityReason(
  loraEngine: LoraFamily | LoraFolderEngine,
  activeFamily: ModelFamily
): string | null {
  const compat = isLoraCompatibleWithFamily(loraEngine, activeFamily);
  if (compat !== "incompatible") return null;

  const loraLabel = ENGINE_DISPLAY_LABEL[loraEngine] ?? loraEngine;
  const activeLabel = ENGINE_DISPLAY_LABEL[activeFamily] ?? activeFamily;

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
    return `LoRA ${loraLabel} em motor ${activeLabel} — risco de erro de tensor`;
  }
  return `LoRA ${loraLabel} em motor ${activeLabel} — pode degradar o resultado`;
}

export function formatLoraCategoryLabel(rawCategory: string): string {
  const trimmed = (rawCategory || "").trim();
  if (!trimmed) return "Geral";

  const exactMap: Record<string, string> = {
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

  const lower = trimmed.toLowerCase();
  if (exactMap[lower]) return exactMap[lower];

  return trimmed
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
