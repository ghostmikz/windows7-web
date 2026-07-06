import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as RPointerEvent,
} from 'react';
import {
  DESKTOP_ID,
  RECYCLE_ID,
  childrenOf,
  extOf,
  pathOf,
  useFS,
  type FSNode,
} from '../fs/fs';
import {
  GRID_METRICS,
  GRID_PAD,
  useDesktopLayout,
  type GridPos,
  type SortBy,
} from './desktopStore';
import { useShell, type CtxMenuItem } from './shellStore';
import { useWindows } from '../system/windows';
import { allApps, getApp } from '../system/registry';
import { playError, playRecycle } from '../system/sounds';
import {
  FolderIcon,
  RecycleBinIcon,
  ShortcutBadge,
  TextFileIcon,
  iconForNode,
} from './icons';
import { openFSNode } from './openNode';
import './desktop-icons.css';

const TASKBAR_H = 40;

interface Entry {
  id: string;
  node: FSNode | null; // null = the virtual Recycle Bin desktop entry
  label: string;
}

function displayName(node: FSNode): string {
  return extOf(node.name) === 'lnk' ? node.name.slice(0, -4) : node.name;
}

function sortEntries(list: FSNode[], sortBy: SortBy): FSNode[] {
  const arr = [...list];
  arr.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    if (sortBy === 'date') return b.modifiedAt - a.modifiedAt;
    if (sortBy === 'type') {
      const d = extOf(a.name).localeCompare(extOf(b.name));
      if (d !== 0) return d;
    }
    return a.name.localeCompare(b.name);
  });
  return arr;
}

function formatDate(t: number): string {
  return new Date(t).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

/* ---------- properties dialog ---------- */

function PropertiesDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const nodes = useFS((s) => s.nodes);
  const isBin = id === RECYCLE_ID;
  const node = nodes[id];
  if (!node) return null;
  const binItems = childrenOf(nodes, RECYCLE_ID).length;
  const name = isBin ? 'Recycle Bin' : displayName(node);
  const type = isBin
    ? 'Recycle Bin'
    : node.type === 'folder'
      ? 'File folder'
      : extOf(node.name) === 'lnk'
        ? 'Shortcut'
        : `${extOf(node.name).toUpperCase() || 'File'} File`;
  const rows: [string, string][] = [
    ['Type:', type],
    ...(isBin
      ? ([['Contains:', `${binItems} item${binItems === 1 ? '' : 's'}`]] as [
          string,
          string,
        ][])
      : ([
          ['Location:', node.parentId ? pathOf(nodes, node.parentId) : ''],
          ...(node.type === 'file'
            ? ([['Size:', `${(node.content ?? '').length} bytes`]] as [string, string][])
            : []),
          ['Created:', formatDate(node.createdAt)],
          ['Modified:', formatDate(node.modifiedAt)],
        ] as [string, string][])),
  ];
  return (
    <div className="props-overlay" onPointerDown={(e) => e.stopPropagation()}>
      <div className="props-dialog">
        <div className="props-title">
          <span>{name} Properties</span>
          <button className="props-x" aria-label="Close" onClick={onClose}>
            <svg width="9" height="9" viewBox="0 0 9 9">
              <path d="M1 1 L8 8 M8 1 L1 8" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </button>
        </div>
        <div className="props-body">
          <div className="props-head">
            <span className="props-icon">
              {isBin ? (
                <RecycleBinIcon size={36} full={binItems > 0} />
              ) : (
                iconForNode(node, 36)
              )}
            </span>
            <span className="props-name">{name}</span>
          </div>
          <div className="props-sep" />
          {rows.map(([k, v]) => (
            <div key={k} className="props-row">
              <span className="props-k">{k}</span>
              <span className="props-v">{v}</span>
            </div>
          ))}
        </div>
        <div className="props-footer">
          <button className="props-ok" onClick={onClose}>
            OK
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- desktop icon grid ---------- */

interface IconDrag {
  id: string;
  px: number;
  py: number;
  active: boolean;
}

interface BandDrag {
  x: number;
  y: number;
}

export function DesktopIcons() {
  const nodes = useFS((s) => s.nodes);
  const positions = useDesktopLayout((s) => s.positions);
  const iconSize = useDesktopLayout((s) => s.iconSize);
  const sortBy = useDesktopLayout((s) => s.sortBy);
  const openCtx = useShell((s) => s.openCtxMenu);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [propsId, setPropsId] = useState<string | null>(null);
  const [band, setBand] = useState<{ x: number; y: number; w: number; h: number } | null>(
    null,
  );
  const [, setViewportTick] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const elMap = useRef(new Map<string, HTMLDivElement>());
  const iconDrag = useRef<IconDrag | null>(null);
  const bandDrag = useRef<BandDrag | null>(null);

  const metrics = GRID_METRICS[iconSize];
  const rows = Math.max(
    1,
    Math.floor((window.innerHeight - TASKBAR_H - GRID_PAD * 2) / metrics.h),
  );

  useEffect(() => {
    const onResize = () => setViewportTick((t) => t + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Give every registered app a desktop shortcut exactly once.
  useEffect(() => {
    const fs = useFS.getState();
    for (const app of allApps()) {
      if (!fs.seededShortcuts.includes(app.id)) fs.addShortcut(app.id, app.name);
    }
  }, []);

  const desktopNodes = useMemo(
    () => sortEntries(childrenOf(nodes, DESKTOP_ID), sortBy),
    [nodes, sortBy],
  );
  const binCount = useMemo(() => childrenOf(nodes, RECYCLE_ID).length, [nodes]);

  const entries: Entry[] = useMemo(
    () => [
      { id: RECYCLE_ID, node: null, label: 'Recycle Bin' },
      ...desktopNodes.map((n) => ({ id: n.id, node: n, label: displayName(n) })),
    ],
    [desktopNodes],
  );

  // Grid placement: explicit positions win, the rest flow down each column.
  const layout = useMemo(() => {
    const map = new Map<string, GridPos>();
    const occupied = new Set<string>();
    for (const e of entries) {
      const p = positions[e.id];
      if (p) {
        map.set(e.id, p);
        occupied.add(`${p.col},${p.row}`);
      }
    }
    let col = 0;
    let row = 0;
    for (const e of entries) {
      if (map.has(e.id)) continue;
      while (occupied.has(`${col},${row}`)) {
        row += 1;
        if (row >= rows) {
          row = 0;
          col += 1;
        }
      }
      map.set(e.id, { col, row });
      occupied.add(`${col},${row}`);
    }
    return map;
  }, [entries, positions, rows]);

  function cellRect(pos: GridPos) {
    return {
      x: GRID_PAD + pos.col * metrics.w,
      y: GRID_PAD + pos.row * metrics.h,
      w: metrics.w,
      h: metrics.h,
    };
  }

  function nearestFreeCell(want: GridPos, skipId: string): GridPos {
    const occupied = new Set<string>();
    for (const [id, p] of layout) {
      if (id !== skipId) occupied.add(`${p.col},${p.row}`);
    }
    if (!occupied.has(`${want.col},${want.row}`)) return want;
    let { col, row } = want;
    for (;;) {
      row += 1;
      if (row >= rows) {
        row = 0;
        col += 1;
      }
      if (!occupied.has(`${col},${row}`)) return { col, row };
    }
  }

  /* ---- open / delete / rename actions ---- */

  function openEntry(entry: Entry) {
    if (entry.id === RECYCLE_ID) {
      const bin = useFS.getState().nodes[RECYCLE_ID];
      if (bin) openFSNode(bin);
      return;
    }
    if (entry.node) openFSNode(entry.node);
  }

  function deleteEntry(id: string) {
    if (id === RECYCLE_ID) return;
    useFS.getState().recycle(id);
    useDesktopLayout.getState().clearPos(id);
    setSelected(new Set());
    playRecycle();
  }

  function commitRename(node: FSNode, value: string) {
    setRenamingId(null);
    const trimmed = value.trim();
    if (!trimmed || trimmed === displayName(node)) return;
    const full = extOf(node.name) === 'lnk' ? `${trimmed}.lnk` : trimmed;
    if (!useFS.getState().rename(node.id, full)) playError();
  }

  /* ---- keyboard ---- */

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return;
      if (selected.size !== 1) return;
      const id = [...selected][0];
      const entry = entries.find((x) => x.id === id);
      if (!entry) return;
      if (e.key === 'Enter') {
        openEntry(entry);
      } else if (e.key === 'F2' && entry.node) {
        setRenamingId(id);
      } else if (e.key === 'Delete' && entry.node) {
        deleteEntry(id);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, entries]);

  /* ---- icon pointer handling (select + drag to reposition) ---- */

  function onIconDown(entry: Entry) {
    return (e: RPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (e.ctrlKey) {
        setSelected((s) => {
          const next = new Set(s);
          if (next.has(entry.id)) next.delete(entry.id);
          else next.add(entry.id);
          return next;
        });
      } else if (!selected.has(entry.id)) {
        setSelected(new Set([entry.id]));
      }
      iconDrag.current = { id: entry.id, px: e.clientX, py: e.clientY, active: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    };
  }

  function onIconMove(e: RPointerEvent<HTMLDivElement>) {
    const d = iconDrag.current;
    if (!d) return;
    const dx = e.clientX - d.px;
    const dy = e.clientY - d.py;
    if (!d.active) {
      if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      d.active = true;
    }
    const el = elMap.current.get(d.id);
    if (el) el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  }

  function onIconUp(e: RPointerEvent<HTMLDivElement>) {
    const d = iconDrag.current;
    if (!d) return;
    iconDrag.current = null;
    const el = elMap.current.get(d.id);
    if (el) el.style.transform = '';
    if (!d.active) return;
    const pos = layout.get(d.id);
    if (!pos) return;
    const rect = cellRect(pos);
    const cx = rect.x + e.clientX - d.px + metrics.w / 2;
    const cy = rect.y + e.clientY - d.py + metrics.h / 2;
    const want: GridPos = {
      col: Math.max(0, Math.floor((cx - GRID_PAD) / metrics.w)),
      row: Math.min(rows - 1, Math.max(0, Math.floor((cy - GRID_PAD) / metrics.h))),
    };
    useDesktopLayout.getState().setPos(d.id, nearestFreeCell(want, d.id));
  }

  /* ---- context menus ---- */

  function iconMenu(entry: Entry): CtxMenuItem[] {
    if (entry.id === RECYCLE_ID) {
      return [
        {
          label: 'Open',
          bold: true,
          disabled: !getApp('explorer'),
          onClick: () => openEntry(entry),
        },
        { separator: true },
        {
          label: 'Empty Recycle Bin',
          disabled: binCount === 0,
          onClick: () => {
            useFS.getState().emptyRecycle();
            playRecycle();
          },
        },
        {
          label: 'Restore all items',
          disabled: binCount === 0,
          onClick: () => useFS.getState().restoreAll(),
        },
        { separator: true },
        { label: 'Properties', onClick: () => setPropsId(RECYCLE_ID) },
      ];
    }
    return [
      { label: 'Open', bold: true, onClick: () => openEntry(entry) },
      { separator: true },
      { label: 'Rename', onClick: () => setRenamingId(entry.id) },
      { label: 'Delete', onClick: () => deleteEntry(entry.id) },
      { separator: true },
      { label: 'Properties', onClick: () => setPropsId(entry.id) },
    ];
  }

  function desktopMenu(): CtxMenuItem[] {
    const dl = useDesktopLayout.getState();
    const mkSize = (label: string, size: typeof iconSize) => ({
      label,
      checked: iconSize === size,
      onClick: () => dl.setIconSize(size),
    });
    const mkSort = (label: string, s: SortBy) => ({
      label,
      checked: sortBy === s,
      onClick: () => dl.setSortBy(s),
    });
    return [
      {
        label: 'View',
        submenu: [
          mkSize('Large icons', 'large'),
          mkSize('Medium icons', 'medium'),
          mkSize('Small icons', 'small'),
        ],
      },
      {
        label: 'Sort by',
        submenu: [
          mkSort('Name', 'name'),
          mkSort('Date modified', 'date'),
          mkSort('Item type', 'type'),
        ],
      },
      { label: 'Refresh', onClick: () => setViewportTick((t) => t + 1) },
      { separator: true },
      {
        label: 'New',
        submenu: [
          {
            label: 'Folder',
            icon: <FolderIcon size={16} />,
            onClick: () => {
              const id = useFS.getState().createFolder(DESKTOP_ID);
              setSelected(new Set([id]));
              setRenamingId(id);
            },
          },
          {
            label: 'Text Document',
            icon: <TextFileIcon size={16} />,
            onClick: () => {
              const id = useFS
                .getState()
                .createFile(DESKTOP_ID, 'New Text Document.txt');
              setSelected(new Set([id]));
              setRenamingId(id);
            },
          },
        ],
      },
      { separator: true },
      {
        label: 'Personalize',
        disabled: !getApp('control-panel'),
        onClick: () => useWindows.getState().open('control-panel'),
      },
    ];
  }

  /* ---- background pointer handling (deselect + rubber-band select) ---- */

  function onBgDown(e: RPointerEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget || e.button !== 0) return;
    setSelected(new Set());
    bandDrag.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onBgMove(e: RPointerEvent<HTMLDivElement>) {
    const b = bandDrag.current;
    if (!b) return;
    const x = Math.min(b.x, e.clientX);
    const y = Math.min(b.y, e.clientY);
    const w = Math.abs(e.clientX - b.x);
    const h = Math.abs(e.clientY - b.y);
    if (w < 3 && h < 3) return;
    setBand({ x, y, w, h });
    const hit = new Set<string>();
    for (const entry of entries) {
      const pos = layout.get(entry.id);
      if (!pos) continue;
      const r = cellRect(pos);
      if (x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y) {
        hit.add(entry.id);
      }
    }
    setSelected(hit);
  }

  function onBgUp() {
    bandDrag.current = null;
    setBand(null);
  }

  /* ---- render ---- */

  return (
    <div
      ref={rootRef}
      className="desktop-icons"
      onPointerDown={onBgDown}
      onPointerMove={onBgMove}
      onPointerUp={onBgUp}
      onContextMenu={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        openCtx(desktopMenu(), e.clientX, e.clientY);
      }}
    >
      {entries.map((entry) => {
        const pos = layout.get(entry.id)!;
        const rect = cellRect(pos);
        const isSel = selected.has(entry.id);
        const isRenaming = renamingId === entry.id && entry.node;
        const isLnk = entry.node ? extOf(entry.node.name) === 'lnk' : false;
        return (
          <div
            key={entry.id}
            ref={(el) => {
              if (el) elMap.current.set(entry.id, el);
              else elMap.current.delete(entry.id);
            }}
            className={`d-icon${isSel ? ' selected' : ''}`}
            style={{ left: rect.x, top: rect.y, width: metrics.w, height: metrics.h }}
            onPointerDown={onIconDown(entry)}
            onPointerMove={onIconMove}
            onPointerUp={onIconUp}
            onDoubleClick={() => openEntry(entry)}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setSelected(new Set([entry.id]));
              openCtx(iconMenu(entry), e.clientX, e.clientY);
            }}
          >
            <span className="d-icon-img" style={{ width: metrics.icon, height: metrics.icon }}>
              {entry.id === RECYCLE_ID ? (
                <RecycleBinIcon size={metrics.icon} full={binCount > 0} />
              ) : (
                iconForNode(entry.node!, metrics.icon)
              )}
              {isLnk && (
                <span className="d-icon-badge">
                  <ShortcutBadge />
                </span>
              )}
            </span>
            {isRenaming ? (
              <input
                className="d-icon-rename"
                defaultValue={entry.label}
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
                onPointerDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitRename(entry.node!, e.currentTarget.value);
                  } else if (e.key === 'Escape') {
                    setRenamingId(null);
                  }
                }}
                onBlur={(e) => commitRename(entry.node!, e.currentTarget.value)}
              />
            ) : (
              <span className="d-icon-label">{entry.label}</span>
            )}
          </div>
        );
      })}
      {band && (
        <div
          className="select-band"
          style={{ left: band.x, top: band.y, width: band.w, height: band.h }}
        />
      )}
      {propsId && <PropertiesDialog id={propsId} onClose={() => setPropsId(null)} />}
    </div>
  );
}
