import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';

export interface FSNode {
  id: string;
  name: string;
  type: 'folder' | 'file';
  parentId: string | null;
  content?: string;
  createdAt: number;
  modifiedAt: number;
  /** Original parent, kept while the node sits in the Recycle Bin. */
  restoreParentId?: string;
}

export const ROOT_ID = 'root';
export const RECYCLE_ID = 'recycle';
export const DESKTOP_ID = 'desktop';
export const DOCUMENTS_ID = 'documents';

export const INVALID_NAME_CHARS = /[\\/:*?"<>|]/;

let idCounter = 0;
function nid(): string {
  idCounter += 1;
  return `n${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

/* ---------- pure helpers ---------- */

export function extOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toLowerCase() : '';
}

export function childrenOf(
  nodes: Record<string, FSNode>,
  parentId: string | null,
): FSNode[] {
  return Object.values(nodes).filter((n) => n.parentId === parentId);
}

/** Absolute path like "C:\Users\User\Desktop". */
export function pathOf(nodes: Record<string, FSNode>, id: string): string {
  const parts: string[] = [];
  let cur: FSNode | undefined = nodes[id];
  while (cur) {
    parts.unshift(cur.name);
    cur = cur.parentId ? nodes[cur.parentId] : undefined;
  }
  const path = parts.join('\\');
  return path === 'C:' ? 'C:\\' : path;
}

/** Resolve "C:\Users\User" (case-insensitive, / tolerated) to a node id. */
export function resolvePath(
  nodes: Record<string, FSNode>,
  path: string,
): string | null {
  const parts = path.replace(/\//g, '\\').split('\\').filter(Boolean);
  if (parts.length === 0 || parts[0].toLowerCase() !== 'c:') return null;
  let cur = ROOT_ID;
  for (const part of parts.slice(1)) {
    const next = childrenOf(nodes, cur).find(
      (n) => n.name.toLowerCase() === part.toLowerCase(),
    );
    if (!next) return null;
    cur = next.id;
  }
  return cur;
}

/** True if the node is inside (or is) the Recycle Bin. */
export function inRecycleBin(nodes: Record<string, FSNode>, id: string): boolean {
  let cur: FSNode | undefined = nodes[id];
  while (cur) {
    if (cur.id === RECYCLE_ID) return true;
    cur = cur.parentId ? nodes[cur.parentId] : undefined;
  }
  return false;
}

function uniqueName(
  nodes: Record<string, FSNode>,
  parentId: string,
  desired: string,
): string {
  const siblings = new Set(
    childrenOf(nodes, parentId).map((n) => n.name.toLowerCase()),
  );
  if (!siblings.has(desired.toLowerCase())) return desired;
  const dot = desired.lastIndexOf('.');
  const base = dot > 0 ? desired.slice(0, dot) : desired;
  const ext = dot > 0 ? desired.slice(dot) : '';
  for (let i = 2; ; i++) {
    const cand = `${base} (${i})${ext}`;
    if (!siblings.has(cand.toLowerCase())) return cand;
  }
}

function descendantsOf(nodes: Record<string, FSNode>, id: string): string[] {
  const out: string[] = [id];
  for (let i = 0; i < out.length; i++) {
    for (const n of Object.values(nodes)) {
      if (n.parentId === out[i]) out.push(n.id);
    }
  }
  return out;
}

/* ---------- seed ---------- */

const WELCOME_TEXT = `Welcome to Windows 7!

This is a fully working virtual file system stored in your browser.
Try creating, renaming and deleting files - everything persists
across reloads. Deleted items go to the Recycle Bin and can be
restored from there.
`;

function seed(): Record<string, FSNode> {
  const t = Date.now();
  const nodes: Record<string, FSNode> = {};
  const mk = (
    id: string,
    name: string,
    type: 'folder' | 'file',
    parentId: string | null,
    content?: string,
  ) => {
    nodes[id] = { id, name, type, parentId, content, createdAt: t, modifiedAt: t };
  };
  mk(ROOT_ID, 'C:', 'folder', null);
  mk(RECYCLE_ID, 'Recycle Bin', 'folder', null);
  mk('windows', 'Windows', 'folder', ROOT_ID);
  mk('program-files', 'Program Files', 'folder', ROOT_ID);
  mk('users', 'Users', 'folder', ROOT_ID);
  mk('user', 'User', 'folder', 'users');
  mk(DESKTOP_ID, 'Desktop', 'folder', 'user');
  mk(DOCUMENTS_ID, 'Documents', 'folder', 'user');
  mk('pictures', 'Pictures', 'folder', 'user');
  mk('music', 'Music', 'folder', 'user');
  mk('downloads', 'Downloads', 'folder', 'user');
  mk(nid(), 'Getting Started.txt', 'file', DOCUMENTS_ID, WELCOME_TEXT);
  return nodes;
}

/* ---------- store ---------- */

interface FSState {
  nodes: Record<string, FSNode>;
  /** App ids that already got a desktop shortcut (deleting one is final). */
  seededShortcuts: string[];
  createFolder: (parentId: string, name?: string) => string;
  createFile: (parentId: string, name: string, content?: string) => string;
  /** Returns false when the name is invalid or already taken. */
  rename: (id: string, name: string) => boolean;
  writeFile: (id: string, content: string) => void;
  move: (id: string, parentId: string) => void;
  /** Deep-copy a node (and its subtree) into a target folder. */
  copyNode: (id: string, targetParentId: string) => void;
  recycle: (id: string) => void;
  restoreNode: (id: string) => void;
  restoreAll: () => void;
  emptyRecycle: () => void;
  deleteForever: (id: string) => void;
  addShortcut: (appId: string, name: string) => void;
}

/** localStorage writes debounced per key; flushed on unload. */
const pending = new Map<string, string>();
const timers = new Map<string, number>();
function flush(name: string) {
  const v = pending.get(name);
  if (v !== undefined) {
    localStorage.setItem(name, v);
    pending.delete(name);
  }
}
const debouncedStorage: StateStorage = {
  getItem: (name) => localStorage.getItem(name),
  setItem: (name, value) => {
    pending.set(name, value);
    window.clearTimeout(timers.get(name));
    timers.set(name, window.setTimeout(() => flush(name), 250));
  },
  removeItem: (name) => {
    pending.delete(name);
    localStorage.removeItem(name);
  },
};
window.addEventListener('beforeunload', () => {
  for (const name of [...pending.keys()]) flush(name);
});

export const useFS = create<FSState>()(
  persist(
    (set, get) => ({
      nodes: seed(),
      seededShortcuts: [],

      createFolder: (parentId, name = 'New Folder') => {
        const id = nid();
        set((s) => {
          const t = Date.now();
          const node: FSNode = {
            id,
            name: uniqueName(s.nodes, parentId, name),
            type: 'folder',
            parentId,
            createdAt: t,
            modifiedAt: t,
          };
          return { nodes: { ...s.nodes, [id]: node } };
        });
        return id;
      },

      createFile: (parentId, name, content = '') => {
        const id = nid();
        set((s) => {
          const t = Date.now();
          const node: FSNode = {
            id,
            name: uniqueName(s.nodes, parentId, name),
            type: 'file',
            parentId,
            content,
            createdAt: t,
            modifiedAt: t,
          };
          return { nodes: { ...s.nodes, [id]: node } };
        });
        return id;
      },

      rename: (id, name) => {
        const trimmed = name.trim();
        const { nodes } = get();
        const node = nodes[id];
        if (!node || !trimmed || INVALID_NAME_CHARS.test(trimmed)) return false;
        if (trimmed.toLowerCase() !== node.name.toLowerCase()) {
          const taken = childrenOf(nodes, node.parentId).some(
            (n) => n.id !== id && n.name.toLowerCase() === trimmed.toLowerCase(),
          );
          if (taken) return false;
        }
        set((s) => ({
          nodes: {
            ...s.nodes,
            [id]: { ...s.nodes[id], name: trimmed, modifiedAt: Date.now() },
          },
        }));
        return true;
      },

      writeFile: (id, content) =>
        set((s) => {
          const node = s.nodes[id];
          if (!node || node.type !== 'file') return s;
          return {
            nodes: {
              ...s.nodes,
              [id]: { ...node, content, modifiedAt: Date.now() },
            },
          };
        }),

      move: (id, parentId) =>
        set((s) => {
          const node = s.nodes[id];
          if (!node || id === parentId) return s;
          if (descendantsOf(s.nodes, id).includes(parentId)) return s;
          return {
            nodes: {
              ...s.nodes,
              [id]: {
                ...node,
                parentId,
                name: uniqueName(s.nodes, parentId, node.name),
              },
            },
          };
        }),

      copyNode: (id, targetParentId) =>
        set((s) => {
          const src = s.nodes[id];
          if (!src) return s;
          if (descendantsOf(s.nodes, id).includes(targetParentId)) return s;
          const nodes = { ...s.nodes };
          const t = Date.now();
          const cloneRec = (srcId: string, parentId: string, topLevel: boolean) => {
            const orig = s.nodes[srcId];
            const newId = nid();
            nodes[newId] = {
              ...orig,
              id: newId,
              parentId,
              name: topLevel ? uniqueName(nodes, parentId, orig.name) : orig.name,
              createdAt: t,
              modifiedAt: t,
              restoreParentId: undefined,
            };
            for (const child of childrenOf(s.nodes, srcId)) {
              cloneRec(child.id, newId, false);
            }
          };
          cloneRec(id, targetParentId, true);
          return { nodes };
        }),

      recycle: (id) =>
        set((s) => {
          const node = s.nodes[id];
          if (!node || !node.parentId || id === RECYCLE_ID) return s;
          if (inRecycleBin(s.nodes, id)) return s;
          return {
            nodes: {
              ...s.nodes,
              [id]: { ...node, parentId: RECYCLE_ID, restoreParentId: node.parentId },
            },
          };
        }),

      restoreNode: (id) =>
        set((s) => {
          const node = s.nodes[id];
          if (!node || node.parentId !== RECYCLE_ID) return s;
          const target =
            node.restoreParentId && s.nodes[node.restoreParentId]
              ? node.restoreParentId
              : DESKTOP_ID;
          return {
            nodes: {
              ...s.nodes,
              [id]: {
                ...node,
                parentId: target,
                name: uniqueName(s.nodes, target, node.name),
                restoreParentId: undefined,
              },
            },
          };
        }),

      restoreAll: () => {
        const binned = childrenOf(get().nodes, RECYCLE_ID);
        for (const n of binned) get().restoreNode(n.id);
      },

      emptyRecycle: () =>
        set((s) => {
          const doomed = new Set(
            childrenOf(s.nodes, RECYCLE_ID).flatMap((n) =>
              descendantsOf(s.nodes, n.id),
            ),
          );
          const nodes: Record<string, FSNode> = {};
          for (const n of Object.values(s.nodes)) {
            if (!doomed.has(n.id)) nodes[n.id] = n;
          }
          return { nodes };
        }),

      deleteForever: (id) =>
        set((s) => {
          if (id === ROOT_ID || id === RECYCLE_ID) return s;
          const doomed = new Set(descendantsOf(s.nodes, id));
          const nodes: Record<string, FSNode> = {};
          for (const n of Object.values(s.nodes)) {
            if (!doomed.has(n.id)) nodes[n.id] = n;
          }
          return { nodes };
        }),

      addShortcut: (appId, name) => {
        get().createFile(DESKTOP_ID, `${name}.lnk`, appId);
        set((s) => ({ seededShortcuts: [...s.seededShortcuts, appId] }));
      },
    }),
    {
      name: 'win7.fs.v1',
      storage: createJSONStorage(() => debouncedStorage),
      partialize: (s) => ({ nodes: s.nodes, seededShortcuts: s.seededShortcuts }),
    },
  ),
);
