const API = 'https://api.kaizoku.site/api';
const SITE = 'https://itasha.live';
const PAGE = 20;
const CALL_LIMIT_MS = 25000;
const GRACE_MS = 4000;

const FEEDS = [
  { id: 'trending', name: 'Trending', path: '/catalog/trending', extra: 'window=day' },
  { id: 'airing', name: 'Airing Now', path: '/catalog/airing' },
  { id: 'popular', name: 'Popular', discover: 'sort=POPULARITY_DESC' },
  { id: 'season', name: 'Popular This Season', path: '/catalog/popular-this-season' },
  { id: 'finished', name: 'Completed Series', discover: 'sort=POPULARITY_DESC&status=FINISHED' },
  { id: 'movies', name: 'Movies', discover: 'sort=POPULARITY_DESC&format=MOVIE' },
];

const GENRES = [
  'Action', 'Adventure', 'Boys Love', 'Comedy', 'Drama', 'Ecchi', 'Erotica', 'Fantasy', 'Girls Love', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological',
  'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Suspense', 'Thriller',
];

const PROVIDERS = [
  { alias: 'manu', server: 'Megaplay', dub: true },
  { alias: 'uwu', server: null, dub: false },
  { alias: 'nami', server: 'MMani', dub: false },
  { alias: 'para', server: 'AnimeParadise', dub: false },
];

const STATUS = { RELEASING: 'ONGOING', FINISHED: 'COMPLETED', NOT_YET_RELEASED: 'UNKNOWN', CANCELLED: 'CANCELLED', HIATUS: 'HIATUS' };
const FORMAT = { TV: 'TV', TV_SHORT: 'Short', MOVIE: 'Movie', SPECIAL: 'Special', OVA: 'OVA', ONA: 'ONA', MUSIC: 'Music' };
const LANG = {
  english: 'en', japanese: 'ja', indonesian: 'id', thai: 'th', portuguese: 'pt', spanish: 'es', arabic: 'ar', french: 'fr', german: 'de', italian: 'it', russian: 'ru', chinese: 'zh',
  korean: 'ko', vietnamese: 'vi', turkish: 'tr', malay: 'ms', polish: 'pl', dutch: 'nl', hindi: 'hi',
};
const EXPLICIT_TAGS = ['group sex', 'public sex', 'anal sex', 'sex toys', 'ahegao', 'cunnilingus', 'fellatio', 'paizuri', 'masturbation', 'rimjob', 'gangbang'];

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function titleOf(row) {
  const t = row.title || {};
  return clean(t.primary || t.english || t.romaji || t.native);
}

function ratingOf(row) {
  const genres = (row.genres || []).map((g) => String(g).toLowerCase());
  let age = 0;
  if (genres.indexOf('ecchi') >= 0) age = 16;
  if (row.isAdult === true || genres.indexOf('hentai') >= 0 || genres.indexOf('erotica') >= 0) age = 18;
  const tags = (row.tags || []).map((t) => String(t).toLowerCase());
  if (tags.some((t) => EXPLICIT_TAGS.indexOf(t) >= 0)) age = 18;
  return age;
}

function coverOf(url, large) {
  const u = String(url || '');
  if (!/^https?:\/\//.test(u)) return undefined;
  if (/s4\.anilist\.co\/.*\/cover\/(?:medium|large)\//.test(u)) return u.replace(/\/cover\/(?:medium|large)\//, large && /\.jpe?g$/i.test(u) ? '/cover/large/' : '/cover/medium/');
  return large ? u : u.replace(/(cdn\.myanimelist\.net\/images\/[^?]*\d)l(\.(?:jpg|webp|png))$/, '$1$2');
}

function languageCode(label) {
  const first = clean(label).toLowerCase().split(/[^a-z]+/)[0];
  return LANG[first] || undefined;
}

function streamHeaders(data, source) {
  const out = {};
  const put = (h) => {
    if (!h || typeof h !== 'object') return;
    Object.keys(h).forEach((k) => {
      const key = k.toLowerCase();
      if (key === 'user-agent' || key === 'cookie') return;
      if (typeof h[k] === 'string' && h[k]) out[k] = h[k];
    });
  };
  put(data && data.headers);
  try {
    const part = String((source && source.proxiedUrl) || '').split('/').pop().replace(/\.(m3u8|mp4)$/, '').split('.')[0];
    if (part) {
      const payload = JSON.parse(App.base64Decode(part.replace(/-/g, '+').replace(/_/g, '/')));
      put(payload && payload.headers);
    }
  } catch (e) {
  }
  return out;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.details = new Map();
    this.episodes = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: g, label: g }));
  }

  async api(path, params) {
    const query = params ? `?${qs(params)}` : '';
    const response = await this.requests.schedule(App.createRequest({ url: `${API}${path}${query}`, method: 'GET', headers: { Accept: 'application/json' } }));
    let body = null;
    try {
      body = JSON.parse(response.data);
    } catch (e) {
      body = null;
    }
    if (response.status === 429) throw new Error('Itasha is rate limiting requests, try again in a minute');
    if (response.status < 200 || response.status >= 300 || !body || body.success === false) {
      const reason = body && body.error ? (typeof body.error === 'string' ? body.error : body.error.message || body.error.name) : '';
      throw new Error(`Itasha: HTTP ${response.status}${reason ? ` (${clean(reason).slice(0, 120)})` : ''}`);
    }
    return body.data;
  }

  card(row) {
    const format = FORMAT[row.format] || '';
    const card = {
      mangaId: String(row.id),
      title: titleOf(row),
      image: coverOf(row.posterUrl, false),
      medium: 'anime',
      webURL: `${SITE}/anime/${row.slug || row.id}`,
      tags: Array.isArray(row.genres) ? row.genres.map(String) : [],
      summary: [format, row.year ? String(row.year) : '', row.episodeCount ? `${row.episodeCount} ep` : ''].filter(Boolean).join(', ') || undefined,
      ageRating: ratingOf(row),
    };
    return card;
  }

  async getSearchResults(request, metadata) {
    const query = clean(request && request.title);
    const page = (metadata && Number(metadata.page)) || 1;
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const tagId = included.length ? String(included[0].id || included[0]) : '';
    const genre = GENRES.find((g) => g === tagId || g.toLowerCase() === tagId.toLowerCase());
    if (tagId && !genre) return { results: [], metadata: undefined };
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];

    let data;
    if (query) {
      data = await this.api('/catalog/search', { kind: 'anime', q: query, page: String(page) });
    } else if (genre) {
      data = await this.api('/catalog/discover', { kind: 'anime', page: String(page), sort: 'POPULARITY_DESC', genres: genre });
    } else if (feed.discover) {
      data = await this.api('/catalog/discover', Object.assign({ kind: 'anime', page: String(page) }, parseQuery(feed.discover)));
    } else {
      data = await this.api(feed.path, Object.assign({ kind: 'anime', page: String(page), perPage: String(PAGE) }, parseQuery(feed.extra || '')));
    }
    let rows = data && Array.isArray(data.results) ? data.results : [];
    if (query && genre) rows = rows.filter((r) => (r.genres || []).indexOf(genre) >= 0);
    const seen = new Set();
    const results = [];
    rows.forEach((row) => {
      const card = this.card(row);
      if (!row.id || !card.title || seen.has(card.mangaId)) return;
      seen.add(card.mangaId);
      results.push(card);
    });
    return { results, metadata: data && data.hasNextPage && rows.length ? { page: page + 1 } : undefined };
  }

  cached(map, key, load) {
    const hit = map.get(key);
    if (hit && Date.now() - hit.at < 300000) return hit.promise;
    const promise = load();
    map.set(key, { at: Date.now(), promise });
    promise.catch(() => map.delete(key));
    return promise;
  }

  detail(id) {
    return this.cached(this.details, String(id), () => this.api(`/catalog/anime/${encodeURIComponent(String(id))}`));
  }

  episodeList(id) {
    return this.cached(this.episodes, String(id), async () => {
      const list = await this.api(`/catalog/anime/${encodeURIComponent(String(id))}/episodes`);
      return Array.isArray(list) ? list : [];
    });
  }

  async getMangaDetails(mangaId) {
    const d = await this.detail(mangaId);
    const studios = (d.studios || []).map((s) => clean(s && s.name)).filter(Boolean);
    const alt = [clean(d.title && d.title.english), clean(d.title && d.title.romaji), clean(d.title && d.title.native)].filter((t) => t && t !== titleOf(d));
    const info = {
      title: titleOf(d),
      image: coverOf(d.posterUrl, true),
      desc: [String(d.overview || '').replace(/\r\n?/g, '\n').trim(), alt.length ? `Also known as: ${alt.filter((t, i) => alt.indexOf(t) === i).join(' / ')}` : ''].filter(Boolean).join('\n\n') || undefined,
      author: studios.length ? studios.slice(0, 3).join(', ') : undefined,
      tags: (d.genres || []).map(String),
      status: STATUS[d.status] || 'UNKNOWN',
      completed: d.status === 'FINISHED',
      webURL: `${SITE}/anime/${d.slug || d.id}`,
      medium: 'anime',
      ageRating: ratingOf(d),
    };
    if (/^https?:\/\//.test(String(d.backdropUrl || ''))) info.banner = d.backdropUrl;
    const cast = [];
    (d.cast || []).forEach((c) => {
      const person = c && c.person;
      if (!person || !clean(person.name) || cast.length >= 24) return;
      const entry = { name: clean(person.name) };
      if (/^https?:\/\//.test(String(person.imageUrl || ''))) entry.image = person.imageUrl;
      const role = clean(c.character && c.character.name);
      if (role) entry.role = role;
      cast.push(entry);
    });
    if (cast.length) info.cast = cast;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const list = await this.episodeList(mangaId);
    const detail = await this.detail(mangaId).catch(() => null);
    const soon = Date.now() + 36 * 3600 * 1000;
    let lastDated = -1;
    list.forEach((e, i) => {
      if (e.airDate && Number.isFinite(Date.parse(e.airDate)) && Date.parse(e.airDate) <= soon) lastDated = i;
    });
    const trim = detail && detail.status === 'RELEASING' && lastDated >= 0;
    const chapters = [];
    const seen = new Set();
    list.forEach((e, i) => {
      const id = String(e.id || '');
      const number = Number(e.number);
      if (!id || !Number.isFinite(number) || seen.has(id)) return;
      if (trim && i > lastDated && !e.airDate) return;
      const aired = e.airDate ? Date.parse(e.airDate) : NaN;
      if (Number.isFinite(aired) && aired > soon) return;
      seen.add(id);
      const title = clean(e.title);
      const chapter = { id, chapterId: id, name: title ? `Episode ${number}: ${title}` : `Episode ${number}`, number };
      if (Number.isFinite(aired)) chapter.time = aired;
      if (title) chapter.title = title;
      if (/^https?:\/\//.test(String(e.imageUrl || ''))) chapter.thumbnail = e.imageUrl;
      const minutes = Number(e.runtimeMinutes);
      if (Number.isFinite(minutes) && minutes > 0) chapter.duration = Math.round(minutes * 60);
      const summary = clean(e.overview);
      if (summary) chapter.summary = summary;
      chapters.push(chapter);
    });
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  alive(url, headers) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        resolve(value);
      };
      setTimeout(() => finish(true), 5000);
      this.requests.schedule(App.createRequest({ url, method: 'GET', headers: Object.assign({ Accept: '*/*' }, headers || {}) })).then(
        (response) => finish(!(response.status >= 400)),
        () => finish(true),
      );
    });
  }

  async fromProvider(provider, category, episodeId, number, malId) {
    const params = { episodeId, category, episodeNumber: String(number) };
    if (malId) params.malId = String(malId);
    const data = await this.api(`/streams/anime/sources/${provider.alias}`, params);
    const sources = data && Array.isArray(data.sources) ? data.sources : [];
    const subtitles = [];
    if (category === 'sub') {
      (data.subtitles || []).forEach((t) => {
        if (!t || !/^https?:\/\//.test(String(t.url || ''))) return;
        const label = clean(t.lang) || 'Subtitles';
        const track = { url: t.url, label };
        const code = languageCode(label);
        if (code) track.language = code;
        subtitles.push(track);
      });
      subtitles.sort((a, b) => (b.language === 'en' ? 1 : 0) - (a.language === 'en' ? 1 : 0));
    }
    const word = category === 'dub' ? 'Dub' : 'Softsub';
    const entries = [];
    sources.forEach((s) => {
      if (!s || !/^https?:\/\//.test(String(s.url || ''))) return;
      const hls = s.isM3U8 === true || /\.m3u8(\?|$)/i.test(s.url) || s.type === 'hls';
      const mp4 = !hls && (s.type === 'mp4' || /\.mp4(\?|$)/i.test(s.url));
      if (!hls && !mp4) return;
      let height = /(\d{3,4})p/.exec(String(s.quality || ''));
      if (!height && provider.alias === 'nami') {
        try {
          const piece = String(s.url).split('/').slice(-2)[0];
          height = /(2160|1440|1080|720|480|360)p/.exec(App.base64Decode(piece));
        } catch (e) {
          height = null;
        }
      }
      const name = provider.server || clean(s.quality) || provider.alias;
      const video = {
        url: s.url,
        quality: `${height ? `${height[1]}p` : hls ? 'Auto' : 'Default'} ${word}`,
        server: name,
        type: hls ? 'hls' : 'mp4',
      };
      const headers = streamHeaders(data, s);
      if (Object.keys(headers).length) video.headers = headers;
      if (subtitles.length) video.subtitles = subtitles.slice(0, 12);
      entries.push(video);
    });
    const checked = await Promise.all(entries.map((v) => (v.type === 'hls' ? this.alive(v.url, v.headers) : true)));
    const out = entries.filter((v, i) => checked[i]);
    return out;
  }

  async getVideos(mangaId, chapterId) {
    const id = String(chapterId);
    const number = Number(id.split(':').pop());
    const list = await this.episodeList(mangaId).catch(() => []);
    const ep = list.find((e) => String(e.id) === id);
    const detail = await this.detail(mangaId).catch(() => null);
    const malId = detail && detail.malId;
    const categories = ['sub'];
    if (ep && ep.hasDub) categories.push('dub');
    const jobs = [];
    categories.forEach((category, ci) => {
      PROVIDERS.forEach((provider, pi) => {
        if (category === 'dub' && !provider.dub) return;
        const order = ci * PROVIDERS.length + pi;
        jobs.push(
          this.fromProvider(provider, category, id, Number.isFinite(number) ? number : ep && ep.number, malId).then(
            (videos) => ({ videos, order }),
            (error) => ({ error, videos: [], order }),
          ),
        );
      });
    });
    const answers = [];
    await new Promise((resolve) => {
      let finished = false;
      let started = false;
      let pending = jobs.length;
      const end = () => {
        if (finished) return;
        finished = true;
        resolve();
      };
      setTimeout(end, CALL_LIMIT_MS);
      jobs.forEach((job) => {
        job.then((answer) => {
          if (finished) return;
          answers.push(answer);
          pending -= 1;
          if (answer.videos.length && !started) {
            started = true;
            setTimeout(end, GRACE_MS);
          }
          if (pending <= 0) end();
        });
      });
    });
    const videos = [];
    answers.sort((a, b) => a.order - b.order).forEach((a) => a.videos.forEach((v) => videos.push(v)));
    if (!videos.length) {
      const limited = answers.some((a) => a.error && /rate limit/i.test(String(a.error.message)));
      if (limited) throw new Error('Itasha is rate limiting requests, try this episode again in a minute');
      throw new Error('Itasha has no stream for this episode yet: none of its providers listed one');
    }
    return videos;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }
}

function parseQuery(text) {
  const out = {};
  String(text || '')
    .split('&')
    .filter(Boolean)
    .forEach((pair) => {
      const i = pair.indexOf('=');
      out[pair.slice(0, i)] = pair.slice(i + 1);
    });
  return out;
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /cdn\.myanimelist\.net\/images\/(anime|manga)\/\d+\/\d+\.(jpg|webp)/.test(u),
      high: (u) => u.replace(/\/(\d+)\.(jpg|webp)/, '/$1l.$2'),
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
