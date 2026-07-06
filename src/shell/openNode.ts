import { appForExtension, getApp } from '../system/registry';
import { useWindows } from '../system/windows';
import { useSettings } from '../system/settings';
import { playError } from '../system/sounds';
import { extOf, pathOf, useFS, RECYCLE_ID, type FSNode } from '../fs/fs';

/** Open an FS node with whatever handles it (folder = Explorer, file = association). */
export function openFSNode(node: FSNode): void {
  const { nodes } = useFS.getState();
  const wm = useWindows.getState();

  if (node.type === 'folder' || node.id === RECYCLE_ID) {
    if (getApp('explorer')) {
      wm.open('explorer', {
        fileArg: node.id === RECYCLE_ID ? 'Recycle Bin' : pathOf(nodes, node.id),
      });
    }
    // Explorer arrives in Phase 6; folders silently no-op until then.
    return;
  }

  const ext = extOf(node.name);
  if (ext === 'lnk') {
    const appId = node.content ?? '';
    if (getApp(appId)) {
      wm.open(appId);
      useSettings.getState().noteLaunch(appId);
    } else {
      playError();
    }
    return;
  }

  const app = appForExtension(ext);
  if (app) {
    wm.open(app.id, { fileArg: pathOf(nodes, node.id) });
    useSettings.getState().noteLaunch(app.id);
  } else {
    playError();
  }
}
