import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = process.cwd();
const BUILD_DIR = path.join(ROOT, "build");
const PNG_PATH = path.join(BUILD_DIR, "icon.png");
const ICO_PATH = path.join(BUILD_DIR, "icon.ico");
const ICO_SIZES = [16, 32, 48, 64, 128, 256];

// Standard IEEE 802.3 CRC32 table for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    sig,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0))
  ]);
}

function encodeIco(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, png } of entries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0; // color palette count
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function blendPixel(dst, sr, sg, sb, sa) {
  const a = clamp01(sa);
  if (a <= 0) return;
  const inv = 1 - a;
  dst[0] = sr * a + dst[0] * inv;
  dst[1] = sg * a + dst[1] * inv;
  dst[2] = sb * a + dst[2] * inv;
  dst[3] = a + dst[3] * inv;
}

// Signed distance to a rounded square (squircle-like box)
function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return out + inside - r;
}

// Signed distance to a 4-point diamond/rhombus
function sdDiamond(px, py, rx, ry) {
  return Math.abs(px) / rx + Math.abs(py) / ry - 1.0;
}

// Signed distance to line segment AB
function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = clamp01((pax * bax + pay * bay) / (bax * bax + bay * bay));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

// Evaluate icon color at normalized coordinates u, v in [-1, 1]
function sampleIcon(u, v, pixelWidth) {
  const aa = Math.max(pixelWidth * 1.15, 0.006);
  const out = [0, 0, 0, 0];

  // 1. Base dark graphite-indigo rounded squircle
  const dBase = sdRoundedBox(u, v, 0.89, 0.89, 0.24);
  const baseAlpha = 1 - smoothstep(-aa, aa, dBase);
  if (baseAlpha <= 0.001) {
    return out;
  }

  // Diagonal gradient + subtle top-left studio glow
  const diagT = clamp01((u + v + 1.8) / 3.6);
  const glowDist = Math.hypot(u + 0.34, v + 0.36);
  const glow = Math.exp(-glowDist * glowDist * 2.2) * 0.34;

  let br = lerp(24, 11, diagT) + glow * 54;
  let bg = lerp(31, 16, diagT) + glow * 64;
  let bb = lerp(54, 30, diagT) + glow * 110;

  // Subtle cyan ambient bottom-right lift
  const glow2Dist = Math.hypot(u - 0.42, v - 0.42);
  const glow2 = Math.exp(-glow2Dist * glow2Dist * 2.8) * 0.22;
  br += glow2 * 14;
  bg += glow2 * 96;
  bb += glow2 * 124;

  out[0] = br;
  out[1] = bg;
  out[2] = bb;
  out[3] = baseAlpha;

  // 2. Subtle outer luminous rim on the squircle edge
  const rimBand = 1 - smoothstep(0, aa * 1.5 + 0.022, Math.abs(dBase + 0.028));
  const rimGrad = clamp01((u - v + 1.4) / 2.8);
  const rimR = lerp(99, 34, rimGrad);
  const rimG = lerp(102, 211, rimGrad);
  const rimB = lerp(241, 238, rimGrad);
  blendPixel(out, rimR, rimG, rimB, rimBand * 0.42 * baseAlpha);

  // 3. Outer studio aperture ring (indigo -> sky -> cyan)
  const r = Math.hypot(u, v);
  const ringDist = Math.abs(r - 0.56) - 0.058;
  const ringAlpha = 1 - smoothstep(-aa, aa, ringDist);
  if (ringAlpha > 0.001) {
    const gradT = clamp01((u * 0.65 + v * 0.65 + 0.9) / 1.8);
    // #6366f1 -> #38bdf8 -> #22d3ee
    const rr = gradT < 0.5 ? lerp(99, 56, gradT * 2) : lerp(56, 34, (gradT - 0.5) * 2);
    const rg = gradT < 0.5 ? lerp(102, 189, gradT * 2) : lerp(189, 211, (gradT - 0.5) * 2);
    const rb = gradT < 0.5 ? lerp(241, 248, gradT * 2) : lerp(248, 238, (gradT - 0.5) * 2);
    blendPixel(out, rr, rg, rb, ringAlpha * 0.96);
  }

  // Soft halo behind the ring
  const ringGlow = Math.exp(-Math.pow((r - 0.56) / 0.14, 2)) * 0.18;
  blendPixel(out, 78, 152, 246, ringGlow * baseAlpha);

  // 4. Subtle node connector arms inside the ring (ComfyUI graph motif)
  const arm1 = sdSegment(u, v, -0.44, -0.26, -0.18, -0.10);
  const arm2 = sdSegment(u, v, 0.44, 0.26, 0.18, 0.10);
  const armDist = Math.min(arm1, arm2) - 0.024;
  const armAlpha = 1 - smoothstep(-aa, aa, armDist);
  if (armAlpha > 0.001) {
    blendPixel(out, 125, 211, 252, armAlpha * 0.72);
  }

  // 5. Central faceted studio prism / aperture diamond
  const dOuterDiamond = sdDiamond(u, v, 0.34, 0.38);
  const outerDiamondAlpha = 1 - smoothstep(-aa * 2.4, aa * 2.4, dOuterDiamond);
  if (outerDiamondAlpha > 0.001) {
    // Facet shading across quadrants for crisp 3D studio jewel feel
    let pr = 99;
    let pg = 102;
    let pb = 241;
    if (u < 0 && v < 0) {
      // Top-left lit indigo-lavender facet
      pr = 165;
      pg = 180;
      pb = 252;
    } else if (u >= 0 && v < 0) {
      // Top-right bright cyan facet
      pr = 56;
      pg = 189;
      pb = 248;
    } else if (u < 0 && v >= 0) {
      // Bottom-left deep indigo facet
      pr = 79;
      pg = 70;
      pb = 229;
    } else {
      // Bottom-right vivid teal-cyan facet
      pr = 34;
      pg = 211;
      pb = 238;
    }
    blendPixel(out, pr, pg, pb, outerDiamondAlpha);
  }

  // Inner luminous core star/diamond
  const dCore = sdDiamond(u, v, 0.145, 0.165);
  const coreAlpha = 1 - smoothstep(-aa * 3.0, aa * 3.0, dCore);
  if (coreAlpha > 0.001) {
    blendPixel(out, 240, 250, 255, coreAlpha * 0.96);
  }

  // 6. Two crisp studio node dots sitting on the ring (top-left indigo-white & bottom-right cyan-white)
  const nodes = [
    { x: -0.485, y: -0.28, r: 0.092, color: [199, 210, 254] },
    { x: 0.485, y: 0.28, r: 0.092, color: [165, 243, 252] }
  ];
  for (const n of nodes) {
    const dn = Math.hypot(u - n.x, v - n.y);
    const halo = 1 - smoothstep(n.r, n.r + aa * 1.4, dn);
    if (halo > 0.001) {
      blendPixel(out, 15, 23, 42, halo * 0.95);
    }
    const inner = 1 - smoothstep(n.r * 0.64, n.r * 0.64 + aa * 1.4, dn);
    if (inner > 0.001) {
      blendPixel(out, n.color[0], n.color[1], n.color[2], inner);
    }
  }

  // Clip final alpha cleanly to squircle mask
  out[3] = clamp01(out[3]) * baseAlpha;
  return out;
}

function renderIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = size <= 48 ? 4 : size <= 128 ? 3 : 2;
  const invSamples = 1 / samples;
  const invTotal = 1 / (samples * samples);
  const pixelWidth = 2 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < samples; sy++) {
        const py = y + (sy + 0.5) * invSamples;
        const v = (py / size) * 2 - 1;
        for (let sx = 0; sx < samples; sx++) {
          const px = x + (sx + 0.5) * invSamples;
          const u = (px / size) * 2 - 1;
          const [r, g, b, a] = sampleIcon(u, v, pixelWidth);
          rAcc += r * a;
          gAcc += g * a;
          bAcc += b * a;
          aAcc += a;
        }
      }

      const outAlpha = aAcc * invTotal;
      const idx = (y * size + x) * 4;
      if (outAlpha > 0.0005) {
        const invAlpha = 1 / aAcc;
        rgba[idx] = Math.round(Math.min(255, Math.max(0, rAcc * invAlpha)));
        rgba[idx + 1] = Math.round(Math.min(255, Math.max(0, gAcc * invAlpha)));
        rgba[idx + 2] = Math.round(Math.min(255, Math.max(0, bAcc * invAlpha)));
        rgba[idx + 3] = Math.round(Math.min(255, Math.max(0, outAlpha * 255)));
      } else {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      }
    }
  }

  return rgba;
}

function main() {
  fs.mkdirSync(BUILD_DIR, { recursive: true });

  const icoEntries = [];
  let png256 = null;

  for (const size of ICO_SIZES) {
    const rgba = renderIconRgba(size);
    const png = encodePng(size, size, rgba);
    icoEntries.push({ size, png });
    if (size === 256) {
      png256 = png;
    }
  }

  if (!png256) {
    throw new Error("Falha ao gerar PNG 256x256.");
  }

  const ico = encodeIco(icoEntries);
  fs.writeFileSync(PNG_PATH, png256);
  fs.writeFileSync(ICO_PATH, ico);

  console.log(
    `[gen:icon] Gerado build/icon.png (${png256.length} bytes) e build/icon.ico (${ico.length} bytes, tamanhos: ${ICO_SIZES.join(", ")})`
  );
}

main();
