import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { registerApp, type AppProps } from '../../system/registry';
import { useWindows } from '../../system/windows';
import './sticky-notes.css';

interface Note {
  id: string;
  text: string;
  color: string;
}

const NOTE_COLORS = ['#fdf6a2', '#d3f0a5', '#f6c6dd', '#c7e6f7', '#e5d4f5'];

interface NotesState {
  notes: Note[];
  addNote: () => string;
  setText: (id: string, text: string) => void;
  cycleColor: (id: string) => void;
  removeNote: (id: string) => void;
}

let noteCounter = 0;

const useNotes = create<NotesState>()(
  persist(
    (set, get) => ({
      notes: [],
      addNote: () => {
        const id = `note-${Date.now().toString(36)}-${(noteCounter++).toString(36)}`;
        const used = get().notes.map((n) => n.color);
        const color =
          NOTE_COLORS.find((c) => !used.includes(c)) ??
          NOTE_COLORS[get().notes.length % NOTE_COLORS.length];
        set((s) => ({ notes: [...s.notes, { id, text: '', color }] }));
        return id;
      },
      setText: (id, text) =>
        set((s) => ({
          notes: s.notes.map((n) => (n.id === id ? { ...n, text } : n)),
        })),
      cycleColor: (id) =>
        set((s) => ({
          notes: s.notes.map((n) =>
            n.id === id
              ? {
                  ...n,
                  color:
                    NOTE_COLORS[
                      (NOTE_COLORS.indexOf(n.color) + 1) % NOTE_COLORS.length
                    ],
                }
              : n,
          ),
        })),
      removeNote: (id) =>
        set((s) => ({ notes: s.notes.filter((n) => n.id !== id) })),
    }),
    { name: 'win7.stickynotes.v1' },
  ),
);

function NoteIcon(size: number) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40">
      <defs>
        <linearGradient id="sn-pp" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#fdf59a" />
          <stop offset="0.7" stopColor="#f8e768" />
          <stop offset="1" stopColor="#eed44e" />
        </linearGradient>
        <linearGradient id="sn-curl" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f2df62" />
          <stop offset="1" stopColor="#cdb534" />
        </linearGradient>
      </defs>
      <path d="M7.5 7.5 h26 v22 l-8 8 h-18 Z" fill="#c8b840" opacity="0.35" transform="translate(1.2 1.2)" />
      <path d="M6 6 h28 v22 l-8 8 H6 Z" fill="url(#sn-pp)" stroke="#c9b83a" strokeWidth="1.2" />
      <path d="M34 28 l-8 8 c0-4.5 3.5-8 8-8 Z" fill="url(#sn-curl)" stroke="#b3a232" strokeWidth="1" />
      <path d="M6 6 h28 v4 H6 Z" fill="rgba(255,255,255,0.4)" />
      <g stroke="#b3a53a" strokeWidth="1.5">
        <line x1="11" y1="15" x2="29" y2="15" />
        <line x1="11" y1="20.5" x2="29" y2="20.5" />
        <line x1="11" y1="26" x2="22" y2="26" />
      </g>
    </svg>
  );
}

function StickyNotesApp({ windowId, fileArg }: AppProps) {
  const notes = useNotes((s) => s.notes);
  const note = notes.find((n) => n.id === fileArg) ?? notes[0];

  // Launched fresh with no notes: create the first one.
  useEffect(() => {
    if (useNotes.getState().notes.length === 0) useNotes.getState().addNote();
  }, []);

  useEffect(() => {
    useWindows.getState().setTitle(windowId, 'Sticky Notes');
  }, [windowId]);

  if (!note) return <div className="sn-empty">Loading...</div>;

  function openNoteWindow(id: string) {
    useWindows.getState().open('sticky-notes', { fileArg: id });
  }

  return (
    <div className="sn" style={{ background: note.color }}>
      <div className="sn-bar" style={{ background: 'rgba(0, 0, 0, 0.07)' }}>
        <button
          className="sn-btn"
          title="New Note"
          onClick={() => {
            const id = useNotes.getState().addNote();
            openNoteWindow(id);
          }}
        >
          +
        </button>
        <button
          className="sn-btn"
          title="Change color"
          onClick={() => useNotes.getState().cycleColor(note.id)}
        >
          <svg width="10" height="10" viewBox="0 0 10 10">
            <circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M5 1 A4 4 0 0 1 9 5 L5 5 Z" fill="currentColor" />
          </svg>
        </button>
        <span className="sn-spacer" />
        <button
          className="sn-btn"
          title="Delete Note"
          onClick={() => {
            useNotes.getState().removeNote(note.id);
            if (useNotes.getState().notes.length === 0) {
              useWindows.getState().close(windowId);
            }
          }}
        >
          <svg width="9" height="9" viewBox="0 0 9 9">
            <path d="M1 1 L8 8 M8 1 L1 8" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </div>
      <textarea
        className="sn-text"
        value={note.text}
        placeholder="Type your note here..."
        spellCheck={false}
        onChange={(e) => useNotes.getState().setText(note.id, e.target.value)}
      />
    </div>
  );
}

registerApp({
  id: 'sticky-notes',
  name: 'Sticky Notes',
  icon: NoteIcon,
  component: StickyNotesApp,
  defaultSize: { w: 240, h: 240 },
  minSize: { w: 160, h: 140 },
  multiInstance: true,
  startGroup: 'Accessories',
  accent: 'rgba(250, 230, 120, 0.85)',
});
