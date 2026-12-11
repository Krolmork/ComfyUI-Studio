# ComfyUI Studio v1.2 — Guia de Modding e Personalização (`runtime/`)

A pasta `runtime/` fica **100% externa e editável** ao lado do executável `ComfyUI Studio.exe`.
Você pode editar estilos, poses, dicionários PT-BR, workflows de geração/leitura, fichas de personagens ou políticas de rede **sem precisar recompilar o `.exe`**.

Após qualquer edição manual nos JSONs, clique em **"Recarregar JSONs"** no aplicativo (ou reinicie o Studio).

---

## 1. Como Adicionar Novos Checkpoints, VAEs e LoRAs

1. **Checkpoints:** coloque o arquivo `.safetensors` em `ComfyUI/models/checkpoints/`.
2. **VAEs externos** (ex.: `sdxl_vae.safetensors`): coloque em `ComfyUI/models/vae/`.
3. **LoRAs:** coloque em `ComfyUI/models/loras/` (inclusive em subpastas).
   - O Studio escaneia os cabeçalhos `.safetensors` 100% offline, detecta família/triggers e remove automaticamente do cache qualquer LoRA apagada do disco.
   - Metadados manuais ou baixados do Civitai (pull-only via SHA-256) ficam salvos em `runtime/data/cache/lora_catalog.json` e são preservados.
4. No **ComfyUI Studio**, clique em **"Atualizar"** para recarregar os modelos do ComfyUI local.

> **Dica:** Avisos de checkpoint ausente, CFG em V-Pred, sampler ou família de LoRA são sempre **informativos e não bloqueantes**.

---

## 2. Os 10 Perfis Oficiais de Estilo (`runtime/data/styles/`)

O Studio inclui 10 perfis calibrados prontos para uso ou edição:

1. `pony_3d_cyberrealistic.json` — Pony 3D Jogos / Realismo (`CyberRealisticPony_V18.0_F16.safetensors`)
2. `pony_realismo_v22.json` — Pony Realismo Cru / DAZ 3D (`PonyRealism_v2.2_VAE.safetensors`)
3. `pony_anime_prefect_v6.json` — Pony Anime Estilizado (`prefect_pony_v6.fp16.safetensors`)
4. `pony_anime_wai_v140.json` — Pony Anime Vibrante / NSFW (`waiANIPONYXL_v140.safetensors`)
5. `pony_base_v6.json` — Pony Base Referência (`ponyDiffusionV6XL_v6StartWithThisOne.safetensors`)
6. `illustrious_3dcg_nova_v9.json` — Illustrious 3DCG / Jogos (`Nova3DCGILV9.safetensors`)
7. `illustrious_anime_wai_v170.json` — Illustrious Anime Carro-Chefe (`waiIllustriousSDXL_v170.safetensors`)
8. `illustrious_anime_wai_nsfw_v120.json` — Illustrious Anime / NSFW (`waiNSFWIllustrious_v120.safetensors`)
9. `illustrious_anime_hassaku_v34.json` — Illustrious Anime Detalhado (`hassakuV3_4.safetensors`)
10. `noobai_vpred_v10.json` — NoobAI V-Pred — Luz Dramática & Sombras (`noobai-xl-vpred-v1.0.safetensors`)

- **`isVPred: true`**: injeta automaticamente `ModelSamplingDiscrete` (`sampling: "v_prediction"`, `zsnr: true`).
- **`defaultVae`**: `"baked"` usa o VAE embutido do checkpoint; um nome de arquivo (ex.: `"sdxl_vae.safetensors"`) injeta `VAELoader` automaticamente.

---

## 3. Diretor de Poses, Dicionário PT-BR e LLM Local (V1.2)

### Catálogo de Poses & Ângulos (`runtime/data/dictionary/poses_and_angles.json`)
- Contém mais de 100 poses, enquadramentos, ângulos de câmera, expressões e ações (incluindo categorias livres sem filtros).
- Você pode adicionar ou editar itens diretamente no JSON; cada entrada aceita `id`, `category`, `labelPt`, `tagsEn` e `descriptionPt`.

### Dicionário PT-BR → Tags Danbooru (`runtime/data/dictionary/pt_en_tags.json`)
- Usado pelo modal **"PT-BR → Tags"** para tradução 100% offline instantânea de expressões em português para tags otimizadas para Pony/Illustrious/NoobAI.
- Edite ou expanda livremente os termos em `pt_en_tags.json` para ensinar gírias, roupas, poses ou estilos próprios ao conversor.

### Integração com LLM Local (`localLlm` em `runtime/config.json`)
- O conversor **"PT-BR → Tags"** também suporta enriquecimento opcional via API local compatível com OpenAI (Ollama em `http://127.0.0.1:11434/v1/chat/completions`, LM Studio em `http://127.0.0.1:1234/v1/chat/completions`, etc.), respeitando o modo offline (tráfego `127.0.0.1` / `localhost` é sempre liberado).

---

## 4. Pipeline Completo: 9 Detailers, IMG2IMG / Inpaint e Leitores VLM

### 9 Passes de Detailer (`DetailersPanel`)
- **Anatomia Geral (6 passes):** Rosto, Olhos, Mãos, Cabelo, Roupas e Boca/Sorriso.
- **Anatomia +18 (3 passes):** Seios/Busto, Genitália Feminina e Genitália Masculina.
- Todos os passes compartilham um único `SAMLoader` e cada passe possui seletor próprio de detector (`bbox/` ou `segm/`), denoise, steps, CFG e prompt dedicado.

### IMG2IMG / Inpaint Nativo
- Selecione o modo **`IMG2IMG / Inpaint`** na barra superior para enviar uma imagem base (ou enviar direto da Galeria / resultado gerado).
- Pinte a máscara no canvas 2D integrado (pincel, borracha, tamanho, desfazer, limpar e opacidade).
- Sem máscara pintada, executa **IMG2IMG** clássico (`VAEEncode` + `KSampler` com `denoise` ajustável).
- Com máscara pintada, injeta automaticamente **`InpaintCropImproved` → `InpaintModelConditioning` → `KSampler` → `InpaintStitchImproved`** para edição cirúrgica de alta definição.

### Leitores de Imagem VLM (`runtime/workflows/`)
- **`leitor_florence2.json`**: leitor leve e rápido baseado em Florence-2 (`DownloadAndLoadFlorence2Model` + `Florence2Run`), ideal para placas com 8–12 GB de VRAM.
- **`leitor_joycaption.json`**: leitor detalhado com JoyCaption Beta 1 (`LayerUtility: JoyCaptionBeta1`), excelente para descrições ricas e sem censura.
- Antes de carregar o VLM, o Studio oferece limpeza automática de VRAM (`/free`) para evitar OOM e separa automaticamente o texto em 5 blocos (Personagem, Roupa, Pose, Cenário e Estilo).

---

## 5. Galeria Permanente em Disco e Protocolo Local

- **`comfyOutputDir` em `runtime/config.json`**: aponta para a pasta `output/` do seu ComfyUI local (ex.: `C:\Path\To\ComfyUI\output`). Editável em **"Rede"** ou direto no JSON.
- **`runtime/data/history/gallery_index.json`**: índice permanente de todas as imagens geradas pelo Studio (prompt, seed, estilo, checkpoint, personagem, favoritos e metadados).
- O carregamento usa o protocolo local seguro **`studio-file://`** com paginação e `loading="lazy"`, evitando carregar imagens em Base64 na RAM.
- Na janela **"Galeria"**, clique em **"Importar PNGs do ComfyUI (`output/`)"** para indexar também imagens geradas diretamente no ComfyUI (lendo os metadados PNG sem carregar os pixels na memória).

---

## 6. Backup / Restauração `.zip` e Atalho do Windows

- Clique em **"Backup / Fichas"** na barra superior para:
  - **Exportar Backup `.zip`**: salva suas fichas (`characters`, `outfits`, `scenes`), `styles`, `workflows`, `dictionary`, `refs`, `history`, `lora_catalog.json` e `config.json` (com opção de excluir CSVs pesados do Danbooru).
  - **Restaurar Backup `.zip`**: inspeciona o conteúdo antes de aplicar, cria automaticamente um snapshot de segurança em `runtime/data/backups/pre_restore_<timestamp>.zip`, valida proteção contra path traversal e permite escolher entre **Mesclar** ou **Substituir**.
  - **Criar Atalho na Área de Trabalho**: cria em 1 clique o atalho `ComfyUI Studio.lnk` na Área de Trabalho do Windows apontando para o executável com o ícone oficial.

---

## 7. Workflows Customizados (`.map.json`) e Rede (`runtime/config.json`)

- **Workflows:** qualquer par `<nome>.json` (API Format) + `<nome>.map.json` em `runtime/workflows/` é carregado automaticamente.
- **Firewall / Air-Gap (`runtime/config.json`):**
  - `offlineMode: true` bloqueia 100% do tráfego externo (apenas `127.0.0.1` / `localhost` e `studio-file://` permanecem ativos).
  - `offlineMode: false` libera apenas chamadas pull-only para domínios presentes em `allowedDomains`.

---

## 8. Mapa Completo de Pastas em `runtime/`

- `config.json` — URL do ComfyUI, `comfyOutputDir`, modo offline, `allowedDomains` e `localLlm`.
- `workflows/` — Workflows API (`base_sdxl.json`, `leitor_florence2.json`, `leitor_joycaption.json`, etc.) e seus `.map.json`.
- `data/styles/` — Os 10 perfis oficiais de estilo + seus perfis customizados.
- `data/characters/` — Fichas de personagens (Corpo, Rosto, Cabelo, LoRAs e referência facial).
- `data/outfits/` — Roupas e trajes independentes.
- `data/scenes/` — Cenários e ambientes reutilizáveis.
- `data/refs/` — Imagens de referência salvas para IP-Adapter, ControlNet e IMG2IMG.
- `data/dictionary/` — `poses_and_angles.json`, `pt_en_tags.json`, CSVs Danbooru e catálogo do Portrait Master.
- `data/history/` — `gallery_index.json` (histórico permanente da Galeria).
- `data/cache/` — `lora_catalog.json` e índice local de co-ocorrência de tags.
- `data/backups/` — Snapshots automáticos de pré-restauração (`pre_restore_*.zip`) e backups salvos.
