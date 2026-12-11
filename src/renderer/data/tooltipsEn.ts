import type { TooltipSpec } from "./tooltipsPtBr";

export const TOOLTIPS_EN: Record<string, TooltipSpec> = {
  // === Navigation, Top Bar & Shortcuts ===
  nav_studio: {
    title: "Free Studio",
    text: "Main creation workspace with 6 engines, 2D Stage, IMG2IMG/Inpaint, LoRAs, Detailers, and LUTs.",
    shortcut: "Ctrl+Shift+1"
  },
  nav_projects: {
    title: "Connected Projects",
    text: "Manage external games and apps with Split Ownership, Outfits × States matrix, Bridge queue, and 0ms Mirror.",
    shortcut: "Ctrl+Shift+2"
  },
  nav_library: {
    title: "Library & Manager",
    text: "Organize, duplicate, promote, and export characters, outfits, scenes, styles, and face references.",
    shortcut: "Ctrl+Shift+3"
  },
  topbar_cmd_palette: {
    title: "Quick Command Palette",
    text: "Instant search for actions, modes, Pipeline steps, projects, characters, outfits, scenes, and LUTs.",
    tip: "Use ↑/↓ to navigate, Enter to run, and Esc to close.",
    shortcut: "Ctrl+K"
  },
  topbar_generate: {
    title: "Generate Image",
    text: "Compiles the prompt, builds the active engine workflow, and sends it to local ComfyUI for rendering.",
    tip: "Check the Pipeline Ribbon above to confirm active LoRAs, Detailers, Upscale, and RMBG.",
    shortcut: "Ctrl+Enter"
  },

  // === Modes & Top Bar ===
  mode_solo: {
    title: "Solo / Sprite Mode",
    text: "Generation focused on a single character, portrait, or PNG Sprite with automatic transparent background.",
    tip: "For game sprites, enable RMBG-2.0 in the Pipeline Ribbon."
  },
  mode_scenery: {
    title: "Pure Scenery Mode",
    text: "Generates clean landscape environments and backgrounds while automatically applying anti-people filters.",
    tip: "Pairs great with Anima DiT, Illustrious Scenery, and .cube LUTs."
  },
  mode_stage2d: {
    title: "2D Stage Mode (Multi-Character)",
    text: "Splits the canvas into regional zones (ConditioningSetAreaPercentage) to place 2 or more characters without bleeding outfits or hair.",
    tip: "Click any box on the canvas to edit that slot in the Right Inspector."
  },
  mode_img2img: {
    title: "IMG2IMG / Inpaint Mode",
    text: "Edit existing images, restyle an entire image, or paint precise masks with up to 500% zoom.",
    tip: "Hold Space+Drag to pan the canvas and use [ / ] to resize the brush."
  },
  topbar_free_vram: {
    title: "Clear VRAM / RAM",
    text: "Sends POST /free to ComfyUI to unload checkpoints and encoders from GPU/RAM.",
    tip: "Ideal when switching between SDXL, Anima, Z-Image, and Qwen Edit on RTX 3060 (12 GB).",
    shortcut: "Ctrl+Shift+F"
  },
  topbar_bridge: {
    title: "Studio Bridge API (:18189)",
    text: "Local loopback server (127.0.0.1) connecting external games and apps to Studio in real time via REST + WebSocket.",
    tip: "Left-click opens Projects · Right-click restarts the Bridge."
  },
  topbar_offline: {
    title: "Offline (Air-Gap) vs Whitelist Mode",
    text: "In Offline mode, Studio blocks all external traffic. In Whitelist mode, only authorized domains (translators/Danbooru/Civitai) are allowed."
  },
  topbar_backup: {
    title: "Backup / Profiles (.zip)",
    text: "Exports or restores all your profiles, styles, and settings in a .zip archive and creates a Desktop shortcut."
  },
  topbar_runtime: {
    title: "runtime/ Folder",
    text: "Opens the open local folder where all ComfyUI Studio JSON profiles, projects, references, and workflows live."
  },

  // === Creative Direction Accordions (Left Column) ===
  dir_prompt: {
    title: "Prompt & Tags",
    text: "Write Danbooru tags or natural language sentences. The PT-BR → EN translator and local autocomplete work offline.",
    tip: "Use SDXL negative embeddings (lazyneg/lazyhand) in 1 click to improve anatomy."
  },
  dir_character: {
    title: "Modular Character",
    text: "Selects a saved profile (Body + Face + Hair + LoRAs + Master Face) independently from outfits.",
    tip: "Use Portrait Master to fine-tune face and body with visual sliders."
  },
  dir_outfit: {
    title: "Independent Outfit",
    text: "Dress any character in a reusable outfit without rewriting the prompt."
  },
  dir_scene: {
    title: "Scene & Mood",
    text: "Defines the environment, lighting, and background atmosphere of the scene."
  },
  dir_poses: {
    title: "Poses, Camera & Expression",
    text: "Visual catalog of framing, lenses, camera angles, body poses, and facial expressions."
  },

  // === IMG2IMG / Inpaint ===
  img2img_remake: {
    title: "Remake / Restyle",
    text: "Reimagines the entire image while keeping similar composition and colors.",
    tip: "Denoise 0.25–0.35 for faithful touch-ups · 0.45–0.60 for restyling."
  },
  img2img_inpaint: {
    title: "Inpaint (Paint Mask)",
    text: "Paint the exact region you want to fix or replace (e.g., face, hand, outfit). Everything else stays 100% preserved."
  },
  img2img_autoread: {
    title: "Auto-Read Tags from Image",
    text: "Analyzes the source image with WD14 / Florence-2 / JoyCaption and extracts tags automatically for accurate edits."
  },
  img2img_compare: {
    title: "Compare Before / After",
    text: "Opens the interactive split-curtain comparator between the original source image and the latest generated image."
  },
  inpaint_brush: {
    title: "Mask Brush",
    text: "Paints in red the area that will be regenerated by AI.",
    tip: "Mouse wheel zooms up to 500% · Space+Drag pans the canvas.",
    shortcut: "[ / ]"
  },
  inpaint_eraser: {
    title: "Mask Eraser",
    text: "Erases painted parts of the mask to protect regions that should remain untouched."
  },
  inpaint_opacity: {
    title: "Mask Opacity",
    text: "Adjusts only the visual transparency of the red mask overlay so you can see details underneath."
  },
  inpaint_denoise: {
    title: "Denoise (Change Strength)",
    text: "Controls how much the AI can alter the masked area.",
    tip: "0.30–0.45: subtle fixes · 0.60–0.85: replace objects or full outfits."
  },
  inpaint_context_factor: {
    title: "Context Factor (Context Area)",
    text: "How much surrounding image around the mask the AI sees to understand lighting and anatomy before cropping.",
    tip: "Recommended default: 2.0x."
  },
  inpaint_mask_blend: {
    title: "Mask Blend Pixels (Feathering)",
    text: "Softens the transition along mask borders when stitching the result back, avoiding visible seams.",
    tip: "Recommended default: 32px."
  },
  inpaint_mask_expand: {
    title: "Expand Mask",
    text: "Automatically expands the painted region by a few pixels to cover hair edges, outlines, or shadows."
  },
  inpaint_mask_invert: {
    title: "Invert Mask",
    text: "Protects what you painted and redraws everything else (useful to replace the background while keeping the character intact)."
  },
  inpaint_colormatch: {
    title: "Post-Inpaint ColorMatch",
    text: "Automatically equalizes color tone and contrast of the inpainted area with the original image to avoid patches."
  },
  inpaint_colormatch_strength: {
    title: "ColorMatch Strength",
    text: "Sets the intensity of post-inpaint color matching.",
    tip: "0.10–0.25 keeps tones natural without washing out colors."
  },

  // === Parameters & Finishing (Right Inspector) ===
  param_steps: {
    title: "Steps (Diffusion Steps)",
    text: "Number of image refinement iterations.",
    tip: "SDXL/Illustrious: 24–30 · Anima: 24–28 · Z-Image Turbo: 8–12 · Qwen Edit: 4."
  },
  param_cfg: {
    title: "CFG (Prompt Guidance)",
    text: "Higher values follow the prompt more strictly; too high oversaturates colors.",
    tip: "Illustrious/NoobAI: 4.5–6.0 · Pony: 6.0–7.0 · Z-Image/Qwen: 1.0."
  },
  param_sampler: {
    title: "Sampler",
    text: "Algorithm that denoises the latent at each step.",
    tip: "euler_ancestral is great for anime; dpmpp_2m_sde yields richer textures."
  },
  param_scheduler: {
    title: "Scheduler",
    text: "Noise schedule curve across steps (normal, karras, or simple depending on the engine)."
  },
  param_clip_skip: {
    title: "CLIP Skip",
    text: "Text encoder layer used in SDXL/Illustrious/Pony.",
    tip: "Use -2 for anime styles and -1 for realism/3D."
  },
  param_vae: {
    title: "VAE (Image Decoder)",
    text: "Decodes the final latent into RGB pixels. 'Baked VAE' uses the VAE embedded in the checkpoint."
  },
  param_seed: {
    title: "Seed (-1 = Random)",
    text: "Number defining the initial noise. Locking the seed lets you reproduce or tweak subtle variations of the same image."
  },
  param_denoise: {
    title: "Base Denoise",
    text: "Generation strength in the main KSampler (1.0 for generating from scratch in Txt2Img)."
  },
  param_vpred: {
    title: "V-Prediction (V-Pred)",
    text: "Enables v_prediction + ZSNR sampling required by NoobAI V-Pred and Illustrious V-Pred checkpoints.",
    tip: "Keep off on standard EPS checkpoints to avoid washed-out images."
  },
  param_hires: {
    title: "HiRes Fix / Upscaler",
    text: "Upscales final resolution with 2x/4x models (NomosUni, IllustrationJaNai, UltraSharp) and a gentle second detail pass.",
    tip: "On RTX 3060 (12 GB), prefer 1.5x with 2xNomosUni_span for faster renders."
  },
  param_detailers: {
    title: "Detailers (ADetailer / FaceDetailer)",
    text: "Automatically detects face, eyes, hands, or outfits and refines each region at high resolution."
  },
  param_sam: {
    title: "SAM Model (Segment Anything)",
    text: "Cuts out the exact silhouette inside the Detailer BBOX.",
    tip: "Use sam_vit_b_01ec64.pth on Z-Image/Qwen to save VRAM/RAM (RTX 3060 12 GB)."
  },
  param_rmbg: {
    title: "Sprite Cutout (RMBG-2.0 / BiRefNet-HR)",
    text: "Automatically removes the background from generated images, delivering a transparent RGBA PNG ready for games.",
    tip: "Keep unload_model enabled to free VRAM immediately after cutout."
  },
  param_lut: {
    title: "Cinematic LUT (.cube)",
    text: "Applies film/cinema color grading in post-processing (never tints sprite transparency).",
    tip: "sRGB (slay): 0.60–0.85 · PoLUT/Film-Print: 0.45–0.70."
  },
  param_film_grain: {
    title: "Film Grain (Analog Grain)",
    text: "Adds subtle photographic grain to break up plastic smoothness in realistic scenes or portraits."
  },
  param_ipadapter: {
    title: "Face Reference (IP-Adapter)",
    text: "Keeps a character's facial identity consistent across generations using a Master Face image.",
    tip: "Available on SDXL engines (Illustrious, Pony, NoobAI)."
  },
  param_ipadapter_mode: {
    title: "Face Reference Mode",
    text: "Sprite Safe (anti-zoom for full body), Face Only (injects only in FaceDetailer), or Full Linear (portraits/close-ups)."
  },
  param_controlnet: {
    title: "ControlNet / Model Patches",
    text: "Uses a guide image (DWPose skeleton, Depth map, or LineArt contours) to control scene structure.",
    tip: "Supports SDXL ControlNet, anima-lllite (Anima), and Z-Image-Fun-Union (Z-Image)."
  },
  param_raw: {
    title: "Raw Mode / Override",
    text: "Lets you manually edit the final compiled prompt or send a custom JSON workflow directly to ComfyUI.",
    tip: "When enabled, overrides the modular selections from the left column."
  },

  // === 2D Stage ===
  stage2d_presets: {
    title: "2D Stage Presets",
    text: "Automatically arranges regional boxes on the canvas (Side by Side, Trio, or Foreground + Background)."
  },
  stage2d_strength: {
    title: "Region Strength (ConditioningSetArea)",
    text: "Controls the priority of this slot's prompt inside its marked area on the 2D Stage.",
    tip: "Values between 0.90 and 1.15 avoid bleeding between characters."
  },

  // === Projects & Library ===
  proj_policy: {
    title: "Bridge Resolution Policy",
    text: "Defines how Studio responds when a game requests an asset that does not exist yet (0ms Fallback, On Demand, or Approved Only)."
  },
  proj_mirror_dir: {
    title: "Local 0ms Mirror (mirrorDir)",
    text: "Folder where Studio copies ★ Official images and maintains studio_manifest.json so the game loads in 0ms even offline."
  },
  proj_sync_mirror: {
    title: "Sync 0ms Mirror",
    text: "Immediately rewrites studio_manifest.json and ensures all ★ Official images are mirrored to the game folder."
  },
  proj_request_sync: {
    title: "Request External App Sync",
    text: "Emits a WebSocket event asking the connected game to resend its updated list of characters, outfits, and scenes."
  },
  proj_connect_folder: {
    title: "Connect Game / App Folder",
    text: "Automatically detects the folder's engine (Dark Ages, Ren'Py, RPG Maker, Godot, Unity, or Custom) and generates comfyui-studio.project.json."
  },
  proj_connection_mode: {
    title: "Connection Mode (Bridge API vs Direct Folder)",
    text: "Bridge API uses real-time HTTP/WS (:18189). Direct Folder (folder_sync) writes sprites and scenes straight to game folders without a server."
  },
  proj_derive_state: {
    title: "Derive State",
    text: "Creates new expressions or states (e.g., Hungry, Injured) preserving pose and body from the base variant via IMG2IMG or Qwen Edit."
  },
  proj_roundtrip: {
    title: "Open in Full Studio (Round-Trip)",
    text: "Loads this slot with all tags and LoRAs into Free Studio for fine editing and returns the finished image straight back to the slot."
  },
  proj_approve: {
    title: "Approve as ★ Official",
    text: "Marks this variant as official for the slot, copies it to the 0ms Mirror, and notifies the game in real time."
  },
  proj_reject: {
    title: "Discard Variant",
    text: "Removes this variant from the slot and records the rejected seed to avoid repetition."
  },
  proj_tag_editor: {
    title: "Tag Editor (Merge vs Replace)",
    text: "Split Ownership: the App sends game truth and Studio applies prompt tweaks (Merge) or fully replaces without breaking sync."
  },
  proj_cleanup: {
    title: "Clean Up Non-Official Variants",
    text: "Deletes only extra/discarded variants from disk to free space, never touching ★ Official images or master faces."
  },
  proj_exports_queue: {
    title: "External App Export Queue",
    text: "Sends outfits, characters, scenes, or tags created in Studio for the game to import with confirmation (✓ Saved in Game)."
  },
  proj_outfit_category: {
    title: "Outfit Category / Tab",
    text: "Defines which game tab/layer this outfit belongs to (e.g., Court, Travel, Intimate, Swimwear, Cosplay), auto-suggested from tags."
  }
};
