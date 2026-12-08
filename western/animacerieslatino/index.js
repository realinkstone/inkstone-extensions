const SERIES = [
  { id: 'americandad', title: 'American Dad', blog: 'https://veramericandadlatino.blogspot.com', ageRating: 16, tags: ['Animación', 'Comedia'] },
  { id: 'padredefamilia', title: 'Padre de familia', blog: 'https://verpadredefamiliagratis.blogspot.com', aliases: ['Family Guy'], ageRating: 16, tags: ['Animación', 'Comedia'] },
  { id: 'malcolm', title: 'Malcolm el de en medio', blog: 'https://vermalcolmeldeenmediogratis.blogspot.com', aliases: ['Malcolm in the Middle'], ageRating: 0, tags: ['Comedia'] },
  { id: 'cleveland', title: 'The Cleveland Show', blog: 'https://vertheclevelandshowgratis.blogspot.com', ageRating: 16, tags: ['Animación', 'Comedia'] },
];

const BROWSER = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Accept-Language': 'es' };

const VOE_MARKERS = ['@$', '^^', '~@', '%?', '*~', '!!', '#&'];

const PER_PAGE = 150;

function unpack(source) {
  const match = /\}\s*\(\s*'([\s\S]*?)',\s*(\d+),\s*(\d+),\s*'([\s\S]*?)'\.split\('\|'\)/.exec(source);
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

function folded(text) {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function seriesOf(id) {
  const series = SERIES.find((s) => s.id === id);
  if (!series) throw new Error(`Animaceries: no series ${id}`);
  return series;
}

function text(html) {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
}

function streamtapeAddress(html) {
  const pattern = /getElementById\('robotlink'\)\.innerHTML\s*=\s*(['"])([^'"]*)\1\s*\+\s*(?:''\s*\+\s*)?\(\s*(['"])([^'"]+)\3\s*\)((?:\.substring\(\d+\))+)/g;
  let tape = null;
  let found;
  while ((found = pattern.exec(html))) tape = found;
  if (!tape) return '';
  const cut = (tape[5].match(/\d+/g) || []).reduce((sum, n) => sum + Number(n), 0);
  return (tape[2] + tape[4].slice(cut)).replace(/^\/\//, 'https://');
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.covers = new Map();
    this.episodes = new Map();
  }

  getSourceFeeds() {
    return [{ id: 'all', name: 'Series' }];
  }

  async getSearchResults(request, metadata) {
    if (metadata && metadata.page > 1) return { results: [] };
    const query = folded((request && request.title) || '').trim();
    const shown = SERIES.filter((s) => !query || folded([s.title].concat(s.aliases || []).join(' ')).includes(query));
    const results = [];
    for (const s of shown) results.push({ mangaId: s.id, title: s.title, image: await this.cover(s), ageRating: s.ageRating, medium: 'anime' });
    return { results };
  }

  async getMangaDetails(mangaId) {
    const series = seriesOf(mangaId);
    const feed = await this.json(`${series.blog}/feeds/posts/default?alt=json&max-results=1`);
    return {
      mangaInfo: {
        title: series.title,
        image: await this.cover(series),
        desc: `${text(feed.feed.subtitle && feed.feed.subtitle.$t) || series.title}. Doblaje latino.`,
        status: 'UNKNOWN',
        ageRating: series.ageRating,
        tags: series.tags,
        webURL: `${series.blog}/`,
        medium: 'anime',
      },
    };
  }

  async getChapters(mangaId) {
    const series = seriesOf(mangaId);
    const kept = this.episodes.get(mangaId);
    if (kept && Date.now() - kept.at < 600000) return kept.list;
    const list = [];
    for (let start = 1; start < 3000; start += PER_PAGE) {
      const feed = await this.json(`${series.blog}/feeds/pages/default?alt=json&max-results=${PER_PAGE}&start-index=${start}`);
      const entries = feed.feed.entry || [];
      for (const entry of entries) {
        const where = /Temporada\s+(\d+)\s+(?:Episodio|Cap[ií]tulo)\s+(\d+)/i.exec(entry.title.$t);
        const link = (entry.link || []).find((l) => l.rel === 'alternate');
        if (!where || !link) continue;
        const season = +where[1];
        const episode = +where[2];
        const heading = /<h[1-3][^>]*>([^<]{2,160})<\/h[1-3]>/.exec(entry.content.$t);
        const named = heading ? text(heading[1]).replace(/^T\d+\s*[.\s]\s*E\d+\s*-\s*/i, '') : '';
        const id = link.href.replace(/^https?:\/\/[^/]+/, '');
        list.push({
          id,
          chapterId: id,
          name: named ? `Episodio ${episode}: ${named}` : `Episodio ${episode}`,
          number: episode,
          season,
          seasonName: `Temporada ${season}`,
          time: Date.parse(entry.published.$t) || undefined,
        });
      }
      if (entries.length < PER_PAGE) break;
    }
    list.sort((a, b) => +b.season - +a.season || b.number - a.number);
    this.episodes.set(mangaId, { at: Date.now(), list });
    return list;
  }

  async getVideos(mangaId, chapterId) {
    const series = seriesOf(mangaId);
    const html = await this.get(`${series.blog}${chapterId}`);
    const listed = /var\s+urls\s*=\s*(\[[^\]]*\])/.exec(html);
    const all = listed ? JSON.parse(listed[1]) : (html.match(/<iframe[^>]+src="(https?:\/\/[^"]+)"/g) || []).map((m) => /src="([^"]+)"/.exec(m)[1]);
    const urls = all.filter((url) => !/^https?:\/\/(www\.)?mega\.nz\//.test(url));
    const found = await Promise.all(urls.map((url) => this.extract(url).catch(() => null)));
    const videos = found.filter((v) => v && /^https?:\/\//.test(v.url));
    if (videos.length) return videos;
    if (!urls.length) {
      throw new Error(all.length ? 'Animaceries: this episode is only on MEGA, which no player opens' : 'Animaceries: this episode lists no servers');
    }
    return urls.map((url) => ({ url, type: 'embed', quality: (/^https?:\/\/([^/]+)/.exec(url) || [])[1], server: (/^https?:\/\/([^/]+)/.exec(url) || [])[1] }));
  }

  async extract(url) {
    const host = (/^https?:\/\/([^/]+)/.exec(url) || [])[1] || '';
    const origin = `https://${host}/`;
    let html = await this.get(url, { Referer: origin });
    if (/voe\.sx/.test(host)) {
      const redirect = /window\.location\.href\s*=\s*'([^']+)'/.exec(html);
      if (redirect) html = await this.get(redirect[1], { Referer: origin });
      const json = /<script type="application\/json">([\s\S]*?)<\/script>/.exec(html);
      return { url: voeSource(JSON.parse(json[1])[0]), server: 'VOE', quality: 'VOE, Latino', headers: { Referer: origin } };
    }
    if (/dood|ds2play|ds2video|d000|playmogo/.test(host)) {
      const pass = /\/pass_md5\/([^']+)'/.exec(html);
      const token = pass[1].split('/').pop();
      const base = String(await this.get(`${origin}pass_md5/${pass[1]}`, { Referer: origin })).trim();
      if (!/^https?:\/\//.test(base)) return null;
      return { url: `${base}1234567890?token=${token}&expiry=${Date.now()}`, server: 'DoodStream', quality: 'DoodStream, Latino', headers: { Referer: origin } };
    }
    return this.extractExtra(url);
  }

  async extractExtra(rawUrl, suffix = '') {
    const cleanUrl = String(rawUrl || '').replace(/^http:/, 'https:');
    const host = ((/^https?:\/\/([^/]+)/.exec(cleanUrl) || [])[1] || '').toLowerCase();
    if (!host) return null;
    const origin = `https://${host}/`;
    const tag = (name) => (suffix ? `${name} ${suffix}` : name);
    const extra = suffix ? { lang: suffix } : {};
    if (/vidara|vabiou/.test(host)) {
      const fc = /\/(?:e|v|d)\/([A-Za-z0-9_-]+)/.exec(cleanUrl);
      if (!fc) return null;
      const res = await this.requests.schedule(
        App.createRequest({
          url: `https://${host}/api/stream`,
          method: 'POST',
          body: JSON.stringify({ filecode: fc[1], device: 'desktop' }),
          headers: { ...(typeof BROWSER === 'object' ? BROWSER : {}), 'Content-Type': 'application/json', Origin: `https://${host}`, Referer: cleanUrl },
        })
      );
      const data = JSON.parse(String(res.data || '{}'));
      return data && /^https?:\/\//.test(data.streaming_url)
        ? { url: data.streaming_url, quality: tag('Vidara'), server: 'Vidara', ...extra, headers: { Referer: origin } }
        : null;
    }
    const isHlsHost = /(^|\.)(vidhide\w*\.com|filelions\.|earnvids\.|mivalyo\.|dingtezuni\.|movearnpre\.|smoothpre\.|dhtpre\.|peytonepre\.|ryderjet\.|morencius\.|minochinos\.|vibuxer\.|savefiles\.|streamwish\.|strwish\.|wishembed\.|filemoon\w*\.|filemooon\.|moonplayer\.)/.test(host);
    const isTape = /(^|\.)(streamtape\.|stp\.|stape\.|shavetape\.)/.test(host);
    const isUqload = /(^|\.)uqload\./.test(host);
    const isMp4 = /(^|\.)mp4upload\.com$/.test(host);
    const isMixDrop = /(^|\.)mi?xdrop\./.test(host);
    const isDood = /(^|\.)(dood\w*\.|ds2play\.|ds2video\.|d000\w*\.|playmogo\.)/.test(host);
    const isVidoza = /(^|\.)vidoza\./.test(host);
    const isGood = /(^|\.)goodstream\./.test(host);
    if (!(isHlsHost || isTape || isUqload || isMp4 || isMixDrop || isDood || isVidoza || isGood)) return null;
    const html = await this.get(cleanUrl);
    if (isHlsHost) {
      const code = (typeof unpack === 'function' ? unpack(html) : '') || html;
      const hls =
        /"hls4"\s*:\s*"([^"]+)"/.exec(code) ||
        /"hls2"\s*:\s*"(https?:[^"]+)"/.exec(code) ||
        /"hls3"\s*:\s*"(https?:[^"]+)"/.exec(code) ||
        /file\s*:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(code);
      if (!hls) return null;
      const stream = hls[1].replace(/\\\//g, '/');
      const label = /filelions/.test(host) ? 'FileLions' : /filemoon|filemooon/.test(host) ? 'Filemoon' : /wish/.test(host) ? 'StreamWish' : 'VidHide';
      return { url: stream.startsWith('/') ? `https://${host}${stream}` : stream, quality: tag(label), server: label, ...extra, headers: { Referer: origin } };
    }
    if (isTape) {
      const part = streamtapeAddress(html);
      return part ? { url: part, type: 'mp4', quality: tag('StreamTape'), server: 'StreamTape', ...extra, headers: { Referer: origin } } : null;
    }
    if (isUqload) {
      const code = (typeof unpack === 'function' ? unpack(html) : '') || html;
      const src = /file\s*:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(code) || /sources\s*:\s*\[\s*(?:\{\s*file\s*:\s*)?"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(code);
      return src ? { url: src[1], quality: tag('Uqload'), server: 'Uqload', ...extra, headers: { Referer: origin } } : null;
    }
    if (isMp4) {
      const src = /src\s*:\s*"([^"]+\.mp4[^"]*)"/.exec(html) || /<video[^>]*\ssrc="(https?:[^"]+\.mp4[^"]*)"/.exec(html);
      return src ? { url: src[1], quality: tag('Mp4Upload'), server: 'Mp4Upload', ...extra, headers: { Referer: origin } } : null;
    }
    if (isMixDrop) {
      const code = (typeof unpack === 'function' ? unpack(html) : '') || html;
      const wurl = /MDCore\.wurl\s*=\s*"([^"]+)"/.exec(code);
      return wurl ? { url: wurl[1].replace(/^\/\//, 'https://'), quality: tag('MixDrop'), server: 'MixDrop', ...extra, headers: { ...BROWSER, Referer: origin } } : null;
    }
    if (isDood) {
      const pass = /\/pass_md5\/([^']+)'/.exec(html);
      if (!pass) return null;
      const token = pass[1].split('/').pop();
      const base = String(await this.get(`${origin}pass_md5/${pass[1]}`)).trim();
      return /^https?:\/\//.test(base) ? { url: `${base}1234567890?token=${token}&expiry=${Date.now()}`, quality: tag('DoodStream'), server: 'DoodStream', ...extra, headers: { Referer: origin } } : null;
    }
    if (isVidoza) {
      const src = /sourcesCode\s*:\s*\[\s*\{\s*src\s*:\s*"(https?:[^"]+\.mp4[^"]*)"/.exec(html) || /<source[^>]+src="(https?:[^"]+\.mp4[^"]*)"/.exec(html);
      return src ? { url: src[1], quality: tag('Vidoza'), server: 'Vidoza', ...extra, headers: { Referer: origin } } : null;
    }
    if (isGood) {
      const src = /file\s*:\s*"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(html);
      return src ? { url: src[1], quality: tag('GoodStream'), server: 'GoodStream', ...extra, headers: { Referer: origin } } : null;
    }
    return null;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async cover(series) {
    if (!this.covers.has(series.id)) {
      this.covers.set(series.id, this.json(`${series.blog}/feeds/posts/default?alt=json&max-results=1`).then((feed) => {
        const entry = (feed.feed.entry || [])[0];
        const thumb = entry && entry.media$thumbnail && entry.media$thumbnail.url;
        if (thumb) return thumb.replace(/\/s\d+(-c)?\//, '/s600/').replace(/=s\d+(-c)?$/, '=s600');
        const img = entry && /<img[^>]+src="(https?:[^"]+)"/.exec(entry.content.$t);
        return img ? img[1] : undefined;
      }).catch(() => undefined));
    }
    return this.covers.get(series.id);
  }

  async json(url) {
    return JSON.parse(await this.get(url, { Accept: 'application/json' }));
  }

  async get(url, headers = {}) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html', ...BROWSER, ...headers } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`Animaceries: HTTP ${response.status} from ${url}`);
    return String(response.data);
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /^https?:\/\/image\.tmdb\.org\/t\/p\/(w\d+|original)\//.test(u),
      low: (u, kind) => {
        const have = /\/t\/p\/w(\d+)\//.exec(u);
        const want = kind === 'backdrop' ? 780 : 185;
        return have && Number(have[1]) <= want ? u : u.replace(/\/t\/p\/(w\d+|original)\//, '/t/p/w' + want + '/');
      },
    },
  ];
  const hostOf = (u) => (/^https?:\/\/([^/?#]+)/i.exec(u) || [])[1];
  const made = new Set();
  const swap = (url, level, kind) => {
    if (typeof url !== 'string' || made.has(level + url)) return url;
    let out = url;
    for (const rule of RULES) {
      if (rule[level] && (!rule.hosts || rule.hosts.includes(hostOf(out))) && rule.match(out)) out = rule[level](out, kind);
    }
    if (out !== url) made.add(level + out);
    return out;
  };
  const resize = (item, level) => {
    if (!item) return item;
    const copy = Object.assign({}, item);
    if (copy.image) copy.image = swap(copy.image, level, 'image');
    if (copy.backdrop) copy.backdrop = swap(copy.backdrop, level, 'backdrop');
    return copy;
  };
  const wrap = (name, apply) => {
    const original = Source.prototype[name];
    Source.prototype[name] = async function (...args) {
      const result = await original.apply(this, args);
      const level = App.getSourceSetting('coverQuality');
      return result && (level === 'low' || level === 'high') ? apply(result, level) : result;
    };
  };
  wrap('getSearchResults', (result, level) =>
    Array.isArray(result.results) ? Object.assign({}, result, { results: result.results.map((item) => resize(item, level)) }) : result);
  wrap('getMangaDetails', (result, level) =>
    result.mangaInfo ? Object.assign({}, result, { mangaInfo: resize(result.mangaInfo, level) }) : result);
})();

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
