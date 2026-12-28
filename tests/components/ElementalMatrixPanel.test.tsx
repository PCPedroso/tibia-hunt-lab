import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ElementalMatrixPanel } from '@/components/ElementalMatrixPanel';
import { I18nProvider } from '@/lib/i18n/context';
import { NEUTRAL_ELEMENT_SENSITIVITIES } from '@/lib/spells';
import type { RealHuntReport } from '@/lib/realReports';

vi.mock('@/lib/firebase/huntCatalogSync', () => ({
  fetchRubinotHuntsCatalog: vi.fn().mockResolvedValue([]),
  readCachedRubinotHunts: vi.fn(() => []),
  publishRubinotHunt: vi.fn(),
}));

function makeReport(
  id: string,
  monsters: Array<{ name: string; count: number }>,
  characterSlotId = 'char-1',
): RealHuntReport {
  return {
    id,
    title: '24/12/2026 10:00',
    characterSlotId,
    sourceFormat: 'json',
    sessionStart: '2026-12-24, 10:00:00',
    sessionEnd: '2026-12-24, 11:00:00',
    sessionLengthRaw: '01:00h',
    durationSeconds: 3600,
    rawXpGain: 1_000_000,
    xpGain: 1_500_000,
    xpHourGame: 1_500_000,
    rawXpHourGame: 1_000_000,
    loot: 500_000,
    supplies: 200_000,
    balance: 300_000,
    damage: 2_000_000,
    damageHourGame: 2_000_000,
    healing: 100_000,
    healingHourGame: 100_000,
    killedMonsters: monsters,
    lootedItems: [],
    createdAtMs: 1_700_000_000_000,
  };
}

describe('ElementalMatrixPanel', () => {
  beforeEach(() => {
    window.localStorage.clear();
    const now = Date.now() + 86_400_000;
    const makeEntry = (
      name: string,
      hp: number,
      mitigationPct: number,
      elements: Record<string, number> = {},
    ) => ({
      expiresAtMs: now,
      info: {
        name,
        canonicalName: name,
        hp,
        exp: hp,
        armor: 40,
        mitigationPct,
        maxDmg: 500,
        bestiaryClass: 'Humanoid',
        bestiaryLevel: 'Hard',
        bestiaryKills: 2500,
        charmPoints: 50,
        elements: {
          Physical: 100,
          Earth: 100,
          Fire: 100,
          Death: 100,
          Energy: 100,
          Holy: 100,
          Ice: 100,
          Healing: 100,
          ...elements,
        },
        source: 'tibiawiki',
        fetchedAtMs: Date.now(),
      },
    });

    window.localStorage.setItem(
      'thl-creature-bestiary-cache-v1',
      JSON.stringify({
        'cobra assassin': makeEntry('Cobra Assassin', 1000, 12, { Energy: 120, Earth: 80 }),
        'cobra scout': makeEntry('Cobra Scout', 1000, 16, { Energy: 100, Earth: 80 }),
        'naga warrior': makeEntry('Naga Warrior', 2500, 18, { Ice: 115 }),
        'naga archer': makeEntry('Naga Archer', 2000, 14, { Ice: 105 }),
        werelion: makeEntry('Werelion', 2800, 15, { Ice: 120 }),
        werelioness: makeEntry('Werelioness', 2900, 15, { Ice: 110 }),
        'falcon knight': makeEntry('Falcon Knight', 3500, 20, { Energy: 110 }),
        'falcon paladin': makeEntry('Falcon Paladin', 3200, 18, { Energy: 110 }),
        'gazer spectre': makeEntry('Gazer Spectre', 4500, 12, { Ice: 130 }),
        thanatursus: makeEntry('Thanatursus', 4800, 14, { Holy: 115 }),
      }),
    );
  });

  it('shows built-in presets when no hunts are imported and renders compact numeric-only cards for all 8 elements', () => {
    render(
      <I18nProvider>
        <ElementalMatrixPanel
          idPrefix="test"
          elementSensitivities={{
            ...NEUTRAL_ELEMENT_SENSITIVITIES,
            Physical: 120,
            Earth: 80,
          }}
          selectedPresetId=""
          reports={[]}
          onSelectDerivedHunt={vi.fn()}
          onSelectStaticPreset={vi.fn()}
          onSelectNeutral={vi.fn()}
          onSelectExample={vi.fn()}
          onChangeElement={vi.fn()}
        />
      </I18nProvider>,
    );

    expect(screen.getByRole('button', { name: 'Asura Mirror' })).toBeInTheDocument();
    expect(screen.getByText(/Importe hunts para preencher/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Physical')).toHaveValue('120');
    expect(screen.getByLabelText('Earth')).toHaveValue('80');
    expect(screen.queryByText('Fraco (+20%)')).not.toBeInTheDocument();
    expect(screen.queryByText('Resist. (-20%)')).not.toBeInTheDocument();
    expect(screen.queryByText('Neutro')).not.toBeInTheDocument();
  });

  it('lists derived hunt presets across characters, supports searchable overflow dropdown, and emits weighted mitigation', async () => {
    const user = userEvent.setup();
    const onSelectDerivedHunt = vi.fn();

    const reports: RealHuntReport[] = [
      makeReport('r1', [
        { name: 'Cobra Assassin', count: 200 },
        { name: 'Cobra Scout', count: 200 },
      ], 'char-1'),
      makeReport('r2', [{ name: 'Naga Warrior', count: 150 }], 'char-2'),
      makeReport('r3', [{ name: 'Werelion', count: 120 }], 'char-1'),
      makeReport('r4', [{ name: 'Falcon Knight', count: 100 }], 'char-1'),
      makeReport('r5', [{ name: 'Gazer Spectre', count: 90 }], 'char-2'),
    ];

    const onApplyBestHuntRotation = vi.fn();

    render(
      <I18nProvider>
        <ElementalMatrixPanel
          idPrefix="test"
          elementSensitivities={NEUTRAL_ELEMENT_SENSITIVITIES}
          selectedPresetId="hunt:cobra-bastion"
          reports={reports}
          onSelectDerivedHunt={onSelectDerivedHunt}
          onSelectStaticPreset={vi.fn()}
          onSelectNeutral={vi.fn()}
          onSelectExample={vi.fn()}
          onChangeElement={vi.fn()}
          onApplyBestHuntRotation={onApplyBestHuntRotation}
        />
      </I18nProvider>,
    );

    expect(screen.queryByText(/<100% resistência/i)).not.toBeInTheDocument();
    const modeGroup = screen.getByRole('group', { name: /Matriz Elemental da Criatura/i });
    const importBtn = screen.getByRole('button', { name: /Importar Hunt Finder/i });
    expect(modeGroup.contains(importBtn)).toBe(false);

    expect(screen.getByText(/400 abates/i)).toBeInTheDocument();
    expect(screen.getByText(/Mitig\. 14%/i)).toBeInTheDocument();

    const listToggle = screen.getByRole('button', { name: /^Lista$/i });
    const chartToggle = screen.getByRole('button', { name: /^Gráfico$/i });
    expect(listToggle).toHaveAttribute('aria-pressed', 'true');
    expect(chartToggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(chartToggle);
    expect(chartToggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('matrix-breakdown-chart')).toBeInTheDocument();
    await user.click(listToggle);
    expect(listToggle).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: /Aplicar melhor rotação/i }));
    expect(onApplyBestHuntRotation).toHaveBeenCalledTimes(1);
    expect(onApplyBestHuntRotation.mock.calls[0]![0].id).toBe('hunt:cobra-bastion');

    await user.click(screen.getByRole('button', { name: /Mais locais \(5\)/i }));
    const search = screen.getByPlaceholderText(/Buscar localização ou criatura/i);
    await user.type(search, 'gazer');

    const gazerOption = screen.getByRole('button', { name: /Gazer Spectre/i });
    await user.click(gazerOption);

    expect(onSelectDerivedHunt).toHaveBeenCalledTimes(1);
    const chosen = onSelectDerivedHunt.mock.calls[0]![0];
    expect(chosen.weightedElements.Ice).toBe(130);
    expect(chosen.weightedMitigationPct).toBe(12);
  });

  it('displays neutral "Melhor disponível:" instead of "Forte:" when best element is below 105% and keeps Neutral/Example in More dropdown', async () => {
    const user = userEvent.setup();
    const now = Date.now() + 86_400_000;
    window.localStorage.setItem(
      'thl-creature-bestiary-cache-v1',
      JSON.stringify({
        behemoth: {
          expiresAtMs: now,
          info: {
            name: 'Behemoth',
            canonicalName: 'Behemoth',
            hp: 4000,
            exp: 2500,
            armor: 50,
            mitigationPct: 2.17,
            maxDmg: 450,
            bestiaryClass: 'Giant',
            bestiaryLevel: 'Medium',
            bestiaryKills: 1000,
            charmPoints: 25,
            elements: {
              Physical: 97,
              Earth: 12,
              Fire: 87,
              Death: 88,
              Energy: 71,
              Holy: 90,
              Ice: 100,
              Healing: 100,
            },
            source: 'tibiawiki',
            fetchedAtMs: Date.now(),
          },
        },
      }),
    );

    const reports: RealHuntReport[] = [
      makeReport('r1', [{ name: 'Behemoth', count: 500 }], 'char-1'),
    ];

    const { useState } = await import('react');
    function Harness() {
      const [selectedPresetId, setSelectedPresetId] = useState('');
      return (
        <I18nProvider>
          <ElementalMatrixPanel
            idPrefix="test"
            elementSensitivities={NEUTRAL_ELEMENT_SENSITIVITIES}
            selectedPresetId={selectedPresetId}
            reports={reports}
            onSelectDerivedHunt={(preset) => setSelectedPresetId(preset.id)}
            onSelectStaticPreset={vi.fn()}
            onSelectNeutral={vi.fn()}
            onSelectExample={vi.fn()}
            onChangeElement={vi.fn()}
          />
        </I18nProvider>
      );
    }

    render(<Harness />);

    await user.click(screen.getByRole('button', { name: 'Behemoth' }));

    expect(screen.getByText(/Melhor disponível:/i)).toBeInTheDocument();
    expect(screen.queryByText(/Forte:/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Como esta análise foi calculada/i)).toBeInTheDocument();
    expect(screen.getByText(/Elemento \(%\) = Σ/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Exemplo' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Mais locais \(1\)/i }));
    expect(screen.getByRole('button', { name: 'Neutro (100%)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exemplo' })).toBeInTheDocument();
  });

  it('switches to Creature mode, applies direct bestiary stats, and jumps from hunt breakdown into Creature view', async () => {
    const user = userEvent.setup();
    const onSelectCreature = vi.fn();

    const onSelectDerivedHunt = vi.fn();
    const onUndoBestHuntRotation = vi.fn();
    const onFocusSimulator = vi.fn();
    const reports: RealHuntReport[] = [
      makeReport(
        'r1',
        [
          { name: 'Cobra Assassin', count: 200 },
          { name: 'Cobra Scout', count: 200 },
        ],
        'char-1',
      ),
    ];

    render(
      <I18nProvider>
        <ElementalMatrixPanel
          idPrefix="test"
          elementSensitivities={NEUTRAL_ELEMENT_SENSITIVITIES}
          selectedPresetId="hunt:cobra-bastion"
          reports={reports}
          onSelectDerivedHunt={onSelectDerivedHunt}
          onSelectStaticPreset={vi.fn()}
          onSelectCreature={onSelectCreature}
          onSelectNeutral={vi.fn()}
          onSelectExample={vi.fn()}
          onChangeElement={vi.fn()}
          appliedReceipt={{
            huntId: 'hunt:cobra-bastion',
            huntName: 'Cobra Bastion',
            dpsBefore: 1200,
            dpsAfter: 1440,
            gpBefore: 100000,
            gpAfter: 92000,
            rotationMode: 'rtc',
            orderNames: ['Exori Gran', 'Exori'],
            weaponElementFrom: 'Physical',
            weaponElementTo: 'Ice',
            weaponModeChanged: true,
            isAlreadyOptimal: false,
            appliedAtMs: 1,
          }}
          onUndoBestHuntRotation={onUndoBestHuntRotation}
          onFocusSimulator={onFocusSimulator}
        />
      </I18nProvider>,
    );

    expect(screen.getByText(/Como esta análise foi calculada/i)).toBeInTheDocument();
    expect(
      screen.queryByText(/Clique em uma criatura para inspecionar/i),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/Rotação otimizada aplicada/i)).toBeInTheDocument();
    expect(screen.getByText(/\+240 \(\+20\.0%\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Physical → Ice/i)).toBeInTheDocument();
    expect(screen.getByText('Exori Gran')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Ver no simulador/i }));
    expect(onFocusSimulator).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: /Desfazer/i }));
    expect(onUndoBestHuntRotation).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Cobra Assassin/i }));

    expect(onSelectCreature).toHaveBeenCalledTimes(1);
    expect(onSelectCreature.mock.calls[0]![0].canonicalName).toBe('Cobra Assassin');
    expect(screen.getByRole('button', { name: /^Criatura$/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText(/HP 1\.000/i)).toBeInTheDocument();
    expect(screen.getByText(/Valores diretos do bestiário/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Voltar para Cobra Bastion/i }));
    expect(onSelectDerivedHunt).toHaveBeenCalledTimes(1);
    expect(onSelectDerivedHunt.mock.calls[0]![0].id).toBe('hunt:cobra-bastion');
    expect(screen.getByRole('button', { name: /Hunt \/ Local/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows live autocomplete suggestions only after 3 characters and applies the chosen creature', async () => {
    const user = userEvent.setup();
    const onSelectCreature = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/creatures/search?q=gaz')) {
        return new Response(
          JSON.stringify({ suggestions: ['Gazer Spectre', 'Gazer'] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ suggestions: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    try {
      render(
        <I18nProvider>
          <ElementalMatrixPanel
            idPrefix="test"
            elementSensitivities={NEUTRAL_ELEMENT_SENSITIVITIES}
            selectedPresetId=""
            reports={[]}
            onSelectDerivedHunt={vi.fn()}
            onSelectStaticPreset={vi.fn()}
            onSelectCreature={onSelectCreature}
            onSelectNeutral={vi.fn()}
            onSelectExample={vi.fn()}
            onChangeElement={vi.fn()}
          />
        </I18nProvider>,
      );

      await user.click(screen.getByRole('button', { name: /^Criatura$/i }));
      const combobox = screen.getByRole('combobox');

      await user.type(combobox, 'ga');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(fetchSpy).not.toHaveBeenCalled();

      await user.type(combobox, 'z');
      const option = await screen.findByRole('option', { name: 'Gazer Spectre' });
      expect(option).toBeInTheDocument();
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/creatures/search?q=gaz',
        expect.objectContaining({ method: 'GET' }),
      );

      await user.click(option);
      expect(onSelectCreature).toHaveBeenCalledTimes(1);
      expect(onSelectCreature.mock.calls[0]![0].canonicalName).toBe('Gazer Spectre');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
