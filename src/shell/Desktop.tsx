import { useEffect } from 'react';
import { useWindows } from '../system/windows';
import { useSettings } from '../system/settings';
import { wallpaperCss } from './wallpapers';
import { Win } from '../wm/Window';
import { SnapPreview } from '../wm/SnapPreview';
import { AltTabSwitcher } from '../wm/AltTabSwitcher';
import { Taskbar } from './Taskbar';
import { ContextMenu } from './ContextMenu';
import { DesktopIcons } from './DesktopIcons';
import { FileDialogHost } from './FileDialog';
import { useShell } from './shellStore';
import './desktop.css';

/** Standard Cut/Copy/Paste context menu on every text field. */
function useTextFieldContextMenu() {
  useEffect(() => {
    function onCtx(e: MouseEvent) {
      const t = e.target as HTMLElement;
      if (!(t instanceof HTMLInputElement) && !(t instanceof HTMLTextAreaElement)) {
        return;
      }
      if (t instanceof HTMLInputElement && t.type === 'password') return;
      e.preventDefault();
      const hasSel = t.selectionStart !== t.selectionEnd;
      t.focus();
      useShell.getState().openCtxMenu(
        [
          {
            label: 'Cut',
            disabled: !hasSel || t.readOnly,
            onClick: () => {
              t.focus();
              document.execCommand('cut');
            },
          },
          {
            label: 'Copy',
            disabled: !hasSel,
            onClick: () => {
              t.focus();
              document.execCommand('copy');
            },
          },
          {
            label: 'Paste',
            disabled: t.readOnly,
            onClick: async () => {
              t.focus();
              try {
                const text = await navigator.clipboard.readText();
                document.execCommand('insertText', false, text);
              } catch {
                document.execCommand('paste');
              }
            },
          },
          { separator: true },
          {
            label: 'Select All',
            onClick: () => {
              t.focus();
              t.select();
            },
          },
        ],
        e.clientX,
        e.clientY,
      );
    }
    window.addEventListener('contextmenu', onCtx);
    return () => window.removeEventListener('contextmenu', onCtx);
  }, []);
}

export function Desktop() {
  const windows = useWindows((s) => s.windows);
  const focusedId = useWindows((s) => s.focusedId);
  const desktopPeek = useShell((s) => s.desktopPeek);
  const peekWindowId = useShell((s) => s.peekWindowId);
  const wallpaper = useSettings((s) => s.wallpaper);

  useTextFieldContextMenu();

  const wpCss = wallpaperCss(wallpaper);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!e.altKey) return;
      if (e.key === 'F4') {
        e.preventDefault();
        const { focusedId, close } = useWindows.getState();
        if (focusedId) close(focusedId);
        return;
      }
      if (e.key.startsWith('Arrow')) {
        const st = useWindows.getState();
        const id = st.focusedId;
        if (!id) return;
        const w = st.windows.find((x) => x.id === id);
        if (!w) return;
        e.preventDefault();
        switch (e.key) {
          case 'ArrowLeft':
            if (w.snap === 'right') st.setSnap(id, null);
            else st.setSnap(id, 'left');
            break;
          case 'ArrowRight':
            if (w.snap === 'left') st.setSnap(id, null);
            else st.setSnap(id, 'right');
            break;
          case 'ArrowUp':
            st.setMaximized(id, true);
            break;
          case 'ArrowDown':
            if (w.maximized) st.setMaximized(id, false);
            else if (w.snap) st.setSnap(id, null);
            else st.minimize(id);
            break;
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div
      className={`desktop${desktopPeek ? ' peeking' : ''}`}
      style={wpCss ? { backgroundImage: wpCss } : undefined}
    >
      <DesktopIcons />
      {windows.map((w) => (
        <Win
          key={w.id}
          win={w}
          active={w.id === focusedId}
          peekHidden={peekWindowId !== null && peekWindowId !== w.id}
        />
      ))}
      <SnapPreview />
      <AltTabSwitcher />
      <Taskbar />
      <FileDialogHost />
      <ContextMenu />
    </div>
  );
}
