import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { CharacterBar } from '@/components/CharacterBar';
import { DEFAULT_FREE_PLAN, PLAN_LIMITS } from '@/lib/plans';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';
import { characterFromCombatStats } from '@/lib/characters';
import { renderWithI18n } from '@/tests/test-utils';

describe('components/CharacterBar', () => {
  const char1 = characterFromCombatStats(DEFAULT_COMBAT_STATS, 'global', 1, 'Mage Main');
  const char2 = characterFromCombatStats(
    { ...DEFAULT_COMBAT_STATS, vocation: 'ek', level: 450, meleeSkill: 118 },
    'rubinot',
    2,
    'Knight Alt',
  );

  it('shows visitor local draft notice when signed out', () => {
    const onNew = vi.fn();
    const onPlans = vi.fn();

    renderWithI18n(
      <CharacterBar
        isSignedIn={false}
        plan={DEFAULT_FREE_PLAN}
        characters={[]}
        activeCharacterSlot="local"
        currentCharacterPreview={char1}
        onSelectCharacter={vi.fn()}
        onRequestNewCharacter={onNew}
        onRequestEditCharacter={vi.fn()}
        onRequestDeleteCharacter={vi.fn()}
        onOpenPlans={onPlans}
      />,
    );

    expect(screen.getByText(/Rascunho local/i)).toBeInTheDocument();
    expect(screen.getByText(/Mage Main/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Novo Personagem/i }));
    expect(onNew).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Planos/i }));
    expect(onPlans).toHaveBeenCalledTimes(1);
  });

  it('supports switching, editing, two-step deletion, and downgrade read-only badge', () => {
    const onSelect = vi.fn();
    const onEdit = vi.fn();
    const onDelete = vi.fn();

    renderWithI18n(
      <CharacterBar
        isSignedIn={true}
        plan={DEFAULT_FREE_PLAN} // max 1 -> char2 is read-only
        characters={[char1, char2]}
        activeCharacterSlot="slot_2"
        currentCharacterPreview={char2}
        onSelectCharacter={onSelect}
        onRequestNewCharacter={vi.fn()}
        onRequestEditCharacter={onEdit}
        onRequestDeleteCharacter={onDelete}
        onOpenPlans={vi.fn()}
      />,
    );

    // Active char2 is over free plan limit -> read-only badge + downgrade notice, no edit button
    expect(screen.getAllByText(/Somente leitura/i).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Editar/i })).not.toBeInTheDocument();

    // Two-step delete confirmation for slot_2
    fireEvent.click(screen.getByRole('button', { name: /Excluir personagem/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Excluir$/i }));
    expect(onDelete).toHaveBeenCalledWith('slot_2');

    // Switch back to slot_1
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'slot_1' } });
    expect(onSelect).toHaveBeenCalledWith('slot_1');

    // Verify edit works when active slot is within Pro quota
    renderWithI18n(
      <CharacterBar
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        characters={[char1, char2]}
        activeCharacterSlot="slot_1"
        currentCharacterPreview={char1}
        onSelectCharacter={onSelect}
        onRequestNewCharacter={vi.fn()}
        onRequestEditCharacter={onEdit}
        onRequestDeleteCharacter={onDelete}
        onOpenPlans={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Editar/i }));
    expect(onEdit).toHaveBeenCalledWith(char1);
  });
});
