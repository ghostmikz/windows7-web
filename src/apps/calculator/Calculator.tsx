import { useEffect, useRef, useState } from 'react';
import { registerApp, type AppProps } from '../../system/registry';
import { useWindows } from '../../system/windows';
import { MenuBar, type MenuDef } from '../common/MenuBar';
import './calculator.css';

function CalcIcon(size: number) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40">
      <defs>
        <linearGradient id="cl-bd" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4f8fb" />
          <stop offset="0.5" stopColor="#dbe4ec" />
          <stop offset="1" stopColor="#b8c6d2" />
        </linearGradient>
        <linearGradient id="cl-lcd" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#eef6ee" />
          <stop offset="1" stopColor="#c2d8c6" />
        </linearGradient>
        <linearGradient id="cl-key" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8fb2d0" />
          <stop offset="1" stopColor="#5b82a8" />
        </linearGradient>
        <linearGradient id="cl-keyo" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f0a868" />
          <stop offset="1" stopColor="#cc6f2e" />
        </linearGradient>
      </defs>
      <rect x="7" y="3" width="26" height="34" rx="3" fill="url(#cl-bd)" stroke="#5a6c7d" strokeWidth="1.4" />
      <rect x="7.8" y="3.8" width="24.4" height="8" rx="2.4" fill="rgba(255,255,255,0.55)" />
      <rect x="10" y="6" width="20" height="7" rx="1" fill="url(#cl-lcd)" stroke="#7d8b99" />
      <text x="28" y="11.6" fontSize="6.5" fontFamily="Consolas, monospace" fill="#2c4432" textAnchor="end">3.14</text>
      <g stroke="rgba(30,50,70,0.4)" strokeWidth="0.7">
        <rect x="10" y="16" width="5" height="4" rx="1" fill="url(#cl-key)" />
        <rect x="17.5" y="16" width="5" height="4" rx="1" fill="url(#cl-key)" />
        <rect x="25" y="16" width="5" height="4" rx="1" fill="url(#cl-key)" />
        <rect x="10" y="22" width="5" height="4" rx="1" fill="url(#cl-key)" />
        <rect x="17.5" y="22" width="5" height="4" rx="1" fill="url(#cl-key)" />
        <rect x="25" y="22" width="5" height="4" rx="1" fill="url(#cl-keyo)" />
        <rect x="10" y="28" width="5" height="4" rx="1" fill="url(#cl-key)" />
        <rect x="17.5" y="28" width="5" height="4" rx="1" fill="url(#cl-key)" />
        <rect x="25" y="28" width="5" height="4" rx="1" fill="url(#cl-keyo)" />
      </g>
    </svg>
  );
}

type BinOp = '+' | '-' | '*' | '/' | 'pow' | 'mod';

function applyOp(a: number, op: BinOp, b: number): number {
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return a / b;
    case 'pow': return Math.pow(a, b);
    case 'mod': return a % b;
  }
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return 'Cannot divide by zero';
  const s = String(Math.round(n * 1e10) / 1e10);
  return s.length > 16 ? n.toExponential(9) : s;
}

function factorial(n: number): number {
  if (n < 0 || !Number.isInteger(n) || n > 170) return NaN;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function CalculatorApp({ windowId }: AppProps) {
  const [display, setDisplay] = useState('0');
  const [acc, setAcc] = useState<number | null>(null);
  const [op, setOp] = useState<BinOp | null>(null);
  const [fresh, setFresh] = useState(true);
  const [memory, setMemory] = useState(0);
  const [sci, setSci] = useState(false);

  const value = () => parseFloat(display) || 0;

  function inputDigit(d: string) {
    if (fresh || display === '0') {
      setDisplay(d === '.' ? '0.' : d);
      setFresh(false);
    } else {
      if (d === '.' && display.includes('.')) return;
      if (display.replace(/[-.]/g, '').length >= 16) return;
      setDisplay(display + d);
    }
  }

  function setResult(n: number) {
    setDisplay(fmt(n));
    setFresh(true);
  }

  function pressOp(next: BinOp) {
    const v = value();
    if (op !== null && acc !== null && !fresh) {
      const r = applyOp(acc, op, v);
      setAcc(r);
      setResult(r);
    } else {
      setAcc(v);
    }
    setOp(next);
    setFresh(true);
  }

  function equals() {
    if (op === null || acc === null) return;
    const r = applyOp(acc, op, value());
    setResult(r);
    setAcc(null);
    setOp(null);
  }

  function unary(fn: (v: number) => number) {
    setResult(fn(value()));
  }

  function clearAll() {
    setDisplay('0');
    setAcc(null);
    setOp(null);
    setFresh(true);
  }

  function backspace() {
    if (fresh) return;
    setDisplay(display.length > 1 ? display.slice(0, -1) : '0');
  }

  // Keys work whenever this window is focused, regardless of DOM focus.
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    const k = e.key;
    if (/^[0-9]$/.test(k)) inputDigit(k);
    else if (k === '.') inputDigit('.');
    else if (k === '+') pressOp('+');
    else if (k === '-') pressOp('-');
    else if (k === '*') pressOp('*');
    else if (k === '/') pressOp('/');
    else if (k === 'Enter' || k === '=') equals();
    else if (k === 'Backspace') backspace();
    else if (k === 'Escape') clearAll();
    else if (k === '%') unary((v) => (acc !== null ? (acc * v) / 100 : 0));
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (useWindows.getState().focusedId !== windowId) return;
      const t = e.target as HTMLElement;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return;
      keyHandler.current(e);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [windowId]);

  function switchMode(scientific: boolean) {
    setSci(scientific);
    const st = useWindows.getState();
    const win = st.windows.find((w) => w.id === windowId);
    if (win) {
      st.setBounds(windowId, { ...win.bounds, w: scientific ? 420 : 232 });
    }
  }

  const menus: MenuDef[] = [
    {
      label: 'View',
      items: [
        { label: 'Standard', checked: !sci, onClick: () => switchMode(false) },
        { label: 'Scientific', checked: sci, onClick: () => switchMode(true) },
      ],
    },
    {
      label: 'Edit',
      items: [
        {
          label: 'Copy',
          accel: 'Ctrl+C',
          onClick: () => void navigator.clipboard.writeText(display).catch(() => {}),
        },
      ],
    },
  ];

  const B = ({ label, onClick, wide = false, tall = false, accent = false }: {
    label: React.ReactNode;
    onClick: () => void;
    wide?: boolean;
    tall?: boolean;
    accent?: boolean;
  }) => (
    <button
      className={`calc-btn${wide ? ' wide' : ''}${tall ? ' tall' : ''}${accent ? ' accent' : ''}`}
      onClick={onClick}
    >
      {label}
    </button>
  );

  return (
    <div className={`calc${sci ? ' sci' : ''}`}>
      <MenuBar menus={menus} />
      <div className="calc-body">
        <div className="calc-display">
          <div className="calc-display-op">{op ? { '+': '+', '-': '-', '*': 'x', '/': '/', pow: '^', mod: 'mod' }[op] : ''}</div>
          <div className="calc-display-main">{display}</div>
        </div>
        <div className="calc-grid">
          <B label="MC" onClick={() => setMemory(0)} />
          <B label="MR" onClick={() => setResult(memory)} />
          <B label="MS" onClick={() => setMemory(value())} />
          <B label="M+" onClick={() => setMemory(memory + value())} />
          <B label="M-" onClick={() => setMemory(memory - value())} />

          <B label={<span>&larr;</span>} onClick={backspace} />
          <B label="CE" onClick={() => { setDisplay('0'); setFresh(true); }} />
          <B label="C" onClick={clearAll} />
          <B label={<span>&plusmn;</span>} onClick={() => unary((v) => -v)} />
          <B label={<span>&radic;</span>} onClick={() => unary(Math.sqrt)} />

          <B label="7" onClick={() => inputDigit('7')} />
          <B label="8" onClick={() => inputDigit('8')} />
          <B label="9" onClick={() => inputDigit('9')} />
          <B label="/" onClick={() => pressOp('/')} accent />
          <B label="%" onClick={() => unary((v) => (acc !== null ? (acc * v) / 100 : 0))} />

          <B label="4" onClick={() => inputDigit('4')} />
          <B label="5" onClick={() => inputDigit('5')} />
          <B label="6" onClick={() => inputDigit('6')} />
          <B label="*" onClick={() => pressOp('*')} accent />
          <B label="1/x" onClick={() => unary((v) => 1 / v)} />

          <B label="1" onClick={() => inputDigit('1')} />
          <B label="2" onClick={() => inputDigit('2')} />
          <B label="3" onClick={() => inputDigit('3')} />
          <B label="-" onClick={() => pressOp('-')} accent />
          <B label="=" onClick={equals} tall accent />

          <B label="0" onClick={() => inputDigit('0')} wide />
          <B label="." onClick={() => inputDigit('.')} />
          <B label="+" onClick={() => pressOp('+')} accent />
        </div>
        {sci && (
          <div className="calc-sci-grid">
            <B label="sin" onClick={() => unary((v) => Math.sin((v * Math.PI) / 180))} />
            <B label="cos" onClick={() => unary((v) => Math.cos((v * Math.PI) / 180))} />
            <B label="tan" onClick={() => unary((v) => Math.tan((v * Math.PI) / 180))} />
            <B label="log" onClick={() => unary(Math.log10)} />
            <B label="ln" onClick={() => unary(Math.log)} />
            <B label={<span>x&sup2;</span>} onClick={() => unary((v) => v * v)} />
            <B label={<span>x&sup3;</span>} onClick={() => unary((v) => v * v * v)} />
            <B label={<span>x&#697;</span>} onClick={() => pressOp('pow')} />
            <B label="n!" onClick={() => unary(factorial)} />
            <B label={<span>&pi;</span>} onClick={() => { setDisplay(fmt(Math.PI)); setFresh(true); }} />
            <B label="mod" onClick={() => pressOp('mod')} />
            <B label="exp" onClick={() => unary(Math.exp)} />
          </div>
        )}
      </div>
    </div>
  );
}

registerApp({
  id: 'calculator',
  name: 'Calculator',
  icon: CalcIcon,
  component: CalculatorApp,
  defaultSize: { w: 232, h: 340 },
  minSize: { w: 232, h: 340 },
  multiInstance: true,
  startGroup: 'Accessories',
  accent: 'rgba(170, 220, 190, 0.75)',
});
