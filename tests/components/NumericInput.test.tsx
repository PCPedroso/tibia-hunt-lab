import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NumericInput } from '@/components/NumericInput';

function ControlledHost({
  initial = 102,
  min = 10,
  max,
  fallbackValue = 10,
  integerOnly = true,
  onCommit,
}: {
  initial?: number;
  min?: number;
  max?: number;
  fallbackValue?: number;
  integerOnly?: boolean;
  onCommit?: (val: number) => void;
}) {
  const [val, setVal] = useState(initial);
  return (
    <div>
      <NumericInput
        aria-label="numeric-test"
        value={val}
        min={min}
        max={max}
        fallbackValue={fallbackValue}
        integerOnly={integerOnly}
        onValueChange={(next) => {
          setVal(next);
          onCommit?.(next);
        }}
      />
      <button type="button" onClick={() => setVal(initial)}>
        Reset external
      </button>
      <span data-testid="committed">{val}</span>
    </div>
  );
}

describe('NumericInput', () => {
  it('allows clearing and typing multi-digit values above min without mid-typing jumps', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<ControlledHost initial={102} min={10} fallbackValue={10} onCommit={onCommit} />);

    const input = screen.getByLabelText('numeric-test') as HTMLInputElement;
    expect(input.value).toBe('102');

    await user.clear(input);
    expect(input.value).toBe('');

    await user.type(input, '8');
    expect(input.value).toBe('8');

    await user.type(input, '5');
    expect(input.value).toBe('85');
    expect(screen.getByTestId('committed').textContent).toBe('85');
    expect(onCommit).toHaveBeenLastCalledWith(85);
  });

  it('clamps to [min, max] or restores fallbackValue only on blur', async () => {
    const user = userEvent.setup();
    render(<ControlledHost initial={100} min={10} max={300} fallbackValue={100} />);

    const input = screen.getByLabelText('numeric-test') as HTMLInputElement;

    await user.clear(input);
    expect(input.value).toBe('');
    await user.tab();
    expect(input.value).toBe('100');
    expect(screen.getByTestId('committed').textContent).toBe('100');

    await user.clear(input);
    await user.type(input, '5');
    expect(input.value).toBe('5');
    await user.tab();
    expect(input.value).toBe('10');
    expect(screen.getByTestId('committed').textContent).toBe('10');

    await user.clear(input);
    await user.type(input, '999');
    expect(input.value).toBe('999');
    await user.tab();
    expect(input.value).toBe('300');
    expect(screen.getByTestId('committed').textContent).toBe('300');
  });

  it('supports decimal editing with comma or dot without breaking intermediate states', async () => {
    const user = userEvent.setup();
    render(
      <ControlledHost
        initial={0.88}
        min={0}
        max={80}
        fallbackValue={0}
        integerOnly={false}
      />,
    );

    const input = screen.getByLabelText('numeric-test') as HTMLInputElement;
    await user.clear(input);
    await user.type(input, '12,5');
    expect(input.value).toBe('12,5');
    expect(screen.getByTestId('committed').textContent).toBe('12.5');

    await user.tab();
    expect(input.value).toBe('12.5');
  });

  it('syncs immediately when parent updates value externally while unfocused', async () => {
    const user = userEvent.setup();
    render(<ControlledHost initial={102} min={10} fallbackValue={10} />);

    const input = screen.getByLabelText('numeric-test') as HTMLInputElement;
    await user.clear(input);
    await user.type(input, '75');
    await user.tab();
    expect(input.value).toBe('75');

    await user.click(screen.getByRole('button', { name: 'Reset external' }));
    expect(input.value).toBe('102');
  });
});
