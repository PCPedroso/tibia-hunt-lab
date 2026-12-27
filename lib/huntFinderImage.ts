import {
  type AnalyserGlyphDef,
  VALUE_GLYPHS,
} from '@/lib/analyserImageData';
import {
  type NativeCaptureName,
  inspectPngFingerprint,
  parseNativeCaptureFilename,
} from '@/lib/analyserImage';
import {
  HUNT_FINDER_GLYPH_HEIGHT,
  HUNT_FINDER_GLYPHS,
} from '@/lib/huntFinderImageData';

export interface RgbaImageData {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

export type HuntFinderErrorCode =
  | 'non_native_png'
  | 'not_hunt_finder'
  | 'not_detail_view'
  | 'parse_failed';

export interface HuntFinderRange {
  min: number;
  max: number;
}

export interface HuntFinderParsedData {
  slug: string;
  name: string;
  location: string;
  minLevel: number;
  xpPerHourMin: number;
  xpPerHourMax: number;
  lootPerHourMin: number;
  lootPerHourMax: number;
  creatures: string[];
  captureTimestamp: string;
  characterHint: string | null;
  characterLevelHint: number | null;
  /** True when one or more text glyphs were unrecognized ('?') and need user confirmation. */
  needsConfirmation: boolean;
  /** Fields containing unrecognized glyphs that the user should verify. */
  uncertainFields: Array<'name' | 'location' | 'creatures'>;
  /** Raw decoded values before any user confirmation. */
  verifiedNumericLock: true;
}

export type HuntFinderParseResult =
  | {
      ok: true;
      data: HuntFinderParsedData;
      fingerprintChecked: boolean;
      captureName: NativeCaptureName | null;
    }
  | {
      ok: false;
      code: HuntFinderErrorCode;
      reasons: string[];
    };

export interface ParseHuntFinderOptions {
  /** Raw PNG bytes for structural fingerprint validation (required for strict verification). */
  fileBytes?: Uint8Array;
  /** Original uploaded filename (checked against RubinOT native capture naming pattern). */
  fileName?: string;
  /** Allow skipping filename/byte fingerprint checks in unit tests that decode canvas pixels directly. */
  skipFileVerification?: boolean;
}

interface FrameBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

const DIALOG_WIDTH_MIN = 870;
const DIALOG_WIDTH_MAX = 890;
const DIALOG_HEIGHT_MIN = 496;
const DIALOG_HEIGHT_MAX = 514;

const SORTED_TEXT_GLYPHS: Array<{ ch: string; rows: string[]; width: number }> = Object.entries(
  HUNT_FINDER_GLYPHS,
)
  .map(([ch, pat]) => {
    const rows = pat.split('|');
    return { ch, rows, width: rows[0]?.length ?? 0 };
  })
  .filter((g) => g.width > 0 && g.rows.length === HUNT_FINDER_GLYPH_HEIGHT)
  .sort((a, b) => b.width - a.width);

interface ValueGlyphEntry {
  ch: string;
  rows: string[];
  width: number;
  height: number;
}

const SORTED_VALUE_GLYPHS: ValueGlyphEntry[] = Object.entries(VALUE_GLYPHS)
  .flatMap(([ch, def]: [string, AnalyserGlyphDef]) => {
    const variants = Array.isArray(def) ? def : [def];
    return variants.map((pat) => {
      const rows = pat.split('|');
      return {
        ch,
        rows,
        width: rows[0]?.length ?? 0,
        height: rows.length,
      };
    });
  })
  .filter((g) => g.width > 0 && g.height > 0)
  .sort((a, b) => b.width - a.width || b.height - a.height);

function getRgb(img: RgbaImageData, x: number, y: number): [number, number, number] {
  const i = (y * img.width + x) * 4;
  return [img.data[i] ?? 0, img.data[i + 1] ?? 0, img.data[i + 2] ?? 0];
}

function isFrameGray(r: number, g: number, b: number): boolean {
  return r === g && g === b && r >= 110 && r <= 126;
}

function isTextWhite(r: number, g: number, b: number, threshold: number): boolean {
  return (
    r >= threshold &&
    g >= threshold &&
    b >= threshold &&
    Math.abs(r - g) <= 18 &&
    Math.abs(g - b) <= 18 &&
    Math.abs(r - b) <= 18
  );
}

/**
 * Generates a Firestore-safe lowercase slug matching `^[a-z0-9-]+$`.
 */
export function slugifyHuntName(name: string): string {
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (normalized.length >= 2) return normalized.slice(0, 80);
  return normalized ? `hunt-${normalized}` : 'rubinot-hunt';
}

export function formatHuntRateCompact(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  if (value >= 1_000_000) {
    const m = value / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1).replace('.', ',')}kk`;
  }
  if (value >= 1_000) {
    const k = value / 1_000;
    return `${Number.isInteger(k) ? k : k.toFixed(1).replace('.', ',')}k`;
  }
  return Math.round(value).toString();
}

export function formatHuntRateRange(min: number, max: number): string {
  if (min === max) return formatHuntRateCompact(min);
  return `${formatHuntRateCompact(min)}–${formatHuntRateCompact(max)}`;
}

/**
 * Scans the full frame from the bottom up to anchor on the unobstructed bottom border
 * of the RubinOT Hunt Finder dialog (878x505 px in native captures).
 */
function findDialogFrame(img: RgbaImageData): FrameBounds | null {
  if (img.width < DIALOG_WIDTH_MIN || img.height < DIALOG_HEIGHT_MIN) {
    return null;
  }

  for (let bottomY = img.height - 1; bottomY >= DIALOG_HEIGHT_MIN - 1; bottomY--) {
    let rowCount = 0;
    let firstX = -1;
    let lastX = -1;

    const runs: Array<[number, number, number]> = [];
    let runStart = -1;
    let runHits = 0;
    let gap = 0;

    for (let x = 0; x < img.width; x++) {
      const [r, g, b] = getRgb(img, x, bottomY);
      if (isFrameGray(r, g, b)) {
        if (runStart === -1) {
          runStart = x;
          runHits = 1;
        } else {
          runHits++;
        }
        gap = 0;
        lastX = x;
        if (firstX === -1) firstX = x;
        rowCount++;
      } else if (runStart !== -1) {
        gap++;
        if (gap > 16) {
          runs.push([runStart, x - gap, runHits]);
          runStart = -1;
          runHits = 0;
          gap = 0;
        }
      }
    }
    if (runStart !== -1) {
      runs.push([runStart, lastX, runHits]);
    }
    if (rowCount < 500 || firstX === -1) continue;

    for (const [startX, endX, hits] of runs) {
      const width = endX - startX + 1;
      if (width < DIALOG_WIDTH_MIN || width > DIALOG_WIDTH_MAX || hits < width * 0.55) {
        continue;
      }

      let leftTop = bottomY;
      let rightTop = bottomY;
      let leftHits = 0;
      let rightHits = 0;

      for (let h = 1; h <= DIALOG_HEIGHT_MAX; h++) {
        const y = bottomY - h + 1;
        if (y < 0) break;
        const [lr, lg, lb] = getRgb(img, startX, y);
        const [rr, rg, rb] = getRgb(img, endX, y);
        if (isFrameGray(lr, lg, lb)) {
          leftHits++;
          leftTop = y;
        }
        if (isFrameGray(rr, rg, rb)) {
          rightHits++;
          rightTop = y;
        }
      }

      const topY = Math.min(leftTop, rightTop);
      const height = bottomY - topY + 1;
      if (
        height >= DIALOG_HEIGHT_MIN &&
        height <= DIALOG_HEIGHT_MAX &&
        leftHits >= height * 0.55 &&
        rightHits >= height * 0.55
      ) {
        return { x: startX, y: topY, width, height };
      }
    }
  }

  return null;
}

function countHorizontalLinePixels(img: RgbaImageData, frame: FrameBounds, relY: number): number {
  const y = frame.y + relY;
  if (y < 0 || y >= img.height) return 0;
  let hits = 0;
  for (let rx = 0; rx < frame.width; rx++) {
    const [r, g, b] = getRgb(img, frame.x + rx, y);
    if (isFrameGray(r, g, b)) hits++;
  }
  return hits;
}

function countVerticalLinePixels(img: RgbaImageData, frame: FrameBounds, relX: number): number {
  const x = frame.x + relX;
  if (x < 0 || x >= img.width) return 0;
  let hits = 0;
  for (let ry = 0; ry < frame.height; ry++) {
    const [r, g, b] = getRgb(img, x, frame.y + ry);
    if (isFrameGray(r, g, b)) hits++;
  }
  return hits;
}

function classifyHuntFinderView(img: RgbaImageData, frame: FrameBounds): 'detail' | 'list' | 'unknown' {
  const hasDetailHeader =
    countHorizontalLinePixels(img, frame, 81) > 450 &&
    (countHorizontalLinePixels(img, frame, 97) > 200 ||
      countHorizontalLinePixels(img, frame, 98) > 350);
  const hasDetailBottom = countHorizontalLinePixels(img, frame, 459) > 450;
  const hasListGrid =
    countHorizontalLinePixels(img, frame, 171) > 350 &&
    countHorizontalLinePixels(img, frame, 309) > 350 &&
    countVerticalLinePixels(img, frame, 328) > 120 &&
    countVerticalLinePixels(img, frame, 656) > 120;

  if (hasListGrid) return 'list';
  if (hasDetailHeader && hasDetailBottom) return 'detail';
  return 'unknown';
}

function buildBinaryRows(
  img: RgbaImageData,
  absX0: number,
  absY0: number,
  width: number,
  height: number,
  threshold: number,
): string[] {
  const rows: string[] = [];
  for (let r = 0; r < height; r++) {
    let line = '';
    const y = absY0 + r;
    for (let c = 0; c < width; c++) {
      const x = absX0 + c;
      if (x < 0 || y < 0 || x >= img.width || y >= img.height) {
        line += '.';
        continue;
      }
      const [R, G, B] = getRgb(img, x, y);
      line += isTextWhite(R, G, B, threshold) ? '#' : '.';
    }
    rows.push(line);
  }
  return rows;
}

function findNormalizedTopRow(rows: string[]): number {
  const counts = rows.map((row) => {
    let c = 0;
    for (let i = 0; i < row.length; i++) if (row[i] === '#') c++;
    return c;
  });
  const maxC = Math.max(...counts, 0);
  if (maxC === 0) return -1;
  let baseline = -1;
  for (let r = rows.length - 1; r >= 0; r--) {
    if ((counts[r] ?? 0) >= Math.max(3, maxC * 0.35)) {
      baseline = r;
      break;
    }
  }
  if (baseline === -1) return -1;
  return baseline - 8;
}

function extractNormalized11(
  img: RgbaImageData,
  absX0: number,
  absY0: number,
  width: number,
  searchHeight: number,
  threshold: number,
): string[] | null {
  const raw = buildBinaryRows(img, absX0, absY0, width, searchHeight, threshold);
  const topOffset = findNormalizedTopRow(raw);
  if (topOffset === -1) return null;
  return buildBinaryRows(
    img,
    absX0,
    absY0 + topOffset,
    width,
    HUNT_FINDER_GLYPH_HEIGHT,
    threshold,
  );
}

function decodeTextRows(rows: string[]): { text: string; hasUnknown: boolean } {
  const width = rows[0]?.length ?? 0;
  if (width === 0) return { text: '', hasUnknown: false };

  let x = 0;
  let out = '';
  let lastEnd = -1;
  let hasUnknown = false;

  while (x < width) {
    let hasInk = false;
    for (let r = 0; r < rows.length; r++) {
      if (rows[r]?.[x] === '#') {
        hasInk = true;
        break;
      }
    }
    if (!hasInk) {
      x++;
      continue;
    }
    if (lastEnd >= 0 && x - lastEnd >= 4) {
      out += ' ';
    }

    let matchedChar: string | null = null;
    let matchedWidth = 0;

    for (const glyph of SORTED_TEXT_GLYPHS) {
      if (x + glyph.width > width) continue;
      let ok = true;
      for (let r = 0; r < HUNT_FINDER_GLYPH_HEIGHT && ok; r++) {
        const gRow = glyph.rows[r] ?? '';
        const sRow = rows[r] ?? '';
        for (let c = 0; c < glyph.width; c++) {
          if (gRow[c] !== sRow[x + c]) {
            ok = false;
            break;
          }
        }
      }
      if (ok) {
        matchedChar = glyph.ch;
        matchedWidth = glyph.width;
        break;
      }
    }

    if (matchedChar !== null) {
      out += matchedChar;
      lastEnd = x + matchedWidth - 1;
      x += matchedWidth;
    } else {
      out += '?';
      hasUnknown = true;
      const startSkip = x;
      while (x < width && x - startSkip < 10) {
        let colInk = false;
        for (let r = 0; r < rows.length; r++) {
          if (rows[r]?.[x] === '#') {
            colInk = true;
            break;
          }
        }
        if (!colInk) break;
        x++;
      }
      lastEnd = x - 1;
    }
  }

  return { text: out.trim().replace(/\s+/g, ' '), hasUnknown };
}

function decodeValueBox(
  img: RgbaImageData,
  absX0: number,
  absY0: number,
  width: number,
  height: number,
  threshold: number,
): string {
  const rows = buildBinaryRows(img, absX0, absY0, width, height, threshold);
  let x = 0;
  let out = '';
  let lastEnd = -1;

  while (x < width) {
    let minR = height;
    let maxR = -1;
    for (let r = 0; r < height; r++) {
      if (rows[r]?.[x] === '#') {
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
      }
    }
    if (maxR === -1) {
      x++;
      continue;
    }
    if (lastEnd >= 0 && x - lastEnd >= 4) out += ' ';

    let matched: ValueGlyphEntry | null = null;
    for (const glyph of SORTED_VALUE_GLYPHS) {
      if (x + glyph.width > width) continue;
      let foundAtAnyY = false;
      for (let topR = 0; topR <= height - glyph.height; topR++) {
        let exact = true;
        for (let gr = 0; gr < glyph.height && exact; gr++) {
          const gRow = glyph.rows[gr] ?? '';
          const sRow = rows[topR + gr] ?? '';
          for (let gc = 0; gc < glyph.width; gc++) {
            if (gRow[gc] !== sRow[x + gc]) {
              exact = false;
              break;
            }
          }
        }
        if (!exact) continue;
        let stray = false;
        for (let r = 0; r < height && !stray; r++) {
          if (r >= topR && r < topR + glyph.height) continue;
          const sRow = rows[r] ?? '';
          for (let gc = 0; gc < glyph.width; gc++) {
            if (sRow[x + gc] === '#') {
              stray = true;
              break;
            }
          }
        }
        if (!stray) {
          foundAtAnyY = true;
          break;
        }
      }
      if (foundAtAnyY) {
        matched = glyph;
        break;
      }
    }

    if (matched) {
      out += matched.ch;
      lastEnd = x + matched.width - 1;
      x += matched.width;
    } else {
      x++;
    }
  }

  return out.trim().replace(/\s+/g, ' ');
}

function parseNumericToken(token: string): number | null {
  const cleaned = token.replace(/,/g, '').replace(/\./g, '').replace(/\+/g, '').trim();
  if (!/^\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

function parseRangeFromDecoded(decoded: string): HuntFinderRange | null {
  const trimmed = decoded.trim();
  if (!trimmed) return null;
  const parts = trimmed.split('-').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 1) {
    const val = parseNumericToken(parts[0] ?? '');
    if (val === null) return null;
    return { min: val, max: val };
  }
  if (parts.length >= 2) {
    const min = parseNumericToken(parts[0] ?? '');
    const max = parseNumericToken(parts[1] ?? '');
    if (min === null || max === null) return null;
    return min <= max ? { min, max } : { min: max, max: min };
  }
  return null;
}

function extractHuntTitle(
  img: RgbaImageData,
  frame: FrameBounds,
): { text: string; hasUnknown: boolean } {
  const absX0 = frame.x + 36;
  const absY0 = frame.y + 34;
  const maxWidth = 340;
  const searchHeight = 18;

  let textStarted = false;
  let gap = 0;
  let endRelX = maxWidth;

  for (let cx = 0; cx < maxWidth; cx++) {
    let anyWhite = false;
    let anyColor = false;
    for (let cy = 0; cy < searchHeight; cy++) {
      const [r, g, b] = getRgb(img, absX0 + cx, absY0 + cy);
      if (isTextWhite(r, g, b, 195)) anyWhite = true;
      else if (Math.abs(r - g) > 25 || Math.abs(g - b) > 25) anyColor = true;
    }
    if (anyColor && textStarted) {
      endRelX = Math.max(1, cx - 2);
      break;
    }
    if (anyWhite) {
      textStarted = true;
      gap = 0;
    } else if (textStarted) {
      gap++;
      if (gap >= 9) {
        endRelX = cx - gap + 2;
        break;
      }
    }
  }

  const rows = extractNormalized11(img, absX0, absY0, endRelX, searchHeight, 195);
  if (!rows) return { text: '', hasUnknown: false };
  return decodeTextRows(rows);
}

function extractCreaturesList(
  img: RgbaImageData,
  frame: FrameBounds,
): { creatures: string[]; hasUnknown: boolean } {
  const absX0 = frame.x + 400;
  const width = 144;
  const yStart = 152;
  const yEnd = 452;

  const bands: Array<{ start: number; end: number }> = [];
  let inBand = false;
  let bandStart = 0;

  for (let ry = yStart; ry < yEnd; ry++) {
    let inkCount = 0;
    for (let cx = 0; cx < width; cx++) {
      const [r, g, b] = getRgb(img, absX0 + cx, frame.y + ry);
      if (isTextWhite(r, g, b, 165)) inkCount++;
    }
    if (inkCount >= 3 && !inBand) {
      inBand = true;
      bandStart = ry;
    } else if (inkCount === 0 && inBand) {
      if (ry - bandStart >= 5) {
        bands.push({ start: bandStart, end: ry - 1 });
      }
      inBand = false;
    }
  }
  if (inBand && yEnd - bandStart >= 5) {
    bands.push({ start: bandStart, end: yEnd - 1 });
  }

  const creatures: string[] = [];
  let hasUnknown = false;

  for (const band of bands) {
    let peak = 0;
    for (let ry = band.start; ry <= band.end; ry++) {
      for (let cx = 0; cx < width; cx++) {
        const [r, g, b] = getRgb(img, absX0 + cx, frame.y + ry);
        if (Math.abs(r - b) <= 18 && r > peak) peak = r;
      }
    }
    const threshold = peak >= 215 ? 195 : 165;
    const rows = extractNormalized11(
      img,
      absX0,
      frame.y + band.start - 2,
      width,
      Math.max(14, band.end - band.start + 5),
      threshold,
    );
    if (!rows) continue;
    const decoded = decodeTextRows(rows);
    if (decoded.text.length >= 2) {
      creatures.push(decoded.text);
      if (decoded.hasUnknown) hasUnknown = true;
    }
  }

  return { creatures, hasUnknown };
}

/**
 * Pure 100% client-side verifier & parser for native RubinOT Hunt Finder detail PNG screenshots.
 * Rejects cropped, re-encoded, non-native PNGs, and Hunt Finder list views automatically.
 */
export function parseHuntFinderImage(
  img: RgbaImageData,
  options: ParseHuntFinderOptions = {},
): HuntFinderParseResult {
  let captureName: NativeCaptureName | null = null;
  let fingerprintChecked = false;

  if (!options.skipFileVerification) {
    const reasons: string[] = [];
    if (!options.fileBytes) {
      reasons.push('missing_png_bytes');
    } else {
      fingerprintChecked = true;
      const fp = inspectPngFingerprint(options.fileBytes);
      if (!fp.looksNative) {
        reasons.push(...fp.reasons);
      }
    }

    if (options.fileName) {
      captureName = parseNativeCaptureFilename(options.fileName);
      if (!captureName) {
        reasons.push('invalid_native_filename');
      }
    } else {
      reasons.push('missing_filename');
    }

    if (reasons.length > 0) {
      return { ok: false, code: 'non_native_png', reasons };
    }
  } else if (options.fileName) {
    captureName = parseNativeCaptureFilename(options.fileName);
  }

  const frame = findDialogFrame(img);
  if (!frame) {
    return {
      ok: false,
      code: 'not_hunt_finder',
      reasons: ['hunt_finder_dialog_not_found'],
    };
  }

  const view = classifyHuntFinderView(img, frame);
  if (view === 'list') {
    return {
      ok: false,
      code: 'not_detail_view',
      reasons: ['hunt_finder_list_view_detected'],
    };
  }
  if (view !== 'detail') {
    return {
      ok: false,
      code: 'not_hunt_finder',
      reasons: ['hunt_finder_detail_layout_mismatch'],
    };
  }

  const titleDecoded = extractHuntTitle(img, frame);

  const levelStr = decodeValueBox(img, frame.x + 122, frame.y + 62, 110, 17, 195);
  const xpStr = decodeValueBox(img, frame.x + 282, frame.y + 62, 175, 17, 195);
  const lootStr = decodeValueBox(img, frame.x + 506, frame.y + 62, 144, 17, 195);

  const locRows = extractNormalized11(img, frame.x + 742, frame.y + 62, 120, 17, 195);
  const locationDecoded = locRows ? decodeTextRows(locRows) : { text: '', hasUnknown: false };

  const creaturesDecoded = extractCreaturesList(img, frame);

  const minLevel = parseNumericToken(levelStr);
  const xpRange = parseRangeFromDecoded(xpStr);
  const lootRange = parseRangeFromDecoded(lootStr);

  const parseReasons: string[] = [];
  if (!titleDecoded.text) parseReasons.push('missing_hunt_name');
  if (minLevel === null) parseReasons.push(`invalid_level:${levelStr || 'empty'}`);
  if (!xpRange) parseReasons.push(`invalid_xp_range:${xpStr || 'empty'}`);
  if (!lootRange) parseReasons.push(`invalid_loot_range:${lootStr || 'empty'}`);
  if (!locationDecoded.text) parseReasons.push('missing_location');
  if (creaturesDecoded.creatures.length === 0) parseReasons.push('empty_creatures_list');

  if (
    parseReasons.length > 0 ||
    minLevel === null ||
    !xpRange ||
    !lootRange
  ) {
    return {
      ok: false,
      code: 'parse_failed',
      reasons: parseReasons,
    };
  }

  const uncertainFields: Array<'name' | 'location' | 'creatures'> = [];
  if (titleDecoded.hasUnknown) uncertainFields.push('name');
  if (locationDecoded.hasUnknown) uncertainFields.push('location');
  if (creaturesDecoded.hasUnknown) uncertainFields.push('creatures');

  return {
    ok: true,
    fingerprintChecked,
    captureName,
    data: {
      slug: slugifyHuntName(titleDecoded.text),
      name: titleDecoded.text,
      location: locationDecoded.text,
      minLevel,
      xpPerHourMin: xpRange.min,
      xpPerHourMax: xpRange.max,
      lootPerHourMin: lootRange.min,
      lootPerHourMax: lootRange.max,
      creatures: creaturesDecoded.creatures,
      captureTimestamp: captureName?.capturedAtLocal ?? '',
      characterHint: captureName?.characterName ?? null,
      characterLevelHint: captureName?.level ?? null,
      needsConfirmation: uncertainFields.length > 0,
      uncertainFields,
      verifiedNumericLock: true,
    },
  };
}
