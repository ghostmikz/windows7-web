import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useShell, type CtxMenuItem } from './shellStore';
import './context-menu.css';

function MenuList({
  items,
  onDone,
  depth,
}: {
  items: CtxMenuItem[];
  onDone: () => void;
  depth: number;
}) {
  const [openSub, setOpenSub] = useState<number | null>(null);
  return (
    <ul className="ctx-menu-list">
      {items.map((item, i) => {
        if (item.separator) return <li key={i} className="ctx-sep" />;
        const hasSub = !!item.submenu?.length;
        return (
          <li
            key={i}
            className={[
              'ctx-item',
              item.disabled ? 'disabled' : '',
              item.bold ? 'bold' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onMouseEnter={() => setOpenSub(hasSub ? i : null)}
            onClick={(e) => {
              e.stopPropagation();
              if (item.disabled || hasSub) return;
              item.onClick?.();
              onDone();
            }}
          >
            <span className="ctx-icon">
              {item.checked ? (
                <svg width="12" height="12" viewBox="0 0 12 12">
                  <path
                    d="M2 6 L5 9 L10 2.5"
                    stroke="#333"
                    strokeWidth="1.8"
                    fill="none"
                  />
                </svg>
              ) : (
                item.icon
              )}
            </span>
            <span className="ctx-label">{item.label}</span>
            {item.accel && <span className="ctx-accel">{item.accel}</span>}
            {hasSub && <span className="ctx-arrow" />}
            {hasSub && openSub === i && depth < 3 && (
              <div className="ctx-submenu">
                <MenuList items={item.submenu!} onDone={onDone} depth={depth + 1} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function ContextMenu() {
  const menu = useShell((s) => s.ctxMenu);
  const close = useShell((s) => s.closeCtxMenu);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    if (!menu || !ref.current) {
      setPos(null);
      return;
    }
    const rect = ref.current.getBoundingClientRect();
    let x = menu.x;
    let y = menu.y;
    if (x + rect.width > window.innerWidth) x = Math.max(0, x - rect.width);
    if (y + rect.height > window.innerHeight) y = Math.max(0, y - rect.height);
    setPos({ x, y });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    function onDown(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') close();
    }
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu, close]);

  if (!menu) return null;
  return (
    <div
      ref={ref}
      className="ctx-menu"
      style={{
        left: pos?.x ?? menu.x,
        top: pos?.y ?? menu.y,
        visibility: pos ? 'visible' : 'hidden',
      }}
    >
      <MenuList items={menu.items} onDone={close} depth={0} />
    </div>
  );
}
