# Windows 7 Browser Clone — Build Plan

Approved phased plan. Each phase ends runnable and browser-verifiable. Update checkboxes
as items complete so work can resume cleanly in a future session.

Stack: React 18 + TypeScript + Vite, Zustand, hand-written CSS (no UI libs, no Tailwind).

## Architecture

```
src/
  system/   # OS kernel: stores + services (no React rendering)
  fs/       # Virtual filesystem (localStorage-persisted), framework-agnostic
  wm/       # Window chrome, drag/resize, snap overlay, Alt+Tab switcher
  shell/    # Desktop, icons, taskbar, tray, Start menu, context menus, boot/login
  apps/     # One folder per app; each exports an AppDefinition
  assets/   # Wallpaper + icons (inline SVG / CSS art, no copyrighted assets)
```

- AppDefinition: `{ id, name, icon, component, defaultSize, minSize, multiInstance, fileAssociations }` — adding an app = one registry entry.
- 60fps drag/resize: pointer events mutate element transform/size via ref during gesture; commit to store on pointerup.
- Persistence: versioned localStorage keys (FS, settings/icon positions/pins). Reset in Control Panel wipes and reboots.
- Single global context-menu system driven by a store; callers pass item arrays.

## Phase 1 — Scaffold + Window Manager core
- [x] Vite + React 18 + TS scaffold, Zustand, base CSS reset, Segoe UI font stack; git init, PLAN.md
- [x] Desktop surface with Harmony-style wallpaper (CSS/SVG gradient art)
- [x] Window store: create/close/focus/z-order; app registry with 2 dummy test apps
- [x] Aero Glass chrome: backdrop blur, sheen, inner highlight, rounded top corners, drop shadow; active vs inactive states
- [x] Title bar buttons (min/max/close) with hover/pressed bloom, red close glow
- [x] Drag by title bar (transform-based), resize from 8 edges/corners with correct cursors, per-app min sizes
- [x] Maximize/restore (button + double-click title bar), minimize (animate toward taskbar), close; Alt+F4
- Verify: two dummy windows; drag, resize all 8 directions, stack/focus, max/restore/min/close at 60fps, no console errors.

## Phase 2 — Aero Snap + Alt+Tab
- [x] Snap: drag to left/right edge shows glass preview, release snaps half-screen; top edge maximizes; drag maximized title bar down restores
- [x] Alt+Arrow keyboard equivalents (left/right snap, up maximize, down restore/minimize)
- [x] Alt+Tab switcher: hold Alt, Tab cycles, release switches; live window thumbnails
- Verify: snap via mouse and keyboard, Alt+Tab across 3 windows.

## Phase 3 — Taskbar + Start Menu + tray
- [x] Taskbar: dark glossy glass ~40px, Aero orb Start button (glow hover, depressed click)
- [x] Pinned + running icons; running = lit glass background; click toggles minimize/restore; right-click jump list (Pin/Unpin, Close window)
- [x] Hover thumbnail preview popup with close button (Aero Peek style)
- [x] Tray: working volume slider, network icon, live clock + date, show desktop sliver (peek on hover, minimize-all on click)
- [x] Start Menu: two panes, All Programs in-place tree, right-pane links, live search (programs; files in Phase 4), Shut down dropdown (fully wired in Phase 5)
- Verify: launch apps from Start + pinned icons, taskbar toggling, thumbnails, volume, clock, show desktop.

## Phase 4 — Virtual FS + desktop icons + Recycle Bin + context menus
- [x] FS layer: node tree (name, ext, content, icon, timestamps, size), path ops, C:\ seed, debounced localStorage persistence
- [x] Recycle Bin: delete moves in, restore, empty; bin icon reflects full/empty
- [x] Desktop icons are Desktop folder contents; drag repositioning persists; drag-select rectangle; label drop-shadows
- [x] Global context-menu system; desktop menu (View, Sort by, Refresh, New, Personalize), icon menu (Open, Rename, Delete, Properties dialog)
- [x] Icon keyboard: Enter opens, F2 renames, Delete recycles
- [x] Start search also matches FS files
- Verify: new text doc on desktop, rename, delete, restore from Recycle Bin, reload page, everything persisted.

## Phase 5 — Boot / login / shutdown + system sounds
- [x] Session state machine; boot: orbs converge into Windows flag, "Starting Windows"
- [x] Login screen: avatar, password box accepting anything; desktop fade-in + startup chime
- [x] Shut down dropdown fully wired: Shut down, Restart (replays boot), Log off (login screen), Sleep (any key wakes)
- [x] Web Audio sounds: startup, error ding, recycle, notification; global toggle
- Verify: boot, login, desktop, restart, log off cycle; window/FS state survives.

## Phase 6 — Explorer + Notepad
- [x] Explorer: nav tree, breadcrumb address bar, back/forward, icon/list/details views, new folder, F2, delete-to-bin, cut/copy/paste, double-click opens with associated app
- [x] Notepad: full editing, File menu with real Open/Save dialog backed by the FS, word wrap, status bar, unsaved-changes prompt
- [x] Text-field context menu (Cut/Copy/Paste)
- Verify: create/edit/save file in Notepad, see it in Explorer and Start search, open from Explorer.

## Phase 7 — Paint + Calculator
- [x] Paint: ribbon UI; pencil/brush/eraser/fill/shapes/text/color picker; undo/redo; save PNG data-URL to FS; open saved images
- [x] Calculator: Standard + Scientific, Win7 layout, keyboard input
- Verify: draw + save image, reopen from Explorer; calculator arithmetic incl. keyboard.

## Phase 8 — Internet Explorer 8 + Minesweeper
- [x] IE8: address bar, back/forward/refresh, tabs, iframes; "cannot display the webpage" on X-Frame-Options failure; fake MSN-style local homepage
- [x] Minesweeper: 3 difficulties, timer, flags, chording, first-click-safe, win/lose
- Verify: browse wikipedia in a tab, error page on blocked site; win a beginner game.

## Phase 9 — Solitaire + Windows Media Player
- [x] Solitaire: full Klondike; drag, double-click auto-move, draw 1/3, scoring, bouncing-cards win animation
- [x] WMP: synthesized demo tracks + FS audio; play/pause/seek/volume; visualization
- Verify: solitaire moves work; play a demo track with working seek.

## Phase 10 — Control Panel + Command Prompt
- [x] Control Panel: Personalization (wallpaper, glass color live preview), Date & Time, Sounds toggle, System info, Reset system
- [x] Command Prompt: dir cd type echo copy del mkdir cls help ver color tree on the real FS
- Verify: wallpaper + glass color persist across reload; mkdir/echo visible in Explorer.

## Phase 11 — Sticky Notes + Task Manager + polish
- [x] Sticky Notes (persisted), Task Manager (windows list, memory numbers, End Task), Snipping Tool if time permits
- [x] Polish: cursors, Esc closes menus, multi-instance sanity, no console errors, clean build
- Verify: full end-to-end script below. DONE - verify-final: 25/25 passed, zero console errors, build clean.

## Final end-to-end verification
Boot > login > open 3 apps > snap two windows > create/edit/save file in Notepad > find in
Explorer and Start search > delete > restore from Recycle Bin > change wallpaper > reload
page, confirm persistence > shut down. Plus Alt+Tab, taskbar thumbnails, audible volume
slider, zero console errors, `npm run build` succeeds.
