import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AddCustomPotionModal } from '@/components/AddCustomPotionModal';
import { renderWithI18n } from '@/tests/test-utils';

describe('AddCustomPotionModal', () => {
  it('returns null when closed and validates empty name or zero recovery when open', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onAddPotion = vi.fn();

    const { rerender } = renderWithI18n(
      <AddCustomPotionModal isOpen={false} onClose={onClose} onAddPotion={onAddPotion} />,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    rerender(
      <AddCustomPotionModal isOpen={true} onClose={onClose} onAddPotion={onAddPotion} />,
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Adicionar poção' }));
    expect(screen.getByText('Informe o nome da poção ou suprimento.')).toBeInTheDocument();
    expect(onAddPotion).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Nome do frasco / item'), 'Elixir Zero');
    fireEvent.change(screen.getByLabelText('Mana máxima'), { target: { value: '0' } });
    await user.click(screen.getByRole('button', { name: 'Adicionar poção' }));

    expect(
      screen.getByText('A recuperação média de mana ou vida precisa ser maior que zero.'),
    ).toBeInTheDocument();
    expect(onAddPotion).not.toHaveBeenCalled();
  });

  it('switches category inputs and submits custom spirit potion then closes', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onAddPotion = vi.fn();

    renderWithI18n(
      <AddCustomPotionModal isOpen={true} onClose={onClose} onAddPotion={onAddPotion} />,
    );

    expect(screen.getByLabelText('Mana mínima')).toBeInTheDocument();
    expect(screen.queryByLabelText('Vida mínima')).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Categoria'), 'health');
    expect(screen.queryByLabelText('Mana mínima')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Vida mínima')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Categoria'), 'spirit');
    expect(screen.getByLabelText('Mana mínima')).toBeInTheDocument();
    expect(screen.getByLabelText('Vida mínima')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Nome do frasco / item'), 'Rubinot Elixir');
    fireEvent.change(screen.getByLabelText('Preço (gp)'), { target: { value: '450' } });
    fireEvent.change(screen.getByLabelText('Peso (oz)'), { target: { value: '3.5' } });
    fireEvent.change(screen.getByLabelText('Nível mínimo'), { target: { value: '200' } });

    await user.click(screen.getByRole('button', { name: 'Adicionar poção' }));

    expect(onAddPotion).toHaveBeenCalledTimes(1);
    expect(onAddPotion).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Rubinot Elixir',
        shortName: 'RUBINO',
        category: 'spirit',
        priceGp: 450,
        weightOz: 3.5,
        minLevel: 200,
        manaMin: 100,
        manaMax: 200,
        hpMin: 250,
        hpMax: 350,
        isCustom: true,
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
