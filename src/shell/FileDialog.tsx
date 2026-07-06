import { useMemo, useState } from 'react';
import { create } from 'zustand';
import {
  DOCUMENTS_ID,
  INVALID_NAME_CHARS,
  childrenOf,
  extOf,
  pathOf,
  resolvePath,
  useFS,
  type FSNode,
} from '../fs/fs';
import { playError } from '../system/sounds';
import { FolderIcon, iconForNode } from './icons';
import './file-dialog.css';

export interface FileDialogResult {
  parentId: string;
  name: string;
  /** Set when the chosen name is an existing file. */
  nodeId?: string;
}

export interface FileDialogOptions {
  mode: 'open' | 'save';
  title?: string;
  /** Only show files with these extensions (folders always show). */
  exts?: string[];
  defaultName?: string;
  /** Starting folder path; defaults to Documents. */
  startDir?: string;
}

type FDRequest = FileDialogOptions & {
  resolve: (r: FileDialogResult | null) => void;
};

const useFDStore = create<{ req: FDRequest | null }>(() => ({ req: null }));

/** Show the shared Open/Save dialog. Resolves null on cancel. */
export function showFileDialog(opts: FileDialogOptions): Promise<FileDialogResult | null> {
  return new Promise((resolve) => {
    useFDStore.setState({ req: { ...opts, resolve } });
  });
}

const SHORTCUTS: { label: string; path: string }[] = [
  { label: 'Desktop', path: 'C:\\Users\\User\\Desktop' },
  { label: 'Documents', path: 'C:\\Users\\User\\Documents' },
  { label: 'Pictures', path: 'C:\\Users\\User\\Pictures' },
  { label: 'Music', path: 'C:\\Users\\User\\Music' },
  { label: 'Downloads', path: 'C:\\Users\\User\\Downloads' },
  { label: 'Computer', path: 'C:\\' },
];

function DialogView({ req }: { req: FDRequest }) {
  const nodes = useFS((s) => s.nodes);
  const [curId, setCurId] = useState<string>(() => {
    return (
      (req.startDir && resolvePath(useFS.getState().nodes, req.startDir)) ||
      DOCUMENTS_ID
    );
  });
  const [name, setName] = useState(req.defaultName ?? '');
  const [overwriteFor, setOverwriteFor] = useState<FSNode | null>(null);

  const entries = useMemo(() => {
    const list = childrenOf(nodes, curId).filter(
      (n) =>
        n.type === 'folder' ||
        !req.exts ||
        req.exts.includes(extOf(n.name)),
    );
    list.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [nodes, curId, req.exts]);

  function done(r: FileDialogResult | null) {
    useFDStore.setState({ req: null });
    req.resolve(r);
  }

  function pickExisting(file: FSNode) {
    done({ parentId: curId, name: file.name, nodeId: file.id });
  }

  function confirm() {
    if (req.mode === 'open') {
      const match = entries.find(
        (n) => n.type === 'file' && n.name.toLowerCase() === name.trim().toLowerCase(),
      );
      if (match) pickExisting(match);
      else playError();
      return;
    }
    // save
    let finalName = name.trim();
    if (!finalName || INVALID_NAME_CHARS.test(finalName)) {
      playError();
      return;
    }
    if (req.exts?.length && !finalName.includes('.')) {
      finalName = `${finalName}.${req.exts[0]}`;
    }
    const existing = childrenOf(nodes, curId).find(
      (n) => n.type === 'file' && n.name.toLowerCase() === finalName.toLowerCase(),
    );
    if (existing) {
      setOverwriteFor(existing);
      return;
    }
    done({ parentId: curId, name: finalName });
  }

  const cur = nodes[curId];
  const upDisabled = !cur?.parentId;

  return (
    <div className="fd-overlay" onPointerDown={(e) => e.stopPropagation()}>
      <div className="fd-dialog">
        <div className="fd-title">
          <span>{req.title ?? (req.mode === 'open' ? 'Open' : 'Save As')}</span>
          <button className="props-x" aria-label="Cancel" onClick={() => done(null)}>
            <svg width="9" height="9" viewBox="0 0 9 9">
              <path d="M1 1 L8 8 M8 1 L1 8" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </button>
        </div>
        <div className="fd-addr-row">
          <button
            className="fd-up"
            title="Up one level"
            disabled={upDisabled}
            onClick={() => cur?.parentId && setCurId(cur.parentId)}
          >
            <svg width="12" height="12" viewBox="0 0 12 12">
              <path
                d="M6 10 V2 M2.5 5.5 L6 2 L9.5 5.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <div className="fd-addr">{pathOf(nodes, curId)}</div>
        </div>
        <div className="fd-body">
          <div className="fd-side">
            {SHORTCUTS.map((s) => {
              const id = resolvePath(nodes, s.path);
              return (
                <div
                  key={s.label}
                  className={`fd-side-item${id === curId ? ' cur' : ''}`}
                  onClick={() => id && setCurId(id)}
                >
                  <FolderIcon size={18} />
                  <span>{s.label}</span>
                </div>
              );
            })}
          </div>
          <div className="fd-list">
            {entries.length === 0 && <div className="fd-empty">This folder is empty.</div>}
            {entries.map((n) => (
              <div
                key={n.id}
                className={`fd-item${
                  n.type === 'file' && n.name === name ? ' selected' : ''
                }`}
                onClick={() => {
                  if (n.type === 'file') setName(n.name);
                }}
                onDoubleClick={() => {
                  if (n.type === 'folder') setCurId(n.id);
                  else if (req.mode === 'open') pickExisting(n);
                  else setName(n.name);
                }}
              >
                <span className="fd-item-icon">{iconForNode(n, 18)}</span>
                <span className="fd-item-name">{n.name}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="fd-footer">
          <label className="fd-name-row">
            <span>File name:</span>
            <input
              className="fd-name"
              value={name}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') confirm();
                if (e.key === 'Escape') done(null);
              }}
            />
          </label>
          {req.exts?.length ? (
            <div className="fd-type-row">
              <span>Save as type:</span>
              <span className="fd-type">
                {req.exts.map((e) => `*.${e}`).join(';')}
              </span>
            </div>
          ) : null}
          <div className="fd-buttons">
            <button className="fd-btn primary" onClick={confirm}>
              {req.mode === 'open' ? 'Open' : 'Save'}
            </button>
            <button className="fd-btn" onClick={() => done(null)}>
              Cancel
            </button>
          </div>
        </div>
        {overwriteFor && (
          <div className="fd-confirm">
            <div className="fd-confirm-box">
              <div className="fd-confirm-text">
                {overwriteFor.name} already exists.
                <br />
                Do you want to replace it?
              </div>
              <div className="fd-buttons">
                <button
                  className="fd-btn primary"
                  onClick={() => pickExisting(overwriteFor)}
                >
                  Yes
                </button>
                <button className="fd-btn" onClick={() => setOverwriteFor(null)}>
                  No
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function FileDialogHost() {
  const req = useFDStore((s) => s.req);
  if (!req) return null;
  return <DialogView req={req} />;
}
