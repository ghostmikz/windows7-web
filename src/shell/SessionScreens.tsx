import { useEffect, useRef, useState } from 'react';
import { useSession, type SessionPhase } from '../system/session';
import { useSettings } from '../system/settings';
import { UserAvatar, WindowsFlag } from './StartMenu';
import './session.css';

function BootScreen() {
  const setPhase = useSession((s) => s.setPhase);
  useEffect(() => {
    const t = window.setTimeout(() => setPhase('login'), 4600);
    return () => window.clearTimeout(t);
  }, [setPhase]);
  return (
    <div className="session boot">
      <div className="boot-center">
        <div className="boot-stage">
          <span className="boot-orb bo-1" />
          <span className="boot-orb bo-2" />
          <span className="boot-orb bo-3" />
          <span className="boot-orb bo-4" />
          <span className="boot-flash" />
          <span className="boot-flag">
            <WindowsFlag size={96} />
          </span>
        </div>
        <div className="boot-text">Starting Windows</div>
      </div>
      <div className="boot-copyright">
        <span className="boot-copy-line">&copy; Microsoft Corporation</span>
      </div>
    </div>
  );
}

function LoginScreen() {
  const logIn = useSession((s) => s.logIn);
  const shutDown = useSession((s) => s.shutDown);
  const userName = useSettings((s) => s.userName);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  return (
    <div className="session login-screen">
      <div className="login-center">
        <div className="login-avatar">
          <UserAvatar size={92} />
        </div>
        <div className="login-name">{userName}</div>
        <form
          className="login-form"
          onSubmit={(e) => {
            e.preventDefault();
            logIn();
          }}
        >
          <input
            ref={inputRef}
            className="login-password"
            type="password"
            placeholder="Password"
            aria-label="Password"
          />
          <button className="login-go" type="submit" aria-label="Log in">
            <svg width="14" height="14" viewBox="0 0 14 14">
              <path
                d="M3 7 h7 M7 3.5 L10.5 7 L7 10.5"
                fill="none"
                stroke="#fff"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </form>
      </div>
      <div className="login-brand">
        <WindowsFlag size={30} />
        <span className="login-brand-name">
          Windows 7 <span className="login-brand-edition">Ultimate</span>
        </span>
      </div>
      <button className="login-power" title="Shut down" onClick={shutDown}>
        <PowerGlyph size={16} />
      </button>
    </div>
  );
}

function PowerGlyph({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16">
      <path
        d="M5.2 3.4 A6 6 0 1 0 10.8 3.4 M8 1.5 V7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SpinnerScreen({ text }: { text: string }) {
  return (
    <div className="session login-screen">
      <div className="spin-wrap">
        <span className="spinner" />
        <span className="spin-text">{text}</span>
      </div>
    </div>
  );
}

function OffScreen() {
  const powerOn = useSession((s) => s.powerOn);
  return (
    <div className="session off">
      <button className="off-power" onClick={powerOn} title="Power on">
        <PowerGlyph size={26} />
      </button>
    </div>
  );
}

function SleepScreen() {
  const wake = useSession((s) => s.wake);
  useEffect(() => {
    function onWake() {
      wake();
    }
    // Waking should swallow the first input, not deliver it to the desktop.
    window.addEventListener('keydown', onWake, { capture: true, once: true });
    window.addEventListener('pointerdown', onWake, { capture: true, once: true });
    return () => {
      window.removeEventListener('keydown', onWake, { capture: true });
      window.removeEventListener('pointerdown', onWake, { capture: true });
    };
  }, [wake]);
  return (
    <div className="session sleep">
      <span className="sleep-hint">Press any key to wake</span>
    </div>
  );
}

export function SessionScreens() {
  const phase = useSession((s) => s.phase);
  const [fading, setFading] = useState(false);
  const prev = useRef<SessionPhase>(phase);

  useEffect(() => {
    if (prev.current !== 'desktop' && phase === 'desktop' && prev.current !== 'sleep') {
      setFading(true);
      const t = window.setTimeout(() => setFading(false), 700);
      return () => window.clearTimeout(t);
    }
    prev.current = phase;
  }, [phase]);
  useEffect(() => {
    prev.current = phase;
  }, [phase]);

  switch (phase) {
    case 'boot':
      return <BootScreen />;
    case 'login':
      return <LoginScreen />;
    case 'welcome':
      return <SpinnerScreen text="Welcome" />;
    case 'logging-off':
      return <SpinnerScreen text="Logging off..." />;
    case 'shutting-down':
      return <SpinnerScreen text="Shutting down..." />;
    case 'restarting':
      return <SpinnerScreen text="Restarting..." />;
    case 'off':
      return <OffScreen />;
    case 'sleep':
      return <SleepScreen />;
    case 'desktop':
      return fading ? <div className="session-fade" /> : null;
  }
}
