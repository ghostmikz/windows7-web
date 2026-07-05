import { create } from 'zustand';
import { getApp } from './registry';

export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type SnapSide = 'left' | 'right' | null;
export type SnapPreview = 'left' | 'right' | 'top' | null;

export interface WindowRecord {
  id: string;
  appId: string;
  title: string;
  /** Normal (un-maximized, un-snapped) bounds; the restore target. */
  bounds: Bounds;
  minW: number;
  minH: number;
  maximized: boolean;
  minimized: boolean;
  snap: SnapSide;
  z: number;
  openedAt: number;
  fileArg?: string;
}

interface WindowsState {
  windows: WindowRecord[];
  focusedId: string | null;
  nextZ: number;
  snapPreview: SnapPreview;
  setSnapPreview: (p: SnapPreview) => void;
  open: (appId: string, opts?: { fileArg?: string; title?: string }) => string | null;
  close: (id: string) => void;
  focus: (id: string) => void;
  minimize: (id: string) => void;
  restore: (id: string) => void;
  toggleMaximize: (id: string) => void;
  setMaximized: (id: string, maximized: boolean) => void;
  setSnap: (id: string, snap: SnapSide) => void;
  setBounds: (id: string, bounds: Bounds) => void;
  setTitle: (id: string, title: string) => void;
  minimizeAll: () => void;
  closeAll: () => void;
}

let idCounter = 1;

function topmostVisible(windows: WindowRecord[], skip?: string): WindowRecord | null {
  let best: WindowRecord | null = null;
  for (const w of windows) {
    if (w.id === skip || w.minimized) continue;
    if (!best || w.z > best.z) best = w;
  }
  return best;
}

export const useWindows = create<WindowsState>((set, get) => ({
  windows: [],
  focusedId: null,
  nextZ: 1,
  snapPreview: null,

  setSnapPreview(p) {
    if (get().snapPreview !== p) set({ snapPreview: p });
  },

  open(appId, opts = {}) {
    const app = getApp(appId);
    if (!app) return null;
    if (!app.multiInstance) {
      const existing = get().windows.find((w) => w.appId === appId);
      if (existing) {
        get().restore(existing.id);
        return existing.id;
      }
    }
    const id = `w${idCounter++}`;
    const vw = window.innerWidth;
    const vh = window.innerHeight - 40; // keep clear of taskbar area
    const w = Math.min(app.defaultSize.w, vw - 24);
    const h = Math.min(app.defaultSize.h, vh - 24);
    const n = get().windows.length % 8;
    const x = Math.max(6, Math.round((vw - w) / 2) + (n - 2) * 26);
    const y = Math.max(6, Math.round((vh - h) / 2.3) + (n - 2) * 22);
    const z = get().nextZ;
    const rec: WindowRecord = {
      id,
      appId,
      title: opts.title ?? app.name,
      bounds: { x, y, w, h },
      minW: app.minSize.w,
      minH: app.minSize.h,
      maximized: false,
      minimized: false,
      snap: null,
      z,
      openedAt: Date.now(),
      fileArg: opts.fileArg,
    };
    set((s) => ({ windows: [...s.windows, rec], focusedId: id, nextZ: s.nextZ + 1 }));
    return id;
  },

  close(id) {
    set((s) => {
      const windows = s.windows.filter((w) => w.id !== id);
      const focusedId =
        s.focusedId === id ? (topmostVisible(windows)?.id ?? null) : s.focusedId;
      return { windows, focusedId };
    });
  },

  focus(id) {
    const s = get();
    const win = s.windows.find((w) => w.id === id);
    if (!win) return;
    if (s.focusedId === id && win.z === s.nextZ - 1) return;
    set({
      focusedId: id,
      nextZ: s.nextZ + 1,
      windows: s.windows.map((w) => (w.id === id ? { ...w, z: s.nextZ } : w)),
    });
  },

  minimize(id) {
    set((s) => {
      const windows = s.windows.map((w) => (w.id === id ? { ...w, minimized: true } : w));
      const focusedId =
        s.focusedId === id ? (topmostVisible(windows, id)?.id ?? null) : s.focusedId;
      return { windows, focusedId };
    });
  },

  restore(id) {
    set((s) => ({
      windows: s.windows.map((w) => (w.id === id ? { ...w, minimized: false } : w)),
    }));
    get().focus(id);
  },

  toggleMaximize(id) {
    const win = get().windows.find((w) => w.id === id);
    if (win) get().setMaximized(id, !win.maximized);
  },

  setMaximized(id, maximized) {
    set((s) => ({
      windows: s.windows.map((w) =>
        w.id === id ? { ...w, maximized, snap: null, minimized: false } : w,
      ),
    }));
    get().focus(id);
  },

  setSnap(id, snap) {
    set((s) => ({
      windows: s.windows.map((w) =>
        w.id === id ? { ...w, snap, maximized: false, minimized: false } : w,
      ),
    }));
    get().focus(id);
  },

  setBounds(id, bounds) {
    set((s) => ({
      windows: s.windows.map((w) => (w.id === id ? { ...w, bounds } : w)),
    }));
  },

  setTitle(id, title) {
    set((s) => ({
      windows: s.windows.map((w) => (w.id === id ? { ...w, title } : w)),
    }));
  },

  minimizeAll() {
    set((s) => ({
      windows: s.windows.map((w) => ({ ...w, minimized: true })),
      focusedId: null,
    }));
  },

  closeAll() {
    set({ windows: [], focusedId: null });
  },
}));
