import { create } from 'zustand';
import { useWindows } from './windows';
import { playLogoff, playShutdown, playStartup } from './sounds';

export type SessionPhase =
  | 'boot'
  | 'login'
  | 'welcome'
  | 'desktop'
  | 'logging-off'
  | 'shutting-down'
  | 'restarting'
  | 'off'
  | 'sleep';

interface SessionState {
  phase: SessionPhase;
  setPhase: (p: SessionPhase) => void;
  /** Login screen submit: brief Welcome screen, then desktop + chime. */
  logIn: () => void;
  logOff: () => void;
  sleep: () => void;
  wake: () => void;
  shutDown: () => void;
  restart: () => void;
  /** From the powered-off screen back to boot. */
  powerOn: () => void;
}

// ?skipboot jumps straight to the desktop (dev / test convenience).
const initialPhase: SessionPhase = new URLSearchParams(location.search).has('skipboot')
  ? 'desktop'
  : 'boot';

export const useSession = create<SessionState>((set) => ({
  phase: initialPhase,
  setPhase: (phase) => set({ phase }),

  logIn: () => {
    set({ phase: 'welcome' });
    window.setTimeout(() => {
      set({ phase: 'desktop' });
      playStartup();
    }, 1400);
  },

  logOff: () => {
    playLogoff();
    set({ phase: 'logging-off' });
    window.setTimeout(() => {
      useWindows.getState().closeAll();
      set({ phase: 'login' });
    }, 1400);
  },

  sleep: () => set({ phase: 'sleep' }),
  wake: () => set({ phase: 'desktop' }),

  shutDown: () => {
    playShutdown();
    set({ phase: 'shutting-down' });
    window.setTimeout(() => {
      useWindows.getState().closeAll();
      set({ phase: 'off' });
    }, 1800);
  },

  restart: () => {
    playShutdown();
    set({ phase: 'restarting' });
    window.setTimeout(() => {
      useWindows.getState().closeAll();
      set({ phase: 'boot' });
    }, 1800);
  },

  powerOn: () => set({ phase: 'boot' }),
}));
