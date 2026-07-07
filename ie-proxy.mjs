// Dev/preview-server proxy that lets the in-app Internet Explorer load real
// websites. Browsers refuse to render most big sites inside an <iframe> because
// of their X-Frame-Options / Content-Security-Policy headers. This middleware
// fetches the page server-side (where those headers don't apply), strips the
// framing restrictions, and serves it back from our own origin so the iframe
// will display it. Injected script makes in-frame links/searches navigate
// through the proxy too, and reports the page title + URL back to the app.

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
  };
  return {
    name: 'ie-proxy',
    configureServer: mw,
    configurePreviewServer: mw,
  };
}
