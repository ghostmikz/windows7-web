import { useEffect, useRef, useState } from 'react';
import { rasterIcon } from '../../shell/rasterIcon';
import appIconPng from '../../assets/icons/cmd.png';
import { registerApp, type AppProps } from '../../system/registry';
import { useWindows } from '../../system/windows';
import {
  ROOT_ID,
  childrenOf,
  extOf,
  pathOf,
  resolvePath,
  useFS,
} from '../../fs/fs';
import './cmd.css';

const CGA: Record<string, string> = {
  '0': '#000000', '1': '#000080', '2': '#008000', '3': '#008080',
  '4': '#800000', '5': '#800080', '6': '#808000', '7': '#c0c0c0',
  '8': '#808080', '9': '#0000ff', a: '#00ff00', b: '#00ffff',
  c: '#ff0000', d: '#ff00ff', e: '#ffff00', f: '#ffffff',
};

const HELP = `For more information on a specific command, type HELP command-name
CD       Displays the name of or changes the current directory.
CLS      Clears the screen.
COLOR    Sets the console foreground and background colors.
COPY     Copies a file to another location.
DEL      Deletes a file.
DIR      Displays a list of files and subdirectories in a directory.
ECHO     Displays messages. Use  echo text > file.txt  to write a file.
EXIT     Quits the CMD.EXE program.
HELP     Provides Help information for Windows commands.
MKDIR    Creates a directory.
TREE     Graphically displays the directory structure.
TYPE     Displays the contents of a text file.
VER      Displays the Windows version.`;

interface Line {
  text: string;
}

function CmdApp({ windowId }: AppProps) {
  const [lines, setLines] = useState<Line[]>(() => [
    { text: 'Microsoft Windows [Version 6.1.7601]' },
    { text: 'Copyright (c) 2009 Microsoft Corporation.  All rights reserved.' },
    { text: '' },
  ]);
  const [cwd, setCwd] = useState<string>(() => {
    return resolvePath(useFS.getState().nodes, 'C:\\Users\\User') ?? ROOT_ID;
  });
  const [input, setInput] = useState('');
  const [colors, setColors] = useState({ bg: '#0c0c0c', fg: '#cccccc' });
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const nodes = () => useFS.getState().nodes;
  const prompt = () => `${pathOf(nodes(), cwd)}>`;

  useEffect(() => {
    useWindows.getState().setTitle(windowId, 'Administrator: Command Prompt');
  }, [windowId]);

  useEffect(() => {
    scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight);
  }, [lines]);

  function print(...texts: string[]) {
    setLines((ls) => [...ls, ...texts.map((text) => ({ text }))]);
  }

  /** Resolve a path argument relative to cwd. Returns node id or null. */
  function resolveArg(arg: string): string | null {
    const ns = nodes();
    if (/^[a-z]:/i.test(arg)) return resolvePath(ns, arg);
    let cur = cwd;
    for (const part of arg.replace(/\//g, '\\').split('\\').filter(Boolean)) {
      if (part === '.') continue;
      if (part === '..') {
        const p = ns[cur]?.parentId;
        if (!p) return null;
        cur = p;
        continue;
      }
      const next = childrenOf(ns, cur).find(
        (n) => n.name.toLowerCase() === part.toLowerCase(),
      );
      if (!next) return null;
      cur = next.id;
    }
    return cur;
  }

  function splitParent(arg: string): { parentId: string | null; name: string } {
    const norm = arg.replace(/\//g, '\\');
    const i = norm.lastIndexOf('\\');
    if (i < 0) return { parentId: cwd, name: norm };
    const dir = norm.slice(0, i) || 'C:\\';
    return { parentId: resolveArg(dir), name: norm.slice(i + 1) };
  }

  function cmdDir(argId: string | null) {
    const ns = nodes();
    const id = argId ?? cwd;
    const node = ns[id];
    if (!node || node.type !== 'folder') {
      print('File Not Found');
      return;
    }
    const kids = childrenOf(ns, id).sort((a, b) => a.name.localeCompare(b.name));
    print(` Directory of ${pathOf(ns, id)}`, '');
    let files = 0;
    let dirs = 0;
    let bytes = 0;
    for (const k of kids) {
      const date = new Date(k.modifiedAt).toLocaleString(undefined, {
        month: '2-digit', day: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
      });
      if (k.type === 'folder') {
        dirs++;
        print(`${date}    <DIR>          ${k.name}`);
      } else {
        files++;
        const size = (k.content ?? '').length;
        bytes += size;
        print(`${date}    ${String(size).padStart(14)} ${k.name}`);
      }
    }
    print(
      `${String(files).padStart(16)} File(s) ${String(bytes).padStart(14)} bytes`,
      `${String(dirs).padStart(16)} Dir(s)`,
    );
  }

  function cmdTree(id: string, prefix: string, out: string[]) {
    const kids = childrenOf(nodes(), id).sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    kids.forEach((k, i) => {
      const last = i === kids.length - 1;
      out.push(`${prefix}${last ? '\\---' : '+---'}${k.name}`);
      if (k.type === 'folder') {
        cmdTree(k.id, prefix + (last ? '    ' : '|   '), out);
      }
    });
  }

  function execute(raw: string) {
    print(`${prompt()}${raw}`);
    const trimmed = raw.trim();
    if (!trimmed) return;

    // echo redirection: echo text > file
    const echoRedir = trimmed.match(/^echo\s+(.*?)\s*>\s*(\S.*)$/i);
    if (echoRedir) {
      const [, text, target] = echoRedir;
      const { parentId, name } = splitParent(target.trim());
      if (!parentId || !name) {
        print('The system cannot find the path specified.');
        return;
      }
      const fs = useFS.getState();
      const existing = childrenOf(fs.nodes, parentId).find(
        (n) => n.type === 'file' && n.name.toLowerCase() === name.toLowerCase(),
      );
      if (existing) fs.writeFile(existing.id, text + '\n');
      else fs.createFile(parentId, name, text + '\n');
      return;
    }

    const [cmd, ...rest] = trimmed.split(/\s+/);
    const arg = trimmed.slice(cmd.length).trim();
    const c = cmd.toLowerCase();

    switch (c) {
      case 'help':
        print(...HELP.split('\n'));
        break;
      case 'ver':
        print('', 'Microsoft Windows [Version 6.1.7601]');
        break;
      case 'cls':
        setLines([]);
        break;
      case 'exit':
        useWindows.getState().close(windowId);
        break;
      case 'echo':
        print(arg === '' ? 'ECHO is on.' : arg);
        break;
      case 'cd':
      case 'chdir': {
        if (!arg) {
          print(pathOf(nodes(), cwd));
          break;
        }
        const id = resolveArg(arg);
        if (id && nodes()[id]?.type === 'folder') setCwd(id);
        else print('The system cannot find the path specified.');
        break;
      }
      case 'dir':
        cmdDir(arg ? resolveArg(arg) : null);
        break;
      case 'type': {
        const id = arg ? resolveArg(arg) : null;
        const node = id ? nodes()[id] : null;
        if (!node || node.type !== 'file') print('The system cannot find the file specified.');
        else if (node.content?.startsWith('data:')) print(`[binary ${extOf(node.name)} data]`);
        else print(...(node.content ?? '').split('\n'));
        break;
      }
      case 'mkdir':
      case 'md': {
        if (!arg) {
          print('The syntax of the command is incorrect.');
          break;
        }
        const { parentId, name } = splitParent(arg);
        if (!parentId || !name) print('The system cannot find the path specified.');
        else useFS.getState().createFolder(parentId, name);
        break;
      }
      case 'del':
      case 'erase': {
        const id = arg ? resolveArg(arg) : null;
        const node = id ? nodes()[id] : null;
        if (!node || node.type !== 'file') print('Could Not Find the file specified.');
        else useFS.getState().deleteForever(node.id);
        break;
      }
      case 'copy': {
        const [srcArg, dstArg] = rest;
        if (!srcArg || !dstArg) {
          print('The syntax of the command is incorrect.');
          break;
        }
        const srcId = resolveArg(srcArg);
        const src = srcId ? nodes()[srcId] : null;
        if (!src || src.type !== 'file') {
          print('The system cannot find the file specified.');
          break;
        }
        const dstId = resolveArg(dstArg);
        const fs = useFS.getState();
        if (dstId && nodes()[dstId]?.type === 'folder') {
          fs.copyNode(src.id, dstId);
        } else {
          const { parentId, name } = splitParent(dstArg);
          if (!parentId || !name) {
            print('The system cannot find the path specified.');
            break;
          }
          fs.createFile(parentId, name, src.content ?? '');
        }
        print('        1 file(s) copied.');
        break;
      }
      case 'tree': {
        const id = arg ? resolveArg(arg) : cwd;
        const node = id ? nodes()[id] : null;
        if (!node || node.type !== 'folder') {
          print('Invalid path');
          break;
        }
        const out: string[] = [pathOf(nodes(), node.id)];
        cmdTree(node.id, '', out);
        print(...out);
        break;
      }
      case 'color': {
        const code = (arg || '07').toLowerCase();
        const bg = CGA[code.length === 2 ? code[0] : '0'];
        const fg = CGA[code.length === 2 ? code[1] : code[0] || '7'];
        if (!fg || !bg || (code.length === 2 && code[0] === code[1])) {
          print('Specifies color attribute of console output (e.g. COLOR 0A)');
        } else {
          setColors({ bg, fg });
        }
        break;
      }
      default:
        print(
          `'${cmd}' is not recognized as an internal or external command,`,
          'operable program or batch file.',
        );
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      const raw = input;
      setInput('');
      if (raw.trim()) {
        setHistory((h) => [...h, raw]);
        setHistIdx(-1);
      }
      execute(raw);
      print('');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const idx = histIdx === -1 ? history.length - 1 : Math.max(0, histIdx - 1);
      if (history[idx] !== undefined) {
        setInput(history[idx]);
        setHistIdx(idx);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histIdx === -1) return;
      const idx = histIdx + 1;
      if (idx >= history.length) {
        setInput('');
        setHistIdx(-1);
      } else {
        setInput(history[idx]);
        setHistIdx(idx);
      }
    }
  }

  return (
    <div
      className="cmd"
      style={{ background: colors.bg, color: colors.fg }}
      onClick={() => inputRef.current?.focus()}
    >
      <div className="cmd-scroll" ref={scrollRef}>
        {lines.map((l, i) => (
          <div key={i} className="cmd-line">
            {l.text || ' '}
          </div>
        ))}
        <div className="cmd-input-row">
          <span>{prompt()}</span>
          <input
            ref={inputRef}
            className="cmd-input"
            style={{ color: colors.fg }}
            value={input}
            autoFocus
            spellCheck={false}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>
      </div>
    </div>
  );
}

registerApp({
  id: 'cmd',
  name: 'Command Prompt',
  icon: rasterIcon(appIconPng),
  component: CmdApp,
  defaultSize: { w: 660, h: 400 },
  minSize: { w: 400, h: 220 },
  multiInstance: true,
  startGroup: 'Accessories',
  accent: 'rgba(190, 190, 190, 0.7)',
});
