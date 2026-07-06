import { useShell, type CtxMenuItem } from '../../shell/shellStore';
import './menu-bar.css';

export interface MenuDef {
  label: string;
  items: CtxMenuItem[];
}

/** Classic app menu bar (File, Edit, ...) backed by the shared context menu. */
export function MenuBar({ menus }: { menus: MenuDef[] }) {
  return (
    <div className="menu-bar">
      {menus.map((m) => (
        <button
          key={m.label}
          className="menu-bar-btn"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            useShell.getState().openCtxMenu(m.items, r.left, r.bottom);
          }}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
