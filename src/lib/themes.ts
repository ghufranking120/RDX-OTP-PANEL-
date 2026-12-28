export type ThemeId = 'sunset' | 'ocean' | 'midnight' | 'emerald' | 'obsidian' | 'indigo' | 'amber';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  description: string;
  isDark: boolean;
  swatches: {
    canvas: string;
    sidebar: string;
    accent: string;
    surface: string;
  };
}

export const THEME_STORAGE_KEY = 'rdx_ui_theme';
export const DEFAULT_THEME: ThemeId = 'sunset';

export const THEMES: ThemeMeta[] = [
  {
    id: 'sunset',
    name: 'Blaze Orange',
    description: 'Crisp white cards paired with bold burnt-orange header and action buttons.',
    isDark: false,
    swatches: {canvas: '#f7f7f8', sidebar: '#d9480f', accent: '#d9480f', surface: '#ffffff'},
  },
  {
    id: 'ocean',
    name: 'Ocean Royal',
    description: 'Clean white workspace with deep navy sidebar and royal blue accents.',
    isDark: false,
    swatches: {canvas: '#f8fafc', sidebar: '#081224', accent: '#1d4ed8', surface: '#ffffff'},
  },
  {
    id: 'midnight',
    name: 'Midnight Navy',
    description: 'High-contrast dark navy console engineered for late-night operations.',
    isDark: true,
    swatches: {canvas: '#070f1e', sidebar: '#040a14', accent: '#3b82f6', surface: '#0e1a30'},
  },
  {
    id: 'emerald',
    name: 'Emerald Fintech',
    description: 'Calm botanical fintech aesthetic with deep pine navigation and emerald CTAs.',
    isDark: false,
    swatches: {canvas: '#f4f8f6', sidebar: '#071f1a', accent: '#047857', surface: '#ffffff'},
  },
  {
    id: 'obsidian',
    name: 'Obsidian Carbon',
    description: 'Minimal dark carbon studio with crisp slate typography and teal highlights.',
    isDark: true,
    swatches: {canvas: '#0a0c10', sidebar: '#06080a', accent: '#0d9488', surface: '#131720'},
  },
  {
    id: 'indigo',
    name: 'Royal Indigo',
    description: 'Modern SaaS palette with pearl surfaces and rich violet-indigo controls.',
    isDark: false,
    swatches: {canvas: '#f6f7fb', sidebar: '#11132e', accent: '#4338ca', surface: '#ffffff'},
  },
  {
    id: 'amber',
    name: 'Copper Sand',
    description: 'Warm alabaster canvas paired with espresso sidebar and refined copper accents.',
    isDark: false,
    swatches: {canvas: '#faf8f5', sidebar: '#1d1610', accent: '#b45309', surface: '#ffffff'},
  },
];

export function isValidThemeId(val: unknown): val is ThemeId {
  return THEMES.some((t) => t.id === val);
}

export function getSavedTheme(): ThemeId {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidThemeId(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_THEME;
}

export function applyThemeToDom(themeId: ThemeId): void {
  const meta = THEMES.find((t) => t.id === themeId) || THEMES[0];
  const root = document.documentElement;
  root.dataset.theme = meta.id;
  if (meta.isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}
