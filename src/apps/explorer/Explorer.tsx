import { useEffect, useMemo, useState } from 'react';
import { rasterIcon } from '../../shell/rasterIcon';
import appIconPng from '../../assets/icons/explorer.png';
import { registerApp, type AppProps } from '../../system/registry';
import { useWindows } from '../../system/windows';
import { playError, playRecycle } from '../../system/sounds';
import {
  DESKTOP_ID,
  DOCUMENTS_ID,
  RECYCLE_ID,
  ROOT_ID,
  childrenOf,
  extOf,
  inRecycleBin,
  pathOf,
  resolvePath,
  useFS,
  type FSNode,
} from '../../fs/fs';
import { useShell, type CtxMenuItem } from '../../shell/shellStore';
import {
  FolderIcon,
  RecycleBinIcon,
  ShortcutBadge,
  iconForNode,
} from '../../shell/icons';
import { openFSNode } from '../../shell/openNode';
import './explorer.css';

type ViewMode = 'icons' | 'list' | 'details';

/** Shared cut/copy clipboard across every Explorer window. */
let clip: { mode: 'copy' | 'cut'; ids: string[] } | null = null;

function typeOf(node: FSNode): string {
  if (node.type === 'folder') return 'File folder';
  const ext = extOf(node.name);
  if (ext === 'lnk') return 'Shortcut';
  if (ext === 'txt') return 'Text Document';
  return ext ? `${ext.toUpperCase()} File` : 'File';
}

function fmtDate(t: number): string {
  return new Date(t).toLocaleString(undefined, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function fmtSize(node: FSNode): string {
  if (node.type === 'folder') return '';
  const bytes = (node.content ?? '').length;
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/* ---------- nav tree ---------- */

function TreeFolder({
  id,
  depth,
  curId,
  expanded,
  onToggle,
  onNav,
}: {
  id: string;
  depth: number;
  curId: string;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  onNav: (id: string) => void;
}) {
  const nodes = useFS((s) => s.nodes);
  const node = nodes[id];
  if (!node) return null;
  const kids = childrenOf(nodes, id)
    .filter((n) => n.type === 'folder')
    .sort((a, b) => a.name.localeCompare(b.name));
  const isOpen = expanded.has(id);
  return (
    <div>
      <div
        className={`ex-tree-row${curId === id ? ' cur' : ''}`}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={() => onNav(id)}
      >
        <span
          className={`ex-tree-tri${isOpen ? ' open' : ''}${kids.length === 0 ? ' none' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggle(id);
          }}
        />
        <span className="ex-tree-icon">
          {id === RECYCLE_ID ? (
            <RecycleBinIcon size={16} full={kids.length > 0} />
          ) : (
            <FolderIcon size={16} />
          )}
        </span>
        <span className="ex-tree-name">{id === ROOT_ID ? 'Local Disk (C:)' : node.name}</span>
      </div>
      {isOpen &&
        kids.map((k) => (
          <TreeFolder
            key={k.id}
            id={k.id}
            depth={depth + 1}
            curId={curId}
            expanded={expanded}
            onToggle={onToggle}
            onNav={onNav}
          />
        ))}
    </div>
  );
}

/* ---------- explorer app ---------- */

function ExplorerApp({ windowId, fileArg }: AppProps) {
  const nodes = useFS((s) => s.nodes);
  const openCtx = useShell((s) => s.openCtxMenu);

  const [history, setHistory] = useState<string[]>(() => {
    const startNodes = useFS.getState().nodes;
    if (fileArg === 'Recycle Bin') return [RECYCLE_ID];
    const id = fileArg ? resolvePath(startNodes, fileArg) : null;
    return [id ?? DOCUMENTS_ID];
  });
  const [hIndex, setHIndex] = useState(0);
  const [view, setView] = useState<ViewMode>('icons');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [addressEdit, setAddressEdit] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set([ROOT_ID, 'users', 'user']),
  );
  const [, setClipTick] = useState(0);

  const curId = history[hIndex];
  const cur = nodes[curId];
  const inBin = curId === RECYCLE_ID || inRecycleBin(nodes, curId);

  const curName =
    curId === RECYCLE_ID
      ? 'Recycle Bin'
      : curId === ROOT_ID
        ? 'Local Disk (C:)'
        : cur?.name ?? 'Explorer';

  useEffect(() => {
    useWindows.getState().setTitle(windowId, curName);
  }, [windowId, curName]);

  // Deleted-out-from-under-us folder: bounce to Documents.
  useEffect(() => {
    if (!cur) {
      setHistory([DOCUMENTS_ID]);
      setHIndex(0);
    }
  }, [cur]);

  const entries = useMemo(() => {
    const list = childrenOf(nodes, curId);
    list.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [nodes, curId]);

  function navigate(id: string) {
    if (id === curId) return;
    setHistory((h) => [...h.slice(0, hIndex + 1), id]);
    setHIndex((i) => i + 1);
    setSel(new Set());
    setRenamingId(null);
    setAddressEdit(null);
  }

  function goBack() {
    if (hIndex > 0) {
      setHIndex(hIndex - 1);
      setSel(new Set());
    }
  }

  function goForward() {
    if (hIndex < history.length - 1) {
      setHIndex(hIndex + 1);
      setSel(new Set());
    }
  }

  function goUp() {
    if (cur?.parentId) navigate(cur.parentId);
  }

  function openEntry(node: FSNode) {
    if (inBin) return; // items in the bin don't open
    if (node.type === 'folder') navigate(node.id);
    else openFSNode(node);
  }

  function deleteSel() {
    const fs = useFS.getState();
    for (const id of sel) {
      if (inBin) fs.deleteForever(id);
      else fs.recycle(id);
    }
    if (sel.size > 0) playRecycle();
    setSel(new Set());
  }

  function copySel(mode: 'copy' | 'cut') {
    if (sel.size === 0) return;
    clip = { mode, ids: [...sel] };
    setClipTick((t) => t + 1);
  }

  function paste() {
    if (!clip || inBin) return;
    const fs = useFS.getState();
    for (const id of clip.ids) {
      if (!fs.nodes[id]) continue;
      if (clip.mode === 'copy') fs.copyNode(id, curId);
      else fs.move(id, curId);
    }
    if (clip.mode === 'cut') clip = null;
    setClipTick((t) => t + 1);
  }

  function newFolder() {
    const id = useFS.getState().createFolder(curId);
    setSel(new Set([id]));
    setRenamingId(id);
  }

  function commitRename(node: FSNode, value: string) {
    setRenamingId(null);
    const trimmed = value.trim();
    if (!trimmed || trimmed === node.name) return;
    if (!useFS.getState().rename(node.id, trimmed)) playError();
  }

  function itemMenu(node: FSNode): CtxMenuItem[] {
    if (inBin) {
      return [
        {
          label: 'Restore',
          bold: true,
          onClick: () => useFS.getState().restoreNode(node.id),
        },
        { separator: true },
        {
          label: 'Delete permanently',
          onClick: () => {
            useFS.getState().deleteForever(node.id);
            playRecycle();
          },
        },
      ];
    }
    return [
      { label: 'Open', bold: true, onClick: () => openEntry(node) },
      { separator: true },
      {
        label: 'Cut',
        accel: 'Ctrl+X',
        onClick: () => {
          setSel(new Set([node.id]));
          clip = { mode: 'cut', ids: [node.id] };
          setClipTick((t) => t + 1);
        },
      },
      {
        label: 'Copy',
        accel: 'Ctrl+C',
        onClick: () => {
          clip = { mode: 'copy', ids: [node.id] };
          setClipTick((t) => t + 1);
        },
      },
      { separator: true },
      { label: 'Rename', onClick: () => setRenamingId(node.id) },
      {
        label: 'Delete',
        onClick: () => {
          useFS.getState().recycle(node.id);
          playRecycle();
        },
      },
    ];
  }

  function bgMenu(): CtxMenuItem[] {
    return [
      {
        label: 'View',
        submenu: [
          { label: 'Icons', checked: view === 'icons', onClick: () => setView('icons') },
          { label: 'List', checked: view === 'list', onClick: () => setView('list') },
          {
            label: 'Details',
            checked: view === 'details',
            onClick: () => setView('details'),
          },
        ],
      },
      { separator: true },
      { label: 'Paste', accel: 'Ctrl+V', disabled: !clip || inBin, onClick: paste },
      { separator: true },
      {
        label: 'New',
        submenu: [
          { label: 'Folder', icon: <FolderIcon size={16} />, onClick: newFolder },
          {
            label: 'Text Document',
            onClick: () => {
              const id = useFS
                .getState()
                .createFile(curId, 'New Text Document.txt');
              setSel(new Set([id]));
              setRenamingId(id);
            },
          },
        ],
      },
    ];
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (t instanceof HTMLInputElement) return;
    if (e.key === 'Backspace') {
      goUp();
    } else if (e.key === 'Delete') {
      deleteSel();
    } else if (e.key === 'F2' && sel.size === 1) {
      setRenamingId([...sel][0]);
    } else if (e.key === 'Enter' && sel.size === 1) {
      const node = nodes[[...sel][0]];
      if (node) openEntry(node);
    } else if (e.ctrlKey) {
      const k = e.key.toLowerCase();
      if (k === 'c') copySel('copy');
      else if (k === 'x') copySel('cut');
      else if (k === 'v') paste();
      else if (k === 'a') {
        e.preventDefault();
        setSel(new Set(entries.map((n) => n.id)));
      }
    }
  }

  /* ---- breadcrumb ---- */

  const crumbs: { id: string; label: string }[] = useMemo(() => {
    if (curId === RECYCLE_ID) return [{ id: RECYCLE_ID, label: 'Recycle Bin' }];
    const out: { id: string; label: string }[] = [];
    let walk: FSNode | undefined = cur;
    while (walk) {
      out.unshift({
        id: walk.id,
        label: walk.id === ROOT_ID ? 'Local Disk (C:)' : walk.name,
      });
      walk = walk.parentId ? nodes[walk.parentId] : undefined;
    }
    return out;
  }, [curId, cur, nodes]);

  function submitAddress(value: string) {
    setAddressEdit(null);
    const trimmed = value.trim();
    if (!trimmed) return;
    if (trimmed.toLowerCase() === 'recycle bin') {
      navigate(RECYCLE_ID);
      return;
    }
    const id = resolvePath(useFS.getState().nodes, trimmed);
    if (id) navigate(id);
    else playError();
  }

  /* ---- item rendering ---- */

  function itemProps(node: FSNode) {
    const isCut = clip?.mode === 'cut' && clip.ids.includes(node.id);
    return {
      className: `ex-item${sel.has(node.id) ? ' selected' : ''}${isCut ? ' cut' : ''}`,
      onClick: (e: React.MouseEvent) => {
        e.stopPropagation();
        if (e.ctrlKey) {
          setSel((s) => {
            const next = new Set(s);
            if (next.has(node.id)) next.delete(node.id);
            else next.add(node.id);
            return next;
          });
        } else {
          setSel(new Set([node.id]));
        }
      },
      onDoubleClick: () => openEntry(node),
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setSel(new Set([node.id]));
        openCtx(itemMenu(node), e.clientX, e.clientY);
      },
    };
  }

  function renderLabel(node: FSNode) {
    if (renamingId === node.id) {
      return (
        <input
          className="ex-rename"
          defaultValue={node.name}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') commitRename(node, e.currentTarget.value);
            else if (e.key === 'Escape') setRenamingId(null);
          }}
          onBlur={(e) => commitRename(node, e.currentTarget.value)}
        />
      );
    }
    return <span className="ex-item-name">{node.name}</span>;
  }

  const iconFor = (node: FSNode, size: number) => (
    <span className="ex-item-icon" style={{ width: size, height: size }}>
      {iconForNode(node, size)}
      {extOf(node.name) === 'lnk' && (
        <span className="ex-item-badge">
          <ShortcutBadge />
        </span>
      )}
    </span>
  );

  return (
    <div className="explorer" tabIndex={0} onKeyDown={onKeyDown}>
      <div className="ex-toolbar">
        <button
          className="ex-nav-btn"
          disabled={hIndex === 0}
          title="Back"
          onClick={goBack}
        >
          <svg width="14" height="14" viewBox="0 0 14 14">
            <path
              d="M9 2.5 L4.5 7 L9 11.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <button
          className="ex-nav-btn"
          disabled={hIndex >= history.length - 1}
          title="Forward"
          onClick={goForward}
        >
          <svg width="14" height="14" viewBox="0 0 14 14">
            <path
              d="M5 2.5 L9.5 7 L5 11.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        {addressEdit !== null ? (
          <input
            className="ex-addr-input"
            value={addressEdit}
            autoFocus
            onChange={(e) => setAddressEdit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitAddress(e.currentTarget.value);
              else if (e.key === 'Escape') setAddressEdit(null);
            }}
            onBlur={() => setAddressEdit(null)}
          />
        ) : (
          <div
            className="ex-breadcrumb"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setAddressEdit(curId === RECYCLE_ID ? 'Recycle Bin' : pathOf(nodes, curId));
              }
            }}
          >
            {crumbs.map((c, i) => (
              <span key={c.id} className="ex-crumb-wrap">
                {i > 0 && <span className="ex-crumb-sep" />}
                <button className="ex-crumb" onClick={() => navigate(c.id)}>
                  {c.label}
                </button>
              </span>
            ))}
          </div>
        )}
        <button
          className="ex-tool-btn"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            openCtx(
              [
                { label: 'Icons', checked: view === 'icons', onClick: () => setView('icons') },
                { label: 'List', checked: view === 'list', onClick: () => setView('list') },
                {
                  label: 'Details',
                  checked: view === 'details',
                  onClick: () => setView('details'),
                },
              ],
              r.right - 100,
              r.bottom,
            );
          }}
        >
          Views
        </button>
        {inBin ? (
          <>
            <button
              className="ex-tool-btn"
              disabled={entries.length === 0}
              onClick={() => {
                useFS.getState().emptyRecycle();
                playRecycle();
              }}
            >
              Empty the Recycle Bin
            </button>
            <button
              className="ex-tool-btn"
              disabled={entries.length === 0}
              onClick={() => useFS.getState().restoreAll()}
            >
              Restore all items
            </button>
          </>
        ) : (
          <button className="ex-tool-btn" onClick={newFolder}>
            New folder
          </button>
        )}
      </div>
      <div className="ex-body">
        <div className="ex-tree">
          <div className="ex-tree-section">Favorites</div>
          {[
            { label: 'Desktop', id: DESKTOP_ID },
            { label: 'Downloads', id: resolvePath(nodes, 'C:\\Users\\User\\Downloads') },
            { label: 'Documents', id: DOCUMENTS_ID },
          ].map(
            (f) =>
              f.id && (
                <div
                  key={f.label}
                  className={`ex-tree-row fav${curId === f.id ? ' cur' : ''}`}
                  onClick={() => navigate(f.id!)}
                >
                  <span className="ex-tree-icon">
                    <FolderIcon size={16} />
                  </span>
                  <span className="ex-tree-name">{f.label}</span>
                </div>
              ),
          )}
          <div className="ex-tree-section">Computer</div>
          <TreeFolder
            id={ROOT_ID}
            depth={0}
            curId={curId}
            expanded={expanded}
            onToggle={(id) =>
              setExpanded((s) => {
                const next = new Set(s);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              })
            }
            onNav={navigate}
          />
          <div className="ex-tree-section" />
          <div
            className={`ex-tree-row fav${curId === RECYCLE_ID ? ' cur' : ''}`}
            onClick={() => navigate(RECYCLE_ID)}
          >
            <span className="ex-tree-icon">
              <RecycleBinIcon
                size={16}
                full={childrenOf(nodes, RECYCLE_ID).length > 0}
              />
            </span>
            <span className="ex-tree-name">Recycle Bin</span>
          </div>
        </div>
        <div
          className={`ex-main view-${view}`}
          onClick={() => setSel(new Set())}
          onContextMenu={(e) => {
            if ((e.target as HTMLElement).closest('.ex-item')) return;
            e.preventDefault();
            openCtx(bgMenu(), e.clientX, e.clientY);
          }}
        >
          {entries.length === 0 && (
            <div className="ex-empty">This folder is empty.</div>
          )}
          {view === 'details' && entries.length > 0 && (
            <div className="ex-head-row">
              <span className="ex-col-name">Name</span>
              <span className="ex-col-date">Date modified</span>
              <span className="ex-col-type">Type</span>
              <span className="ex-col-size">Size</span>
            </div>
          )}
          {entries.map((n) =>
            view === 'details' ? (
              <div key={n.id} {...itemProps(n)}>
                <span className="ex-col-name">
                  {iconFor(n, 16)}
                  {renderLabel(n)}
                </span>
                <span className="ex-col-date">{fmtDate(n.modifiedAt)}</span>
                <span className="ex-col-type">{typeOf(n)}</span>
                <span className="ex-col-size">{fmtSize(n)}</span>
              </div>
            ) : (
              <div key={n.id} {...itemProps(n)}>
                {iconFor(n, view === 'icons' ? 42 : 16)}
                {renderLabel(n)}
              </div>
            ),
          )}
        </div>
      </div>
      <div className="ex-status">
        <span>
          {entries.length} item{entries.length === 1 ? '' : 's'}
        </span>
        {sel.size > 0 && <span>{sel.size} selected</span>}
      </div>
    </div>
  );
}

registerApp({
  id: 'explorer',
  name: 'Windows Explorer',
  icon: rasterIcon(appIconPng),
  component: ExplorerApp,
  defaultSize: { w: 780, h: 520 },
  minSize: { w: 420, h: 280 },
  multiInstance: true,
  accent: 'rgba(255, 216, 130, 0.8)',
});
