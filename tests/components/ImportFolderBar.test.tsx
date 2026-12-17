import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ImportFolderBar } from '@/components/ImportFolderBar';
import {
  RUBINOT_DEFAULT_HUNT_SESSION_PATH,
  RUBINOT_DEFAULT_IMAGES_PATH,
} from '@/lib/importFolders';
import {
  readUserSettingsFromStorage,
  updateUserSettingsInStorage,
} from '@/lib/userSettings';
import { renderWithI18n } from '@/tests/test-utils';

describe('ImportFolderBar', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('asks to set default folder when blank (Variation 1) and persists upon confirmation', async () => {
    const user = userEvent.setup();
    const onSelectFile = vi.fn();

    renderWithI18n(<ImportFolderBar kind="images" onSelectFile={onSelectFile} />);

    expect(screen.getByText('Nenhuma pasta padrão definida nas Configurações.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Usar outro caminho/i }));
    await user.type(
      screen.getByLabelText(/Ou informe\/cole outro caminho/i),
      'D:\\TibiaPrints\\Custom',
    );
    await user.click(screen.getByRole('button', { name: 'Usar este caminho' }));

    expect(await screen.findByText('Definir como pasta padrão?')).toBeInTheDocument();
    expect(screen.getByText(/Você pode alterar isso a qualquer momento em Configurações/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sim, definir como padrão' }));

    await waitFor(() =>
      expect(readUserSettingsFromStorage().defaultImageImportFolder).toBe('D:\\TibiaPrints\\Custom'),
    );
  });

  it('asks to update when different from configured (Variation 2) and ignores prompt when same (Variation 3)', async () => {
    const user = userEvent.setup();
    updateUserSettingsInStorage({
      defaultImageImportFolder: RUBINOT_DEFAULT_IMAGES_PATH,
      defaultHuntSessionImportFolder: RUBINOT_DEFAULT_HUNT_SESSION_PATH,
    });

    renderWithI18n(<ImportFolderBar kind="images" onSelectFile={vi.fn()} />);

    // Variation 3: exact same path -> no prompt
    await user.click(screen.getByRole('button', { name: /Usar outro caminho/i }));
    const input = screen.getByLabelText(/Ou informe\/cole outro caminho/i);
    await user.type(input, RUBINOT_DEFAULT_IMAGES_PATH);
    await user.click(screen.getByRole('button', { name: 'Usar este caminho' }));
    expect(screen.queryByText('Atualizar pasta padrão?')).not.toBeInTheDocument();

    // Variation 2: different path -> prompt update, and keep-once preserves current default
    await user.clear(input);
    await user.type(input, 'D:\\OtherPrints');
    await user.click(screen.getByRole('button', { name: 'Usar este caminho' }));
    expect(await screen.findByText('Atualizar pasta padrão?')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Não, usar só desta vez' }));
    expect(readUserSettingsFromStorage().defaultImageImportFolder).toBe(RUBINOT_DEFAULT_IMAGES_PATH);
  });

  it('blocks collision when chosen path matches the other import type folder (Variation 4)', async () => {
    const user = userEvent.setup();
    updateUserSettingsInStorage({
      defaultImageImportFolder: '',
      defaultHuntSessionImportFolder: RUBINOT_DEFAULT_HUNT_SESSION_PATH,
    });

    renderWithI18n(<ImportFolderBar kind="images" onSelectFile={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /Usar outro caminho/i }));
    await user.type(
      screen.getByLabelText(/Ou informe\/cole outro caminho/i),
      RUBINOT_DEFAULT_HUNT_SESSION_PATH,
    );
    await user.click(screen.getByRole('button', { name: 'Usar este caminho' }));

    expect(
      await screen.findByText(/Imagens e Hunting_Session devem estar em pastas diferentes/i),
    ).toBeInTheDocument();
    expect(screen.queryByText('Definir como pasta padrão?')).not.toBeInTheDocument();
    expect(readUserSettingsFromStorage().defaultImageImportFolder).toBe('');
  });

  it('lists compatible files when picking a folder via webkitdirectory fallback and passes clicked file', async () => {
    const user = userEvent.setup();
    const onSelectFile = vi.fn();

    renderWithI18n(<ImportFolderBar kind="huntSession" onSelectFile={onSelectFile} />);

    await user.click(screen.getByRole('button', { name: /Usar outro caminho/i }));

    const dirInput = screen.getByTestId('import-folder-dir-huntSession') as HTMLInputElement;
    const jsonFile = new File(['{}'], 'Hunting_Session_Test.json', { type: 'application/json' });
    Object.defineProperty(jsonFile, 'webkitRelativePath', {
      value: 'bin/Hunting_Session_Test.json',
    });

    await user.upload(dirInput, jsonFile);

    expect(await screen.findByText('Definir como pasta padrão?')).toBeInTheDocument();
    const fileBtn = await screen.findByRole('button', { name: 'Hunting_Session_Test.json' });
    await user.click(fileBtn);
    expect(onSelectFile).toHaveBeenCalledWith(jsonFile);
  });
});
