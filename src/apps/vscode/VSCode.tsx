import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { EditorView, basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { undo, redo, selectAll } from '@codemirror/commands';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as tg } from '@lezer/highlight';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { html } from '@codemirror/lang-html';
import { css as cssLang } from '@codemirror/lang-css';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { cpp } from '@codemirror/lang-cpp';
import { java } from '@codemirror/lang-java';
import { registerApp, type AppProps } from '../../system/registry';
import { rasterIcon } from '../../shell/rasterIcon';
import { useShell, type CtxMenuItem } from '../../shell/shellStore';
import {
  childrenOf,
  extOf,
  pathOf,
  useFS,
  DOCUMENTS_ID,
  ROOT_ID,
  INVALID_NAME_CHARS,
  type FSNode,
} from '../../fs/fs';
import appIcon from '../../assets/icons/vscode.svg';
import icFolder from '../../assets/icons/vscode/folder-base.svg';
import icJs from '../../assets/icons/vscode/javascript.svg';
import icTs from '../../assets/icons/vscode/typescript.svg';
import icReact from '../../assets/icons/vscode/react.svg';
import icReactTs from '../../assets/icons/vscode/react_ts.svg';
import icPy from '../../assets/icons/vscode/python.svg';
import icC from '../../assets/icons/vscode/c.svg';
import icCpp from '../../assets/icons/vscode/cpp.svg';
import icHtml from '../../assets/icons/vscode/html.svg';
import icCss from '../../assets/icons/vscode/css.svg';
import icJson from '../../assets/icons/vscode/json.svg';
import icMd from '../../assets/icons/vscode/markdown.svg';
import icJava from '../../assets/icons/vscode/java.svg';
import icDoc from '../../assets/icons/vscode/document.svg';
import './vscode.css';

const FILE_ICONS: Record<string, string> = {
  js: icJs, mjs: icJs, cjs: icJs, jsx: icReact,
  ts: icTs, tsx: icReactTs, py: icPy,
  c: icC, h: icC, cpp: icCpp, cc: icCpp, cxx: icCpp, 'c++': icCpp, hpp: icCpp, hxx: icCpp,
  html: icHtml, htm: icHtml, css: icCss, json: icJson, md: icMd, markdown: icMd, java: icJava,
};
function fileIcon(name: string): string {
  return FILE_ICONS[extOf(name)] ?? icDoc;
}

/* ---- language + theme (VS Code "Dark+") ---- */

function langFor(ext: string) {
  switch (ext) {
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
      return javascript({ jsx: true });
    case 'ts':
    case 'tsx':
      return javascript({ jsx: true, typescript: true });
    case 'c':
    case 'h':
    case 'cpp':
    case 'cc':
    case 'cxx':
    case 'c++':
    case 'hpp':
    case 'hxx':
      return cpp();
    case 'java':
      return java();
    case 'py':
      return python();
    case 'html':
    case 'htm':
      return html();
    case 'css':
      return cssLang();
    case 'json':
      return json();
    case 'md':
    case 'markdown':
      return markdown();
    default:
      return [];
  }
}

const RUNNABLE = new Set(['c', 'h', 'cpp', 'cc', 'cxx', 'c++', 'hpp', 'hxx', 'py', 'js', 'mjs', 'cjs', 'java']);

interface RunLine {
  kind: 'info' | 'out' | 'err';
  text: string;
}

const LANG_LABEL: Record<string, string> = {
  js: 'JavaScript', jsx: 'JavaScript JSX', mjs: 'JavaScript', cjs: 'JavaScript',
  ts: 'TypeScript', tsx: 'TypeScript JSX', py: 'Python', html: 'HTML', htm: 'HTML',
  css: 'CSS', json: 'JSON', md: 'Markdown', markdown: 'Markdown', txt: 'Plain Text',
};

const vscodeHighlight = HighlightStyle.define([
  { tag: tg.keyword, color: '#569cd6' },
  { tag: [tg.controlKeyword, tg.moduleKeyword], color: '#c586c0' },
  { tag: [tg.name, tg.deleted, tg.character, tg.macroName], color: '#9cdcfe' },
  { tag: tg.propertyName, color: '#9cdcfe' },
  { tag: tg.function(tg.variableName), color: '#dcdcaa' },
  { tag: tg.labelName, color: '#dcdcaa' },
  { tag: [tg.constant(tg.name), tg.standard(tg.name)], color: '#569cd6' },
  { tag: [tg.typeName, tg.className, tg.namespace], color: '#4ec9b0' },
  { tag: [tg.number, tg.bool, tg.null], color: '#b5cea8' },
  { tag: [tg.string, tg.special(tg.string)], color: '#ce9178' },
  { tag: [tg.regexp, tg.escape], color: '#d16969' },
  { tag: tg.comment, color: '#6a9955', fontStyle: 'italic' },
  { tag: tg.tagName, color: '#569cd6' },
  { tag: tg.attributeName, color: '#9cdcfe' },
  { tag: [tg.operator, tg.operatorKeyword], color: '#d4d4d4' },
  { tag: tg.meta, color: '#569cd6' },
  { tag: tg.invalid, color: '#f44747' },
]);

const vscodeTheme = EditorView.theme(
  {
    '&': { color: '#d4d4d4', backgroundColor: '#1e1e1e', height: '100%' },
    '.cm-content': {
      fontFamily: "'Consolas','Courier New',monospace",
      fontSize: '13px',
      caretColor: '#aeafad',
    },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#aeafad' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: '#264f78',
    },
    '.cm-gutters': { backgroundColor: '#1e1e1e', color: '#858585', border: 'none' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: '#c6c6c6' },
    '.cm-activeLine': { backgroundColor: 'rgba(255,255,255,0.035)' },
    '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 14px', minWidth: '28px' },
    '.cm-scroller': { fontFamily: "'Consolas','Courier New',monospace" },
    '.cm-foldPlaceholder': { backgroundColor: '#2d2d2d', border: 'none', color: '#888' },
  },
  { dark: true },
);

function editorExtensions(
  ext: string,
  onDoc: (t: string) => void,
  onCursor: (l: number, c: number) => void,
  onSave: () => void,
  onRun: () => void,
) {
  return [
    basicSetup,
    vscodeTheme,
    syntaxHighlighting(vscodeHighlight),
    langFor(ext),
    keymap.of([
      { key: 'Mod-s', preventDefault: true, run: () => (onSave(), true) },
      { key: 'Mod-Enter', preventDefault: true, run: () => (onRun(), true) },
    ]),
    EditorView.updateListener.of((u) => {
      if (u.docChanged) onDoc(u.state.doc.toString());
      if (u.selectionSet || u.docChanged) {
        const head = u.state.selection.main.head;
        const line = u.state.doc.lineAt(head);
        onCursor(line.number, head - line.from + 1);
      }
    }),
  ];
}

/* ---- open file model ---- */

interface OpenFile {
  id: string;
  name: string;
  path: string;
  saved: string;
  text: string;
}

/* ---- Explorer helpers ---- */

function sortNodes(a: FSNode, b: FSNode): number {
  if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
  return a.name.localeCompare(b.name);
}

type Editing =
  | { mode: 'newFile'; parentId: string }
  | { mode: 'newFolder'; parentId: string }
  | { mode: 'rename'; nodeId: string };

interface TreeCtx {
  activeId: string | null;
  editing: Editing | null;
  onOpen: (n: FSNode) => void;
  onContext: (e: ReactMouseEvent, node: FSNode) => void;
  commitCreate: (name: string) => void;
  commitRename: (id: string, name: string) => void;
  cancelEdit: () => void;
}
const Ctx = createContext<TreeCtx>(null as unknown as TreeCtx);

function InlineInput({
  depth,
  initial,
  folder,
  onCommit,
  onCancel,
}: {
  depth: number;
  initial: string;
  folder: boolean;
  onCommit: (v: string) => void;
  onCancel: () => void;
}) {
  const [v, setV] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    const dot = initial.lastIndexOf('.');
    if (dot > 0) ref.current?.setSelectionRange(0, dot);
    else ref.current?.select();
  }, [initial]);
  function finish(commit: boolean) {
    if (done.current) return;
    done.current = true;
    if (commit && v.trim()) onCommit(v.trim());
    else onCancel();
  }
  return (
    <div className="vsc-tree-row editing" style={{ paddingLeft: 8 + depth * 12 }}>
      {folder ? (
        <>
          <span className="vsc-chevron">›</span>
          <img className="vsc-file-icon" src={icFolder} alt="" />
        </>
      ) : (
        <>
          <span className="vsc-indent" />
          <img className="vsc-file-icon" src={icDoc} alt="" />
        </>
      )}
      <input
        ref={ref}
        className="vsc-inline-input"
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') finish(true);
          else if (e.key === 'Escape') finish(false);
        }}
        onBlur={() => finish(true)}
      />
    </div>
  );
}

function TreeNode({ node, depth }: { node: FSNode; depth: number }) {
  const nodes = useFS((s) => s.nodes);
  const ctx = useContext(Ctx);
  const [open, setOpen] = useState(depth < 1);

  const creatingHere =
    ctx.editing != null && ctx.editing.mode !== 'rename' && ctx.editing.parentId === node.id;
  const renamingThis = ctx.editing?.mode === 'rename' && ctx.editing.nodeId === node.id;
  const pad = { paddingLeft: 8 + depth * 12 };

  if (node.type === 'folder') {
    const expanded = open || creatingHere;
    const kids = childrenOf(nodes, node.id).sort(sortNodes);
    return (
      <>
        {renamingThis ? (
          <InlineInput
            depth={depth}
            initial={node.name}
            folder
            onCommit={(v) => ctx.commitRename(node.id, v)}
            onCancel={ctx.cancelEdit}
          />
        ) : (
          <div
            className="vsc-tree-row"
            style={pad}
            onClick={() => setOpen((o) => !o)}
            onContextMenu={(e) => ctx.onContext(e, node)}
          >
            <span className={`vsc-chevron${expanded ? ' open' : ''}`}>›</span>
            <img className="vsc-file-icon" src={icFolder} alt="" />
            <span className="vsc-tree-name">{node.name}</span>
          </div>
        )}
        {expanded && (
          <>
            {creatingHere && (
              <InlineInput
                depth={depth + 1}
                initial=""
                folder={ctx.editing?.mode === 'newFolder'}
                onCommit={ctx.commitCreate}
                onCancel={ctx.cancelEdit}
              />
            )}
            {kids.map((k) => (
              <TreeNode key={k.id} node={k} depth={depth + 1} />
            ))}
          </>
        )}
      </>
    );
  }

  if (renamingThis) {
    return (
      <InlineInput
        depth={depth}
        initial={node.name}
        folder={false}
        onCommit={(v) => ctx.commitRename(node.id, v)}
        onCancel={ctx.cancelEdit}
      />
    );
  }
  return (
    <div
      className={`vsc-tree-row file${ctx.activeId === node.id ? ' active' : ''}`}
      style={pad}
      onClick={() => ctx.onOpen(node)}
      onContextMenu={(e) => ctx.onContext(e, node)}
    >
      <span className="vsc-indent" />
      <img className="vsc-file-icon" src={fileIcon(node.name)} alt="" />
      <span className="vsc-tree-name">{node.name}</span>
    </div>
  );
}

/* ---- activity bar ---- */

function ActIcon({ d, active }: { d: string; active?: boolean }) {
  return (
    <div className={`vsc-act${active ? ' active' : ''}`}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d={d} />
      </svg>
    </div>
  );
}

function HeaderBtn({ title, d, onClick }: { title: string; d: string; onClick: (e: ReactMouseEvent) => void }) {
  return (
    <button className="vsc-hbtn" title={title} onClick={onClick}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d={d} />
      </svg>
    </button>
  );
}

/* ---- main app ---- */

function VSCodeApp(_props: AppProps) {
  const nodes = useFS((s) => s.nodes);
  const writeFile = useFS((s) => s.writeFile);
  const createFile = useFS((s) => s.createFile);
  const createFolder = useFS((s) => s.createFolder);
  const renameNode = useFS((s) => s.rename);
  const recycle = useFS((s) => s.recycle);
  const openCtx = useShell((s) => s.openCtxMenu);

  const homeId = useMemo(() => {
    const home = nodes[DOCUMENTS_ID]?.parentId;
    return home && nodes[home] ? home : ROOT_ID;
  }, [nodes]);
  const [rootId, setRootId] = useState(homeId);
  const root = nodes[rootId] ?? nodes[homeId] ?? nodes[ROOT_ID];

  const [openFiles, setOpenFiles] = useState<OpenFile[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [runLines, setRunLines] = useState<RunLine[]>([]);

  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const filesRef = useRef<OpenFile[]>(openFiles);
  const activeRef = useRef<string | null>(activeId);
  const runRef = useRef<() => void>(() => {});
  const panelBodyRef = useRef<HTMLDivElement>(null);
  filesRef.current = openFiles;
  activeRef.current = activeId;

  function updateActiveText(text: string) {
    const id = activeRef.current;
    if (id) setOpenFiles((prev) => prev.map((x) => (x.id === id ? { ...x, text } : x)));
  }
  function saveActive() {
    const id = activeRef.current;
    if (!id) return;
    const f = filesRef.current.find((x) => x.id === id);
    if (!f) return;
    writeFile(id, f.text);
    setOpenFiles((prev) => prev.map((x) => (x.id === id ? { ...x, saved: x.text } : x)));
  }

  async function runFile() {
    const id = activeRef.current;
    const f = filesRef.current.find((x) => x.id === id);
    if (!f) return;
    const ext = extOf(f.name);
    if (!RUNNABLE.has(ext)) {
      setPanelOpen(true);
      setRunLines([{ kind: 'err', text: `Cannot run .${ext} files. Runnable: C, C++, Python, JavaScript, Java.` }]);
      return;
    }
    if (id) {
      writeFile(id, f.text);
      setOpenFiles((prev) => prev.map((x) => (x.id === id ? { ...x, saved: x.text } : x)));
    }
    setPanelOpen(true);
    setRunning(true);
    setRunLines([{ kind: 'info', text: `> Running ${f.name}` }]);
    try {
      const resp = await fetch('/__run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ext, code: f.text }),
      });
      const r = await resp.json();
      const lines: RunLine[] = [{ kind: 'info', text: `> Running ${f.name}` }];
      if (r.stage === 'compile' && !r.ok) {
        lines.push({ kind: 'err', text: r.stderr || 'Compilation failed.' });
        lines.push({ kind: 'info', text: `Build failed (exit ${r.exitCode}).` });
      } else {
        if (r.stdout) lines.push({ kind: 'out', text: r.stdout.replace(/\n$/, '') });
        if (r.stderr) lines.push({ kind: 'err', text: r.stderr.replace(/\n$/, '') });
        if (r.timedOut) lines.push({ kind: 'err', text: 'Execution timed out.' });
        lines.push({
          kind: 'info',
          text: `Process exited with code ${r.exitCode}${r.durationMs != null ? ` (${r.durationMs} ms)` : ''}.`,
        });
      }
      setRunLines(lines);
    } catch {
      setRunLines([
        { kind: 'info', text: `> Running ${f.name}` },
        { kind: 'err', text: 'Could not reach the code runner. It only works while the dev server (npm run dev) is running.' },
      ]);
    } finally {
      setRunning(false);
    }
  }
  runRef.current = runFile;

  // Create the editor once.
  useEffect(() => {
    if (!hostRef.current) return;
    const view = new EditorView({ parent: hostRef.current });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // Load the active file's document when the tab changes.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const f = filesRef.current.find((x) => x.id === activeId);
    view.setState(
      EditorState.create({
        doc: f ? f.text : '',
        extensions: editorExtensions(
          f ? extOf(f.name) : '',
          updateActiveText,
          (l, c) => setCursor({ line: l, col: c }),
          saveActive,
          () => runRef.current(),
        ),
      }),
    );
    if (f) view.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  function openFile(n: FSNode) {
    if (n.type !== 'file') return;
    setActiveId(n.id);
    setOpenFiles((prev) => {
      if (prev.some((x) => x.id === n.id)) return prev;
      const content = nodes[n.id]?.content ?? '';
      return [...prev, { id: n.id, name: n.name, path: pathOf(nodes, n.id), saved: content, text: content }];
    });
  }

  function closeEditor(id: string) {
    setOpenFiles((prev) => {
      const idx = prev.findIndex((x) => x.id === id);
      const next = prev.filter((x) => x.id !== id);
      if (activeRef.current === id) {
        const fallback = next[idx] ?? next[idx - 1] ?? next[next.length - 1] ?? null;
        setActiveId(fallback ? fallback.id : null);
      }
      return next;
    });
  }
  function closeTab(id: string, e: ReactMouseEvent) {
    e.stopPropagation();
    closeEditor(id);
  }

  function commitCreate(name: string) {
    if (!editing || editing.mode === 'rename') return;
    if (INVALID_NAME_CHARS.test(name)) {
      setEditing(null);
      return;
    }
    const parentId = editing.parentId;
    if (editing.mode === 'newFile') {
      const id = createFile(parentId, name);
      setEditing(null);
      const node = useFS.getState().nodes[id];
      if (node) openFile(node);
    } else {
      createFolder(parentId, name);
      setEditing(null);
    }
  }

  function commitRename(id: string, name: string) {
    if (INVALID_NAME_CHARS.test(name) || !name) {
      setEditing(null);
      return;
    }
    renameNode(id, name);
    setEditing(null);
    setOpenFiles((prev) =>
      prev.map((x) =>
        x.id === id ? { ...x, name, path: pathOf(useFS.getState().nodes, id) } : x,
      ),
    );
  }

  function doDelete(node: FSNode) {
    recycle(node.id);
    setOpenFiles((prev) => {
      const next = prev.filter((x) => x.id !== node.id);
      if (activeRef.current === node.id) setActiveId(next.length ? next[next.length - 1].id : null);
      return next;
    });
  }

  function onContext(e: ReactMouseEvent, node: FSNode) {
    e.preventDefault();
    e.stopPropagation();
    const items =
      node.type === 'folder'
        ? [
            { label: 'New File...', onClick: () => setEditing({ mode: 'newFile', parentId: node.id }) },
            { label: 'New Folder...', onClick: () => setEditing({ mode: 'newFolder', parentId: node.id }) },
            { separator: true },
            { label: 'Open Folder', onClick: () => setRootId(node.id) },
            { separator: true },
            { label: 'Rename...', onClick: () => setEditing({ mode: 'rename', nodeId: node.id }) },
            { label: 'Delete', onClick: () => doDelete(node) },
          ]
        : [
            { label: 'Open', onClick: () => openFile(node) },
            { separator: true },
            { label: 'Rename...', onClick: () => setEditing({ mode: 'rename', nodeId: node.id }) },
            { label: 'Delete', onClick: () => doDelete(node) },
          ];
    openCtx(items, e.clientX, e.clientY);
  }

  function onRootContext(e: ReactMouseEvent) {
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    openCtx(
      [
        { label: 'New File...', onClick: () => setEditing({ mode: 'newFile', parentId: rootId }) },
        { label: 'New Folder...', onClick: () => setEditing({ mode: 'newFolder', parentId: rootId }) },
      ],
      e.clientX,
      e.clientY,
    );
  }

  useEffect(() => {
    if (panelBodyRef.current) panelBodyRef.current.scrollTop = panelBodyRef.current.scrollHeight;
  }, [runLines, running]);

  const active = openFiles.find((x) => x.id === activeId) ?? null;
  const activeExt = active ? extOf(active.name) : '';

  function menuItems(name: string): CtxMenuItem[] {
    const v = viewRef.current;
    const focus = () => v && v.focus();
    switch (name) {
      case 'File':
        return [
          { label: 'New File...', onClick: () => setEditing({ mode: 'newFile', parentId: rootId }) },
          { label: 'New Folder...', onClick: () => setEditing({ mode: 'newFolder', parentId: rootId }) },
          { separator: true },
          { label: 'Save', accel: 'Ctrl+S', disabled: !active, onClick: saveActive },
          { label: 'Close Editor', disabled: !active, onClick: () => active && closeEditor(active.id) },
        ];
      case 'Edit':
        return [
          { label: 'Undo', accel: 'Ctrl+Z', disabled: !active, onClick: () => v && (undo(v), focus()) },
          { label: 'Redo', accel: 'Ctrl+Y', disabled: !active, onClick: () => v && (redo(v), focus()) },
          { separator: true },
          { label: 'Select All', accel: 'Ctrl+A', disabled: !active, onClick: () => v && (selectAll(v), focus()) },
        ];
      case 'Selection':
        return [{ label: 'Select All', disabled: !active, onClick: () => v && (selectAll(v), focus()) }];
      case 'View':
        return [{ label: panelOpen ? 'Hide Output' : 'Show Output', accel: 'Ctrl+J', onClick: () => setPanelOpen((o) => !o) }];
      case 'Go':
        return [
          { label: 'Open Parent Folder', disabled: !canGoUp, onClick: () => root && root.parentId && setRootId(root.parentId) },
        ];
      case 'Run':
        return [
          { label: 'Run File', accel: 'Ctrl+Enter', disabled: !active, onClick: () => void runFile() },
          { separator: true },
          { label: panelOpen ? 'Hide Output' : 'Show Output', onClick: () => setPanelOpen((o) => !o) },
        ];
      case 'Terminal':
        return [
          { label: 'Run Active File', disabled: !active, onClick: () => void runFile() },
          { separator: true },
          { label: 'Clear Output', onClick: () => setRunLines([]) },
        ];
      case 'Help':
        return [
          {
            label: 'About Visual Studio Code',
            onClick: () => {
              setPanelOpen(true);
              setRunLines([
                {
                  kind: 'info',
                  text: 'Visual Studio Code — Windows 7 web clone\nEditor: CodeMirror 6\nRunner: local gcc / g++ / python3 / node / java via the dev server.',
                },
              ]);
            },
          },
        ];
      default:
        return [{ label: '(nothing here yet)', disabled: true }];
    }
  }
  function openMenu(name: string, e: ReactMouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    openCtx(menuItems(name), r.left, r.bottom);
  }
  const MENUS = ['File', 'Edit', 'Selection', 'View', 'Go', 'Run', 'Terminal', 'Help'];
  const creatingAtRoot = editing != null && editing.mode !== 'rename' && editing.parentId === rootId;
  const rootKids = root ? childrenOf(nodes, root.id).sort(sortNodes) : [];
  const canGoUp = !!root && !!root.parentId && !!nodes[root.parentId];

  const ctxValue: TreeCtx = {
    activeId,
    editing,
    onOpen: openFile,
    onContext,
    commitCreate,
    commitRename,
    cancelEdit: () => setEditing(null),
  };

  return (
    <div className="vsc">
      <div className="vsc-menubar">
        {MENUS.map((m) => (
          <span key={m} className="vsc-menu" onClick={(e) => openMenu(m, e)}>
            {m}
          </span>
        ))}
      </div>
      <div className="vsc-body">
        <div className="vsc-activitybar">
          <ActIcon d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" active />
          <ActIcon d="M10 3a7 7 0 1 0 4.5 12.4L20 21M10 3a7 7 0 0 1 0 14" />
          <ActIcon d="M7 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM7 8v8M7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM17 10c0 4-6 3-6 6" />
          <ActIcon d="M6 4l12 8-12 8z" />
          <ActIcon d="M4 8h6V4M14 4h6v6M20 14v6h-6M10 20H4v-6" />
        </div>
        <div className="vsc-sidebar">
          <div className="vsc-sb-header">
            <span>Explorer</span>
          </div>
          <div className="vsc-sb-folder">
            {canGoUp && (
              <HeaderBtn
                title="Open parent folder"
                d="M5 12h14M5 12l6-6M5 12l6 6"
                onClick={() => root && root.parentId && setRootId(root.parentId)}
              />
            )}
            <span className="vsc-sb-folder-name">{(root?.name ?? 'C:').toUpperCase()}</span>
            <span className="vsc-sb-actions">
              <HeaderBtn
                title="New File"
                d="M14 3v5h5M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
                onClick={() => setEditing({ mode: 'newFile', parentId: rootId })}
              />
              <HeaderBtn
                title="New Folder"
                d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 11v5M9.5 13.5h5"
                onClick={() => setEditing({ mode: 'newFolder', parentId: rootId })}
              />
            </span>
          </div>
          <div className="vsc-tree" onContextMenu={onRootContext}>
            <Ctx.Provider value={ctxValue}>
              {creatingAtRoot && (
                <InlineInput
                  depth={0}
                  initial=""
                  folder={editing?.mode === 'newFolder'}
                  onCommit={commitCreate}
                  onCancel={() => setEditing(null)}
                />
              )}
              {rootKids.map((k) => (
                <TreeNode key={k.id} node={k} depth={0} />
              ))}
            </Ctx.Provider>
          </div>
        </div>
        <div className="vsc-main">
          <div className="vsc-tabs">
            <div className="vsc-tablist">
              {openFiles.map((f) => (
                <div
                  key={f.id}
                  className={`vsc-tab${f.id === activeId ? ' active' : ''}`}
                  onClick={() => setActiveId(f.id)}
                  title={f.path}
                >
                  <img className="vsc-file-icon" src={fileIcon(f.name)} alt="" />
                  <span className="vsc-tab-name">{f.name}</span>
                  <span
                    className={`vsc-tab-close${f.text !== f.saved ? ' dirty' : ''}`}
                    onClick={(e) => closeTab(f.id, e)}
                  >
                    {f.text !== f.saved ? '●' : '×'}
                  </span>
                </div>
              ))}
            </div>
            <button
              className="vsc-run-btn"
              title="Run File (Ctrl+Enter)"
              disabled={!active || running || !RUNNABLE.has(activeExt)}
              onClick={() => void runFile()}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 4l14 8-14 8z" />
              </svg>
              Run
            </button>
          </div>
          <div className="vsc-editor" ref={hostRef} style={{ display: active ? 'block' : 'none' }} />
          {!active && (
            <div className="vsc-welcome">
              <img className="vsc-welcome-logo" src={appIcon} alt="" />
              <div className="vsc-welcome-title">Visual Studio Code</div>
              <div className="vsc-welcome-sub">Editing evolved</div>
              <div className="vsc-welcome-hint">
                Open a file from the Explorer, or right-click / use the toolbar to create files and folders.
              </div>
            </div>
          )}
          {panelOpen && (
            <div className="vsc-panel">
              <div className="vsc-panel-head">
                <span className="vsc-panel-tab active">Output</span>
                <span className="vsc-panel-actions">
                  <button title="Clear" onClick={() => setRunLines([])}>
                    &#9003;
                  </button>
                  <button title="Close Panel" onClick={() => setPanelOpen(false)}>
                    &times;
                  </button>
                </span>
              </div>
              <div className="vsc-panel-body" ref={panelBodyRef}>
                {running && <div className="vsc-run-line info">Running&hellip;</div>}
                {runLines.map((l, i) => (
                  <pre key={i} className={`vsc-run-line ${l.kind}`}>
                    {l.text}
                  </pre>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="vsc-statusbar">
        <div className="vsc-status-left">
          <span className="vsc-status-item">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6 8v8M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 10c0 4-6 3-6 6" />
            </svg>
            main
          </span>
        </div>
        <div className="vsc-status-right">
          {active && <span className="vsc-status-item">Ln {cursor.line}, Col {cursor.col}</span>}
          {active && <span className="vsc-status-item">Spaces: 2</span>}
          {active && <span className="vsc-status-item">UTF-8</span>}
          <span className="vsc-status-item">
            {LANG_LABEL[activeExt] ?? (activeExt ? activeExt.toUpperCase() : 'Plain Text')}
          </span>
        </div>
      </div>
    </div>
  );
}

registerApp({
  id: 'vscode',
  name: 'Visual Studio Code',
  icon: rasterIcon(appIcon),
  component: VSCodeApp,
  defaultSize: { w: 900, h: 600 },
  minSize: { w: 520, h: 340 },
  multiInstance: false,
  fileAssociations: ['js', 'jsx', 'ts', 'tsx', 'py', 'css', 'html', 'htm', 'json', 'md'],
  startGroup: 'Accessories',
  accent: 'rgba(0, 122, 204, 0.85)',
});
