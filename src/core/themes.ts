export type ThemeId =
  | 'pistachio'
  | 'emerald'
  | 'cobalt'
  | 'amber'
  | 'plum'
  | 'graphite'
  | 'pas';

export interface AppTheme {
  id: ThemeId;
  name: string;
  description?: string;
  swatch: string;
  swatchBorder?: string;
  special?: boolean;
  accent: string;
  accentHover: string;
  accentText: string;
  accentSoft: string;
  accentSoftHover: string;
  accentBorder: string;
  accentRgba: string;
  plotBg: string;
  plotHalo: string;
  gridColor: string;
  zeroLineColor: string;
  axisColor: string;
  labelColor: string;
  canvasMonoFont: string;
  canvasSansFont: string;
}

const DEFAULT_SANS = '"IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const DEFAULT_MONO = '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const COMIC_FONT = '"Comic Sans MS", "Comic Sans", "Pangolin", cursive, sans-serif';

export const APP_THEMES: AppTheme[] = [
  {
    id: 'pistachio',
    name: 'Фисташковый',
    description: 'По умолчанию',
    swatch: '#6EA83C',
    accent: '#5B8F31',
    accentHover: '#477224',
    accentText: '#446E22',
    accentSoft: '#F3F9EC',
    accentSoftHover: '#E4F1D5',
    accentBorder: '#C3DF9F',
    accentRgba: 'rgba(91, 143, 49, 0.12)',
    plotBg: '#FFFFFF',
    plotHalo: 'rgba(255, 255, 255, 0.88)',
    gridColor: '#E2E8F0',
    zeroLineColor: '#CBD5E1',
    axisColor: '#334155',
    labelColor: '#0F172A',
    canvasMonoFont: DEFAULT_MONO,
    canvasSansFont: DEFAULT_SANS,
  },
  {
    id: 'emerald',
    name: 'Изумрудный',
    swatch: '#1E6B3B',
    accent: '#1E6B3B',
    accentHover: '#16532D',
    accentText: '#16532D',
    accentSoft: '#F2F8F3',
    accentSoftHover: '#DFEFE2',
    accentBorder: '#BFE0C6',
    accentRgba: 'rgba(30, 107, 59, 0.10)',
    plotBg: '#FFFFFF',
    plotHalo: 'rgba(255, 255, 255, 0.88)',
    gridColor: '#E2E8F0',
    zeroLineColor: '#CBD5E1',
    axisColor: '#334155',
    labelColor: '#0F172A',
    canvasMonoFont: DEFAULT_MONO,
    canvasSansFont: DEFAULT_SANS,
  },
  {
    id: 'cobalt',
    name: 'Кобальтовый',
    swatch: '#1D5B9E',
    accent: '#1D5B9E',
    accentHover: '#16467C',
    accentText: '#16467C',
    accentSoft: '#EFF6FF',
    accentSoftHover: '#DBEAFE',
    accentBorder: '#BFDBFE',
    accentRgba: 'rgba(29, 91, 158, 0.10)',
    plotBg: '#FFFFFF',
    plotHalo: 'rgba(255, 255, 255, 0.88)',
    gridColor: '#E2E8F0',
    zeroLineColor: '#CBD5E1',
    axisColor: '#334155',
    labelColor: '#0F172A',
    canvasMonoFont: DEFAULT_MONO,
    canvasSansFont: DEFAULT_SANS,
  },
  {
    id: 'amber',
    name: 'Янтарный',
    swatch: '#B45309',
    accent: '#B45309',
    accentHover: '#92400E',
    accentText: '#92400E',
    accentSoft: '#FFFBEB',
    accentSoftHover: '#FEF3C7',
    accentBorder: '#FDE68A',
    accentRgba: 'rgba(180, 83, 9, 0.10)',
    plotBg: '#FFFFFF',
    plotHalo: 'rgba(255, 255, 255, 0.88)',
    gridColor: '#E2E8F0',
    zeroLineColor: '#CBD5E1',
    axisColor: '#334155',
    labelColor: '#0F172A',
    canvasMonoFont: DEFAULT_MONO,
    canvasSansFont: DEFAULT_SANS,
  },
  {
    id: 'plum',
    name: 'Сливовый',
    swatch: '#7E2257',
    accent: '#7E2257',
    accentHover: '#611842',
    accentText: '#611842',
    accentSoft: '#FDF2F8',
    accentSoftHover: '#FCE7F3',
    accentBorder: '#FBCFE8',
    accentRgba: 'rgba(126, 34, 87, 0.10)',
    plotBg: '#FFFFFF',
    plotHalo: 'rgba(255, 255, 255, 0.88)',
    gridColor: '#E2E8F0',
    zeroLineColor: '#CBD5E1',
    axisColor: '#334155',
    labelColor: '#0F172A',
    canvasMonoFont: DEFAULT_MONO,
    canvasSansFont: DEFAULT_SANS,
  },
  {
    id: 'graphite',
    name: 'Графитовый',
    swatch: '#334155',
    accent: '#334155',
    accentHover: '#1E293B',
    accentText: '#1E293B',
    accentSoft: '#F1F5F9',
    accentSoftHover: '#E2E8F0',
    accentBorder: '#CBD5E1',
    accentRgba: 'rgba(51, 65, 85, 0.10)',
    plotBg: '#FFFFFF',
    plotHalo: 'rgba(255, 255, 255, 0.88)',
    gridColor: '#E2E8F0',
    zeroLineColor: '#CBD5E1',
    axisColor: '#334155',
    labelColor: '#0F172A',
    canvasMonoFont: DEFAULT_MONO,
    canvasSansFont: DEFAULT_SANS,
  },
  {
    id: 'pas',
    name: 'PAS',
    description: 'Comic Sans · светлая бумага',
    swatch: '#F7ECC7',
    swatchBorder: '#C7B57E',
    special: true,
    accent: '#5B8F31',
    accentHover: '#477224',
    accentText: '#446E22',
    accentSoft: '#F3E9C5',
    accentSoftHover: '#E9DCAD',
    accentBorder: '#D4C38B',
    accentRgba: 'rgba(91, 143, 49, 0.14)',
    plotBg: '#FFFDF3',
    plotHalo: 'rgba(255, 253, 243, 0.92)',
    gridColor: '#EAE0BE',
    zeroLineColor: '#D6C798',
    axisColor: '#4A3F29',
    labelColor: '#2B2416',
    canvasMonoFont: COMIC_FONT,
    canvasSansFont: COMIC_FONT,
  },
];

export const THEME_STORAGE_KEY = 'pistachio-ir-theme';

export function getThemeById(id: ThemeId): AppTheme {
  return APP_THEMES.find((t) => t.id === id) ?? APP_THEMES[0];
}

export function loadSavedThemeId(): ThemeId {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY) as ThemeId | null;
    if (saved && APP_THEMES.some((t) => t.id === saved)) return saved;
  } catch {
    // Игнорируем недоступность localStorage
  }
  return 'pistachio';
}
