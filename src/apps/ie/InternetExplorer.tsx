import { useEffect, useRef, useState, type FormEvent } from 'react';
import { rasterIcon } from '../../shell/rasterIcon';
import appIconPng from '../../assets/icons/ie.png';
import { registerApp, type AppProps } from '../../system/registry';
import { useWindows } from '../../system/windows';
import './ie.css';

const HOME = 'about:home';
const LOAD_TIMEOUT = 22000;

/** Route a real URL through the dev/preview server proxy so it can be framed. */
function proxied(url: string, tabId: number): string {
  return `/__ie_proxy?tab=${tabId}&url=${encodeURIComponent(url)}`;
}

/**
 * Some sites publish iframe-friendly embed endpoints; use those directly (no
 * proxy needed) for a first-class experience. Returns an embed URL or null.
 */
function embeddableUrl(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const v = u.searchParams.get('v');
      if (v) return `https://www.youtube-nocookie.com/embed/${v}`;
      const shorts = u.pathname.match(/^\/shorts\/([\w-]+)/);
      if (shorts) return `https://www.youtube-nocookie.com/embed/${shorts[1]}`;
      if (u.pathname.startsWith('/embed/')) return url;
    }
    if (host === 'youtu.be') {
      const id = u.pathname.slice(1);
      if (id) return `https://www.youtube-nocookie.com/embed/${id}`;
    }
  } catch {
    /* not a URL */
  }
  return null;
}

/** How a tab's current URL should be loaded into the iframe. */
function frameSrc(url: string, tabId: number): string {
  const embed = embeddableUrl(url);
  return embed ?? proxied(url, tabId);
}

/**
 * Detect YouTube "app" pages (homepage / search results) that should render as
 * our own native search UI instead of the un-proxyable YouTube SPA. Returns the
 * search query ('' for homepage) or null when it's not such a page.
 */
function youtubeAppQuery(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    if (host !== 'youtube.com' && host !== 'm.youtube.com') return null;
    if (u.pathname === '/results') return u.searchParams.get('search_query') ?? '';
    if (u.pathname === '/' || u.pathname === '') return '';
    return null;
  } catch {
    return null;
  }
}

interface YtVideo {
  id: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  published: string;
}

function YouTubePage({
  query,
  onOpen,
  onSearch,
}: {
  query: string;
  onOpen: (url: string) => void;
  onSearch: (url: string) => void;
}) {
  const [input, setInput] = useState(query);
  const [videos, setVideos] = useState<YtVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setInput(query);
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    fetch(`/__yt_search?q=${encodeURIComponent(query)}`)
      .then((r) => r.json())
      .then((d: { videos?: YtVideo[] }) => {
        if (cancelled) return;
        setVideos(d.videos ?? []);
        setFailed(!d.videos || d.videos.length === 0);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setFailed(true);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const q = input.trim();
    onSearch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`);
  }

  return (
    <div className="yt">
      <div className="yt-bar">
        <span className="yt-logo">
          <span className="yt-logo-mark">
            <svg width="30" height="21" viewBox="0 0 30 21">
              <rect width="30" height="21" rx="5" fill="#ff0000" />
              <path d="M12 5 L21 10.5 L12 16 Z" fill="#fff" />
            </svg>
          </span>
          <span className="yt-logo-text">YouTube</span>
        </span>
        <form className="yt-search" onSubmit={submit}>
          <input
            className="yt-search-input"
            placeholder="Search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button className="yt-search-btn" type="submit" title="Search">
            <svg width="20" height="20" viewBox="0 0 24 24">
              <circle cx="10" cy="10" r="7" fill="none" stroke="#333" strokeWidth="2" />
              <line x1="15" y1="15" x2="21" y2="21" stroke="#333" strokeWidth="2" />
            </svg>
          </button>
        </form>
      </div>
      <div className="yt-body">
        {loading && <div className="yt-status">Loading videos&hellip;</div>}
        {!loading && failed && (
          <div className="yt-status">
            No results. Try another search{query ? '' : ' to get started'}.
          </div>
        )}
        {!loading && !failed && (
          <div className="yt-grid">
            {videos.map((v) => (
              <div
                key={v.id}
                className="yt-card"
                onClick={() => onOpen(`https://www.youtube.com/watch?v=${v.id}`)}
                title={v.title}
              >
                <div className="yt-thumb">
                  <img
                    src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`}
                    alt=""
                    loading="lazy"
                  />
                  {v.duration && <span className="yt-dur">{v.duration}</span>}
                </div>
                <div className="yt-meta">
                  <div className="yt-title">{v.title}</div>
                  <div className="yt-sub">{v.channel}</div>
                  <div className="yt-sub">
                    {[v.views, v.published].filter(Boolean).join(' · ')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface Tab {
  id: number;
  history: string[];
  hIndex: number;
  title: string;
  status: 'home' | 'loading' | 'loaded' | 'error';
  /** bump to force iframe reload */
  gen: number;
}

let nextTabId = 1;

const SEARCH_URL = 'https://html.duckduckgo.com/html/?q=';

/** Decide whether typed text is a URL to visit or a query to search. */
function looksLikeUrl(t: string): boolean {
  if (/^https?:\/\//i.test(t)) return true;
  if (/\s/.test(t)) return false;
  if (t.startsWith('localhost')) return true;
  // has a dot with a plausible TLD and no spaces
  return /^[^\s/]+\.[a-z]{2,}(?:[:/?#]|$)/i.test(t);
}

function normalizeUrl(input: string): string {
  const t = input.trim();
  if (t === '' || t === HOME || t.startsWith('about:')) return HOME;
  if (/^https?:\/\//i.test(t)) return t;
  if (looksLikeUrl(t)) return `https://${t}`;
  return SEARCH_URL + encodeURIComponent(t);
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function HomePage({
  go,
  search,
}: {
  go: (url: string) => void;
  search: (q: string) => void;
}) {
  const [q, setQ] = useState('');
  const links = [
    {
      url: 'https://www.youtube.com',
      name: 'YouTube',
      desc: 'Watch and search videos - plays right in the browser.',
    },
    {
      url: 'https://www.wikipedia.org',
      name: 'Wikipedia',
      desc: 'The free encyclopedia that anyone can edit.',
    },
    {
      url: 'https://www.reddit.com',
      name: 'Reddit',
      desc: 'The front page of the internet.',
    },
    {
      url: 'https://news.ycombinator.com',
      name: 'Hacker News',
      desc: 'Tech and startup news, links and discussion.',
    },
    {
      url: 'https://en.wikipedia.org/wiki/Windows_7',
      name: 'Windows 7',
      desc: 'Read about the operating system you are pretending to use.',
    },
    {
      url: 'https://archive.org',
      name: 'Internet Archive',
      desc: 'A digital library of sites, books, audio and video.',
    },
  ];
  return (
    <div className="ie-home">
      <div className="ie-home-head">
        <span className="ie-home-logo">msn</span>
        <span className="ie-home-tag">your homepage, reimagined</span>
      </div>
      <div className="ie-home-hero">
        <h2>Welcome to the Internet</h2>
        <form
          className="ie-home-search"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) search(q.trim());
          }}
        >
          <input
            className="ie-home-search-input"
            placeholder="Search the web or type a URL"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button className="ie-home-search-btn" type="submit">
            Search
          </button>
        </form>
      </div>
      <div className="ie-home-grid">
        {links.map((l) => (
          <div key={l.url} className="ie-home-card" onClick={() => go(l.url)}>
            <div className="ie-home-card-name">{l.name}</div>
            <div className="ie-home-card-desc">{l.desc}</div>
            <div className="ie-home-card-url">{l.url}</div>
          </div>
        ))}
      </div>
      <div className="ie-home-foot">
        Pages are fetched through a local proxy so real sites can load inside the
        browser. Some login-gated or heavily scripted pages may still misbehave.
      </div>
    </div>
  );
}

function ErrorPage({ url, retry }: { url: string; retry: () => void }) {
  return (
    <div className="ie-error">
      <h2>Internet Explorer cannot display the webpage</h2>
      <div className="ie-error-sep" />
      <p className="ie-error-most">Most likely causes:</p>
      <ul>
        <li>{hostOf(url)} does not allow itself to be shown inside another page</li>
        <li>You are not connected to the Internet</li>
        <li>The website is encountering problems</li>
      </ul>
      <p className="ie-error-most">What you can try:</p>
      <ul>
        <li>
          <button className="ie-error-link" onClick={retry}>
            Diagnose Connection Problems
          </button>
        </li>
        <li>Return to the homepage and pick a friendlier website</li>
      </ul>
    </div>
  );
}

function IEApp({ windowId, fileArg }: AppProps) {
  const [tabs, setTabs] = useState<Tab[]>(() => [
    {
      id: nextTabId++,
      history: [fileArg ? normalizeUrl(fileArg) : HOME],
      hIndex: 0,
      title: fileArg ? hostOf(normalizeUrl(fileArg)) : 'MSN.com',
      status: fileArg ? 'loading' : 'home',
      gen: 0,
    },
  ]);
  const [activeId, setActiveId] = useState(tabs[0].id);
  const [address, setAddress] = useState('');
  const timers = useRef(new Map<number, number>());

  const active = tabs.find((t) => t.id === activeId) ?? tabs[0];
  const activeUrl = active.history[active.hIndex];

  useEffect(() => {
    setAddress(activeUrl === HOME ? '' : activeUrl);
  }, [activeUrl, activeId]);

  useEffect(() => {
    useWindows
      .getState()
      .setTitle(windowId, `${active.title} - Windows Internet Explorer`);
  }, [windowId, active.title]);

  useEffect(() => {
    const t = timers.current;
    return () => {
      for (const id of t.values()) window.clearTimeout(id);
    };
  }, []);

  // Messages posted by the proxy bootstrap script inside framed pages.
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      const d = e.data as
        | { __ie?: boolean; tab?: string; type?: string; url?: string; title?: string }
        | undefined;
      if (!d || d.__ie !== true) return;
      const tabId = Number(d.tab);
      if (d.type === 'navigate' && d.url) {
        navigateTab(tabId, d.url);
      } else if (d.type === 'loaded') {
        window.clearTimeout(timers.current.get(tabId));
        patchTab(tabId, (t) =>
          t.status === 'error'
            ? {}
            : {
                status: 'loaded',
                title: d.title?.trim() || hostOf(d.url ?? t.history[t.hIndex]),
              },
        );
      } else if (d.type === 'error') {
        window.clearTimeout(timers.current.get(tabId));
        patchTab(tabId, { status: 'error' });
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function patchTab(id: number, patch: Partial<Tab> | ((t: Tab) => Partial<Tab>)) {
    setTabs((ts) =>
      ts.map((t) =>
        t.id === id ? { ...t, ...(typeof patch === 'function' ? patch(t) : patch) } : t,
      ),
    );
  }

  function armTimeout(tabId: number) {
    window.clearTimeout(timers.current.get(tabId));
    timers.current.set(
      tabId,
      window.setTimeout(() => {
        setTabs((ts) =>
          ts.map((t) =>
            t.id === tabId && t.status === 'loading' ? { ...t, status: 'error' } : t,
          ),
        );
      }, LOAD_TIMEOUT),
    );
  }

  function statusFor(url: string): Tab['status'] {
    if (url === HOME) return 'home';
    if (youtubeAppQuery(url) !== null) return 'loaded';
    return 'loading';
  }

  function titleFor(url: string): string {
    if (url === HOME) return 'MSN.com';
    const yt = youtubeAppQuery(url);
    if (yt !== null) return yt ? `${yt} - YouTube` : 'YouTube';
    return hostOf(url);
  }

  /** Arm the load-timeout only for pages that actually load an iframe. */
  function maybeArm(tabId: number, url: string) {
    if (url !== HOME && youtubeAppQuery(url) === null) armTimeout(tabId);
  }

  function navigateTab(tabId: number, rawUrl: string, push = true) {
    const url = normalizeUrl(rawUrl);
    patchTab(tabId, (t) => {
      const history = push ? [...t.history.slice(0, t.hIndex + 1), url] : t.history;
      const hIndex = push ? history.length - 1 : t.hIndex;
      return {
        history,
        hIndex,
        status: statusFor(url),
        title: titleFor(url),
        gen: t.gen + 1,
      };
    });
    maybeArm(tabId, url);
  }

  function go() {
    navigateTab(activeId, address);
  }

  function back() {
    if (active.hIndex === 0) return;
    const url = active.history[active.hIndex - 1];
    patchTab(activeId, (t) => ({
      hIndex: t.hIndex - 1,
      status: statusFor(url),
      title: titleFor(url),
      gen: t.gen + 1,
    }));
    maybeArm(activeId, url);
  }

  function forward() {
    if (active.hIndex >= active.history.length - 1) return;
    const url = active.history[active.hIndex + 1];
    patchTab(activeId, (t) => ({
      hIndex: t.hIndex + 1,
      status: statusFor(url),
      title: titleFor(url),
      gen: t.gen + 1,
    }));
    maybeArm(activeId, url);
  }

  function refresh() {
    if (activeUrl === HOME) return;
    patchTab(activeId, (t) => ({ status: statusFor(activeUrl), gen: t.gen + 1 }));
    maybeArm(activeId, activeUrl);
  }

  function newTab() {
    const tab: Tab = {
      id: nextTabId++,
      history: [HOME],
      hIndex: 0,
      title: 'MSN.com',
      status: 'home',
      gen: 0,
    };
    setTabs((ts) => [...ts, tab]);
    setActiveId(tab.id);
  }

  function closeTab(id: number) {
    setTabs((ts) => {
      const next = ts.filter((t) => t.id !== id);
      if (next.length === 0) {
        useWindows.getState().close(windowId);
        return ts;
      }
      if (id === activeId) setActiveId(next[next.length - 1].id);
      return next;
    });
  }

  return (
    <div className="ie">
      <div className="ie-toolbar">
        <button className="ie-nav" disabled={active.hIndex === 0} title="Back" onClick={back}>
          <svg width="13" height="13" viewBox="0 0 14 14">
            <path d="M9 2.5 L4.5 7 L9 11.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <button
          className="ie-nav"
          disabled={active.hIndex >= active.history.length - 1}
          title="Forward"
          onClick={forward}
        >
          <svg width="13" height="13" viewBox="0 0 14 14">
            <path d="M5 2.5 L9.5 7 L5 11.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <input
          className="ie-address"
          placeholder="about:home"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') go();
          }}
        />
        <button className="ie-tool" title="Refresh" onClick={refresh}>
          <svg width="13" height="13" viewBox="0 0 14 14">
            <path d="M11.5 7 a4.5 4.5 0 1 1 -1.4 -3.2 M10 1 v3 h-3" fill="none" stroke="#2b7d3f" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <button className="ie-tool" title="Home" onClick={() => navigateTab(activeId, HOME)}>
          <svg width="13" height="13" viewBox="0 0 14 14">
            <path d="M2 7.5 L7 3 l5 4.5 M3.5 7 V12 h7 V7" fill="none" stroke="#3567a8" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      <div className="ie-tabs">
        {tabs.map((t) => (
          <div
            key={t.id}
            className={`ie-tab${t.id === activeId ? ' active' : ''}`}
            onClick={() => setActiveId(t.id)}
          >
            <span className="ie-tab-title">{t.title}</span>
            <button
              className="ie-tab-close"
              title="Close Tab"
              onClick={(e) => {
                e.stopPropagation();
                closeTab(t.id);
              }}
            >
              <svg width="7" height="7" viewBox="0 0 8 8">
                <path d="M1 1 L7 7 M7 1 L1 7" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
          </div>
        ))}
        <button className="ie-newtab" title="New Tab" onClick={newTab}>
          +
        </button>
      </div>
      <div className="ie-page">
        {tabs.map((t) => {
          const url = t.history[t.hIndex];
          const visible = t.id === activeId;
          return (
            <div key={t.id} className="ie-page-tab" style={{ display: visible ? 'flex' : 'none' }}>
              {t.status === 'home' && (
                <HomePage
                  go={(u) => navigateTab(t.id, u)}
                  search={(query) => navigateTab(t.id, query)}
                />
              )}
              {t.status === 'error' && (
                <ErrorPage url={url} retry={() => navigateTab(t.id, url, false)} />
              )}
              {(t.status === 'loading' || t.status === 'loaded') &&
                youtubeAppQuery(url) !== null && (
                  <YouTubePage
                    key={url}
                    query={youtubeAppQuery(url) as string}
                    onOpen={(u) => navigateTab(t.id, u)}
                    onSearch={(u) => navigateTab(t.id, u)}
                  />
                )}
              {(t.status === 'loading' || t.status === 'loaded') &&
                youtubeAppQuery(url) === null && (
                <>
                  {t.status === 'loading' && (
                    <div className="ie-loading">
                      <span className="spinner ie-spin" /> Waiting for {hostOf(url)}...
                    </div>
                  )}
                  <iframe
                    key={t.gen}
                    className="ie-frame"
                    src={frameSrc(url, t.id)}
                    title={t.title}
                    // Direct embeds (e.g. YouTube) live on their own cross-origin
                    // domain, so allow-same-origin is safe and required for their
                    // player to run. Proxied pages are served from OUR origin, so
                    // they must NOT get allow-same-origin or they could read the
                    // virtual filesystem in localStorage.
                    sandbox={
                      embeddableUrl(url)
                        ? 'allow-scripts allow-same-origin allow-forms allow-popups allow-presentation allow-popups-to-escape-sandbox'
                        : 'allow-scripts allow-forms allow-popups allow-presentation'
                    }
                    referrerPolicy="no-referrer-when-downgrade"
                    allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write"
                    allowFullScreen
                    onLoad={() => {
                      window.clearTimeout(timers.current.get(t.id));
                      patchTab(t.id, (cur) =>
                        cur.status === 'loading' ? { status: 'loaded' } : {},
                      );
                    }}
                  />
                </>
              )}
            </div>
          );
        })}
      </div>
      <div className="ie-status">
        <span>
          {active.status === 'loading'
            ? `Opening ${hostOf(activeUrl)}...`
            : active.status === 'error'
              ? 'Done, with errors on page.'
              : 'Done'}
        </span>
        <span className="ie-zone">Internet | Protected Mode: On</span>
      </div>
    </div>
  );
}

registerApp({
  id: 'ie',
  name: 'Internet Explorer',
  icon: rasterIcon(appIconPng),
  component: IEApp,
  defaultSize: { w: 900, h: 620 },
  minSize: { w: 480, h: 320 },
  multiInstance: true,
  accent: 'rgba(120, 195, 250, 0.8)',
});
