import { useEffect, useRef, useState } from 'react';
import { rasterIcon } from '../../shell/rasterIcon';
import appIconPng from '../../assets/icons/notepad.png';
import { registerApp, type AppProps } from '../../system/registry';
import { useWindows } from '../../system/windows';
import { resolvePath, useFS } from '../../fs/fs';
import { showFileDialog } from '../../shell/FileDialog';
import { MenuBar, type MenuDef } from '../common/MenuBar';
import './notepad.css';

interface OpenFile {
  id: string | null;
  name: string;
}

function NotepadApp({ windowId, fileArg }: AppProps) {
  const [file, setFile] = useState<OpenFile>(() => {
    if (fileArg) {
      const nodes = useFS.getState().nodes;
      const id = resolvePath(nodes, fileArg);
      if (id && nodes[id]?.type === 'file') return { id, name: nodes[id].name };
    }
    return { id: null, name: 'Untitled' };
  });
  const [text, setText] = useState(() =>
    file.id ? useFS.getState().nodes[file.id]?.content ?? '' : '',
  );
  const [savedText, setSavedText] = useState(text);
  const [wrap, setWrap] = useState(true);
  const [cursor, setCursor] = useState({ ln: 1, col: 1 });
  const [prompt, setPrompt] = useState<{ then: () => void } | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const dirty = text !== savedText;

  useEffect(() => {
    useWindows
      .getState()
      .setTitle(windowId, `${dirty ? '*' : ''}${file.name} - Notepad`);
  }, [windowId, file.name, dirty]);

  function updateCursor() {
    const ta = taRef.current;
    if (!ta) return;
    const upto = ta.value.slice(0, ta.selectionStart);
    const lines = upto.split('\n');
    setCursor({ ln: lines.length, col: lines[lines.length - 1].length + 1 });
  }

  async function save(): Promise<boolean> {
    const fs = useFS.getState();
    if (file.id && fs.nodes[file.id]) {
      fs.writeFile(file.id, text);
      setSavedText(text);
      return true;
    }
    return saveAs();
  }

  async function saveAs(): Promise<boolean> {
    const r = await showFileDialog({
      mode: 'save',
      title: 'Save As',
      exts: ['txt'],
      defaultName: file.id ? file.name : 'Untitled.txt',
    });
    if (!r) return false;
    const fs = useFS.getState();
    if (r.nodeId) {
      fs.writeFile(r.nodeId, text);
      setFile({ id: r.nodeId, name: fs.nodes[r.nodeId].name });
    } else {
      const id = fs.createFile(r.parentId, r.name, text);
      setFile({ id, name: useFS.getState().nodes[id].name });
    }
    setSavedText(text);
    return true;
  }

  function guardUnsaved(then: () => void) {
    if (!dirty) then();
    else setPrompt({ then });
  }

  function doNew() {
    setFile({ id: null, name: 'Untitled' });
    setText('');
    setSavedText('');
  }

  async function doOpen() {
    const r = await showFileDialog({ mode: 'open', title: 'Open', exts: ['txt'] });
    if (!r?.nodeId) return;
    const nodes = useFS.getState().nodes;
    const node = nodes[r.nodeId];
    setFile({ id: node.id, name: node.name });
    setText(node.content ?? '');
    setSavedText(node.content ?? '');
  }

  function exec(cmd: string) {
    taRef.current?.focus();
    document.execCommand(cmd);
  }

  const menus: MenuDef[] = [
    {
      label: 'File',
      items: [
        { label: 'New', accel: 'Ctrl+N', onClick: () => guardUnsaved(doNew) },
        { label: 'Open...', accel: 'Ctrl+O', onClick: () => guardUnsaved(doOpen) },
        { label: 'Save', accel: 'Ctrl+S', onClick: () => void save() },
        { label: 'Save As...', onClick: () => void saveAs() },
        { separator: true },
        {
          label: 'Exit',
          onClick: () =>
            guardUnsaved(() => useWindows.getState().close(windowId)),
        },
      ],
    },
    {
      label: 'Edit',
      items: [
        { label: 'Undo', accel: 'Ctrl+Z', onClick: () => exec('undo') },
        { separator: true },
        { label: 'Cut', accel: 'Ctrl+X', onClick: () => exec('cut') },
        { label: 'Copy', accel: 'Ctrl+C', onClick: () => exec('copy') },
        {
          label: 'Paste',
          accel: 'Ctrl+V',
          onClick: async () => {
            taRef.current?.focus();
            try {
              const t = await navigator.clipboard.readText();
              document.execCommand('insertText', false, t);
            } catch {
              document.execCommand('paste');
            }
          },
        },
        { separator: true },
        {
          label: 'Select All',
          accel: 'Ctrl+A',
          onClick: () => {
            taRef.current?.focus();
            taRef.current?.select();
          },
        },
      ],
    },
    {
      label: 'Format',
      items: [
        { label: 'Word Wrap', checked: wrap, onClick: () => setWrap(!wrap) },
      ],
    },
  ];

  return (
    <div className="notepad">
      <MenuBar menus={menus} />
      <textarea
        ref={taRef}
        className={`np-text${wrap ? '' : ' nowrap'}`}
        value={text}
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value);
          updateCursor();
        }}
        onSelect={updateCursor}
        onKeyUp={updateCursor}
        onKeyDown={(e) => {
          if (!e.ctrlKey) return;
          const k = e.key.toLowerCase();
          if (k === 's') {
            e.preventDefault();
            void save();
          } else if (k === 'o') {
            e.preventDefault();
            guardUnsaved(doOpen);
          } else if (k === 'n') {
            e.preventDefault();
            guardUnsaved(doNew);
          }
        }}
      />
      <div className="np-status">
        <span>
          Ln {cursor.ln}, Col {cursor.col}
        </span>
      </div>
      {prompt && (
        <div className="np-prompt">
          <div className="np-prompt-box">
            <div className="np-prompt-text">
              Do you want to save changes to {file.name}?
            </div>
            <div className="np-prompt-btns">
              <button
                className="fd-btn primary"
                onClick={async () => {
                  const p = prompt;
                  setPrompt(null);
                  if (await save()) p.then();
                }}
              >
                Save
              </button>
              <button
                className="fd-btn"
                onClick={() => {
                  const p = prompt;
                  setPrompt(null);
                  p.then();
                }}
              >
                Don't Save
              </button>
              <button className="fd-btn" onClick={() => setPrompt(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

registerApp({
  id: 'notepad',
  name: 'Notepad',
  icon: rasterIcon(appIconPng),
  component: NotepadApp,
  defaultSize: { w: 620, h: 460 },
  minSize: { w: 280, h: 180 },
  multiInstance: true,
  fileAssociations: ['txt'],
  startGroup: 'Accessories',
  accent: 'rgba(160, 210, 255, 0.75)',
});
