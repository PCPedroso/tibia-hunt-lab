/**
 * Leitor de prints nativos do cliente (RubinOT/Tibia) para os painéis
 * Supply / Impact / Loot / Input / Hunt Analyser (ADR-11, substitui o ADR-03 para imagens).
 *
 * Princípios:
 *  - 100% local e puro: recebe pixels RGBA (ex.: ImageData do canvas) e devolve dados.
 *    Nada é enviado a servidor/IA e a imagem não é persistida (ADR-09).
 *  - Determinístico: os painéis têm tamanho/fonte fixos (bitmap), então a leitura é feita por
 *    comparação exata de glifos, sem escala. O que não casa vira erro explícito, nunca um chute.
 *  - Toda leitura passa por validações cruzadas (somas, Balance, Gold Value × Hunt Analyser, taxas).
 *
 * Os valores "por hora" lidos do cliente NÃO devem ser usados como verdade (ADR-04): recalcule
 * pela duração. Eles servem aqui apenas para a validação de consistência.
 */
import {
  DAMAGE_ICON_TEMPLATES,
  SKILL_LABEL_TEMPLATES,
  SKILLS_TITLE_TEMPLATE,
  type SkillLabelKey,
  TITLE_TEMPLATES,
  VALUE_GLYPHS,
} from '@/lib/analyserImageData';
import type { AnalyserElementType, AnalyserExtraData } from '@/lib/realReports';
import type { CharacterCombatStats } from '@/lib/spells';

// ───────────────────────────── tipos públicos ─────────────────────────────

export interface PixelImage {
  width: number;
  height: number;
  /** RGBA, 4 bytes por pixel (formato de ImageData / pngjs). */
  data: ArrayLike<number>;
}

export type AnalyserPanelKind = 'hunt' | 'loot' | 'supply' | 'impact' | 'input';

export interface SpriteImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface SupplyItemSlot {
  /** Índice de leitura (esquerda→direita, cima→baixo). */
  index: number;
  row: number;
  col: number;
  /** null quando o slot tem sprite mas o contador não foi lido. */
  count: number | null;
  countText: string;
  countRounded: boolean;
  /** Recorte 32×32 do ícone (para o dicionário aprendido com o usuário). */
  sprite: SpriteImage;
}

export interface DamageTypeRow {
  /** null quando o ícone não pôde ser identificado com segurança. */
  element: AnalyserElementType | null;
  iconScore: number;
  value: number;
  percent: number;
  text: string;
}

export interface AnalyserIssue {
  /** Código estável (use para i18n). */
  code: string;
  severity: 'error' | 'warn';
  panel?: AnalyserPanelKind;
  message: string;
}

export interface AnalyserCapture {
  imageSize: { width: number; height: number };
  panelsFound: Record<AnalyserPanelKind, boolean>;
  hunt?: {
    sessionMinutes?: number;
    rawXpGain?: number;
    xpGain?: number;
    rawXpPerHour?: number;
    xpPerHour?: number;
    loot?: number;
    supplies?: number;
    balance?: number;
    /** Campos lidos com sufixo "k" (arredondados, ±500). */
    roundedFields: string[];
  };
  supply?: {
    goldValue?: number;
    perHour?: number;
    items: SupplyItemSlot[];
    /** Pode haver itens ocultos (linha cortada/lista rolável). */
    possiblyTruncated: boolean;
  };
  loot?: {
    goldValue?: number;
    perHour?: number;
    /** Informativo: a lista do painel costuma vir cortada pela rolagem; o custo/loot real vem do .json/.txt. */
    items: SupplyItemSlot[];
    possiblyTruncated: boolean;
  };
  impact?: {
    damageTotal?: number;
    maxDps?: number;
    allTimeHighDps?: number;
    types: DamageTypeRow[];
    healingTotal?: number;
    maxHps?: number;
    allTimeHighHps?: number;
  };
  input?: { receivedTotal?: number; maxDps?: number };
  issues: AnalyserIssue[];
  /** true quando não há nenhuma issue de severidade "error". */
  ok: boolean;
}

export type EkMeleeSkillKind = 'club' | 'sword' | 'axe';

export interface SkillsCapture {
  imageSize: { width: number; height: number };
  found: boolean;
  level?: number;
  experience?: number;
  xpGainRatePct?: number;
  storeBoostText?: string;
  hitPoints?: number;
  mana?: number;
  soulPoints?: number;
  capacity?: number;
  speed?: number;
  foodText?: string;
  staminaText?: string;
  offlineTrainingText?: string;
  magic?: number;
  fist?: number;
  club?: number;
  sword?: number;
  axe?: number;
  distance?: number;
  shielding?: number;
  fishing?: number;
  damageHealingBonus?: number;
  attackValue?: number;
  critChancePct?: number;
  critExtraDmgPct?: number;
  defenceValue?: number;
  armorValue?: number;
  mantraValue?: number;
  mitigationPct?: number;
  bestEkMeleeSkill?: { skill: EkMeleeSkillKind; value: number };
  fieldsRead: string[];
  issues: AnalyserIssue[];
  ok: boolean;
}

// ───────────────────────────── constantes de layout ─────────────────────────────

/** Largura do painel docado: left = e - PANEL_WIDTH (e = fim da barra de título). */
const PANEL_WIDTH = 174;
/** Borda direita do conteúdo (a barra de rolagem começa depois). */
const CONTENT_RIGHT_INSET = 16;
/** Início da zona onde ficam os valores (os rótulos ficam à esquerda). */
const VALUE_ZONE_LEFT = 50;
const NUMERIC_ZONE_LEFT = 140;
/** Texto das linhas de tipo de dano começa depois do ícone (que ocupa x≈7..19). */
const TYPE_ROW_TEXT_LEFT = 22;
const TITLE_WIN_LEFT = 164;
const TITLE_WIN_RIGHT = 48;
const TITLE_WIN_TOP = 2;
const TITLE_WIN_ROWS = 12;
const TITLE_MAX_DIFF = 6;
/** Grade de itens (Supply/Loot): células 35×35, 4 por linha. */
const SLOT_PITCH = 35;
const SLOTS_PER_ROW = 4;
const COUNT_BAND_TOP = 82;
const COUNT_BAND_ROWS = 8;
export const SPRITE_SIZE = 32;
const SPRITE_TOP = 59;
/** Ruído tolerado (px). Separação mínima do atlas ≥ 2·tolerância + 1 garante que nunca há empate. */
const GLYPH_ACCEPT_DISTANCE = 1;
/** O jogo às vezes mostra valores com 1 gp de diferença entre painéis (ex.: Supplies 58.711 × Gold Value 58.712). */
const GOLD_TOLERANCE = 2;
/** Linhas da borda inferior do painel/título seguinte, ignoradas ao procurar sprites cortados. */
const PANEL_BORDER_ROWS = 6;

// ───────────────────────────── utilidades de pixel ─────────────────────────────

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function makeReader(img: PixelImage) {
  const { width, height, data } = img;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
  const rgb = (x: number, y: number): Rgb => {
    const i = (y * width + x) * 4;
    return { r: data[i] ?? 0, g: data[i + 1] ?? 0, b: data[i + 2] ?? 0 };
  };
  const maxCh = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return Math.max(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0);
  };
  return { width, height, data, inside, rgb, maxCh };
}

type Reader = ReturnType<typeof makeReader>;

/** Pixel de texto do cliente: bem mais claro que a textura de pedra do fundo (máx. ~93). */
const isInk = (rd: Reader, x: number, y: number) => rd.inside(x, y) && rd.maxCh(x, y) >= 150;

/** Pixel "confiável" de ícone: saturado, bem escuro ou bem claro (fora da faixa da textura). */
function isIconPixel(p: Rgb): boolean {
  const mx = Math.max(p.r, p.g, p.b);
  const mn = Math.min(p.r, p.g, p.b);
  return mx - mn > 40 || mx < 34 || mx > 110;
}

// ───────────────────────────── painéis (barras de título) ─────────────────────────────

interface PanelRef {
  kind: AnalyserPanelKind;
  yb: number;
  e: number;
  left: number;
  top: number;
  bottom: number;
}

const TITLE_KINDS = Object.keys(TITLE_TEMPLATES) as AnalyserPanelKind[];
const TITLE_WIN_W = TITLE_WIN_LEFT - TITLE_WIN_RIGHT;
const TITLE_OFFSET_X = PANEL_WIDTH - TITLE_WIN_LEFT; // x0 - left = 10

interface CompiledTitleTemplate<K extends string = AnalyserPanelKind> {
  kind: K;
  tpl: string[];
  anchor1: [number, number];
  anchor2: [number, number];
}

function compileTitleTemplate<K extends string>(kind: K, tpl: string[]): CompiledTitleTemplate<K> {
  const pts: Array<[number, number]> = [];
  for (let ty = 0; ty < TITLE_WIN_ROWS; ty++) {
    const row = tpl[ty] ?? '';
    for (let tx = 0; tx < TITLE_WIN_W; tx++) {
      if (row[tx] === '#') pts.push([tx, ty]);
    }
  }
  const anchor1 = pts[0] ?? [0, 0];
  const anchor2 = pts[Math.floor((pts.length * 2) / 3)] ?? anchor1;
  return { kind, tpl, anchor1, anchor2 };
}

const COMPILED_TITLES: Array<CompiledTitleTemplate<AnalyserPanelKind>> = TITLE_KINDS.map((kind) =>
  compileTitleTemplate(kind, TITLE_TEMPLATES[kind]),
);

const COMPILED_SKILLS_TITLE: Array<CompiledTitleTemplate<'skills'>> = [
  compileTitleTemplate('skills', SKILLS_TITLE_TEMPLATE),
];

function isHeaderBarGray(rd: Reader, x: number, y: number): boolean {
  const p = rd.rgb(x, y);
  const mx = Math.max(p.r, p.g, p.b);
  const mn = Math.min(p.r, p.g, p.b);
  return mx >= 100 && mx <= 135 && mx - mn <= 4;
}

/** Verifica se a barra de título traz o botão "+" (painel recolhido) no canto direito. */
function hasExpandPlusButton(rd: Reader, left: number, yb: number): boolean {
  if (yb + 11 >= rd.height || left + 156 >= rd.width) return false;
  let stemPixels = 0;
  for (const dy of [5, 6, 10, 11]) {
    const y = yb + dy;
    if (y < 0) continue;
    for (let dx = 150; dx <= 156; dx++) {
      if (rd.maxCh(left + dx, y) >= 180) {
        stemPixels++;
        break;
      }
    }
  }
  return stemPixels >= 2;
}

function hasHeaderRowAt(rd: Reader, left: number, e: number, rowY: number): boolean {
  if (rowY < 0 || rowY >= rd.height) return false;
  const xStart = Math.max(0, left + 18);
  const xEnd = Math.min(rd.width, e - 4);
  const span = xEnd - xStart;
  if (span < 120) return false;
  const required = Math.min(130, span - 16);
  let cnt = 0;
  for (let x = xStart; x < xEnd; x++) {
    if (isHeaderBarGray(rd, x, rowY)) cnt++;
  }
  return cnt >= required;
}

function hasColumnHeaderAt(rd: Reader, left: number, e: number, y: number): boolean {
  return hasHeaderRowAt(rd, left, e, y) && hasHeaderRowAt(rd, left, e, y + 1);
}

/**
 * Procura a borda superior do próximo container empilhado NA MESMA COLUNA ([left+18 .. e-4]).
 * Ignora colunas vizinhas mesmo quando barras de título ficam alinhadas no mesmo y.
 */
function findColumnNextHeaderY(rd: Reader, left: number, e: number, startY: number, limitY: number): number {
  const xStart = Math.max(0, left + 18);
  const xEnd = Math.min(rd.width, e - 4);
  const span = xEnd - xStart;
  if (span < 120) return limitY;
  const required = Math.min(130, span - 16);
  const rowHasBar = (y: number): boolean => {
    let cnt = 0;
    for (let x = xStart; x < xEnd; x++) {
      if (isHeaderBarGray(rd, x, y)) cnt++;
    }
    return cnt >= required;
  };
  let prev = rowHasBar(startY);
  for (let y = startY; y < limitY - 1; y++) {
    const next = rowHasBar(y + 1);
    if (prev && next) return y;
    prev = next;
  }
  return limitY;
}

interface RawTitleHit<K extends string = AnalyserPanelKind> {
  kind: K;
  x0: number;
  y0: number;
  diff: number;
}

interface LocatedTitlePanel<K extends string = AnalyserPanelKind> {
  kind: K;
  yb: number;
  e: number;
  left: number;
  top: number;
  bottom: number;
  collapsed: boolean;
}

function scanTitlePanels<K extends string>(
  rd: Reader,
  templates: Array<CompiledTitleTemplate<K>>,
): Array<LocatedTitlePanel<K>> {
  const { width, height, data } = rd;
  const hits: Array<RawTitleHit<K>> = [];

  for (let y0 = 1; y0 <= height - TITLE_WIN_ROWS; y0++) {
    for (let x0 = TITLE_OFFSET_X; x0 <= width - (PANEL_WIDTH - TITLE_OFFSET_X); x0++) {
      for (const compiled of templates) {
        const i1 = ((y0 + compiled.anchor1[1]) * width + (x0 + compiled.anchor1[0])) * 4;
        if (data[i1] !== 144 || data[i1 + 1] !== 144 || data[i1 + 2] !== 144) continue;
        const i2 = ((y0 + compiled.anchor2[1]) * width + (x0 + compiled.anchor2[0])) * 4;
        if (data[i2] !== 144 || data[i2 + 1] !== 144 || data[i2 + 2] !== 144) continue;

        let diff = 0;
        for (let ty = 0; ty < TITLE_WIN_ROWS && diff <= TITLE_MAX_DIFF; ty++) {
          const row = compiled.tpl[ty] ?? '';
          const rowOffset = (y0 + ty) * width + x0;
          for (let tx = 0; tx < TITLE_WIN_W; tx++) {
            const idx = (rowOffset + tx) * 4;
            const on = data[idx] === 144 && data[idx + 1] === 144 && data[idx + 2] === 144;
            if (on !== (row[tx] === '#')) diff++;
          }
        }
        if (diff <= TITLE_MAX_DIFF) {
          hits.push({ kind: compiled.kind, x0, y0, diff });
        }
      }
    }
  }

  // Deduplica hits vizinhos do mesmo painel mantendo o menor diff.
  hits.sort((a, b) => a.diff - b.diff || a.y0 - b.y0 || a.x0 - b.x0);
  const uniqueHits: Array<RawTitleHit<K>> = [];
  for (const h of hits) {
    const dup = uniqueHits.some(
      (u) => u.kind === h.kind && Math.abs(u.x0 - h.x0) <= 3 && Math.abs(u.y0 - h.y0) <= 3,
    );
    if (!dup) uniqueHits.push(h);
  }

  const validHits = uniqueHits.filter((h) => {
    const left = h.x0 - TITLE_OFFSET_X;
    const e = left + PANEL_WIDTH;
    if (h.y0 === 1) return hasHeaderRowAt(rd, left, e, 0);
    return hasColumnHeaderAt(rd, left, e, h.y0 - 2);
  });

  const panels: Array<LocatedTitlePanel<K>> = [];
  for (const h of validHits) {
    const left = h.x0 - TITLE_OFFSET_X;
    const e = left + PANEL_WIDTH;
    const yb = Math.max(0, h.y0 - 2);
    const top = h.y0 === 1 ? 15 : yb + 16;
    const collapsed = hasExpandPlusButton(rd, left, yb);

    const sameColumnOtherY = validHits
      .filter((o) => o !== h && Math.abs(o.x0 - h.x0) <= 6 && Math.max(0, o.y0 - 2) >= yb + 4)
      .map((o) => Math.max(0, o.y0 - 2));
    const maxBottom = sameColumnOtherY.length ? Math.min(...sameColumnOtherY) : height;
    const bottom = collapsed ? top : findColumnNextHeaderY(rd, left, e, Math.max(0, top - 2), maxBottom);

    panels.push({ kind: h.kind, yb, e, left, top, bottom, collapsed });
  }

  return panels.sort((a, b) => a.yb - b.yb || a.left - b.left);
}

/**
 * Localiza painéis Analyser em qualquer coluna/posição da imagem (esquerda, direita,
 * múltiplas colunas ou flutuantes) e em qualquer ordem vertical, ignorando painéis recolhidos.
 */
function locatePanels(rd: Reader): PanelRef[] {
  return scanTitlePanels(rd, COMPILED_TITLES)
    .filter((p) => !p.collapsed && p.bottom - p.top > 6)
    .map(({ kind, yb, e, left, top, bottom }) => ({ kind, yb, e, left, top, bottom }));
}

// ───────────────────────────── glifos e números ─────────────────────────────

type Bitmap = string[];

const ATLAS: Array<{ ch: string; bits: Bitmap }> = [];
for (const [ch, def] of Object.entries(VALUE_GLYPHS)) {
  const variants = Array.isArray(def) ? def : [def];
  for (const v of variants) ATLAS.push({ ch, bits: v.split('|') });
}

export function glyphDistance(a: Bitmap, b: Bitmap): number {
  if ((a[0]?.length ?? -1) !== (b[0]?.length ?? -2)) return Infinity;
  const dh = Math.abs(a.length - b.length);
  if (dh > 1) return Infinity;
  const n = Math.min(a.length, b.length);
  // Penalidade maior por diferença de altura: variantes de altura diferente são cadastradas explicitamente.
  let d = dh * 3;
  for (let i = 0; i < n; i++) {
    const ra = a[i] as string;
    const rb = b[i] as string;
    for (let j = 0; j < ra.length; j++) if (ra[j] !== rb[j]) d++;
  }
  return d;
}

/** Menor distância entre dois caracteres distintos do atlas (usado nos testes de sanidade). */
export function atlasMinimumSeparation(): number {
  let min = Infinity;
  for (let i = 0; i < ATLAS.length; i++) {
    for (let j = i + 1; j < ATLAS.length; j++) {
      const a = ATLAS[i] as (typeof ATLAS)[number];
      const b = ATLAS[j] as (typeof ATLAS)[number];
      if (a.ch === b.ch) continue;
      min = Math.min(min, glyphDistance(a.bits, b.bits));
    }
  }
  return min;
}

export function decodeGlyph(bits: Bitmap): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const g of ATLAS) {
    const d = glyphDistance(bits, g.bits);
    if (d < bestD) {
      bestD = d;
      best = g.ch;
    }
  }
  return bestD <= GLYPH_ACCEPT_DISTANCE ? best : null;
}

interface RawGlyph {
  x0: number;
  x1: number;
  bits: Bitmap;
}

/** Segmenta glifos por colunas vazias dentro de [x0,x1) × [a,b). `ink` decide o que é texto. */
function segmentGlyphs(
  rd: Reader,
  x0: number,
  x1: number,
  a: number,
  b: number,
  ink: (x: number, y: number) => boolean,
): RawGlyph[] {
  const colHasInk: boolean[] = [];
  for (let x = x0; x < x1; x++) {
    let has = false;
    for (let y = a; y < b && !has; y++) has = ink(x, y);
    colHasInk.push(has);
  }
  const out: RawGlyph[] = [];
  let start = -1;
  for (let i = 0; i <= colHasInk.length; i++) {
    const has = i < colHasInk.length && colHasInk[i];
    if (has && start < 0) start = i;
    if (!has && start >= 0) {
      const gx0 = x0 + start;
      const gx1 = x0 + i;
      let top = -1;
      let bottom = -1;
      for (let y = a; y < b; y++) {
        let row = false;
        for (let x = gx0; x < gx1 && !row; x++) row = ink(x, y);
        if (row) {
          if (top < 0) top = y;
          bottom = y;
        }
      }
      const bits: Bitmap = [];
      for (let y = top; y <= bottom; y++) {
        let s = '';
        for (let x = gx0; x < gx1; x++) s += ink(x, y) ? '#' : '.';
        bits.push(s);
      }
      out.push({ x0: gx0, x1: gx1, bits });
      start = -1;
    }
  }
  return out;
}

export interface ParsedValue {
  value: number;
  rounded: boolean;
  percent?: number;
}

/**
 * Interpreta o texto lido de um valor do cliente: "6,081", "-346", "6,250k",
 * "4,858(79.9%)". O sufixo "k" multiplica por 1.000 e marca o valor como arredondado.
 */
export function parseAnalyserValueText(text: string): ParsedValue | null {
  const m = /^(-?)(\d{1,3}(?:,\d{3})+|\d+)(k)?(?:\((\d+(?:\.\d+)?)%\))?$/.exec(text);
  if (!m) return null;
  const digits = Number((m[2] as string).replace(/,/g, ''));
  if (!Number.isFinite(digits)) return null;
  const sign = m[1] === '-' ? -1 : 1;
  const rounded = m[3] === 'k';
  const out: ParsedValue = { value: sign * digits * (rounded ? 1000 : 1), rounded };
  if (m[4] !== undefined) out.percent = Number(m[4]);
  return out;
}

/** "00:36h" → 36 (minutos). Aceita "1:05h"/"12:30h". */
export function parseSessionText(text: string): number | null {
  const m = /^(\d{1,3}):(\d{2})h$/.exec(text);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

interface NumericRow {
  a: number;
  b: number;
  text: string;
  /** Houve glifo que não casou com o atlas. */
  unreadable: boolean;
  hasParen: boolean;
}

/** Faixas de texto que têm número alinhado à direita (descarta cabeçalhos e sprites fora da zona). */
function numericRowBands(rd: Reader, p: PanelRef): Array<{ a: number; b: number }> {
  const x0 = p.left + VALUE_ZONE_LEFT;
  const x1 = p.e - CONTENT_RIGHT_INSET;
  const bottom = Math.min(p.bottom - PANEL_BORDER_ROWS, rd.height);
  const bands: Array<{ a: number; b: number; numeric: boolean }> = [];
  let cur: { a: number; b: number; numeric: boolean } | null = null;
  for (let y = p.top; y < bottom; y++) {
    let any = false;
    let numeric = false;
    for (let x = x0; x < x1; x++) {
      if (isInk(rd, x, y)) {
        any = true;
        if (x >= p.left + NUMERIC_ZONE_LEFT) numeric = true;
      }
    }
    if (any) {
      if (!cur) cur = { a: y, b: y + 1, numeric };
      else {
        cur.b = y + 1;
        cur.numeric = cur.numeric || numeric;
      }
    } else if (cur) {
      bands.push(cur);
      cur = null;
    }
  }
  if (cur) bands.push(cur);
  // Todos os glifos reais têm ≥ 7 px de altura; marcas de rodapé/borda de 1–4 px são descartadas.
  return bands.filter((b) => b.numeric && b.b - b.a >= 5).map(({ a, b }) => ({ a, b }));
}

function readNumericRow(rd: Reader, p: PanelRef, band: { a: number; b: number }): NumericRow {
  const x1 = p.e - CONTENT_RIGHT_INSET;
  // Segmenta a partir do fim do ícone: linhas de tipo de dano (ícone + "N (P%)") podem começar antes do x=50.
  let glyphs = segmentGlyphs(rd, p.left + TYPE_ROW_TEXT_LEFT, x1, band.a, band.b, (x, y) => isInk(rd, x, y));
  // Moeda (Gold Value / Loot / Supplies / Balance): glifo largo que começa ~150px do canto do painel.
  const last = glyphs[glyphs.length - 1];
  if (last && last.x0 >= p.left + 147 && last.x0 <= p.left + 151 && last.x1 - last.x0 >= 6) {
    glyphs = glyphs.slice(0, -1);
  }
  const isTypeRow = glyphs.length > 0 && decodeGlyph((glyphs[glyphs.length - 1] as RawGlyph).bits) === ')';
  let valueGlyphs: RawGlyph[];
  if (isTypeRow) {
    valueGlyphs = glyphs;
  } else {
    // Linha com rótulo: só o número (da direita para a esquerda, até a lacuna rótulo→valor).
    const inZone = glyphs.filter((g) => g.x0 >= p.left + VALUE_ZONE_LEFT);
    let startIdx = 0;
    for (let i = inZone.length - 1; i > 0; i--) {
      if ((inZone[i] as RawGlyph).x0 - (inZone[i - 1] as RawGlyph).x1 >= 10) {
        startIdx = i;
        break;
      }
    }
    valueGlyphs = inZone.slice(startIdx);
  }
  let text = '';
  let unreadable = false;
  for (const g of valueGlyphs) {
    const ch = decodeGlyph(g.bits);
    if (ch === null) {
      unreadable = true;
      text += '?';
    } else {
      text += ch;
    }
  }
  return { a: band.a, b: band.b, text, unreadable, hasParen: text.includes('(') };
}

// ───────────────────────────── ícones de dano ─────────────────────────────

const ICON_TOLERANCE = 24;

interface IconMatch {
  element: AnalyserElementType;
  score: number;
}

function matchDamageIcons(rd: Reader, p: PanelRef, band: { a: number; b: number }): IconMatch[] {
  const results: IconMatch[] = [];
  for (const [element, tpl] of Object.entries(DAMAGE_ICON_TEMPLATES) as Array<
    [AnalyserElementType, (typeof DAMAGE_ICON_TEMPLATES)['Physical']]
  >) {
    const n = tpl.px.length;
    const inTpl = new Set(tpl.px.map(([x, y]) => `${x},${y}`));
    let best = -Infinity;
    for (let oy = band.a - 3; oy <= band.a + 3; oy++) {
      for (let ox = p.left + 3; ox <= p.left + 14; ox++) {
        let matched = 0;
        for (const [tx, ty, r, g, b] of tpl.px) {
          const x = ox + tx;
          const y = oy + ty;
          if (!rd.inside(x, y)) continue;
          const q = rd.rgb(x, y);
          if (
            Math.abs(q.r - r) <= ICON_TOLERANCE &&
            Math.abs(q.g - g) <= ICON_TOLERANCE &&
            Math.abs(q.b - b) <= ICON_TOLERANCE
          ) {
            matched++;
          }
        }
        if (matched / n < best - 0.3) continue;
        let extra = 0;
        for (let dy = -1; dy <= tpl.h; dy++) {
          for (let dx = -1; dx <= tpl.w; dx++) {
            const x = ox + dx;
            const y = oy + dy;
            if (!rd.inside(x, y) || inTpl.has(`${dx},${dy}`)) continue;
            if (isIconPixel(rd.rgb(x, y))) extra++;
          }
        }
        const score = matched / n - (0.5 * extra) / n;
        if (score > best) best = score;
      }
    }
    results.push({ element, score: best });
  }
  return results.sort((a, b) => b.score - a.score);
}

function classifyDamageIcon(
  rd: Reader,
  p: PanelRef,
  band: { a: number; b: number },
): { element: AnalyserElementType | null; score: number } {
  const [first, second] = matchDamageIcons(rd, p, band);
  if (!first) return { element: null, score: 0 };
  const margin = first.score - (second?.score ?? 0);
  if (first.score >= 0.85 && margin >= 0.15) return { element: first.element, score: first.score };
  return { element: null, score: first.score };
}

// ───────────────────────────── grade de itens (Supply) ─────────────────────────────

const isExactCountInk = (rd: Reader, x: number, y: number) => {
  if (!rd.inside(x, y)) return false;
  const p = rd.rgb(x, y);
  return p.r >= 190 && p.r <= 192 && Math.abs(p.r - p.g) <= 1 && Math.abs(p.r - p.b) <= 1;
};

const isWideCountInk = (rd: Reader, x: number, y: number) => {
  if (!rd.inside(x, y)) return false;
  const p = rd.rgb(x, y);
  return p.r >= 186 && p.r <= 196 && Math.abs(p.r - p.g) <= 2 && Math.abs(p.r - p.b) <= 2;
};

function decodeCountSlotGlyphs(glyphs: RawGlyph[]): { text: string; bad: boolean; parsed: ParsedValue | null } {
  let text = '';
  let bad = false;
  for (const g of glyphs) {
    const ch = decodeGlyph(g.bits);
    if (ch === null || !/[0-9k]/.test(ch)) {
      bad = true;
      text += '?';
    } else text += ch;
  }
  const parsed = bad || glyphs.length === 0 ? null : parseAnalyserValueText(text);
  return { text, bad: bad || !parsed, parsed };
}

function cropSprite(rd: Reader, xRight: number, y0: number): SpriteImage {
  const data = new Uint8ClampedArray(SPRITE_SIZE * SPRITE_SIZE * 4);
  for (let y = 0; y < SPRITE_SIZE; y++) {
    for (let x = 0; x < SPRITE_SIZE; x++) {
      const sx = xRight - SPRITE_SIZE + x;
      const sy = y0 + y;
      const p = rd.inside(sx, sy) ? rd.rgb(sx, sy) : { r: 0, g: 0, b: 0 };
      const i = (y * SPRITE_SIZE + x) * 4;
      data[i] = p.r;
      data[i + 1] = p.g;
      data[i + 2] = p.b;
      data[i + 3] = 255;
    }
  }
  return { width: SPRITE_SIZE, height: SPRITE_SIZE, data };
}

function countSpritePixels(rd: Reader, xRight: number, y0: number, y1: number): number {
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = xRight - SPRITE_SIZE; x < xRight; x++) {
      if (!rd.inside(x, y)) continue;
      const p = rd.rgb(x, y);
      const mx = Math.max(p.r, p.g, p.b);
      // Só pixels coloridos ou bem escuros: ignora linhas cinza de borda do painel.
      if (mx - Math.min(p.r, p.g, p.b) > 30 || mx < 34) n++;
    }
  }
  return n;
}

function readItemGrid(
  rd: Reader,
  p: PanelRef,
  issues: AnalyserIssue[],
): { items: SupplyItemSlot[]; possiblyTruncated: boolean } {
  // Supply é usado no custo (erros bloqueiam); Loot é só informativo (o .json/.txt traz a lista completa).
  const panel: 'supply' | 'loot' = p.kind === 'loot' ? 'loot' : 'supply';
  const unreadableSeverity: AnalyserIssue['severity'] = panel === 'supply' ? 'error' : 'warn';
  const items: SupplyItemSlot[] = [];
  let possiblyTruncated = false;
  const bottom = Math.min(p.bottom, rd.height);
  for (let row = 0; ; row++) {
    const bandTop = p.yb + COUNT_BAND_TOP + SLOT_PITCH * row;
    const spriteTop = p.yb + SPRITE_TOP + SLOT_PITCH * row;
    if (spriteTop >= bottom - 2) break;
    const fullyVisible = bandTop + COUNT_BAND_ROWS + 1 <= bottom;
    if (!fullyVisible) {
      // Linha cortada pela borda do painel: se houver sprite visível, a lista continua abaixo.
      for (let c = 0; c < SLOTS_PER_ROW; c++) {
        const xr = p.left + SLOT_PITCH * (c + 1);
        if (countSpritePixels(rd, xr, spriteTop, bottom - PANEL_BORDER_ROWS) >= 12) possiblyTruncated = true;
      }
      break;
    }
    for (let col = 0; col < SLOTS_PER_ROW; col++) {
      const xr = p.left + SLOT_PITCH * (col + 1);
      // Tenta primeiro o cinza exato da fonte (191±1) para evitar que sprites claros adjacentes contaminem o dígito.
      let glyphs = segmentGlyphs(rd, xr - 34, xr + 1, bandTop - 1, bandTop + COUNT_BAND_ROWS + 1, (x, y) =>
        isExactCountInk(rd, x, y),
      ).filter((g) => g.bits.length >= 5);
      let decoded = decodeCountSlotGlyphs(glyphs);
      if (glyphs.length === 0 || !decoded.parsed) {
        const wideGlyphs = segmentGlyphs(
          rd,
          xr - 34,
          xr + 1,
          bandTop - 1,
          bandTop + COUNT_BAND_ROWS + 1,
          (x, y) => isWideCountInk(rd, x, y),
        ).filter((g) => g.bits.length >= 5);
        const wideDecoded = decodeCountSlotGlyphs(wideGlyphs);
        if (wideDecoded.parsed || (glyphs.length === 0 && wideGlyphs.length > 0)) {
          glyphs = wideGlyphs;
          decoded = wideDecoded;
        }
      }
      const sprite = cropSprite(rd, xr, spriteTop);
      if (glyphs.length === 0) {
        if (countSpritePixels(rd, xr, spriteTop, spriteTop + 22) >= 30) {
          items.push({
            index: items.length,
            row,
            col,
            count: null,
            countText: '',
            countRounded: false,
            sprite,
          });
          issues.push({
            code: `${panel}.count_missing`,
            severity: 'warn',
            panel,
            message: `Slot ${row + 1}.${col + 1} tem ícone mas o contador não foi lido.`,
          });
        }
        continue;
      }
      if (!decoded.parsed) {
        issues.push({
          code: `${panel}.count_unreadable`,
          severity: unreadableSeverity,
          panel,
          message: `Contador ilegível no slot ${row + 1}.${col + 1} ("${decoded.text}").`,
        });
      }
      items.push({
        index: items.length,
        row,
        col,
        count: decoded.parsed ? decoded.parsed.value : null,
        countText: decoded.text,
        countRounded: decoded.parsed?.rounded ?? false,
        sprite,
      });
    }
  }
  return { items, possiblyTruncated };
}

// ───────────────────────────── similaridade de sprites ─────────────────────────────

/** Linhas do sprite usadas na comparação (ignora a faixa onde ficam os dígitos do contador). */
export const SPRITE_COMPARE_ROWS = 22;

/** 0..1. Compara dois recortes 32×32 ignorando o fundo (textura) e a faixa do contador. */
export function spriteSimilarity(a: SpriteImage, b: SpriteImage): number {
  let inter = 0;
  let union = 0;
  for (let y = 0; y < SPRITE_COMPARE_ROWS; y++) {
    for (let x = 0; x < SPRITE_SIZE; x++) {
      const i = (y * SPRITE_SIZE + x) * 4;
      const pa = { r: a.data[i] as number, g: a.data[i + 1] as number, b: a.data[i + 2] as number };
      const pb = { r: b.data[i] as number, g: b.data[i + 1] as number, b: b.data[i + 2] as number };
      const ca = isIconPixel(pa);
      const cb = isIconPixel(pb);
      if (!ca && !cb) continue;
      union++;
      if (
        ca &&
        cb &&
        Math.abs(pa.r - pb.r) <= ICON_TOLERANCE &&
        Math.abs(pa.g - pb.g) <= ICON_TOLERANCE &&
        Math.abs(pa.b - pb.b) <= ICON_TOLERANCE
      ) {
        inter++;
      }
    }
  }
  return union === 0 ? 0 : inter / union;
}

// ───────────────────────────── leitura dos painéis ─────────────────────────────

function rowsFor(rd: Reader, p: PanelRef, issues: AnalyserIssue[], maxRows?: number): NumericRow[] {
  const allBands = numericRowBands(rd, p);
  const bands = maxRows === undefined ? allBands : allBands.slice(0, maxRows);
  const rows = bands.map((band) => readNumericRow(rd, p, band));
  for (const r of rows) {
    if (r.unreadable) {
      issues.push({
        code: 'read.unreadable_glyph',
        severity: 'error',
        panel: p.kind,
        message: `Não consegui ler um caractere do painel (${p.kind}): "${r.text}".`,
      });
    }
  }
  return rows;
}

function num(
  row: NumericRow | undefined,
  panel: AnalyserPanelKind,
  label: string,
  issues: AnalyserIssue[],
): ParsedValue | undefined {
  if (!row) {
    issues.push({ code: 'read.row_missing', severity: 'error', panel, message: `Linha "${label}" não encontrada.` });
    return undefined;
  }
  if (row.unreadable) return undefined;
  const parsed = parseAnalyserValueText(row.text);
  if (!parsed) {
    issues.push({
      code: 'read.bad_number',
      severity: 'error',
      panel,
      message: `Valor inválido em "${label}": "${row.text}".`,
    });
  }
  return parsed ?? undefined;
}

function readHunt(rd: Reader, p: PanelRef, issues: AnalyserIssue[]): NonNullable<AnalyserCapture['hunt']> {
  const rows = rowsFor(rd, p, issues, 8);
  const hunt: NonNullable<AnalyserCapture['hunt']> = { roundedFields: [] };
  const take = (i: number, key: keyof Omit<NonNullable<AnalyserCapture['hunt']>, 'roundedFields' | 'sessionMinutes'>) => {
    const v = num(rows[i], 'hunt', key, issues);
    if (v) {
      hunt[key] = v.value;
      if (v.rounded) hunt.roundedFields.push(key);
    }
  };
  const sessionRow = rows[0];
  if (sessionRow && !sessionRow.unreadable) {
    const minutes = parseSessionText(sessionRow.text);
    if (minutes === null) {
      issues.push({
        code: 'read.bad_number',
        severity: 'error',
        panel: 'hunt',
        message: `Sessão inválida: "${sessionRow.text}".`,
      });
    } else hunt.sessionMinutes = minutes;
  } else if (!sessionRow) {
    issues.push({ code: 'read.row_missing', severity: 'error', panel: 'hunt', message: 'Linha "Session" não encontrada.' });
  }
  take(1, 'rawXpGain');
  take(2, 'xpGain');
  take(3, 'rawXpPerHour');
  take(4, 'xpPerHour');
  take(5, 'loot');
  take(6, 'supplies');
  take(7, 'balance');
  return hunt;
}

function readImpact(rd: Reader, p: PanelRef, issues: AnalyserIssue[]): NonNullable<AnalyserCapture['impact']> {
  const rows = rowsFor(rd, p, issues);
  const parenIdx = rows.map((r, i) => (r.hasParen ? i : -1)).filter((i) => i >= 0);
  let before: NumericRow[];
  let typeRows: NumericRow[];
  let after: NumericRow[];
  if (parenIdx.length === 0) {
    before = rows.slice(0, 3);
    typeRows = [];
    after = rows.slice(3);
  } else {
    const first = parenIdx[0] as number;
    const last = parenIdx[parenIdx.length - 1] as number;
    before = rows.slice(0, first);
    typeRows = rows.slice(first, last + 1);
    after = rows.slice(last + 1);
  }
  const impact: NonNullable<AnalyserCapture['impact']> = { types: [] };
  const total = num(before[0], 'impact', 'Damage Total', issues);
  const maxDps = num(before[1], 'impact', 'Max-DPS', issues);
  const athDps = num(before[2], 'impact', 'All-Time High (damage)', issues);
  if (total) impact.damageTotal = total.value;
  if (maxDps) impact.maxDps = maxDps.value;
  if (athDps) impact.allTimeHighDps = athDps.value;
  const healTotal = num(after[0], 'impact', 'Healing Total', issues);
  const maxHps = num(after[1], 'impact', 'Max-HPS', issues);
  const athHps = num(after[2], 'impact', 'All-Time High (healing)', issues);
  if (healTotal) impact.healingTotal = healTotal.value;
  if (maxHps) impact.maxHps = maxHps.value;
  if (athHps) impact.allTimeHighHps = athHps.value;
  for (const row of typeRows) {
    const parsed = row.unreadable ? null : parseAnalyserValueText(row.text);
    if (!parsed || parsed.percent === undefined) {
      if (!row.unreadable) {
        issues.push({
          code: 'read.bad_number',
          severity: 'error',
          panel: 'impact',
          message: `Linha de tipo de dano inválida: "${row.text}".`,
        });
      }
      continue;
    }
    const icon = classifyDamageIcon(rd, p, row);
    if (!icon.element) {
      issues.push({
        code: 'impact.icon_unknown',
        severity: 'error',
        panel: 'impact',
        message: `Não identifiquei o ícone do tipo de dano com ${parsed.value.toLocaleString('en-US')}.`,
      });
    }
    impact.types.push({
      element: icon.element,
      iconScore: icon.score,
      value: parsed.value,
      percent: parsed.percent,
      text: row.text,
    });
  }
  return impact;
}

// ───────────────────────────── validações cruzadas ─────────────────────────────

export function validateAnalyserCapture(c: AnalyserCapture): AnalyserIssue[] {
  const out: AnalyserIssue[] = [];
  const impact = c.impact;
  if (impact && impact.damageTotal !== undefined && impact.types.length > 0) {
    const sum = impact.types.reduce((s, t) => s + t.value, 0);
    if (Math.abs(sum - impact.damageTotal) > 2) {
      out.push({
        code: 'impact.type_sum_mismatch',
        severity: 'error',
        panel: 'impact',
        message: `A soma dos tipos de dano (${sum}) difere do Total (${impact.damageTotal}).`,
      });
    }
    const pctSum = impact.types.reduce((s, t) => s + t.percent, 0);
    if (pctSum < 99.4 || pctSum > 100.6) {
      out.push({
        code: 'impact.percent_sum',
        severity: 'warn',
        panel: 'impact',
        message: `Os percentuais somam ${pctSum.toFixed(1)}% (esperado ≈ 100%).`,
      });
    }
    if (impact.damageTotal > 0) {
      for (const t of impact.types) {
        const expected = (t.value / impact.damageTotal) * 100;
        if (Math.abs(expected - t.percent) > 0.15) {
          out.push({
            code: 'impact.percent_mismatch',
            severity: 'warn',
            panel: 'impact',
            message: `Percentual ${t.percent}% não confere com ${t.value}/${impact.damageTotal}.`,
          });
        }
      }
    }
    const seen = new Set<string>();
    for (const t of impact.types) {
      if (!t.element) continue;
      if (seen.has(t.element)) {
        out.push({
          code: 'impact.duplicate_element',
          severity: 'error',
          panel: 'impact',
          message: `Tipo de dano repetido: ${t.element}.`,
        });
      }
      seen.add(t.element);
    }
  }

  const h = c.hunt;
  if (h) {
    if (h.loot !== undefined && h.supplies !== undefined && h.balance !== undefined && h.loot - h.supplies !== h.balance) {
      out.push({
        code: 'hunt.balance_mismatch',
        severity: 'error',
        panel: 'hunt',
        message: `Balance (${h.balance}) ≠ Loot − Supplies (${h.loot - h.supplies}).`,
      });
    }
    if (h.loot !== undefined && c.loot?.goldValue !== undefined && Math.abs(h.loot - c.loot.goldValue) > GOLD_TOLERANCE) {
      out.push({
        code: 'hunt.loot_mismatch',
        severity: 'error',
        panel: 'loot',
        message: `Loot do Hunt Analyser (${h.loot}) ≠ Gold Value do Loot Analyser (${c.loot.goldValue}).`,
      });
    }
    if (h.supplies !== undefined && c.supply?.goldValue !== undefined && Math.abs(h.supplies - c.supply.goldValue) > GOLD_TOLERANCE) {
      out.push({
        code: 'hunt.supplies_mismatch',
        severity: 'error',
        panel: 'supply',
        message: `Supplies do Hunt Analyser (${h.supplies}) ≠ Gold Value do Supply Analyser (${c.supply.goldValue}).`,
      });
    }
    const session = h.sessionMinutes;
    if (session !== undefined && session > 0) {
      const s = c.supply;
      if (s?.goldValue && s.perHour) {
        const implied = (s.goldValue / s.perHour) * 60;
        // O cliente arredonda Session para inteiro (ex.: 33.5 min → 00:34h) e usa base semelhante ao Loot/h.
        const minImplied = Math.min(session - 0.8, session * 0.85 - 0.5);
        if (implied < minImplied || implied > session + 1.3) {
          out.push({
            code: 'supply.rate_inconsistent',
            severity: 'warn',
            panel: 'supply',
            message: `Supply por hora implica ${implied.toFixed(1)} min, mas a sessão tem ${session} min.`,
          });
        }
      }
      const l = c.loot;
      if (l?.goldValue && l.perHour) {
        const implied = (l.goldValue / l.perHour) * 60;
        // O Loot/h do cliente usa uma base de tempo um pouco menor que a sessão.
        if (implied < session * 0.85 - 0.5 || implied > session + 1.3) {
          out.push({
            code: 'loot.rate_inconsistent',
            severity: 'warn',
            panel: 'loot',
            message: `Loot por hora implica ${implied.toFixed(1)} min, mas a sessão tem ${session} min.`,
          });
        }
      }
    }
  }
  if (c.supply?.possiblyTruncated) {
    out.push({
      code: 'supply.possibly_truncated',
      severity: 'warn',
      panel: 'supply',
      message: 'A lista de itens do Supply Analyser parece cortada (há mais itens abaixo). Role/expanda o painel e capture de novo.',
    });
  }
  return out;
}

// ───────────────────────────── conferência com o relatório importado ─────────────────────────────

export interface BaseReportTotals {
  supplies?: number;
  loot?: number;
  damage?: number;
  healing?: number;
}

function differs(a: number, b: number): boolean {
  return Math.abs(a - b) > Math.max(GOLD_TOLERANCE, 0.01 * Math.max(Math.abs(a), Math.abs(b)));
}

/**
 * Compara o print com os totais do relatório (.json/.txt) já importado. Só avisa: o print pode ter sido
 * tirado em outro instante da mesma hunt. Divergência grande sugere print de outra sessão.
 */
export function crossCheckWithReport(c: AnalyserCapture, base: BaseReportTotals): AnalyserIssue[] {
  const out: AnalyserIssue[] = [];
  const check = (
    code: string,
    panel: AnalyserPanelKind,
    printed: number | undefined,
    reported: number | undefined,
    label: string,
  ) => {
    if (printed === undefined || reported === undefined || reported <= 0) return;
    if (differs(printed, reported)) {
      out.push({
        code,
        severity: 'warn',
        panel,
        message: `${label} do print (${printed}) difere do relatório importado (${reported}): o print pode ser de outro momento ou de outra hunt.`,
      });
    }
  };
  check('report.supplies_differs', 'supply', c.supply?.goldValue, base.supplies, 'Supplies');
  check('report.loot_differs', 'loot', c.loot?.goldValue, base.loot, 'Loot');
  check('report.damage_differs', 'impact', c.impact?.damageTotal, base.damage, 'Dano total');
  check('report.healing_differs', 'impact', c.impact?.healingTotal, base.healing, 'Cura total');
  return out;
}

// ───────────────────────────── API principal ─────────────────────────────

/** Lê os painéis encontrados no print e devolve dados + issues (leitura e validação). */
export function readAnalyserCapture(img: PixelImage): AnalyserCapture {
  const rd = makeReader(img);
  const issues: AnalyserIssue[] = [];
  const panels = locatePanels(rd);
  const found: Record<AnalyserPanelKind, boolean> = {
    hunt: false,
    loot: false,
    supply: false,
    impact: false,
    input: false,
  };
  const capture: AnalyserCapture = {
    imageSize: { width: rd.width, height: rd.height },
    panelsFound: found,
    issues,
    ok: true,
  };
  for (const kind of TITLE_KINDS) {
    const p = panels.find((x) => x.kind === kind);
    if (!p) continue;
    found[kind] = true;
    if (kind === 'hunt') capture.hunt = readHunt(rd, p, issues);
    else if (kind === 'impact') capture.impact = readImpact(rd, p, issues);
    else if (kind === 'supply') {
      const rows = rowsFor(rd, p, issues, 2);
      const gold = num(rows[0], 'supply', 'Gold Value', issues);
      const perHour = num(rows[1], 'supply', 'Per Hour', issues);
      const grid = readItemGrid(rd, p, issues);
      capture.supply = {
        ...(gold ? { goldValue: gold.value } : {}),
        ...(perHour ? { perHour: perHour.value } : {}),
        items: grid.items,
        possiblyTruncated: grid.possiblyTruncated,
      };
    } else if (kind === 'loot') {
      const rows = rowsFor(rd, p, issues, 2);
      const gold = num(rows[0], 'loot', 'Gold Value', issues);
      const perHour = num(rows[1], 'loot', 'Per Hour', issues);
      const grid = readItemGrid(rd, p, issues);
      capture.loot = {
        ...(gold ? { goldValue: gold.value } : {}),
        ...(perHour ? { perHour: perHour.value } : {}),
        items: grid.items,
        possiblyTruncated: grid.possiblyTruncated,
      };
    } else if (kind === 'input') {
      const rows = rowsFor(rd, p, issues, 2);
      const total = num(rows[0], 'input', 'Received Damage Total', issues);
      const maxDps = num(rows[1], 'input', 'Received Max-DPS', issues);
      capture.input = {
        ...(total ? { receivedTotal: total.value } : {}),
        ...(maxDps ? { maxDps: maxDps.value } : {}),
      };
    }
  }
  if (!Object.values(found).some(Boolean)) {
    issues.push({
      code: 'panels.none_found',
      severity: 'error',
      message:
        'Não encontrei nenhum painel Analyser. Abra Supply, Impact e/ou Loot Analyser e use a captura nativa do jogo (PNG, sem editar).',
    });
  }
  issues.push(...validateAnalyserCapture(capture));
  capture.ok = !issues.some((i) => i.severity === 'error');
  return capture;
}

// ───────────────────────────── painel Skills ─────────────────────────────

const SKILL_LABEL_KEYS = Object.keys(SKILL_LABEL_TEMPLATES) as SkillLabelKey[];

const COMPILED_SKILL_LABELS = SKILL_LABEL_KEYS.map((key) => {
  const tpl = SKILL_LABEL_TEMPLATES[key];
  const h = tpl.length;
  const w = tpl[0]?.length ?? 0;
  let ones = 0;
  for (const row of tpl) {
    for (let i = 0; i < row.length; i++) if (row[i] === '#') ones++;
  }
  return { key, tpl, w, h, ones };
});

function matchSkillLabelInBand(
  rd: Reader,
  left: number,
  band: { a: number; b: number },
): { key: SkillLabelKey; x0: number; x1: number; diff: number } | null {
  const xScanEnd = Math.min(rd.width, left + 128);
  let xStart = -1;
  for (let x = Math.max(0, left + 8); x < xScanEnd && xStart < 0; x++) {
    for (let y = band.a; y < band.b; y++) {
      if (isInk(rd, x, y)) {
        xStart = x;
        break;
      }
    }
  }
  if (xStart < 0 || xStart > left + 26) return null;

  const bandH = band.b - band.a;
  let best: { key: SkillLabelKey; x0: number; x1: number; diff: number } | null = null;
  for (const lbl of COMPILED_SKILL_LABELS) {
    if (lbl.h > bandH + 2 || bandH - lbl.h > 4) continue;
    if (xStart + lbl.w > rd.width) continue;
    const maxDy = Math.max(1, Math.min(3, bandH - lbl.h + 1));
    for (let dy = -1; dy <= maxDy; dy++) {
      const y0 = band.a + dy;
      if (y0 < 0 || y0 + lbl.h > rd.height) continue;
      // Verifica rapidamente a borda esquerda/topo antes de varrer a caixa inteira.
      let diff = 0;
      const maxDiff = Math.min(6, Math.max(2, Math.floor(lbl.ones * 0.05)));
      for (let ty = 0; ty < lbl.h && diff <= maxDiff; ty++) {
        const row = lbl.tpl[ty] as string;
        for (let tx = 0; tx < lbl.w; tx++) {
          const on = isInk(rd, xStart + tx, y0 + ty);
          if (on !== (row[tx] === '#')) diff++;
        }
      }
      if (diff <= maxDiff && (!best || diff < best.diff || (diff === best.diff && lbl.w > best.x1 - best.x0))) {
        best = { key: lbl.key, x0: xStart, x1: xStart + lbl.w, diff };
      }
    }
  }
  return best;
}

function readSkillRowValue(
  rd: Reader,
  panelLeft: number,
  panelRight: number,
  labelEndX: number,
  band: { a: number; b: number },
): { text: string; unreadable: boolean } {
  const xStart = labelEndX + 5;
  const xEnd = panelRight - CONTENT_RIGHT_INSET;
  if (xStart >= xEnd) return { text: '', unreadable: true };

  const glyphs = segmentGlyphs(rd, xStart, xEnd, band.a, band.b, (x, y) => isInk(rd, x, y));
  if (glyphs.length === 0) return { text: '', unreadable: true };

  // Agrupa por lacunas horizontais (>= 5 px) para descartar ícones pequenos à direita do valor (ex.: Attack Value, Store Boost).
  const groups: RawGlyph[][] = [[glyphs[0] as RawGlyph]];
  for (let i = 1; i < glyphs.length; i++) {
    const prev = glyphs[i - 1] as RawGlyph;
    const cur = glyphs[i] as RawGlyph;
    if (cur.x0 - prev.x1 >= 5) groups.push([cur]);
    else (groups[groups.length - 1] as RawGlyph[]).push(cur);
  }

  if (groups.length >= 2) {
    const lastGroup = groups[groups.length - 1] as RawGlyph[];
    const firstX = (lastGroup[0] as RawGlyph).x0;
    const hasUnknown = lastGroup.some((g) => decodeGlyph(g.bits) === null);
    if (firstX >= panelLeft + 141 && hasUnknown) {
      groups.pop();
    }
  }

  const valueGlyphs = groups[groups.length - 1] ?? [];
  if (valueGlyphs.length === 0) return { text: '', unreadable: true };

  let text = '';
  let unreadable = false;
  for (const g of valueGlyphs) {
    const ch = decodeGlyph(g.bits);
    if (ch === null) {
      unreadable = true;
      text += '?';
    } else {
      text += ch;
    }
  }
  return { text, unreadable };
}

function parseSkillInteger(text: string): number | null {
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)$/.exec(text.trim());
  if (!m) return null;
  const n = Number((m[1] as string).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function parseSkillPercent(text: string): number | null {
  const m = /^[+-]?(\d+(?:,\d{3})*(?:\.\d+)?)%$/.exec(text.trim());
  if (!m) return null;
  const n = Number((m[1] as string).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function parseSkillClock(text: string): string | null {
  const m = /^(\d{1,3}:\d{2})$/.exec(text.trim());
  return m ? (m[1] as string) : null;
}

/**
 * Localiza e lê o container "Skills" em qualquer coluna/posição do print nativo,
 * identificando cada linha pelo rótulo (suporta scroll parcial e valores coloridos).
 */
export function readSkillsCapture(img: PixelImage): SkillsCapture {
  const rd = makeReader(img);
  const issues: AnalyserIssue[] = [];
  const foundPanels = scanTitlePanels(rd, COMPILED_SKILLS_TITLE);
  const openPanel = foundPanels.find((p) => !p.collapsed && p.bottom - p.top > 6);
  const capture: SkillsCapture = {
    imageSize: { width: rd.width, height: rd.height },
    found: Boolean(openPanel),
    fieldsRead: [],
    issues,
    ok: false,
  };

  if (!openPanel) {
    const collapsed = foundPanels.some((p) => p.collapsed);
    issues.push({
      code: collapsed ? 'skills.collapsed' : 'skills.none_found',
      severity: 'error',
      message: collapsed
        ? 'O painel Skills foi encontrado recolhido (+). Expanda-o no jogo e capture novamente.'
        : 'Não encontrei o painel Skills no print. Deixe-o aberto e use uma captura nativa do jogo (PNG sem redimensionar).',
    });
    return capture;
  }

  const bottom = Math.min(openPanel.bottom, rd.height);
  const bands: Array<{ a: number; b: number }> = [];
  let cur: { a: number; b: number } | null = null;
  for (let y = openPanel.top; y < bottom; y++) {
    let any = false;
    for (let x = openPanel.left + 8; x < openPanel.e - CONTENT_RIGHT_INSET; x++) {
      if (isInk(rd, x, y)) {
        any = true;
        break;
      }
    }
    if (any) {
      if (!cur) cur = { a: y, b: y + 1 };
      else cur.b = y + 1;
    } else if (cur) {
      bands.push(cur);
      cur = null;
    }
  }
  if (cur) bands.push(cur);

  let inCriticalHitSection = false;

  for (const band of bands) {
    if (band.b - band.a < 5) continue;
    const match = matchSkillLabelInBand(rd, openPanel.left, band);
    if (!match) continue;

    if (match.key === 'criticalHitHeader') {
      inCriticalHitSection = true;
      continue;
    }

    const isIndented = match.x0 >= openPanel.left + 15;
    if (!isIndented) {
      inCriticalHitSection = false;
    }

    const raw = readSkillRowValue(rd, openPanel.left, openPanel.e, match.x1, band);
    if (!raw.text || raw.unreadable) {
      issues.push({
        code: 'skills.value_unreadable',
        severity: 'warn',
        message: `Não foi possível ler o valor de "${match.key}" ("${raw.text || 'vazio'}").`,
      });
      continue;
    }

    const recordInt = (field: keyof SkillsCapture, label: string) => {
      const n = parseSkillInteger(raw.text);
      if (n === null) {
        issues.push({
          code: 'skills.value_unreadable',
          severity: 'warn',
          message: `Valor inválido em "${label}" ("${raw.text}").`,
        });
        return;
      }
      (capture[field] as number | undefined) = n;
      capture.fieldsRead.push(field);
    };

    const recordPct = (field: keyof SkillsCapture, label: string) => {
      const n = parseSkillPercent(raw.text);
      if (n === null) {
        issues.push({
          code: 'skills.value_unreadable',
          severity: 'warn',
          message: `Percentual inválido em "${label}" ("${raw.text}").`,
        });
        return;
      }
      (capture[field] as number | undefined) = n;
      capture.fieldsRead.push(field);
    };

    const recordClock = (field: keyof SkillsCapture, label: string) => {
      const t = parseSkillClock(raw.text);
      if (!t) {
        issues.push({
          code: 'skills.value_unreadable',
          severity: 'warn',
          message: `Tempo inválido em "${label}" ("${raw.text}").`,
        });
        return;
      }
      (capture[field] as string | undefined) = t;
      capture.fieldsRead.push(field);
    };

    switch (match.key) {
      case 'level':
        recordInt('level', 'Level');
        break;
      case 'experience':
        recordInt('experience', 'Experience');
        break;
      case 'xpGainRate':
        recordPct('xpGainRatePct', 'XP Gain Rate');
        break;
      case 'storeBoost':
        recordClock('storeBoostText', 'Store Boost');
        break;
      case 'hitPoints':
        recordInt('hitPoints', 'Hit Points');
        break;
      case 'mana':
        recordInt('mana', 'Mana');
        break;
      case 'soulPoints':
        recordInt('soulPoints', 'Soul Points');
        break;
      case 'capacity':
        recordInt('capacity', 'Capacity');
        break;
      case 'speed':
        recordInt('speed', 'Speed');
        break;
      case 'food':
        recordClock('foodText', 'Food');
        break;
      case 'stamina':
        recordClock('staminaText', 'Stamina');
        break;
      case 'offlineTraining':
        recordClock('offlineTrainingText', 'Offline Training');
        break;
      case 'magic':
        recordInt('magic', 'Magic');
        break;
      case 'fist':
        recordInt('fist', 'Fist');
        break;
      case 'club':
        recordInt('club', 'Club');
        break;
      case 'sword':
        recordInt('sword', 'Sword');
        break;
      case 'axe':
        recordInt('axe', 'Axe');
        break;
      case 'distance':
        recordInt('distance', 'Distance');
        break;
      case 'shielding':
        recordInt('shielding', 'Shielding');
        break;
      case 'fishing':
        recordInt('fishing', 'Fishing');
        break;
      case 'damageHealing':
        recordInt('damageHealingBonus', 'Damage/Healing');
        break;
      case 'attackValue':
        recordInt('attackValue', 'Attack Value');
        break;
      case 'critChance':
        if (inCriticalHitSection) recordPct('critChancePct', 'Critical Hit Chance');
        break;
      case 'critExtraDamage':
        recordPct('critExtraDmgPct', 'Critical Hit Extra Damage');
        break;
      case 'defenceValue':
        recordInt('defenceValue', 'Defence Value');
        break;
      case 'armorValue':
        recordInt('armorValue', 'Armor Value');
        break;
      case 'mantraValue':
        recordInt('mantraValue', 'Mantra Value');
        break;
      case 'mitigation':
        recordPct('mitigationPct', 'Mitigation');
        break;
    }
  }

  const ekCandidates: Array<{ skill: EkMeleeSkillKind; value: number }> = [];
  if (capture.sword !== undefined) ekCandidates.push({ skill: 'sword', value: capture.sword });
  if (capture.axe !== undefined) ekCandidates.push({ skill: 'axe', value: capture.axe });
  if (capture.club !== undefined) ekCandidates.push({ skill: 'club', value: capture.club });
  if (ekCandidates.length > 0) {
    ekCandidates.sort((a, b) => b.value - a.value);
    capture.bestEkMeleeSkill = ekCandidates[0];
  }

  if (capture.fieldsRead.length === 0) {
    issues.push({
      code: 'skills.no_readable_rows',
      severity: 'error',
      message: 'O painel Skills foi localizado, mas nenhuma linha visível pôde ser lida.',
    });
  }

  capture.ok = !issues.some((i) => i.severity === 'error');
  return capture;
}

export interface SkillsCombatApplyResult {
  next: CharacterCombatStats;
  appliedFields: Array<'level' | 'magicLevel' | 'meleeSkill' | 'distanceSkill' | 'critChancePct' | 'critExtraDmgPct'>;
  ekMeleeSource?: EkMeleeSkillKind;
}

/**
 * Aplica com segurança os valores lidos do painel Skills sobre `CharacterCombatStats`.
 * - EK usa o maior entre Sword / Axe / Club para `meleeSkill`.
 * - EM usa `fist` para `meleeSkill`.
 * - Nunca sobrescreve `weaponAttack` com `attackValue` nem `monsterMitigationPct` com `mitigationPct`.
 */
export function applySkillsToCombatStats(
  skills: SkillsCapture,
  current: CharacterCombatStats,
): SkillsCombatApplyResult {
  const next: CharacterCombatStats = { ...current };
  const appliedFields: SkillsCombatApplyResult['appliedFields'] = [];
  let ekMeleeSource: EkMeleeSkillKind | undefined;

  if (skills.level !== undefined) {
    next.level = Math.max(1, Math.round(skills.level));
    appliedFields.push('level');
  }
  if (skills.magic !== undefined) {
    next.magicLevel = Math.max(0, Math.round(skills.magic));
    appliedFields.push('magicLevel');
  }
  if (current.vocation === 'em') {
    if (skills.fist !== undefined) {
      next.meleeSkill = Math.max(10, Math.round(skills.fist));
      appliedFields.push('meleeSkill');
    }
  } else if (current.vocation === 'ek') {
    if (skills.bestEkMeleeSkill) {
      next.meleeSkill = Math.max(10, Math.round(skills.bestEkMeleeSkill.value));
      ekMeleeSource = skills.bestEkMeleeSkill.skill;
      appliedFields.push('meleeSkill');
    }
  } else if (skills.bestEkMeleeSkill) {
    next.meleeSkill = Math.max(10, Math.round(skills.bestEkMeleeSkill.value));
  }
  if (skills.distance !== undefined) {
    next.distanceSkill = Math.max(10, Math.round(skills.distance));
    if (current.vocation === 'rp') {
      appliedFields.push('distanceSkill');
    }
  }
  if (skills.critChancePct !== undefined) {
    next.critChancePct = Math.min(100, Math.max(0, skills.critChancePct));
    appliedFields.push('critChancePct');
  }
  if (skills.critExtraDmgPct !== undefined) {
    next.critExtraDmgPct = Math.max(0, skills.critExtraDmgPct);
    appliedFields.push('critExtraDmgPct');
  }

  return { next, appliedFields, ekMeleeSource };
}

// ───────────────────────────── integração com o relatório ─────────────────────────────

/** Mantido por compatibilidade: os campos do print agora fazem parte de `AnalyserExtraData`. */
export type AnalyserImageExtra = AnalyserExtraData;

/**
 * Converte a captura em `analyserExtra` (sourceMode "ocr").
 * `itemNames[i]` é o nome confirmado para `supply.items[i]`; sem nome o item fica de fora
 * (o Gold Value total do Supply continua valendo para o custo real).
 */
export function buildAnalyserExtra(capture: AnalyserCapture, itemNames: Array<string | undefined> = []): AnalyserImageExtra {
  const extra: AnalyserImageExtra = { suppliesUsed: [], damageByElement: {}, sourceMode: 'ocr' };
  const s = capture.supply;
  if (s) {
    if (s.goldValue !== undefined) extra.goldValue = s.goldValue;
    if (s.perHour !== undefined) extra.perHour = s.perHour;
    for (const item of s.items) {
      const name = itemNames[item.index]?.trim();
      if (name && item.count !== null) extra.suppliesUsed.push({ name, count: item.count });
    }
  }
  const i = capture.impact;
  if (i) {
    if (i.damageTotal !== undefined) extra.damageTotal = i.damageTotal;
    if (i.maxDps !== undefined) extra.maxDps = i.maxDps;
    if (i.allTimeHighDps !== undefined) extra.allTimeHighDamage = i.allTimeHighDps;
    if (i.healingTotal !== undefined) extra.healingTotal = i.healingTotal;
    if (i.maxHps !== undefined) extra.maxHps = i.maxHps;
    if (i.allTimeHighHps !== undefined) extra.allTimeHighHealing = i.allTimeHighHps;
    for (const t of i.types) if (t.element) extra.damageByElement[t.element] = t.value;
  }
  if (capture.loot?.goldValue !== undefined) extra.lootGoldValue = capture.loot.goldValue;
  if (capture.loot?.perHour !== undefined) extra.lootPerHour = capture.loot.perHour;
  if (capture.input?.receivedTotal !== undefined) extra.damageReceivedTotal = capture.input.receivedTotal;
  if (capture.input?.maxDps !== undefined) extra.maxDamageReceivedDps = capture.input.maxDps;
  return extra;
}

// ───────────────────────────── arquivo: nome e assinatura do PNG ─────────────────────────────

export interface NativeCaptureName {
  characterName: string;
  level: number;
  /** Hora local do computador no momento da captura (sem fuso), "YYYY-MM-DDTHH:mm:ss". */
  capturedAtLocal: string;
}

/** "Osordep_Pala_189_2026-12-14_18-03-40.png" → { Osordep Pala, 189, 2026-12-14T18:03:40 }. Apenas uma dica. */
export function parseNativeCaptureFilename(fileName: string): NativeCaptureName | null {
  const base = fileName.split(/[\\/]/).pop() ?? fileName;
  const m = /^(.+)_(\d{1,4})_(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})\.png$/i.exec(base);
  if (!m) return null;
  return {
    characterName: (m[1] as string).replace(/_/g, ' '),
    level: Number(m[2]),
    capturedAtLocal: `${m[3]}-${m[4]}-${m[5]}T${m[6]}:${m[7]}:${m[8]}`,
  };
}

export interface PngFingerprintResult {
  /** true quando a estrutura do arquivo bate com a de uma captura nativa (sinal FRACO, falsificável). */
  looksNative: boolean;
  reasons: string[];
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Assinatura estrutural observada nas capturas nativas: RGBA 8 bits e apenas
 * IHDR → PLTE (8 tons de cinza) → IDAT… → IEND, sem chunks auxiliares.
 * Só faz sentido para arquivos enviados/arrastados (imagem colada é recodificada pelo navegador).
 */
export function inspectPngFingerprint(bytes: Uint8Array): PngFingerprintResult {
  const reasons: string[] = [];
  if (bytes.length < 8 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) {
    return { looksNative: false, reasons: ['não é PNG'] };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sequence: string[] = [];
  let pos = 8;
  let ihdrOk = false;
  let plteOk = false;
  while (pos + 8 <= bytes.length) {
    const len = view.getUint32(pos);
    const type = String.fromCharCode(
      bytes[pos + 4] as number,
      bytes[pos + 5] as number,
      bytes[pos + 6] as number,
      bytes[pos + 7] as number,
    );
    if (sequence[sequence.length - 1] !== type) sequence.push(type);
    const dataStart = pos + 8;
    if (type === 'IHDR' && len === 13 && dataStart + 13 <= bytes.length) {
      ihdrOk = bytes[dataStart + 8] === 8 && bytes[dataStart + 9] === 6;
    }
    if (type === 'PLTE' && len >= 24 && len <= 768 && len % 3 === 0 && dataStart + len <= bytes.length) {
      const entryCount = len / 3;
      plteOk = true;
      for (let i = 0; i < entryCount; i++) {
        for (let k = 0; k < 3; k++) {
          if (bytes[dataStart + i * 3 + k] !== i) {
            plteOk = false;
            break;
          }
        }
        if (!plteOk) break;
      }
    }
    pos = dataStart + len + 4;
    if (type === 'IEND') break;
  }
  if (sequence.join(',') !== 'IHDR,PLTE,IDAT,IEND') reasons.push(`chunks inesperados: ${sequence.join(',')}`);
  if (!ihdrOk) reasons.push('formato de pixel diferente de RGBA 8 bits');
  if (!plteOk) reasons.push('paleta diferente da captura nativa');
  return { looksNative: reasons.length === 0, reasons };
}
