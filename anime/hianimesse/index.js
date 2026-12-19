const SITE = 'https://hianimes.se';
const API = 'https://animehot.cc/api';
const PLAYER = 'https://zokoanime.video';
const PLAYER_KEY = 'otaku-embed-v1';
const PLAYER_HEADERS = { Referer: PLAYER + '/', Origin: PLAYER };
const PAGE_SIZE = 20;
const SEARCH_PAGE_SIZE = 50;
const RANGE = 100;
const CACHE_MS = 5 * 60 * 1000;
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const FEEDS = [
  { id: 'latest', name: 'Latest Episodes' },
  { id: 'popular', name: 'Most Popular' },
  { id: 'trending', name: 'Trending' },
  { id: 'airing', name: 'Airing Now' },
  { id: 'top', name: 'Top Rated' },
  { id: 'movies', name: 'Movies' },
  { id: 'added', name: 'Recently Added' },
];

const GENRES = [
  'Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Girls Love', 'Gourmet', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi',
  'Slice of Life', 'Sports', 'Supernatural', 'Suspense', 'Thriller',
];

function clean(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
}

function plain(value) {
  return clean(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function pathPiece(value) {
  let text = String(value);
  try {
    text = decodeURIComponent(text);
  } catch (e) {
    text = String(value);
  }
  return encodeURIComponent(text);
}

function slugOf(item) {
  if (!item) return '';
  if (item.slug) return String(item.slug);
  const list = Array.isArray(item.slugs) ? item.slugs : [];
  if (list[10]) return String(list[10]);
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i]) return String(list[i]);
  }
  return '';
}

function ageOf(item) {
  const genres = (Array.isArray(item.genres) ? item.genres : []).map((g) => clean(g).toLowerCase());
  const rating = clean(item.Rating).toLowerCase();
  if (genres.indexOf('hentai') >= 0 || genres.indexOf('erotica') >= 0 || /^rx\b/.test(rating)) return 18;
  if (genres.indexOf('ecchi') >= 0 || /^r\+/.test(rating)) return 16;
  return 0;
}

function titleOf(item) {
  return clean(item.title) || clean(item.English) || clean(item.alternateTitle) || clean(item.Japanese) || slugOf(item);
}

function statusOf(item) {
  const text = clean(item.Status).toLowerCase();
  if (text === 'currently airing' || text === 'releasing') return 'ONGOING';
  if (text === 'finished airing' || text === 'finished' || text === 'finsihed') return 'COMPLETED';
  return 'UNKNOWN';
}

function isUpcoming(item) {
  const text = clean(item.Status).toLowerCase();
  return text === 'not yet aired' || text === 'not_yet_released';
}

function card(item) {
  const slug = slugOf(item);
  const out = {
    mangaId: slug,
    title: titleOf(item),
    image: clean(item.image),
    tags: Array.isArray(item.genres) ? item.genres.map(clean).filter(Boolean) : [],
    ageRating: ageOf(item),
    medium: 'anime',
    webURL: `${SITE}/details/${slug}`,
  };
  return out;
}

function rankByTitle(rows, query) {
  const wanted = plain(query);
  const score = (row) => {
    const name = plain(titleOf(row));
    if (name === wanted) return 0;
    if (name.indexOf(wanted) === 0) return 1;
    if ((' ' + name + ' ').indexOf(' ' + wanted + ' ') >= 0) return 2;
    return 3;
  };
  return rows
    .map((row, index) => ({ row, index, rank: score(row) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((item) => item.row);
}

function base64Bytes(text) {
  const input = String(text).replace(/[^A-Za-z0-9+/]/g, '');
  const out = [];
  let bits = 0;
  let acc = 0;
  for (let i = 0; i < input.length; i++) {
    acc = (acc << 6) | B64.indexOf(input.charAt(i));
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 255);
      acc &= (1 << bits) - 1;
    }
  }
  return out;
}

const LABEL_LANGUAGES = {
  english: 'en', arabic: 'ar', chinese: 'zh', danish: 'da', dutch: 'nl', finnish: 'fi', french: 'fr', german: 'de', indonesian: 'id', italian: 'it', japanese: 'ja', korean: 'ko',
  norwegian: 'no', polish: 'pl', portuguese: 'pt', russian: 'ru', spanish: 'es', swedish: 'sv', thai: 'th', turkish: 'tr', vietnamese: 'vi', hindi: 'hi', hebrew: 'he', greek: 'el',
};

function languageOfLabel(label) {
  const word = String(label || '').toLowerCase().replace(/[^a-z ]/g, ' ').trim().split(/\s+/)[0];
  return LABEL_LANGUAGES[word] || '';
}

function readPlayerData(blob) {
  const bytes = base64Bytes(blob);
  let percent = '';
  for (let i = 0; i < bytes.length; i++) {
    const value = bytes[i] ^ PLAYER_KEY.charCodeAt(i % PLAYER_KEY.length);
    percent += '%' + (value < 16 ? '0' : '') + value.toString(16);
  }
  return JSON.parse(decodeURIComponent(percent));
}

function pickPlayerLink(list) {
  const links = Array.isArray(list) ? list : [];
  for (let i = 0; i < links.length; i++) {
    if (typeof links[i] === 'string' && links[i].indexOf(PLAYER + '/') === 0) return links[i];
  }
  return '';
}

function toMillis(range) {
  if (!range) return undefined;
  const start = Number(range.start);
  const end = Number(range.end);
  if (!isFinite(start) || !isFinite(end) || end <= start || start < 0) return undefined;
  return { start: Math.round(start * 1000), end: Math.round(end * 1000) };
}

class Source {
  constructor() {
    this.manager = App.createRequestManager({});
    this.details = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((feed) => ({ id: feed.id, name: feed.name }));
  }

  async getSearchTags() {
    return GENRES.map((name) => ({ id: name, label: name }));
  }

  async send(url, method, body, accept) {
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      let target = url;
      if (attempt > 0 && method === 'GET') target = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'r=1';
      try {
        const headers = { Accept: accept || 'application/json' };
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        const response = await this.manager.schedule(App.createRequest({ url: target, method, headers, body }));
        if (response.status >= 500 && attempt === 0) {
          lastError = new Error(`HTTP ${response.status}`);
          continue;
        }
        return response;
      } catch (error) {
        if (error && (error.kind === 'blocked' || error.kind === 'challenge' || /allowed hosts/i.test(String(error.message)))) throw error;
        lastError = error;
      }
    }
    throw lastError || new Error('HiAnimes did not answer');
  }

  async json(url, method, body) {
    const response = await this.send(url, method || 'GET', body === undefined ? undefined : JSON.stringify(body));
    if (response.status === 404) return { notFound: true };
    if (response.status < 200 || response.status >= 300) throw new Error(`HiAnimes answered HTTP ${response.status}`);
    try {
      return JSON.parse(response.data);
    } catch (error) {
      throw new Error('HiAnimes answered something other than JSON');
    }
  }

  async filterPage(options, page, limit) {
    const body = { page, limit: limit || PAGE_SIZE };
    Object.keys(options).forEach((key) => {
      const value = options[key];
      if (value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)) return;
      body[key] = value;
    });
    const data = await this.json(`${API}/filter`, 'POST', body);
    const rows = Array.isArray(data.results) ? data.results : [];
    return { rows, hasNext: page < (Number(data.totalPages) || 0) };
  }

  async feedPage(feed, page) {
    if (feed === 'popular') {
      const data = await this.json(`${API}/anime/popular?page=${page}&limit=${PAGE_SIZE}`);
      const meta = data.meta || {};
      return { rows: Array.isArray(data.animes) ? data.animes : [], hasNext: page < (Number(meta.totalPages) || 0) };
    }
    if (feed === 'trending') {
      const data = await this.json(`${API}/anime/trending?page=${page}&limit=${PAGE_SIZE}`);
      const rows = Array.isArray(data.animes) ? data.animes : [];
      return { rows, hasNext: rows.length >= PAGE_SIZE && page < 10 };
    }
    if (feed === 'latest') {
      const data = await this.json(`${API}/latest/episode?page=${page}&limit=${PAGE_SIZE}`);
      const rows = [];
      const seen = {};
      (Array.isArray(data.episodes) ? data.episodes : []).forEach((episode) => {
        const info = episode && episode.anime_info;
        const slug = slugOf(info);
        if (!slug || seen[slug]) return;
        seen[slug] = true;
        rows.push(info);
      });
      return { rows, hasNext: page < (Number(data.totalPages) || 0) };
    }
    if (feed === 'airing') return this.filterPage({ status: 'Airing' }, page);
    if (feed === 'top') return this.filterPage({ sort: 'Score' }, page);
    if (feed === 'movies') return this.filterPage({ type: 'Movie' }, page);
    return this.filterPage({}, page);
  }

  async searchPage(title, genres, page) {
    const first = await this.filterPage({ keyword: title, genre: genres }, page, SEARCH_PAGE_SIZE);
    if (title) first.rows = rankByTitle(first.rows, title);
    if (first.rows.length || page > 1 || !title) return first;
    const words = plain(title).split(' ').filter((word) => word.length >= 2);
    if (words.length < 2) return first;
    const longest = words.slice().sort((a, b) => b.length - a.length)[0];
    const loose = await this.filterPage({ keyword: longest, genre: genres }, 1, SEARCH_PAGE_SIZE);
    const rows = loose.rows.filter((row) => {
      const name = ' ' + plain(titleOf(row)) + ' ' + plain(row.English) + ' ' + plain(row.alternateTitle) + ' ';
      return words.every((word) => name.indexOf(word) >= 0);
    });
    return { rows, hasNext: false };
  }

  async getSearchResults(request, metadata) {
    const req = request || {};
    const page = (metadata && Number(metadata.page)) || 1;
    const title = clean(req.title);
    const known = {};
    GENRES.forEach((name) => {
      known[name.toLowerCase()] = name;
    });
    const genres = [];
    (req.includedTags || []).forEach((tag) => {
      const raw = clean(tag && (tag.id || tag.label));
      const name = known[raw.toLowerCase()];
      if (name && genres.indexOf(name) < 0) genres.push(name);
    });
    let result;
    if (title || genres.length) result = await this.searchPage(title, genres, page);
    else result = await this.feedPage(req.feed || 'latest', page);
    const results = [];
    result.rows.forEach((row) => {
      if (!slugOf(row)) return;
      if (!title && isUpcoming(row)) return;
      results.push(card(row));
    });
    return { results, metadata: result.hasNext ? { page: page + 1 } : undefined };
  }

  loadDetails(mangaId) {
    const key = String(mangaId);
    const cached = this.details.get(key);
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.promise;
    const promise = (async () => {
      const data = await this.json(`${API}/anime/${pathPiece(mangaId)}`);
      if (data.notFound || !data.anime || !data.anime._id) throw new Error('HiAnimes has no title with this address');
      return data.anime;
    })();
    this.details.set(key, { at: Date.now(), promise });
    promise.catch(() => {
      if (this.details.get(key) && this.details.get(key).promise === promise) this.details.delete(key);
    });
    return promise;
  }

  async getMangaDetails(mangaId) {
    const anime = await this.loadDetails(mangaId);
    const info = card(anime);
    info.mangaId = String(mangaId);
    info.desc = clean(anime.synopsis);
    info.status = statusOf(anime);
    if (anime.landScapeImage && /^https?:\/\//.test(anime.landScapeImage)) info.banner = anime.landScapeImage;
    return { mangaInfo: info };
  }

  async episodeRange(animeId, start, end) {
    const data = await this.json(`${API}/episodes/${pathPiece(animeId)}?start=${start}&end=${end}`);
    if (data.notFound) return { total: 0, episodes: [] };
    return { total: Number(data.total) || 0, episodes: Array.isArray(data.episodes) ? data.episodes : [] };
  }

  async getChapters(mangaId) {
    const anime = await this.loadDetails(mangaId);
    const first = await this.episodeRange(anime._id, 1, RANGE);
    let episodes = first.episodes.map((episode, index) => ({ episode, position: index + 1 }));
    const ranges = [];
    for (let start = RANGE + 1; start <= first.total; start += RANGE) ranges.push(start);
    if (ranges.length) {
      const rest = await Promise.all(ranges.map((start) => this.episodeRange(anime._id, start, start + RANGE - 1)));
      rest.forEach((part, index) => {
        episodes = episodes.concat(part.episodes.map((episode, at) => ({ episode, position: ranges[index] + at })));
      });
    }
    const movie = clean(anime.Type).toLowerCase() === 'movie';
    const seen = {};
    const chapters = [];
    episodes.forEach((item) => {
      const number = Number(item.episode.episodeNumber);
      if (!isFinite(number)) return;
      const id = `${anime._id}~${number}~${item.position}`;
      if (seen[id]) return;
      seen[id] = true;
      chapters.push({ id, name: movie && first.total === 1 ? 'Movie' : `Episode ${number}`, number });
    });
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async findEpisode(animeId, number, position) {
    const near = await this.episodeRange(animeId, position, position);
    for (let i = 0; i < near.episodes.length; i++) {
      if (Number(near.episodes[i].episodeNumber) === number) return near.episodes[i];
    }
    const total = near.total;
    for (let start = 1; start <= total; start += RANGE) {
      const part = await this.episodeRange(animeId, start, start + RANGE - 1);
      for (let i = 0; i < part.episodes.length; i++) {
        if (Number(part.episodes[i].episodeNumber) === number) return part.episodes[i];
      }
    }
    return null;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async playerEntry(link, kind) {
    const response = await this.send(link, 'GET', undefined, 'text/html,application/xhtml+xml');
    if (response.status < 200 || response.status >= 300) throw new Error(`ZokoAnime answered HTTP ${response.status}`);
    const match = /window\.__P\s*=\s*"([^"]+)"/.exec(String(response.data));
    if (!match) throw new Error('ZokoAnime has no stream for this episode');
    let data;
    try {
      data = readPlayerData(match[1]);
    } catch (error) {
      throw new Error('ZokoAnime changed its player data, the stream could not be read');
    }
    if (!data || typeof data.src !== 'string' || !/^https?:\/\//.test(data.src)) throw new Error('ZokoAnime gave no stream address');
    const subtitles = [];
    (Array.isArray(data.subtitles) ? data.subtitles : []).forEach((track) => {
      if (!track || typeof track.src !== 'string' || !/^https?:\/\//.test(track.src)) return;
      const label = clean(track.label) || 'Subtitles';
      const language = languageOfLabel(label);
      const item = { url: track.src, label, language };
      if (language === 'en') subtitles.unshift(item);
      else subtitles.push(item);
    });
    subtitles.sort((a, b) => (a.language === 'en' ? 0 : 1) - (b.language === 'en' ? 0 : 1));
    const entry = {
      url: data.src,
      quality: kind === 'dub' ? 'Auto Dub' : subtitles.length ? 'Auto Softsub' : 'Auto Sub',
      server: 'ZokoAnime',
      headers: { Referer: PLAYER_HEADERS.Referer, Origin: PLAYER_HEADERS.Origin },
    };
    if (subtitles.length) entry.subtitles = subtitles.slice(0, 8);
    const skip = data.skip || {};
    const intro = toMillis(skip.intro);
    const outro = toMillis(skip.outro);
    if (intro) entry.intro = intro;
    if (outro) entry.outro = outro;
    return entry;
  }

  async getVideos(mangaId, chapterId) {
    const parts = String(chapterId).split('~');
    const animeId = parts[0];
    const number = Number(parts[1]);
    const position = Number(parts[2]);
    if (!animeId || parts.length !== 3 || !isFinite(number) || !(position >= 1)) throw new Error('This episode address is not one HiAnimes gave out');
    const episode = await this.findEpisode(animeId, number, position);
    if (!episode) throw new Error('HiAnimes does not list this episode any more');
    const link = episode.link || {};
    const jobs = [];
    ['sub', 'dub'].forEach((kind) => {
      const address = pickPlayerLink(link[kind]);
      if (address) jobs.push({ kind, run: this.playerEntry(address, kind).then((entry) => ({ entry }), (error) => ({ error })) });
    });
    if (!jobs.length) throw new Error('This episode has no stream yet: HiAnimes lists no ZokoAnime link for it');
    const done = await Promise.all(jobs.map((job) => job.run));
    const entries = [];
    let failure = null;
    done.forEach((item) => {
      if (item.entry) entries.push(item.entry);
      else if (!failure || (item.error && (item.error.kind === 'challenge' || item.error.kind === 'blocked'))) failure = item.error;
    });
    if (!entries.length) {
      if (failure && (failure.kind === 'challenge' || failure.kind === 'blocked' || /allowed hosts/i.test(String(failure.message)))) throw failure;
      throw new Error(`This episode has no stream yet: ${failure && failure.message ? failure.message : 'ZokoAnime gave nothing'}`);
    }
    return entries;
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
