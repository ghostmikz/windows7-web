import { useEffect, useMemo, useRef, useState } from 'react';
import { useWindows } from '../system/windows';
import { allApps, getApp, type AppDefinition } from '../system/registry';
import { useSettings } from '../system/settings';
import { useSession } from '../system/session';
import {
  ROOT_ID,
  RECYCLE_ID,
  extOf,
  inRecycleBin,
  pathOf,
  useFS,
  type FSNode,
} from '../fs/fs';
import { iconForNode } from './icons';
import { openFSNode } from './openNode';
import { useShell } from './shellStore';
import startOrbPng from '../assets/icons/start-orb.png';
import windows7Png from '../assets/icons/windows7.png';
import docsIcon from '../assets/icons/sf-documents.png';
import picturesIcon from '../assets/icons/sf-pictures.png';
import musicIcon from '../assets/icons/sf-music.png';
import computerIcon from '../assets/icons/sf-computer.png';
import controlPanelIcon from '../assets/icons/control-panel.png';
import './start-menu.css';

/* ---------- Aero orb ---------- */

export function WindowsFlag({ size }: { size: number }) {
  // The authentic Windows 7 waving flag (real logo art), not a drawn one.
  return (
    <img
      src={windows7Png}
      width={size}
      height={size}
      alt="Windows 7"
      draggable={false}
      style={{ display: 'block', objectFit: 'contain' }}
    />
  );
}

export function StartOrb() {
  const open = useShell((s) => s.startMenuOpen);
  const setOpen = useShell((s) => s.setStartMenu);
  return (
    <button
      className={`start-orb${open ? ' open' : ''}`}
      title="Start"
      onClick={(e) => {
        e.stopPropagation();
        setOpen(!open);
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <img className="orb-img" src={startOrbPng} alt="Start" draggable={false} />
    </button>
  );
}

/* ---------- start menu ---------- */

function ProgramRow({ app, onLaunch }: { app: AppDefinition; onLaunch: () => void }) {
  return (
    <div className="sm-prog" onClick={onLaunch}>
      <span className="sm-prog-icon">{app.icon(24)}</span>
      <span className="sm-prog-name">{app.name}</span>
    </div>
  );
}

function FileRow({ node, onOpen }: { node: FSNode; onOpen: () => void }) {
  const nodes = useFS((s) => s.nodes);
  return (
    <div className="sm-prog" onClick={onOpen} title={pathOf(nodes, node.id)}>
      <span className="sm-prog-icon">{iconForNode(node, 24)}</span>
      <span className="sm-prog-name">{node.name}</span>
    </div>
  );
}

function AllProgramsTree({ onLaunch }: { onLaunch: (appId: string) => void }) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const apps = allApps();
  const groups = new Map<string, AppDefinition[]>();
  const loose: AppDefinition[] = [];
  for (const a of apps) {
    if (a.startGroup) {
      const list = groups.get(a.startGroup) ?? [];
      list.push(a);
      groups.set(a.startGroup, list);
    } else {
      loose.push(a);
    }
  }
  return (
    <div className="sm-programs sm-tree">
      {loose.map((a) => (
        <ProgramRow key={a.id} app={a} onLaunch={() => onLaunch(a.id)} />
      ))}
      {[...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, list]) => (
        <div key={name}>
          <div
            className="sm-prog sm-folder"
            onClick={() => setOpenGroups((s) => ({ ...s, [name]: !s[name] }))}
          >
            <span className="sm-prog-icon">
              <FolderGlyph open={!!openGroups[name]} />
            </span>
            <span className="sm-prog-name">{name}</span>
          </div>
          {openGroups[name] &&
            list.map((a) => (
              <div key={a.id} className="sm-tree-indent">
                <ProgramRow app={a} onLaunch={() => onLaunch(a.id)} />
              </div>
            ))}
        </div>
      ))}
    </div>
  );
}

function FolderGlyph({ open }: { open: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24">
      <path
        d="M2 6 C2 5 2.6 4.4 3.6 4.4 L8.5 4.4 L10.5 6.4 L20.5 6.4 C21.4 6.4 22 7 22 7.9 L22 18 C22 19 21.4 19.6 20.5 19.6 L3.6 19.6 C2.6 19.6 2 19 2 18 Z"
        fill={open ? '#8fc0ef' : '#f7d675'}
        stroke={open ? '#4a7fb5' : '#c9a53f'}
      />
    </svg>
  );
}

export function UserAvatar({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48">
      <rect x="1" y="1" width="46" height="46" rx="4" fill="#79b83c" stroke="#3f6e1a" />
      <g transform="translate(24 25)">
        {[0, 60, 120, 180, 240, 300].map((deg) => (
          <ellipse
            key={deg}
            rx="5.5"
            ry="10"
            transform={`rotate(${deg}) translate(0 -9)`}
            fill="#fff"
            opacity="0.95"
          />
        ))}
        <circle r="5" fill="#ffd34d" stroke="#d9a520" />
      </g>
    </svg>
  );
}

const RIGHT_LINKS: { label: string; path?: string; app?: string; sep?: boolean; icon: string }[] = [
  { label: 'Documents', app: 'explorer', path: 'C:\\Users\\User\\Documents', icon: docsIcon },
  { label: 'Pictures', app: 'explorer', path: 'C:\\Users\\User\\Pictures', icon: picturesIcon },
  { label: 'Music', app: 'explorer', path: 'C:\\Users\\User\\Music', icon: musicIcon },
  { label: 'Computer', app: 'explorer', path: 'C:\\', sep: true, icon: computerIcon },
  { label: 'Control Panel', app: 'control-panel', icon: controlPanelIcon },
];

export function StartMenu() {
  const open = useShell((s) => s.startMenuOpen);
  const setOpen = useShell((s) => s.setStartMenu);
  const openCtx = useShell((s) => s.openCtxMenu);
  const pinnedApps = useSettings((s) => s.pinnedApps);
  const recentApps = useSettings((s) => s.recentApps);
  const userName = useSettings((s) => s.userName);
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setShowAll(false);
      setTimeout(() => searchRef.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);

  const leftApps = useMemo(() => {
    const ids = [...pinnedApps];
    for (const id of recentApps) if (!ids.includes(id)) ids.push(id);
    return ids.map(getApp).filter((a): a is AppDefinition => !!a).slice(0, 10);
  }, [pinnedApps, recentApps]);

  const nodes = useFS((s) => s.nodes);

  const results = useMemo(() => {
    if (!query.trim()) return null;
    const q = query.trim().toLowerCase();
    return allApps().filter((a) => a.name.toLowerCase().includes(q));
  }, [query]);

  const fileResults = useMemo(() => {
    if (!query.trim()) return null;
    const q = query.trim().toLowerCase();
    return Object.values(nodes)
      .filter(
        (n) =>
          n.id !== ROOT_ID &&
          n.id !== RECYCLE_ID &&
          extOf(n.name) !== 'lnk' &&
          !inRecycleBin(nodes, n.id) &&
          n.name.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [query, nodes]);

  if (!open) return null;

  function launch(appId: string) {
    setOpen(false);
    useWindows.getState().open(appId);
    useSettings.getState().noteLaunch(appId);
  }

  function openFile(node: FSNode) {
    setOpen(false);
    openFSNode(node);
  }

  function openLink(link: (typeof RIGHT_LINKS)[number]) {
    setOpen(false);
    if (link.app && getApp(link.app)) {
      useWindows.getState().open(link.app, link.path ? { fileArg: link.path } : undefined);
    }
  }

  return (
    <div className="start-menu" ref={ref} onPointerDown={(e) => e.stopPropagation()}>
      <div className="sm-body">
        <div className="sm-left">
          {results ? (
            <div className="sm-programs">
              <div className="sm-section-label">Programs</div>
              {results.length === 0 && (
                <div className="sm-empty">No items match your search.</div>
              )}
              {results.map((a) => (
                <ProgramRow key={a.id} app={a} onLaunch={() => launch(a.id)} />
              ))}
              {fileResults && fileResults.length > 0 && (
                <>
                  <div className="sm-section-label">Files</div>
                  {fileResults.map((n) => (
                    <FileRow key={n.id} node={n} onOpen={() => openFile(n)} />
                  ))}
                </>
              )}
            </div>
          ) : showAll ? (
            <AllProgramsTree onLaunch={launch} />
          ) : (
            <div className="sm-programs">
              {leftApps.map((a) => (
                <ProgramRow key={a.id} app={a} onLaunch={() => launch(a.id)} />
              ))}
            </div>
          )}
          <div className="sm-allprograms" onClick={() => setShowAll(!showAll)}>
            {showAll ? (
              <>
                <span className="sm-back-arrow" /> Back
              </>
            ) : (
              <>
                All Programs <span className="sm-fwd-arrow" />
              </>
            )}
          </div>
          <div className="sm-search-wrap">
            <svg className="sm-search-glyph" width="13" height="13" viewBox="0 0 13 13">
              <circle cx="5.2" cy="5.2" r="3.7" fill="none" stroke="#6d6d6d" strokeWidth="1.4" />
              <line x1="8" y1="8" x2="12" y2="12" stroke="#6d6d6d" strokeWidth="1.6" />
            </svg>
            <input
              ref={searchRef}
              className="sm-search"
              placeholder="Search programs and files"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                if (results && results.length > 0) launch(results[0].id);
                else if (fileResults && fileResults.length > 0) openFile(fileResults[0]);
              }}
            />
          </div>
        </div>
        <div className="sm-right">
          <div className="sm-avatar">
            <UserAvatar size={54} />
          </div>
          <div className="sm-user-name">{userName}</div>
          <div className="sm-links">
            {RIGHT_LINKS.map((link) => (
              <div key={link.label}>
                {link.sep && <div className="sm-right-sep" />}
                <div className="sm-link" onClick={() => openLink(link)}>
                  <img className="sm-link-icon" src={link.icon} alt="" draggable={false} />
                  <span className="sm-link-label">{link.label}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="sm-shutdown-row">
            <button
              className="sm-shutdown"
              onClick={() => {
                setOpen(false);
                useSession.getState().shutDown();
              }}
            >
              Shut down
            </button>
            <button
              className="sm-shutdown sm-shutdown-arrow"
              onClick={(e) => {
                e.stopPropagation();
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                const session = useSession.getState();
                const act = (fn: () => void) => () => {
                  setOpen(false);
                  fn();
                };
                openCtx(
                  [
                    { label: 'Restart', onClick: act(session.restart) },
                    { label: 'Sleep', onClick: act(session.sleep) },
                    { separator: true },
                    { label: 'Log off', onClick: act(session.logOff) },
                  ],
                  rect.right - 120,
                  rect.top - 8,
                );
              }}
            >
              <span className="sm-arrow-glyph" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
