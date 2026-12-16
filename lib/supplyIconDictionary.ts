/**
 * Dicionário local "ícone → nome do item" do Supply Analyser (ADR-11).
 *
 * O print traz só o ícone e a quantidade; o nome vem do próprio usuário, uma única vez por item.
 * Fica no `localStorage` do dispositivo (nunca no Firestore). Nenhum sprite do jogo é embutido no
 * app: só guardamos o recorte que o usuário mesmo capturou.
 */
import {
  SPRITE_COMPARE_ROWS,
  SPRITE_SIZE,
  spriteSimilarity,
  type SpriteImage,
} from '@/lib/analyserImage';

export const SUPPLY_DICTIONARY_KEY = 'thl-supply-icon-dict-v1';
const MAX_ENTRIES = 300;
const MAX_NAME = 60;
/** Similaridade mínima para reconhecer sozinho (o mesmo item em prints diferentes dá ~1,00; itens diferentes ≤ 0,4). */
export const AUTO_MATCH_MIN = 0.9;
/** Se outro nome ficar a menos que isto do melhor, não decide sozinho: vira sugestão. */
export const AUTO_MATCH_MARGIN = 0.1;
const SUGGESTION_MIN = 0.5;
const DEDUPE_MIN = 0.95;

export interface SupplyIconEntry {
  name: string;
  /** RGB (base64) das primeiras SPRITE_COMPARE_ROWS linhas do sprite 32×32. */
  rgb: string;
}

export interface SupplyIconSuggestion {
  name: string;
  score: number;
}

export interface SupplyIconMatch {
  /** Preenchido só quando o reconhecimento é inequívoco. */
  name: string | null;
  score: number;
  suggestions: SupplyIconSuggestion[];
}

const RGB_BYTES = SPRITE_SIZE * SPRITE_COMPARE_ROWS * 3;

export function spriteToEntryRgb(sprite: SpriteImage): string {
  let bin = '';
  for (let y = 0; y < SPRITE_COMPARE_ROWS; y++) {
    for (let x = 0; x < SPRITE_SIZE; x++) {
      const i = (y * SPRITE_SIZE + x) * 4;
      bin += String.fromCharCode(sprite.data[i] as number, sprite.data[i + 1] as number, sprite.data[i + 2] as number);
    }
  }
  return btoa(bin);
}

export function entryToSprite(entry: SupplyIconEntry): SpriteImage | null {
  let bin: string;
  try {
    bin = atob(entry.rgb);
  } catch {
    return null;
  }
  if (bin.length !== RGB_BYTES) return null;
  const data = new Uint8ClampedArray(SPRITE_SIZE * SPRITE_SIZE * 4);
  // Linhas abaixo da faixa comparada ficam cinza (textura) e são ignoradas na comparação.
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = 70;
    data[i + 3] = 255;
  }
  for (let p = 0; p < SPRITE_SIZE * SPRITE_COMPARE_ROWS; p++) {
    data[p * 4] = bin.charCodeAt(p * 3);
    data[p * 4 + 1] = bin.charCodeAt(p * 3 + 1);
    data[p * 4 + 2] = bin.charCodeAt(p * 3 + 2);
  }
  return { width: SPRITE_SIZE, height: SPRITE_SIZE, data };
}

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function cleanEntries(raw: unknown): SupplyIconEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: SupplyIconEntry[] = [];
  for (const e of raw.slice(0, MAX_ENTRIES)) {
    if (!e || typeof e !== 'object') continue;
    const name = typeof (e as SupplyIconEntry).name === 'string' ? (e as SupplyIconEntry).name.trim().slice(0, MAX_NAME) : '';
    const rgb = typeof (e as SupplyIconEntry).rgb === 'string' ? (e as SupplyIconEntry).rgb : '';
    if (name && entryToSprite({ name, rgb })) out.push({ name, rgb });
  }
  return out;
}

export function loadSupplyDictionary(storage: Storage | null = safeStorage()): SupplyIconEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(SUPPLY_DICTIONARY_KEY);
    return raw ? cleanEntries(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveSupplyDictionary(entries: SupplyIconEntry[], storage: Storage | null = safeStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SUPPLY_DICTIONARY_KEY, JSON.stringify(cleanEntries(entries)));
    return true;
  } catch {
    return false;
  }
}

/** Reconhece um sprite. Só devolve `name` quando o melhor candidato é claro e não há empate de nomes. */
export function matchSupplyIcon(entries: SupplyIconEntry[], sprite: SpriteImage): SupplyIconMatch {
  const best = new Map<string, number>();
  for (const e of entries) {
    const ref = entryToSprite(e);
    if (!ref) continue;
    const score = spriteSimilarity(sprite, ref);
    if (score > (best.get(e.name) ?? -1)) best.set(e.name, score);
  }
  const ranked = [...best.entries()].map(([name, score]) => ({ name, score })).sort((a, b) => b.score - a.score);
  const top = ranked[0];
  const suggestions = ranked.filter((r) => r.score >= SUGGESTION_MIN).slice(0, 3);
  if (!top) return { name: null, score: 0, suggestions };
  const second = ranked[1];
  const clear = top.score >= AUTO_MATCH_MIN && (!second || top.score - second.score >= AUTO_MATCH_MARGIN);
  return { name: clear ? top.name : null, score: top.score, suggestions };
}

/** Aprende (ou renomeia) um ícone. Puro: devolve a nova lista. */
export function learnSupplyIcon(entries: SupplyIconEntry[], sprite: SpriteImage, rawName: string): SupplyIconEntry[] {
  const name = rawName.trim().slice(0, MAX_NAME);
  if (!name) return entries;
  const rgb = spriteToEntryRgb(sprite);
  const dupIdx = entries.findIndex((e) => {
    const ref = entryToSprite(e);
    return ref ? spriteSimilarity(sprite, ref) >= DEDUPE_MIN : false;
  });
  if (dupIdx >= 0) return entries.map((e, i) => (i === dupIdx ? { name, rgb: e.rgb } : e));
  return [...entries, { name, rgb }].slice(-MAX_ENTRIES);
}
