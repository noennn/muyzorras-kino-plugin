const BASE = "https://www.muyzorras.com";
const UA = "Mozilla/5.0 (X11; Linux x86_64; rv:154.0) Gecko/20100101 Firefox/154.0";

function clean(s) {
  if (!s) return "";
  return String(s)
    .replace(/<[^>]+>/g, " ")
    .replace(/&#0?38;|&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#8211;|&ndash;/g, "–")
    .replace(/&#8217;|&rsquo;/g, "’")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/\s+/g, " ")
    .trim();
}

function decodeHtml(s) {
  return clean(s).replace(/\\\//g, "/").replace(/\\"/g, '"');
}

function absolute(url) {
  const u = clean(url).replace(/\\\//g, "/");
  if (!u) return "";
  if (u.indexOf("http") === 0) return u;
  return BASE + (u.charAt(0) === "/" ? u : "/" + u);
}

async function fetchText(url, opts) {
  opts = opts || {};
  const headers = {
    "User-Agent": UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "es-MX,es;q=0.9,en;q=0.7",
    "Referer": opts.referer || BASE + "/",
  };
  if (opts.headers) Object.assign(headers, opts.headers);
  const req = {
    method: opts.method || "GET",
    maxBytes: 2000000,
    headers,
  };
  if (opts.body) req.body = opts.body;
  const r = await kino.fetch(absolute(url), req);
  if (!r.ok) throw kino.error("unavailable", "http " + r.status);
  return r.text();
}

function attr(tag, name) {
  const m = tag.match(new RegExp(name + "\\s*=\\s*\"([^\"]*)\"", "i")) || tag.match(new RegExp(name + "\\s*=\\s*'([^']*)'", "i"));
  return m ? clean(m[1]) : "";
}

const IMAGE_HEADERS = { "Referer": BASE + "/", "User-Agent": UA };

function imgRef(url) {
  const u = absolute(url || "");
  return u ? { source: "plugin", handle: u } : undefined;
}

export async function image(input) {
  const handle = (input && input.handle) || "";
  const url = absolute(decodeURIComponent(String(handle || "")));
  if (!url) throw kino.error("not_found", "sin imagen");
  const r = await kino.fetch(url, { maxBytes: 300000, headers: IMAGE_HEADERS });
  if (!r.ok) throw kino.error("not_found", "sin imagen");
  const bytes = r.base64();
  let mime = "image/jpeg";
  if (bytes.indexOf("iVBOR") === 0) mime = "image/png";
  else if (bytes.indexOf("UklGR") === 0) mime = "image/webp";
  return { bytes, mime };
}

function slugify(text) {
  const map = { á: "a", é: "e", í: "i", ó: "o", ú: "u", ü: "u", ñ: "n", Á: "A", É: "E", Í: "I", Ó: "O", Ú: "U", Ü: "U", Ñ: "N" };
  return String(text || "")
    .replace(/[áéíóúüñÁÉÍÓÚÜÑ]/g, (c) => map[c] || c)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
}

function durationMinutes(text) {
  const m = String(text || "").match(/(?:(\d+):)?(\d{1,2}):(\d{2})/);
  if (!m) return 0;
  const h = m[1] ? parseInt(m[1], 10) : 0;
  return h * 60 + parseInt(m[2], 10) + Math.round(parseInt(m[3], 10) / 60);
}

function parseCards(html) {
  const out = [];
  const seen = new Set();
  const chunks = String(html || "").match(/<article>[\s\S]*?<\/article>/g) || [];
  for (const chunk of chunks) {
    const h3 = chunk.match(/<h3[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*(?:title="([^"]*)")?[^>]*>([\s\S]*?)<\/a>/i);
    const link = h3 || chunk.match(/<a[^>]+href="(https:\/\/www\.muyzorras\.com\/videos\/[^"]+\.shtml)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!link) continue;
    const ref = clean(link[1]);
    const idM = ref.match(/-(\d+)\.shtml(?:\?|$)/) || ref.match(/\/(\d+)\.shtml(?:\?|$)/);
    const id = idM ? idM[1] : ref.replace(/[^A-Za-z0-9]+/g, "-").slice(0, 80);
    if (seen.has(id)) continue;
    seen.add(id);
    const imgM = chunk.match(/<img[^>]+(?:data-src|src)="([^"]+)"/i);
    const title = clean(link[2] || "") || clean(link[3] || "");
    if (!title) continue;
    const sourceM = chunk.match(/<aside>[\s\S]*?<span[^>]*>([^<]+)<\/span>/i);
    const source = sourceM ? clean(sourceM[1]) : "";
    const rhM = chunk.match(/<span class="rh">([\s\S]*?)<\/span>/i);
    const rh = rhM ? clean(rhM[1]) : "";
    const isHd = /\bHD\b/.test(rh);
    const ratingM = rh.match(/\b(\d+(?:\.\d+)?)\b/);
    const durM = rh.match(/\b(\d{1,3}:\d{2}(?::\d{2})?)\b/);
    const item = {
      id,
      ref,
      title,
      kind: "movie",
      poster: imgM ? imgRef(imgM[1]) : undefined,
      open: { screen: { route: "video", args: { ref } } },
    };
    const badges = [];
    if (source) badges.push(source.slice(0, 20));
    if (isHd) badges.push("HD");
    if (badges.length) item.badges = badges.slice(0, 3);
    const bits = [];
    if (source) bits.push(source);
    if (ratingM) bits.push("★ " + ratingM[1]);
    if (durM) bits.push(durM[1]);
    if (bits.length) item.overview = bits.join(" · ");
    if (durM) {
      const mins = durationMinutes(durM[1]);
      if (mins) item.runtimeMinutes = mins;
    }
    if (isHd) item.quality = "HD";
    out.push(item);
  }
  return out;
}

function pageTitle(html, fallback) {
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1 && clean(h1[1])) return clean(h1[1]);
  const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (t) {
    let title = clean(t[1]);
    title = title.replace(/^\d+\s*-\s*/, "").replace(/\s*-\s*MuyZorras\.com\s*$/i, "");
    if (title) return title;
  }
  return fallback || "";
}

function listingUrl(path, page) {
  const p = Math.max(1, parseInt(page || "1", 10) || 1);
  if (path === "/") return p > 1 ? "/videos/" + p + "/" : "/";
  if (/\.shtml$/i.test(path)) return path;
  const base = path.charAt(path.length - 1) === "/" ? path : path + "/";
  return p > 1 ? base + p + "/" : base;
}

function hasNextPage(html, path, page) {
  if (!html) return false;
  const next = listingUrl(path, page + 1);
  return html.indexOf('href="' + next + '"') !== -1 || html.indexOf('href="' + BASE + next + '"') !== -1;
}

async function profileId(slug, type) {
  const html = await fetchText("/" + type + "/" + slug);
  let m = html.match(/data-obj="(\d+)"\s+data-type="(?:canales|usuarios)"/i);
  if (!m) m = html.match(/\/usuarios\/get\/(\d+)\/videos\//i);
  return { id: m ? m[1] : "", html };
}

async function getListing(ref, cursor) {
  const page = cursor ? Math.max(1, parseInt(cursor, 10) || 1) : 1;
  let r = String(ref || "/");
  if (r.indexOf("profile:") === 0) {
    const bits = r.slice(8).split("/");
    const type = bits[0] || "canales";
    const slug = bits.slice(1).join("/");
    const prof = await profileId(slug, type);
    if (!prof.id) return { items: [], next: null, title: slug };
    const apiUrl = "/usuarios/get/" + prof.id + "/videos/" + (page > 1 ? page + "/" : "");
    const raw = await fetchText(apiUrl, {
      method: "POST",
      referer: BASE + "/" + type + "/" + slug,
      headers: { "X-Requested-With": "XMLHttpRequest", "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
      body: "path=" + encodeURIComponent(slug) + "&order_vid=mv",
    });
    let data = null;
    try { data = JSON.parse(raw); } catch (e) {}
    if (!Array.isArray(data)) return { items: [], next: null, title: pageTitle(prof.html, slug) };
    const items = parseCards(String(data[0] || ""));
    const pag = String(data[1] || "");
    let maxPage = 0;
    const pm = pag.match(/data-pag="(\d+)"<\/span>/g) || pag.match(/data-pag="(\d+)"/g) || [];
    for (const x of pm) {
      const n = parseInt((x.match(/(\d+)/) || [])[1] || "0", 10);
      if (n > maxPage) maxPage = n;
    }
    const next = items.length && (maxPage ? page < maxPage : items.length >= 40) ? String(page + 1) : null;
    return { items, next, title: pageTitle(prof.html, slug) };
  }
  let path = r;
  if (path.indexOf(BASE) === 0) path = path.slice(BASE.length) || "/";
  if (path.indexOf("/canales/") === 0) {
    const slug = path.replace(/^\/canales\//, "").replace(/\/$/, "");
    return await getListing("profile:canales/" + slug, cursor);
  }
  if (path.indexOf("/usuarios/") === 0 && path.indexOf("/usuarios/get/") !== 0) {
    const slug = path.replace(/^\/usuarios\//, "").replace(/\/$/, "");
    return await getListing("profile:usuarios/" + slug, cursor);
  }
  const url = listingUrl(path, page);
  const html = await fetchText(url);
  const items = parseCards(html);
  const isActress = /\.shtml$/i.test(path);
  return {
    items,
    next: !isActress && items.length && hasNextPage(html, path, page) ? String(page + 1) : null,
    title: pageTitle(html, path),
    html,
  };
}

export async function home() {
  const defs = [
    { id: "recientes", title: "Recientes", ref: "/" },
    { id: "top", title: "Top vídeos", ref: "/videos/top/" },
    { id: "espanol", title: "Vídeos en español", ref: "/videos/espanol/" },
    { id: "hd", title: "Vídeos HD", ref: "/videos/hd/" },
  ];
  const rows = [];
  for (const def of defs) {
    try {
      const html = await fetchText(def.ref);
      const items = parseCards(html).slice(0, 24);
      if (items.length) rows.push({ id: def.id, title: def.title, ref: def.ref, items });
    } catch (e) {}
  }
  return rows;
}

export async function search(query) {
  const q = query && typeof query === "object" ? query.q : query;
  const term = q ? String(q).trim() : "";
  if (!term) return [];
  const slug = slugify(term);
  if (!slug) return [];
  const paths = ["/tags/" + encodeURIComponent(slug), "/videos/" + encodeURIComponent(slug) + "/"];
  for (const path of paths) {
    try {
      const html = await fetchText(path);
      const items = parseCards(html);
      if (items.length) return items;
    } catch (e) {}
  }
  return [];
}

export async function browse(ref, cursor) {
  const listing = await getListing(ref, cursor);
  return { items: listing.items, next: listing.next };
}

function castFromHtml(html) {
  const out = [];
  const seen = new Set();
  const push = (url, name) => {
    const u = absolute(url);
    const n = clean(name);
    if (!u || !n || seen.has(u)) return;
    seen.add(u);
    out.push({ url: u, name: n });
  };
  let m;
  const re = /<a[^>]+href="([^"]*\/actrices-porno\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  while ((m = re.exec(html)) !== null) push(m[1], m[2]);
  if (!out.length) {
    const actorSeg = html.match(/"actor"\s*:\s*\[([\s\S]*?)\]/i);
    if (actorSeg) {
      const seg = actorSeg[1];
      const names = [...seg.matchAll(/"name"\s*:\s*"([^"]+)"/g)].map((x) => x[1]);
      const urls = [...seg.matchAll(/"sameAs"\s*:\s*"([^"]+)"/g)].map((x) => x[1]);
      names.forEach((n, i) => push(urls[i] || "", n));
    }
  }
  return out.slice(0, 8);
}

function videoInfo(html, url) {
  const h1 = html.match(/<h1[^>]*class="title"[^>]*>([\s\S]*?)<\/h1>/i) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const ogTitle = html.match(/<meta property="og:title" content="([^"]+)"/i);
  const ogImage = html.match(/<meta property="og:image" content="([^"]+)"/i);
  const thumbLd = html.match(/"thumbnailUrl"\s*:\s*"([^"]+)"/i);
  const descM = html.match(/<meta name="description" content="([^"]+)"/i) || html.match(/<p class="description">([\s\S]*?)<\/p>/i);
  const idM = html.match(/id="id_obj"[^>]*value="(\d+)"/i);
  const fallbackPoster = idM ? "https://static.muyzorras.com/img-v/" + idM[1] + "/" + idM[1] + ".jpg" : "";
  const embed = pickEmbed(html);
  const infoText = clean(html);
  const durM = infoText.match(/Duración:\s*(\d{1,3}:\d{2}(?::\d{2})?)/i);
  const rateM = infoText.match(/Puntuación:\s*(\d+(?:\.\d+)?)/i);
  const cast = castFromHtml(html);
  return {
    url,
    title: clean((h1 && h1[1]) || (ogTitle && ogTitle[1]) || pageTitle(html, url)),
    poster: clean((ogImage && ogImage[1]) || (thumbLd && thumbLd[1]) || fallbackPoster),
    description: clean(descM && descM[1]),
    source: embed ? embed.label : "",
    embed: embed ? embed.url : "",
    duration: durM ? durM[1] : "",
    rating: rateM ? rateM[1] : "",
    cast,
  };
}

function toEpisode(item, i) {
  const ep = { season: 1, number: i + 1, ref: item.ref, title: item.title, still: item.poster, overview: item.overview || "" };
  return ep;
}

export async function episodes(ref) {
  const r = String(ref || "");
  const isVideo = /\/videos\/[^/]+\.shtml(?:\?|$)/.test(r);
  if (isVideo) {
    const html = await fetchText(r);
    const info = videoInfo(html, r);
    const bits = [];
    if (info.source) bits.push(info.source);
    if (info.rating) bits.push("★ " + info.rating);
    if (info.duration) bits.push(info.duration);
    if (info.description) bits.push(info.description);
    return {
      series: {
        title: info.title,
        poster: imgRef(info.poster),
        backdrop: imgRef(info.poster),
        overview: bits.join(" · ") || undefined,
        genres: info.cast.slice(0, 3).map((c) => c.name.slice(0, 30)),
      },
      episodes: [{ season: 1, number: 1, ref: r, title: info.title, still: imgRef(info.poster), overview: bits.join(" · ") }],
    };
  }
  const listing = await getListing(r, null);
  return {
    series: { title: listing.title || r, poster: listing.items[0] && listing.items[0].poster },
    episodes: listing.items.map(toEpisode),
  };
}

export async function details(ref) {
  const r = String(ref || "");
  const isVideo = /\/videos\/[^/]+\.shtml(?:\?|$)/.test(r);
  if (isVideo) {
    const html = await fetchText(r);
    const info = videoInfo(html, r);
    const out = { title: info.title, poster: imgRef(info.poster), backdrop: imgRef(info.poster) };
    const bits = [];
    if (info.source) bits.push(info.source);
    if (info.rating) bits.push("★ " + info.rating);
    if (info.duration) bits.push(info.duration);
    if (info.description) bits.push(info.description);
    if (bits.length) out.overview = bits.join(" · ");
    if (info.cast.length) {
      out.overview = (out.overview ? out.overview + " · " : "") + "⭐ " + info.cast.map((c) => c.name).join(", ");
      out.genres = info.cast.slice(0, 3).map((c) => c.name.slice(0, 30));
    }
    return out;
  }
  const listing = await getListing(r, null);
  return { title: listing.title || r, poster: listing.items[0] && listing.items[0].poster, overview: listing.items.length + " vídeos" };
}

export async function screen(input) {
  const route = (input && input.route) || {};
  const args = (input && input.args) || {};
  const p = route.params || {};
  const ref =
    p.ref ||
    (p.args && p.args.ref) ||
    route.ref ||
    args.ref ||
    (route.args && route.args.ref) ||
    "";
  if (!ref || !/\/videos\/[^/]+\.shtml/.test(String(ref))) {
    return {
      type: "Column",
      padding: 16,
      gap: 12,
      children: [
        { type: "Text", text: "MuyZorras", style: "h1" },
        { type: "Text", text: "Busca un vídeo o entra desde Recientes, Top o Español." },
      ],
    };
  }
  const html = await fetchText(ref);
  const info = videoInfo(html, ref);
  const idM = String(ref).match(/-(\d+)\.shtml/);
  const children = [{ type: "Text", text: info.title, style: "h1" }];
  if (info.poster) children.push({ type: "Image", url: info.poster, width: 320, height: 200, borderRadius: "small", headers: IMAGE_HEADERS });
  const meta = [info.source, info.rating ? "★ " + info.rating : "", info.duration].filter(Boolean).join(" · ");
  if (meta) children.push({ type: "Text", text: meta });
  if (info.description) children.push({ type: "Text", text: info.description });
  if (info.cast.length) {
    children.push({ type: "Text", text: "⭐ Actrices / actores — toca para ver todos sus vídeos:", style: "h3" });
    for (const c of info.cast) {
      children.push({
        type: "Button",
        label: "⭐ " + c.name,
        onTap: { go: { browse: { ref: c.url, title: c.name } } },
      });
    }
  }
  children.push({
    type: "Button",
    label: "▶ Reproducir",
    variant: "primary",
    onTap: { go: { title: { ref, kind: "movie", id: idM ? idM[1] : undefined, title: info.title } } },
  });
  const related = parseCards(html).filter((x) => x.ref !== ref).slice(0, 12).map((x) => ({ ...x, poster: x.poster && x.poster.handle ? x.poster.handle : x.poster }));
  if (related.length) children.push({ type: "titleRail", title: "Relacionados", items: related, headers: IMAGE_HEADERS });
  return { type: "SingleChildScrollView", children: [{ type: "Column", padding: 16, gap: 12, children }] };
}

export async function screenEvent() {
  return null;
}

function pickEmbed(html) {
  const seg = html.lastIndexOf('class="embed"') >= 0 ? html.slice(html.lastIndexOf('class="embed"')) : html;
  const tags = seg.match(/<iframe[^>]*>/gi) || html.match(/<iframe[^>]*>/gi) || [];
  for (const tag of tags) {
    const src = attr(tag, "data-src") || attr(tag, "src");
    if (!src || src.indexOf("creative.reebr.com") !== -1) continue;
    const low = src.toLowerCase();
    if (low.indexOf("fakings.com") !== -1 || low.indexOf("xvideos.com") !== -1 || low.indexOf("pornhub.com") !== -1) {
      return { url: src, label: attr(tag, "title") || "" };
    }
  }
  for (const tag of tags) {
    const src = attr(tag, "data-src") || attr(tag, "src");
    if (src && src.indexOf("creative.reebr.com") === -1) return { url: src, label: attr(tag, "title") || "" };
  }
  return null;
}

function firstMatch(text, patterns) {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) return clean(m[1]).replace(/\\\//g, "/").replace(/\\"/g, '"');
  }
  return "";
}

function extractFakings(html) {
  const url = firstMatch(html, [
    /<source[^>]+src="([^"]+)"[^>]*type="video\/mp4"/i,
    /<source[^>]+src="([^"]+)"/i,
    /(https?:\/\/[^\s"'<>]+\.mp4(?:\?[^\s"'<>]*)?)/i,
  ]);
  return url ? { url, mime: "video/mp4" } : null;
}

function extractXvideos(html) {
  const text = String(html || "").replace(/\\\//g, "/");
  const hls = firstMatch(text, [/setVideoHLS\(['"]([^'"]+)['"]\)/i, /(https?:\/\/[^\s"'<>]+\.m3u8(?:\?[^\s"'<>]*)?)/i]);
  if (hls) return { url: hls, mime: "application/vnd.apple.mpegurl" };
  const mp4 = firstMatch(text, [/setVideoUrlHigh\(['"]([^'"]+)['"]\)/i, /setVideoUrlLow\(['"]([^'"]+)['"]\)/i, /(https?:\/\/[^\s"'<>]+\.mp4(?:\?[^\s"'<>]*)?)/i]);
  return mp4 ? { url: mp4, mime: "video/mp4" } : null;
}

function extractPornhub(html) {
  const text = String(html || "").replace(/\\\//g, "/").replace(/\\"/g, '"');
  const defs = [];
  let m;
  const re = /"height"\s*:\s*(\d+)[\s\S]{0,400}?"format"\s*:\s*"(hls|mp4)"\s*,\s*"videoUrl"\s*:\s*"([^"]+)"/g;
  while ((m = re.exec(text)) !== null) defs.push({ height: parseInt(m[1], 10) || 0, format: m[2], url: clean(m[3]) });
  if (!defs.length) {
    const re2 = /"format"\s*:\s*"(hls|mp4)"\s*,\s*"videoUrl"\s*:\s*"([^"]+)"/g;
    while ((m = re2.exec(text)) !== null) defs.push({ height: 0, format: m[1], url: clean(m[2]) });
  }
  const hls = defs.filter((d) => d.format === "hls" && d.url).sort((a, b) => b.height - a.height);
  if (hls.length) return { url: hls[0].url, mime: "application/vnd.apple.mpegurl" };
  const mp4 = defs.filter((d) => d.format === "mp4" && d.url && d.url.indexOf("get_media") !== -1)[0];
  return mp4 ? { url: mp4.url, mime: "video/mp4" } : null;
}

function extractGeneric(html) {
  return (
    extractPornhub(html) ||
    extractXvideos(html) ||
    extractFakings(html) ||
    (() => {
      const url = firstMatch(String(html || "").replace(/\\\//g, "/"), [/(https?:\/\/[^\s"'<>]+\.m3u8(?:\?[^\s"'<>]*)?)/i]);
      return url ? { url, mime: "application/vnd.apple.mpegurl" } : null;
    })()
  );
}

function mediaStreamFromCapture(page) {
  const media = (page && page.media) || [];
  if (!media.length) throw kino.error("unavailable", "sin media en captura");
  const sorted = media.slice().sort((a, b) => {
    const score = (x) => {
      const u = ((x && x.url) || "").toLowerCase();
      if (u.indexOf("master.m3u8") !== -1) return 0;
      if (u.indexOf(".m3u8") !== -1) return 1;
      return 2;
    };
    return score(a) - score(b);
  });
  const first = sorted[0];
  const stream = { url: first.url, headers: first.headers || {} };
  if (first.mime) stream.mime = first.mime;
  if (page.subtitles && page.subtitles.length) stream.subtitles = page.subtitles.map((s) => ({ url: s.url, lang: s.lang || "es" }));
  return stream;
}

async function captureFallback(embedUrl, pageUrl) {
  if (!(kino.browser && typeof kino.browser.capture === "function")) throw kino.error("unavailable", "sin stream directo");
  const page = await kino.browser.capture(embedUrl, {
    timeoutMs: 25000,
    match: "\\.m3u8|master\\.txt|\\.mp4",
    headers: { "Referer": pageUrl || BASE + "/" },
  });
  return mediaStreamFromCapture(page);
}

function streamFromFound(found, headers, label) {
  return { url: found.url, mime: found.mime, headers, label: label || "Video" };
}

export async function resolve(ref) {
  const r = String(ref || "");
  let pageUrl = r;
  let embedUrl = "";
  let embedLabel = "";
  const directEmbed = /fakings\.com\/tools\/player|xvideos\.com\/embedframe|pornhub\.com\/embed\//i.test(r);
  if (directEmbed) {
    embedUrl = r;
  } else {
    const html = await fetchText(r);
    const embed = pickEmbed(html);
    if (!embed) throw kino.error("unavailable", "sin servidor embebido");
    embedUrl = embed.url;
    embedLabel = embed.label;
  }
  const host = (embedUrl.match(/https?:\/\/([^/]+)/i) || [])[1] || "";
  const isFakings = host.indexOf("fakings.com") !== -1;
  const isXvideos = host.indexOf("xvideos.com") !== -1;
  const isPornhub = host.indexOf("pornhub.com") !== -1;
  if (isPornhub) embedUrl = embedUrl.replace(/^https?:\/\/pornhub\.com\//i, "https://www.pornhub.com/");
  const label = embedLabel.replace(/^Video\s+/i, "") || (isFakings ? "FAKings" : isXvideos ? "Xvideos" : isPornhub ? "Pornhub" : "Video");
  const headers = { "User-Agent": UA, "Referer": embedUrl, "Accept-Language": "es-MX,es;q=0.9,en;q=0.7" };
  if (isFakings) {
    headers["Referer"] = "https://old.fakings.com/";
    headers["Origin"] = "https://old.fakings.com";
  }
  let embedHtml = "";
  try {
    embedHtml = await fetchText(embedUrl, { referer: directEmbed ? BASE + "/" : pageUrl });
  } catch (e) {
    try {
      return await captureFallback(embedUrl, pageUrl);
    } catch (e2) {
      throw kino.error("unavailable", "no se pudo abrir el servidor " + label);
    }
  }
  let found = null;
  if (isFakings) found = extractFakings(embedHtml);
  else if (isXvideos) found = extractXvideos(embedHtml);
  else if (isPornhub) found = extractPornhub(embedHtml);
  if (!found) found = extractGeneric(embedHtml);
  if (found) return streamFromFound(found, headers, label);
  try {
    return await captureFallback(embedUrl, pageUrl);
  } catch (e) {
    throw kino.error("unavailable", "sin stream en servidor " + label);
  }
}
