import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { readAnalyserCapture } from '@/lib/analyserImage';
import {
  learnSupplyIcon,
  loadSupplyDictionary,
  matchSupplyIcon,
  saveSupplyDictionary,
  SUPPLY_DICTIONARY_KEY,
} from '@/lib/supplyIconDictionary';

function items(name: string) {
  const png = PNG.sync.read(readFileSync(path.join(__dirname, '..', 'fixtures', 'analyser', name)));
  const c = readAnalyserCapture({ width: png.width, height: png.height, data: png.data });
  return c.supply!.items.map((i) => i.sprite);
}

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe('supplyIconDictionary', () => {
  // Print 188: [flechas, carne, poção roxa, cogumelo]; print 168: [flechas, poção roxa, carne, cogumelo]
  const learned = () => {
    const s = items('osordep-188-left.png');
    let d = learnSupplyIcon([], s[0]!, 'Royal Spear');
    d = learnSupplyIcon(d, s[1]!, 'Ham');
    d = learnSupplyIcon(d, s[2]!, 'Great Mana Potion');
    d = learnSupplyIcon(d, s[3]!, 'Brown Mushroom');
    return d;
  };

  it('reconhece sozinho o mesmo item em outro print (e em outro personagem)', () => {
    const d = learned();
    const s168 = items('osordep-168-left.png');
    expect(matchSupplyIcon(d, s168[0]!).name).toBe('Royal Spear');
    expect(matchSupplyIcon(d, s168[1]!).name).toBe('Great Mana Potion');
    expect(matchSupplyIcon(d, s168[2]!).name).toBe('Ham');
    expect(matchSupplyIcon(d, s168[3]!).name).toBe('Brown Mushroom');
    // o Sorcerano tem o mesmo ícone de "Ham" como primeiro item
    expect(matchSupplyIcon(d, items('sorcerano-17-32-left.png')[0]!).name).toBe('Ham');
  });

  it('não chuta itens desconhecidos', () => {
    const d = learned();
    const sorc = items('sorcerano-17-32-left.png');
    for (const idx of [1, 2, 3, 4]) {
      const m = matchSupplyIcon(d, sorc[idx]!);
      expect(m.name).toBeNull();
    }
    expect(matchSupplyIcon([], sorc[0]!)).toEqual({ name: null, score: 0, suggestions: [] });
  });

  it('não duplica o mesmo ícone: renomeia a entrada existente', () => {
    let d = learned();
    const s = items('osordep-168-left.png');
    d = learnSupplyIcon(d, s[2]!, 'Cooked Ham');
    expect(d).toHaveLength(4);
    expect(matchSupplyIcon(d, s[2]!).name).toBe('Cooked Ham');
    expect(learnSupplyIcon(d, s[2]!, '   ')).toBe(d);
  });

  it('empate entre dois nomes para o mesmo ícone vira sugestão, não decisão', () => {
    const s = items('osordep-188-left.png');
    const rgbOf = learned()[1]!.rgb;
    const d = [
      { name: 'Ham', rgb: rgbOf },
      { name: 'Meat', rgb: rgbOf },
    ];
    const m = matchSupplyIcon(d, s[1]!);
    expect(m.name).toBeNull();
    expect(m.suggestions.map((x) => x.name).sort()).toEqual(['Ham', 'Meat']);
  });

  it('persiste no storage e ignora dados corrompidos', () => {
    const storage = memoryStorage();
    expect(loadSupplyDictionary(storage)).toEqual([]);
    const d = learned();
    expect(saveSupplyDictionary(d, storage)).toBe(true);
    expect(loadSupplyDictionary(storage)).toEqual(d);
    storage.setItem(SUPPLY_DICTIONARY_KEY, '{"not":"a list"}');
    expect(loadSupplyDictionary(storage)).toEqual([]);
    storage.setItem(SUPPLY_DICTIONARY_KEY, JSON.stringify([{ name: 'X', rgb: 'bad' }, { name: '', rgb: d[0]!.rgb }, d[0]]));
    expect(loadSupplyDictionary(storage)).toEqual([d[0]]);
    expect(loadSupplyDictionary(null)).toEqual([]);
    expect(saveSupplyDictionary(d, null)).toBe(false);
  });
});
