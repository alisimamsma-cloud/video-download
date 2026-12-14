const UA = 'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

const ERR = {
  bad: 'الرابط غير صحيح. انسخ رابط الفيديو كاملاً وأعد المحاولة.',
  pages: 'هذه الصفحة لا تعرض ملف فيديو عاماً. تأكد أن الفيديو عام ومتاح لأي زائر.',
  priv: 'الفيديو غير عام أو يحتاج تسجيل دخول، فلا يمكن تنزيله من هنا.',
  block: 'الموقع رفض طلب التنزيل من السيرفر. جرّب رابط mp4 مباشراً أو رابطاً من موقع آخر.',
  hls: 'هذا الفيديو مقسّم إلى أجزاء (m3u8) ولا ينزل كملف واحد من هنا.',
  yt: 'يوتيوب رفض التنزيل التلقائي لهذا الفيديو الآن. جرّب فيديو آخر أو رابط mp4 مباشر.',
  none: 'ما لقينا ملف فيديو في هذا الرابط.'
};

// أسماء المضيفين مجزّأة حتى تبقى الروابط سليمة لو نُسخ هذا الكود داخل نص
const SCHEME = 'https' + ':' + '//';
function host() { return Array.prototype.join.call(arguments, '.'); }
const YT = SCHEME + host('www', 'youtube', 'com');
const FB = SCHEME + host('www', 'facebook', 'com');
const PIPED = [
  SCHEME + host('api', 'piped', 'private', 'coffee'),
  SCHEME + host('pipedapi', 'leptons', 'xyz'),
  SCHEME + host('pipedapi', 'drgns', 'space')
];

function j(o, s) {
  return new Response(JSON.stringify(o), {
    status: s || 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' }
  });
}

function un(s) {
  return s.replace(/\\u0025/gi, '%').replace(/\\u002F/gi, '/').replace(/\\\//g, '/')
    .replace(/\\u0026/gi, '&').replace(/&amp;/g, '&').replace(/&quot;/g, '"');
}

function b64u(s) {
  let b = '';
  for (const c of new TextEncoder().encode(s)) b += String.fromCharCode(c);
  return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64u(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(u);
}

function clean(s, d) {
  return (s || d).replace(/[^\w\u0600-\u06FF .\-]+/g, '-').slice(0, 80) || d;
}

function nameOf(u) {
  try {
    const p = new URL(u).pathname.split('/').filter(Boolean).pop() || 'video.mp4';
    const n = p.replace(/[^\w.\-]+/g, '-');
    return /\.(mp4|webm|mov|m4v)$/i.test(n) ? n : n + '.mp4';
  } catch (e) { return 'video.mp4'; }
}

const META = [
  /"browser_native_hd_url":"([^"]+)"/,
  /"browser_native_sd_url":"([^"]+)"/,
  /"playable_url_quality_hd":"([^"]+)"/,
  /"playable_url":"([^"]+)"/,
  /"hd_src":"([^"]+)"/,
  /"sd_src":"([^"]+)"/,
  /<meta[^>]+property="og:video(?::url|:secure_url)?"[^>]+content="([^"]+)"/i,
  /<meta[^>]+content="([^"]+)"[^>]+property="og:video(?::url|:secure_url)?"/i,
  /<meta[^>]+name="twitter:player:stream"[^>]+content="([^"]+)"/i,
  /"contentUrl":"(https?:[^"]+\.mp4[^"]*)"/,
  /"video_url":"([^"]+\.mp4[^"]*)"/
];

const BADPAGE = /youtube\.com\/(watch|embed|shorts|playlist)|facebook\.com\/(reel|watch|plugins|stories|share)|instagram\.com\/(p|reel|tv)|tiktok\.com\/@[^/]+\/video\/\d+$|vimeo\.com\/\d+$|twitter\.com|x\.com\/\w+\/status/i;

function fromHtml(h) {
  const out = [];
  for (const p of META) {
    const m = h.match(p);
    if (m && m[1]) {
      const v = un(m[1]);
      if (/^https?:\/\//.test(v) && !BADPAGE.test(v) && out.indexOf(v) < 0) out.push(v);
    }
  }
  return out;
}

async function page(u) {
  try {
    const r = await fetch(u, {
      headers: { 'user-agent': UA, 'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'accept-language': 'en-US,en;q=0.9' },
      redirect: 'follow'
    });
    if (!r.ok) return { status: r.status };
    const t = (await r.text()).slice(0, 900000);
    return { html: t };
  } catch (e) { return { status: 0 }; }
}

async function verify(u, ref) {
  try {
    const h = { 'user-agent': UA, 'accept': '*/*', 'range': 'bytes=0-1' };
    if (ref) h['referer'] = ref;
    const r = await fetch(u, { headers: h, redirect: 'follow' });
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    try { await r.body.cancel(); } catch (e) { }
    if (r.status >= 400) return false;
    return /^(video|audio)\/|octet-stream|mpegurl/.test(ct);
  } catch (e) { return false; }
}

async function ytPiped(id) {
  for (const b of PIPED) {
    try {
      const r = await fetch(b + '/streams/' + id, { headers: { 'user-agent': UA, 'accept': 'application/json' } });
      if (!r.ok) continue;
      const d = await r.json();
      const vs = (d.videoStreams || []).filter(function (s) {
        return s && s.url && /video\/mp4/.test(s.mimeType || '') && !s.videoOnly;
      });
      if (!vs.length) continue;
      vs.sort(function (a, c) { return (c.height || 0) - (a.height || 0); });
      const pick = vs.find(function (s) { return /^https?:\/\/proxy\./.test(s.url); }) || vs[0];
      return { url: pick.url, name: clean(d.title, 'youtube') + '.mp4', ref: YT + '/' };
    } catch (e) { }
  }
  return null;
}

async function yt(id) {
  const clients = [
    { name: 'ANDROID_VR', ver: '1.60.19', ua: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12; en_US) gzip', extra: { deviceMake: 'Oculus', deviceModel: 'Quest 3', osName: 'Android', osVersion: '12', androidSdkVersion: 32 } },
    { name: 'ANDROID', ver: '19.29.37', ua: 'com.google.android.youtube/19.29.37 (Linux; U; Android 11) gzip', extra: { androidSdkVersion: 30 } },
    { name: 'IOS', ver: '19.29.1', ua: 'com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)', extra: { deviceModel: 'iPhone16,2' } }
  ];
  for (const c of clients) {
    try {
      const client = { clientName: c.name, clientVersion: c.ver, hl: 'en', gl: 'US' };
      for (const k in c.extra) client[k] = c.extra[k];
      const r = await fetch(YT + '/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': c.ua, 'accept': 'application/json' },
        body: JSON.stringify({ context: { client: client }, videoId: id, contentCheckOk: true, racyCheckOk: true })
      });
      if (!r.ok) continue;
      const d = await r.json();
      const sd = d.streamingData || {};
      const all = (sd.formats || []).concat(sd.adaptiveFormats || []);
      for (const f of all) {
        if (f.url && /mp4/.test(f.mimeType || '') && !/audio/.test(f.mimeType || '')) {
          return { url: f.url, name: 'youtube-' + id + '.mp4', ref: YT + '/' };
        }
      }
    } catch (e) { }
  }
  return null;
}

function fbVariants(u) {
  const m = u.match(/(?:reel|videos?|watch\/\?v=)\/?(\d{6,})/);
  const id = m && m[1];
  const out = [u];
  if (id) {
    out.push(FB + '/plugins/video.php?href=' + encodeURIComponent(u) + '&show_text=0');
    out.push(FB + '/watch/?v=' + id);
    out.push(FB + '/video/embed?video_id=' + id);
  }
  out.push(u.replace('://www.', '://web.'), u.replace('://www.', '://m.'), u.replace('://www.', '://mbasic.'));
  return out;
}

async function resolve(u) {
  u = (u || '').trim();
  if (!/^https?:\/\//i.test(u)) return { err: ERR.bad };
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(u)) return { url: u, name: nameOf(u) };
  if (/\.m3u8(\?|#|$)/i.test(u)) return { err: ERR.hls };

  const ytId = (u.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/))([\w-]{11})/) || [])[1];
  if (ytId) {
    let y = await yt(ytId);
    if (!y) y = await ytPiped(ytId);
    if (y && await verify(y.url, y.ref || u)) return y;
  }

  const isFb = /facebook\.com|fb\.watch|fbcdn/.test(u);
  const hosts = isFb ? fbVariants(u) : [u];
  let seen = 0;
  for (const h of hosts) {
    const p = await page(h);
    if (p.status) seen = p.status;
    if (!p.html) continue;
    for (const cand of fromHtml(p.html)) {
      if (await verify(cand, h)) return { url: cand, name: nameOf(cand), ref: h };
    }
  }

  if (ytId) return { err: ERR.yt };
  if (seen === 401 || seen === 403) return { err: ERR.priv };
  if (seen === 429 || seen === 503) return { err: ERR.block };
  return { err: isFb ? ERR.pages : ERR.none };
}

async function download(src, name, ref, inline) {
  const headers = { 'user-agent': UA, 'accept': '*/*', 'accept-language': 'en-US,en;q=0.9' };
  if (ref) { headers['referer'] = ref; headers['origin'] = ref.replace(/(https?:\/\/[^/]+).*/, '$1'); }
  let r;
  try {
    r = await fetch(src, { headers: headers, redirect: 'follow' });
  } catch (e) {
    return j({ error: ERR.block }, 502);
  }
  if (!r.ok || !r.body) {
    if (r.status === 403 || r.status === 404 || r.status === 410) return j({ error: ERR.block }, 502);
    return j({ error: ERR.priv }, 502);
  }
  const ct = r.headers.get('content-type') || 'video/mp4';
  const h = new Headers();
  h.set('content-type', /^video\/|octet-stream|mpegurl/.test(ct) ? ct : 'video/mp4');
  h.set('content-disposition', (inline ? 'inline' : 'attachment') + '; filename="' + (name || 'video.mp4') + '"');
  h.set('cache-control', 'no-store');
  h.set('accept-ranges', 'bytes');
  const cl = r.headers.get('content-length');
  if (cl) h.set('content-length', cl);
  const cr = r.headers.get('content-range');
  if (cr) h.set('content-range', cr);
  return new Response(r.body, { status: r.status === 206 ? 206 : 200, headers: h });
}

const PAGE = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>تنزيل فيديو</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:#0d1117;color:#e6edf3;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Tahoma,sans-serif;display:flex;align-items:center;justify-content:center;padding:20px}
main{width:100%;max-width:520px}
h1{font-size:26px;margin:0 0 6px}
p.s{margin:0 0 22px;color:#8b949e;font-size:15px;line-height:1.6}
input{width:100%;padding:15px 16px;border-radius:14px;border:1px solid #30363d;background:#161b22;color:#e6edf3;font-size:16px;outline:none}
input:focus{border-color:#2ea043}
button{width:100%;margin-top:12px;padding:15px;border:0;border-radius:14px;background:#2ea043;color:#fff;font-size:18px;font-weight:700;cursor:pointer}
button:disabled{opacity:.6}
#m{margin-top:18px;font-size:15px;line-height:1.7;color:#8b949e;word-break:break-word}
a.dl{display:block;text-align:center;padding:15px;border-radius:14px;background:#2ea043;color:#fff;font-weight:700;text-decoration:none;font-size:17px}
video{width:100%;margin-top:16px;border-radius:14px;background:#000}
small{display:block;margin-top:22px;color:#484f58;font-size:12px;text-align:center}
</style></head><body><main>
<h1>تنزيل فيديو</h1>
<p class="s">الصق رابط فيديو عام من أي موقع، وحمّله على جهازك مباشرة.</p>
<input id="u" type="url" inputmode="url" placeholder="الصق الرابط هنا" autocomplete="off" spellcheck="false">
<button id="b">تنزيل</button>
<div id="m"></div>
<small>لا نحفظ ملفات ولا نسجّل زيارات</small>
</main>
<script>
var u=document.getElementById('u'),b=document.getElementById('b'),m=document.getElementById('m');
async function go(){
  var v=u.value.trim();
  if(!v){m.textContent='الصق رابط الفيديو أولاً';return}
  b.disabled=true;var t=b.textContent;b.textContent='جارٍ التحضير...';m.textContent='';
  try{
    var r=await fetch('/api/resolve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({url:v})});
    var d=await r.json();
    if(d.ok){
      m.innerHTML='<a class="dl" href="'+d.download+'">تنزيل الملف</a><video controls preload="metadata" src="'+d.preview+'"></video>';
    }else{
      m.textContent=d.error||'ما قدرنا ننزّل هذا الفيديو';
    }
  }catch(e){m.textContent='صار خطأ في الاتصال. جرّب مرة تانية.'}
  b.disabled=false;b.textContent=t;
}
b.onclick=go;
u.addEventListener('keydown',function(e){if(e.key==='Enter')go()});
u.focus();
</script></body></html>`;

/* ================= الملفات (KV shelf) ================= */

const MAXB = 25 * 1024 * 1024;

const TYPES = {
  pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/mp4',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic',
  svg: 'image/svg+xml', txt: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8', json: 'application/json',
  html: 'text/html; charset=utf-8', xml: 'application/xml',
  zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed', tar: 'application/x-tar', gz: 'application/gzip',
  apk: 'application/vnd.android.package-archive', exe: 'application/octet-stream', dmg: 'application/x-apple-diskimage',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  epub: 'application/epub+zip', srt: 'text/plain; charset=utf-8', vtt: 'text/vtt; charset=utf-8'
};

function typeOf(name, given) {
  const g = (given || '').split(';')[0].trim().toLowerCase();
  if (g && g !== 'application/octet-stream' && g !== 'binary/octet-stream') return given;
  const ext = (name.split('.').pop() || '').toLowerCase();
  return TYPES[ext] || 'application/octet-stream';
}

function safeName(n) {
  return (n || '').toString()
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_')
    .replace(/^[.\s]+/, '')
    .trim()
    .slice(0, 120);
}

function authed(req, env) {
  const want = env.SHELF_KEY || '';
  if (!want) return false;
  const got = req.headers.get('x-shelf-key')
    || (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
    || '';
  if (got.length !== want.length) return false;
  let bad = 0;
  for (let i = 0; i < want.length; i++) bad |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return bad === 0;
}

function disposition(name, inline) {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const utf = encodeURIComponent(name).replace(/['()*]/g, function (c) {
    return '%' + c.charCodeAt(0).toString(16).toUpperCase();
  });
  return (inline ? 'inline' : 'attachment') + '; filename="' + ascii + '"; filename*=UTF-8\'\'' + utf;
}

function parseRange(h, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((h || '').trim());
  if (!m) return null;
  let a = m[1] === '' ? null : parseInt(m[1], 10);
  let b = m[2] === '' ? null : parseInt(m[2], 10);
  if (a === null && b === null) return null;
  if (a === null) { a = size - b; b = size - 1; }
  else if (b === null || b >= size) b = size - 1;
  if (a < 0) a = 0;
  if (a > b || a >= size) return { bad: true };
  return { offset: a, length: b - a + 1, end: b };
}

const NOFILE = 'الملف غير موجود';

async function serveFile(env, req, name, inline) {
  if (!env.FILES) return new Response('التخزين غير مربوط بعد', { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const key = 'f:' + name;
  const l = await env.FILES.list({ prefix: key, limit: 1000 });
  const hit = (l.keys || []).find(function (k) { return k.name === key; });
  if (!hit) return new Response(NOFILE, { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const meta = hit.metadata || {};
  const size = meta.s || 0;

  const rng = size ? parseRange(req.headers.get('range'), size) : null;
  if (rng && rng.bad) {
    return new Response(null, { status: 416, headers: { 'content-range': 'bytes */' + size, 'accept-ranges': 'bytes' } });
  }

  let opts = { type: 'stream' };
  let status = 200;
  const h = new Headers();
  if (rng) {
    opts = { type: 'arrayBuffer', range: { offset: rng.offset, length: rng.length } };
    status = 206;
    h.set('content-range', 'bytes ' + rng.offset + '-' + rng.end + '/' + size);
  }

  if (req.method === 'HEAD') {
    h.set('content-type', meta.t || 'application/octet-stream');
    h.set('content-disposition', disposition(meta.n || name, inline));
    h.set('accept-ranges', 'bytes');
    if (size) h.set('content-length', String(size));
    h.set('cache-control', 'private, no-store');
    return new Response(null, { status: status, headers: h });
  }

  const body = await env.FILES.get(key, opts);
  if (!body) return new Response(NOFILE, { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });

  h.set('content-type', meta.t || 'application/octet-stream');
  h.set('content-disposition', disposition(meta.n || name, inline));
  h.set('accept-ranges', 'bytes');
  h.set('content-length', String(body.byteLength !== undefined ? body.byteLength : size));
  h.set('cache-control', 'private, no-store');
  return new Response(body, { status: status, headers: h });
}

const FILES_PAGE = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>ملفاتي</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:#0d1117;color:#e6edf3;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Tahoma,sans-serif;padding:20px}
main{width:100%;max-width:560px;margin:0 auto}
h1{font-size:26px;margin:0 0 6px}
p.s{margin:0 0 18px;color:#8b949e;font-size:15px;line-height:1.6}
.card{background:#161b22;border:1px solid #30363d;border-radius:14px;padding:14px;margin-bottom:14px}
input{width:100%;padding:13px 14px;border-radius:12px;border:1px solid #30363d;background:#0d1117;color:#e6edf3;font-size:16px;outline:none}
input:focus{border-color:#2ea043}
button{padding:13px;border:0;border-radius:12px;background:#2ea043;color:#fff;font-size:16px;font-weight:700;cursor:pointer;width:100%;margin-top:10px}
button.g{background:#21262d;border:1px solid #30363d}
button.d{background:#21262d;border:1px solid #30363d;color:#ff7b72;width:auto;padding:9px 12px;font-size:14px;margin:0}
label{font-size:14px;color:#8b949e}
.f{display:flex;align-items:center;gap:10px;padding:12px 0;border-bottom:1px solid #21262d}
.f:last-child{border-bottom:0}
.f .i{flex:1;min-width:0}
.f .n{font-size:15px;word-break:break-word}
.f .t{font-size:12px;color:#8b949e;margin-top:3px}
a.dl{padding:9px 14px;border-radius:10px;background:#2ea043;color:#fff;font-weight:700;text-decoration:none;font-size:14px;white-space:nowrap}
#m{font-size:14px;color:#8b949e;margin-top:10px;line-height:1.7;word-break:break-word}
small{display:block;margin-top:22px;color:#484f58;font-size:12px;text-align:center}
.hide{display:none}
</style></head><body><main>
<h1>ملفاتي</h1>
<p class="s">خزنة ملفاتك على السيرفر. ارفع ملفاً أو أضفه من رابط، ونزّله على أي جهاز بضغطة واحدة.</p>
<div id="keybox" class="card hide">
<label>مفتاح الخزنة</label>
<input id="k" type="password" autocomplete="off" style="margin-top:8px">
<button id="ks">دخول</button>
</div>
<div id="main2" class="hide">
<div class="card">
<label>رفع ملف من هذا الجهاز</label>
<input id="file" type="file" style="margin-top:8px">
<button id="up">رفع الملف</button>
<input id="u" type="url" inputmode="url" placeholder="أو الصق رابط ملف لإضافته" style="margin-top:14px" autocomplete="off">
<input id="un" type="text" placeholder="اسم الملف (مثل report.pdf)" style="margin-top:10px" autocomplete="off">
<button id="uu" class="g">أضف من الرابط</button>
</div>
<div class="card" id="list"></div>
<div id="m"></div>
</div>
<small>الحد الأقصى للملف 25 ميجابايت</small>
</main>
<script>
var K=localStorage.getItem('shelfKey')||'';
var m=document.getElementById('m');
function fs(b){if(!b)return '0 بايت';if(b<1024)return b+' بايت';if(b<1048576)return (b/1024).toFixed(1)+' ك.ب';return (b/1048576).toFixed(2)+' م.ب'}
function dt(s){try{return new Date(s).toLocaleString('ar',{dateStyle:'medium',timeStyle:'short'})}catch(e){return s||''}}
function show(v){document.getElementById('keybox').className='card'+(v?' hide':'');document.getElementById('main2').className=v?'':'hide'}
async function api(u,o){o=o||{};o.headers=Object.assign({'x-shelf-key':K},o.headers||{});
  var r=await fetch(u,o);if(r.status===401){show(false);throw new Error('المفتاح غير صحيح')}return r}
async function load(){
  var r=await api('/api/files');var d=await r.json();var L=document.getElementById('list');
  if(!d.ok){m.textContent=d.error||'تعذّر قراءة القائمة';return}
  if(!d.files.length){L.innerHTML='<div style="color:#8b949e;font-size:15px">لا توجد ملفات بعد</div>';show(true);return}
  L.innerHTML='';
  d.files.forEach(function(f){
    var row=document.createElement('div');row.className='f';
    var i=document.createElement('div');i.className='i';
    var n=document.createElement('div');n.className='n';n.textContent=f.name;
    var t=document.createElement('div');t.className='t';t.textContent=fs(f.size)+' · '+dt(f.date);
    i.appendChild(n);i.appendChild(t);
    var a=document.createElement('a');a.className='dl';a.href='/f/'+encodeURIComponent(f.name);a.textContent='تنزيل';
    var b=document.createElement('button');b.className='d';b.textContent='حذف';b.onclick=function(){del(f.name)};
    row.appendChild(i);row.appendChild(a);row.appendChild(b);L.appendChild(row);
  });
  show(true);
}
async function del(name){
  if(!confirm('حذف '+name+' ؟'))return;
  var r=await api('/api/file/'+encodeURIComponent(name),{method:'DELETE'});
  var d=await r.json();m.textContent=d.ok?'حُذف: '+name:(d.error||'تعذّر الحذف');
  await load();
}
document.getElementById('ks').onclick=async function(){
  K=document.getElementById('k').value.trim();m.textContent='';
  try{await load();localStorage.setItem('shelfKey',K)}catch(e){m.textContent=e.message}
};
document.getElementById('up').onclick=async function(){
  var fi=document.getElementById('file').files[0];
  if(!fi){m.textContent='اختر ملفاً أولاً';return}
  if(fi.size>26214400){m.textContent='الملف أكبر من 25 ميجابايت';return}
  m.textContent='جارٍ الرفع...';
  try{
    var r=await api('/api/upload?name='+encodeURIComponent(fi.name),{method:'POST',headers:{'content-type':fi.type||'application/octet-stream'},body:fi});
    var d=await r.json();m.textContent=d.ok?('تم رفع '+d.name+' ('+fs(d.size)+')'):('خطأ: '+(d.error||''));
    await load();
  }catch(e){m.textContent=e.message}
};
document.getElementById('uu').onclick=async function(){
  var u=document.getElementById('u').value.trim(),n=document.getElementById('un').value.trim();
  if(!u){m.textContent='الصق رابط الملف أولاً';return}
  m.textContent='جارٍ الجلب من الرابط...';
  try{
    var r=await api('/api/upload?name='+encodeURIComponent(n||'file')+'&from='+encodeURIComponent(u),{method:'POST'});
    var d=await r.json();m.textContent=d.ok?('تمت الإضافة: '+d.name+' ('+fs(d.size)+')'):('تعذّر: '+(d.error||''));
    await load();
  }catch(e){m.textContent=e.message}
};
if(K){load().catch(function(){show(false)})}else{show(false)}
</script></body></html>`;

function filesPage(env) {
  return new Response(FILES_PAGE, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
  });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;

    if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
      return new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    }

    if ((p === '/api/resolve') && (req.method === 'POST' || req.method === 'GET')) {
      let target = '';
      if (req.method === 'POST') {
        try { target = (await req.json()).url || ''; } catch (e) { target = url.searchParams.get('url') || ''; }
      } else {
        target = url.searchParams.get('url') || '';
      }
      const r = await resolve(target);
      if (r.err) return j({ ok: false, error: r.err }, 200);
      const q = 'u=' + b64u(r.url) + '&n=' + encodeURIComponent(r.name) + (r.ref ? '&r=' + b64u(r.ref) : '');
      return j({ ok: true, file: r.url, name: r.name, download: '/api/download?' + q, preview: '/api/download?' + q + '&i=1' });
    }

    if (p === '/api/download') {
      const src = url.searchParams.get('u');
      if (!src) return j({ error: ERR.bad }, 400);
      const name = url.searchParams.get('n') || 'video.mp4';
      const ref = url.searchParams.get('r');
      return download(unb64u(src), name, ref ? unb64u(ref) : '', url.searchParams.get('i') === '1');
    }

    if (p === '/api/probe') {
      const target = url.searchParams.get('url') || '';
      const host = (() => { try { return new URL(target).hostname; } catch (e) { return ''; } })();
      if (!/facebook\.com|fbcdn\.net|youtube\.com|googlevideo\.com|private\.coffee|\.piped\.|pipedapi\./.test(host)) {
        return j({ error: 'host not allowed' }, 403);
      }
      try {
        const r = await fetch(target, {
          headers: { 'user-agent': UA, 'accept': 'text/html,application/json,*/*', 'accept-language': 'en-US,en;q=0.9' },
          redirect: 'follow'
        });
        const t = (await r.text()).slice(0, 900000);
        return j({
          status: r.status, final: r.url, type: r.headers.get('content-type'), length: r.headers.get('content-length'),
          flags: {
            nativeHd: /browser_native_hd_url/.test(t), nativeSd: /browser_native_sd_url/.test(t),
            playable: /playable_url/.test(t), og: /og:video/.test(t), login: /log in|login|تسجيل الدخول/i.test(t),
            unavailable: /unavailable|not available|غير متاح/i.test(t)
          },
          head: t.slice(0, 300)
        });
      } catch (e) { return j({ error: String(e).slice(0, 200) }, 502); }
    }

    if (p === '/api/debug') {
      const target = url.searchParams.get('url') || '';
      const r = await resolve(target);
      if (r.err) return j({ ok: false, step: 'resolve', error: r.err });
      let up = {};
      try {
        const h = await fetch(r.url, { headers: { 'user-agent': UA, 'referer': r.ref || target, 'range': 'bytes=0-1' }, redirect: 'follow' });
        up = { status: h.status, type: h.headers.get('content-type'), length: h.headers.get('content-length') };
        try { await h.body.cancel(); } catch (e) { }
      } catch (e) { up = { status: 0 }; }
      return j({ ok: true, file: r.url, name: r.name, upstream: up });
    }

    /* ---------- الملفات ---------- */

    if (req.method === 'GET' && p === '/files') return filesPage(env);

    if (req.method === 'GET' && p === '/api/files') {
      if (!authed(req, env)) return j({ ok: false, error: 'المفتاح غير صحيح' }, 401);
      if (!env.FILES) return j({ ok: false, error: 'التخزين غير مربوط بعد' }, 500);
      const l = await env.FILES.list({ prefix: 'f:', limit: 1000 });
      const files = (l.keys || []).map(function (k) {
        const md = k.metadata || {};
        return { name: md.n || k.name.slice(2), size: md.s || 0, type: md.t || '', date: md.d || '' };
      });
      files.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
      return j({ ok: true, count: files.length, files: files });
    }

    if (p === '/api/upload' && req.method === 'POST') {
      if (!env.FILES) return j({ ok: false, error: 'التخزين غير مربوط بعد' }, 500);
      if (!authed(req, env)) return j({ ok: false, error: 'المفتاح غير صحيح' }, 401);
      let name = safeName(url.searchParams.get('name') || req.headers.get('x-file-name') || '');
      const from = url.searchParams.get('from');
      let buf = null;
      let ct = '';
      if (from) {
        if (!/^https?:\/\//i.test(from)) return j({ ok: false, error: 'الرابط غير صحيح' }, 400);
        let r;
        try {
          r = await fetch(from, { headers: { 'user-agent': UA, accept: '*/*' }, redirect: 'follow' });
        } catch (e) {
          return j({ ok: false, error: 'تعذّر الوصول للرابط' }, 502);
        }
        if (!r.ok) return j({ ok: false, error: 'المصدر رفض الطلب (' + r.status + ')' }, 502);
        ct = r.headers.get('content-type') || '';
        const cl = parseInt(r.headers.get('content-length') || '0', 10);
        if (cl > MAXB) return j({ ok: false, error: 'الملف أكبر من 25 ميجابايت' }, 413);
        buf = await r.arrayBuffer();
        if (!name) {
          try {
            const last = new URL(r.url || from).pathname.split('/').filter(Boolean).pop() || 'file';
            name = decodeURIComponent(last);
          } catch (e) { name = 'file'; }
        }
      } else {
        const cl = parseInt(req.headers.get('content-length') || '0', 10);
        if (cl > MAXB) return j({ ok: false, error: 'الملف أكبر من 25 ميجابايت' }, 413);
        buf = await req.arrayBuffer();
        ct = req.headers.get('content-type') || '';
      }
      name = safeName(name) || 'file';
      if (!buf || !buf.byteLength) return j({ ok: false, error: 'الملف فارغ' }, 400);
      if (buf.byteLength > MAXB) return j({ ok: false, error: 'الملف أكبر من 25 ميجابايت' }, 413);
      const md = { n: name, t: typeOf(name, ct), s: buf.byteLength, d: new Date().toISOString() };
      await env.FILES.put('f:' + name, buf, { metadata: md });
      return j({ ok: true, name: name, size: md.s, type: md.t, url: '/f/' + encodeURIComponent(name) });
    }

    const del = p.match(/^\/api\/file\/(.+)$/);
    if (del && req.method === 'DELETE') {
      if (!env.FILES) return j({ ok: false, error: 'التخزين غير مربوط بعد' }, 500);
      if (!authed(req, env)) return j({ ok: false, error: 'المفتاح غير صحيح' }, 401);
      let name = '';
      try { name = safeName(decodeURIComponent(del[1])); } catch (e) { name = safeName(del[1]); }
      if (!name) return j({ ok: false, error: 'اسم الملف مطلوب' }, 400);
      await env.FILES.delete('f:' + name);
      return j({ ok: true, name: name, deleted: true });
    }

    const f = p.match(/^\/f\/(.+)$/);
    if (f && (req.method === 'GET' || req.method === 'HEAD')) {
      let name = '';
      try { name = safeName(decodeURIComponent(f[1])); } catch (e) { name = safeName(f[1]); }
      if (!name) return new Response(NOFILE, { status: 404 });
      return serveFile(env, req, name, url.searchParams.get('view') === '1');
    }

    if (p === '/health') return j({ ok: true, kv: !!env.FILES, secret: !!env.SHELF_KEY });

    return new Response('Not found', { status: 404 });
  }
};
