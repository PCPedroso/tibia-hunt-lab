import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SuppliesLab } from '@/components/SuppliesLab';
import { PLAN_LIMITS } from '@/lib/plans';
import { DEFAULT_POTIONS } from '@/lib/potions';
import { renderWithI18n } from '@/tests/test-utils';

function renderSuppliesLab(overrides?: Partial<React.ComponentProps<typeof SuppliesLab>>) {
  const props: React.ComponentProps<typeof SuppliesLab> = {
    potions: DEFAULT_POTIONS,
    onUpdatePotion: vi.fn(),
    onRemoveCustomPotion: vi.fn(),
    onResetDefaults: vi.fn(),
    onOpenNewPotionModal: vi.fn(),
    isSignedIn: true,
    plan: PLAN_LIMITS.pro,
    simulations: [],
    onSaveSimulation: vi.fn().mockResolvedValue(undefined),
    onDeleteSimulation: vi.fn().mockResolvedValue(undefined),
    onRequireAuth: vi.fn(),
    onOpenPlans: vi.fn(),
    ...overrides,
  };
  return { ...renderWithI18n(<SuppliesLab {...props} />), props };
}

describe('SuppliesLab', () => {
  it('updates batch calculation and applies custom unit price to the potion table', async () => {
    const user = userEvent.setup();
    const { props } = renderSuppliesLab();

    await user.click(screen.getByRole('tab', { name: /Poções/i }));

    const unitPriceInput = screen.getByLabelText('Preço Unitário (gp)');
    fireEvent.change(unitPriceInput, { target: { value: '180' } });

    expect(screen.getByText(/Valor difere da tabela atual/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Aplicar preço na tabela' }));

    expect(props.onUpdatePotion).toHaveBeenCalledWith('great-mana-potion', {
      priceGp: 180,
    });
    expect(screen.getByText(/Preço de GMP atualizado\./i)).toBeInTheDocument();
  });

  it('filters potions in NPC/Market table, resets defaults, and switches cap simulator modes', async () => {
    const user = userEvent.setup();
    const { props } = renderSuppliesLab();

    await user.click(screen.getByRole('tab', { name: /Poções/i }));

    await user.click(
      screen.getByRole('tab', { name: /Comparativo NPC\/Market|NPC \/ Market/i }),
    );

    const searchInput = screen.getByPlaceholderText('Buscar poção (ex: Ultimate Mana)...');
    await user.type(searchInput, 'inexistente-xyz');
    expect(
      screen.getByText('Nenhuma poção encontrada com os filtros atuais.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(screen.getAllByText('Ultimate Mana Potion').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Reset NPC' }));
    expect(props.onResetDefaults).toHaveBeenCalledTimes(1);

    const activeInputs = screen.getAllByLabelText('Preço ativo para Great Mana Potion');
    fireEvent.change(activeInputs[0], { target: { value: '165' } });
    expect(props.onUpdatePotion).toHaveBeenCalledWith('great-mana-potion', {
      priceGp: 165,
    });

    await user.click(
      screen.getByRole('tab', { name: /Simulador de Carga\/Cap|Carga \/ Cap/i }),
    );
    expect(screen.getByLabelText('Capacidade livre (oz):')).toBeInTheDocument();
    expect(screen.getAllByText('Máximo na Cap')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Por Meta (pts)' }));
    expect(screen.getByLabelText('Meta (pts):')).toBeInTheDocument();
    expect(screen.getAllByText('Frascos Necessários')).toHaveLength(2);
  });
});
