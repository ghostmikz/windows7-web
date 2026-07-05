import type { ComponentType, ReactNode } from 'react';

export interface AppProps {
  windowId: string;
  fileArg?: string;
}

export interface AppDefinition {
  id: string;
  name: string;
  /** Renders the app icon at a given pixel size (inline SVG). */
  icon: (size: number) => ReactNode;
  component: ComponentType<AppProps>;
  defaultSize: { w: number; h: number };
  minSize: { w: number; h: number };
  multiInstance: boolean;
  /** File extensions (lowercase, no dot) this app opens. */
  fileAssociations?: string[];
  /** Start menu "All Programs" folder (e.g. "Accessories", "Games"). */
  startGroup?: string;
  /** Taskbar glow color for the running-app button. */
  accent?: string;
}

const registry = new Map<string, AppDefinition>();

export function registerApp(def: AppDefinition): void {
  registry.set(def.id, def);
}

export function getApp(id: string): AppDefinition | undefined {
  return registry.get(id);
}

export function allApps(): AppDefinition[] {
  return [...registry.values()];
}

export function appForExtension(ext: string): AppDefinition | undefined {
  const e = ext.toLowerCase();
  return allApps().find((a) => a.fileAssociations?.includes(e));
}
