export type ThemeId =
  | 'obsidian-gold'
  | 'midnight-slate'
  | 'amoled-black'
  | 'clean-daylight';

export interface ThemeOption {
  id: ThemeId;
  label: string;
  dropdownLabel: string;
  isDark: boolean;
  swatchColor: string;
  swatchBorder?: string;
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'obsidian-gold',
    label: 'Obsidian Gold',
    dropdownLabel: 'Obsidian Gold (Padrão)',
    isDark: true,
    swatchColor: '#D4A24C',
  },
  {
    id: 'midnight-slate',
    label: 'Midnight Slate',
    dropdownLabel: 'Midnight Slate',
    isDark: true,
    swatchColor: '#38BDF8',
  },
  {
    id: 'amoled-black',
    label: 'AMOLED Black',
    dropdownLabel: 'AMOLED Black',
    isDark: true,
    swatchColor: '#000000',
    swatchBorder: '#334155',
  },
  {
    id: 'clean-daylight',
    label: 'Clean Daylight',
    dropdownLabel: 'Clean Daylight',
    isDark: false,
    swatchColor: '#F6F7F9',
    swatchBorder: '#9CA3AF',
  },
];

export type ServerPresetId = 'global' | 'rubinot' | 'custom';

export interface ServerPresetOption {
  id: ServerPresetId;
  label: string;
  mobileLabel: string;
  defaultMultiplierPct: number;
}

export const SERVER_PRESETS: ServerPresetOption[] = [
  {
    id: 'global',
    label: 'Tibia Global 100%',
    mobileLabel: 'Global 100%',
    defaultMultiplierPct: 100,
  },
  {
    id: 'rubinot',
    label: 'RubinOT',
    mobileLabel: 'RubinOT',
    defaultMultiplierPct: 100,
  },
  {
    id: 'custom',
    label: 'Custom',
    mobileLabel: 'Custom',
    defaultMultiplierPct: 100,
  },
];
