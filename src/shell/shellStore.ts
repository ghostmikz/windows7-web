import { create } from 'zustand';
import type { ReactNode } from 'react';

export interface CtxMenuItem {
  label?: string;
  icon?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  separator?: boolean;
  bold?: boolean;
  checked?: boolean;
  /** Right-aligned accelerator hint, e.g. "Ctrl+S". */
  accel?: string;
  submenu?: CtxMenuItem[];
}

interface ShellState {
  ctxMenu: { items: CtxMenuItem[]; x: number; y: number } | null;
  openCtxMenu: (items: CtxMenuItem[], x: number, y: number) => void;
  closeCtxMenu: () => void;
  startMenuOpen: boolean;
  setStartMenu: (open: boolean) => void;
  /** Aero Peek: hovering the show-desktop sliver fades all windows out. */
  desktopPeek: boolean;
  setDesktopPeek: (p: boolean) => void;
  /** Aero Peek on a taskbar thumbnail: fade all windows except this one. */
  peekWindowId: string | null;
  setPeekWindow: (id: string | null) => void;
}

export const useShell = create<ShellState>((set) => ({
  ctxMenu: null,
  openCtxMenu: (items, x, y) => set({ ctxMenu: { items, x, y } }),
  closeCtxMenu: () => set({ ctxMenu: null }),
  startMenuOpen: false,
  setStartMenu: (startMenuOpen) => set({ startMenuOpen }),
  desktopPeek: false,
  setDesktopPeek: (desktopPeek) => set({ desktopPeek }),
  peekWindowId: null,
  setPeekWindow: (peekWindowId) => set({ peekWindowId }),
}));
