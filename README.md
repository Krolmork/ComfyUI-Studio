# ComfyUI Studio

> **A local-first, open-source desktop art direction hub built on top of ComfyUI — designed for modular character/outfit/state management, visual novels, illustrations, and indie game engines.**

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/Krolmork/ComfyUI-Studio?label=Download%20Portable)](https://github.com/Krolmork/ComfyUI-Studio/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20(x64)-0078D6)](#quick-start-windows-portable)
[![Local-First](https://img.shields.io/badge/Privacy-100%25%20Local%20%7C%20Air--Gap%20Ready-22c55e)](#open-architecture--modding)

> **Bilingual UI (v1.4.2):** Built-in English (`EN`) and Portuguese (`PT-BR`) interface, native menu, and interactive mouse tooltips — switch in one click from the bottom Status Bar (defaults to `EN`).

---

## Why ComfyUI Studio?

Managing dozens of loose prompts and raw node graphs becomes painful when you need **visual consistency across characters, outfits, expressions, and scenes**.

**ComfyUI Studio** uses your local ComfyUI installation as a headless rendering backend (`127.0.0.1:8188`) and puts a clean, **Canvas-First** desktop workspace on top of it — keeping every workflow, catalog, and character sheet in plain, editable JSON files outside the executable (**zero black box**).

Built and tested with **12 GB VRAM (RTX 3060) / 16 GB RAM** in mind.

---

## Quick Start (Windows Portable)

No Node.js or terminal required.

1. **Download** the latest portable `.zip` from **[GitHub Releases](https://github.com/Krolmork/ComfyUI-Studio/releases/latest)**.
2. **Extract** the folder anywhere on your PC (e.g. `C:\Apps\ComfyUI-Studio`).
3. Start your local **ComfyUI** server (default: `http://127.0.0.1:8188`).
4. Run **`ComfyUI Studio.exe`**.
5. Pick one of your installed checkpoints in the right-side **Engine & Model** inspector (`Ctrl+M`) and hit **Generate**.

> **Windows SmartScreen Note:** Because this is a free, unsigned open-source build, Windows may show *"Windows protected your PC"* on first launch. Click **More info → Run anyway** (or inspect and build directly from source below).

---

## Core Features

### 1. Modular Asset Library (Instead of Loose Prompts)
* **Characters, Outfits, States/Expressions, and Scenery** are stored as independent JSON files under `runtime/data/`.
* Swap outfits, poses, lighting, or backgrounds in seconds without rewriting prompts from scratch.
* Built-in **Portrait Master** modular character creator, offline Danbooru tag autocomplete with co-occurrence suggestions, and one-click PT-BR → EN translation.

### 2. Four Dedicated Workspaces
* **Solo / Sprite:** Fast single-subject generation with one-click transparent PNG cutout (`RMBG-2.0`, `BiRefNet-HR`, `BEN2`).
* **Pure Scenery:** Clean environments and backgrounds without character bleeding.
* **2D Stage:** Visual multi-character regional composition with drag-and-drop slots and independent outfits/IP-Adapter references.
* **IMG2IMG / Inpaint:** Mask painting canvas with zoom/pan (`50%–500%`), denoise presets, and crop-and-stitch support.

### 3. Connected Projects Hub (Game Dev & External Apps)
Keep game assets cleanly isolated from your free sandbox with **Split Ownership** (your project owns logic/tags; the Studio owns art direction, LoRAs, face references, and approved variants):
* **Outfit × State Matrix:** Generate, compare, discard, approve (**★ Official**), and derive new expressions/states via **IMG2IMG** or **Qwen Edit** while preserving pose and identity.
* **Plug-and-Play `folder_sync`:** Point to your game folder and auto-detect **Ren'Py, RPG Maker MZ/MV, Godot, or Unity** — approved assets export directly to your engine's folders and naming patterns.
* **Studio Bridge API (`127.0.0.1:18189` REST + WebSocket):** Real-time two-way sync with custom apps and engines, plus a `0ms` local disk mirror (`studio_manifest.json`) so your game runs even when ComfyUI Studio is closed.
* **Round-Trip Editing:** Open any project slot in the full Studio (with Inpaint, ControlNet, or 2D Stage) and send the approved result straight back to your project.

### 4. Multi-Engine & Modder-Friendly Pipeline
* **6 Supported Architectures:** Illustrious, Pony V6, NoobAI V-Pred, Anima DiT, Z-Image Turbo, and Qwen Edit (GGUF).
* **Interactive Pipeline Ribbon & `Ctrl+K` Command Palette:** Toggle stages directly (Base → LoRAs → Refs → Detailers → Upscale → RMBG → LUT/Color → Raw Override) with a heuristic 12 GB VRAM load indicator and one-click `/free` VRAM cleanup.
* **2-Level LoRA Library:** Auto-discovers installed LoRAs (`Engine/Category/`), supports negative weights (`-1.0` to `+1.5`), one-click trigger words, and non-blocking compatibility warnings.
* **Post-Processing & Precision Control:** 24 Detailers + SAM (`b`/`l`/`h`), sprite-safe IP-Adapter, ControlNet Multi-Engine, HiRes Upscale, 17 `.cube` LUTs, and Film Grain.

---

## Requirements & Optional ComfyUI Custom Nodes

**Core image generation works out-of-the-box on a standard ComfyUI installation** (no custom nodes required for native SDXL / Illustrious / Pony / NoobAI / Anima / Z-Image base workflows).

Advanced pipeline stages are modular and only require their respective ComfyUI packages when enabled:

| Feature / Stage | Required ComfyUI Custom Node(s) | Notes |
| :--- | :--- | :--- |
| **Base Generation (SDXL / Illustrious / Pony / NoobAI / Anima / Z-Image)** | *None (Native ComfyUI)* | Just select any installed checkpoint/UNET in the inspector. |
| **Qwen Edit (GGUF)** | `ComfyUI-GGUF` | Requires Qwen Edit GGUF + `Qwen2.5-VL-7B` + `mmproj` in `models/text_encoders/`. |
| **Transparent Sprite Cutout (RMBG)** | `ComfyUI-RMBG` or `ComfyUI_LayerStyle` | Supports `RMBG-2.0`, `BiRefNet-HR`, `BEN2` with `unload_model: true` for 12 GB VRAM. |
| **Detailers & SAM (`b`/`l`/`h`)** | `ComfyUI-Impact-Pack` + `ComfyUI-Impact-Subpack` | Face, eye, hand, and custom detector passes. |
| **IP-Adapter (Face & Style Ref)** | `ComfyUI_IPAdapter_plus` | Includes `Sprite Safe` and `FaceDetailer Only` modes. |
| **ControlNet & Preprocessors** | `comfyui_controlnet_aux` + `ComfyUI-Advanced-ControlNet` | Multi-engine ControlNet and Union support. |
| **Inpaint Crop & Stitch** | `comfyui-inpaint-cropandstitch` | High-precision masked inpainting. |
| **HiRes Upscale** | `ComfyUI_UltimateSDUpscale` | Tiled upscaling for 12 GB VRAM cards. |
| **17 `.cube` LUTs & Film Grain** | `comfyui-post-processing-nodes` | Color grading and film finish. |
| **Image Reader (Auto-Tagger)** | `comfyui-wd14-tagger`, `comfyui-florence2`, or `ComfyUI-JoyCaption` | Optional — extracts tags/captions from reference images. |

All optional nodes can be installed in one click through **ComfyUI-Manager**.

---

## Open Architecture & Modding

Everything lives in plain text inside the open `runtime/` folder next to `ComfyUI Studio.exe`:

```text
ComfyUI-Studio/
├── ComfyUI Studio.exe          # Portable desktop app (Electron)
└── runtime/                    # 100% open & editable without recompiling
    ├── config.json             # ComfyUI URL, Bridge API port, Air-Gap / Whitelist
    ├── LEIA-ME_MODDING.md      # Modding & workflow mapping guide
    ├── workflows/              # ComfyUI API workflows (*.json) + node maps (*.map.json)
    └── data/                   # Styles, Characters, Outfits, Scenery, LoRAs, Projects
```

---

## Build from Source

Requires **Node.js 20+** and **npm**.

```bash
git clone https://github.com/Krolmork/ComfyUI-Studio.git
cd ComfyUI-Studio
npm install
npm run dev          # Development mode (Vite + Electron)
npm run build        # Production bundle (dist/ + dist-electron/)
npm run dist:portable # Windows portable build in release/win-unpacked/
```

---

## Roadmap & Contributing

- [x] **Built-in English (EN) UI + PT-BR switcher** (instant 1-click toggle in Status Bar + bilingual Electron native menu & tooltips — shipped in `v1.4.2`)
- [x] **Automatic first-launch fallback to the first detected ComfyUI checkpoint / UNET / CLIP / VAE** (non-destructive preset fallback — shipped in `v1.4.2`)
- [ ] Additional community engine templates & `folder_sync` presets
- [ ] Linux / macOS portable builds

Issues, feature requests, and Pull Requests are very welcome at [Krolmork/ComfyUI-Studio](https://github.com/Krolmork/ComfyUI-Studio).

---

## License

Copyright (C) 2026 **Krol Mork**.

This program is free software: you can redistribute it and/or modify it under the terms of the **GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`)** as published by the Free Software Foundation. See [LICENSE](./LICENSE) for the full text.
