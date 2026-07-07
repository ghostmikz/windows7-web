import { useEffect, useRef, useState } from 'react';
import { rasterIcon } from '../../shell/rasterIcon';
import appIconPng from '../../assets/icons/minesweeper.png';
import { registerApp, type AppProps } from '../../system/registry';
import { useWindows } from '../../system/windows';
import { playDing, playError } from '../../system/sounds';
import { MenuBar, type MenuDef } from '../common/MenuBar';
import './minesweeper.css';

interface Difficulty {
  name: string;
  cols: number;
  rows: number;
  mines: number;
}

const DIFFICULTIES: Difficulty[] = [
  { name: 'Beginner', cols: 9, rows: 9, mines: 10 },
  { name: 'Intermediate', cols: 16, rows: 16, mines: 40 },
  { name: 'Expert', cols: 30, rows: 16, mines: 99 },
];

const CELL = 22;

type CellState = 'hidden' | 'revealed' | 'flag';
type Phase = 'ready' | 'playing' | 'won' | 'lost';

interface Board {
  mines: boolean[];
  counts: number[];
  states: CellState[];
}

const NUM_COLORS = [
  '',
  '#0000f6',
  '#037c02',
  '#f00007',
  '#00007c',
  '#7c0304',
  '#04807f',
  '#000000',
  '#808080',
];

function emptyBoard(d: Difficulty): Board {
  const n = d.cols * d.rows;
  return {
    mines: Array(n).fill(false),
    counts: Array(n).fill(0),
    states: Array<CellState>(n).fill('hidden'),
  };
}

function neighborsOf(i: number, d: Difficulty): number[] {
  const x = i % d.cols;
  const y = Math.floor(i / d.cols);
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < d.cols && ny >= 0 && ny < d.rows) out.push(ny * d.cols + nx);
    }
  }
  return out;
}

function placeMines(board: Board, d: Difficulty, safe: number): Board {
  const n = d.cols * d.rows;
  const forbidden = new Set([safe, ...neighborsOf(safe, d)]);
  const spots: number[] = [];
  for (let i = 0; i < n; i++) if (!forbidden.has(i)) spots.push(i);
  // Fisher-Yates, take the first `mines`
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  const mines = [...board.mines];
  for (const i of spots.slice(0, d.mines)) mines[i] = true;
  const counts = Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    if (mines[i]) continue;
    counts[i] = neighborsOf(i, d).filter((j) => mines[j]).length;
  }
  return { ...board, mines, counts };
}

function MinesweeperApp({ windowId }: AppProps) {
  const [diff, setDiff] = useState(DIFFICULTIES[0]);
  const [board, setBoard] = useState<Board>(() => emptyBoard(DIFFICULTIES[0]));
  const [phase, setPhase] = useState<Phase>('ready');
  const [time, setTime] = useState(0);
  const [pressed, setPressed] = useState(false);
  const [boomIdx, setBoomIdx] = useState(-1);
  const timerRef = useRef<number | undefined>(undefined);

  const flags = board.states.filter((s) => s === 'flag').length;

  useEffect(() => {
    if (phase === 'playing') {
      timerRef.current = window.setInterval(
        () => setTime((t) => Math.min(999, t + 1)),
        1000,
      );
      return () => window.clearInterval(timerRef.current);
    }
  }, [phase]);

  function newGame(d: Difficulty) {
    setDiff(d);
    setBoard(emptyBoard(d));
    setPhase('ready');
    setTime(0);
    setBoomIdx(-1);
    // size the window to fit the board
    const st = useWindows.getState();
    const win = st.windows.find((w) => w.id === windowId);
    if (win && !win.maximized && !win.snap) {
      st.setBounds(windowId, {
        ...win.bounds,
        w: Math.max(232, d.cols * CELL + 44),
        h: d.rows * CELL + 158,
      });
    }
  }

  function revealFlood(b: Board, start: number): void {
    const stack = [start];
    while (stack.length) {
      const i = stack.pop()!;
      if (b.states[i] === 'revealed' || b.states[i] === 'flag') continue;
      b.states[i] = 'revealed';
      if (b.counts[i] === 0 && !b.mines[i]) {
        for (const j of neighborsOf(i, diff)) {
          if (b.states[j] === 'hidden') stack.push(j);
        }
      }
    }
  }

  function checkWin(b: Board): boolean {
    return b.states.every((s, i) => b.mines[i] || s === 'revealed');
  }

  function loseAt(b: Board, i: number) {
    for (let k = 0; k < b.mines.length; k++) {
      if (b.mines[k] && b.states[k] !== 'flag') b.states[k] = 'revealed';
    }
    b.states[i] = 'revealed';
    setBoomIdx(i);
    setPhase('lost');
    playError();
  }

  function reveal(i: number) {
    if (phase === 'won' || phase === 'lost') return;
    if (board.states[i] === 'flag') return;
    let b: Board = {
      ...board,
      states: [...board.states],
      mines: [...board.mines],
      counts: [...board.counts],
    };
    if (phase === 'ready') {
      b = { ...placeMines(b, diff, i), states: b.states };
      setPhase('playing');
    }
    if (b.states[i] === 'revealed') {
      // chord: reveal neighbors when flags match the number
      const ns = neighborsOf(i, diff);
      const flagged = ns.filter((j) => b.states[j] === 'flag').length;
      if (b.counts[i] > 0 && flagged === b.counts[i]) {
        for (const j of ns) {
          if (b.states[j] !== 'hidden') continue;
          if (b.mines[j]) {
            loseAt(b, j);
            setBoard(b);
            return;
          }
          revealFlood(b, j);
        }
      }
    } else {
      if (b.mines[i]) {
        loseAt(b, i);
        setBoard(b);
        return;
      }
      revealFlood(b, i);
    }
    if (checkWin(b)) {
      for (let k = 0; k < b.mines.length; k++) {
        if (b.mines[k]) b.states[k] = 'flag';
      }
      setPhase('won');
      playDing();
    }
    setBoard(b);
  }

  function toggleFlag(i: number) {
    if (phase === 'won' || phase === 'lost') return;
    if (board.states[i] === 'revealed') return;
    const states = [...board.states];
    states[i] = states[i] === 'flag' ? 'hidden' : 'flag';
    setBoard({ ...board, states });
  }

  const menus: MenuDef[] = [
    {
      label: 'Game',
      items: [
        { label: 'New Game', accel: 'F2', onClick: () => newGame(diff) },
        { separator: true },
        ...DIFFICULTIES.map((d) => ({
          label: d.name,
          checked: diff.name === d.name,
          onClick: () => newGame(d),
        })),
        { separator: true },
        { label: 'Exit', onClick: () => useWindows.getState().close(windowId) },
      ],
    },
  ];

  const face =
    phase === 'lost' ? 'dead' : phase === 'won' ? 'cool' : pressed ? 'ooh' : 'smile';

  if (import.meta.env.DEV) {
    // Test hook for automated verification; stripped from production builds.
    (window as unknown as Record<string, unknown>).__mine = {
      mines: board.mines,
      states: board.states,
      phase,
      cols: diff.cols,
    };
  }

  return (
    <div className="mine" onKeyDown={(e) => e.key === 'F2' && newGame(diff)}>
      <MenuBar menus={menus} />
      <div className="mine-frame">
        <div className="mine-top">
          <div className="mine-lcd">{String(Math.max(0, diff.mines - flags)).padStart(3, '0')}</div>
          <button className="mine-face" onClick={() => newGame(diff)} title="New game">
            <FaceGlyph kind={face} />
          </button>
          <div className="mine-lcd">{String(time).padStart(3, '0')}</div>
        </div>
        <div
          className="mine-grid"
          style={{ gridTemplateColumns: `repeat(${diff.cols}, ${CELL}px)` }}
          onPointerDown={(e) => {
            if (e.button === 0) setPressed(true);
          }}
          onPointerUp={() => setPressed(false)}
          onPointerLeave={() => setPressed(false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          {board.states.map((s, i) => {
            const isMine = board.mines[i];
            const count = board.counts[i];
            const lostHere = phase === 'lost' && i === boomIdx;
            if (s === 'revealed') {
              return (
                <div
                  key={i}
                  className={`mc revealed${lostHere ? ' boom' : ''}`}
                  style={{ width: CELL, height: CELL, color: NUM_COLORS[count] }}
                  onClick={() => reveal(i)}
                >
                  {isMine ? <MineGlyph /> : count > 0 ? count : ''}
                </div>
              );
            }
            return (
              <button
                key={i}
                className="mc hidden"
                style={{ width: CELL, height: CELL }}
                onClick={() => reveal(i)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  toggleFlag(i);
                }}
              >
                {s === 'flag' && <FlagGlyph wrong={phase === 'lost' && !isMine} />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function MineGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16">
      <circle cx="8" cy="8" r="4.4" fill="#111" />
      <circle cx="6.6" cy="6.6" r="1.2" fill="#fff" />
      <g stroke="#111" strokeWidth="1.4" strokeLinecap="round">
        <line x1="8" y1="1.5" x2="8" y2="14.5" />
        <line x1="1.5" y1="8" x2="14.5" y2="8" />
        <line x1="3.5" y1="3.5" x2="12.5" y2="12.5" />
        <line x1="3.5" y1="12.5" x2="12.5" y2="3.5" />
      </g>
    </svg>
  );
}

function FlagGlyph({ wrong }: { wrong: boolean }) {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14">
      <path d="M8 1.5 L8 12" stroke="#111" strokeWidth="1.4" />
      <path d="M8 1.5 L2.8 4.2 L8 7 Z" fill="#e00007" />
      <path d="M4.5 12 h7 v1.4 h-7 Z" fill="#111" />
      {wrong && (
        <path d="M1 1 L13 13 M13 1 L1 13" stroke="#c00" strokeWidth="1.6" />
      )}
    </svg>
  );
}

function FaceGlyph({ kind }: { kind: 'smile' | 'ooh' | 'dead' | 'cool' }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20">
      <circle cx="10" cy="10" r="8.5" fill="#ffd83c" stroke="#8a6d00" />
      {kind === 'cool' ? (
        <path d="M4.5 8 h11 l-1.6 2.8 h-2.6 L10 8.9 8.7 10.8 H6.1 Z" fill="#111" />
      ) : kind === 'dead' ? (
        <g stroke="#111" strokeWidth="1.2">
          <path d="M5.5 6.5 l3 3 M8.5 6.5 l-3 3" />
          <path d="M11.5 6.5 l3 3 M14.5 6.5 l-3 3" />
        </g>
      ) : (
        <g fill="#111">
          <circle cx="7" cy="7.5" r="1.2" />
          <circle cx="13" cy="7.5" r="1.2" />
        </g>
      )}
      {kind === 'smile' || kind === 'cool' ? (
        <path d="M6 12.5 q4 3.4 8 0" fill="none" stroke="#111" strokeWidth="1.3" strokeLinecap="round" />
      ) : kind === 'ooh' ? (
        <circle cx="10" cy="13" r="1.8" fill="none" stroke="#111" strokeWidth="1.2" />
      ) : (
        <path d="M6 14 q4 -3 8 0" fill="none" stroke="#111" strokeWidth="1.3" strokeLinecap="round" />
      )}
    </svg>
  );
}

registerApp({
  id: 'minesweeper',
  name: 'Minesweeper',
  icon: rasterIcon(appIconPng),
  component: MinesweeperApp,
  defaultSize: { w: 242, h: 356 },
  minSize: { w: 242, h: 300 },
  multiInstance: false,
  startGroup: 'Games',
  accent: 'rgba(180, 180, 200, 0.75)',
});
