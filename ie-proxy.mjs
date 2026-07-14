// Dev/preview-server proxy that lets the in-app Internet Explorer load real
// websites. Browsers refuse to render most big sites inside an <iframe> because
// of their X-Frame-Options / Content-Security-Policy headers. This middleware
// fetches the page server-side (where those headers don't apply), strips the
// framing restrictions, and serves it back from our own origin so the iframe
// will display it. Injected script makes in-frame links/searches navigate
// through the proxy too, and reports the page title + URL back to the app.

import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 6.1; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/120.0 Safari/537.36';

const HOP_HEADERS = new Set([
  'content-security-policy',
  'content-security-policy-report-only',
  'x-frame-options',
  'content-encoding',
  'content-length',
  'transfer-encoding',
  'connection',
  'strict-transport-security',
  'set-cookie',
]);

function clientBootstrap(tab) {
  // Runs inside the proxied page. Intercepts navigation so it flows back
  // through the proxy, and tells the parent app about load/title changes.
  return `(function(){
  var TAB=${JSON.stringify(String(tab))};
  function post(m){ m.__ie=true; m.tab=TAB; try{ parent.postMessage(m,'*'); }catch(e){} }
  function abs(u){ try{ return new URL(u, document.baseURI).href; }catch(e){ return null; } }
  document.addEventListener('click', function(e){
    var n=e.target;
    while(n && n.tagName!=='A') n=n.parentElement;
    if(!n) return;
    var href=n.getAttribute('href');
    if(!href||href.charAt(0)==='#'||/^(javascript|mailto|tel|data):/i.test(href)) return;
    var a=abs(href); if(!a) return;
    e.preventDefault(); e.stopPropagation();
    post({type:'navigate', url:a});
  }, true);
  document.addEventListener('submit', function(e){
    var f=e.target; if(!f||f.tagName!=='FORM') return;
    if((f.method||'get').toLowerCase()!=='get') return;
    e.preventDefault(); e.stopPropagation();
    var action=abs(f.getAttribute('action')||'')||document.baseURI;
    var qs=''; try{ qs=new URLSearchParams(new FormData(f)).toString(); }catch(_){}
    var sep=action.indexOf('?')>=0?'&':'?';
    post({type:'navigate', url:action+(qs?sep+qs:'')});
  }, true);
  function announce(){ post({type:'loaded', url:document.baseURI, title:document.title||''}); }
  if(document.readyState==='complete') announce();
  else window.addEventListener('load', announce);
})();`;
}

function errorDoc(tab, host, detail) {
  return `<!doctype html><html><head><meta charset="utf-8"></head><body>
<script>parent.postMessage({__ie:true,tab:${JSON.stringify(String(tab))},type:'error',host:${JSON.stringify(host)},detail:${JSON.stringify(detail || '')}},'*');</script>
</body></html>`;
}

function rewriteHtml(html, finalUrl, tab) {
  // Drop meta-CSP and any existing <base>, then inject our base + bootstrap.
  let out = html
    .replace(/<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]*>/gi, '')
    .replace(/<base[^>]*>/gi, '');
  const inject =
    `<base href="${finalUrl.replace(/"/g, '&quot;')}">` +
    `<script>${clientBootstrap(tab)}</script>`;
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head[^>]*>/i, (m) => m + inject);
  } else if (/<html[^>]*>/i.test(out)) {
    out = out.replace(/<html[^>]*>/i, (m) => m + '<head>' + inject + '</head>');
  } else {
    out = inject + out;
  }
  return out;
}

async function handleProxy(req, res) {
  const reqUrl = new URL(req.url, 'http://localhost');
  const target = reqUrl.searchParams.get('url');
  const tab = reqUrl.searchParams.get('tab') || '0';

  let parsed;
  try {
    parsed = new URL(target);
    if (!/^https?:$/.test(parsed.protocol)) throw new Error('bad protocol');
  } catch {
    res.statusCode = 400;
    res.end('Bad proxy target');
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const upstream = await fetch(parsed.href, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,' +
          'image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timer);

    const finalUrl = upstream.url || parsed.href;
    const ctype = upstream.headers.get('content-type') || 'application/octet-stream';

    // Copy through the safe headers only.
    for (const [k, v] of upstream.headers) {
      if (!HOP_HEADERS.has(k.toLowerCase())) res.setHeader(k, v);
    }
    res.setHeader('Access-Control-Allow-Origin', '*');

    if (/text\/html/i.test(ctype)) {
      const html = await upstream.text();
      const body = rewriteHtml(html, finalUrl, tab);
      res.statusCode = 200;
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(body);
    } else {
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.statusCode = upstream.status;
      res.setHeader('content-type', ctype);
      res.end(buf);
    }
  } catch (err) {
    clearTimeout(timer);
    res.statusCode = 200;
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(errorDoc(tab, parsed.hostname, String(err && err.message)));
  }
}

function extractYtInitialData(html) {
  const marker = html.indexOf('ytInitialData');
  if (marker < 0) return null;
  const start = html.indexOf('{', marker);
  if (start < 0) return null;
  let depth = 0;
  for (let j = start; j < html.length; j++) {
    const c = html[j];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, j + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function collectVideos(data, limit) {
  const out = [];
  const seen = new Set();
  (function walk(o) {
    if (!o || typeof o !== 'object' || out.length >= limit) return;
    if (o.videoRenderer && o.videoRenderer.videoId) {
      const v = o.videoRenderer;
      if (!seen.has(v.videoId)) {
        seen.add(v.videoId);
        out.push({
          id: v.videoId,
          title: v.title?.runs?.[0]?.text ?? '',
          channel: v.ownerText?.runs?.[0]?.text ?? v.longBylineText?.runs?.[0]?.text ?? '',
          duration: v.lengthText?.simpleText ?? '',
          views: v.viewCountText?.simpleText ?? v.shortViewCountText?.simpleText ?? '',
          published: v.publishedTimeText?.simpleText ?? '',
        });
      }
    }
    if (Array.isArray(o)) {
      for (const item of o) walk(item);
    } else {
      for (const k in o) walk(o[k]);
    }
  })(data);
  return out;
}

async function handleYtSearch(req, res) {
  const reqUrl = new URL(req.url, 'http://localhost');
  const q = reqUrl.searchParams.get('q') || '';
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const endpoint = q.trim()
      ? `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=en&gl=US`
      : 'https://www.youtube.com/feed/trending?hl=en&gl=US';
    const upstream = await fetch(endpoint, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: 'CONSENT=YES+1; SOCS=CAI',
      },
    });
    clearTimeout(timer);
    const html = await upstream.text();
    const data = extractYtInitialData(html);
    const videos = data ? collectVideos(data, 30) : [];
    res.statusCode = 200;
    res.end(JSON.stringify({ videos }));
  } catch (err) {
    clearTimeout(timer);
    res.statusCode = 200;
    res.end(JSON.stringify({ videos: [], error: String(err && err.message) }));
  }
}

/* -------------------------------------------------------------------------
   Code runner: compiles/runs code with the machine's real local toolchain
   (gcc, g++, python3, node, java) via a localhost-only dev-server endpoint.
   The browser cannot execute binaries, but this Node process can.
   ------------------------------------------------------------------------- */

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 4_000_000) {
        reject(new Error('body too large'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function runCmd(cmd, args, { cwd, input = '', timeout = 10000, cap = 262144 } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(cmd, args, { cwd });
    } catch (e) {
      resolve({ stdout: '', stderr: String(e && e.message), code: 127, timedOut: false });
      return;
    }
    let out = '';
    let err = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeout);
    child.stdout.on('data', (d) => {
      if (out.length < cap) out += d;
    });
    child.stderr.on('data', (d) => {
      if (err.length < cap) err += d;
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ stdout: out, stderr: (err ? err + '\n' : '') + e.message, code: 127, timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ stdout: out, stderr: err, code, timedOut });
    });
    if (input) child.stdin.write(input);
    child.stdin.end();
  });
}

async function runInterpreted(dir, file, code, cmd, args, stdin) {
  await writeFile(join(dir, file), code);
  const r = await runCmd(cmd, [...args, file], { cwd: dir, input: stdin });
  if (r.code === 127)
    return { ok: false, stage: 'run', stdout: '', stderr: `${cmd}: command not found on this machine.`, exitCode: 127 };
  return { ok: r.code === 0 && !r.timedOut, stage: 'run', stdout: r.stdout, stderr: r.stderr, exitCode: r.code, timedOut: r.timedOut };
}

async function runCompiled(dir, srcFile, code, compiler, compileArgs, stdin) {
  await writeFile(join(dir, srcFile), code);
  const c = await runCmd(compiler, compileArgs, { cwd: dir, timeout: 25000 });
  if (c.code === 127)
    return { ok: false, stage: 'compile', stdout: '', stderr: `${compiler}: compiler not found on this machine.`, exitCode: 127 };
  if (c.code !== 0 || c.timedOut)
    return {
      ok: false,
      stage: 'compile',
      stdout: c.stdout,
      stderr: c.timedOut ? 'Compilation timed out.' : c.stderr,
      exitCode: c.code || 1,
    };
  const r = await runCmd(join(dir, 'prog'), [], { cwd: dir, input: stdin });
  return { ok: r.code === 0 && !r.timedOut, stage: 'run', stdout: r.stdout, stderr: r.stderr, exitCode: r.code, timedOut: r.timedOut };
}

const RUNNERS = {
  c: (d, code, i) => runCompiled(d, 'main.c', code, 'gcc', ['main.c', '-O2', '-o', 'prog', '-lm'], i),
  cpp: (d, code, i) => runCompiled(d, 'main.cpp', code, 'g++', ['-std=c++17', '-O2', 'main.cpp', '-o', 'prog'], i),
  py: (d, code, i) => runInterpreted(d, 'main.py', code, 'python3', [], i),
  js: (d, code, i) => runInterpreted(d, 'main.js', code, 'node', [], i),
  java: async (d, code, i) => {
    const m = code.match(/public\s+class\s+([A-Za-z_$][\w$]*)/);
    const cls = m ? m[1] : 'Main';
    await writeFile(join(d, cls + '.java'), code);
    const c = await runCmd('javac', [cls + '.java'], { cwd: d, timeout: 30000 });
    if (c.code === 127) return { ok: false, stage: 'compile', stdout: '', stderr: 'javac not found on this machine.', exitCode: 127 };
    if (c.code !== 0 || c.timedOut)
      return { ok: false, stage: 'compile', stdout: c.stdout, stderr: c.timedOut ? 'Compilation timed out.' : c.stderr, exitCode: c.code || 1 };
    const r = await runCmd('java', [cls], { cwd: d, input: i, timeout: 15000 });
    return { ok: r.code === 0 && !r.timedOut, stage: 'run', stdout: r.stdout, stderr: r.stderr, exitCode: r.code, timedOut: r.timedOut };
  },
};

const EXT_LANG = {
  c: 'c', h: 'c',
  cpp: 'cpp', cc: 'cpp', cxx: 'cpp', 'c++': 'cpp', hpp: 'cpp', hxx: 'cpp',
  py: 'py',
  js: 'js', mjs: 'js', cjs: 'js',
  java: 'java',
};

async function handleRun(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end('{"ok":false,"stderr":"POST only"}');
    return;
  }
  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    res.statusCode = 400;
    res.end('{"ok":false,"stderr":"bad request"}');
    return;
  }
  const ext = String(body.ext || '').toLowerCase();
  const lang = EXT_LANG[ext];
  const runner = lang && RUNNERS[lang];
  if (!runner) {
    res.end(
      JSON.stringify({
        ok: false,
        stage: 'run',
        stderr: `Can't run .${ext} files. Supported: C, C++, Python, JavaScript, Java.`,
        exitCode: 1,
      }),
    );
    return;
  }
  const started = Date.now();
  let dir;
  try {
    dir = await mkdtemp(join(tmpdir(), 'w7run-'));
    const result = await runner(dir, String(body.code || ''), String(body.stdin || ''));
    result.durationMs = Date.now() - started;
    result.lang = lang;
    res.end(JSON.stringify(result));
  } catch (e) {
    res.end(JSON.stringify({ ok: false, stage: 'run', stderr: String(e && e.message), exitCode: 1 }));
  } finally {
    if (dir) rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Vite plugin: serves the IE proxy + YouTube search in dev and preview. */
export function ieProxy() {
  const mw = (server) => {
    server.middlewares.use('/__ie_proxy', (req, res) => {
      handleProxy(req, res).catch(() => {
        res.statusCode = 500;
        res.end('proxy error');
      });
    });
    server.middlewares.use('/__yt_search', (req, res) => {
      handleYtSearch(req, res).catch(() => {
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json');
        res.end('{"videos":[]}');
      });
    });
    server.middlewares.use('/__run', (req, res) => {
      handleRun(req, res).catch(() => {
        res.statusCode = 500;
        res.setHeader('content-type', 'application/json');
        res.end('{"ok":false,"stderr":"runner error"}');
      });
    });
  };
  return {
    name: 'ie-proxy',
    configureServer: mw,
    configurePreviewServer: mw,
  };
}
