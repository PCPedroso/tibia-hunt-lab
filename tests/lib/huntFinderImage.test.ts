import { describe, expect, it } from 'vitest';
import { VALUE_GLYPHS } from '@/lib/analyserImageData';
import { inspectPngFingerprint } from '@/lib/analyserImage';
import {
  formatHuntRateRange,
  parseHuntFinderImage,
  slugifyHuntName,
} from '@/lib/huntFinderImage';
import { HUNT_FINDER_GLYPHS } from '@/lib/huntFinderImageData';

function createBlankImage(width: number, height: number) {
  return { width, height, data: new Uint8Array(width * height * 4) };
}

function setPx(
  img: { width: number; height: number; data: Uint8Array },
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const i = (y * img.width + x) * 4;
  img.data[i] = r;
  img.data[i + 1] = g;
  img.data[i + 2] = b;
  img.data[i + 3] = 255;
}

function drawText(
  img: { width: number; height: number; data: Uint8Array },
  text: string,
  x0: number,
  yTop: number,
  shade: number,
) {
  let x = x0;
  for (const ch of text) {
    if (ch === ' ') {
      x += 5;
      continue;
    }
    const pat = HUNT_FINDER_GLYPHS[ch];
    if (!pat) throw new Error(`Missing test glyph: ${ch}`);
    const rows = pat.split('|');
    const w = rows[0]?.length ?? 0;
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < w; c++) {
        if (rows[r]?.[c] === '#') {
          setPx(img, x + c, yTop + r, shade, shade, shade);
        }
      }
    }
    x += w + 1;
  }
}

function drawValueText(
  img: { width: number; height: number; data: Uint8Array },
  text: string,
  x0: number,
  yBaseline: number,
  shade = 244,
) {
  let x = x0;
  for (const ch of text) {
    if (ch === ' ') {
      x += 5;
      continue;
    }
    const def = VALUE_GLYPHS[ch];
    if (!def) throw new Error(`Missing value glyph: ${ch}`);
    const pat = Array.isArray(def) ? def[0] : def;
    const rows = pat.split('|');
    const w = rows[0]?.length ?? 0;
    const topY = ch === ',' ? yBaseline - rows.length + 3 : ch === '-' ? yBaseline - 3 : yBaseline - rows.length + 1;
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < w; c++) {
        if (rows[r]?.[c] === '#') {
          setPx(img, x + c, topY + r, shade, shade, shade);
        }
      }
    }
    x += w + 1;
  }
}

function makeFakeNativePngBytes(plteEntries = 137, extraChunk?: string): Uint8Array {
  const chunks: Uint8Array[] = [];
  const pushChunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    chunks.push(out);
  };

  const ihdr = new Uint8Array(13);
  ihdr[8] = 8; // bit depth 8
  ihdr[9] = 6; // RGBA
  pushChunk('IHDR', ihdr);

  if (plteEntries > 0) {
    const plte = new Uint8Array(plteEntries * 3);
    for (let i = 0; i < plteEntries; i++) {
      plte[i * 3] = i;
      plte[i * 3 + 1] = i;
      plte[i * 3 + 2] = i;
    }
    pushChunk('PLTE', plte);
  }

  if (extraChunk) {
    pushChunk(extraChunk, new Uint8Array(1));
  }

  pushChunk('IDAT', new Uint8Array(4));
  pushChunk('IEND', new Uint8Array(0));

  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const total = sig.length + chunks.reduce((a, b) => a + b.length, 0);
  const res = new Uint8Array(total);
  res.set(sig, 0);
  let pos = sig.length;
  for (const c of chunks) {
    res.set(c, pos);
    pos += c.length;
  }
  return res;
}

function buildSyntheticHuntFinderDetailImage() {
  const img = createBlankImage(1000, 620);
  const ox = 60;
  const oy = 50;
  const w = 878;
  const h = 505;

  // Outer bevel frame (118 gray)
  for (let rx = 0; rx < w; rx++) {
    setPx(img, ox + rx, oy, 118, 118, 118);
    setPx(img, ox + rx, oy + h - 1, 118, 118, 118);
    setPx(img, ox + rx, oy + 81, 118, 118, 118);
    setPx(img, ox + rx, oy + 98, 118, 118, 118);
    setPx(img, ox + rx, oy + 459, 118, 118, 118);
  }
  for (let ry = 0; ry < h; ry++) {
    setPx(img, ox, oy + ry, 118, 118, 118);
    setPx(img, ox + w - 1, oy + ry, 118, 118, 118);
  }

  // Title, header stats, and location
  drawText(img, 'Prison -3', ox + 48, oy + 38, 244);
  drawValueText(img, '200+', ox + 132, oy + 73, 244);
  drawValueText(img, '2,000,000 - 3,500,000', ox + 290, oy + 73, 244);
  drawValueText(img, '300,000 - 800,000', ox + 519, oy + 73, 244);
  drawText(img, 'Roshamuul', ox + 754, oy + 65, 244);

  // Creatures list
  const creatures = [
    'Blightwalker',
    'Dark Torturer',
    'Demon Outcast',
    'Hellhound',
    'Juggernaut',
    'Plaguesmith',
  ];
  creatures.forEach((name, idx) => {
    drawText(img, name, ox + 408, oy + 163 + idx * 22, idx === 0 ? 232 : 192);
  });

  return img;
}

function buildSyntheticHuntFinderListImage() {
  const img = createBlankImage(1000, 620);
  const ox = 60;
  const oy = 50;
  const w = 878;
  const h = 505;

  for (let rx = 0; rx < w; rx++) {
    setPx(img, ox + rx, oy, 118, 118, 118);
    setPx(img, ox + rx, oy + h - 1, 118, 118, 118);
    setPx(img, ox + rx, oy + 171, 118, 118, 118);
    setPx(img, ox + rx, oy + 309, 118, 118, 118);
  }
  for (let ry = 0; ry < h; ry++) {
    setPx(img, ox, oy + ry, 118, 118, 118);
    setPx(img, ox + w - 1, oy + ry, 118, 118, 118);
    if (ry > 34 && ry < 445) {
      setPx(img, ox + 328, oy + ry, 118, 118, 118);
      setPx(img, ox + 656, oy + ry, 118, 118, 118);
    }
  }
  return img;
}

describe('parseHuntFinderImage', () => {
  it('accepts grayscale ramp PLTE chunks of 8..256 entries in native PNG fingerprint', () => {
    expect(inspectPngFingerprint(makeFakeNativePngBytes(8)).looksNative).toBe(true);
    expect(inspectPngFingerprint(makeFakeNativePngBytes(137)).looksNative).toBe(true);
    expect(inspectPngFingerprint(makeFakeNativePngBytes(0)).looksNative).toBe(false);
    expect(inspectPngFingerprint(makeFakeNativePngBytes(137, 'sRGB')).looksNative).toBe(false);
  });

  it('verifies and extracts Prison -3 from a native Hunt Finder detail frame', () => {
    const image = buildSyntheticHuntFinderDetailImage();
    const result = parseHuntFinderImage(image, {
      fileBytes: makeFakeNativePngBytes(137),
      fileName: 'Osordep_Pala_336_2026-12-26_13-20-32.png',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.fingerprintChecked).toBe(true);
    expect(result.data.slug).toBe('prison-3');
    expect(result.data.name).toBe('Prison -3');
    expect(result.data.location).toBe('Roshamuul');
    expect(result.data.minLevel).toBe(200);
    expect(result.data.xpPerHourMin).toBe(2_000_000);
    expect(result.data.xpPerHourMax).toBe(3_500_000);
    expect(result.data.lootPerHourMin).toBe(300_000);
    expect(result.data.lootPerHourMax).toBe(800_000);
    expect(result.data.creatures).toEqual([
      'Blightwalker',
      'Dark Torturer',
      'Demon Outcast',
      'Hellhound',
      'Juggernaut',
      'Plaguesmith',
    ]);
    expect(result.data.needsConfirmation).toBe(false);
    expect(result.data.captureTimestamp).toBe('2026-12-26T13:20:32');
  });

  it('rejects the Hunt Finder list view (requires detail view)', () => {
    const image = buildSyntheticHuntFinderListImage();
    const result = parseHuntFinderImage(image, {
      fileBytes: makeFakeNativePngBytes(137),
      fileName: 'Osordep_Pala_336_2026-12-26_13-15-46.png',
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('not_detail_view');
  });

  it('rejects non-native PNGs and invalid filenames automatically', () => {
    const image = buildSyntheticHuntFinderDetailImage();
    const badChunk = parseHuntFinderImage(image, {
      fileBytes: makeFakeNativePngBytes(137, 'sRGB'),
      fileName: 'Osordep_Pala_336_2026-12-26_13-20-32.png',
    });
    expect(badChunk.ok).toBe(false);
    if (!badChunk.ok) expect(badChunk.code).toBe('non_native_png');

    const badName = parseHuntFinderImage(image, {
      fileBytes: makeFakeNativePngBytes(137),
      fileName: 'cropped_image.png',
    });
    expect(badName.ok).toBe(false);
    if (!badName.ok) expect(badName.code).toBe('non_native_png');
  });

  it('slugifies hunt names and formats compact ranges', () => {
    expect(slugifyHuntName('Prison -3')).toBe('prison-3');
    expect(slugifyHuntName('Cobra Bastion (Boss)')).toBe('cobra-bastion-boss');
    expect(formatHuntRateRange(2_000_000, 3_500_000)).toBe('2kk–3,5kk');
    expect(formatHuntRateRange(300_000, 800_000)).toBe('300k–800k');
  });
});
