# ComfyUI Studio

Aplicativo desktop aberto, modular e **local-first** (Electron + React + TypeScript) para criação, organização e gerenciamento de imagens via **ComfyUI** local. Projetado para trabalhar com múltiplos motores de geração, catálogo de LoRAs em 2 níveis, modo **Air-Gap (offline)**, **Bridge API local** (`127.0.0.1:18189`) para integração com jogos e ferramentas externas, além de uma pasta `runtime/` totalmente aberta para edição e modding em JSON.

---

## Principais Recursos

- **Múltiplos Motores & Perfis de Estilo:** suporte pronto para workflows de **SDXL** (Illustrious, NoobAI V-Pred, Pony V6), **Anima DiT**, **Z-Image Turbo** e **Qwen Edit**, com presets de sampler, CFG, resolução e prefixos editáveis em `runtime/data/styles/`.
- **Catálogo de LoRAs em 2 Níveis (`Motor/Categoria`):** scanner offline de cabeçalhos `.safetensors` (extração de metadados e trigger words locais), empilhamento de múltiplas LoRAs com pesos separados de modelo/CLIP e validação automática de compatibilidade por família de motor.
- **Modo Air-Gap (Offline) & Firewall de Privacidade:** bloqueio de tráfego externo por padrão (`offlineMode: true`) com *allowlist* configurável de domínios e log de auditoria de rede.
- **Bridge API Local (`127.0.0.1:18189`):** servidor REST + WebSocket local (com `authToken` opcional) para conectar projetos externos (ex.: Ren'Py, RPG Maker, Godot, Unity ou jogos/ferramentas customizadas), com fila ao vivo, resolução de slots, espelhamento local (`mirrorDir` + `studio_manifest.json`) e exportação bidirecional.
- **Estúdio de Criação Completo:**
  - **TXT2IMG**, **IMG2IMG** e **Inpaint** com canvas 2D integrado (pincel, borracha, desfazer e opacidade).
  - **Diretor de Pose & Referência:** ControlNet (incluindo Union ProMax / Model Patches), IP-Adapter e Stage 2D.
  - **Pós-processamento & Detailers:** Face/Eyes/Hands Detailer, Cross-Engine Detailer, Upscale, Recorte PNG (RMBG / BiRefNet / PyMatting), LUTs cinematográficas e Film Grain.
  - **Leitores de Imagem VLM:** extração de prompts via workflows locais de **Florence-2**, **JoyCaption** e **WD14**.
  - **Assistente & Tradutor de Prompts:** autocomplete de tags Danbooru, tradução PT-BR → EN com preservação de sintaxe de prompt e suporte a LLM local OpenAI-compatible (LM Studio / Ollama / KoboldCpp).
- **Galeria Permanente & Backup `.zip`:** indexação leve em disco via protocolo local `studio-file://` (sem carregar imagens em Base64 na RAM) e exportação/restauração segura de fichas e configurações em `.zip`.

---

## Pré-requisitos

- **Node.js** (v18+ ou v20+ recomendado) e **npm**.
- **ComfyUI** instalado e rodando localmente em `http://127.0.0.1:8188`.
- **Configuração inicial (`runtime/config.json`):**
  - Ao iniciar pela primeira vez (ou editando diretamente `runtime/config.json` / janela **Rede** no app), informe os caminhos locais da sua instalação do ComfyUI:
    - `comfyUrl`: endereço do servidor ComfyUI (padrão: `"http://127.0.0.1:8188"`).
    - `comfyLorasDir`: caminho local da pasta `models/loras` do seu ComfyUI (usado pelo scanner offline de LoRAs).
    - `comfyOutputDir`: caminho local da pasta `output` do seu ComfyUI (usado pela galeria permanente offline).
    - `offlineMode`: mantém o app em modo Air-Gap (`true` por padrão).
    - `bridgeApi`: servidor local em `127.0.0.1:18189` com `authToken` opcional.

---

## Como Rodar em Desenvolvimento e Gerar Build Portátil

1. **Instale as dependências:**
   ```bash
   npm install
   ```

2. **Execute em modo de desenvolvimento:**
   ```bash
   npm run dev
   ```

3. **Valide os tipos TypeScript (opcional):**
   ```bash
   npm run typecheck
   ```

4. **Compile o build de produção (Electron + Vite):**
   ```bash
   npm run build
   ```

5. **Gere a distribuição portátil para Windows:**
   ```bash
   npm run dist:portable
   ```

---

## Estrutura Aberta (`runtime/`)

O **ComfyUI Studio** mantém configurações, workflows, estilos e fichas **fora do executável compilado**, dentro da pasta `runtime/`, permitindo customização e modding sem precisar recompilar o aplicativo:

```text
runtime/
├── config.json              # URL do ComfyUI, modo Air-Gap, caminhos locais e Bridge API
├── LEIA-ME_MODDING.md       # Guia detalhado para customização de workflows e JSONs
├── workflows/               # Workflows ComfyUI (*.json) e mapas de injeção (*.map.json)
└── data/
    ├── styles/              # Perfis de estilo e motores (SDXL, Illustrious, Pony, Anima, Z-Image, Qwen)
    ├── characters/          # Fichas de personagens (JSON)
    ├── outfits/             # Fichas de roupas (JSON)
    ├── scenes/              # Fichas de cenários (JSON)
    ├── dictionary/          # Dicionários de tags, poses e catálogos auxiliares
    ├── projects/            # Projetos conectados localmente (ignorado no Git)
    ├── refs/                # Imagens de referência locais (ignorado no Git)
    ├── history/             # Índice da galeria local (ignorado no Git)
    ├── cache/               # Índices de cache locais (ignorado no Git)
    └── backups/             # Snapshots de segurança locais (ignorado no Git)
```

---

## Licença

Copyright (C) 2026 Lopes22

Este projeto é software livre licenciado sob a **GNU Affero General Public License v3.0 (AGPL-3.0)**.
Consulte o arquivo [LICENSE](./LICENSE) para o texto completo.

- Você pode usar, estudar, modificar e compartilhar o código livremente.
- Qualquer modificação redistribuída (incluindo executáveis compilados ou versões executadas em servidor/rede) **deve** manter a mesma licença **AGPL-3.0** e disponibilizar o código-fonte completo.
