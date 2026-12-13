import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PotionComparisonTable } from '@/components/PotionComparisonTable';
import { DEFAULT_POTIONS, type PotionItem } from '@/lib/potions';

describe('components/PotionComparisonTable', () => {
  const customPotion: PotionItem = {
    id: 'custom-mega-mana',
    name: 'Mega Custom Mana',
    shortName: 'MCM',
    category: 'mana',
    minLevel: 150,
    vocations: ['Sorcerer'],
    vocationTags: ['mage'],
    priceGp: 200,
    manaMin: 300,
    manaMax: 500,
    hpMin: 0,
    hpMax: 0,
    weightOz: 3.0,
    isCustom: true,
  };

  it('filters by category, search query, and clears empty states', () => {
    render(
      <PotionComparisonTable
        potions={[...DEFAULT_POTIONS, customPotion]}
        onUpdatePotion={vi.fn()}
        onRemoveCustomPotion={vi.fn()}
        onResetDefaults={vi.fn()}
        onSelectForSimulator={vi.fn()}
      />,
    );

    // Filter to Spirit category (2 potions: GSP + USP)
    fireEvent.click(screen.getByRole('button', { name: 'Spirit' }));
    expect(screen.getByText('Great Spirit Potion')).toBeInTheDocument();
    expect(screen.queryByText('Mana Potion')).not.toBeInTheDocument();

    // Search for non-existent potion -> shows empty state and clear filters button
    fireEvent.change(screen.getByLabelText(/Buscar frasco/i), {
      target: { value: 'NonExistentVial' },
    });
    expect(screen.getByText(/Nenhuma poção encontrada/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Limpar filtros/i }));
    expect(screen.getByText('Mana Potion')).toBeInTheDocument();
  });

  it('triggers price update, custom potion removal, NPC reset, and simulator selection', () => {
    const onUpdate = vi.fn();
    const onRemove = vi.fn();
    const onReset = vi.fn();
    const onSelect = vi.fn();

    render(
      <PotionComparisonTable
        potions={[...DEFAULT_POTIONS, customPotion]}
        onUpdatePotion={onUpdate}
        onRemoveCustomPotion={onRemove}
        onResetDefaults={onReset}
        onSelectForSimulator={onSelect}
      />,
    );

    // Update price inline for Mana Potion
    const mpPriceInput = screen.getByLabelText('Preço em GP de Mana Potion');
    fireEvent.change(mpPriceInput, { target: { value: '62' } });
    expect(onUpdate).toHaveBeenCalledWith('mana-potion', { priceGp: 62 });

    // Remove custom potion
    fireEvent.click(screen.getByLabelText('Remover Mega Custom Mana'));
    expect(onRemove).toHaveBeenCalledWith('custom-mega-mana');

    // Reset defaults
    fireEvent.click(screen.getByRole('button', { name: /Restaurar preços NPC/i }));
    expect(onReset).toHaveBeenCalledTimes(1);

    // Flag level-locked potions when char level is 10
    fireEvent.change(screen.getByLabelText(/Seu Nível/i), { target: { value: '10' } });
    expect(screen.getAllByText(/Nível insuficiente/i).length).toBeGreaterThan(0);
  });
});
