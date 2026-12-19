import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EquipmentBuilder } from '@/components/EquipmentBuilder';
import { characterFromCombatStats } from '@/lib/characters';
import { PLAN_LIMITS } from '@/lib/plans';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';
import { renderWithI18n } from '@/tests/test-utils';

function assertRenderedLocalImagesExist() {
  const imgs = Array.from(document.querySelectorAll('img'));
  expect(imgs.length).toBeGreaterThan(0);
  for (const img of imgs) {
    const src = img.getAttribute('src');
    if (src && src.startsWith('/')) {
      const diskPath = path.join(process.cwd(), 'public', src);
      expect(fs.existsSync(diskPath), `Missing public asset: ${src}`).toBe(true);
      expect(fs.statSync(diskPath).size, `Empty public asset: ${src}`).toBeGreaterThan(0);
    }
  }
}

describe('EquipmentBuilder', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('equips Falcon Circlet via paperdoll picker, configures tier & imbuement, and syncs bonuses idempotently', async () => {
    const user = userEvent.setup();
    const onChangeCombatStats = vi.fn();
    const baseStats = {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'ms' as const,
      level: 350,
      magicLevel: 95,
    };
    const activeChar = characterFromCombatStats(baseStats, 'global', 1, 'MS Main');

    renderWithI18n(
      <EquipmentBuilder
        combatStats={baseStats}
        onChangeCombatStats={onChangeCombatStats}
        onNavigateToSpells={vi.fn()}
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        characters={[activeChar]}
        activeCharacterSlot={activeChar.slotId}
        currentCharacterPreview={activeChar}
        onSelectCharacter={vi.fn()}
        onRequestNewCharacter={vi.fn()}
        onRequestEditCharacter={vi.fn()}
        onRequestDeleteCharacter={vi.fn()}
        onOpenPlans={vi.fn()}
      />,
    );

    expect(screen.queryByText('Soul:')).not.toBeInTheDocument();
    expect(screen.getByTestId('paperdoll-cap-value')).toHaveTextContent('3.890');

    // Open helmet picker from empty Paperdoll slot
    await user.click(screen.getByRole('button', { name: 'Capacete: Slot vazio' }));

    const dialog = screen.getByRole('dialog', { name: 'Escolher Capacete' });
    expect(dialog).toBeInTheDocument();

    const searchInput = within(dialog).getByPlaceholderText(/Buscar por nome/i);
    await user.type(searchInput, 'Falcon Circlet');

    await user.click(within(dialog).getByRole('button', { name: /Falcon Circlet/i }));

    // Modal closes, slot background texture appears, and Falcon Circlet appears in Inspector
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Falcon Circlet' })).toBeInTheDocument();
    expect(
      document.querySelector('img[src*="slot-bg.jpg"]'),
    ).toBeInTheDocument();
    assertRenderedLocalImagesExist();

    // Select Forge Tier 2 -> Momentum 4.05%
    await user.click(screen.getByRole('button', { name: '2' }));
    expect(screen.getByText('Momentum 4.05%')).toBeInTheDocument();

    // Add Epiphany (ML +4 at Tier III) in Slot 1
    const imbSelect = screen.getByLabelText('Slot 1');
    await user.selectOptions(imbSelect, 'epiphany');

    // Summary now reflects Armor 8 and ML +6 (2 from item + 4 from Epiphany III)
    expect(screen.getByText('+6')).toBeInTheDocument();

    // Apply bonuses to Dano & Rotação
    await user.click(
      screen.getByRole('button', { name: /Aplicar bônus no Dano & Rotação/i }),
    );
    expect(onChangeCombatStats).toHaveBeenCalledTimes(1);
    expect(onChangeCombatStats).toHaveBeenLastCalledWith(
      expect.objectContaining({
        magicLevel: 101,
      }),
    );

    // Clear ONLY the helmet slot directly from the Paperdoll slot button
    await user.click(
      screen.getByRole('button', { name: 'Desequipar slot: Capacete' }),
    );
    expect(
      screen.getByRole('button', { name: 'Capacete: Slot vazio' }),
    ).toBeInTheDocument();
    expect(
      document.querySelector('img[src*="slot-bg.jpg"]'),
    ).not.toBeInTheDocument();
    assertRenderedLocalImagesExist();
  });

  it('switches creature defense presets and fetches Bestiary data via /api/creatures', async () => {
    const user = userEvent.setup();
    const baseStats = {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'ek' as const,
      level: 500,
    };
    const activeChar = characterFromCombatStats(baseStats, 'global', 1, 'EK Main');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        creatures: {
          hellhound: {
            name: 'hellhound',
            canonicalName: 'Hellhound',
            hp: 7500,
            exp: 5440,
            maxDmg: 2400,
            sensitivities: {},
            found: true,
          },
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithI18n(
      <EquipmentBuilder
        combatStats={baseStats}
        onChangeCombatStats={vi.fn()}
        onNavigateToSpells={vi.fn()}
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        characters={[activeChar]}
        activeCharacterSlot={activeChar.slotId}
        currentCharacterPreview={activeChar}
        onSelectCharacter={vi.fn()}
        onRequestNewCharacter={vi.fn()}
        onRequestEditCharacter={vi.fn()}
        onRequestDeleteCharacter={vi.fn()}
        onOpenPlans={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Rotten Golem' }));
    const maxDmgInput = screen.getByLabelText('Dano máx. da criatura') as HTMLInputElement;
    expect(maxDmgInput.value).toBe('1950');

    const bestiaryInput = screen.getByPlaceholderText(/Cobra Bastion/i);
    await user.type(bestiaryInput, 'Hellhound');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(fetchMock).toHaveBeenCalledWith('/api/creatures?names=Hellhound');
    expect(await screen.findByText(/Bestiário: Hellhound/i)).toBeInTheDocument();
    expect(maxDmgInput.value).toBe('2400');
  });

  it('equips Falcon Plate via paperdoll armor picker and computes Ruse & Vampirism', async () => {
    const user = userEvent.setup();
    const baseStats = {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'ek' as const,
      level: 400,
    };
    const activeChar = characterFromCombatStats(baseStats, 'global', 1, 'EK Tank');

    renderWithI18n(
      <EquipmentBuilder
        combatStats={baseStats}
        onChangeCombatStats={vi.fn()}
        onNavigateToSpells={vi.fn()}
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        characters={[activeChar]}
        activeCharacterSlot={activeChar.slotId}
        currentCharacterPreview={activeChar}
        onSelectCharacter={vi.fn()}
        onRequestNewCharacter={vi.fn()}
        onRequestEditCharacter={vi.fn()}
        onRequestDeleteCharacter={vi.fn()}
        onOpenPlans={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Armadura: Slot vazio' }));

    const dialog = screen.getByRole('dialog', { name: 'Escolher Armadura' });
    const searchInput = within(dialog).getByPlaceholderText(/Buscar por nome/i);
    await user.type(searchInput, 'Falcon Plate');
    await user.click(within(dialog).getByRole('button', { name: /Falcon Plate/i }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Falcon Plate' })).toBeInTheDocument();
    expect(
      document.querySelector('img[src*="slot-bg.jpg"]'),
    ).toBeInTheDocument();
    assertRenderedLocalImagesExist();

    // Select Forge Tier 2 -> Ruse 4.05%
    await user.click(screen.getByRole('button', { name: '2' }));
    expect(screen.getByText('Ruse 4.05%')).toBeInTheDocument();

    // Add Vampirism III (Life Leech +25%)
    const imbSelect = screen.getByLabelText('Slot 1');
    await user.selectOptions(imbSelect, 'vampirism');
    expect(screen.getByText('+25%')).toBeInTheDocument();
    expect(screen.getByText('+12%')).toBeInTheDocument();
  });

  it('equips weapon & ring from curated catalogs with pending-sprite fallback, blocks shield on 2H, and syncs weapon attack to combat', async () => {
    const user = userEvent.setup();
    const onChangeCombatStats = vi.fn();
    const baseStats = {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'ek' as const,
      level: 500,
      meleeSkill: 110,
      weaponAttack: 48,
      knightWeaponMode: 'physical' as const,
      knightWeaponElement: 'Fire' as const,
    };
    const activeChar = characterFromCombatStats(baseStats, 'global', 1, 'EK Sword');

    renderWithI18n(
      <EquipmentBuilder
        combatStats={baseStats}
        onChangeCombatStats={onChangeCombatStats}
        onNavigateToSpells={vi.fn()}
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        characters={[activeChar]}
        activeCharacterSlot={activeChar.slotId}
        currentCharacterPreview={activeChar}
        onSelectCharacter={vi.fn()}
        onRequestNewCharacter={vi.fn()}
        onRequestEditCharacter={vi.fn()}
        onRequestDeleteCharacter={vi.fn()}
        onOpenPlans={vi.fn()}
      />,
    );

    // 1. Equip Falcon Shield
    await user.click(screen.getByRole('button', { name: 'Escudo / Spellbook: Slot vazio' }));
    const shieldDialog = screen.getByRole('dialog', { name: 'Escolher Escudo / Spellbook' });
    await user.type(within(shieldDialog).getByPlaceholderText(/Buscar por nome/i), 'Falcon Shield');
    await user.click(within(shieldDialog).getByRole('button', { name: /Falcon Shield/i }));
    expect(screen.getByRole('heading', { name: 'Falcon Shield' })).toBeInTheDocument();
    assertRenderedLocalImagesExist();

    // 2. Equip 2H Soulshredder -> clears Falcon Shield and locks shield slot
    await user.click(screen.getByRole('button', { name: 'Arma: Slot vazio' }));
    const weaponDialog = screen.getByRole('dialog', { name: 'Escolher Arma' });
    await user.type(within(weaponDialog).getByPlaceholderText(/Buscar por nome/i), 'Soulshredder');
    await user.click(within(weaponDialog).getByRole('button', { name: /Soulshredder/i }));

    expect(screen.getByRole('heading', { name: 'Soulshredder' })).toBeInTheDocument();
    expect(screen.getAllByText('S/ arte').length).toBeGreaterThan(0);
    expect(
      screen.getByRole('button', { name: 'Escudo / Spellbook: Bloq.' }),
    ).toBeInTheDocument();
    assertRenderedLocalImagesExist();

    // 3. Equip Prismatic Ring and check consumable hourly cost in Inspector & Summary
    await user.click(screen.getByRole('button', { name: 'Anel: Slot vazio' }));
    const ringDialog = screen.getByRole('dialog', { name: 'Escolher Anel' });
    await user.type(within(ringDialog).getByPlaceholderText(/Buscar por nome/i), 'Prismatic Ring');
    await user.click(within(ringDialog).getByRole('button', { name: /Prismatic Ring/i }));
    expect(screen.getByRole('heading', { name: 'Prismatic Ring' })).toBeInTheDocument();
    expect(screen.getByLabelText('Preço unitário (gp)')).toHaveValue(45000);
    assertRenderedLocalImagesExist();

    // 4. Push bonuses + weapon stats to Dano & Rotação
    await user.click(
      screen.getByRole('button', { name: /Aplicar bônus no Dano & Rotação/i }),
    );
    expect(onChangeCombatStats).toHaveBeenLastCalledWith(
      expect.objectContaining({
        meleeSkill: 114,
        weaponAttack: 57,
        knightWeaponMode: 'elemental-100',
        knightWeaponElement: 'Ice',
      }),
    );
  });

  it('displays next item recommendations, empty slot alerts, focus toggles, skip/restore, and 1-click equip', async () => {
    const user = userEvent.setup();
    const baseStats = {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'ek' as const,
      level: 400,
    };
    const activeChar = characterFromCombatStats(baseStats, 'global', 1, 'EK Progress');

    renderWithI18n(
      <EquipmentBuilder
        combatStats={baseStats}
        onChangeCombatStats={vi.fn()}
        onNavigateToSpells={vi.fn()}
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        characters={[activeChar]}
        activeCharacterSlot={activeChar.slotId}
        currentCharacterPreview={activeChar}
        onSelectCharacter={vi.fn()}
        onRequestNewCharacter={vi.fn()}
        onRequestEditCharacter={vi.fn()}
        onRequestDeleteCharacter={vi.fn()}
        onOpenPlans={vi.fn()}
      />,
    );

    const advisorSection = screen.getByRole('region', {
      name: 'Indicação de Próximo Item (Upgrade)',
    });
    expect(within(advisorSection).getByText(/Slots de combate vazios/i)).toBeInTheDocument();
    expect(within(advisorSection).getByText(/Equipe pelo menos 1 item de combate/i)).toBeInTheDocument();

    // Use the empty-slot shortcut button in the advisor to equip Boots of Haste
    await user.click(within(advisorSection).getByRole('button', { name: 'Equipar Botas' }));
    const bootsDialog = screen.getByRole('dialog', { name: 'Escolher Botas' });
    await user.type(within(bootsDialog).getByPlaceholderText(/Buscar por nome/i), 'Boots of Haste');
    await user.click(within(bootsDialog).getByRole('button', { name: /Boots of Haste/i }));

    // Now the advisor identifies Boots as anchor weakest link with Próximo Item Realista + Melhor para o Level 400
    expect(within(advisorSection).getByText('Próximo Item Realista')).toBeInTheDocument();
    expect(within(advisorSection).getByText('Melhor para o Level 400')).toBeInTheDocument();

    // Both suggestion cards expose a compare icon button opening the attribute comparison modal
    const compareButtons = within(advisorSection).getAllByRole('button', {
      name: /Comparar com equipado:/i,
    });
    expect(compareButtons).toHaveLength(2);
    await user.click(compareButtons[0]);
    const compareDialog1 = screen.getByRole('dialog', { name: 'Comparação de Atributos' });
    expect(within(compareDialog1).getByText('Boots of Haste')).toBeInTheDocument();

    // "Só diferenças" is selected by default and rendered before "Mostrar todos"
    const diffOnlyBtn = within(compareDialog1).getByRole('button', { name: 'Só diferenças' });
    const showAllBtn = within(compareDialog1).getByRole('button', { name: 'Mostrar todos' });
    expect(diffOnlyBtn).toHaveAttribute('aria-pressed', 'true');
    expect(showAllBtn).toHaveAttribute('aria-pressed', 'false');
    expect(
      Boolean(diffOnlyBtn.compareDocumentPosition(showAllBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    // Both items have Level 0, so it is hidden when "Só diferenças" is active
    expect(within(compareDialog1).queryByText('Level mínimo')).not.toBeInTheDocument();

    await user.click(showAllBtn);
    expect(showAllBtn).toHaveAttribute('aria-pressed', 'true');
    expect(within(compareDialog1).getByText('Level mínimo')).toBeInTheDocument();
    await user.click(diffOnlyBtn);
    expect(diffOnlyBtn).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Comparação de Atributos' })).not.toBeInTheDocument();

    await user.click(compareButtons[1]);
    const compareDialog2 = screen.getByRole('dialog', { name: 'Comparação de Atributos' });
    expect(within(compareDialog2).getByText('Boots of Haste')).toBeInTheDocument();
    await user.click(within(compareDialog2).getAllByRole('button', { name: 'Fechar' })[1]);
    expect(screen.queryByRole('dialog', { name: 'Comparação de Atributos' })).not.toBeInTheDocument();

    // Inspeção & Aprimoramentos also shows next upgrade and BIS for the selected equipped slot
    const inspectorUpgrades = screen.getByTestId('inspector-slot-upgrades');
    expect(within(inspectorUpgrades).getByText(/Upgrades para este slot/i)).toBeInTheDocument();
    expect(within(inspectorUpgrades).getByText('Próximo Item Realista')).toBeInTheDocument();
    expect(within(inspectorUpgrades).getByText('Melhor para o Level 400')).toBeInTheDocument();
    const inspectorCompareButtons = within(inspectorUpgrades).getAllByRole('button', {
      name: /Comparar com equipado:/i,
    });
    expect(inspectorCompareButtons).toHaveLength(2);
    await user.click(inspectorCompareButtons[0]);
    const inspectorCompareDialog = screen.getByRole('dialog', {
      name: 'Comparação de Atributos',
    });
    expect(
      within(inspectorCompareDialog).getByRole('button', { name: 'Só diferenças' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Comparação de Atributos' })).not.toBeInTheDocument();

    // Switch priority focus to Cura & Sustain and Solo/Grupo
    await user.click(within(advisorSection).getByRole('button', { name: 'Cura & Sustain' }));
    await user.click(within(advisorSection).getByRole('button', { name: 'Grupo (PT)' }));
    await user.click(within(advisorSection).getByRole('button', { name: 'Ataque' }));

    // Skip an item and verify restore button appears
    const skipButtons = within(advisorSection).getAllByRole('button', { name: 'Pular item' });
    await user.click(skipButtons[0]);
    expect(within(advisorSection).getByText(/1 item\(ns\) ignorado\(s\)/i)).toBeInTheDocument();
    await user.click(within(advisorSection).getByRole('button', { name: 'Restaurar pulados' }));
    expect(within(advisorSection).queryByText(/ignorado\(s\)/i)).not.toBeInTheDocument();

    // Equip recommended next item in 1 click
    const equipButtons = within(advisorSection).getAllByRole('button', { name: 'Equipar no set' });
    await user.click(equipButtons[0]);
    expect(screen.queryByRole('heading', { name: 'Boots of Haste' })).not.toBeInTheDocument();
  });

  it('asks Paladin to choose Bow or Crossbow and never recommends melee weapons in Defense focus', async () => {
    const user = userEvent.setup();
    const baseStats = {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'rp' as const,
      level: 203,
      distanceSkill: 105,
    };
    const activeChar = characterFromCombatStats(baseStats, 'global', 1, 'RP Defense Check');

    renderWithI18n(
      <EquipmentBuilder
        combatStats={baseStats}
        onChangeCombatStats={vi.fn()}
        onNavigateToSpells={vi.fn()}
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        characters={[activeChar]}
        activeCharacterSlot={activeChar.slotId}
        currentCharacterPreview={activeChar}
        onSelectCharacter={vi.fn()}
        onRequestNewCharacter={vi.fn()}
        onRequestEditCharacter={vi.fn()}
        onRequestDeleteCharacter={vi.fn()}
        onOpenPlans={vi.fn()}
      />,
    );

    const advisorSection = screen.getByRole('region', {
      name: 'Indicação de Próximo Item (Upgrade)',
    });

    // Explicitly asks Paladin which weapon type they use (Bow or Crossbow)
    expect(within(advisorSection).getByText('Qual arma você usa?')).toBeInTheDocument();
    const bowBtn = within(advisorSection).getByRole('button', { name: 'Bow' });
    const crossbowBtn = within(advisorSection).getByRole('button', { name: 'Crossbow' });
    expect(bowBtn).toHaveAttribute('aria-pressed', 'true');
    expect(crossbowBtn).toHaveAttribute('aria-pressed', 'false');

    // Equip Composite Hornbow via picker
    await user.click(screen.getByRole('button', { name: 'Arma: Slot vazio' }));
    const weaponDialog = screen.getByRole('dialog', { name: 'Escolher Arma' });
    await user.type(within(weaponDialog).getByPlaceholderText(/Buscar por nome/i), 'Composite Hornbow');
    await user.click(within(weaponDialog).getByRole('button', { name: /Composite Hornbow/i }));

    // In Defense mode, must NOT recommend Heavy Trident or Unliving Demonbone
    expect(within(advisorSection).queryByText('Heavy Trident')).not.toBeInTheDocument();
    expect(within(advisorSection).queryByText('Unliving Demonbone')).not.toBeInTheDocument();

    // Switching to Crossbow updates active button and recommendations
    await user.click(crossbowBtn);
    expect(crossbowBtn).toHaveAttribute('aria-pressed', 'true');
    expect(bowBtn).toHaveAttribute('aria-pressed', 'false');
    expect(within(advisorSection).queryByText('Heavy Trident')).not.toBeInTheDocument();
  });
});
