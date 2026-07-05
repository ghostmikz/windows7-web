import { useSettings } from './settings';
import startupUrl from '../assets/startup.mp3';
import shutdownUrl from '../assets/sounds/shutdown.wav';
import errorUrl from '../assets/sounds/error.wav';
import notifyUrl from '../assets/sounds/notify.wav';
import recycleUrl from '../assets/sounds/recycle.wav';
import dingUrl from '../assets/sounds/ding.wav';
import logoffUrl from '../assets/sounds/logoff.wav';

/** Play a bundled audio clip (real Windows 7 sound), honouring settings. */
const clipCache = new Map<string, HTMLAudioElement>();
function playClip(url: string): void {
  const { soundsEnabled, volume, muted } = useSettings.getState();
  if (!soundsEnabled) return;
  let a = clipCache.get(url);
  if (!a) {
    a = new Audio(url);
    clipCache.set(url, a);
  }
  a.volume = muted ? 0 : Math.min(1, volume);
  a.currentTime = 0;
  void a.play().catch(() => {});
}

/** Real Windows 7 startup sound (bundled mp3). */
export function playStartup(): void {
  playClip(startupUrl);
}

/** Windows 7 "Critical Stop" — the error sound. */
export function playError(): void {
  playClip(errorUrl);
}

/** Windows 7 notification (balloon) sound. */
export function playNotify(): void {
  playClip(notifyUrl);
}

/** Windows 7 recycle sound (emptying the bin). */
export function playRecycle(): void {
  playClip(recycleUrl);
}

/** Windows 7 "Ding" — used when releasing the volume slider. */
export function playDing(): void {
  playClip(dingUrl);
}

/** Windows 7 shutdown sound. */
export function playShutdown(): void {
  playClip(shutdownUrl);
}

/** Windows 7 logoff sound. */
export function playLogoff(): void {
  playClip(logoffUrl);
}

/** Volume/mute are applied per-clip at play time; kept for API compatibility. */
export function syncMasterVolume(): void {
  /* no-op: each clip reads volume/mute from settings when played */
}
