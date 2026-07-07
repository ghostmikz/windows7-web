import { useEffect, useRef, useState } from 'react';
import { rasterIcon } from '../../shell/rasterIcon';
import appIconPng from '../../assets/icons/paint.png';
import { registerApp, type AppProps } from '../../system/registry';
import { useWindows } from '../../system/windows';
import { resolvePath, useFS } from '../../fs/fs';
import { showFileDialog } from '../../shell/FileDialog';
import { useShell } from '../../shell/shellStore';
import './paint.css';

const CANVAS_W = 640;
const CANVAS_H = 400;
const UNDO_LIMIT = 25;

type Tool =
  | 'pencil'
  | 'brush'
  | 'eraser'
  | 'fill'
  | 'text'
  | 'line'
  | 'rect'
  | 'ellipse';

const PALETTE = [
  '#000000', '#7f7f7f', '#880015', '#ed1c24', '#ff7f27', '#fff200',
  '#22b14c', '#00a2e8', '#3f48cc', '#a349a4', '#ffffff', '#c3c3c3',
  '#b97a57', '#ffaec9', '#ffc90e', '#efe4b0', '#b5e61d', '#99d9ea',
  '#7092be', '#c8bfe7',
];

interface OpenFile {
  id: string | null;
  name: string;
}

function PaintApp({ windowId, fileArg }: AppProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<Tool>('pencil');
  const [color, setColor] = useState('#000000');
  const [size, setSize] = useState(2);
  const [file, setFile] = useState<OpenFile>({ id: null, name: 'Untitled' });
  const [dirty, setDirty] = useState(false);
  const [textEdit, setTextEdit] = useState<{ x: number; y: number } | null>(null);
  const undoStack = useRef<ImageData[]>([]);
  const redoStack = useRef<ImageData[]>([]);
  const [, setHistTick] = useState(0);
  const drag = useRef<{ x: number; y: number; drawing: boolean } | null>(null);
  const openCtx2 = useShell((s) => s.openCtxMenu);

  const ctx = () => canvasRef.current!.getContext('2d', { willReadFrequently: true })!;

  useEffect(() => {
    const c = ctx();
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, CANVAS_W, CANVAS_H);
    if (fileArg) {
      const nodes = useFS.getState().nodes;
      const id = resolvePath(nodes, fileArg);
      const node = id ? nodes[id] : null;
      if (node?.type === 'file' && node.content?.startsWith('data:image')) {
        const img = new Image();
        img.onload = () => ctx().drawImage(img, 0, 0);
        img.src = node.content;
        setFile({ id: node.id, name: node.name });
      }
    }
    // eslint intentionally omitted: run once on mount
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    useWindows.getState().setTitle(windowId, `${dirty ? '*' : ''}${file.name} - Paint`);
  }, [windowId, file.name, dirty]);

  function pushUndo() {
    undoStack.current.push(ctx().getImageData(0, 0, CANVAS_W, CANVAS_H));
    if (undoStack.current.length > UNDO_LIMIT) undoStack.current.shift();
    redoStack.current = [];
    setHistTick((t) => t + 1);
  }

  function undo() {
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(ctx().getImageData(0, 0, CANVAS_W, CANVAS_H));
    ctx().putImageData(prev, 0, 0);
    setDirty(true);
    setHistTick((t) => t + 1);
  }

  function redo() {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(ctx().getImageData(0, 0, CANVAS_W, CANVAS_H));
    ctx().putImageData(next, 0, 0);
    setDirty(true);
    setHistTick((t) => t + 1);
  }

  function canvasPos(e: React.PointerEvent): { x: number; y: number } {
    const r = canvasRef.current!.getBoundingClientRect();
    return {
      x: Math.round(e.clientX - r.left),
      y: Math.round(e.clientY - r.top),
    };
  }

  function strokeStyle(c: CanvasRenderingContext2D) {
    c.strokeStyle = tool === 'eraser' ? '#ffffff' : color;
    c.fillStyle = c.strokeStyle;
    c.lineWidth = tool === 'eraser' ? Math.max(8, size * 4) : tool === 'brush' ? size * 2 : size;
    c.lineCap = 'round';
    c.lineJoin = 'round';
  }

  function floodFill(x: number, y: number) {
    const c = ctx();
    const img = c.getImageData(0, 0, CANVAS_W, CANVAS_H);
    const data = img.data;
    const idx = (px: number, py: number) => (py * CANVAS_W + px) * 4;
    const start = idx(x, y);
    const target = [data[start], data[start + 1], data[start + 2]];
    const hex = color;
    const rep = [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16),
    ];
    if (target[0] === rep[0] && target[1] === rep[1] && target[2] === rep[2]) return;
    const stack = [[x, y]];
    while (stack.length) {
      const [px, py] = stack.pop()!;
      if (px < 0 || py < 0 || px >= CANVAS_W || py >= CANVAS_H) continue;
      const i = idx(px, py);
      if (data[i] !== target[0] || data[i + 1] !== target[1] || data[i + 2] !== target[2]) {
        continue;
      }
      data[i] = rep[0];
      data[i + 1] = rep[1];
      data[i + 2] = rep[2];
      data[i + 3] = 255;
      stack.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
    }
    c.putImageData(img, 0, 0);
  }

  function onDown(e: React.PointerEvent) {
    if (e.button !== 0) return;
    const p = canvasPos(e);
    if (tool === 'text') {
      setTextEdit(p);
      return;
    }
    pushUndo();
    setDirty(true);
    if (tool === 'fill') {
      floodFill(p.x, p.y);
      return;
    }
    drag.current = { ...p, drawing: true };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (tool === 'pencil' || tool === 'brush' || tool === 'eraser') {
      const c = ctx();
      strokeStyle(c);
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(p.x + 0.01, p.y + 0.01);
      c.stroke();
    }
  }

  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d?.drawing) return;
    const p = canvasPos(e);
    if (tool === 'pencil' || tool === 'brush' || tool === 'eraser') {
      const c = ctx();
      strokeStyle(c);
      c.beginPath();
      c.moveTo(d.x, d.y);
      c.lineTo(p.x, p.y);
      c.stroke();
      drag.current = { ...p, drawing: true };
      return;
    }
    // shape preview on the overlay canvas
    const oc = overlayRef.current!.getContext('2d')!;
    oc.clearRect(0, 0, CANVAS_W, CANVAS_H);
    strokeStyle(oc as unknown as CanvasRenderingContext2D);
    drawShape(oc, d.x, d.y, p.x, p.y);
  }

  function drawShape(
    c: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ) {
    c.beginPath();
    if (tool === 'line') {
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
    } else if (tool === 'rect') {
      c.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    } else if (tool === 'ellipse') {
      c.ellipse(
        (x0 + x1) / 2,
        (y0 + y1) / 2,
        Math.abs(x1 - x0) / 2,
        Math.abs(y1 - y0) / 2,
        0,
        0,
        Math.PI * 2,
      );
    }
    c.stroke();
  }

  function onUp(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    if (!d?.drawing) return;
    if (tool === 'line' || tool === 'rect' || tool === 'ellipse') {
      const p = canvasPos(e);
      overlayRef.current!.getContext('2d')!.clearRect(0, 0, CANVAS_W, CANVAS_H);
      const c = ctx();
      strokeStyle(c);
      drawShape(c, d.x, d.y, p.x, p.y);
    }
  }

  function commitText(value: string) {
    const pos = textEdit;
    setTextEdit(null);
    if (!pos || !value.trim()) return;
    pushUndo();
    setDirty(true);
    const c = ctx();
    c.fillStyle = color;
    c.font = `${12 + size * 4}px 'Segoe UI', sans-serif`;
    c.textBaseline = 'top';
    c.fillText(value, pos.x, pos.y);
  }

  async function save(): Promise<void> {
    const data = canvasRef.current!.toDataURL('image/png');
    const fs = useFS.getState();
    if (file.id && fs.nodes[file.id]) {
      fs.writeFile(file.id, data);
      setDirty(false);
      return;
    }
    const r = await showFileDialog({
      mode: 'save',
      title: 'Save As',
      exts: ['png'],
      defaultName: 'Untitled.png',
      startDir: 'C:\\Users\\User\\Pictures',
    });
    if (!r) return;
    if (r.nodeId) {
      fs.writeFile(r.nodeId, data);
      setFile({ id: r.nodeId, name: fs.nodes[r.nodeId].name });
    } else {
      const id = fs.createFile(r.parentId, r.name, data);
      setFile({ id, name: useFS.getState().nodes[id].name });
    }
    setDirty(false);
  }

  async function open() {
    const r = await showFileDialog({
      mode: 'open',
      title: 'Open',
      exts: ['png'],
      startDir: 'C:\\Users\\User\\Pictures',
    });
    if (!r?.nodeId) return;
    const node = useFS.getState().nodes[r.nodeId];
    if (!node.content?.startsWith('data:image')) return;
    const img = new Image();
    img.onload = () => {
      const c = ctx();
      c.fillStyle = '#fff';
      c.fillRect(0, 0, CANVAS_W, CANVAS_H);
      c.drawImage(img, 0, 0);
    };
    img.src = node.content;
    setFile({ id: node.id, name: node.name });
    setDirty(false);
    undoStack.current = [];
    redoStack.current = [];
  }

  const TOOLS: { id: Tool; label: string; glyph: string }[] = [
    { id: 'pencil', label: 'Pencil', glyph: 'M3 17 L13 7 l4 4 L7 21 H3 Z M14 6 l3-3 4 4 -3 3 Z' },
    { id: 'fill', label: 'Fill with color', glyph: 'M12 3 l8 8 -8 8 -8 -8 Z M20 15 c2 3 2 5 0 5 s-2-2 0-5 Z' },
    { id: 'text', label: 'Text', glyph: 'M5 4 h14 v4 h-2 V7 h-4 v12 h2 v2 H9 v-2 h2 V7 H7 v1 H5 Z' },
    { id: 'eraser', label: 'Eraser', glyph: 'M4 16 L13 7 l7 7 -6 6 H9 Z' },
    { id: 'brush', label: 'Brush', glyph: 'M14 3 c3 0 6 3 6 6 0 4 -5 4 -6 8 -2 -1 -3 -2 -3 -4 -3 0 -6 -2 -6 -4 0 -3 5 -6 9 -6 Z' },
  ];

  const SHAPES: { id: Tool; label: string }[] = [
    { id: 'line', label: 'Line' },
    { id: 'rect', label: 'Rectangle' },
    { id: 'ellipse', label: 'Ellipse' },
  ];

  return (
    <div className="paint">
      <div className="pt-ribbon">
        <div className="pt-quick">
          <button
            className="pt-menu-btn"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              openCtx2(
                [
                  { label: 'New', onClick: () => {
                    pushUndo();
                    const c = ctx();
                    c.fillStyle = '#fff';
                    c.fillRect(0, 0, CANVAS_W, CANVAS_H);
                    setFile({ id: null, name: 'Untitled' });
                    setDirty(false);
                  } },
                  { label: 'Open...', accel: 'Ctrl+O', onClick: () => void open() },
                  { label: 'Save', accel: 'Ctrl+S', onClick: () => void save() },
                  { separator: true },
                  { label: 'Exit', onClick: () => useWindows.getState().close(windowId) },
                ],
                r.left,
                r.bottom,
              );
            }}
          >
            Paint
          </button>
          <button className="pt-icon-btn" title="Save" onClick={() => void save()}>
            <svg width="14" height="14" viewBox="0 0 14 14">
              <path d="M2 2 h8.5 L13 4.5 V12 H2 Z" fill="#3a6fb0" stroke="#24466e" />
              <rect x="4" y="2.5" width="5.5" height="3.5" fill="#dce8f5" />
              <rect x="4" y="8" width="6" height="4" fill="#fff" />
            </svg>
          </button>
          <button
            className="pt-icon-btn"
            title="Undo"
            disabled={undoStack.current.length === 0}
            onClick={undo}
          >
            <svg width="14" height="14" viewBox="0 0 14 14">
              <path d="M5 3 L2 6 l3 3 M2.5 6 H9 a3.5 3.5 0 0 1 0 7 H6" fill="none" stroke="#2b5f9e" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            className="pt-icon-btn"
            title="Redo"
            disabled={redoStack.current.length === 0}
            onClick={redo}
          >
            <svg width="14" height="14" viewBox="0 0 14 14">
              <path d="M9 3 l3 3 -3 3 M11.5 6 H5 a3.5 3.5 0 0 0 0 7 h3" fill="none" stroke="#2b5f9e" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <div className="pt-groups">
          <div className="pt-group">
            <div className="pt-group-items">
              {TOOLS.map((t) => (
                <button
                  key={t.id}
                  className={`pt-tool${tool === t.id ? ' active' : ''}`}
                  title={t.label}
                  onClick={() => setTool(t.id)}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24">
                    <path d={t.glyph} fill="#4a5a6a" />
                  </svg>
                </button>
              ))}
            </div>
            <div className="pt-group-label">Tools</div>
          </div>
          <div className="pt-group">
            <div className="pt-group-items">
              {SHAPES.map((s) => (
                <button
                  key={s.id}
                  className={`pt-tool${tool === s.id ? ' active' : ''}`}
                  title={s.label}
                  onClick={() => setTool(s.id)}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4a5a6a" strokeWidth="1.8">
                    {s.id === 'line' && <line x1="4" y1="20" x2="20" y2="4" />}
                    {s.id === 'rect' && <rect x="4" y="6" width="16" height="12" />}
                    {s.id === 'ellipse' && <ellipse cx="12" cy="12" rx="8" ry="6" />}
                  </svg>
                </button>
              ))}
            </div>
            <div className="pt-group-label">Shapes</div>
          </div>
          <div className="pt-group">
            <div className="pt-group-items pt-sizes">
              {[1, 2, 4, 8].map((s) => (
                <button
                  key={s}
                  className={`pt-size${size === s ? ' active' : ''}`}
                  title={`${s}px`}
                  onClick={() => setSize(s)}
                >
                  <span style={{ height: s, width: 18 }} />
                </button>
              ))}
            </div>
            <div className="pt-group-label">Size</div>
          </div>
          <div className="pt-group">
            <div className="pt-group-items pt-colors">
              <span className="pt-cur-color" style={{ background: color }} title="Current color" />
              <div className="pt-palette">
                {PALETTE.map((c) => (
                  <button
                    key={c}
                    className={`pt-swatch${color === c ? ' active' : ''}`}
                    style={{ background: c }}
                    title={c}
                    onClick={() => setColor(c)}
                  />
                ))}
              </div>
            </div>
            <div className="pt-group-label">Colors</div>
          </div>
        </div>
      </div>
      <div className="pt-canvas-wrap">
        <div className="pt-canvas-holder" style={{ width: CANVAS_W, height: CANVAS_H }}>
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            className="pt-canvas"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
          />
          <canvas ref={overlayRef} width={CANVAS_W} height={CANVAS_H} className="pt-overlay" />
          {textEdit && (
            <input
              className="pt-text-input"
              style={{ left: textEdit.x, top: textEdit.y, fontSize: 12 + size * 4 }}
              ref={(el) => {
                // Focus after the click sequence ends; focusing during
                // pointerdown gets undone by the mousedown default action.
                if (el) setTimeout(() => el.focus(), 0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitText(e.currentTarget.value);
                else if (e.key === 'Escape') setTextEdit(null);
              }}
              onBlur={(e) => commitText(e.currentTarget.value)}
            />
          )}
        </div>
      </div>
      <div className="pt-status">
        <span>
          {CANVAS_W} x {CANVAS_H}px
        </span>
      </div>
    </div>
  );
}

registerApp({
  id: 'paint',
  name: 'Paint',
  icon: rasterIcon(appIconPng),
  component: PaintApp,
  defaultSize: { w: 760, h: 560 },
  minSize: { w: 420, h: 320 },
  multiInstance: true,
  fileAssociations: ['png', 'jpg', 'jpeg', 'gif', 'bmp'],
  startGroup: 'Accessories',
  accent: 'rgba(255, 170, 200, 0.75)',
});
