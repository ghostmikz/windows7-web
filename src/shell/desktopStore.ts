import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type IconSize = 'small' | 'medium' | 'large';
export type SortBy = 'name' | 'date' | 'type';

export interface GridPos {
  col: number;
  row: number;
}

export const GRID_METRICS: Record<IconSize, { w: number; h: number; icon: number }> = {
  small: { w: 66, h: 68, icon: 32 },
  medium: { w: 80, h: 96, icon: 46 },
  large: { w: 104, h: 120, icon: 68 },
};

export const GRID_PAD = 6;

interface DesktopLayoutState {
  positions: Record<string, GridPos>;
  iconSize: IconSize;
  sortBy: SortBy;
  setPos: (id: string, pos: GridPos) => void;
  clearPos: (id: string) => void;
  setIconSize: (s: IconSize) => void;
  setSortBy: (s: SortBy) => void;
  /** Sort by: also flows icons back into default column order. */
  resetPositions: () => void;
}

export const useDesktopLayout = create<DesktopLayoutState>()(
  persist(
    (set) => ({
      positions: {},
      iconSize: 'medium',
      sortBy: 'name',
      setPos: (id, pos) =>
        set((s) => ({ positions: { ...s.positions, [id]: pos } })),
      clearPos: (id) =>
        set((s) => {
          const positions = { ...s.positions };
          delete positions[id];
          return { positions };
        }),
      setIconSize: (iconSize) => set({ iconSize }),
      setSortBy: (sortBy) => set({ sortBy, positions: {} }),
      resetPositions: () => set({ positions: {} }),
    }),
    { name: 'win7.desktop.v1' },
  ),
);
