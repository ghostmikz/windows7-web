import { useEffect, useRef, useState } from 'react';
import { useWindows, type WindowRecord } from '../system/windows';
import { getApp } from '../system/registry';
import { useSettings } from '../system/settings';
import { playDing, syncMasterVolume } from '../system/sounds';
import { useShell } from './shellStore';
import { captureThumb, mountThumb, type ThumbCapture } from '../wm/thumbs';
import { StartMenu, StartOrb } from './StartMenu';
import './taskbar.css';

const THUMB_W = 164;
const THUMB_H = 100;

/* ---------- thumbnail hover popup ---------- */

interface PopupItem {
  win: WindowRecord;
  cap: ThumbCapture | null;
}

function ThumbCard({ item }: { item: PopupItem }) {
  const host = useRef<HTMLDivElement>(null);
  const setPeek = useShell((s) => s.setPeekWindow);
  useEffect(() => {
    if (host.current && item.cap) mountThumb(host.current, item.cap, THUMB_W, THUMB_H);
  }, [item]);
  const app = getApp(item.win.appId);
  return (
    <div
      className="tb-thumb-card"
      onMouseEnter={() => setPeek(item.win.id)}
      onMouseLeave={() => setPeek(null)}
      onClick={() => {
        setPeek(null);
        useWindows.getState().restore(item.win.id);
      }}
    >
      <div className="tb-thumb-head">
        <span className="tb-thumb-icon">{app?.icon(16)}</span>
        <span className="tb-thumb-title">{item.win.title}</span>
        <button
          className="tb-thumb-close"
          aria-label="Close"
          onClick={(e) => {
            e.stopPropagation();
            setPeek(null);
            useWindows.getState().close(item.win.id);
          }}
        >
          <svg width="8" height="8" viewBox="0 0 8 8">
            <path d="M1 1 L7 7 M7 1 L1 7" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
      </div>
      <div className="tb-thumb-body" ref={host} />
    </div>
  );
}

/* ---------- taskbar app button ---------- */

interface TaskGroup {
  appId: string;
  wins: WindowRecord[];
  pinned: boolean;
}

function TaskbarButton({
  group,
  popupOpen,
  onPopup,
}: {
  group: TaskGroup;
  popupOpen: boolean;
  onPopup: (appId: string | null) => void;
}) {
  const app = getApp(group.appId);
  const focusedId = useWindows((s) => s.focusedId);
  const openCtx = useShell((s) => s.openCtxMenu);
  const btnRef = useRef<HTMLButtonElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const [popupItems, setPopupItems] = useState<PopupItem[]>([]);

  if (!app) return null;
  const running = group.wins.length > 0;
  const isActive = running && group.wins.some((w) => w.id === focusedId);

  function openPopup() {
    setPopupItems(
      group.wins.map((w) => ({ win: w, cap: captureThumb(w.id) })),
    );
    onPopup(group.appId);
  }

  function onClick() {
    const st = useWindows.getState();
    if (!running) {
      onPopup(null);
      st.open(group.appId);
      useSettings.getState().noteLaunch(group.appId);
      return;
    }
    if (group.wins.length === 1) {
      // Single window: the click always toggles it, even if the hover
      // popup is showing (matches Win7).
      onPopup(null);
      const w = group.wins[0];
      if (w.minimized) st.restore(w.id);
      else if (st.focusedId === w.id) st.minimize(w.id);
      else st.focus(w.id);
      return;
    }
    // Multi-window group: the popup is the window selector.
    if (popupOpen) onPopup(null);
    else openPopup();
  }

  function onContextMenu(e: React.MouseEvent) {
    e.preventDefault();
    const st = useWindows.getState();
    const settings = useSettings.getState();
    openCtx(
      [
        {
          label: app!.name,
          icon: app!.icon(16),
          onClick: () => {
            st.open(group.appId);
            settings.noteLaunch(group.appId);
          },
        },
        { separator: true },
        group.pinned
          ? {
              label: 'Unpin this program from taskbar',
              onClick: () => settings.unpin(group.appId),
            }
          : {
              label: 'Pin this program to taskbar',
              onClick: () => settings.pin(group.appId),
            },
        ...(running
          ? [
              {
                label: group.wins.length > 1 ? 'Close all windows' : 'Close window',
                onClick: () => group.wins.forEach((w) => st.close(w.id)),
              },
            ]
          : []),
      ],
      e.clientX,
      e.clientY,
    );
  }

  return (
    <div className="tb-btn-wrap">
      <button
        ref={btnRef}
        className={[
          'tb-btn',
          running ? 'running' : '',
          isActive ? 'active-app' : '',
          group.wins.length > 1 ? 'multi' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        style={{ ['--accent' as string]: app.accent ?? 'rgba(150,205,255,0.75)' }}
        title={running ? undefined : app.name}
        onClick={onClick}
        onContextMenu={onContextMenu}
        onMouseEnter={() => {
          if (!running) return;
          hoverTimer.current = window.setTimeout(openPopup, 450);
        }}
        onMouseLeave={() => {
          window.clearTimeout(hoverTimer.current);
        }}
      >
        {app.icon(30)}
      </button>
      {popupOpen && running && (
        <div
          className="tb-thumb-popup"
          onMouseLeave={() => {
            onPopup(null);
            useShell.getState().setPeekWindow(null);
          }}
        >
          {popupItems.map((item) => (
            <ThumbCard key={item.win.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- tray ---------- */

function VolumeSlider() {
  const volume = useSettings((s) => s.volume);
  const muted = useSettings((s) => s.muted);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  function valueFromY(clientY: number): number {
    const rect = trackRef.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, 1 - (clientY - rect.top) / rect.height));
  }

  return (
    <div className="vol-popup" onPointerDown={(e) => e.stopPropagation()}>
      <div className="vol-value">{Math.round(volume * 100)}</div>
      <div
        className="vol-track"
        ref={trackRef}
        onPointerDown={(e) => {
          dragging.current = true;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          useSettings.getState().setVolume(valueFromY(e.clientY));
          syncMasterVolume();
        }}
        onPointerMove={(e) => {
          if (!dragging.current) return;
          useSettings.getState().setVolume(valueFromY(e.clientY));
          syncMasterVolume();
        }}
        onPointerUp={() => {
          dragging.current = false;
          playDing();
        }}
      >
        <div className="vol-fill" style={{ height: `${volume * 100}%` }} />
        <div className="vol-thumb" style={{ bottom: `calc(${volume * 100}% - 6px)` }} />
      </div>
      <button
        className={`vol-mute${muted ? ' on' : ''}`}
        title={muted ? 'Unmute' : 'Mute'}
        onClick={() => {
          useSettings.getState().setMuted(!muted);
          syncMasterVolume();
          if (muted) playDing();
        }}
      >
        <SpeakerIcon muted={muted} />
      </button>
    </div>
  );
}

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
      <path d="M2 6 H5 L9 2.5 V13.5 L5 10 H2 Z" />
      {muted ? (
        <path
          d="M10.5 5.5 L14.5 10.5 M14.5 5.5 L10.5 10.5"
          stroke="currentColor"
          strokeWidth="1.6"
          fill="none"
        />
      ) : (
        <g stroke="currentColor" strokeWidth="1.3" fill="none">
          <path d="M10.5 5.5 Q12 8 10.5 10.5" />
          <path d="M12 3.8 Q14.5 8 12 12.2" />
        </g>
      )}
    </svg>
  );
}

function Calendar() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstDay }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const monthName = now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return (
    <div className="cal">
      <div className="cal-title">{monthName}</div>
      <div className="cal-grid">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
          <span key={d} className="cal-head">
            {d}
          </span>
        ))}
        {cells.map((d, i) => (
          <span key={i} className={`cal-day${d === now.getDate() ? ' today' : ''}`}>
            {d ?? ''}
          </span>
        ))}
      </div>
    </div>
  );
}

function Tray() {
  const [now, setNow] = useState(() => new Date());
  const [popup, setPopup] = useState<'volume' | 'network' | 'clock' | null>(null);
  const muted = useSettings((s) => s.muted);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!popup) return;
    function onDown(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setPopup(null);
    }
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [popup]);

  const time = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const date = now.toLocaleDateString(undefined, {
    month: 'numeric',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="tray" ref={ref}>
      <button
        className="tray-icon"
        title="Internet access"
        onClick={() => setPopup(popup === 'network' ? null : 'network')}
      >
        <svg width="17" height="15" viewBox="0 0 17 15" fill="#fff">
          <rect x="1" y="10" width="3" height="4" rx="0.5" />
          <rect x="5.5" y="7" width="3" height="7" rx="0.5" />
          <rect x="10" y="4" width="3" height="10" rx="0.5" />
          <rect x="14" y="1" width="2.6" height="13" rx="0.5" opacity="0.95" />
        </svg>
      </button>
      <button
        className="tray-icon"
        title="Speakers: adjust volume"
        onClick={() => setPopup(popup === 'volume' ? null : 'volume')}
      >
        <span style={{ color: '#fff' }}>
          <SpeakerIcon muted={muted} />
        </span>
      </button>
      <button
        className="tray-clock"
        onClick={() => setPopup(popup === 'clock' ? null : 'clock')}
      >
        <span>{time}</span>
        <span>{date}</span>
      </button>

      {popup === 'volume' && <VolumeSlider />}
      {popup === 'network' && (
        <div className="tray-popup net-popup" onPointerDown={(e) => e.stopPropagation()}>
          <div className="net-row">
            <svg width="20" height="18" viewBox="0 0 17 15" fill="#3a3a3a">
              <rect x="1" y="10" width="3" height="4" rx="0.5" />
              <rect x="5.5" y="7" width="3" height="7" rx="0.5" />
              <rect x="10" y="4" width="3" height="10" rx="0.5" />
              <rect x="14" y="1" width="2.6" height="13" rx="0.5" />
            </svg>
            <div>
              <div className="net-name">Network</div>
              <div className="net-status">Internet access</div>
            </div>
          </div>
          <div className="net-footer">Currently connected</div>
        </div>
      )}
      {popup === 'clock' && (
        <div className="tray-popup clock-popup" onPointerDown={(e) => e.stopPropagation()}>
          <div className="clock-big">{now.toLocaleTimeString()}</div>
          <div className="clock-date">
            {now.toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            })}
          </div>
          <Calendar />
        </div>
      )}
    </div>
  );
}

/* ---------- show desktop ---------- */

let showDesktopRestore: string[] = [];

function ShowDesktop() {
  const setPeek = useShell((s) => s.setDesktopPeek);
  return (
    <button
      className="show-desktop"
      title="Show desktop"
      onMouseEnter={() => setPeek(true)}
      onMouseLeave={() => setPeek(false)}
      onClick={() => {
        const st = useWindows.getState();
        const visible = st.windows.filter((w) => !w.minimized);
        if (visible.length > 0) {
          showDesktopRestore = visible.map((w) => w.id);
          st.minimizeAll();
        } else {
          for (const id of showDesktopRestore) st.restore(id);
          showDesktopRestore = [];
        }
      }}
    />
  );
}

/* ---------- taskbar ---------- */

export function Taskbar() {
  const windows = useWindows((s) => s.windows);
  const pinnedApps = useSettings((s) => s.pinnedApps);
  const [popupApp, setPopupApp] = useState<string | null>(null);

  const groups: TaskGroup[] = [];
  const seen = new Set<string>();
  for (const appId of pinnedApps) {
    seen.add(appId);
    groups.push({
      appId,
      wins: windows.filter((w) => w.appId === appId),
      pinned: true,
    });
  }
  for (const w of windows) {
    if (seen.has(w.appId)) continue;
    seen.add(w.appId);
    groups.push({
      appId: w.appId,
      wins: windows.filter((x) => x.appId === w.appId),
      pinned: false,
    });
  }

  return (
    <>
      <StartMenu />
      <div className="taskbar">
        <StartOrb />
        <div className="tb-buttons">
          {groups.map((g) => (
            <TaskbarButton
              key={g.appId}
              group={g}
              popupOpen={popupApp === g.appId}
              onPopup={setPopupApp}
            />
          ))}
        </div>
        <Tray />
        <ShowDesktop />
      </div>
    </>
  );
}
