import React from 'react';
import { render, type RenderOptions } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n/context';
import type { LocaleId } from '@/lib/i18n/types';

export function renderWithI18n(
  ui: React.ReactElement,
  options?: RenderOptions & { locale?: LocaleId },
) {
  const { locale = 'pt-BR', ...renderOptions } = options ?? {};
  window.localStorage.setItem('thl-locale-v1', locale);

  function Wrapper({ children }: { children: React.ReactNode }) {
    return <I18nProvider>{children}</I18nProvider>;
  }

  return render(ui, { wrapper: Wrapper, ...renderOptions });
}
