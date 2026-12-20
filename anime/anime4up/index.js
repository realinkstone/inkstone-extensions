const SITE = 'https://anime4up.boats';
const ADULT_GENRES = ['إيتشي', 'ايتشي', 'حريم'];
const PAGE = 24;
const TTL = 15 * 60 * 1000;

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function entities(text) {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"');
}

function cleanTitle(raw) {
  let t = entities(raw);
  t = t.replace(/^\s*(جميع حلقات|فيلم|انمي)\s+(انمي\s+)?/, '');
  t = t.replace(/\s*الحلقة\s*\d+(\.\d+)?(\s*والأخيرة)?/, '');
  t = t.replace(/\s*(مترجمة?|مدبلجة?)?\s*(اون لاين|أون لاين|مترجم|مترجمة)\s*$/, '');
  t = t.replace(/\s*(اون لاين|أون لاين)\s*$/, '');
  return clean(t);
}

function key(title) {
  return cleanTitle(title).toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').trim();
}

function absolute(url) {
  if (!url) return undefined;
  const u = String(url);
  if (/^https?:\/\//i.test(u)) return u;
  return `${SITE}/${u.replace(/^\.?\//, '')}`;
}

const VOE_MARKERS = ['@$', '^^', '~@', '%?', '*~', '!!', '#&'];

function unpack(source) {
  const match = /\}\s*\(\s*'([\s\S]*?)',\s*(\d+),\s*(\d+),\s*'([\s\S]*?)'\.split\('\|'\)/.exec(source || '');
  if (!match) return '';
  const radix = +match[2];
  const words = match[4].split('|');
  const digits = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const decode = (word) => word.split('').reduce((n, ch) => n * radix + digits.indexOf(ch), 0);
  return match[1].replace(/\b\w+\b/g, (word) => words[decode(word)] || word);
}

function rot13(text) {
  return text.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch <= 'Z' ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
}

function voeSource(payload) {
  const clean = VOE_MARKERS.reduce((text, marker) => text.split(marker).join(''), rot13(payload));
  const shifted = App.base64Decode(clean).split('').map((ch) => String.fromCharCode(ch.charCodeAt(0) - 3)).join('');
  return JSON.parse(App.base64Decode(shifted.split('').reverse().join(''))).source;
}

function streamtapeAddress(html) {
  const pattern = /getElementById\('(?:no)?robotlink'\)\.innerHTML\s*=\s*(['"])([^'"]*)\1\s*\+\s*(?:''\s*\+\s*)?\(\s*(['"])([^'"]+)\3\s*\)((?:\.substring\(\d+\))+)/g;
  let tape = null;
  let found;
  while ((found = pattern.exec(html))) tape = found;
  if (!tape) return '';
  const cut = (tape[5].match(/\d+/g) || []).reduce((sum, n) => sum + Number(n), 0);
  return (tape[2] + tape[4].slice(cut)).replace(/^\/\//, 'https://');
}

const SERVER_UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

async function resolveServer(net, rawUrl, label) {
  const url = String(rawUrl || '').replace(/^\/\//, 'https://').replace(/^http:/, 'https:');
  const host = ((/^https?:\/\/([^/]+)/.exec(url) || [])[1] || '').toLowerCase();
  if (!host) return null;
  const origin = `https://${host}/`;
  const out = (stream, server, extra) => {
    const video = Object.assign({ url: stream, server, quality: label ? `${server}, ${label}` : server }, extra || {});
    video.headers = Object.assign({ 'User-Agent': SERVER_UA }, video.headers || {});
    return video;
  };
  if (/vidara|vabiou/.test(host)) {
    const fc = /\/(?:e|v|d)\/([A-Za-z0-9_-]+)/.exec(url);
    if (!fc) return null;
    const data = JSON.parse(await net.post(`https://${host}/api/stream`, JSON.stringify({ filecode: fc[1], device: 'desktop' }), { 'Content-Type': 'application/json', Origin: `https://${host}`, Referer: url, 'User-Agent': SERVER_UA }));
    return data && /^https?:\/\//.test(data.streaming_url) ? out(data.streaming_url, 'Vidara', { headers: { Referer: origin } }) : null;
  }
  if (/(^|\.)ok\.ru$/.test(host)) {
    const page = cheerio.load(await net.get(url, { 'User-Agent': SERVER_UA }));
    const raw = page('[data-options]').first().attr('data-options');
    const options = raw ? JSON.parse(raw) : null;
    const meta = options && options.flashvars && options.flashvars.metadata;
    const data = typeof meta === 'string' ? JSON.parse(meta) : meta;
    return data && data.hlsManifestUrl ? out(data.hlsManifestUrl, 'OK.ru', { headers: { 'User-Agent': SERVER_UA } }) : null;
  }
  const known = /sendvid|vidmoly|playerwish|hgcloud|voe|yourupload|mp4upload|vidhide|filelions|lion|earnvids|mivalyo|dingtezuni|movearnpre|smoothpre|dhtpre|peytonepre|ryderjet|morencius|minochinos|vibuxer|savefiles|streamwish|strwish|wishembed|hglink|streamhg|filemoon|filemooon|moonplayer|streamtape|stape|shavetape|uqload|mixdrop|mxdrop|dood|ds2play|ds2video|d000|playmogo|vidoza|goodstream/;
  if (!known.test(host)) return null;
  let html = await net.get(url, { Referer: origin, 'User-Agent': SERVER_UA });
  if (/voe/.test(host) || /window\.location\.href\s*=\s*'https?:\/\/[^']+\/e\//.test(html)) {
    const redirect = /window\.location\.href\s*=\s*'([^']+)'/.exec(html);
    if (redirect) html = await net.get(redirect[1], { Referer: origin, 'User-Agent': SERVER_UA });
    const json = /<script type="application\/json">([\s\S]*?)<\/script>/.exec(html);
    return json ? out(voeSource(JSON.parse(json[1])[0]), 'VOE', { headers: { Referer: origin } }) : null;
  }
  if (/sendvid/.test(host)) {
    const src = /<source[^>]+src="([^"]+\.mp4[^"]*)"/.exec(html);
    return src ? out(src[1].replace(/&amp;/g, '&'), 'Sendvid', { headers: { Referer: origin } }) : null;
  }
  if (/vidmoly/.test(host)) {
    const file = /file\s*:\s*['"](https?:[^'"]+\.m3u8[^'"]*)['"]/.exec(html) || /file\s*:\s*['"](https?:[^'"]+\.m3u8[^'"]*)['"]/.exec(unpack(html));
    return file ? out(file[1], 'Vidmoly', { headers: { Referer: 'https://vidmoly.biz/' } }) : null;
  }
  if (/yourupload/.test(host)) {
    const file = /file\s*:\s*'([^']+\.mp4[^']*)'/.exec(html) || /file\s*:\s*"([^"]+\.mp4[^"]*)"/.exec(html);
    return file ? out(file[1], 'YourUpload', { headers: { Referer: origin } }) : null;
  }
  if (/mp4upload/.test(host)) {
    const src = /src\s*:\s*"([^"]+\.mp4[^"]*)"/.exec(html) || /<video[^>]*\ssrc="(https?:[^"]+\.mp4[^"]*)"/.exec(html);
    return src ? out(src[1], 'Mp4Upload', { headers: { Referer: origin } }) : null;
  }
  if (/streamtape|stape|shavetape/.test(host)) {
    const part = streamtapeAddress(html);
    return part ? out(part, 'StreamTape', { type: 'mp4', headers: { Referer: origin } }) : null;
  }
  if (/dood|ds2play|ds2video|d000|playmogo/.test(host)) {
    const pass = /\/pass_md5\/([^']+)'/.exec(html);
    if (!pass) return null;
    const token = pass[1].split('/').pop();
    const base = String(await net.get(`${origin}pass_md5/${pass[1]}`, { Referer: origin, 'User-Agent': SERVER_UA })).trim();
    return /^https?:\/\//.test(base) ? out(`${base}1234567890?token=${token}&expiry=${Date.now()}`, 'DoodStream', { headers: { Referer: origin } }) : null;
  }
  if (/vidoza/.test(host)) {
    const src = /sourcesCode\s*:\s*\[\s*\{\s*src\s*:\s*"(https?:[^"]+\.mp4[^"]*)"/.exec(html) || /<source[^>]+src="(https?:[^"]+\.mp4[^"]*)"/.exec(html);
    return src ? out(src[1], 'Vidoza', { headers: { Referer: origin } }) : null;
  }
  const code = unpack(html) || html;
  if (/mixdrop|mxdrop/.test(host)) {
    const wurl = /MDCore\.wurl\s*=\s*"([^"]+)"/.exec(code);
    return wurl ? out(wurl[1].replace(/^\/\//, 'https://'), 'MixDrop', { headers: { Referer: origin } }) : null;
  }
  if (/uqload|goodstream/.test(host)) {
    const src = /file\s*:\s*"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(code) || /sources\s*:\s*\[\s*(?:\{\s*file\s*:\s*)?"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(code);
    return src ? out(src[1], /uqload/.test(host) ? 'Uqload' : 'GoodStream', { headers: { Referer: origin } }) : null;
  }
  const hls = /"hls4"\s*:\s*"([^"]+)"/.exec(code) || /"hls2"\s*:\s*"(https?:[^"]+)"/.exec(code) || /"hls3"\s*:\s*"(https?:[^"]+)"/.exec(code) || /file\s*:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(code);
  if (!hls) return null;
  const stream = hls[1].replace(/\\\//g, '/');
  const name = /lion/.test(host) ? 'FileLions' : /moon/.test(host) ? 'Filemoon' : /wish|streamhg|hglink/.test(host) ? 'StreamWish' : 'VidHide';
  return out(stream.charAt(0) === '/' ? `https://${host}${stream}` : stream, name, { headers: { Referer: origin } });
}

async function resolveAll(net, entries, label) {
  const tried = await Promise.all(
    entries.map(async (e) => {
      try {
        return await resolveServer(net, e.url, e.label || label);
      } catch (err) {
        console.error(`server ${e.url} failed: ${err && err.message}`);
        return null;
      }
    }),
  );
  const videos = tried.filter((v) => v && /^https?:\/\//.test(v.url));
  entries.forEach((e) => {
    const host = (/^https?:\/\/([^/]+)/.exec(e.url) || [])[1];
    if (host && !/mega\.nz/.test(host)) videos.push({ url: e.url, type: 'embed', server: host, quality: `${e.name || host}${e.label || label ? `, ${e.label || label}` : ''}` });
  });
  return videos;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 4 } });
    this.net = { get: (url, headers) => this.get(url, headers), post: (url, body, headers) => this.post(url, body, headers) };
    this.cache = new Map();
  }

  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest' },
      { id: 'popular', name: 'Popular' },
      { id: 'series', name: 'Series' },
      { id: 'movies', name: 'Movies' },
    ];
  }

  async dataset(name) {
    const hit = this.cache.get(name);
    if (hit && Date.now() - hit.at < TTL) return hit.value;
    const value = JSON.parse(await this.get(`${SITE}/data/${name}.json`));
    this.cache.set(name, { at: Date.now(), value });
    return value;
  }

  async seriesIds() {
    const hit = this.cache.get('ids');
    if (hit && Date.now() - hit.at < TTL) return hit.value;
    const map = new Map();
    const series = (await this.dataset('series')).items || [];
    series.forEach((it) => {
      const k = key(it.title);
      if (k && !map.has(k)) map.set(k, it.id);
    });
    this.cache.set('ids', { at: Date.now(), value: map });
    return map;
  }

  card(item, ids) {
    const k = key(item.title);
    const mangaId = (!item.is_series && ids && ids.get(k)) || item.id;
    return { mangaId, title: cleanTitle(item.title) || item.id, image: absolute(item.poster), medium: 'anime', _key: k };
  }

  dedupe(cards) {
    const seen = new Set();
    return cards.filter((c) => {
      const id = `${c.mangaId}`;
      if (seen.has(id) || seen.has(`k:${c._key}`)) return false;
      seen.add(id);
      seen.add(`k:${c._key}`);
      return true;
    }).map((c) => ({ mangaId: c.mangaId, title: c.title, image: c.image, medium: c.medium }));
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = clean(request && request.title).toLowerCase();
    const feed = (request && request.feed) || 'latest';
    let items;
    if (query) {
      const all = (await this.dataset('search_index')).items || [];
      const words = key(query).split(' ').filter(Boolean);
      items = all.filter((it) => {
        const hay = `${key(it.title)} ${String(it.slug || '').toLowerCase()}`;
        return words.every((w) => hay.includes(w));
      });
      items.sort((a, b) => (b.is_series ? 1 : 0) - (a.is_series ? 1 : 0));
    } else if (feed === 'series') {
      items = (await this.dataset('series')).items || [];
    } else if (feed === 'movies') {
      items = (await this.dataset('movies')).items || [];
    } else if (feed === 'popular') {
      items = (await this.dataset('popular')).items || [];
    } else {
      items = (await this.dataset('home')).latest || [];
    }
    const ids = await this.seriesIds();
    const cards = this.dedupe(items.map((it) => this.card(it, ids)));
    const slice = cards.slice((page - 1) * PAGE, page * PAGE);
    return { results: slice, metadata: cards.length > page * PAGE ? { page: page + 1 } : undefined };
  }

  async details(id) {
    const text = await this.get(`${SITE}/data/details/${encodeURIComponent(id)}.json`);
    return JSON.parse(text);
  }

  async getMangaDetails(mangaId) {
    const d = await this.details(mangaId);
    const tags = (d.genres || []).map((g) => clean(g.name)).filter(Boolean);
    const status = String(d.status || '').toLowerCase();
    const info = {
      title: cleanTitle(d.title) || mangaId,
      image: absolute(d.poster),
      desc: clean(entities(d.story)),
      tags: [clean(d.category)].concat(tags).filter(Boolean),
      status: /now|مستمر|يعرض/.test(status) ? 'ONGOING' : /complet|مكتمل|انتهى/.test(status) ? 'COMPLETED' : 'UNKNOWN',
      webURL: `${SITE}/?anime=${mangaId}`,
      medium: 'anime',
    };
    info.completed = info.status === 'COMPLETED';
    const year = Number(d.release_year);
    if (year > 1900 && year < 2100) info.year = year;
    if (tags.some((t) => ADULT_GENRES.includes(t))) info.ageRating = 16;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const d = await this.details(mangaId);
    let list = (d.episodes || []).filter((e) => e && e.id);
    if (!list.length) {
      if (!(d.watch_servers || []).length) throw new Error('Anime4up: this title has no episodes yet');
      return [{ id: mangaId, name: cleanTitle(d.title) || 'Movie', number: 1 }];
    }
    const seen = new Set();
    list = list.filter((e) => !seen.has(e.id) && seen.add(e.id));
    return list.map((e, i) => {
      const number = Number(e.number);
      return { id: e.id, name: clean(e.label) || `الحلقة ${e.number}`, number: Number.isFinite(number) ? number : i + 1 };
    });
  }

  async getVideos(mangaId, chapterId) {
    let servers = [];
    let slug = '';
    try {
      const d = await this.details(mangaId);
      const ep = (d.episodes || []).find((e) => e && e.id === chapterId);
      if (ep) {
        servers = ep.watch_servers || [];
        slug = ep.slug || '';
      } else {
        servers = d.watch_servers || [];
        slug = d.slug || '';
      }
    } catch (e) {
      servers = [];
    }
    if (!servers.length) {
      const live = JSON.parse(await this.get(`${SITE}/api.php?action=stream&slug=${encodeURIComponent(slug)}&id=${encodeURIComponent(chapterId)}`));
      servers = (live && live.data && live.data.watch_servers) || [];
    }
    const entries = servers.filter((s) => s && /^https?:/.test(String(s.embed_url || ''))).map((s) => ({ url: s.embed_url, name: clean(s.label || s.host) }));
    if (!entries.length) throw new Error('Anime4up: this episode has no servers yet');
    const videos = await resolveAll(this.net, entries, 'Arabic sub');
    if (!videos.length) throw new Error('Anime4up: none of the servers can be opened');
    return videos;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async get(url, headers) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: Object.assign({ Accept: '*/*' }, headers || {}) }));
    if (response.status < 200 || response.status >= 300) throw new Error(`Anime4up: HTTP ${response.status}`);
    return String(response.data);
  }

  async post(url, body, headers) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'POST', body, headers: headers || {} }));
    if (response.status < 200 || response.status >= 300) throw new Error(`Anime4up: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };

;(function () {
  var Source = module.exports && module.exports.Source;
  if (typeof Source !== 'function') return;

  var FLAGS = {"check":false,"explicit":false};
  var REFUSAL = 'This title is blocked by the content filter.';

  var ALWAYS = /lolicon|lolikon|rorikon|shotacon|shotakon|toddlercon|toddlerkon|jailbait|child porn|pornografia infantil|boku no pico|kodomo no jikan|ロリコン|ショタコン|лоликон|шотакон|сётакон|萝莉控|蘿莉控|正太控|롤리콘|쇼타콘|لوليكون|شوتاكون/;
  var SPLIT = /\b(?:loli|shota|toddler) con\b/;
  var CHARACTER = /\blolis?\b|\bshotas?\b|ロリ|ショタ|萝莉|蘿莉|正太|로리|쇼타|лоли|шота|لولي|شوتا/;
  var NAMED = /\b(?:lolis?|lolita|shotas?)\b/;
  var PUPIL = /school ?girls?\b|school ?boys?\b|elementary school|middle school|junior high|high ?school (?:girl|boy|student)|primary school|colegial[a-z]*|escuela (?:primaria|secundaria)|de primaria|estudiantes? de (?:secundaria|preparatoria)|\bni[ñn][ao]s?\b|\bni[ñn]it[ao]s?\b|shou?gakusei|chuu?gakusei|\bj[kcs]\b|女子[小中高]|[小中]学生|초등학생|중학생|여고생/;
  var SHOWS = /\bben ?10\b|loud house|casa ruidosa|casa loud|gravity falls|phineas (?:and|y) ferb|powerpuff|chicas superpoderosas|dexter'?s lab|laboratorio de dexter|odd ?parents|padrinos magicos|steven universe|adventure time|hora de aventuras?|teen titans|jovenes titanes|kim possible|danny phantom|jimmy neutron|american dragon|amazing world of gumball|mundo de gumball|\brugrats\b|dora the explorer|dora la exploradora|lilo (?:and|y|&) stitch|the incredibles|los increibles|turning red|total drama|isla del drama|owl house|\bamphibia\b|star vs\.? (?:the )?(?:forces|las fuerzas)|miraculous|my hero academia|boku no hero|\bnaruto\b|pokemon|\bdigimon\b|doraemon|crayon shin|yotsuba|made in abyss|spy ?x ?family|ro ?kyu ?bu/;
  var BARE = new Set(['loli', 'lolis', 'lolita', 'shota', 'shotas', 'ロリ', 'ショタ', '萝莉', '蘿莉', '正太', '로리', '쇼타', 'лоли', 'шота', 'لولي', 'شوتا', 'underage', 'preteen', 'pre teen', 'pedophilia', 'paedophilia', 'pedofilia', 'child abuse', 'cub']);
  var EXPLICIT = new Set(['adult', 'adults', 'adulto', 'adultos', 'adulte', 'adultes', 'hentai', 'smut', 'erotic', 'erotica', 'erotico', 'erotique', 'erotik', 'pornographic', 'pornografico', 'pornografia', 'porn', 'porno', 'nsfw', '18+', '+18', '19+', '+19', 'r18', 'r 18', 'explicit', 'explicit sex', 'sexual content', 'sexual violence', 'uncensored', 'sin censura', 'dewasa', 'yetiskin', 'ผู้ใหญ่', '成人', 'エロ', '色情', '성인', 'بالغين', 'للبالغين']);

  var refused = new Set();
  var cleared = new Set();
  var pending = new Map();

  function fold(value) {
    var text = String(value === undefined || value === null ? '' : value).toLowerCase();
    if (text.normalize) text = text.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');
    return text.replace(/[_\-‐-―]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function words(value, out) {
    if (value === undefined || value === null) return out;
    if (Array.isArray(value)) {
      value.forEach(function (one) {
        words(one, out);
      });
    } else if (typeof value === 'object') {
      words(value.label || value.name || value.title || value.id, out);
      if (value.tags) words(value.tags, out);
    } else {
      out.push(fold(value));
    }
    return out;
  }

  function banned(word) {
    return ALWAYS.test(word) || SPLIT.test(word) || CHARACTER.test(word) || BARE.has(word) || (FLAGS.explicit && (SHOWS.test(word) || PUPIL.test(word)));
  }

  function blocks(item) {
    if (!item || typeof item !== 'object') return false;
    var names = words([item.title, item.titles, item.altTitles], []);
    var tags = words([item.tags, item.genres], []);
    var explicit = FLAGS.explicit || Number(item.ageRating) >= 18 || tags.some(function (tag) {
      return EXPLICIT.has(tag);
    });
    if (names.some(function (name) { return ALWAYS.test(name) || (explicit && NAMED.test(name)); })) return true;
    if (FLAGS.explicit && names.concat(tags).some(function (word) { return SHOWS.test(word) || PUPIL.test(word); })) return true;
    return tags.some(function (tag) {
      if (ALWAYS.test(tag) || SPLIT.test(tag)) return true;
      if (BARE.has(tag)) return explicit;
      return CHARACTER.test(tag);
    });
  }

  function keep(list) {
    return list.filter(function (item) {
      if (!item) return true;
      var id = String(item.mangaId);
      if (refused.has(id)) return false;
      if (!blocks(item)) return true;
      refused.add(id);
      return false;
    });
  }

  function refusedQuery(request) {
    if (!request) return false;
    var query = fold(request.title);
    if (ALWAYS.test(query) || (FLAGS.explicit && (NAMED.test(query) || SHOWS.test(query) || PUPIL.test(query)))) return true;
    return words(request.includedTags, []).some(banned);
  }

  function prune(list) {
    if (!Array.isArray(list)) return list;
    var out = [];
    list.forEach(function (entry) {
      if (entry && Array.isArray(entry.tags)) {
        out.push(Object.assign({}, entry, { tags: prune(entry.tags) }));
        return;
      }
      var said = words(entry, []);
      if (entry && typeof entry === 'object') said.push(fold(entry.id));
      if (!said.some(banned)) out.push(entry);
    });
    return out;
  }

  var proto = Source.prototype;
  function wrap(name, make) {
    var inner = proto[name];
    if (typeof inner === 'function') proto[name] = make(inner);
  }

  wrap('getSearchResults', function (inner) {
    return async function (request) {
      if (refusedQuery(request)) return { results: [] };
      var out = await inner.apply(this, arguments);
      var list = Array.isArray(out) ? out : out && out.results;
      if (!Array.isArray(list)) return out;
      var kept = keep(list);
      if (kept.length === list.length) return out;
      return Array.isArray(out) ? kept : Object.assign({}, out, { results: kept });
    };
  });

  wrap('getMangaDetails', function (inner) {
    return function (mangaId) {
      var self = this;
      var args = arguments;
      var id = String(mangaId);
      var work = (async function () {
        if (refused.has(id)) throw new Error(REFUSAL);
        var out = await inner.apply(self, args);
        var info = out && (out.mangaInfo || out);
        if (blocks(info)) {
          refused.add(id);
          throw new Error(REFUSAL);
        }
        cleared.add(id);
        if (info && Array.isArray(info.related)) info.related = keep(info.related);
        return out;
      })();
      pending.set(id, work);
      var done = function () {
        if (pending.get(id) === work) pending.delete(id);
      };
      work.then(done, done);
      return work;
    };
  });

  async function allow(self, id) {
    if (refused.has(id)) throw new Error(REFUSAL);
    if (!FLAGS.check || cleared.has(id) || typeof self.getMangaDetails !== 'function') return;
    try {
      await (pending.get(id) || self.getMangaDetails(id));
    } catch (error) {
      if (refused.has(id) || FLAGS.explicit) throw error;
    }
  }

  ['getChapters', 'getChapterDetails', 'getVideos', 'getChapterDates', 'getPageData'].forEach(function (name) {
    wrap(name, function (inner) {
      return async function (mangaId) {
        await allow(this, String(mangaId));
        return inner.apply(this, arguments);
      };
    });
  });

  wrap('getSearchTags', function (inner) {
    return async function () {
      return prune(await inner.apply(this, arguments));
    };
  });

  wrap('getSourceFeeds', function (inner) {
    return function () {
      var feeds = inner.apply(this, arguments);
      if (!Array.isArray(feeds)) return feeds;
      return feeds.filter(function (feed) {
        return !feed || !(banned(fold(feed.name)) || banned(fold(feed.id)));
      });
    };
  });
})();
