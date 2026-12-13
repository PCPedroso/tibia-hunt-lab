import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QuickUnitCalculator } from '@/components/QuickUnitCalculator';
import { DEFAULT_POTIONS } from '@/lib/potions';

describe('components/QuickUnitCalculator', () => {
  it('renders initial mana potion math and switches between presets and input modes', () => {
    const onApply = vi.fn();
    const onSend = vi.fn();

    render(
      <QuickUnitCalculator
        potions={DEFAULT_POTIONS}
        onApplyToPotion={onApply}
        onSendToSimulator={onSend}
      />,
    );

    // Mana Potion default: 56 gp / 100 mana = 0,560 gp
    expect(screen.getAllByText(/0,560 gp/).length).toBeGreaterThan(0);

    // Click Strong Mana preset button
    fireEvent.click(screen.getByRole('button', { name: /Strong Mana \(108 gp\)/i }));
    // 108 / 150 = 0,720 gp
    expect(screen.getAllByText(/0,720 gp/).length).toBeGreaterThan(0);

    // Switch to average mode and change fixed average to 200
    fireEvent.click(screen.getByRole('button', { name: /Média fixa/i }));
    const avgInput = screen.getByLabelText(/Recuperação média/i);
    fireEvent.change(avgInput, { target: { value: '200' } });
    // 108 / 200 = 0,540 gp
    expect(screen.getAllByText(/0,540 gp/).length).toBeGreaterThan(0);

    // Apply to table & send to simulator callbacks
    fireEvent.click(screen.getByRole('button', { name: /Atualizar na tabela/i }));
    expect(onApply).toHaveBeenCalledWith('strong-mana-potion', {
      priceGp: 108,
      manaMin: 200,
      manaMax: 200,
    });

    fireEvent.click(screen.getByRole('button', { name: /Simular hunt com este frasco/i }));
    expect(onSend).toHaveBeenCalledWith('strong-mana-potion');
  });

  it('switches to health mode when selecting a health potion', () => {
    render(
      <QuickUnitCalculator
        potions={DEFAULT_POTIONS}
        onApplyToPotion={vi.fn()}
        onSendToSimulator={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Frasco base/i), {
      target: { value: 'ultimate-health-potion' },
    });
    expect(screen.getByText(/Custo por 1 ponto de Vida/i)).toBeInTheDocument();
  });
});
