import { useEffect, useRef, useState } from 'react';
import { useWindows } from '../system/windows';
import { getApp } from '../system/registry';
import { captureThumb, mountThumb, type ThumbCapture } from './thumbs';
import './alt-tab.css';

const THUMB_W = 200;
const THUMB_H = 124;

interface SwitcherItem {
  id: string;
  appId: string;
  title: string;
  cap: ThumbCapture | null;
}

interface SwitcherState {
  items: SwitcherItem[];
  index: number;
}

function Thumb({ item }: { item: SwitcherItem }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el || !item.cap) return;
    mountThumb(el, item.cap, THUMB_W, THUMB_H);
    return () => {
      el.innerHTML = '';
    };
  }, [item]);
  return <div className="alt-thumb" ref={host} />;
}

export function AltTabSwitcher() {
  const [state, setState] = useState<SwitcherState | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    function choose(item: SwitcherItem | undefined) {
      setState(null);
      if (item) useWindows.getState().restore(item.id);
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Tab' && e.altKey) {
        e.preventDefault();
        const cur = stateRef.current;
        if (!cur) {
          const wins = [...useWindows.getState().windows].sort((a, b) => b.z - a.z);
          if (wins.length === 0) return;
          const items: SwitcherItem[] = wins.map((w) => ({
            id: w.id,
            appId: w.appId,
            title: w.title,
            cap: captureThumb(w.id),
          }));
          setState({ items, index: items.length > 1 ? 1 : 0 });
        } else {
          const dir = e.shiftKey ? -1 : 1;
          setState({
            ...cur,
            index: (cur.index + dir + cur.items.length) % cur.items.length,
          });
        }
      } else if (e.key === 'Escape' && stateRef.current) {
        e.preventDefault();
        setState(null);
      }
    }

    function onKeyUp(e: KeyboardEvent) {
      if (e.key === 'Alt' && stateRef.current) {
        e.preventDefault();
        const cur = stateRef.current;
        choose(cur.items[cur.index]);
      }
    }

    function onBlur() {
      if (stateRef.current) setState(null);
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  if (!state) return null;
  const selected = state.items[state.index];

  return (
    <div className="alt-tab-overlay">
      <div className="alt-tab-panel">
        <div className="alt-tab-title">{selected?.title ?? ''}</div>
        <div className="alt-tab-grid">
          {state.items.map((item, i) => {
            const app = getApp(item.appId);
            return (
              <div
                key={item.id}
                className={`alt-tab-card${i === state.index ? ' selected' : ''}`}
                onClick={() => {
                  setState(null);
                  useWindows.getState().restore(item.id);
                }}
              >
                <Thumb item={item} />
                <span className="alt-tab-badge">{app?.icon(22)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
