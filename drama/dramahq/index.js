const SITE = 'https://dramahq.tv';
const API = SITE + '/api/v1';
const ASIA = 'KR,CN,JP,TH,TW,HK';
const ASIAN_COUNTRY = /\b(KR|CN|JP|TH|TW|HK|PH|VN|ID|MY|SG)\b/;
const ASIAN_LANGUAGE = /^(ko|zh|cn|ja|th|tl|vi|id|ms)$/;

const FEEDS = [
  { id: 'trending', name: 'Trending Drama', home: ['dramaTop10', 'trendingKdrama', 'trendingCdrama', 'thaiAndTaiwanese', 'trendingJdrama'] },
  { id: 'kdrama', name: 'Korean Drama', query: 'types=tv&countries=KR&includeGenres=18&sort=popularity' },
  { id: 'kdrama-top', name: 'Top Rated Korean', query: 'types=tv&countries=KR&includeGenres=18&sort=rating' },
  { id: 'cdrama', name: 'Chinese Drama', query: 'types=tv&countries=CN&includeGenres=18&excludeGenres=16&sort=popularity' },
  { id: 'jdrama', name: 'Japanese Drama', query: 'types=tv&countries=JP&includeGenres=18&excludeGenres=16&sort=popularity' },
  { id: 'thai', name: 'Thai Series', query: 'types=tv&countries=TH&includeGenres=18&sort=popularity' },
  { id: 'movies', name: 'Asian Films', query: `types=movie&countries=${ASIA}&sort=popularity` },
];

const GENRES = [
  ['18', 'Drama'],
  ['35', 'Comedy'],
  ['10759', 'Action & Adventure'],
  ['80', 'Crime'],
  ['9648', 'Mystery'],
  ['10765', 'Sci-Fi & Fantasy'],
  ['10751', 'Family'],
  ['10768', 'War & Politics'],
];

const OTHER_SUBTITLES = ['es', 'pt', 'fr', 'id', 'ar', 'th', 'vi'];

function clean(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function refOf(mangaId) {
  const m = /^(tv|movie)-(\d+)$/.exec(String(mangaId || ''));
  if (!m) throw new Error('DramaHQ: unknown title id ' + mangaId);
  return { type: m[1], id: m[2] };
}

function poster(url) {
  return String(url || '').replace(/\/t\/p\/w\d+\//, '/t/p/w342/');
}

function absolute(url) {
  const text = String(url || '');
  if (text.charAt(0) === '/') return SITE + text;
  return /^https:\/\//.test(text) ? text : '';
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 4 } });
    this.cache = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async json(path, keep) {
    const hit = this.cache.get(path);
    if (hit && Date.now() - hit.at < keep) return hit.value;
    let response = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await this.requests.schedule(
          App.createRequest({ url: `${API}${path}`, method: 'GET', headers: { Accept: 'application/json', Referer: `${SITE}/` } })
        );
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        if (attempt) throw new Error('DramaHQ did not answer in time, try again');
        continue;
      }
      if (response.status < 500 && response.status !== 429) break;
    }
    if (response.status === 429) throw new Error('DramaHQ asks to slow down (HTTP 429), try again in a minute');
    if (response.status === 404) throw new Error('DramaHQ: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`DramaHQ: HTTP ${response.status}`);
    let value;
    try {
      value = JSON.parse(String(response.data || ''));
    } catch (e) {
      throw new Error('DramaHQ: the answer was not data');
    }
    if (keep) {
      this.cache.set(path, { at: Date.now(), value });
      if (this.cache.size > 40) this.cache.delete(this.cache.keys().next().value);
    }
    return value;
  }

  cards(list, seen) {
    const out = [];
    for (const item of list || []) {
      const type = item && item.mediaType === 'movie' ? 'movie' : 'tv';
      const id = item && item.id;
      const title = clean(item && item.title);
      if (!id || !title) continue;
      const key = `${type}-${id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const card = { mangaId: key, title, image: poster(item.posterSm || item.poster), summary: clean(item.overview), medium: 'anime' };
      if (item.year) card.year = String(item.year);
      out.push(card);
    }
    return out;
  }

  async getSearchTags() {
    return GENRES.map(([id, label]) => ({ id, label }));
  }

  async getSearchResults(request, metadata) {
    const title = clean(request && request.title);
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const genres = ((request && request.includedTags) || []).map((t) => String((t && t.id) || '')).filter((id) => /^\d+$/.test(id));
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    if (!title && !genres.length && feed.home) {
      const home = await this.json('/catalog/home', 600000);
      const seen = new Set();
      const results = [];
      for (const name of feed.home) results.push(...this.cards(home && home[name], seen));
      return { results };
    }
    let path;
    if (title) path = `/catalog/search?q=${encodeURIComponent(title)}&page=${page}`;
    else if (genres.length) path = `/catalog/discover?scope=global&types=tv&countries=${ASIA}&includeGenres=${genres.join(',')}&sort=popularity&page=${page}`;
    else path = `/catalog/discover?scope=global&${feed.query}&page=${page}`;
    const data = await this.json(path, 300000);
    const found = (data && data.results) || [];
    const asian = (i) => !!i && (ASIAN_LANGUAGE.test(String(i.originalLanguage || '')) || ASIAN_COUNTRY.test(String(i.originCountry || '')));
    const listed = title ? found.filter(asian).concat(found.filter((i) => !asian(i))) : found;
    const results = this.cards(listed, new Set());
    const pages = (data && data.totalPages) || 0;
    return { results, metadata: page < pages && results.length ? { page: page + 1 } : undefined };
  }

  async detail(ref) {
    return this.json(`/catalog/detail/${ref.type}/${ref.id}`, 120000);
  }

  async getMangaDetails(mangaId) {
    const ref = refOf(mangaId);
    const d = await this.detail(ref);
    if (!d || !d.title) throw new Error('DramaHQ: title not found');
    const status = clean(d.status);
    const done = ref.type === 'movie' || /ended|canceled|cancelled/i.test(status);
    const names = (list) => (list || []).map((p) => clean(p && p.name)).filter(Boolean);
    const lines = [clean(d.overview)];
    if (clean(d.originalTitle) && clean(d.originalTitle) !== clean(d.title)) lines.push(`Original title: ${clean(d.originalTitle)}`);
    const info = {
      title: clean(d.title),
      image: String(d.poster || ''),
      desc: lines.filter(Boolean).join('\n\n') || undefined,
      author: names(d.directors).concat(names(d.createdBy)).slice(0, 3).join(', ') || undefined,
      status: done ? 'COMPLETED' : 'ONGOING',
      completed: done,
      tags: names(d.genres),
      webURL: absolute(d.detailUrl) || SITE,
      medium: 'anime',
    };
    if (d.year) info.year = String(d.year);
    if (d.backdrop) info.banner = String(d.backdrop);
    if (Number(d.rating) > 0) info.rating = Number(d.rating);
    const cast = (d.cast || []).slice(0, 20).filter((p) => p && p.name).map((p) => {
      const person = { name: clean(p.name) };
      if (p.profile) person.image = String(p.profile);
      if (p.character) person.role = clean(p.character);
      return person;
    });
    if (cast.length) info.cast = cast;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const ref = refOf(mangaId);
    const d = await this.detail(ref);
    if (ref.type === 'movie') {
      const row = { id: 'movie', chapterId: 'movie', name: 'Full film', number: 1 };
      if (d.runtimeMin > 0) row.duration = d.runtimeMin * 60;
      return [row];
    }
    const seasons = (d.seasons || []).map((s) => Number(s && s.seasonNumber)).filter((n) => n > 0);
    if (!seasons.length) seasons.push(1);
    const several = seasons.length > 1;
    const loaded = [];
    for (let at = 0; at < seasons.length; at += 4) {
      loaded.push(...(await Promise.all(seasons.slice(at, at + 4).map((n) => this.json(`/catalog/tv/${ref.id}/season/${n}`, 120000)))));
    }
    const rows = [];
    let number = 0;
    loaded.forEach((season, index) => {
      const n = seasons[index];
      for (const e of (season && season.episodes) || []) {
        const ep = Number(e && e.episodeNumber);
        if (!ep || e.isLocked || (e.releaseStatus && e.releaseStatus !== 'released')) continue;
        number++;
        const id = `s${n}e${ep}`;
        const named = clean(e.name);
        const label = !named || /^episode \d+$/i.test(named) ? `Episode ${ep}` : `Episode ${ep}: ${named}`;
        const row = { id, chapterId: id, name: several ? `S${n} ${label}` : label, number: several ? number : ep };
        if (several) {
          row.season = n;
          row.seasonName = `Season ${n}`;
        }
        if (e.runtime > 0) row.duration = e.runtime * 60;
        if (e.still) row.thumbnail = String(e.still);
        if (clean(e.overview)) row.summary = clean(e.overview);
        const time = Date.parse(e.airDate || '');
        if (time) row.time = time;
        rows.push(row);
      }
    });
    if (!rows.length) throw new Error('DramaHQ: no episode of this title is out yet');
    return rows.reverse();
  }

  playable(data) {
    return ((data && data.audioLanguageGroups) || []).some((g) => ((g && g.servers) || []).some((s) => s && (s.format === 'hls' || s.format === 'mp4')));
  }

  async lookup(path) {
    let last = null;
    const warm = async () => {
      const data = await this.json(`/extract/warm/${path}`, 0);
      if (data && data.locked) throw new Error('DramaHQ: this episode is not out yet');
      if (data && data.warm !== false && data.payload) last = data.payload;
      return this.playable(last);
    };
    if (await warm()) return last;
    let finished = false;
    const done = () => {
      finished = true;
    };
    const url = `${API}/extract/stream/${path}`;
    this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/event-stream', Referer: `${SITE}/` } })).then(done, done);
    const started = Date.now();
    while (Date.now() - started < 30000) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const over = finished;
      if (await warm()) return last;
      if (over) break;
    }
    if (last) return last;
    throw new Error(finished ? 'DramaHQ has no stream for this one yet' : 'DramaHQ is still looking for this one, try again in a minute');
  }

  subtitles(tracks) {
    const out = [];
    const count = {};
    const wanted = ['en'].concat(OTHER_SUBTITLES);
    for (const language of wanted) {
      for (const t of tracks || []) {
        if (!t || String(t.language || '').split('-')[0] !== language) continue;
        const url = absolute(t.src);
        if (!url || (count[language] || 0) >= (language === 'en' ? 3 : 1)) continue;
        count[language] = (count[language] || 0) + 1;
        out.push({ url, label: clean(t.label) || language, language, format: 'vtt' });
      }
    }
    return out;
  }

  async getVideos(mangaId, chapterId) {
    const ref = refOf(mangaId);
    let path = `movie/${ref.id}`;
    if (ref.type === 'tv') {
      const m = /^s(\d+)e(\d+)$/.exec(String(chapterId || ''));
      if (!m) throw new Error('DramaHQ: unknown episode id ' + chapterId);
      path = `tv/${ref.id}/${m[1]}/${m[2]}`;
    }
    const data = await this.lookup(path);
    const subtitles = this.subtitles(data && data.subtitleTracks);
    const found = [];
    for (const group of (data && data.audioLanguageGroups) || []) {
      const language = clean(group && group.language) || 'Unknown';
      const original = !!group.isOriginal;
      const english = /^english/i.test(language);
      for (const server of group.servers || []) {
        const format = String((server && server.format) || '');
        if (format !== 'hls' && format !== 'mp4') continue;
        const url = absolute(server.directCdnUrl) || absolute(server.streamUrl);
        if (!url) continue;
        const best = (server.qualities || []).map((q) => clean(q && q.quality)).find((q) => /^\d+p$/.test(q));
        const height = format === 'mp4' && best ? best : 'Auto';
        const video = {
          url,
          type: format,
          quality: original ? `${height} Sub` : english ? `${height} Dub` : height,
          server: `${clean(server.server) || 'DramaHQ'} ${language}`,
        };
        if (subtitles.length) video.subtitles = subtitles;
        const rank = (original ? 0 : english ? 1 : 2) * 10 + (format === 'hls' ? 0 : 1);
        found.push({ rank, video });
      }
    }
    found.sort((a, b) => a.rank - b.rank);
    if (!found.length) {
      const any = ((data && data.audioLanguageGroups) || []).length;
      throw new Error(any ? 'DramaHQ only has a DASH stream for this one, which this player cannot open' : 'DramaHQ has no stream for this one yet');
    }
    return found.map((f) => f.video);
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }
}

(function dropBadCovers() {
  const proto = Source.prototype;
  const inner = proto.getSearchResults;
  if (typeof inner !== 'function') return;
  proto.getSearchResults = async function () {
    const out = await inner.apply(this, arguments);
    const list = Array.isArray(out) ? out : out && out.results;
    if (Array.isArray(list)) list.forEach((m) => { if (m && !/^https?:\/\//.test(String(m.image || ''))) delete m.image; });
    return out;
  };
})();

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
      high: (u, kind) => {
        if (/\/t\/p\/original\//.test(u)) return u;
        const have = Number(/\/t\/p\/w(\d+)\//.exec(u)[1]);
        return kind === 'backdrop' || have >= 780 ? u : u.replace(/\/t\/p\/w\d+\//, '/t/p/w780/');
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
