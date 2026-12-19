import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnalyserImageImport } from '@/components/AnalyserImageImport';
import type { PixelImage } from '@/lib/analyserImage';
import { SUPPLY_DICTIONARY_KEY } from '@/lib/supplyIconDictionary';
import { renderWithI18n } from '@/tests/test-utils';

const fixture = (name: string) => readFileSync(path.join(__dirname, '..', 'fixtures', 'analyser', name));
const pngFile = (name: string, fileName = name) => new File([new Uint8Array(fixture(name))], fileName, { type: 'image/png' });

async function decodeImage(blob: Blob): Promise<PixelImage> {
  const png = PNG.sync.read(Buffer.from(await blob.arrayBuffer()));
  return { width: png.width, height: png.height, data: png.data };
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

describe('AnalyserImageImport', () => {
  beforeEach(() => {
    // jsdom não implementa canvas 2D: as miniaturas dos ícones simplesmente não são desenhadas.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lê o print, passa nas conferências, aprende os nomes dos itens e os reconhece no print seguinte', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const storage = memoryStorage();
    renderWithI18n(<AnalyserImageImport onApply={onApply} decodeImage={decodeImage} storage={storage} />);

    await user.upload(screen.getByTestId('analyser-print-input'), pngFile('osordep-168-left.png', 'Osordep_Pala_168_2026-12-13_16-02-02.png'));

    expect(await screen.findByText('Painéis lidos: Hunt · Supply · Impact · Loot · Input')).toBeInTheDocument();
    expect(screen.getByText(/Captura de Osordep Pala \(nível 168\)/)).toBeInTheDocument();
    expect(screen.getByText('Todas as conferências passaram.')).toBeInTheDocument();
    // PNG regravado (não nativo): o selo diz que não dá para confirmar
    expect(screen.getByText(/Não dá para confirmar que é uma captura nativa/)).toBeInTheDocument();
    expect(screen.getByText('×446')).toBeInTheDocument();
    const spriteCanvas = document.querySelector('canvas');
    expect(spriteCanvas).toHaveAttribute('width', '32');
    expect(spriteCanvas).toHaveAttribute('height', '32');

    const names = ['Great Spirit Potion', 'Great Mana Potion', 'Ham', 'Brown Mushroom'];
    for (const [i, n] of names.entries()) {
      await user.type(screen.getByLabelText(`Nome do item ${i + 1}`), n);
    }
    await user.click(screen.getByRole('button', { name: 'Usar estes dados' }));

    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply.mock.calls[0]![0]).toMatchObject({
      sourceMode: 'ocr',
      goldValue: 69_228,
      damageTotal: 439_621,
      damageByElement: { Physical: 242_904, Holy: 175_476, Fire: 21_241 },
      healingTotal: 134_553,
      lootGoldValue: 82_900,
      damageReceivedTotal: 139_709,
      suppliesUsed: [
        { name: 'Great Spirit Potion', count: 446 },
        { name: 'Great Mana Potion', count: 397 },
        { name: 'Ham', count: 94 },
        { name: 'Brown Mushroom', count: 4 },
      ],
    });
    expect(storage.getItem(SUPPLY_DICTIONARY_KEY)).toBeTruthy();

    // Outro print (outra sessão): os mesmos ícones já vêm com o nome preenchido.
    await user.upload(screen.getByTestId('analyser-print-input'), pngFile('osordep-188-left.png'));
    await waitFor(() => expect(screen.getByLabelText('Nome do item 1')).toHaveValue('Great Spirit Potion'));
    expect(screen.getByLabelText('Nome do item 2')).toHaveValue('Ham');
    expect(screen.getByLabelText('Nome do item 3')).toHaveValue('Great Mana Potion');
    expect(screen.getByLabelText('Nome do item 4')).toHaveValue('Brown Mushroom');
    expect(screen.getAllByText('reconhecido')).toHaveLength(4);
  });

  it('rejeita arquivo que não é PNG', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    renderWithI18n(<AnalyserImageImport onApply={onApply} decodeImage={decodeImage} storage={memoryStorage()} />);
    const fake = new File([new TextEncoder().encode('isto não é um png')], 'print.png', { type: 'image/png' });
    await user.upload(screen.getByTestId('analyser-print-input'), fake);
    expect(await screen.findByText(/O arquivo precisa ser um PNG da captura nativa/)).toBeInTheDocument();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('print anotado/editado: mostra os erros e bloqueia o botão de usar os dados', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    renderWithI18n(<AnalyserImageImport onApply={onApply} decodeImage={decodeImage} storage={memoryStorage()} />);
    await user.upload(screen.getByTestId('analyser-print-input'), pngFile('annotated-red-boxes-left.png'));
    const apply = await screen.findByRole('button', { name: 'Usar estes dados' });
    expect(apply).toBeDisabled();
    expect(screen.getByText('Corrija os erros acima ou use Campos Manuais para continuar.')).toBeInTheDocument();
    await user.click(apply);
    expect(onApply).not.toHaveBeenCalled();
  });

  it('avisa quando o print não bate com o relatório importado (sem bloquear)', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    renderWithI18n(
      <AnalyserImageImport
        onApply={onApply}
        decodeImage={decodeImage}
        storage={memoryStorage()}
        baseReport={{ supplies: 60_000, loot: 240_000, damage: 450_000, healing: 95_000 }}
      />,
    );
    await user.upload(screen.getByTestId('analyser-print-input'), pngFile('osordep-168-left.png'));
    expect(await screen.findByText(/Os Supplies do print diferem dos do relatório importado/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Usar estes dados' })).toBeEnabled();
  });

  it('lê uma imagem colada com Ctrl+V (sem nome de arquivo: selo "não nativo", sem dica de personagem)', async () => {
    const onApply = vi.fn();
    renderWithI18n(<AnalyserImageImport onApply={onApply} decodeImage={decodeImage} storage={memoryStorage()} />);
    const file = pngFile('sorcerano-17-32-left.png');
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }] },
    });
    await act(async () => {
      document.dispatchEvent(event);
    });
    expect(await screen.findByText('Painéis lidos: Supply · Impact · Loot')).toBeInTheDocument();
    expect(screen.queryByText(/Captura de /)).not.toBeInTheDocument();
    expect(event.defaultPrevented).toBe(true);
    // texto colado em campos comuns não é interceptado
    const textEvent = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(textEvent, 'clipboardData', { value: { items: [{ kind: 'string', type: 'text/plain' }] } });
    fireEvent(document, textEvent);
    expect(textEvent.defaultPrevented).toBe(false);
  });

  it('sugere nomes com preço conhecido via lista pesquisável e avisa quando o nome digitado não tem preço', async () => {
    const user = userEvent.setup();
    const isPriced = (name: string) => name === 'Great Mana Potion';
    renderWithI18n(
      <AnalyserImageImport
        onApply={vi.fn()}
        decodeImage={decodeImage}
        storage={memoryStorage()}
        knownItemNames={['Great Mana Potion', 'Burst Arrow']}
        isPriced={isPriced}
      />,
    );
    await user.upload(screen.getByTestId('analyser-print-input'), pngFile('osordep-168-left.png'));
    const first = await screen.findByLabelText('Nome do item 1');
    await user.click(first);
    const options = screen.getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['Great Mana Potion', 'Burst Arrow']);

    await user.type(first, 'Mana');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Great Mana Potion']);
    await user.click(screen.getByRole('option', { name: 'Great Mana Potion' }));
    expect(first).toHaveValue('Great Mana Potion');
    expect(screen.queryByText(/Sem preço conhecido/)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Nome do item 2'), 'Xyz Potion');
    expect(screen.getByText('Sem preço conhecido: você define o preço depois, na aba Supplies.')).toBeInTheDocument();
  });

  it('lê opcionalmente o painel Skills do mesmo PNG e aciona onSkillsRead sem quebrar prints sem Skills', async () => {
    const user = userEvent.setup();
    const onSkillsRead = vi.fn();
    renderWithI18n(
      <AnalyserImageImport
        onApply={vi.fn()}
        decodeImage={decodeImage}
        storage={memoryStorage()}
        onSkillsRead={onSkillsRead}
      />,
    );

    await user.upload(screen.getByTestId('analyser-print-input'), pngFile('koreno-skills-left.png'));
    expect(await screen.findByText('Painel Skills detectado no print')).toBeInTheDocument();
    expect(onSkillsRead).toHaveBeenCalledTimes(1);
    const [skillsCapture, skillsFileName] = onSkillsRead.mock.calls[0];
    expect(skillsFileName).toBe('koreno-skills-left.png');
    expect(skillsCapture).toMatchObject({
      found: true,
      ok: true,
      level: 20,
      magic: 24,
      fist: 34,
    });

    await user.upload(screen.getByTestId('analyser-print-input'), pngFile('osordep-168-left.png'));
    await waitFor(() => {
      expect(onSkillsRead).toHaveBeenCalledTimes(2);
    });
    expect(onSkillsRead.mock.calls[1]).toEqual([null, 'osordep-168-left.png']);
    expect(screen.queryByText('Painel Skills detectado no print')).not.toBeInTheDocument();
  });
});
