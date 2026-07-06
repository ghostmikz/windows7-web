import { resolvePath, useFS } from '../fs/fs';

export interface WallpaperPreset {
  id: string;
  name: string;
  /** CSS background-image value; null = the default wallpaper.jpg from CSS. */
  css: string | null;
}

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  { id: 'harmony', name: 'Windows 7', css: null },
  {
    id: 'azure',
    name: 'Azure',
    css: 'radial-gradient(ellipse 90% 70% at 30% 25%, rgba(180,220,250,0.55), transparent 60%), linear-gradient(160deg, #6fb7e8 0%, #2a6cb4 55%, #123a6e 100%)',
  },
  {
    id: 'dusk',
    name: 'Dusk',
    css: 'radial-gradient(ellipse 100% 60% at 50% 100%, rgba(255,150,80,0.5), transparent 65%), linear-gradient(180deg, #2b2050 0%, #6a3a7c 55%, #c4574e 100%)',
  },
  {
    id: 'meadow',
    name: 'Meadow',
    css: 'radial-gradient(ellipse 90% 55% at 50% 108%, rgba(120,200,90,0.65), transparent 62%), linear-gradient(180deg, #8fd0f2 0%, #bfe6a8 70%, #5da648 100%)',
  },
  {
    id: 'slate',
    name: 'Slate',
    css: 'radial-gradient(ellipse 80% 60% at 60% 30%, rgba(120,140,165,0.4), transparent 60%), linear-gradient(180deg, #3a4450 0%, #232a33 100%)',
  },
];

/** CSS background-image for the current wallpaper setting, or null for default. */
export function wallpaperCss(setting: string): string | null {
  const preset = WALLPAPER_PRESETS.find((p) => p.id === setting);
  if (preset) return preset.css;
  if (setting.startsWith('C:')) {
    const nodes = useFS.getState().nodes;
    const id = resolvePath(nodes, setting);
    const content = id ? nodes[id]?.content : undefined;
    if (content?.startsWith('data:image')) return `url("${content}")`;
  }
  return null;
}
