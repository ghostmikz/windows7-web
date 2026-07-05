import { useEffect } from 'react';
import './apps';
import { Desktop } from './shell/Desktop';
import { SessionScreens } from './shell/SessionScreens';
import { useSession } from './system/session';
import { useSettings, type GlassColor } from './system/settings';

function applyGlassColor(c: GlassColor) {
  const root = document.documentElement.style;
  root.setProperty('--glass-r', String(c.r));
  root.setProperty('--glass-g', String(c.g));
  root.setProperty('--glass-b', String(c.b));
}

const DESKTOP_PHASES = new Set([
  'desktop',
  'sleep',
  'logging-off',
  'shutting-down',
  'restarting',
]);

export default function App() {
  const phase = useSession((s) => s.phase);

  useEffect(() => {
    applyGlassColor(useSettings.getState().glassColor);
    return useSettings.subscribe((s) => applyGlassColor(s.glassColor));
  }, []);

  return (
    <>
      {DESKTOP_PHASES.has(phase) && <Desktop />}
      <SessionScreens />
    </>
  );
}
