export const THEME_DEFAULT_COLORS: Record<string, string> = {
  minimalist: '#3D74B6',
  hipster: '#6E8B74',
  handdrawn: '#8B5E3C',
  notebook: '#8EC5E8',
  midnight: '#6BA858',
  sapphire: '#1D5FD6',
  y2k: '#7C6CF0',
  pop: '#F6D27A',
  film: '#6B5344',
};

const parseHexRgb = (hexColor: string): [number, number, number] => {
  const clean = (hexColor || '').replace('#', '').trim();
  const normalized =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return [61, 116, 182];
  }
  return [
    parseInt(normalized.slice(0, 2), 16),
    parseInt(normalized.slice(2, 4), 16),
    parseInt(normalized.slice(4, 6), 16),
  ];
};

const toHex = (r: number, g: number, b: number) =>
  `#${[r, g, b]
    .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
    .join('')}`;

/**
 * Returns readable foreground color when placed ON TOP OF the given brandColor background.
 */
export const computeBrandTextColor = (brandColor: string, theme?: string): string => {
  if (theme === 'notebook') return '#4A3B32';
  if (theme === 'pop') return '#3E3A39';

  const [r, g, b] = parseHexRgb(brandColor);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  if (brightness > 155) {
    if (theme === 'midnight') return '#4E3B2B';
    return '#1E293B';
  }
  return '#FFFFFF';
};

/**
 * Returns high-contrast ink color derived from brandColor for text/icons ON LIGHT surfaces.
 */
export const computeBrandInkColor = (brandColor: string, theme?: string): string => {
  const [r, g, b] = parseHexRgb(brandColor);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  if (brightness <= 135) {
    return brandColor;
  }
  const targetBrightness = theme === 'notebook' || theme === 'pop' ? 96 : 106;
  const factor = Math.max(0.38, Math.min(0.85, targetBrightness / brightness));
  return toHex(r * factor, g * factor, b * factor);
};

export const getThemeBgColor = (theme: string | undefined, rgb: [number, number, number]): string => {
  switch (theme) {
    case 'hipster':
      return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.05)`;
    case 'midnight':
      return '#F7F4EB';
    case 'y2k':
      return '#ECEFF9';
    case 'pop':
      return '#FFFCF6';
    case 'film':
      return '#EAE5DC';
    case 'sapphire':
      return '#DCE8FF';
    case 'handdrawn':
      return '#FCFBF7';
    case 'notebook':
      return '#FAF7EE';
    case 'minimalist':
    default:
      return '#F7F7F5';
  }
};

export const applyThemeCssVariables = (brandColor?: string, theme?: string) => {
  const themeKey = theme || 'minimalist';
  const safeBrand = brandColor || THEME_DEFAULT_COLORS[themeKey] || '#3D74B6';
  const rgb = parseHexRgb(safeBrand);
  const [r, g, b] = rgb;
  const brandText = computeBrandTextColor(safeBrand, themeKey);
  const brandInk = computeBrandInkColor(safeBrand, themeKey);
  const bgColor = getThemeBgColor(themeKey, rgb);

  const root = document.documentElement;
  root.style.setProperty('--brand-color', safeBrand);
  root.style.setProperty('--brand-color-rgb', `${r}, ${g}, ${b}`);
  root.style.setProperty('--brand-text', brandText);
  root.style.setProperty('--brand-ink', brandInk);
  root.style.setProperty('--bg-color', bgColor);
};
