import { useCallback, useEffect, useRef, useState } from 'react';
import { registerApp, type AppProps } from '../../system/registry';
import { useWindows } from '../../system/windows';
import { rasterIcon } from '../../shell/rasterIcon';
import appIconPng from '../../assets/icons/chess.png';
import './chess.css';

/* ------------------------------------------------------------------ *
 * Chess engine: full legal-move generation (castling, en passant,
 * promotion), check / checkmate / stalemate, and a small alpha-beta AI.
 * Board is a length-64 array, index = row * 8 + col, row 0 = rank 8 (top),
 * white plays from the bottom (rows 6-7).
 * ------------------------------------------------------------------ */

type Color = 'w' | 'b';
type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
interface Piece {
  t: PieceType;
  c: Color;
}
type Square = Piece | null;
type Board = Square[];

interface Castling {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

interface State {
  board: Board;
  turn: Color;
  castling: Castling;
  ep: number | null; // en-passant target square index
}

interface Move {
  from: number;
  to: number;
  promo?: PieceType;
  flag?: 'ep' | 'castleK' | 'castleQ' | 'double';
}

const GLYPH: Record<PieceType, string> = {
  k: '♚',
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};

const VALUE: Record<PieceType, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

const rc = (i: number) => [i >> 3, i & 7] as const;
const idx = (r: number, c: number) => r * 8 + c;
const onBoard = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;

function initialBoard(): Board {
  const b: Board = Array(64).fill(null);
  const back: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let c = 0; c < 8; c++) {
    b[idx(0, c)] = { t: back[c], c: 'b' };
    b[idx(1, c)] = { t: 'p', c: 'b' };
    b[idx(6, c)] = { t: 'p', c: 'w' };
    b[idx(7, c)] = { t: back[c], c: 'w' };
  }
  return b;
}

function initialState(): State {
  return {
    board: initialBoard(),
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    ep: null,
  };
}

const KNIGHT = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1],
];
const KING = [
  [-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1],
];
const BISHOP = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ROOK = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/** Is square `sq` attacked by any piece of color `by`? */
function attacked(board: Board, sq: number, by: Color): boolean {
  const [r, c] = rc(sq);
  const dir = by === 'w' ? 1 : -1; // white pawns sit below and attack upward
  for (const dc of [-1, 1]) {
    const pr = r + dir, pc = c + dc;
    if (onBoard(pr, pc)) {
      const p = board[idx(pr, pc)];
      if (p && p.c === by && p.t === 'p') return true;
    }
  }
  for (const [dr, dc] of KNIGHT) {
    const nr = r + dr, nc = c + dc;
    if (onBoard(nr, nc)) {
      const p = board[idx(nr, nc)];
      if (p && p.c === by && p.t === 'n') return true;
    }
  }
  for (const [dr, dc] of KING) {
    const nr = r + dr, nc = c + dc;
    if (onBoard(nr, nc)) {
      const p = board[idx(nr, nc)];
      if (p && p.c === by && p.t === 'k') return true;
    }
  }
  const slide = (dirs: number[][], types: PieceType[]) => {
    for (const [dr, dc] of dirs) {
      let nr = r + dr, nc = c + dc;
      while (onBoard(nr, nc)) {
        const p = board[idx(nr, nc)];
        if (p) {
          if (p.c === by && types.includes(p.t)) return true;
          break;
        }
        nr += dr; nc += dc;
      }
    }
    return false;
  };
  if (slide(BISHOP, ['b', 'q'])) return true;
  if (slide(ROOK, ['r', 'q'])) return true;
  return false;
}

function kingSquare(board: Board, color: Color): number {
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (p && p.t === 'k' && p.c === color) return i;
  }
  return -1;
}

function inCheck(s: State, color: Color): boolean {
  return attacked(s.board, kingSquare(s.board, color), color === 'w' ? 'b' : 'w');
}

/** Pseudo-legal moves (ignores leaving own king in check). */
function pseudoMoves(s: State, color: Color): Move[] {
  const moves: Move[] = [];
  const { board } = s;
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p || p.c !== color) continue;
    const [r, c] = rc(i);
    if (p.t === 'p') {
      const dir = color === 'w' ? -1 : 1;
      const startRow = color === 'w' ? 6 : 1;
      const promoRow = color === 'w' ? 0 : 7;
      const one = idx(r + dir, c);
      if (onBoard(r + dir, c) && !board[one]) {
        if (r + dir === promoRow) {
          for (const promo of ['q', 'r', 'b', 'n'] as PieceType[])
            moves.push({ from: i, to: one, promo });
        } else {
          moves.push({ from: i, to: one });
          if (r === startRow && !board[idx(r + 2 * dir, c)])
            moves.push({ from: i, to: idx(r + 2 * dir, c), flag: 'double' });
        }
      }
      for (const dc of [-1, 1]) {
        const nr = r + dir, nc = c + dc;
        if (!onBoard(nr, nc)) continue;
        const t = idx(nr, nc);
        const tp = board[t];
        if (tp && tp.c !== color) {
          if (nr === promoRow) {
            for (const promo of ['q', 'r', 'b', 'n'] as PieceType[])
              moves.push({ from: i, to: t, promo });
          } else moves.push({ from: i, to: t });
        } else if (t === s.ep) {
          moves.push({ from: i, to: t, flag: 'ep' });
        }
      }
    } else if (p.t === 'n') {
      for (const [dr, dc] of KNIGHT) {
        const nr = r + dr, nc = c + dc;
        if (!onBoard(nr, nc)) continue;
        const tp = board[idx(nr, nc)];
        if (!tp || tp.c !== color) moves.push({ from: i, to: idx(nr, nc) });
      }
    } else if (p.t === 'k') {
      for (const [dr, dc] of KING) {
        const nr = r + dr, nc = c + dc;
        if (!onBoard(nr, nc)) continue;
        const tp = board[idx(nr, nc)];
        if (!tp || tp.c !== color) moves.push({ from: i, to: idx(nr, nc) });
      }
      // castling
      const homeRow = color === 'w' ? 7 : 0;
      if (r === homeRow && c === 4 && !attacked(board, i, color === 'w' ? 'b' : 'w')) {
        const kRight = color === 'w' ? s.castling.wK : s.castling.bK;
        const qRight = color === 'w' ? s.castling.wQ : s.castling.bQ;
        const enemy = color === 'w' ? 'b' : 'w';
        if (
          kRight &&
          !board[idx(homeRow, 5)] &&
          !board[idx(homeRow, 6)] &&
          !attacked(board, idx(homeRow, 5), enemy) &&
          !attacked(board, idx(homeRow, 6), enemy)
        )
          moves.push({ from: i, to: idx(homeRow, 6), flag: 'castleK' });
        if (
          qRight &&
          !board[idx(homeRow, 3)] &&
          !board[idx(homeRow, 2)] &&
          !board[idx(homeRow, 1)] &&
          !attacked(board, idx(homeRow, 3), enemy) &&
          !attacked(board, idx(homeRow, 2), enemy)
        )
          moves.push({ from: i, to: idx(homeRow, 2), flag: 'castleQ' });
      }
    } else {
      const dirs = p.t === 'b' ? BISHOP : p.t === 'r' ? ROOK : [...BISHOP, ...ROOK];
      for (const [dr, dc] of dirs) {
        let nr = r + dr, nc = c + dc;
        while (onBoard(nr, nc)) {
          const tp = board[idx(nr, nc)];
          if (!tp) moves.push({ from: i, to: idx(nr, nc) });
          else {
            if (tp.c !== color) moves.push({ from: i, to: idx(nr, nc) });
            break;
          }
          nr += dr; nc += dc;
        }
      }
    }
  }
  return moves;
}

function applyMove(s: State, m: Move): State {
  const board = s.board.slice();
  const p = board[m.from]!;
  const color = p.c;
  board[m.to] = m.promo ? { t: m.promo, c: color } : p;
  board[m.from] = null;
  if (m.flag === 'ep') {
    const [tr] = rc(m.to);
    const capRow = color === 'w' ? tr + 1 : tr - 1;
    board[idx(capRow, m.to & 7)] = null;
  }
  if (m.flag === 'castleK') {
    const [hr] = rc(m.to);
    board[idx(hr, 5)] = board[idx(hr, 7)];
    board[idx(hr, 7)] = null;
  }
  if (m.flag === 'castleQ') {
    const [hr] = rc(m.to);
    board[idx(hr, 3)] = board[idx(hr, 0)];
    board[idx(hr, 0)] = null;
  }
  const castling = { ...s.castling };
  if (p.t === 'k') {
    if (color === 'w') { castling.wK = false; castling.wQ = false; }
    else { castling.bK = false; castling.bQ = false; }
  }
  const touch = (sq: number) => {
    if (sq === idx(7, 0)) castling.wQ = false;
    if (sq === idx(7, 7)) castling.wK = false;
    if (sq === idx(0, 0)) castling.bQ = false;
    if (sq === idx(0, 7)) castling.bK = false;
  };
  touch(m.from); touch(m.to);
  const ep = m.flag === 'double' ? (m.from + m.to) / 2 : null;
  return { board, turn: color === 'w' ? 'b' : 'w', castling, ep };
}

function legalMoves(s: State, color: Color = s.turn): Move[] {
  return pseudoMoves(s, color).filter((m) => {
    const ns = applyMove(s, m);
    return !attacked(ns.board, kingSquare(ns.board, color), color === 'w' ? 'b' : 'w');
  });
}

type Status = 'playing' | 'check' | 'checkmate' | 'stalemate';
function statusOf(s: State): Status {
  const has = legalMoves(s).length > 0;
  const chk = inCheck(s, s.turn);
  if (!has) return chk ? 'checkmate' : 'stalemate';
  return chk ? 'check' : 'playing';
}

/* ---- AI: alpha-beta with material + piece-square tables ---- */

// Midgame piece-square tables from white's view (row 0 = rank 8).
const PST: Record<PieceType, number[]> = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  k: [
    -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20,
  ],
};

function evaluate(s: State): number {
  // score from the side-to-move's perspective
  let score = 0;
  for (let i = 0; i < 64; i++) {
    const p = s.board[i];
    if (!p) continue;
    const mirror = p.c === 'w' ? i : 63 - i;
    const v = VALUE[p.t] + PST[p.t][mirror];
    score += p.c === 'w' ? v : -v;
  }
  return s.turn === 'w' ? score : -score;
}

function orderMoves(s: State, moves: Move[]): Move[] {
  return moves
    .map((m) => {
      const cap = s.board[m.to];
      const gain = cap ? VALUE[cap.t] - VALUE[s.board[m.from]!.t] / 10 : 0;
      return { m, gain: gain + (m.promo ? 800 : 0) };
    })
    .sort((a, b) => b.gain - a.gain)
    .map((x) => x.m);
}

function search(s: State, depth: number, alpha: number, beta: number): number {
  if (depth === 0) return evaluate(s);
  const moves = legalMoves(s);
  if (moves.length === 0) return inCheck(s, s.turn) ? -100000 + (10 - depth) : 0;
  let best = -Infinity;
  for (const m of orderMoves(s, moves)) {
    const val = -search(applyMove(s, m), depth - 1, -beta, -alpha);
    if (val > best) best = val;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function bestMove(s: State, depth: number, randomness: number): Move | null {
  const moves = orderMoves(s, legalMoves(s));
  if (moves.length === 0) return null;
  let best = -Infinity;
  const scored: { m: Move; v: number }[] = [];
  for (const m of moves) {
    const v = -search(applyMove(s, m), depth - 1, -Infinity, Infinity) + (Math.random() - 0.5) * randomness;
    scored.push({ m, v });
    if (v > best) best = v;
  }
  const top = scored.filter((x) => x.v >= best - 1e-6);
  return top[Math.floor(Math.random() * top.length)].m;
}

/* ------------------------------------------------------------------ */

const FILES = 'abcdefgh';
type Diff = 'easy' | 'medium' | 'hard';
const DEPTH: Record<Diff, number> = { easy: 1, medium: 2, hard: 3 };
const RANDOMNESS: Record<Diff, number> = { easy: 120, medium: 30, hard: 0 };

function sanCoord(i: number): string {
  const [r, c] = rc(i);
  return FILES[c] + (8 - r);
}

function ChessApp({ windowId }: AppProps) {
  const [state, setState] = useState<State>(initialState);
  const [history, setHistory] = useState<State[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [legal, setLegal] = useState<Move[]>([]);
  const [lastMove, setLastMove] = useState<Move | null>(null);
  const [diff, setDiff] = useState<Diff>('medium');
  const [thinking, setThinking] = useState(false);
  const [promo, setPromo] = useState<{ from: number; to: number } | null>(null);
  const [moveLog, setMoveLog] = useState<string[]>([]);
  const aiTimer = useRef<number | undefined>(undefined);

  const HUMAN: Color = 'w';
  const status = statusOf(state);
  const gameOver = status === 'checkmate' || status === 'stalemate';

  useEffect(() => {
    useWindows.getState().setTitle(windowId, 'Chess');
  }, [windowId]);

  const doMove = useCallback(
    (m: Move) => {
      setHistory((h) => [...h, state]);
      const from = sanCoord(m.from);
      const to = sanCoord(m.to);
      const piece = state.board[m.from]!;
      const cap = state.board[m.to] || m.flag === 'ep';
      const label =
        m.flag === 'castleK'
          ? 'O-O'
          : m.flag === 'castleQ'
            ? 'O-O-O'
            : `${piece.t === 'p' ? '' : piece.t.toUpperCase()}${from}${cap ? 'x' : '-'}${to}${
                m.promo ? '=' + m.promo.toUpperCase() : ''
              }`;
      setMoveLog((l) => [...l, label]);
      setState(applyMove(state, m));
      setLastMove(m);
      setSelected(null);
      setLegal([]);
    },
    [state],
  );

  // AI reply
  useEffect(() => {
    if (state.turn === HUMAN || gameOver) return;
    setThinking(true);
    aiTimer.current = window.setTimeout(() => {
      const m = bestMove(state, DEPTH[diff], RANDOMNESS[diff]);
      setThinking(false);
      if (m) {
        setHistory((h) => [...h, state]);
        const piece = state.board[m.from]!;
        const cap = state.board[m.to] || m.flag === 'ep';
        const label =
          m.flag === 'castleK'
            ? 'O-O'
            : m.flag === 'castleQ'
              ? 'O-O-O'
              : `${piece.t === 'p' ? '' : piece.t.toUpperCase()}${sanCoord(m.from)}${
                  cap ? 'x' : '-'
                }${sanCoord(m.to)}${m.promo ? '=' + m.promo.toUpperCase() : ''}`;
        setMoveLog((l) => [...l, label]);
        setState(applyMove(state, m));
        setLastMove(m);
      }
    }, 220);
    return () => window.clearTimeout(aiTimer.current);
  }, [state, diff, gameOver]);

  function clickSquare(i: number) {
    if (state.turn !== HUMAN || thinking || gameOver) return;
    const piece = state.board[i];
    if (selected !== null) {
      const move = legal.find((m) => m.to === i);
      if (move) {
        if (move.promo) {
          setPromo({ from: move.from, to: move.to });
          return;
        }
        doMove(move);
        return;
      }
    }
    if (piece && piece.c === HUMAN) {
      setSelected(i);
      setLegal(legalMoves(state).filter((m) => m.from === i));
    } else {
      setSelected(null);
      setLegal([]);
    }
  }

  function choosePromo(t: PieceType) {
    if (!promo) return;
    const m = legalMoves(state).find(
      (mv) => mv.from === promo.from && mv.to === promo.to && mv.promo === t,
    );
    setPromo(null);
    if (m) doMove(m);
  }

  function newGame() {
    window.clearTimeout(aiTimer.current);
    setState(initialState());
    setHistory([]);
    setSelected(null);
    setLegal([]);
    setLastMove(null);
    setMoveLog([]);
    setThinking(false);
    setPromo(null);
  }

  function undo() {
    // step back to the human's turn (undo AI + player ply)
    setHistory((h) => {
      if (h.length === 0) return h;
      let target = h.length - 1;
      // pop until it's the human's move again
      const copy = h.slice();
      let st = copy[target];
      while (target > 0 && st.turn !== HUMAN) {
        copy.pop();
        target--;
        st = copy[target];
      }
      window.clearTimeout(aiTimer.current);
      setThinking(false);
      setState(st);
      setSelected(null);
      setLegal([]);
      setLastMove(null);
      setMoveLog((l) => l.slice(0, target));
      return copy.slice(0, target);
    });
  }

  const checkSq = status === 'check' || status === 'checkmate' ? kingSquare(state.board, state.turn) : -1;
  const captured = { w: [] as PieceType[], b: [] as PieceType[] };
  const counts: Record<string, number> = {};
  for (const p of state.board) if (p) counts[p.c + p.t] = (counts[p.c + p.t] || 0) + 1;
  const START: Record<PieceType, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
  for (const t of ['q', 'r', 'b', 'n', 'p'] as PieceType[]) {
    for (let k = 0; k < START[t] - (counts['w' + t] || 0); k++) captured.b.push(t);
    for (let k = 0; k < START[t] - (counts['b' + t] || 0); k++) captured.w.push(t);
  }

  const statusText =
    status === 'checkmate'
      ? `Checkmate — ${state.turn === 'w' ? 'Black' : 'White'} wins`
      : status === 'stalemate'
        ? 'Stalemate — draw'
        : thinking
          ? 'Black is thinking…'
          : status === 'check'
            ? `${state.turn === 'w' ? 'White' : 'Black'} to move — Check!`
            : `${state.turn === 'w' ? 'White' : 'Black'} to move`;

  return (
    <div className="chess">
      <div className="chess-boardwrap">
        <div className="chess-board">
          {Array.from({ length: 64 }, (_, i) => {
            const [r, c] = rc(i);
            const dark = (r + c) % 2 === 1;
            const piece = state.board[i];
            const isSel = selected === i;
            const target = legal.find((m) => m.to === i);
            const isLast = lastMove && (lastMove.from === i || lastMove.to === i);
            return (
              <div
                key={i}
                className={
                  'chess-sq' +
                  (dark ? ' dark' : ' light') +
                  (isSel ? ' sel' : '') +
                  (isLast ? ' last' : '') +
                  (i === checkSq ? ' check' : '')
                }
                onClick={() => clickSquare(i)}
              >
                {c === 0 && <span className="chess-rank">{8 - r}</span>}
                {r === 7 && <span className="chess-file">{FILES[c]}</span>}
                {target && <span className={piece ? 'chess-capdot' : 'chess-movedot'} />}
                {piece && (
                  <span className={`chess-piece ${piece.c === 'w' ? 'white' : 'black'}`}>
                    {GLYPH[piece.t]}
                  </span>
                )}
              </div>
            );
          })}
          {promo && (
            <div className="chess-promo">
              <div className="chess-promo-box">
                <div className="chess-promo-title">Promote to</div>
                <div className="chess-promo-row">
                  {(['q', 'r', 'b', 'n'] as PieceType[]).map((t) => (
                    <button key={t} className="chess-promo-btn" onClick={() => choosePromo(t)}>
                      <span className="chess-piece white">{GLYPH[t]}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="chess-panel">
        <div className={`chess-status${gameOver ? ' over' : ''}`}>{statusText}</div>

        <div className="chess-controls">
          <button className="fd-btn" onClick={newGame}>New Game</button>
          <button className="fd-btn" onClick={undo} disabled={history.length === 0 || thinking}>
            Undo
          </button>
        </div>
        <label className="chess-diff">
          Difficulty
          <select value={diff} onChange={(e) => setDiff(e.target.value as Diff)}>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </label>

        <div className="chess-captured">
          <div className="chess-cap-row">
            <span className="chess-cap-label">You took</span>
            <span className="chess-cap-pieces">
              {captured.b.map((t, k) => (
                <span key={k} className="chess-piece black small">{GLYPH[t]}</span>
              ))}
            </span>
          </div>
          <div className="chess-cap-row">
            <span className="chess-cap-label">Lost</span>
            <span className="chess-cap-pieces">
              {captured.w.map((t, k) => (
                <span key={k} className="chess-piece white small">{GLYPH[t]}</span>
              ))}
            </span>
          </div>
        </div>

        <div className="chess-log">
          {moveLog.map((m, k) => (
            <div key={k} className="chess-log-row">
              {k % 2 === 0 && <span className="chess-log-no">{k / 2 + 1}.</span>}
              <span>{m}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

registerApp({
  id: 'chess',
  name: 'Chess',
  icon: rasterIcon(appIconPng),
  component: ChessApp,
  defaultSize: { w: 700, h: 548 },
  minSize: { w: 640, h: 500 },
  multiInstance: false,
  startGroup: 'Games',
  accent: 'rgba(120, 120, 130, 0.8)',
});
