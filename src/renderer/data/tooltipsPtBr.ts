export interface TooltipSpec {
  title: string;
  text: string;
  tip?: string;
  shortcut?: string;
}

export const TOOLTIPS_PT_BR: Record<string, TooltipSpec> = {
  // === Navegação, Top Bar & Atalhos ===
  nav_studio: {
    title: "Estúdio Livre",
    text: "Workspace principal de criação com 6 motores, Palco 2D, IMG2IMG/Inpaint, LoRAs, Detailers e LUTs.",
    shortcut: "Ctrl+Shift+1"
  },
  nav_projects: {
    title: "Projetos Conectados",
    text: "Gerencie jogos e apps externos com Split Ownership, matriz Roupas × Estados, fila Bridge e Espelho 0ms.",
    shortcut: "Ctrl+Shift+2"
  },
  nav_library: {
    title: "Biblioteca & Gerenciar",
    text: "Organize, duplique, promova e exporte personagens, roupas, cenários, estilos e referências faciais.",
    shortcut: "Ctrl+Shift+3"
  },
  topbar_cmd_palette: {
    title: "Paleta de Comandos Rápidos",
    text: "Busca instantânea de ações, modos, etapas do Pipeline, projetos, personagens, roupas, cenários e LUTs.",
    tip: "Use ↑/↓ para navegar, Enter para executar e Esc para fechar.",
    shortcut: "Ctrl+K"
  },
  topbar_generate: {
    title: "Gerar Imagem",
    text: "Compila o prompt, monta o workflow do motor ativo e envia para renderização no ComfyUI local.",
    tip: "Verifique a Faixa de Pipeline acima para confirmar LoRAs, Detailers, Upscale e RMBG ativos.",
    shortcut: "Ctrl+Enter"
  },

  // === Modos & Barra Superior ===
  mode_solo: {
    title: "Modo Solo / Sprite",
    text: "Geração focada em um personagem individual, retrato ou Sprite PNG com fundo transparente automático.",
    tip: "Para sprites de jogo, ligue RMBG-2.0 na Faixa de Pipeline."
  },
  mode_scenery: {
    title: "Modo Cenário Puro",
    text: "Gera ambientes e fundos limpos em paisagem aplicando filtro anti-pessoas automaticamente.",
    tip: "Combina muito bem com Anima DiT, Illustrious Cenários e LUT .cube."
  },
  mode_stage2d: {
    title: "Modo Palco 2D (Multi-Personagem)",
    text: "Divide a tela em zonas regionais (ConditioningSetAreaPercentage) para colocar 2 ou mais personagens sem misturar roupas ou cabelos.",
    tip: "Clique em qualquer caixa no canvas para editar o slot no Inspetor Direito."
  },
  mode_img2img: {
    title: "Modo IMG2IMG / Inpaint",
    text: "Edite imagens existentes, troque estilo inteiro ou pinte máscaras precisas com zoom de até 500%.",
    tip: "Use Espaço+Arrastar para mover o canvas e [ / ] para ajustar o pincel."
  },
  topbar_free_vram: {
    title: "Limpar VRAM / RAM",
    text: "Envia POST /free ao ComfyUI para descarregar checkpoints e encoders da GPU/RAM.",
    tip: "Ideal ao trocar entre SDXL, Anima, Z-Image e Qwen Edit na RTX 3060 (12 GB).",
    shortcut: "Ctrl+Shift+F"
  },
  topbar_bridge: {
    title: "Studio Bridge API (:18189)",
    text: "Servidor local loopback (127.0.0.1) que conecta jogos e apps externos ao Studio em tempo real via REST + WebSocket.",
    tip: "Clique esquerdo abre Projetos · Botão direito reinicia a Bridge."
  },
  topbar_offline: {
    title: "Modo Offline (Air-Gap) vs Whitelist",
    text: "Em Offline, o Studio bloqueia qualquer tráfego externo. Em Whitelist, libera apenas domínios autorizados (tradutores/Danbooru/Civitai)."
  },
  topbar_backup: {
    title: "Backup / Fichas (.zip)",
    text: "Exporta ou restaura todas as suas fichas, estilos e configurações em um arquivo .zip e cria atalho no Desktop."
  },
  topbar_runtime: {
    title: "Pasta runtime/",
    text: "Abre a pasta local aberta onde ficam todas as fichas JSON, projetos, referências e workflows do ComfyUI Studio."
  },

  // === Acordeões da Direção Criativa (Coluna Esquerda) ===
  dir_prompt: {
    title: "Prompt & Tags",
    text: "Escreva tags Danbooru ou frases naturais. O tradutor PT-BR → EN e o autocomplete local funcionam sem internet.",
    tip: "Use Embeddings SDXL negativos (lazyneg/lazyhand) em 1 clique para melhorar anatomia."
  },
  dir_character: {
    title: "Personagem Modular",
    text: "Seleciona uma ficha salva (Corpo + Rosto + Cabelo + LoRAs + Rosto Mestre) independente da roupa.",
    tip: "Use Portrait Master para ajustar rosto e corpo por sliders visuais."
  },
  dir_outfit: {
    title: "Roupa Independente",
    text: "Veste qualquer personagem com uma roupa reutilizável sem precisar reescrever o prompt."
  },
  dir_scene: {
    title: "Cenário & Clima",
    text: "Define o ambiente, iluminação e atmosfera de fundo da cena."
  },
  dir_poses: {
    title: "Poses, Câmera & Expressão",
    text: "Catálogo visual de enquadramentos, lentes, ângulos de câmera, poses corporais e expressões faciais."
  },

  // === IMG2IMG / Inpaint ===
  img2img_remake: {
    title: "Remake / Trocar Estilo",
    text: "Reimagina a imagem inteira mantendo composição e cores aproximadas.",
    tip: "Denoise 0.25–0.35 para retoques fiéis · 0.45–0.60 para trocar estilo."
  },
  img2img_inpaint: {
    title: "Inpaint (Pintar Máscara)",
    text: "Pinte exatamente a região que deseja corrigir ou trocar (ex.: rosto, mão, roupa). O restante permanece 100% preservado."
  },
  img2img_autoread: {
    title: "Auto-Ler Tags desta Imagem",
    text: "Analisa a imagem fonte com WD14 / Florence-2 / JoyCaption e extrai as tags automaticamente para facilitar edições fiéis."
  },
  img2img_compare: {
    title: "Comparar Antes / Depois",
    text: "Abre o comparador interativo com cortina deslizante entre a imagem fonte original e a última imagem gerada."
  },
  inpaint_brush: {
    title: "Pincel de Máscara",
    text: "Pinta em vermelho a área que será refeita pela IA.",
    tip: "Roda do mouse faz zoom até 500% · Espaço+Arrastar move a tela.",
    shortcut: "[ / ]"
  },
  inpaint_eraser: {
    title: "Borracha de Máscara",
    text: "Apaga partes pintadas da máscara para proteger áreas que não devem ser alteradas na geração."
  },
  inpaint_opacity: {
    title: "Opacidade da Máscara",
    text: "Ajusta apenas a transparência visual da máscara vermelha no editor para enxergar melhor os detalhes por baixo."
  },
  inpaint_denoise: {
    title: "Denoise (Força da Mudança)",
    text: "Controla o quanto a IA pode alterar a área mascarada.",
    tip: "0.30–0.45: correções sutis · 0.60–0.85: troca objetos ou roupas inteiras."
  },
  inpaint_context_factor: {
    title: "Context Factor (Área de Contexto)",
    text: "Quanto da imagem ao redor da máscara a IA enxerga para entender iluminação e anatomia antes de recortar.",
    tip: "Padrão recomendado: 2.0x."
  },
  inpaint_mask_blend: {
    title: "Mask Blend Pixels (Suavização)",
    text: "Suaviza a transição nas bordas da máscara ao colar o resultado de volta, evitando costuras visíveis.",
    tip: "Padrão recomendado: 32px."
  },
  inpaint_mask_expand: {
    title: "Expandir Máscara",
    text: "Aumenta automaticamente a área pintada em alguns pixels para cobrir bordas de cabelo, contorno ou sombras."
  },
  inpaint_mask_invert: {
    title: "Inverter Máscara",
    text: "Protege o que você pintou e redesenha todo o resto (útil para trocar o fundo mantendo o personagem intacto)."
  },
  inpaint_colormatch: {
    title: "ColorMatch Pós-Inpaint",
    text: "Equaliza automaticamente o tom de cor e contraste da área refeita com a imagem original para evitar manchas."
  },
  inpaint_colormatch_strength: {
    title: "Força do ColorMatch",
    text: "Define a intensidade do ajuste de cor pós-inpaint.",
    tip: "0.10–0.25 mantém naturalidade sem lavar os tons."
  },

  // === Parâmetros & Acabamento (Inspetor Direito) ===
  param_steps: {
    title: "Steps (Passos de Difusão)",
    text: "Quantidade de iterações de refinamento da imagem.",
    tip: "SDXL/Illustrious: 24–30 · Anima: 24–28 · Z-Image Turbo: 8–12 · Qwen Edit: 4."
  },
  param_cfg: {
    title: "CFG (Fidelidade ao Prompt)",
    text: "Quanto maior, mais estrito ao prompt; valores altos demais saturam as cores.",
    tip: "Illustrious/NoobAI: 4.5–6.0 · Pony: 6.0–7.0 · Z-Image/Qwen: 1.0."
  },
  param_sampler: {
    title: "Sampler",
    text: "Algoritmo que remove ruído a cada passo.",
    tip: "euler_ancestral é ótimo para anime; dpmpp_2m_sde entrega texturas mais ricas."
  },
  param_scheduler: {
    title: "Scheduler",
    text: "Curva de distribuição de ruído entre os passos (normal, karras ou simple conforme o motor)."
  },
  param_clip_skip: {
    title: "CLIP Skip",
    text: "Camada do encoder de texto usada em SDXL/Illustrious/Pony.",
    tip: "Use -2 para estilos anime e -1 para realismo/3D."
  },
  param_vae: {
    title: "VAE (Decodificador de Imagem)",
    text: "Converte o latente final em pixels RGB. 'Baked VAE' usa o VAE embutido no checkpoint."
  },
  param_seed: {
    title: "Seed (-1 = Aleatória)",
    text: "Número que define o ruído inicial. Travar a seed permite reproduzir ou ajustar pequenas variações da mesma imagem."
  },
  param_denoise: {
    title: "Denoise Base",
    text: "Força da geração no KSampler principal (1.0 para criação do zero em Txt2Img)."
  },
  param_vpred: {
    title: "V-Prediction (V-Pred)",
    text: "Ativa amostragem v_prediction + ZSNR exigida por checkpoints NoobAI V-Pred e Illustrious V-Pred.",
    tip: "Deixe desligado em checkpoints EPS comuns para evitar imagem lavada."
  },
  param_hires: {
    title: "HiRes Fix / Upscaler",
    text: "Amplia a resolução final com modelos 2x/4x (NomosUni, IllustrationJaNai, UltraSharp) e segundo passe suave de detalhes.",
    tip: "Na RTX 3060 (12 GB), prefira fator 1.5x com 2xNomosUni_span para maior velocidade."
  },
  param_detailers: {
    title: "Detailers (ADetailer / FaceDetailer)",
    text: "Detecta rosto, olhos, mãos ou roupas automaticamente e refina cada região em alta resolução."
  },
  param_sam: {
    title: "Modelo SAM (Segment Anything)",
    text: "Recorta a silhueta exata dentro da caixa BBOX do Detailer.",
    tip: "Use sam_vit_b_01ec64.pth em Z-Image/Qwen para economizar VRAM/RAM (RTX 3060 12 GB)."
  },
  param_rmbg: {
    title: "Recorte de Sprite (RMBG-2.0 / BiRefNet-HR)",
    text: "Remove automaticamente o fundo da imagem gerada entregando um PNG RGBA transparente pronto para jogos.",
    tip: "Mantenha unload_model ativo para liberar VRAM imediatamente após o recorte."
  },
  param_lut: {
    title: "LUT Cinematográfica (.cube)",
    text: "Aplica gradação de cor estilo filme/cinema no pós-processamento (nunca tinge a transparência de sprites).",
    tip: "sRGB (slay): 0.60–0.85 · Película PoLUT/Film-Print: 0.45–0.70."
  },
  param_film_grain: {
    title: "Film Grain (Granulação Analógica)",
    text: "Adiciona granulação fotográfica sutil para quebrar o aspecto plástico em cenas realistas ou retratos."
  },
  param_ipadapter: {
    title: "Referência Facial (IP-Adapter)",
    text: "Mantém a identidade facial de um personagem consistente entre gerações usando uma foto de Rosto Mestre.",
    tip: "Disponível em motores SDXL (Illustrious, Pony, NoobAI)."
  },
  param_ipadapter_mode: {
    title: "Modo da Referência Facial",
    text: "Sprite Seguro (anti-zoom para corpo inteiro), Apenas no Rosto (injeta só no FaceDetailer) ou Completo (retratos/close-ups)."
  },
  param_controlnet: {
    title: "ControlNet / Model Patches",
    text: "Usa uma imagem guia (pose DWPose, profundidade Depth ou contorno LineArt) para controlar a estrutura da cena.",
    tip: "Suporta ControlNet SDXL, anima-lllite (Anima) e Z-Image-Fun-Union (Z-Image)."
  },
  param_raw: {
    title: "Modo Raw / Override",
    text: "Permite editar manualmente o prompt final compilado ou enviar um JSON de workflow customizado direto ao ComfyUI.",
    tip: "Quando ativo, sobrepõe as escolhas modulares da coluna esquerda."
  },

  // === Palco 2D ===
  stage2d_presets: {
    title: "Presets do Palco 2D",
    text: "Organiza automaticamente as caixas regionais na tela (Lado a Lado, Trio ou 1º Plano + Fundo)."
  },
  stage2d_strength: {
    title: "Força da Região (ConditioningSetArea)",
    text: "Controla a prioridade do prompt deste slot dentro da área demarcada no Palco 2D.",
    tip: "Valores entre 0.90 e 1.15 evitam sangramento entre personagens."
  },

  // === Projetos & Biblioteca ===
  proj_policy: {
    title: "Política de Resolução da Bridge",
    text: "Define como o Studio responde quando um jogo pede um asset que ainda não existe (Fallback 0ms, Sob Demanda ou Somente Aprovados)."
  },
  proj_mirror_dir: {
    title: "Espelho Local 0ms (mirrorDir)",
    text: "Pasta onde o Studio copia imagens ★ Oficiais e mantém o studio_manifest.json para o jogo carregar em 0ms mesmo offline."
  },
  proj_sync_mirror: {
    title: "Sincronizar Espelho 0ms",
    text: "Reescreve imediatamente o studio_manifest.json e garante que todas as imagens ★ Oficiais estejam espelhadas na pasta do jogo."
  },
  proj_request_sync: {
    title: "Pedir Sync ao App Externo",
    text: "Emite evento WebSocket solicitando que o jogo conectado reenvie sua lista atualizada de personagens, roupas e cenários."
  },
  proj_connect_folder: {
    title: "Conectar Pasta de Jogo / App",
    text: "Detecta automaticamente a engine da pasta (Dark Ages, Ren'Py, RPG Maker, Godot, Unity ou Custom) e gera o manifesto comfyui-studio.project.json."
  },
  proj_connection_mode: {
    title: "Modo de Conexão (API Bridge vs Pasta Direta)",
    text: "API Bridge usa HTTP/WS em tempo real (:18189). Pasta Direta (folder_sync) grava sprites e cenários direto nas pastas do jogo sem servidor."
  },
  proj_derive_state: {
    title: "Derivar Estado",
    text: "Cria novas expressões ou estados (ex.: Faminto, Ferido) preservando pose e corpo da variante base via IMG2IMG ou Qwen Edit."
  },
  proj_roundtrip: {
    title: "Abrir no Estúdio Completo (Round-Trip)",
    text: "Carrega este slot com todas as tags e LoRAs no Estúdio Livre para edição fina e devolve a imagem pronta direto para o slot."
  },
  proj_approve: {
    title: "Aprovar como ★ Oficial",
    text: "Marca esta variante como oficial do slot, copia para o Espelho 0ms e notifica o jogo em tempo real."
  },
  proj_reject: {
    title: "Descartar Variante",
    text: "Remove esta variante do slot e registra a seed rejeitada para evitar repetição."
  },
  proj_tag_editor: {
    title: "Editor de Tags (Mesclar vs Substituir)",
    text: "Split Ownership: o App envia a verdade do jogo e o Studio aplica ajustes de prompt (Mesclar) ou substitui integralmente sem quebrar o sync."
  },
  proj_cleanup: {
    title: "Faxina de Variantes Não-Oficiais",
    text: "Apaga do disco apenas variantes extras/descartadas liberando espaço, sem nunca tocar nas imagens ★ Oficiais nem em rostos mestres."
  },
  proj_exports_queue: {
    title: "Fila de Exportação para App Externo",
    text: "Envia roupas, personagens, cenários ou tags criadas no Studio para o jogo importar com confirmação (✓ Salvo no Jogo)."
  },
  proj_outfit_category: {
    title: "Categoria / Aba da Roupa",
    text: "Define em qual aba/camada do jogo esta roupa será organizada (ex.: Corte, Viagem, Íntima, Banho, Cosplay), com sugestão automática pelas tags."
  }
};
