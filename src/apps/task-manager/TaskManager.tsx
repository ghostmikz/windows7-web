import { useEffect, useState } from 'react';
import { registerApp, type AppProps } from '../../system/registry';
import { useWindows } from '../../system/windows';
import { getApp } from '../../system/registry';
import './task-manager.css';

function TMIcon(size: number) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40">
      <rect x="4" y="6" width="32" height="28" rx="2.5" fill="#e8eef4" stroke="#5a6c7d" strokeWidth="1.5" />
      <rect x="7" y="9" width="26" height="22" fill="#0d2a12" />
      <polyline
        points="9,27 13,22 17,25 21,15 25,20 29,12 31,17"
        fill="none"
        stroke="#3ddc57"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Stable pseudo-random memory figure per window id. */
function memOf(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 6000 + (h % 42000);
}

const SYSTEM_PROCESSES = [
  { name: 'System Idle Process', user: 'SYSTEM', mem: 24 },
  { name: 'System', user: 'SYSTEM', mem: 1204 },
  { name: 'csrss.exe', user: 'SYSTEM', mem: 4212 },
  { name: 'winlogon.exe', user: 'SYSTEM', mem: 5836 },
  { name: 'dwm.exe', user: 'User', mem: 30412 },
  { name: 'explorer.exe', user: 'User', mem: 48120 },
  { name: 'taskmgr.exe', user: 'User', mem: 12304 },
];

function TaskManagerApp({ windowId }: AppProps) {
  const windows = useWindows((s) => s.windows);
  const [tab, setTab] = useState<'apps' | 'processes'>('apps');
  const [selected, setSelected] = useState<string | null>(null);
  const [cpu, setCpu] = useState(4);
  const [memPct, setMemPct] = useState(37);

  useEffect(() => {
    useWindows.getState().setTitle(windowId, 'Windows Task Manager');
  }, [windowId]);

  useEffect(() => {
    const t = setInterval(() => {
      setCpu((c) => Math.min(98, Math.max(1, c + Math.round(Math.random() * 10 - 5))));
      setMemPct((m) => Math.min(95, Math.max(20, m + Math.round(Math.random() * 4 - 2))));
    }, 2000);
    return () => clearInterval(t);
  }, []);

  const tasks = windows.filter((w) => w.id !== windowId);

  function endTask() {
    if (selected) {
      useWindows.getState().close(selected);
      setSelected(null);
    }
  }

  return (
    <div className="tm">
      <div className="tm-tabs">
        <button
          className={`tm-tab${tab === 'apps' ? ' cur' : ''}`}
          onClick={() => setTab('apps')}
        >
          Applications
        </button>
        <button
          className={`tm-tab${tab === 'processes' ? ' cur' : ''}`}
          onClick={() => setTab('processes')}
        >
          Processes
        </button>
      </div>
      {tab === 'apps' ? (
        <>
          <div className="tm-list">
            <div className="tm-head">
              <span className="tm-col-task">Task</span>
              <span className="tm-col-status">Status</span>
            </div>
            {tasks.length === 0 && (
              <div className="tm-empty">There are no running applications.</div>
            )}
            {tasks.map((w) => {
              const app = getApp(w.appId);
              return (
                <div
                  key={w.id}
                  className={`tm-row${selected === w.id ? ' sel' : ''}`}
                  onClick={() => setSelected(w.id)}
                  onDoubleClick={() => useWindows.getState().restore(w.id)}
                >
                  <span className="tm-col-task">
                    <span className="tm-icon">{app?.icon(16)}</span>
                    <span className="tm-title">{w.title}</span>
                  </span>
                  <span className="tm-col-status">Running</span>
                </div>
              );
            })}
          </div>
          <div className="tm-actions">
            <button className="fd-btn" disabled={!selected} onClick={endTask}>
              End Task
            </button>
            <button
              className="fd-btn"
              disabled={!selected}
              onClick={() => selected && useWindows.getState().restore(selected)}
            >
              Switch To
            </button>
          </div>
        </>
      ) : (
        <div className="tm-list">
          <div className="tm-head">
            <span className="tm-col-proc">Image Name</span>
            <span className="tm-col-user">User Name</span>
            <span className="tm-col-mem">Memory (K)</span>
          </div>
          {tasks.map((w) => (
            <div key={w.id} className="tm-row">
              <span className="tm-col-proc">{w.appId}.exe</span>
              <span className="tm-col-user">User</span>
              <span className="tm-col-mem">{memOf(w.id).toLocaleString()} K</span>
            </div>
          ))}
          {SYSTEM_PROCESSES.map((p) => (
            <div key={p.name} className="tm-row">
              <span className="tm-col-proc">{p.name}</span>
              <span className="tm-col-user">{p.user}</span>
              <span className="tm-col-mem">{p.mem.toLocaleString()} K</span>
            </div>
          ))}
        </div>
      )}
      <div className="tm-status">
        <span>Processes: {tasks.length + SYSTEM_PROCESSES.length}</span>
        <span>CPU Usage: {cpu}%</span>
        <span>Physical Memory: {memPct}%</span>
      </div>
    </div>
  );
}

registerApp({
  id: 'task-manager',
  name: 'Task Manager',
  icon: TMIcon,
  component: TaskManagerApp,
  defaultSize: { w: 420, h: 440 },
  minSize: { w: 340, h: 280 },
  multiInstance: false,
  accent: 'rgba(110, 220, 130, 0.75)',
});
