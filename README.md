# Windows 7 Web

A Windows 7 desktop that runs in the browser. It boots, logs in and keeps your files after a reload.

## Features

- Windows with Aero glass, snapping, Alt+Tab, and taskbar thumbnails
- Start menu with search, system tray, desktop icons and a Recycle Bin
- A virtual file system saved in the browser, shared by every app
- Boot, login, sleep and shut down screens with system sounds
- Apps: Explorer, Notepad, Paint, Calculator, Internet Explorer, Media Player, Command Prompt, Control Panel, Task Manager, Sticky Notes, VS Code, Minesweeper, Solitaire and Chess

## Built with

React 18, TypeScript, Vite and Zustand. The CSS is written by hand, with no UI library.

## Run

Needs Node.js 18 or newer.

```bash
npm install
npm run dev
```

Internet Explorer loads real websites through a small proxy (`ie-proxy.mjs`). The proxy runs inside the Vite dev and preview servers, so it does not work on a static host.

## Project structure

```
src/
  system/   stores and services
  fs/       virtual file system
  wm/       windows, snapping, Alt+Tab
  shell/    desktop, taskbar, Start menu, boot and login
  apps/     one folder per app
```
