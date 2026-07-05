import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as RPointerEvent,
  type ReactNode,
} from 'react';
import { useWindows, type Bounds, type WindowRecord } from '../system/windows';
import { getApp } from '../system/registry';
import './window.css';

const TASKBAR_H = 40;

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
const RESIZE_DIRS: ResizeDir[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

interface DragState {
  px: number;
  py: number;
  dx: number;
  dy: number;
  /** Gesture started on a maximized/snapped window; restore on first real move. */
  pendingRestore: boolean;
  /** Passed the movement threshold. */
  active: boolean;
}

interface ResizeState {
  dir: ResizeDir;
  px: number;
  py: number;
  start: Bounds;
}

function CaptionGlyph({ kind }: { kind: 'min' | 'max' | 'restore' | 'close' }) {
  const common = {
    width: 12,
    height: 12,
    viewBox: '0 0 12 12',
    fill: 'none',
    stroke: '#fff',
    strokeWidth: 1.4,
  } as const;
  switch (kind) {
    case 'min':
      return (
        <svg {...common}>
          <line x1="2" y1="9.5" x2="10" y2="9.5" strokeWidth={2} />
        </svg>
      );
    case 'max':
      return (
        <svg {...common}>
          <rect x="2" y="2.5" width="8" height="7" />
          <line x1="2" y1="3.5" x2="10" y2="3.5" strokeWidth={2} />
        </svg>
      );
    case 'restore':
      return (
        <svg {...common}>
          <path d="M4 4 V2 H10.5 V8 H8.5" />
          <rect x="1.5" y="4.5" width="6.5" height="5.5" />
          <line x1="1.5" y1="5.5" x2="8" y2="5.5" strokeWidth={1.6} />
        </svg>
      );
    case 'close':
      return (
        <svg {...common} strokeWidth={1.7}>
          <line x1="2.5" y1="2.5" x2="9.5" y2="9.5" />
          <line x1="9.5" y1="2.5" x2="2.5" y2="9.5" />
        </svg>
      );
  }
}

export function Win({
  win,
  active,
  peekHidden = false,
}: {
  win: WindowRecord;
  active: boolean;
  peekHidden?: boolean;
}) {
  const app = getApp(win.appId);
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const resize = useRef<ResizeState | null>(null);

  // Enable CSS transitions only around programmatic state changes
  // (minimize/maximize/snap), never during pointer gestures.
  const [anim, setAnim] = useState(false);
  // Play a one-shot scale/fade-in the first time the window mounts.
  const [opening, setOpening] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setOpening(false), 200);
    return () => clearTimeout(t);
  }, []);
  const prev = useRef({ min: win.minimized, max: win.maximized, snap: win.snap });
  useEffect(() => {
    const p = prev.current;
    if (p.min !== win.minimized || p.max !== win.maximized || p.snap !== win.snap) {
      prev.current = { min: win.minimized, max: win.maximized, snap: win.snap };
      setAnim(true);
      const t = setTimeout(() => setAnim(false), 260);
      return () => clearTimeout(t);
    }
  }, [win.minimized, win.maximized, win.snap]);

  if (!app) return null;
  const AppComponent = app.component;

  const store = () => useWindows.getState();

  // ---- drag ----
  function onTitleDown(e: RPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.cap-btn')) return;
    drag.current = {
      px: e.clientX,
      py: e.clientY,
      dx: 0,
      dy: 0,
      pendingRestore: win.maximized || !!win.snap,
      active: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onTitleMove(e: RPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || !ref.current) return;
    d.dx = e.clientX - d.px;
    d.dy = e.clientY - d.py;
    if (!d.active) {
      if (Math.abs(d.dx) < 4 && Math.abs(d.dy) < 4) return;
      d.active = true;
      if (d.pendingRestore) {
        // Dragging a maximized/snapped window pulls it out under the cursor.
        d.pendingRestore = false;
        const b = win.bounds;
        const x = Math.min(
          Math.max(Math.round(e.clientX - b.w / 2), -b.w + 80),
          window.innerWidth - 80,
        );
        const y = Math.max(0, e.clientY - 14);
        const st = store();
        st.setBounds(win.id, { ...b, x, y });
        if (win.maximized) st.setMaximized(win.id, false);
        else st.setSnap(win.id, null);
        d.px = e.clientX;
        d.py = e.clientY;
        d.dx = 0;
        d.dy = 0;
        return;
      }
    }
    ref.current.style.transform = `translate3d(${d.dx}px, ${d.dy}px, 0)`;

    let preview: 'left' | 'right' | 'top' | null = null;
    if (e.clientY <= 4) preview = 'top';
    else if (e.clientX <= 4) preview = 'left';
    else if (e.clientX >= window.innerWidth - 5) preview = 'right';
    store().setSnapPreview(preview);
  }

  function onTitleUp() {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    if (ref.current) ref.current.style.transform = '';
    const st = store();
    const preview = st.snapPreview;
    st.setSnapPreview(null);
    if (!d.active) return;
    if (preview === 'top') {
      st.setMaximized(win.id, true);
      return;
    }
    if (preview === 'left' || preview === 'right') {
      st.setSnap(win.id, preview);
      return;
    }
    const b = win.bounds;
    const x = Math.min(Math.max(b.x + d.dx, -b.w + 80), window.innerWidth - 80);
    const y = Math.min(Math.max(b.y + d.dy, 0), window.innerHeight - TASKBAR_H - 12);
    store().setBounds(win.id, { ...b, x, y });
  }

  // ---- resize ----
  function onResizeDown(dir: ResizeDir) {
    return (e: RPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || win.maximized || win.snap) return;
      e.stopPropagation();
      store().focus(win.id);
      resize.current = { dir, px: e.clientX, py: e.clientY, start: { ...win.bounds } };
      e.currentTarget.setPointerCapture(e.pointerId);
    };
  }

  function computeResize(e: RPointerEvent<HTMLDivElement>): Bounds {
    const { dir, px, py, start } = resize.current!;
    const dx = e.clientX - px;
    const dy = e.clientY - py;
    let { x, y, w, h } = start;
    if (dir.includes('e')) w = Math.max(win.minW, start.w + dx);
    if (dir.includes('s')) h = Math.max(win.minH, start.h + dy);
    if (dir.includes('w')) {
      w = Math.max(win.minW, start.w - dx);
      x = start.x + start.w - w;
    }
    if (dir.includes('n')) {
      h = Math.max(win.minH, start.h - dy);
      y = start.y + start.h - h;
    }
    return { x, y, w, h };
  }

  function onResizeMove(e: RPointerEvent<HTMLDivElement>) {
    if (!resize.current || !ref.current) return;
    const b = computeResize(e);
    const el = ref.current;
    el.style.left = `${b.x}px`;
    el.style.top = `${b.y}px`;
    el.style.width = `${b.w}px`;
    el.style.height = `${b.h}px`;
  }

  function onResizeUp(e: RPointerEvent<HTMLDivElement>) {
    if (!resize.current) return;
    const b = computeResize(e);
    resize.current = null;
    store().setBounds(win.id, b);
  }

  // ---- geometry ----
  let style: CSSProperties;
  if (win.maximized) {
    style = { left: 0, top: 0, width: '100vw', height: `calc(100vh - ${TASKBAR_H}px)` };
  } else if (win.snap === 'left') {
    style = { left: 0, top: 0, width: '50vw', height: `calc(100vh - ${TASKBAR_H}px)` };
  } else if (win.snap === 'right') {
    style = { left: '50vw', top: 0, width: '50vw', height: `calc(100vh - ${TASKBAR_H}px)` };
  } else {
    const b = win.bounds;
    style = { left: b.x, top: b.y, width: b.w, height: b.h };
  }
  style.zIndex = win.z;

  const cls = [
    'win7-window',
    active ? 'active' : '',
    win.maximized ? 'maximized' : '',
    win.minimized ? 'minimized' : '',
    win.snap ? 'snapped' : '',
    anim ? 'anim' : '',
    opening && !win.minimized ? 'opening' : '',
    peekHidden ? 'peek-hidden' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const showHandles = !win.maximized && !win.snap && !win.minimized;

  let content: ReactNode;
  content = <AppComponent windowId={win.id} fileArg={win.fileArg} />;

  return (
    <div
      ref={ref}
      className={cls}
      style={style}
      data-win-id={win.id}
      onPointerDownCapture={() => store().focus(win.id)}
    >
      {showHandles &&
        RESIZE_DIRS.map((dir) => (
          <div
            key={dir}
            className={`rs rs-${dir}`}
            onPointerDown={onResizeDown(dir)}
            onPointerMove={onResizeMove}
            onPointerUp={onResizeUp}
          />
        ))}
      <div
        className="win-titlebar"
        onPointerDown={onTitleDown}
        onPointerMove={onTitleMove}
        onPointerUp={onTitleUp}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('.cap-btn')) return;
          store().toggleMaximize(win.id);
        }}
      >
        <span className="win-icon">{app.icon(16)}</span>
        <span className="win-title">{win.title}</span>
      </div>
      <div className="win-caption-buttons">
        <button
          className="cap-btn cap-min"
          aria-label="Minimize"
          onClick={() => store().minimize(win.id)}
        >
          <CaptionGlyph kind="min" />
        </button>
        <button
          className="cap-btn cap-max"
          aria-label={win.maximized ? 'Restore Down' : 'Maximize'}
          onClick={() => store().toggleMaximize(win.id)}
        >
          <CaptionGlyph kind={win.maximized ? 'restore' : 'max'} />
        </button>
        <button
          className="cap-btn cap-close"
          aria-label="Close"
          onClick={() => store().close(win.id)}
        >
          <CaptionGlyph kind="close" />
        </button>
      </div>
      <div className="win-content">{content}</div>
    </div>
  );
}
