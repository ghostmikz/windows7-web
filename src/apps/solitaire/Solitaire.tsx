import { useEffect, useRef, useState } from 'react';
import { rasterIcon } from '../../shell/rasterIcon';
import appIconPng from '../../assets/icons/solitaire.png';
import { registerApp, type AppProps } from '../../system/registry';
import { useWindows } from '../../system/windows';
import { playDing } from '../../system/sounds';
import { MenuBar, type MenuDef } from '../common/MenuBar';
import './solitaire.css';

const CARD_W = 71;
const CARD_H = 96;
const GAP = 14;
const FAN_UP = 20;
const FAN_DOWN = 8;
const BOARD_W = 7 * CARD_W + 8 * GAP;

const SUITS = ['♠', '♥', '♦', '♣'] as const;
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

interface Card {
  suit: number; // 0 spades 1 hearts 2 diamonds 3 clubs
  rank: number; // 1..13
  faceUp: boolean;
}

const isRed = (c: Card) => c.suit === 1 || c.suit === 2;

interface Game {
  stock: Card[];
  waste: Card[];
  foundations: Card[][]; // 4
  tableau: Card[][]; // 7
  score: number;
  moves: number;
  draw3: boolean;
  won: boolean;
}

type PileRef =
  | { kind: 'stock' }
  | { kind: 'waste' }
  | { kind: 'foundation'; i: number }
  | { kind: 'tableau'; i: number };

function newGame(draw3: boolean): Game {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) {
    for (let r = 1; r <= 13; r++) deck.push({ suit: s, rank: r, faceUp: false });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const tableau: Card[][] = [];
  for (let i = 0; i < 7; i++) {
    const pile = deck.splice(0, i + 1);
    pile[pile.length - 1].faceUp = true;
    tableau.push(pile);
  }
  return {
    stock: deck,
    waste: [],
    foundations: [[], [], [], []],
    tableau,
    score: 0,
    moves: 0,
    draw3,
    won: false,
  };
}

function cloneGame(g: Game): Game {
  return {
    ...g,
    stock: g.stock.map((c) => ({ ...c })),
    waste: g.waste.map((c) => ({ ...c })),
    foundations: g.foundations.map((f) => f.map((c) => ({ ...c }))),
    tableau: g.tableau.map((t) => t.map((c) => ({ ...c }))),
  };
}

function canDropFoundation(card: Card, pile: Card[]): boolean {
  if (pile.length === 0) return card.rank === 1;
  const top = pile[pile.length - 1];
  return top.suit === card.suit && card.rank === top.rank + 1;
}

function canDropTableau(card: Card, pile: Card[]): boolean {
  if (pile.length === 0) return card.rank === 13;
  const top = pile[pile.length - 1];
  return top.faceUp && isRed(top) !== isRed(card) && card.rank === top.rank - 1;
}

function CardFace({ card }: { card: Card }) {
  if (!card.faceUp) {
    return <div className="sol-card back" style={{ width: CARD_W, height: CARD_H }} />;
  }
  const red = isRed(card);
  return (
    <div
      className={`sol-card face${red ? ' red' : ''}`}
      style={{ width: CARD_W, height: CARD_H }}
    >
      <span className="sol-corner">
        {RANKS[card.rank]}
        <br />
        {SUITS[card.suit]}
      </span>
      <span className="sol-center">{SUITS[card.suit]}</span>
      <span className="sol-corner flip">
        {RANKS[card.rank]}
        <br />
        {SUITS[card.suit]}
      </span>
    </div>
  );
}

interface DragState {
  from: PileRef;
  index: number; // index in source pile where the run starts
  cards: Card[];
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** True once the pointer moved past the click threshold. */
  active: boolean;
}

function SolitaireApp({ windowId }: AppProps) {
  const [game, setGame] = useState<Game>(() => newGame(false));
  const [drag, setDrag] = useState<DragState | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const winCanvasRef = useRef<HTMLCanvasElement>(null);
  const winAnim = useRef<number | undefined>(undefined);

  function deal(draw3 = game.draw3) {
    window.cancelAnimationFrame(winAnim.current ?? 0);
    setGame(newGame(draw3));
  }

  /* ---- win detection + bouncing cards ---- */

  function maybeWin(g: Game) {
    if (g.won) return;
    if (g.foundations.every((f) => f.length === 13)) {
      g.won = true;
      playDing();
    }
  }

  useEffect(() => {
    if (!game.won || !winCanvasRef.current || !boardRef.current) return;
    const canvas = winCanvasRef.current;
    const rect = boardRef.current.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;
    const c = canvas.getContext('2d')!;
    interface Bouncer {
      x: number; y: number; vx: number; vy: number; suit: number; rank: number;
    }
    let active: Bouncer | null = null;
    let launched = 0;
    const total = 52;
    function launch() {
      const i = launched++;
      const fi = i % 4;
      active = {
        x: GAP + (fi + 3) * (CARD_W + GAP),
        y: GAP,
        vx: (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 4),
        vy: -(2 + Math.random() * 3),
        suit: fi,
        rank: 13 - Math.floor(i / 4),
      };
    }
    launch();
    function frame() {
      if (!active) return;
      active.vy += 0.5;
      active.x += active.vx;
      active.y += active.vy;
      if (active.y + CARD_H > canvas.height) {
        active.y = canvas.height - CARD_H;
        active.vy *= -0.75;
      }
      // draw the card, never clearing: the classic smear
      c.fillStyle = '#fff';
      c.fillRect(active.x, active.y, CARD_W, CARD_H);
      c.strokeStyle = '#345';
      c.strokeRect(active.x + 0.5, active.y + 0.5, CARD_W - 1, CARD_H - 1);
      c.fillStyle = active.suit === 1 || active.suit === 2 ? '#d22' : '#222';
      c.font = '700 16px Segoe UI';
      c.fillText(`${RANKS[active.rank]}${SUITS[active.suit]}`, active.x + 6, active.y + 20);
      if (active.x < -CARD_W || active.x > canvas.width) {
        if (launched < total) launch();
        else {
          active = null;
          return;
        }
      }
      winAnim.current = requestAnimationFrame(frame);
    }
    winAnim.current = requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(winAnim.current ?? 0);
  }, [game.won]);

  /* ---- stock ---- */

  function clickStock() {
    const g = cloneGame(game);
    if (g.stock.length === 0) {
      if (g.waste.length === 0) return;
      g.stock = g.waste.reverse().map((c) => ({ ...c, faceUp: false }));
      g.waste = [];
      if (!g.draw3) g.score = Math.max(0, g.score - 100);
    } else {
      const n = g.draw3 ? Math.min(3, g.stock.length) : 1;
      for (let i = 0; i < n; i++) {
        const card = g.stock.pop()!;
        card.faceUp = true;
        g.waste.push(card);
      }
    }
    g.moves++;
    setGame(g);
  }

  /* ---- moving cards ---- */

  function pileOf(g: Game, ref: PileRef): Card[] {
    switch (ref.kind) {
      case 'stock': return g.stock;
      case 'waste': return g.waste;
      case 'foundation': return g.foundations[ref.i];
      case 'tableau': return g.tableau[ref.i];
    }
  }

  function applyMove(from: PileRef, index: number, to: PileRef): boolean {
    const g = cloneGame(game);
    const src = pileOf(g, from);
    const run = src.slice(index);
    if (run.length === 0) return false;
    const dst = pileOf(g, to);
    if (to.kind === 'foundation') {
      if (run.length !== 1 || !canDropFoundation(run[0], dst)) return false;
      g.score += 10;
    } else if (to.kind === 'tableau') {
      if (!canDropTableau(run[0], dst)) return false;
      if (from.kind === 'waste') g.score += 5;
      if (from.kind === 'foundation') g.score = Math.max(0, g.score - 15);
    } else {
      return false;
    }
    src.splice(index);
    dst.push(...run);
    if (from.kind === 'tableau' && src.length > 0 && !src[src.length - 1].faceUp) {
      src[src.length - 1].faceUp = true;
      g.score += 5;
    }
    g.moves++;
    maybeWin(g);
    setGame(g);
    return true;
  }

  function autoToFoundation(from: PileRef, index: number): boolean {
    const src = pileOf(game, from);
    if (index !== src.length - 1) return false;
    const card = src[index];
    for (let i = 0; i < 4; i++) {
      if (canDropFoundation(card, game.foundations[i])) {
        return applyMove(from, index, { kind: 'foundation', i });
      }
    }
    return false;
  }

  /* ---- drag handling ---- */

  function startDrag(e: React.PointerEvent, from: PileRef, index: number) {
    if (e.button !== 0) return;
    const src = pileOf(game, from);
    const card = src[index];
    if (!card?.faceUp) return;
    if (from.kind === 'tableau') {
      // only a properly ordered visible run can be dragged
      for (let i = index; i < src.length - 1; i++) {
        if (
          !src[i + 1].faceUp ||
          isRed(src[i]) === isRed(src[i + 1]) ||
          src[i + 1].rank !== src[i].rank - 1
        ) {
          return;
        }
      }
    } else if (index !== src.length - 1) {
      return;
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setDrag({
      from,
      index,
      cards: src.slice(index),
      x: e.clientX,
      y: e.clientY,
      dx: e.clientX - rect.left,
      dy: e.clientY - rect.top,
      active: false,
    });
  }

  useEffect(() => {
    if (!drag) return;
    function onMove(e: PointerEvent) {
      setDrag((d) => {
        if (!d) return d;
        const active =
          d.active || Math.abs(e.clientX - d.x) > 4 || Math.abs(e.clientY - d.y) > 4;
        return { ...d, x: e.clientX, y: e.clientY, active };
      });
    }
    function onUp(e: PointerEvent) {
      const d = drag!;
      setDrag(null);
      if (!d.active) return; // plain click: leave dblclick handling intact
      const board = boardRef.current!.getBoundingClientRect();
      const x = e.clientX - board.left;
      const y = e.clientY - board.top;
      // foundation targets
      for (let i = 0; i < 4; i++) {
        const fx = GAP + (i + 3) * (CARD_W + GAP);
        if (x >= fx && x <= fx + CARD_W && y >= GAP && y <= GAP + CARD_H) {
          if (applyMove(d.from, d.index, { kind: 'foundation', i })) return;
        }
      }
      // tableau columns
      const row2 = GAP + CARD_H + GAP;
      if (y >= row2) {
        const col = Math.floor((x - GAP) / (CARD_W + GAP));
        if (col >= 0 && col < 7) {
          if (applyMove(d.from, d.index, { kind: 'tableau', i: col })) return;
        }
      }
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag, game]);

  const menus: MenuDef[] = [
    {
      label: 'Game',
      items: [
        { label: 'Deal', accel: 'F2', onClick: () => deal() },
        { separator: true },
        { label: 'Draw One', checked: !game.draw3, onClick: () => deal(false) },
        { label: 'Draw Three', checked: game.draw3, onClick: () => deal(true) },
        { separator: true },
        { label: 'Exit', onClick: () => useWindows.getState().close(windowId) },
      ],
    },
  ];

  if (import.meta.env.DEV) {
    // Test hook: force the won state to exercise the win animation.
    (window as unknown as Record<string, unknown>).__solWin = () => {
      const g = cloneGame(game);
      g.foundations = SUITS.map((_, s) =>
        Array.from({ length: 13 }, (_, r) => ({ suit: s, rank: r + 1, faceUp: true })),
      );
      g.tableau = g.tableau.map(() => []);
      g.stock = [];
      g.waste = [];
      maybeWin(g);
      setGame(g);
    };
    (window as unknown as Record<string, unknown>).__sol = game;
  }

  const hidden = (from: PileRef, index: number) =>
    drag?.active &&
    JSON.stringify(drag.from) === JSON.stringify(from) &&
    index >= drag.index;

  return (
    <div className="sol">
      <MenuBar menus={menus} />
      <div className="sol-board-wrap">
        <div className="sol-board" ref={boardRef} style={{ minWidth: BOARD_W }}>
          {/* stock */}
          <div
            className={`sol-slot${game.stock.length ? '' : ' empty'}`}
            style={{ left: GAP, top: GAP, width: CARD_W, height: CARD_H }}
            onClick={clickStock}
          >
            {game.stock.length > 0 && (
              <CardFace card={{ suit: 0, rank: 1, faceUp: false }} />
            )}
            {game.stock.length === 0 && <span className="sol-recycle">&#8635;</span>}
          </div>
          {/* waste */}
          <div
            className="sol-slot empty"
            style={{ left: GAP + CARD_W + GAP, top: GAP, width: CARD_W, height: CARD_H }}
          >
            {game.waste.map((c, i) => {
              const isTop = i === game.waste.length - 1;
              if (hidden({ kind: 'waste' }, i)) return null;
              return (
                <div
                  key={`${c.suit}-${c.rank}`}
                  className="sol-stack-card"
                  style={{ left: 0, top: 0 }}
                  onPointerDown={(e) => isTop && startDrag(e, { kind: 'waste' }, i)}
                  onDoubleClick={() => isTop && autoToFoundation({ kind: 'waste' }, i)}
                >
                  <CardFace card={c} />
                </div>
              );
            })}
          </div>
          {/* foundations */}
          {game.foundations.map((f, fi) => (
            <div
              key={fi}
              className="sol-slot empty foundation"
              style={{
                left: GAP + (fi + 3) * (CARD_W + GAP),
                top: GAP,
                width: CARD_W,
                height: CARD_H,
              }}
            >
              <span className="sol-found-glyph">A</span>
              {f.map((c, i) => {
                if (hidden({ kind: 'foundation', i: fi }, i)) return null;
                return (
                  <div
                    key={`${c.suit}-${c.rank}`}
                    className="sol-stack-card"
                    style={{ left: 0, top: 0 }}
                    onPointerDown={(e) =>
                      i === f.length - 1 && startDrag(e, { kind: 'foundation', i: fi }, i)
                    }
                  >
                    <CardFace card={c} />
                  </div>
                );
              })}
            </div>
          ))}
          {/* tableau */}
          {game.tableau.map((pile, ti) => {
            let yOff = 0;
            return (
              <div
                key={ti}
                className="sol-slot empty tableau"
                style={{
                  left: GAP + ti * (CARD_W + GAP),
                  top: GAP + CARD_H + GAP,
                  width: CARD_W,
                  height: CARD_H,
                }}
              >
                {pile.map((c, i) => {
                  const top = yOff;
                  yOff += c.faceUp ? FAN_UP : FAN_DOWN;
                  if (hidden({ kind: 'tableau', i: ti }, i)) return null;
                  return (
                    <div
                      key={`${c.suit}-${c.rank}-${c.faceUp}`}
                      className="sol-stack-card"
                      style={{ left: 0, top }}
                      onPointerDown={(e) => startDrag(e, { kind: 'tableau', i: ti }, i)}
                      onDoubleClick={() => autoToFoundation({ kind: 'tableau', i: ti }, i)}
                    >
                      <CardFace card={c} />
                    </div>
                  );
                })}
              </div>
            );
          })}
          {/* dragged run follows the cursor */}
          {drag?.active && boardRef.current && (
            <div
              className="sol-drag"
              style={{
                left: drag.x - boardRef.current.getBoundingClientRect().left - drag.dx,
                top: drag.y - boardRef.current.getBoundingClientRect().top - drag.dy,
              }}
            >
              {drag.cards.map((c, i) => (
                <div key={i} className="sol-stack-card" style={{ left: 0, top: i * FAN_UP }}>
                  <CardFace card={c} />
                </div>
              ))}
            </div>
          )}
          {game.won && (
            <>
              <canvas ref={winCanvasRef} className="sol-win-canvas" />
              <div className="sol-win-banner" onClick={() => deal()}>
                You win! Click to deal again.
              </div>
            </>
          )}
        </div>
      </div>
      <div className="sol-status">
        <span>Score: {game.score}</span>
        <span>Moves: {game.moves}</span>
        <span>{game.draw3 ? 'Draw Three' : 'Draw One'}</span>
      </div>
    </div>
  );
}

registerApp({
  id: 'solitaire',
  name: 'Solitaire',
  icon: rasterIcon(appIconPng),
  component: SolitaireApp,
  defaultSize: { w: 720, h: 560 },
  minSize: { w: 640, h: 420 },
  multiInstance: false,
  startGroup: 'Games',
  accent: 'rgba(120, 200, 130, 0.8)',
});
