export interface ThumbCapture {
  node: HTMLElement;
  w: number;
  h: number;
}

/**
 * Snapshot a window's DOM for thumbnail previews (Alt+Tab, taskbar hover).
 * Cloned at capture time, so it reflects the window's current contents;
 * canvas bitmaps are copied manually since cloneNode skips them.
 */
export function captureThumb(id: string): ThumbCapture | null {
  const el = document.querySelector<HTMLElement>(`[data-win-id="${CSS.escape(id)}"]`);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  const clone = el.cloneNode(true) as HTMLElement;
  clone.classList.remove('minimized', 'anim');
  clone.classList.add('active');
  const srcCanvases = el.querySelectorAll('canvas');
  const dstCanvases = clone.querySelectorAll('canvas');
  srcCanvases.forEach((sc, i) => {
    const dc = dstCanvases[i];
    if (!dc) return;
    dc.width = sc.width;
    dc.height = sc.height;
    dc.getContext('2d')?.drawImage(sc, 0, 0);
  });
  const w = rect.width || parseFloat(clone.style.width) || 400;
  const h = rect.height || parseFloat(clone.style.height) || 300;
  return { node: clone, w, h };
}

/** Mount a captured thumbnail into a host element, scaled to fit boxW x boxH. */
export function mountThumb(
  host: HTMLElement,
  cap: ThumbCapture,
  boxW: number,
  boxH: number,
): void {
  host.innerHTML = '';
  const scale = Math.min(boxW / cap.w, boxH / cap.h, 1);
  const n = cap.node;
  n.style.position = 'absolute';
  n.style.left = `${(boxW - cap.w * scale) / 2}px`;
  n.style.top = `${(boxH - cap.h * scale) / 2}px`;
  n.style.width = `${cap.w}px`;
  n.style.height = `${cap.h}px`;
  n.style.transform = `scale(${scale})`;
  n.style.transformOrigin = '0 0';
  n.style.pointerEvents = 'none';
  n.style.opacity = '1';
  n.style.zIndex = '0';
  host.appendChild(n);
}
