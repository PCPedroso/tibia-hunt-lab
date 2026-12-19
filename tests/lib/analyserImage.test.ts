import { readFileSync } from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import {
  applySkillsToCombatStats,
  atlasMinimumSeparation,
  buildAnalyserExtra,
  crossCheckWithReport,
  inspectPngFingerprint,
  parseAnalyserValueText,
  parseNativeCaptureFilename,
  parseSessionText,
  readAnalyserCapture,
  readSkillsCapture,
  spriteSimilarity,
  validateAnalyserCapture,
  type AnalyserCapture,
  type PixelImage,
} from '@/lib/analyserImage';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';

/**
 * Fixtures: capturas nativas reais (PNG sem edição). As "-left" são recortes sem perda da coluna
 * esquerda (onde ficam os painéis) para manter o repositório leve; "sorcerano-17-36-full" é a
 * largura inteira (sem a área de chat) para exercitar a busca de títulos na imagem toda.
 */
function loadFixture(name: string): PixelImage & { data: Buffer } {
  const png = PNG.sync.read(readFileSync(path.join(__dirname, '..', 'fixtures', 'analyser', name)));
  return { width: png.width, height: png.height, data: png.data };
}

const read = (name: string) => readAnalyserCapture(loadFixture(name));
const counts = (c: AnalyserCapture) => c.supply?.items.map((i) => i.count);
const typeRows = (c: AnalyserCapture) => c.impact?.types.map((t) => [t.element, t.value, t.percent]);

describe('readAnalyserCapture — capturas reais', () => {
  it('Osordep 188 (Paladin): lê Hunt, Supply, Impact e Loot, incluindo valores com "k"', () => {
    const c = read('osordep-188-left.png');
    expect(c.issues).toEqual([]);
    expect(c.ok).toBe(true);
    expect(c.panelsFound).toEqual({ hunt: true, loot: true, supply: true, impact: true, input: false });
    expect(c.hunt).toEqual({
      sessionMinutes: 11,
      rawXpGain: 164_360,
      xpGain: 3_698_000,
      rawXpPerHour: 886_839,
      xpPerHour: 19_954_000,
      loot: 72_450,
      supplies: 41_774,
      balance: 30_676,
      roundedFields: ['xpGain', 'xpPerHour'],
    });
    expect(c.supply?.goldValue).toBe(41_774);
    expect(c.supply?.perHour).toBe(224_946);
    expect(counts(c)).toEqual([284, 53, 241, 2]);
    expect(c.supply?.possiblyTruncated).toBe(false);
    expect(c.impact).toMatchObject({
      damageTotal: 307_894,
      maxDps: 1_313,
      allTimeHighDps: 643,
      healingTotal: 80_881,
      maxHps: 912,
      allTimeHighHps: 836,
    });
    // A ordem das linhas é a de primeiro uso (Fire antes de Holy aqui): a identificação é pelo ícone.
    expect(typeRows(c)).toEqual([
      ['Physical', 181_174, 58.8],
      ['Fire', 11_971, 3.9],
      ['Holy', 114_749, 37.3],
    ]);
    expect(c.loot).toMatchObject({ goldValue: 72_450, perHour: 408_169, possiblyTruncated: false });
    // Contadores do Loot (inclui o dígito 0 em "320"), conferidos visualmente no print.
    expect(c.loot?.items.map((i) => i.count)).toEqual([79, 29, 320, 5, 6, 38, 1, 3, 6, 11, 6, 1]);
  });

  it('Osordep 167 (Paladin): Input Analyser e a diferença de 1 gp entre Supplies e Gold Value', () => {
    const c = read('osordep-167-left.png');
    expect(c.issues).toEqual([]);
    expect(c.hunt).toMatchObject({ sessionMinutes: 14, rawXpGain: 277_800, xpGain: 6_250_000, supplies: 58_711, balance: 9_989 });
    // O próprio jogo mostra 58.711 (Hunt) e 58.712 (Supply): a validação tolera 1–2 gp.
    expect(c.supply).toMatchObject({ goldValue: 58_712, perHour: 242_108 });
    expect(counts(c)).toEqual([376, 335, 84, 3]);
    expect(c.impact).toMatchObject({ damageTotal: 360_691, maxDps: 1_724, allTimeHighDps: 518, healingTotal: 115_722 });
    expect(typeRows(c)).toEqual([
      ['Physical', 200_672, 55.6],
      ['Holy', 141_484, 39.2],
      ['Fire', 18_535, 5.1],
    ]);
    expect(c.loot).toMatchObject({ goldValue: 68_700, perHour: 295_837 });
    expect(c.input).toEqual({ receivedTotal: 119_994, maxDps: 704 });
    // A lista de itens do Loot aparece cortada pela rolagem (3ª linha parcial).
    expect(c.loot?.items.map((i) => i.count)).toEqual([24, 345, 38, 7, 32, 3, 3, 1]);
    expect(c.loot?.possiblyTruncated).toBe(true);
  });

  it('Osordep 168 (Paladin): valores grandes de 6 dígitos nas linhas de tipo de dano', () => {
    const c = read('osordep-168-left.png');
    expect(c.issues).toEqual([]);
    expect(c.hunt).toMatchObject({ sessionMinutes: 17, rawXpGain: 338_800, xpGain: 7_623_000, loot: 82_900, supplies: 69_228, balance: 13_672 });
    expect(c.supply).toMatchObject({ goldValue: 69_228, perHour: 239_781 });
    expect(counts(c)).toEqual([446, 397, 94, 4]);
    expect(typeRows(c)).toEqual([
      ['Physical', 242_904, 55.3],
      ['Holy', 175_476, 39.9],
      ['Fire', 21_241, 4.8],
    ]);
    expect(c.input).toEqual({ receivedTotal: 139_709, maxDps: 704 });
    expect(c.loot?.items.map((i) => i.count)).toEqual([38, 432, 45, 9, 41, 3, 5, 2]);
  });

  it('Osordep 189: os 7 tipos de dano, Balance negativo e valores zerados', () => {
    const c = read('osordep-189-left.png');
    expect(c.issues).toEqual([]);
    expect(c.hunt).toMatchObject({
      sessionMinutes: 2,
      rawXpGain: 0,
      xpGain: 0,
      loot: 0,
      supplies: 346,
      balance: -346,
    });
    expect(c.supply).toMatchObject({ goldValue: 346, perHour: 8_427 });
    expect(counts(c)).toEqual([1, 2, 2, 2, 2, 2]);
    expect(c.impact).toMatchObject({ damageTotal: 6_081, maxDps: 461, allTimeHighDps: 643, healingTotal: 0, maxHps: 0, allTimeHighHps: 836 });
    expect(typeRows(c)).toEqual([
      ['Physical', 4_858, 79.9],
      ['Death', 244, 4],
      ['Earth', 153, 2.5],
      ['Energy', 108, 1.8],
      ['Ice', 215, 3.5],
      ['Holy', 279, 4.6],
      ['Fire', 224, 3.7],
    ]);
    expect(c.loot).toMatchObject({ goldValue: 0, perHour: 0 });
    expect(c.panelsFound.input).toBe(false);
  });

  it('Sorcerano: Hunt Analyser recolhido e cinco tipos de dano fora de ordem de valor', () => {
    const c = read('sorcerano-17-32-left.png');
    expect(c.issues).toEqual([]);
    expect(c.panelsFound).toEqual({ hunt: false, loot: true, supply: true, impact: true, input: false });
    expect(c.supply).toMatchObject({ goldValue: 468, perHour: 1_485 });
    expect(counts(c)).toEqual([1, 6, 4, 1, 2]);
    expect(c.impact).toMatchObject({ damageTotal: 11_821, maxDps: 503, allTimeHighDps: 306 });
    expect(typeRows(c)).toEqual([
      ['Energy', 7_724, 65.3],
      ['Death', 2_665, 22.5],
      ['Fire', 250, 2.1],
      ['Ice', 655, 5.5],
      ['Earth', 527, 4.5],
    ]);
    // 65,3 + 22,5 + 2,1 + 5,5 + 4,5 = 99,9 (arredondamento do cliente): sem alerta.
    expect(c.loot).toMatchObject({ goldValue: 0, perHour: 0 });
  });

  it('Sorcerano em janela menor (1190 px) e imagem de largura inteira: mesma leitura de painéis', () => {
    const c = read('sorcerano-17-36-full.png');
    expect(c.issues).toEqual([]);
    expect(c.imageSize).toEqual({ width: 1190, height: 740 });
    expect(c.supply).toMatchObject({ goldValue: 478, perHour: 1_342 });
    expect(counts(c)).toEqual([1, 7, 4, 1, 2]);
    expect(c.impact?.damageTotal).toBe(11_821);
    expect(c.impact?.types).toHaveLength(5);
  });

  it('Koreno 20 (coluna interna da direita, Hunt recolhido e ordem Loot → Supply → Impact)', () => {
    const c = read('koreno-20-right.png');
    expect(c.ok).toBe(true);
    expect(c.issues).toEqual([]);
    expect(c.panelsFound).toEqual({ hunt: false, loot: true, supply: true, impact: true, input: false });
    expect(c.hunt).toBeUndefined();
    expect(c.supply).toMatchObject({ goldValue: 204, perHour: 376, possiblyTruncated: false });
    expect(counts(c)).toEqual([4, 4, 1, 6, 1, 1]);
    expect(c.loot).toMatchObject({ goldValue: 522, perHour: 972, possiblyTruncated: false });
    expect(c.loot?.items.map((i) => i.count)).toEqual([3, 2, 2, 412, 3, 1, 6, 3, 17]);
    expect(c.impact).toMatchObject({
      damageTotal: 1_418,
      maxDps: 35,
      allTimeHighDps: 22,
      healingTotal: 142,
      maxHps: 284,
      allTimeHighHps: 142,
    });
    expect(typeRows(c)).toEqual([
      ['Physical', 910, 64.2],
      ['Energy', 508, 35.8],
    ]);
  });

  it('Osordep 235 (esquerda, ordem Hunt → Supply → Impact → Loot, tooltip e slot 3.3 com sprite claro)', () => {
    const c = read('osordep-235-left.png');
    expect(c.ok).toBe(true);
    expect(c.issues).toEqual([]);
    expect(c.panelsFound).toEqual({ hunt: true, loot: true, supply: true, impact: true, input: false });
    expect(c.hunt).toEqual({
      sessionMinutes: 36,
      rawXpGain: 848_000,
      xpGain: 17_943_000,
      rawXpPerHour: 1_396_814,
      xpPerHour: 29_555_000,
      loot: 246_050,
      supplies: 139_092,
      balance: 106_958,
      roundedFields: ['xpGain', 'xpPerHour'],
    });
    expect(c.supply).toMatchObject({ goldValue: 139_092, perHour: 232_571, possiblyTruncated: false });
    expect(counts(c)).toEqual([911, 184, 789, 7, 3]);
    expect(c.loot).toMatchObject({ goldValue: 246_050, perHour: 410_273, possiblyTruncated: false });
    expect(c.loot?.items.map((i) => i.count)).toEqual([15, 202, 1_213, 23, 113, 127, 28, 22, 15, 10, 4, 1]);
    expect(c.impact).toMatchObject({
      damageTotal: 1_198_303,
      maxDps: 1_728,
      allTimeHighDps: 710,
      healingTotal: 287_113,
      maxHps: 499,
      allTimeHighHps: 843,
    });
    expect(typeRows(c)).toEqual([
      ['Physical', 777_175, 64.9],
      ['Holy', 376_607, 31.4],
      ['Fire', 44_521, 3.7],
    ]);
  });

  it('lê painéis divididos entre esquerda e direita mesmo quando barra vizinha alinha no mesmo y', () => {
    const rightSrc = loadFixture('koreno-20-right.png'); // Hunt recolhido (198..218), Loot (218..392), Supply (392..531), Impact (531..768)
    const width = 900;
    const height = rightSrc.height;
    const data = new Uint8ClampedArray(width * height * 4).fill(70);

    const blit = (dx: number, dy: number, sx0: number, sx1: number, sy0: number, sy1: number) => {
      for (let y = sy0; y < sy1 && dy + (y - sy0) < height; y++) {
        for (let x = sx0; x < sx1 && dx + (x - sx0) < width; x++) {
          const si = (y * rightSrc.width + x) * 4;
          const di = ((dy + (y - sy0)) * width + (dx + (x - sx0))) * 4;
          data[di] = rightSrc.data[si] as number;
          data[di + 1] = rightSrc.data[si + 1] as number;
          data[di + 2] = rightSrc.data[si + 2] as number;
          data[di + 3] = 255;
        }
      }
    };

    // Coloca Supply Analyser completo na coluna da esquerda (x=0) e Hunt recolhido + Loot + Impact na direita (x=500).
    // Força barras cinzas contínuas em colunas vizinhas alinhadas exatamente nos mesmos y (topo do Supply e topo do Loot).
    blit(0, 20, 0, 190, 392, 531);
    blit(500, 198, 0, rightSrc.width, 198, 392);
    blit(500, 531, 0, rightSrc.width, 531, 768);
    for (const [yBase, xFrom, xTo] of [
      [20, 184, 360],
      [218, 684, 870],
    ] as const) {
      for (const rowY of [yBase, yBase + 1]) {
        for (let x = xFrom; x < xTo; x++) {
          const i = (rowY * width + x) * 4;
          data[i] = 118;
          data[i + 1] = 118;
          data[i + 2] = 118;
        }
      }
    }

    const c = readAnalyserCapture({ width, height, data });
    expect(c.ok).toBe(true);
    expect(c.issues).toEqual([]);
    expect(c.panelsFound).toEqual({ hunt: false, loot: true, supply: true, impact: true, input: false });
    expect(c.loot?.goldValue).toBe(522);
    expect(c.supply?.goldValue).toBe(204);
    expect(c.impact?.damageTotal).toBe(1_418);
  });
});

describe('readAnalyserCapture — falhas explícitas (nunca chutar)', () => {
  it('print anotado com retângulos vermelhos sobre as barras de título: erro, sem dados inventados', () => {
    const c = read('annotated-red-boxes-left.png');
    expect(c.ok).toBe(false);
    expect(c.issues.some((i) => i.severity === 'error')).toBe(true);
    expect(c.impact).toBeUndefined();
  });

  it('imagem sem painéis: panels.none_found', () => {
    const blank: PixelImage = { width: 120, height: 80, data: new Uint8ClampedArray(120 * 80 * 4).fill(40) };
    const c = readAnalyserCapture(blank);
    expect(c.ok).toBe(false);
    expect(c.issues.map((i) => i.code)).toContain('panels.none_found');
  });

  it('adulteração grosseira de um dígito vira erro de leitura (não troca o valor em silêncio)', () => {
    const img = loadFixture('osordep-189-left.png');
    // Apaga alguns pixels do primeiro dígito de "6,081" (Total do Impact; texto em x≈125..130, y≈381..388).
    for (let y = 381; y <= 384; y++) {
      for (let x = 125; x <= 128; x++) {
        const i = (y * img.width + x) * 4;
        img.data[i] = 70;
        img.data[i + 1] = 70;
        img.data[i + 2] = 70;
      }
    }
    const c = readAnalyserCapture(img);
    expect(c.ok).toBe(false);
    expect(c.issues.map((i) => i.code)).toContain('read.unreadable_glyph');
  });

  it('ignora ruído fino na borda/rodapé do Hunt e sprites brilhantes abaixo de Per Hour no Supply', () => {
    const img = loadFixture('osordep-188-left.png');
    // Marcas finas 2x1 claras no rodapé do Hunt (y=185, y=192) e pixels claros na grade do Supply (y=270..277).
    for (const y of [185, 192]) {
      for (let x = 142; x <= 143; x++) {
        const i = (y * img.width + x) * 4;
        img.data[i] = 200;
        img.data[i + 1] = 200;
        img.data[i + 2] = 200;
      }
    }
    for (let y = 270; y <= 277; y++) {
      for (let x = 142; x <= 143; x++) {
        const i = (y * img.width + x) * 4;
        img.data[i] = 210;
        img.data[i + 1] = 210;
        img.data[i + 2] = 210;
      }
    }
    const c = readAnalyserCapture(img);
    expect(c.ok).toBe(true);
    expect(c.issues).toEqual([]);
  });
});

describe('validações cruzadas', () => {
  const clean = () => structuredClone(read('osordep-168-left.png')) as AnalyserCapture;

  it('capturas limpas não geram alertas', () => {
    expect(validateAnalyserCapture(clean())).toEqual([]);
  });

  it('detecta soma de tipos ≠ Total, Balance e Gold Values divergentes', () => {
    const c = clean();
    if (!c.impact || !c.hunt || !c.supply || !c.loot) throw new Error('fixture inválida');
    c.impact.damageTotal = (c.impact.damageTotal ?? 0) + 50_000;
    c.hunt.balance = (c.hunt.balance ?? 0) + 1;
    c.supply.goldValue = (c.supply.goldValue ?? 0) + 10;
    c.loot.goldValue = (c.loot.goldValue ?? 0) - 10;
    const codes = validateAnalyserCapture(c).map((i) => i.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'impact.type_sum_mismatch',
        'impact.percent_mismatch',
        'hunt.balance_mismatch',
        'hunt.supplies_mismatch',
        'hunt.loot_mismatch',
      ]),
    );
  });

  it('avisa quando o valor por hora não combina com a duração da sessão', () => {
    const c = clean();
    if (!c.supply) throw new Error('fixture inválida');
    c.supply.perHour = 500_000; // implicaria ~8 min numa sessão de 17 min
    expect(validateAnalyserCapture(c).map((i) => i.code)).toContain('supply.rate_inconsistent');
  });

  it('tolera arredondamento de sessão (ex.: 00:34h com ~33.5 min implícitos no Supply/h)', () => {
    const c = clean();
    if (!c.hunt || !c.supply || !c.loot) throw new Error('fixture inválida');
    c.hunt.sessionMinutes = 34;
    c.hunt.loot = 200_000;
    c.hunt.supplies = 129_462;
    c.hunt.balance = 70_538;
    c.supply.goldValue = 129_462;
    c.supply.perHour = 231_817; // (129_462 / 231_817) * 60 ≈ 33.51 min
    c.loot.goldValue = 200_000;
    c.loot.perHour = 358_423; // ≈ 33.48 min
    expect(validateAnalyserCapture(c)).toEqual([]);
  });
});

describe('conferência com o relatório importado', () => {
  it('não avisa quando o print bate com o relatório (tolerância de 1% / 2 gp)', () => {
    const c = read('osordep-168-left.png');
    expect(
      crossCheckWithReport(c, { supplies: 69_228, loot: 82_900, damage: 439_621, healing: 134_553 }),
    ).toEqual([]);
    expect(crossCheckWithReport(c, { supplies: 69_230, damage: 441_000 })).toEqual([]);
    // sem dado no relatório (0/ausente) não há o que comparar
    expect(crossCheckWithReport(c, { supplies: 0, loot: undefined })).toEqual([]);
  });

  it('avisa (sem bloquear) quando o print parece ser de outra hunt', () => {
    const c = read('osordep-168-left.png');
    const issues = crossCheckWithReport(c, { supplies: 60_000, loot: 240_000, damage: 450_000, healing: 95_000 });
    expect(issues.map((i) => i.code).sort()).toEqual([
      'report.damage_differs',
      'report.healing_differs',
      'report.loot_differs',
      'report.supplies_differs',
    ]);
    expect(issues.every((i) => i.severity === 'warn')).toBe(true);
  });
});

describe('leitura de texto e glifos', () => {
  it('atlas de glifos: separação ≥ 3 px entre caracteres distintos (tolerância de 1 px nunca é ambígua)', () => {
    expect(atlasMinimumSeparation()).toBeGreaterThanOrEqual(3);
  });

  it('parseAnalyserValueText: separador de milhar, negativos, percentuais e "k"', () => {
    expect(parseAnalyserValueText('6,081')).toEqual({ value: 6_081, rounded: false });
    expect(parseAnalyserValueText('0')).toEqual({ value: 0, rounded: false });
    expect(parseAnalyserValueText('-346')).toEqual({ value: -346, rounded: false });
    expect(parseAnalyserValueText('6,250k')).toEqual({ value: 6_250_000, rounded: true });
    expect(parseAnalyserValueText('4,858(79.9%)')).toEqual({ value: 4_858, rounded: false, percent: 79.9 });
    expect(parseAnalyserValueText('1,23')).toBeNull();
    expect(parseAnalyserValueText('12?')).toBeNull();
    expect(parseAnalyserValueText('')).toBeNull();
  });

  it('parseSessionText: "00:36h" → minutos', () => {
    expect(parseSessionText('00:36h')).toBe(36);
    expect(parseSessionText('01:05h')).toBe(65);
    expect(parseSessionText('36')).toBeNull();
  });
});

describe('sprites do Supply (base do dicionário aprendido)', () => {
  it('o mesmo item em prints diferentes é muito mais parecido que itens diferentes', () => {
    const a = read('osordep-188-left.png').supply?.items; // flechas, carne, poção, cogumelo
    const b = read('osordep-168-left.png').supply?.items; // flechas, poção, carne, cogumelo
    if (!a || !b) throw new Error('fixtures inválidas');
    const pairs: Array<[number, number]> = [
      [0, 0], // flechas
      [1, 2], // carne
      [2, 1], // poção roxa
      [3, 3], // cogumelo
    ];
    for (const [i, j] of pairs) {
      expect(spriteSimilarity((a[i] as (typeof a)[number]).sprite, (b[j] as (typeof b)[number]).sprite)).toBeGreaterThan(0.7);
    }
    const different = spriteSimilarity((a[0] as (typeof a)[number]).sprite, (a[2] as (typeof a)[number]).sprite);
    expect(different).toBeLessThan(0.4);
  });
});

describe('buildAnalyserExtra', () => {
  it('mapeia a captura para analyserExtra (sourceMode "ocr") e só inclui itens com nome confirmado', () => {
    const c = read('osordep-168-left.png');
    const extra = buildAnalyserExtra(c, ['Great Mana Potion', undefined, 'Ham', 'Brown Mushroom']);
    expect(extra.sourceMode).toBe('ocr');
    expect(extra.goldValue).toBe(69_228);
    expect(extra.perHour).toBe(239_781);
    expect(extra.suppliesUsed).toEqual([
      { name: 'Great Mana Potion', count: 446 },
      { name: 'Ham', count: 94 },
      { name: 'Brown Mushroom', count: 4 },
    ]);
    expect(extra.damageTotal).toBe(439_621);
    expect(extra.damageByElement).toEqual({ Physical: 242_904, Holy: 175_476, Fire: 21_241 });
    expect(extra.healingTotal).toBe(134_553);
    expect(extra.lootGoldValue).toBe(82_900);
    expect(extra.damageReceivedTotal).toBe(139_709);
    expect(extra.maxDamageReceivedDps).toBe(704);
  });
});

describe('arquivo: nome e assinatura do PNG', () => {
  it('parseNativeCaptureFilename extrai personagem, level e hora local', () => {
    expect(parseNativeCaptureFilename('Osordep_Pala_189_2026-12-14_18-03-40.png')).toEqual({
      characterName: 'Osordep Pala',
      level: 189,
      capturedAtLocal: '2026-12-14T18:03:40',
    });
    expect(parseNativeCaptureFilename('C:\\fotos\\Sorcerano_157_2026-12-14_17-32-20.PNG')?.characterName).toBe('Sorcerano');
    expect(parseNativeCaptureFilename('print.png')).toBeNull();
    expect(parseNativeCaptureFilename('Osordep_Pala_189_2026-12-14_18-03-40.jpg')).toBeNull();
  });

  const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const chunk = (type: string, data: number[]) => [...be32(data.length), ...Buffer.from(type, 'ascii'), ...data, 0, 0, 0, 0];
  const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const buildPng = (opts: { colorType: number; palette?: number[]; extra?: boolean }) =>
    new Uint8Array([
      ...SIGNATURE,
      ...chunk('IHDR', [...be32(2), ...be32(2), 8, opts.colorType, 0, 0, 0]),
      ...(opts.palette ? chunk('PLTE', opts.palette) : []),
      ...(opts.extra ? chunk('tEXt', [65, 0, 66]) : []),
      ...chunk('IDAT', [...deflateSync(Buffer.alloc(2 * (1 + 2 * 4)))]),
      ...chunk('IEND', []),
    ]);
  const nativePalette = Array.from({ length: 8 }, (_, i) => [i, i, i]).flat();

  it('reconhece a estrutura da captura nativa (RGBA + paleta de 8 tons + sem chunks extras)', () => {
    expect(inspectPngFingerprint(buildPng({ colorType: 6, palette: nativePalette }))).toEqual({ looksNative: true, reasons: [] });
  });

  it('rejeita PNG regravado por editor/navegador e arquivos que não são PNG', () => {
    expect(inspectPngFingerprint(buildPng({ colorType: 6 })).looksNative).toBe(false);
    expect(inspectPngFingerprint(buildPng({ colorType: 2, palette: nativePalette })).looksNative).toBe(false);
    expect(inspectPngFingerprint(buildPng({ colorType: 6, palette: nativePalette, extra: true })).looksNative).toBe(false);
    expect(inspectPngFingerprint(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9])).looksNative).toBe(false);
    // PNG gerado por biblioteca comum (sem PLTE) não é "nativo".
    const png = new PNG({ width: 2, height: 2 });
    expect(inspectPngFingerprint(new Uint8Array(PNG.sync.write(png))).looksNative).toBe(false);
  });
});

describe('readSkillsCapture e applySkillsToCombatStats', () => {
  it('lê todos os 28 campos do container Skills em captura nativa real (incluindo verdes, vermelhos e +%)', () => {
    const sk = readSkillsCapture(loadFixture('koreno-skills-left.png'));
    expect(sk.ok).toBe(true);
    expect(sk.found).toBe(true);
    expect(sk.issues).toEqual([]);
    expect(sk).toMatchObject({
      level: 20,
      experience: 113_014,
      xpGainRatePct: 7_725,
      storeBoostText: '00:00',
      hitPoints: 305,
      mana: 170,
      soulPoints: 127,
      capacity: 421,
      speed: 129,
      foodText: '00:14',
      staminaText: '41:55',
      offlineTrainingText: '12:00',
      magic: 24,
      fist: 34,
      club: 11,
      sword: 11,
      axe: 11,
      distance: 11,
      shielding: 11,
      fishing: 11,
      damageHealingBonus: 4,
      attackValue: 41,
      critChancePct: 5,
      critExtraDmgPct: 10,
      defenceValue: 15,
      armorValue: 10,
      mantraValue: 0,
      mitigationPct: 0.72,
      bestEkMeleeSkill: { skill: 'sword', value: 11 },
    });
  });

  it('localiza o container Skills movido para a direita e abaixo de outro painel', () => {
    const src = loadFixture('koreno-skills-left.png');
    const width = 760;
    const height = 740;
    const data = new Uint8ClampedArray(width * height * 4).fill(68);
    // Cola o painel Skills em x=480, y=100 e reforça a borda superior dupla em y=99..100 para simular painel empilhado.
    for (let y = 0; y < src.height && 100 + y < height; y++) {
      for (let x = 0; x < 176 && 480 + x < width; x++) {
        const si = (y * src.width + x) * 4;
        const di = ((100 + y) * width + (480 + x)) * 4;
        data[di] = src.data[si] as number;
        data[di + 1] = src.data[si + 1] as number;
        data[di + 2] = src.data[si + 2] as number;
        data[di + 3] = 255;
      }
    }
    for (let x = 492; x < 650; x++) {
      const iPrev = (99 * width + x) * 4;
      const iCur = (100 * width + x) * 4;
      data[iPrev] = data[iPrev + 1] = data[iPrev + 2] = 118;
      data[iCur] = data[iCur + 1] = data[iCur + 2] = 118;
    }

    const sk = readSkillsCapture({ width, height, data });
    expect(sk.ok).toBe(true);
    expect(sk.level).toBe(20);
    expect(sk.fist).toBe(34);
    expect(sk.critChancePct).toBe(5);
    expect(sk.mitigationPct).toBe(0.72);
  });

  it('detecta painel Skills recolhido (+) ou ausente com erro explícito', () => {
    const collapsed = readSkillsCapture(loadFixture('osordep-235-left.png'));
    expect(collapsed.found).toBe(false);
    expect(collapsed.ok).toBe(false);
    expect(collapsed.issues.map((i) => i.code)).toContain('skills.collapsed');

    const blank: PixelImage = { width: 200, height: 120, data: new Uint8ClampedArray(200 * 120 * 4).fill(50) };
    const none = readSkillsCapture(blank);
    expect(none.found).toBe(false);
    expect(none.ok).toBe(false);
    expect(none.issues.map((i) => i.code)).toContain('skills.none_found');
  });

  it('applySkillsToCombatStats usa maior Melee para EK, Fist para EM e protege Attack Value / Mitigation', () => {
    const syntheticSkills = {
      ...readSkillsCapture(loadFixture('koreno-skills-left.png')),
      level: 412,
      magic: 13,
      sword: 112,
      axe: 124,
      club: 98,
      bestEkMeleeSkill: { skill: 'axe' as const, value: 124 },
      fist: 87,
      distance: 119,
      attackValue: 265,
      critChancePct: 12,
      critExtraDmgPct: 60,
      mitigationPct: 2.15,
    };

    const ekResult = applySkillsToCombatStats(syntheticSkills, {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'ek',
      weaponAttack: 54,
      monsterMitigationPct: 8,
    });
    expect(ekResult.ekMeleeSource).toBe('axe');
    expect(ekResult.next.level).toBe(412);
    expect(ekResult.next.meleeSkill).toBe(124);
    expect(ekResult.next.critChancePct).toBe(12);
    expect(ekResult.next.critExtraDmgPct).toBe(60);
    // Attack Value (265) e Mitigation (2.15%) nunca devem sobrescrever weaponAttack (54) nem monsterMitigationPct (8)
    expect(ekResult.next.weaponAttack).toBe(54);
    expect(ekResult.next.monsterMitigationPct).toBe(8);

    const emResult = applySkillsToCombatStats(syntheticSkills, {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'em',
      weaponAttack: 50,
    });
    expect(emResult.next.meleeSkill).toBe(87);
    expect(emResult.next.magicLevel).toBe(13);
    expect(emResult.next.weaponAttack).toBe(50);

    const rpResult = applySkillsToCombatStats(syntheticSkills, {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'rp',
    });
    expect(rpResult.next.distanceSkill).toBe(119);
    expect(rpResult.next.magicLevel).toBe(13);
  });
});

