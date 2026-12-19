import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SkillsPrintImportPanel } from '@/components/SkillsPrintImportPanel';
import { applySkillsToCombatStats, type PixelImage, type SkillsCapture } from '@/lib/analyserImage';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';
import { renderWithI18n } from '@/tests/test-utils';

const fixture = (name: string) => readFileSync(path.join(__dirname, '..', 'fixtures', 'analyser', name));
const pngFile = (name: string, fileName = name) =>
  new File([new Uint8Array(fixture(name))], fileName, { type: 'image/png' });

async function decodeImage(blob: Blob): Promise<PixelImage> {
  const png = PNG.sync.read(Buffer.from(await blob.arrayBuffer()));
  return { width: png.width, height: png.height, data: png.data };
}

describe('SkillsPrintImportPanel', () => {
  it('lê o print do painel Skills, mostra o maior Melee para EK, expande detalhes extras e aplica em Dano & Rotação', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();

    renderWithI18n(
      <SkillsPrintImportPanel
        vocation="ek"
        decodeImage={decodeImage}
        onApply={(cap, meta) => onApply(cap, meta)}
      />,
    );

    const fileInput = screen.getByLabelText('Cole (Ctrl+V), arraste ou selecione o PNG do jogo');
    await user.upload(fileInput, pngFile('koreno-skills-left.png', 'Koreno_Gritano_20_2026-12-16_22-47-06.png'));

    expect(await screen.findByText(/Koreno Gritano · 28 campos lidos/)).toBeInTheDocument();
    expect(screen.getByText('Melee Skill (maior: Sword)')).toBeInTheDocument();
    expect(screen.getByText('20')).toBeInTheDocument();

    // Expande os demais atributos lidos (HP, Mana, Capacity, Attack Value, Defence Value, Mitigation, etc.)
    await user.click(screen.getByRole('button', { name: /Ver todos os \d+ campos lidos do Skills/ }));
    expect(screen.getByText('Attack Value')).toBeInTheDocument();
    expect(screen.getByText('41')).toBeInTheDocument();
    expect(screen.getByText('Mitigation')).toBeInTheDocument();
    expect(screen.getByText('+0.72%')).toBeInTheDocument();
    expect(screen.getByText('421 oz')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Aplicar em Dano & Rotação' }));

    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    const capture = onApply.mock.calls[0]![0] as SkillsCapture;
    const applied = applySkillsToCombatStats(capture, {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'ek',
      weaponAttack: 54,
      monsterMitigationPct: 8,
    });
    expect(applied.next.level).toBe(20);
    expect(applied.next.meleeSkill).toBe(11);
    expect(applied.next.critChancePct).toBe(5);
    expect(applied.next.critExtraDmgPct).toBe(10);
    expect(applied.next.weaponAttack).toBe(54);
    expect(applied.next.monsterMitigationPct).toBe(8);
  });

  it('exibe erro explícito quando o painel Skills está recolhido', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();

    renderWithI18n(
      <SkillsPrintImportPanel
        vocation="rp"
        decodeImage={decodeImage}
        onApply={onApply}
      />,
    );

    const fileInput = screen.getByLabelText('Cole (Ctrl+V), arraste ou selecione o PNG do jogo');
    await user.upload(fileInput, pngFile('osordep-235-left.png'));

    expect(
      await screen.findByText('O painel Skills foi encontrado recolhido (+). Expanda-o no jogo e capture novamente.'),
    ).toBeInTheDocument();
    expect(onApply).not.toHaveBeenCalled();
  });
});
