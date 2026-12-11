import React, { useEffect, useState } from "react";
import { CharacterProfile, LoraEntry, OutfitProfile, SceneProfile } from "../../shared/types";
import { EntityLoraEditor } from "./LoraStackPanel";
import { useI18n } from "../i18n";

export type EditableKind = "characters" | "outfits" | "scenes";

interface Props {
  kind: EditableKind;
  initial?: CharacterProfile | OutfitProfile | SceneProfile | null;
  availableLoras?: string[];
  onClose: () => void;
  onSave: (kind: EditableKind, entity: any) => Promise<void>;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export const EntityModal: React.FC<Props> = ({ kind, initial, availableLoras = [], onClose, onSave }) => {
  const { bi } = useI18n();
  const isChar = kind === "characters";
  const isOutfit = kind === "outfits";
  const charInit = isChar ? (initial as CharacterProfile | null) : null;
  const outfitInit = isOutfit ? (initial as OutfitProfile | null) : null;
  const simpleInit = !isChar ? (initial as OutfitProfile | SceneProfile | null) : null;

  const [name, setName] = useState(initial?.name ?? "");
  const [id, setId] = useState(initial?.id ?? "");

  // Campos de Personagem (Corpo / Rosto / Cabelo separados)
  const [bodyTags, setBodyTags] = useState(charInit?.body.tags ?? "");
  const [bodyNatural, setBodyNatural] = useState(charInit?.body.natural ?? "");
  const [faceTags, setFaceTags] = useState(charInit?.face.tags ?? "");
  const [faceNatural, setFaceNatural] = useState(charInit?.face.natural ?? "");
  const [hairTags, setHairTags] = useState(charInit?.hair.tags ?? "");
  const [hairNatural, setHairNatural] = useState(charInit?.hair.natural ?? "");
  const [fixedNegative, setFixedNegative] = useState(charInit?.fixedNegative ?? "");

  // Campos de Roupa / Cenario
  const [tags, setTags] = useState(simpleInit?.tags ?? "");
  const [natural, setNatural] = useState(simpleInit?.natural ?? "");

  // LoRAs vinculadas (Personagem e Roupa)
  const [linkedLoras, setLinkedLoras] = useState<LoraEntry[]>(
    isChar ? (charInit?.loras ?? []) : isOutfit ? (outfitInit?.loras ?? []) : []
  );

  // Referência Facial (Personagem)
  const [faceRefImage, setFaceRefImage] = useState(charInit?.faceRefImage ?? "");
  const [faceRefPreview, setFaceRefPreview] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!isChar || !faceRefImage.trim()) {
      setFaceRefPreview(null);
      return;
    }
    void window.studioAPI.resolveRefPreview(faceRefImage).then((res) => {
      if (active) setFaceRefPreview(res?.previewDataUrl ?? null);
    });
    return () => {
      active = false;
    };
  }, [isChar, faceRefImage]);

  const handlePickFaceRef = async () => {
    const prefix = slugify(name.trim() || id.trim() || "personagem") + "_face";
    const res = await window.studioAPI.pickAndSaveRefImage(prefix);
    if (res) {
      setFaceRefImage(res.relativePath);
      setFaceRefPreview(res.previewDataUrl);
    }
  };

  const [saving, setSaving] = useState(false);

  const titles: Record<EditableKind, string> = {
    characters: bi(
      "Character Profile (Separate Body / Face / Hair)",
      "Ficha de Personagem (Corpo / Rosto / Cabelo Separados)"
    ),
    outfits: bi("Standalone Outfit / Costume", "Roupa / Traje Independente"),
    scenes: bi("Scene / Lighting", "Cenário / Iluminação")
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const finalId = id.trim() || slugify(cleanName) || `item_${Date.now()}`;
    setSaving(true);
    try {
      if (isChar) {
        const entity: CharacterProfile = {
          id: finalId,
          name: cleanName,
          body: { tags: bodyTags.trim(), natural: bodyNatural.trim() },
          face: { tags: faceTags.trim(), natural: faceNatural.trim() },
          hair: { tags: hairTags.trim(), natural: hairNatural.trim() },
          fixedNegative: fixedNegative.trim(),
          ...(charInit?.portraitState ? { portraitState: charInit.portraitState } : {}),
          ...(linkedLoras.length > 0 ? { loras: linkedLoras } : {}),
          ...(faceRefImage.trim() ? { faceRefImage: faceRefImage.trim() } : {})
        };
        await onSave("characters", entity);
      } else if (isOutfit) {
        const entity: OutfitProfile = {
          id: finalId,
          name: cleanName,
          tags: tags.trim(),
          natural: natural.trim(),
          ...(linkedLoras.length > 0 ? { loras: linkedLoras } : {})
        };
        await onSave("outfits", entity);
      } else {
        const entity: SceneProfile = {
          id: finalId,
          name: cleanName,
          tags: tags.trim(),
          natural: natural.trim()
        };
        await onSave(kind, entity);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>
            {initial
              ? bi(`Edit: ${titles[kind]}`, `Editar: ${titles[kind]}`)
              : bi(`New: ${titles[kind]}`, `Novo: ${titles[kind]}`)}
          </span>
          <button className="small" onClick={onClose}>
            {bi("Close", "Fechar")}
          </button>
        </div>

        <div className="modal-body">
          <div className="row-2">
            <div className="field">
              <label>{bi("Display Name", "Nome Exibido")}</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={bi(
                  "e.g., Elena, Medieval Armor, Ancient Library",
                  "Ex.: Elena, Armadura Medieval, Biblioteca Antiga"
                )}
              />
            </div>
            <div className="field">
              <label>{bi("JSON File ID (optional)", "ID do Arquivo JSON (opcional)")}</label>
              <input
                type="text"
                value={id}
                onChange={(e) => setId(e.target.value)}
                placeholder={bi("Auto-generated if empty", "Gerado automaticamente se vazio")}
                disabled={Boolean(initial)}
              />
            </div>
          </div>

          {isChar ? (
            <>
              <div className="section-card">
                <div className="section-title">{bi("1. Physique & Body", "1. Fisionomia e Corpo")}</div>
                <div className="field">
                  <label>{bi("Tags (Anime / Illustrious / Pony)", "Tags (Anime / Illustrious / Pony)")}</label>
                  <input
                    type="text"
                    value={bodyTags}
                    onChange={(e) => setBodyTags(e.target.value)}
                    placeholder={bi(
                      "e.g., 1girl, solo, athletic build, pale skin",
                      "Ex.: 1girl, solo, athletic build, pale skin"
                    )}
                  />
                </div>
                <div className="field">
                  <label>{bi("Natural Language (Realistic / 3D)", "Linguagem Natural (Realista / 3D)")}</label>
                  <input
                    type="text"
                    value={bodyNatural}
                    onChange={(e) => setBodyNatural(e.target.value)}
                    placeholder={bi(
                      "e.g., A young woman with athletic build and pale skin",
                      "Ex.: A young woman with athletic build and pale skin"
                    )}
                  />
                </div>
              </div>

              <div className="section-card">
                <div className="section-title">{bi("2. Face & Eyes", "2. Rosto e Olhos")}</div>
                <div className="field">
                  <label>Tags</label>
                  <input
                    type="text"
                    value={faceTags}
                    onChange={(e) => setFaceTags(e.target.value)}
                    placeholder={bi(
                      "e.g., amber eyes, sharp gaze, scar on cheek",
                      "Ex.: amber eyes, sharp gaze, scar on cheek"
                    )}
                  />
                </div>
                <div className="field">
                  <label>{bi("Natural Language", "Linguagem Natural")}</label>
                  <input
                    type="text"
                    value={faceNatural}
                    onChange={(e) => setFaceNatural(e.target.value)}
                    placeholder={bi(
                      "e.g., piercing amber eyes and a small scar on her cheek",
                      "Ex.: piercing amber eyes and a small scar on her cheek"
                    )}
                  />
                </div>
              </div>

              <div className="section-card">
                <div className="section-title">{bi("3. Hair", "3. Cabelo")}</div>
                <div className="field">
                  <label>Tags</label>
                  <input
                    type="text"
                    value={hairTags}
                    onChange={(e) => setHairTags(e.target.value)}
                    placeholder={bi(
                      "e.g., long wavy black hair, side bangs",
                      "Ex.: long wavy black hair, side bangs"
                    )}
                  />
                </div>
                <div className="field">
                  <label>{bi("Natural Language", "Linguagem Natural")}</label>
                  <input
                    type="text"
                    value={hairNatural}
                    onChange={(e) => setHairNatural(e.target.value)}
                    placeholder={bi(
                      "e.g., long wavy black hair with side bangs",
                      "Ex.: long wavy black hair with side bangs"
                    )}
                  />
                </div>
              </div>

              <div className="field">
                <label>
                  {bi(
                    "Fixed Character Negatives (traits the AI must not invent)",
                    "Negativos Fixos do Personagem (traços que a IA não deve inventar)"
                  )}
                </label>
                <input
                  type="text"
                  value={fixedNegative}
                  onChange={(e) => setFixedNegative(e.target.value)}
                  placeholder={bi("e.g., blonde hair, blue eyes, glasses", "Ex.: blonde hair, blue eyes, glasses")}
                />
              </div>

              <EntityLoraEditor
                availableLoras={availableLoras}
                value={linkedLoras}
                onChange={setLinkedLoras}
                title={bi(
                  "4. Character-Linked LoRAs (Optional)",
                  "4. LoRAs Vinculadas ao Personagem (Opcional)"
                )}
              />

              <div className="section-card">
                <div className="section-header">
                  <span className="section-title">
                    {bi(
                      "5. Face Reference (IP-Adapter — Optional)",
                      "5. Referência Facial (IP-Adapter — Opcional)"
                    )}
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" className="small primary" onClick={() => void handlePickFaceRef()}>
                      {faceRefImage
                        ? bi("Change Image", "Trocar Imagem")
                        : bi("Choose Face", "Escolher Rosto")}
                    </button>
                    {faceRefImage && (
                      <button
                        type="button"
                        className="small"
                        onClick={() => {
                          setFaceRefImage("");
                          setFaceRefPreview(null);
                        }}
                      >
                        {bi("Remove", "Remover")}
                      </button>
                    )}
                  </div>
                </div>
                <div className="ref-picker-row">
                  <div className="ref-thumb-box">
                    {faceRefPreview ? (
                      <img src={faceRefPreview} alt={bi("Face Reference", "Referência Facial")} />
                    ) : (
                      <span>{bi("No face", "Sem rosto")}</span>
                    )}
                  </div>
                  <div className="ref-picker-meta">
                    <div className="ref-path-text">
                      {faceRefImage ||
                        bi(
                          "No image linked (saved in runtime/data/refs/)",
                          "Nenhuma imagem vinculada (salva em runtime/data/refs/)"
                        )}
                    </div>
                    <div className="ref-hint">
                      {bi(
                        "Automatically used by IP-Adapter in Solo Mode and 2D Stage slots.",
                        "Usada automaticamente pelo IP-Adapter no Modo Solo e nos slots do Palco 2D."
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="field">
                <label>
                  {bi(
                    "Tags (for Anime / Illustrious / Pony styles)",
                    "Tags (para estilos Anime / Illustrious / Pony)"
                  )}
                </label>
                <textarea
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder={bi("Comma-separated...", "Separado por vírgulas...")}
                />
              </div>
              <div className="field">
                <label>
                  {bi(
                    "Natural Language Description (for Realistic / 3D)",
                    "Descrição em Linguagem Natural (para Realista / 3D)"
                  )}
                </label>
                <textarea
                  value={natural}
                  onChange={(e) => setNatural(e.target.value)}
                  placeholder={bi("Descriptive sentence in English...", "Frase descritiva em inglês...")}
                />
              </div>

              {isOutfit && (
                <EntityLoraEditor
                  availableLoras={availableLoras}
                  value={linkedLoras}
                  onChange={setLinkedLoras}
                  title={bi("Outfit-Linked LoRAs (Optional)", "LoRAs Vinculadas à Roupa (Opcional)")}
                />
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button onClick={onClose}>{bi("Cancel", "Cancelar")}</button>
          <button className="primary" onClick={handleSave} disabled={saving || !name.trim()}>
            {saving
              ? bi("Saving JSON...", "Salvando JSON...")
              : bi("Save to runtime/data/", "Salvar em runtime/data/")}
          </button>
        </div>
      </div>
    </div>
  );
};