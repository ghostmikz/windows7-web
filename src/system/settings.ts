import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface GlassColor {
  r: number;
  g: number;
  b: number;
}

interface SettingsState {
  volume: number; // 0..1
  muted: boolean;
  soundsEnabled: boolean;
  wallpaper: string; // preset id or FS path of an image
  glassColor: GlassColor;
  pinnedApps: string[];
  recentApps: string[]; // MRU, most recent first
  userName: string;
  setVolume: (v: number) => void;
  setMuted: (m: boolean) => void;
  setSoundsEnabled: (b: boolean) => void;
  setWallpaper: (w: string) => void;
  setGlassColor: (c: GlassColor) => void;
  setUserName: (n: string) => void;
  pin: (appId: string) => void;
  unpin: (appId: string) => void;
  noteLaunch: (appId: string) => void;
}

export const DEFAULT_GLASS: GlassColor = { r: 116, g: 184, b: 252 };

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      volume: 0.7,
      muted: false,
      soundsEnabled: true,
      wallpaper: 'harmony',
      glassColor: DEFAULT_GLASS,
      pinnedApps: ['ie', 'explorer', 'wmp'],
      recentApps: [],
      userName: 'User',
      setVolume: (volume) => set({ volume }),
      setMuted: (muted) => set({ muted }),
      setSoundsEnabled: (soundsEnabled) => set({ soundsEnabled }),
      setWallpaper: (wallpaper) => set({ wallpaper }),
      setGlassColor: (glassColor) => set({ glassColor }),
      setUserName: (userName) => set({ userName }),
      pin: (appId) =>
        set((s) => ({
          pinnedApps: s.pinnedApps.includes(appId)
            ? s.pinnedApps
            : [...s.pinnedApps, appId],
        })),
      unpin: (appId) =>
        set((s) => ({ pinnedApps: s.pinnedApps.filter((a) => a !== appId) })),
      noteLaunch: (appId) =>
        set((s) => ({
          recentApps: [appId, ...s.recentApps.filter((a) => a !== appId)].slice(0, 10),
        })),
    }),
    { name: 'win7.settings.v1' },
  ),
);

/** Wipe all persisted OS state and reboot fresh (Control Panel reset). */
export function resetSystem(): void {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('win7.')) localStorage.removeItem(key);
  }
  location.reload();
}
