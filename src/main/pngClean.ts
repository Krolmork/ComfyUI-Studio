const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const METADATA_CHUNKS = new Set(["tEXt", "zTXt", "iTXt", "eXIf"]);

/**
 * Remove lossless todos os chunks de metadados textuais/EXIF (tEXt, zTXt, iTXt, eXIf)
 * de um buffer PNG em Node.js puro, preservando 100% dos pixels e do canal alfa RGBA
 * sem recomprimir a imagem.
 */
export function stripPngMetadataLossless(input: Buffer): {
  buffer: Buffer;
  strippedChunks: number;
} {
  if (input.length < 8 || !input.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return { buffer: input, strippedChunks: 0 };
  }

  const kept: Buffer[] = [input.subarray(0, 8)];
  let offset = 8;
  let strippedChunks = 0;

  while (offset + 12 <= input.length) {
    const length = input.readUInt32BE(offset);
    const type = input.toString("ascii", offset + 4, offset + 8);
    const chunkTotalSize = 12 + length;

    if (offset + chunkTotalSize > input.length) {
      // Chunk truncado: mantém o restante intacto para não corromper
      kept.push(input.subarray(offset));
      break;
    }

    if (METADATA_CHUNKS.has(type)) {
      strippedChunks += 1;
    } else {
      kept.push(input.subarray(offset, offset + chunkTotalSize));
    }

    offset += chunkTotalSize;
    if (type === "IEND") {
      break;
    }
  }

  return {
    buffer: Buffer.concat(kept),
    strippedChunks
  };
}
