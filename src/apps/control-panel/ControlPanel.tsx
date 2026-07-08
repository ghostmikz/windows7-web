import { useEffect, useState } from 'react';
import { rasterIcon } from '../../shell/rasterIcon';
import appIconPng from '../../assets/icons/control-panel.png';
import { registerApp, type AppProps } from '../../system/registry';
import { useWindows } from '../../system/windows';
import {
  DEFAULT_GLASS,
  resetSystem,
  useSettings,
  type GlassColor,
} from '../../system/settings';
import { playDing, syncMasterVolume } from '../../system/sounds';
import { extOf, resolvePath, childrenOf, pathOf, useFS } from '../../fs/fs';
import { WALLPAPER_PRESETS } from '../../shell/wallpapers';
import wallpaperUrl from '../../assets/wallpaper.jpg';
import './control-panel.css';

type Page = 'home' | 'personalize' | 'datetime' | 'sound' | 'system' | 'reset';

const GLASS_SWATCHES: { name: string; c: GlassColor }[] = [
  { name: 'Sky', c: DEFAULT_GLASS },
  { name: 'Twilight', c: { r: 108, g: 120, b: 224 } },
  { name: 'Sea', c: { r: 64, g: 180, b: 170 } },
  { name: 'Leaf', c: { r: 108, g: 190, b: 92 } },
  { name: 'Lime', c: { r: 178, g: 210, b: 60 } },
  { name: 'Sun', c: { r: 245, g: 200, b: 68 } },
  { name: 'Pumpkin', c: { r: 240, g: 140, b: 56 } },
  { name: 'Ruby', c: { r: 225, g: 80, b: 80 } },
  { name: 'Fuchsia', c: { r: 222, g: 90, b: 190 } },
  { name: 'Blush', c: { r: 240, g: 160, b: 190 } },
  { name: 'Violet', c: { r: 150, g: 110, b: 220 } },
  { name: 'Frost', c: { r: 200, g: 216, b: 232 } },
];

function Personalize() {
  const wallpaper = useSettings((s) => s.wallpaper);
  const glass = useSettings((s) => s.glassColor);
  const nodes = useFS((s) => s.nodes);
  const picturesId = resolvePath(nodes, 'C:\\Users\\User\\Pictures');
  const pictureFiles = picturesId
    ? childrenOf(nodes, picturesId).filter(
        (n) =>
          n.type === 'file' &&
          ['png', 'jpg', 'jpeg', 'gif', 'bmp'].includes(extOf(n.name)) &&
          n.content?.startsWith('data:image'),
      )
    : [];

  return (
    <div className="cp-page">
      <h2>Personalization</h2>
      <h3>Desktop Background</h3>
      <div className="cp-wallpapers">
        {WALLPAPER_PRESETS.map((p) => (
          <div
            key={p.id}
            className={`cp-wp${wallpaper === p.id ? ' cur' : ''}`}
            title={p.name}
            onClick={() => useSettings.getState().setWallpaper(p.id)}
          >
            <span
              className="cp-wp-thumb"
              style={
                p.css
                  ? { backgroundImage: p.css }
                  : { backgroundImage: `url("${wallpaperUrl}")`, backgroundSize: 'cover' }
              }
            />
            <span className="cp-wp-name">{p.name}</span>
          </div>
        ))}
        {pictureFiles.map((n) => {
          const path = pathOf(nodes, n.id);
          return (
            <div
              key={n.id}
              className={`cp-wp${wallpaper === path ? ' cur' : ''}`}
              title={n.name}
              onClick={() => useSettings.getState().setWallpaper(path)}
            >
              <span
                className="cp-wp-thumb"
                style={{ backgroundImage: `url("${n.content}")`, backgroundSize: 'cover' }}
              />
              <span className="cp-wp-name">{n.name}</span>
            </div>
          );
        })}
      </div>
      <h3>Window Color</h3>
      <p className="cp-note">Changes preview live on every open window.</p>
      <div className="cp-glass-grid">
        {GLASS_SWATCHES.map((s) => {
          const cur = glass.r === s.c.r && glass.g === s.c.g && glass.b === s.c.b;
          return (
            <button
              key={s.name}
              className={`cp-glass${cur ? ' cur' : ''}`}
              title={s.name}
              style={{ background: `rgb(${s.c.r}, ${s.c.g}, ${s.c.b})` }}
              onClick={() => useSettings.getState().setGlassColor(s.c)}
            />
          );
        })}
      </div>
    </div>
  );
}

function DateTimePage() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="cp-page">
      <h2>Date and Time</h2>
      <div className="cp-clock-big">{now.toLocaleTimeString()}</div>
      <div className="cp-clock-date">
        {now.toLocaleDateString(undefined, {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        })}
      </div>
      <p className="cp-note">
        Time zone: {Intl.DateTimeFormat().resolvedOptions().timeZone} (synchronized with
        your computer's clock)
      </p>
    </div>
  );
}

function SoundPage() {
  const soundsEnabled = useSettings((s) => s.soundsEnabled);
  const volume = useSettings((s) => s.volume);
  const muted = useSettings((s) => s.muted);
  return (
    <div className="cp-page">
      <h2>Sound</h2>
      <label className="cp-check">
        <input
          type="checkbox"
          checked={soundsEnabled}
          onChange={(e) => useSettings.getState().setSoundsEnabled(e.target.checked)}
        />
        Play Windows system sounds
      </label>
      <label className="cp-check">
        <input
          type="checkbox"
          checked={muted}
          onChange={(e) => {
            useSettings.getState().setMuted(e.target.checked);
            syncMasterVolume();
          }}
        />
        Mute all sounds
      </label>
      <h3>Master volume: {Math.round(volume * 100)}%</h3>
      <input
        className="cp-slider"
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={volume}
        onChange={(e) => {
          useSettings.getState().setVolume(parseFloat(e.target.value));
          syncMasterVolume();
        }}
      />
      <button className="fd-btn" style={{ marginTop: 10 }} onClick={() => playDing()}>
        Test sound
      </button>
    </div>
  );
}

function SystemPage() {
  return (
    <div className="cp-page">
      <h2>System</h2>
      <h3>View basic information about your computer</h3>
      <div className="cp-sysrows">
        {(
          [
            ['Windows edition:', 'Windows 7 Ultimate (Web Edition)'],
            ['Processor:', `${navigator.hardwareConcurrency ?? 'Unknown'} browser cores`],
            ['Installed memory (RAM):', 'Allocated on demand'],
            ['System type:', `${navigator.platform || 'web'} operating system shim`],
            ['Rendering engine:', 'React 18 + CSS Aero'],
            ['Pen and Touch:', 'Pointer events available'],
          ] as [string, string][]
        ).map(([k, v]) => (
          <div key={k} className="cp-sysrow">
            <span className="cp-sysk">{k}</span>
            <span>{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ResetPage() {
  const [arm, setArm] = useState(false);
  return (
    <div className="cp-page">
      <h2>Reset system</h2>
      <p className="cp-note">
        Erases every file, setting, icon position and pin stored in this browser, then
        reboots into a factory-fresh Windows 7. This cannot be undone.
      </p>
      {!arm ? (
        <button className="fd-btn cp-danger" onClick={() => setArm(true)}>
          Reset this PC...
        </button>
      ) : (
        <div className="cp-arm">
          <span>Are you absolutely sure?</span>
          <button className="fd-btn cp-danger" onClick={() => resetSystem()}>
            Yes, erase everything
          </button>
          <button className="fd-btn" onClick={() => setArm(false)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

const PAGES: { id: Page; name: string; desc: string; color: string }[] = [
  { id: 'personalize', name: 'Personalization', desc: 'Change wallpaper and window color', color: '#5b9bd5' },
  { id: 'datetime', name: 'Date and Time', desc: 'View clock and time zone', color: '#7bbf6a' },
  { id: 'sound', name: 'Sound', desc: 'System sounds and volume', color: '#e8a33d' },
  { id: 'system', name: 'System', desc: 'View information about your computer', color: '#b06ab3' },
  { id: 'reset', name: 'Recovery', desc: 'Reset the system to factory state', color: '#d9534f' },
];

function ControlPanelApp({ windowId }: AppProps) {
  const [page, setPage] = useState<Page>('home');

  useEffect(() => {
    const name = PAGES.find((p) => p.id === page)?.name;
    useWindows
      .getState()
      .setTitle(windowId, name ? `${name} - Control Panel` : 'Control Panel');
  }, [windowId, page]);

  return (
    <div className="cp">
      <div className="cp-topbar">
        <button className="cp-back" disabled={page === 'home'} onClick={() => setPage('home')}>
          <svg width="13" height="13" viewBox="0 0 14 14">
            <path d="M9 2.5 L4.5 7 L9 11.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <span className="cp-crumbs">
          Control Panel{page !== 'home' && ` › ${PAGES.find((p) => p.id === page)?.name}`}
        </span>
      </div>
      <div className="cp-body">
        {page === 'home' && (
          <div className="cp-home">
            <h2>Adjust your computer's settings</h2>
            <div className="cp-cats">
              {PAGES.map((p) => (
                <div key={p.id} className="cp-cat" onClick={() => setPage(p.id)}>
                  <span className="cp-cat-icon" style={{ background: p.color }} />
                  <span>
                    <span className="cp-cat-name">{p.name}</span>
                    <span className="cp-cat-desc">{p.desc}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        {page === 'personalize' && <Personalize />}
        {page === 'datetime' && <DateTimePage />}
        {page === 'sound' && <SoundPage />}
        {page === 'system' && <SystemPage />}
        {page === 'reset' && <ResetPage />}
      </div>
    </div>
  );
}

registerApp({
  id: 'control-panel',
  name: 'Control Panel',
  icon: rasterIcon(appIconPng),
  component: ControlPanelApp,
  defaultSize: { w: 700, h: 500 },
  minSize: { w: 460, h: 320 },
  multiInstance: false,
  accent: 'rgba(180, 160, 230, 0.8)',
});
