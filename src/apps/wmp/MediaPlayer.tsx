import { useEffect, useRef, useState } from 'react';
import { rasterIcon } from '../../shell/rasterIcon';
import appIconPng from '../../assets/icons/wmp.png';
import { registerApp, type AppProps } from '../../system/registry';
import { extOf, useFS } from '../../fs/fs';
import './wmp.css';

/* ---------- synthesized demo tracks ---------- */

interface Note {
  f: number; // Hz, 0 = rest
  d: number; // beats
}

interface TrackDef {
  name: string;
  artist: string;
  bpm: number;
  wave: OscillatorType;
  notes: Note[];
  bassline?: Note[];
}

const N = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
  C3: 130.81, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0,
};

const TRACKS: TrackDef[] = [
  {
    name: 'Aurora',
    artist: 'Windows Sample Music',
    bpm: 92,
    wave: 'sine',
    notes: [
      { f: N.E4, d: 1 }, { f: N.G4, d: 1 }, { f: N.B4, d: 1 }, { f: N.E5, d: 2 },
      { f: N.D5, d: 1 }, { f: N.B4, d: 2 }, { f: N.C5, d: 1 }, { f: N.A4, d: 2 },
      { f: N.G4, d: 1 }, { f: N.E4, d: 3 }, { f: 0, d: 1 },
      { f: N.E4, d: 1 }, { f: N.A4, d: 1 }, { f: N.C5, d: 1 }, { f: N.E5, d: 2 },
      { f: N.D5, d: 1 }, { f: N.C5, d: 2 }, { f: N.B4, d: 1 }, { f: N.G4, d: 3 },
      { f: 0, d: 1 }, { f: N.E5, d: 2 }, { f: N.D5, d: 1 }, { f: N.B4, d: 1 },
      { f: N.C5, d: 2 }, { f: N.A4, d: 1 }, { f: N.G4, d: 1 }, { f: N.E4, d: 4 },
    ],
    bassline: [
      { f: N.E3, d: 4 }, { f: N.G3, d: 4 }, { f: N.A3, d: 4 }, { f: N.E3, d: 4 },
      { f: N.F3, d: 4 }, { f: N.G3, d: 4 }, { f: N.A3, d: 4 }, { f: N.E3, d: 4 },
    ],
  },
  {
    name: 'Green Hills',
    artist: 'Windows Sample Music',
    bpm: 132,
    wave: 'triangle',
    notes: [
      { f: N.C4, d: 0.5 }, { f: N.E4, d: 0.5 }, { f: N.G4, d: 0.5 }, { f: N.C5, d: 1 },
      { f: N.G4, d: 0.5 }, { f: N.E4, d: 0.5 }, { f: N.C4, d: 0.5 }, { f: N.D4, d: 1 },
      { f: N.F4, d: 0.5 }, { f: N.A4, d: 0.5 }, { f: N.C5, d: 1 }, { f: N.A4, d: 0.5 },
      { f: N.F4, d: 0.5 }, { f: N.D4, d: 1 }, { f: N.G4, d: 0.5 }, { f: N.B4, d: 0.5 },
      { f: N.D5, d: 1 }, { f: N.B4, d: 0.5 }, { f: N.G4, d: 0.5 }, { f: N.C5, d: 2 },
      { f: N.E5, d: 0.5 }, { f: N.D5, d: 0.5 }, { f: N.C5, d: 0.5 }, { f: N.B4, d: 0.5 },
      { f: N.A4, d: 1 }, { f: N.G4, d: 1 }, { f: N.C5, d: 2 },
    ],
    bassline: [
      { f: N.C3, d: 2 }, { f: N.G3, d: 2 }, { f: N.F3, d: 2 }, { f: N.G3, d: 2 },
      { f: N.C3, d: 2 }, { f: N.A3, d: 2 }, { f: N.F3, d: 2 }, { f: N.G3, d: 2 },
    ],
  },
  {
    name: 'Midnight Drive',
    artist: 'Windows Sample Music',
    bpm: 108,
    wave: 'sawtooth',
    notes: [
      { f: N.A3, d: 0.5 }, { f: 0, d: 0.5 }, { f: N.C4, d: 0.5 }, { f: N.E4, d: 0.5 },
      { f: N.A4, d: 1 }, { f: N.G4, d: 0.5 }, { f: N.E4, d: 1 }, { f: 0, d: 0.5 },
      { f: N.A3, d: 0.5 }, { f: 0, d: 0.5 }, { f: N.C4, d: 0.5 }, { f: N.E4, d: 0.5 },
      { f: N.G4, d: 1 }, { f: N.F4, d: 0.5 }, { f: N.E4, d: 1.5 },
      { f: N.D4, d: 0.5 }, { f: N.F4, d: 0.5 }, { f: N.A4, d: 1 }, { f: N.G4, d: 0.5 },
      { f: N.E4, d: 1 }, { f: N.C4, d: 0.5 }, { f: N.A3, d: 2 },
    ],
    bassline: [
      { f: N.A3 / 2, d: 1 }, { f: N.A3 / 2, d: 1 }, { f: N.E3 / 2, d: 1 }, { f: N.G3 / 2, d: 1 },
      { f: N.F3 / 2, d: 1 }, { f: N.F3 / 2, d: 1 }, { f: N.C3, d: 1 }, { f: N.E3, d: 1 },
    ],
  },
];

function renderTrack(def: TrackDef): Promise<AudioBuffer> {
  const beat = 60 / def.bpm;
  const melodyLen = def.notes.reduce((s, n) => s + n.d, 0) * beat;
  const REPEATS = 3;
  const total = melodyLen * REPEATS + 0.5;
  const rate = 22050;
  const off = new OfflineAudioContext(2, Math.ceil(total * rate), rate);
  const master = off.createGain();
  master.gain.value = 0.5;
  master.connect(off.destination);

  function schedule(notes: Note[], wave: OscillatorType, vol: number, start: number) {
    let t = start;
    for (const n of notes) {
      const dur = n.d * beat;
      if (n.f > 0) {
        const osc = off.createOscillator();
        osc.type = wave;
        osc.frequency.value = n.f;
        const g = off.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol, t + 0.02);
        g.gain.setValueAtTime(vol, t + dur * 0.7);
        g.gain.linearRampToValueAtTime(0, t + dur * 0.95);
        osc.connect(g).connect(master);
        osc.start(t);
        osc.stop(t + dur);
      }
      t += dur;
    }
    return t - start;
  }

  for (let r = 0; r < REPEATS; r++) {
    const at = r * melodyLen;
    schedule(def.notes, def.wave, 0.55, at);
    if (def.bassline) {
      const bassLen = def.bassline.reduce((s, n) => s + n.d, 0) * beat;
      for (let b = 0; b * bassLen < melodyLen - 0.01; b++) {
        schedule(def.bassline, 'sine', 0.4, at + b * bassLen);
      }
    }
  }
  return off.startRendering();
}

/* ---------- player ---------- */

interface PlaylistItem {
  key: string;
  name: string;
  artist: string;
  source: { kind: 'demo'; def: TrackDef } | { kind: 'fs'; dataUrl: string };
}

function WMPApp(_props: AppProps) {
  const nodes = useFS((s) => s.nodes);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);

  const audioCtx = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const bufferRef = useRef<AudioBuffer | null>(null);
  const bufferKey = useRef('');
  const startedAt = useRef(0);
  const offsetRef = useRef(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const raf = useRef(0);
  const playingRef = useRef(false);

  const playlist: PlaylistItem[] = [
    ...TRACKS.map((t) => ({
      key: `demo-${t.name}`,
      name: t.name,
      artist: t.artist,
      source: { kind: 'demo' as const, def: t },
    })),
    ...Object.values(nodes)
      .filter(
        (n) =>
          n.type === 'file' &&
          ['wav', 'mp3', 'ogg'].includes(extOf(n.name)) &&
          n.content?.startsWith('data:audio'),
      )
      .map((n) => ({
        key: `fs-${n.id}`,
        name: n.name,
        artist: 'My Music',
        source: { kind: 'fs' as const, dataUrl: n.content! },
      })),
  ];
  const track = playlist[Math.min(current, playlist.length - 1)];

  function ctx(): AudioContext {
    if (!audioCtx.current) {
      audioCtx.current = new AudioContext();
      gainRef.current = audioCtx.current.createGain();
      analyserRef.current = audioCtx.current.createAnalyser();
      analyserRef.current.fftSize = 64;
      gainRef.current.connect(analyserRef.current);
      analyserRef.current.connect(audioCtx.current.destination);
    }
    return audioCtx.current;
  }

  async function loadBuffer(item: PlaylistItem): Promise<AudioBuffer> {
    if (bufferKey.current === item.key && bufferRef.current) return bufferRef.current;
    let buf: AudioBuffer;
    if (item.source.kind === 'demo') {
      buf = await renderTrack(item.source.def);
    } else {
      const res = await fetch(item.source.dataUrl);
      const arr = await res.arrayBuffer();
      buf = await ctx().decodeAudioData(arr);
    }
    bufferRef.current = buf;
    bufferKey.current = item.key;
    return buf;
  }

  function stopSource() {
    if (sourceRef.current) {
      sourceRef.current.onended = null;
      try {
        sourceRef.current.stop();
      } catch {
        // never started
      }
      sourceRef.current = null;
    }
  }

  async function playFrom(offset: number) {
    const c = ctx();
    await c.resume();
    const buf = await loadBuffer(track);
    stopSource();
    const src = c.createBufferSource();
    src.buffer = buf;
    src.connect(gainRef.current!);
    src.start(0, Math.min(offset, buf.duration - 0.05));
    src.onended = () => {
      if (sourceRef.current === src) {
        setPlaying(false);
        playingRef.current = false;
        offsetRef.current = 0;
        setPosition(0);
      }
    };
    sourceRef.current = src;
    startedAt.current = c.currentTime - offset;
    offsetRef.current = offset;
    setDuration(buf.duration);
    setPlaying(true);
    playingRef.current = true;
  }

  function pause() {
    if (!audioCtx.current) return;
    offsetRef.current = audioCtx.current.currentTime - startedAt.current;
    stopSource();
    setPlaying(false);
    playingRef.current = false;
  }

  function stop() {
    stopSource();
    offsetRef.current = 0;
    setPosition(0);
    setPlaying(false);
    playingRef.current = false;
  }

  function selectTrack(i: number, autoplay = true) {
    stop();
    setCurrent(i);
    setDuration(0);
    if (autoplay) {
      // playFrom reads `track` from state; defer to after the state update
      setTimeout(() => void playFromIndex(i), 0);
    }
  }

  async function playFromIndex(i: number) {
    const item = playlist[i];
    if (!item) return;
    const c = ctx();
    await c.resume();
    const buf =
      bufferKey.current === item.key && bufferRef.current
        ? bufferRef.current
        : await loadBuffer(item);
    stopSource();
    const src = c.createBufferSource();
    src.buffer = buf;
    src.connect(gainRef.current!);
    src.start(0, 0);
    src.onended = () => {
      if (sourceRef.current === src) {
        setPlaying(false);
        playingRef.current = false;
        offsetRef.current = 0;
        setPosition(0);
      }
    };
    sourceRef.current = src;
    startedAt.current = c.currentTime;
    offsetRef.current = 0;
    setDuration(buf.duration);
    setPlaying(true);
    playingRef.current = true;
  }

  // volume
  useEffect(() => {
    if (gainRef.current) gainRef.current.gain.value = muted ? 0 : volume;
  }, [volume, muted]);

  // position ticker + visualization
  useEffect(() => {
    const canvas = canvasRef.current;
    function frame() {
      if (audioCtx.current && playingRef.current) {
        setPosition(audioCtx.current.currentTime - startedAt.current);
      }
      if (canvas && analyserRef.current) {
        const c = canvas.getContext('2d')!;
        const data = new Uint8Array(analyserRef.current.frequencyBinCount);
        analyserRef.current.getByteFrequencyData(data);
        c.clearRect(0, 0, canvas.width, canvas.height);
        const bw = canvas.width / data.length;
        for (let i = 0; i < data.length; i++) {
          const h = (data[i] / 255) * canvas.height * 0.9;
          const grad = c.createLinearGradient(0, canvas.height - h, 0, canvas.height);
          grad.addColorStop(0, '#7fd4ff');
          grad.addColorStop(1, '#1e5fa8');
          c.fillStyle = grad;
          c.fillRect(i * bw + 1, canvas.height - h, bw - 2, h);
        }
      }
      raf.current = requestAnimationFrame(frame);
    }
    raf.current = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf.current);
  }, []);

  useEffect(() => {
    return () => {
      stopSource();
      void audioCtx.current?.close();
    };
  }, []);

  const fmtTime = (s: number) => {
    if (!Number.isFinite(s) || s < 0) s = 0;
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${String(sec).padStart(2, '0')}`;
  };

  return (
    <div className="wmp">
      <div className="wmp-main">
        <div className="wmp-viz-wrap">
          <canvas ref={canvasRef} className="wmp-viz" width={420} height={200} />
          <div className="wmp-nowplaying">
            <div className="wmp-track-name">{track?.name ?? 'No media'}</div>
            <div className="wmp-track-artist">{track?.artist ?? ''}</div>
          </div>
        </div>
        <div className="wmp-playlist">
          <div className="wmp-playlist-head">Playlist</div>
          {playlist.map((item, i) => (
            <div
              key={item.key}
              className={`wmp-pl-item${i === current ? ' cur' : ''}`}
              onDoubleClick={() => selectTrack(i)}
              onClick={() => setCurrent(i)}
            >
              <span className="wmp-pl-num">{i + 1}.</span>
              <span className="wmp-pl-name">{item.name}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="wmp-seek-row">
        <span className="wmp-time">{fmtTime(position)}</span>
        <input
          className="wmp-seek"
          type="range"
          min={0}
          max={Math.max(1, duration)}
          step={0.1}
          value={Math.min(position, duration || 0)}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            setPosition(v);
            offsetRef.current = v;
            if (playing) void playFrom(v);
          }}
        />
        <span className="wmp-time">{fmtTime(duration)}</span>
      </div>
      <div className="wmp-controls">
        <button
          className="wmp-btn"
          title="Previous"
          onClick={() => selectTrack((current + playlist.length - 1) % playlist.length)}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
            <path d="M3 2 v8 M10 2 L4.5 6 L10 10 Z" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
        <button
          className="wmp-btn wmp-play"
          title={playing ? 'Pause' : 'Play'}
          onClick={() => (playing ? pause() : void playFrom(offsetRef.current))}
        >
          {playing ? (
            <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
              <rect x="3" y="2.5" width="3" height="9" />
              <rect x="8" y="2.5" width="3" height="9" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
              <path d="M4 2.5 L11.5 7 L4 11.5 Z" />
            </svg>
          )}
        </button>
        <button className="wmp-btn" title="Stop" onClick={stop}>
          <svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor">
            <rect x="2" y="2" width="8" height="8" />
          </svg>
        </button>
        <button
          className="wmp-btn"
          title="Next"
          onClick={() => selectTrack((current + 1) % playlist.length)}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
            <path d="M9 2 v8 M2 2 L7.5 6 L2 10 Z" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
        <button className="wmp-btn" title={muted ? 'Unmute' : 'Mute'} onClick={() => setMuted(!muted)}>
          <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
            <path d="M2 6 H5 L9 2.5 V13.5 L5 10 H2 Z" />
            {muted && <path d="M11 5.5 L14.5 10 M14.5 5.5 L11 10" stroke="currentColor" strokeWidth="1.4" fill="none" />}
          </svg>
        </button>
        <input
          className="wmp-vol"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          title="Volume"
          onChange={(e) => setVolume(parseFloat(e.target.value))}
        />
      </div>
    </div>
  );
}

registerApp({
  id: 'wmp',
  name: 'Windows Media Player',
  icon: rasterIcon(appIconPng),
  component: WMPApp,
  defaultSize: { w: 680, h: 480 },
  minSize: { w: 480, h: 360 },
  multiInstance: false,
  fileAssociations: ['wav', 'mp3', 'ogg'],
  accent: 'rgba(255, 160, 90, 0.8)',
});
