const NAME = 'ZetMoon';
const META = 'https://v3-cinemeta.strem.io';
const POSTER = 'https://images.metahub.space/poster/small/';
const BACKGROUND = 'https://images.metahub.space/background/small/';
const PAGE = 50;
const SEARCH_BUDGET_MS = 2500;

const SERVERS = [
  {
    name: 'VidFast',
    movie: (id) => `https://vidfast.vc/movie/${id}`,
    tv: (id, season, episode) => `https://vidfast.vc/tv/${id}/${season}/${episode}`,
  },
  {
    name: 'VidCore',
    movie: (id) => `https://vidcore.io/movie/${id}`,
    tv: (id, season, episode) => `https://vidcore.io/tv/${id}/${season}/${episode}`,
  },
  {
    name: 'VidRift',
    movie: (id) => `https://embed.vidrift.net/embed/movie/${id}`,
    tv: (id, season, episode) => `https://embed.vidrift.net/embed/tv/${id}/${season}/${episode}`,
  },
  {
    name: 'CineLite',
    movie: (id) => `https://embed.cinelite.xyz/movie/${id}`,
    tv: (id, season, episode) => `https://embed.cinelite.xyz/tv/${id}/${season}/${episode}`,
  },
  {
    name: 'Mapple',
    movie: (id) => `https://mapple.fun/watch/movie/${id}`,
    tv: (id, season, episode) => `https://mapple.fun/watch/tv/${id}-${season}-${episode}`,
  },
  {
    name: 'VidQueen',
    movie: (id) => `https://player.vidqueen.st/embed/movie/${id}`,
    tv: (id, season, episode) => `https://player.vidqueen.st/embed/tv/${id}/${season}/${episode}`,
  },
  {
    name: 'CineSrc',
    movie: (id) => `https://cinesrc.st/embed/movie/${id}`,
    tv: (id, season, episode) => `https://cinesrc.st/embed/tv/${id}?s=${season}&e=${episode}`,
  },
  {
    name: 'VidZee',
    movie: (id) => `https://player.vidzee.wtf/embed/movie/${id}`,
    tv: (id, season, episode) => `https://player.vidzee.wtf/embed/tv/${id}/${season}/${episode}`,
  },
  {
    name: 'Atlantic',
    movie: (id) => `https://atlantic.st/embed/movie/${id}`,
    tv: (id, season, episode) => `https://atlantic.st/embed/tv/${id}/${season}/${episode}`,
  },
  {
    name: 'Vidy',
    movie: (id) => `https://vidy.st/movie/${id}`,
    tv: (id, season, episode) => `https://vidy.st/tv/${id}/${season}/${episode}`,
  },
];

const FEEDS = [
  { id: 'movies-popular', name: 'Movies: Popular', type: 'movie', catalog: 'top' },
  { id: 'movies-new', name: 'Movies: Newest', type: 'movie', catalog: 'year' },
  { id: 'movies-rated', name: 'Movies: Top rated', type: 'movie', catalog: 'imdbRating' },
  { id: 'series-popular', name: 'TV: Popular', type: 'series', catalog: 'top' },
  { id: 'series-new', name: 'TV: Newest', type: 'series', catalog: 'year' },
  { id: 'series-rated', name: 'TV: Top rated', type: 'series', catalog: 'imdbRating' },
];

const MOVIE_GENRES = ['Action', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Mystery', 'Romance', 'Sci-Fi', 'Sport', 'Thriller', 'War', 'Western'];
const SERIES_GENRES = MOVIE_GENRES.concat(['Reality-TV', 'Talk-Show', 'Game-Show']);

const EXPLICIT = /\b(porn\w*|hentai|erotic\w*|softcore|orgy|orgies|nympho\w*|fetish\w*|bdsm|incest\w*|nudity|sex(?:ual)? (?:scenes?|tape|slave|videos?)|sexually explicit|adult film)\b/i;
const EXPLICIT_TITLE = /\b(emmanuelle|playboy|penthouse|milf|hotwife|cuckold|gangbang|threesome)\b/i;
const SUGGESTIVE = /\b(sex|sexual\w*|sexy|seduc\w*|stripper\w*|strip club|prostitut\w*|lust\w*|mistress\w*|affair|rape\w*|kinky)\b/i;

function cleanText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function ageOf(item) {
  if (!item) return 0;
  const name = cleanText(item.name);
  const genres = Array.isArray(item.genres) ? item.genres : Array.isArray(item.genre) ? item.genre : [];
  if (genres.some((g) => /^adult$/i.test(String(g)))) return 18;
  const text = `${name} ${cleanText(item.description)}`;
  if (EXPLICIT.test(text) || EXPLICIT_TITLE.test(name)) return 18;
  if (SUGGESTIVE.test(text)) return 16;
  return 0;
}

function posterOf(imdb) {
  return `${POSTER}${imdb}/img`;
}

function idOf(type, imdb) {
  return `${type}:${imdb}`;
}

function parseId(mangaId) {
  const m = /^(movie|series):(tt\d+)$/.exec(String(mangaId || ''));
  if (!m) throw new Error(`${NAME}: unknown title id ${mangaId}`);
  return { type: m[1], imdb: m[2] };
}

function yearOf(item) {
  const m = /^(\d{4})/.exec(String(item.releaseInfo || item.year || ''));
  return m ? m[1] : '';
}

function card(item, type) {
  if (!item || !/^tt\d+$/.test(String(item.id || ''))) return null;
  const title = cleanText(item.name);
  if (!title) return null;
  return {
    mangaId: idOf(type, item.id),
    title,
    image: item.poster ? String(item.poster) : posterOf(item.id),
    medium: 'anime',
    ageRating: ageOf(item),
  };
}

const SUBTITLE_SERVICE = 'https://opensubtitles-v3.strem.io';
const SUBTITLE_BUDGET_MS = 2500;
const SUBTITLE_LANGUAGES = {
  eng: ['English', 'en'], spa: ['Spanish', 'es'], pob: ['Portuguese (Brazil)', 'pt-BR'], por: ['Portuguese', 'pt'], fre: ['French', 'fr'], fra: ['French', 'fr'], ger: ['German', 'de'],
  deu: ['German', 'de'], ita: ['Italian', 'it'], ara: ['Arabic', 'ar'], rus: ['Russian', 'ru'], tur: ['Turkish', 'tr'], ind: ['Indonesian', 'id'], jpn: ['Japanese', 'ja'], kor: ['Korean', 'ko'],
  chi: ['Chinese', 'zh'], zho: ['Chinese', 'zh'], hin: ['Hindi', 'hi'], dut: ['Dutch', 'nl'], nld: ['Dutch', 'nl'], pol: ['Polish', 'pl'], ell: ['Greek', 'el'], gre: ['Greek', 'el'],
  heb: ['Hebrew', 'he'], vie: ['Vietnamese', 'vi'], tha: ['Thai', 'th'], swe: ['Swedish', 'sv'], dan: ['Danish', 'da'], nor: ['Norwegian', 'no'], fin: ['Finnish', 'fi'], cze: ['Czech', 'cs'],
  ces: ['Czech', 'cs'], hun: ['Hungarian', 'hu'], rum: ['Romanian', 'ro'], ron: ['Romanian', 'ro'], bul: ['Bulgarian', 'bg'], hrv: ['Croatian', 'hr'], ukr: ['Ukrainian', 'uk'], per: ['Persian', 'fa'],
  fas: ['Persian', 'fa'], may: ['Malay', 'ms'], msa: ['Malay', 'ms'], ben: ['Bengali', 'bn'], tam: ['Tamil', 'ta'], tel: ['Telugu', 'te'],
};
const SUBTITLE_ORDER = ['spa', 'pob', 'por', 'fre', 'fra', 'ger', 'deu', 'ita', 'ara', 'rus', 'tur', 'ind', 'jpn', 'kor', 'chi', 'zho', 'hin', 'dut', 'nld', 'pol'];
const subtitleLists = new Map();

function releaseTag(release) {
  const m = /(WEB-?DL|WEB-?Rip|Blu-?Ray|BDRip|BRRip|HDRip|HDTV|DVDRip|AMZN|NF|DSNP|ATVP|HMAX)/i.exec(String(release || ''));
  if (!m) return '';
  return m[1].replace(/^web-?dl$/i, 'WEB-DL').replace(/^web-?rip$/i, 'WEBRip');
}

function pickSubtitles(files) {
  const byLanguage = new Map();
  for (const f of Array.isArray(files) ? files : []) {
    if (!f || !/^https:\/\//.test(String(f.url || '')) || !SUBTITLE_LANGUAGES[f.lang]) continue;
    const code = SUBTITLE_LANGUAGES[f.lang][1];
    if (!byLanguage.has(code)) byLanguage.set(code, []);
    byLanguage.get(code).push(f);
  }
  byLanguage.forEach((list) => list.sort((a, b) => Number(b.SubEncoding === 'UTF-8') - Number(a.SubEncoding === 'UTF-8')));
  const out = [];
  const used = new Set();
  const add = (f, name) => {
    let label = name;
    for (let n = 2; used.has(label.toLowerCase()); n++) label = `${name} ${n}`;
    used.add(label.toLowerCase());
    out.push({ url: String(f.url), label, language: SUBTITLE_LANGUAGES[f.lang][1], format: 'srt' });
  };
  (byLanguage.get('en') || []).slice(0, 3).forEach((f) => {
    const tag = releaseTag(f.movieReleaseName || f.subtitleFileName);
    add(f, tag ? `English (${tag})` : 'English');
  });
  const others = [...byLanguage.keys()].filter((c) => c !== 'en');
  const place = (c) => {
    const at = SUBTITLE_ORDER.findIndex((l) => SUBTITLE_LANGUAGES[l][1] === c);
    return at < 0 ? 99 : at;
  };
  others.sort((a, b) => place(a) - place(b) || (a < b ? -1 : a > b ? 1 : 0));
  others.slice(0, 9).forEach((c) => add(byLanguage.get(c)[0], SUBTITLE_LANGUAGES[byLanguage.get(c)[0].lang][0]));
  return out;
}

async function imdbSubtitles(requests, type, imdb, season, episode) {
  if (!/^tt\d+$/.test(String(imdb || ''))) return [];
  const key = type === 'movie' ? `movie/${imdb}` : `series/${imdb}:${Number(season)}:${Number(episode)}`;
  const kept = subtitleLists.get(key);
  if (kept && Date.now() - kept.at < 2 * 60 * 1000) return kept.tracks;
  let list = null;
  try {
    const answer = await Promise.race([
      requests.schedule(App.createRequest({ url: `${SUBTITLE_SERVICE}/subtitles/${key}.json`, method: 'GET', headers: { Accept: 'application/json' } })),
      new Promise((resolve) => setTimeout(() => resolve(null), SUBTITLE_BUDGET_MS)),
    ]);
    if (answer && answer.status === 200) list = JSON.parse(String(answer.data || 'null'));
  } catch (e) {
    if (e && (e.kind === 'blocked' || /allowed hosts/i.test(String(e.message)))) throw e;
    list = null;
  }
  const tracks = list && Array.isArray(list.subtitles) ? pickSubtitles(list.subtitles) : [];
  if (list) {
    subtitleLists.set(key, { at: Date.now(), tracks });
    if (subtitleLists.size > 40) subtitleLists.delete(subtitleLists.keys().next().value);
  }
  return tracks;
}

function withSubtitles(entry, subtitles) {
  if (subtitles && subtitles.length) entry.subtitles = subtitles;
  return entry;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.metas = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return SERIES_GENRES.map((g) => ({ id: g, label: g }));
  }

  async getSearchResults(request, metadata) {
    const query = cleanText(request && request.title);
    const page = (metadata && metadata.page) || 1;
    const skip = (page - 1) * PAGE;
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const genre = included.length ? SERIES_GENRES.find((g) => g.toLowerCase() === String(included[0].id || included[0].label || included[0]).toLowerCase()) : '';
    const feed = FEEDS.find((f) => f.id === (request && request.feed));

    const asks = [];
    if (query) {
      if (page > 1) return { results: [] };
      ['movie', 'series'].forEach((type) => asks.push({ type, path: `/catalog/${type}/top/search=${encodeURIComponent(query)}.json` }));
    } else if (genre) {
      const kinds = feed ? [feed.type] : ['movie', 'series'];
      kinds.forEach((type) => {
        if (type === 'movie' && MOVIE_GENRES.indexOf(genre) < 0) return;
        const catalog = feed && feed.catalog === 'imdbRating' ? 'imdbRating' : 'top';
        asks.push({ type, path: `/catalog/${type}/${catalog}/genre=${encodeURIComponent(genre)}${skip ? `&skip=${skip}` : ''}.json` });
      });
    } else {
      const f = feed || FEEDS[0];
      asks.push({ type: f.type, path: `/catalog/${f.type}/${f.catalog}${skip ? `/skip=${skip}` : ''}.json` });
    }
    if (!asks.length) return { results: [] };

    const lists = await Promise.all(
      asks.map((ask) =>
        this.json(META + ask.path).then(
          (data) => ({ type: ask.type, metas: Array.isArray(data && data.metas) ? data.metas : [] }),
          (error) => {
            if (error && (error.kind === 'challenge' || error.kind === 'blocked')) throw error;
            return { type: ask.type, metas: null, error };
          }
        )
      )
    );
    if (lists.every((l) => l.metas === null)) throw lists[0].error || new Error(`${NAME}: the catalog did not answer`);

    const cards = [];
    const seen = new Set();
    const longest = Math.max(...lists.map((l) => (l.metas || []).length));
    for (let i = 0; i < longest; i++) {
      lists.forEach((l) => {
        const c = l.metas && l.metas[i] ? card(l.metas[i], l.type) : null;
        if (c && !seen.has(c.mangaId)) {
          seen.add(c.mangaId);
          cards.push(c);
        }
      });
    }
    if (query) await this.rateSearch(cards);
    const more = !query && lists.some((l) => (l.metas || []).length > 0);
    return more ? { results: cards, metadata: { page: page + 1 } } : { results: cards };
  }

  async rateSearch(cards) {
    let next = 0;
    const worker = async () => {
      while (next < cards.length) {
        const c = cards[next++];
        try {
          const { type, imdb } = parseId(c.mangaId);
          const m = await this.meta(type, imdb);
          c.ageRating = Math.max(c.ageRating, ageOf(m));
        } catch (e) {
          if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        }
      }
    };
    const work = Promise.all(Array.from({ length: 8 }, worker));
    await Promise.race([work, new Promise((resolve) => setTimeout(resolve, SEARCH_BUDGET_MS))]);
  }

  async getMangaDetails(mangaId) {
    const { type, imdb } = parseId(mangaId);
    const d = await this.meta(type, imdb);
    const title = cleanText(d.name);
    if (!title) throw new Error(`${NAME}: title not found`);
    const status = type === 'movie' ? 'COMPLETED' : /ended|cancel/i.test(d.status || '') ? 'COMPLETED' : 'ONGOING';
    const info = {
      title,
      image: d.poster ? String(d.poster) : posterOf(imdb),
      banner: `${BACKGROUND}${imdb}/img`,
      desc: cleanText(d.description),
      status,
      completed: status === 'COMPLETED',
      tags: (Array.isArray(d.genres) ? d.genres : Array.isArray(d.genre) ? d.genre : []).map(cleanText).filter(Boolean),
      medium: 'anime',
      ageRating: ageOf(d),
    };
    const year = yearOf(d);
    if (year) info.releaseDate = year;
    const people = (Array.isArray(d.director) ? d.director : []).concat(type === 'series' && !(d.director && d.director.length) ? d.writer || [] : []);
    const names = people.map(cleanText).filter(Boolean).filter((n, i, a) => a.indexOf(n) === i);
    if (names.length) info.author = names.join(', ');
    const cast = (Array.isArray(d.cast) ? d.cast : []).slice(0, 20).map((n) => ({ name: cleanText(n) })).filter((p) => p.name);
    if (cast.length) info.cast = cast;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const { type, imdb } = parseId(mangaId);
    if (type === 'movie') return [{ id: 'movie', chapterId: 'movie', name: 'Full movie', number: 1 }];
    const d = await this.meta(type, imdb);
    const now = Date.now();
    const rows = [];
    const seen = new Set();
    (Array.isArray(d.videos) ? d.videos : []).forEach((v) => {
      const season = Number(v.season);
      const number = Number(v.episode !== undefined && v.episode !== null ? v.episode : v.number);
      if (!Number.isFinite(season) || season < 1 || !Number.isFinite(number)) return;
      const key = `${season}:${number}`;
      if (seen.has(key)) return;
      const air = v.released || v.firstAired ? Date.parse(v.released || v.firstAired) : NaN;
      if (Number.isFinite(air) && air > now + 86400000) return;
      seen.add(key);
      rows.push({ season, number, name: cleanText(v.name || v.title), time: Number.isFinite(air) ? air : undefined, still: v.thumbnail, summary: cleanText(v.overview || v.description) });
    });
    if (!rows.length) throw new Error(`${NAME} has no aired episodes listed for this show yet`);
    rows.sort((x, y) => y.season - x.season || y.number - x.number);
    const many = new Set(rows.map((r) => r.season)).size > 1;
    return rows.map((r) => {
      const id = `s${r.season}e${r.number}`;
      const out = { id, chapterId: id, name: r.name ? `Episode ${r.number}: ${r.name}` : `Episode ${r.number}`, number: r.number };
      if (r.time !== undefined && r.time > 1e11) out.time = r.time;
      if (r.name) out.title = r.name;
      if (/^https:\/\//.test(String(r.still || ''))) out.thumbnail = r.still;
      if (r.summary) out.summary = r.summary;
      if (many) {
        out.season = String(r.season);
        out.seasonName = `Season ${r.season}`;
      }
      return out;
    });
  }

  async getVideos(mangaId, chapterId) {
    const { type, imdb } = parseId(mangaId);
    const d = await this.meta(type, imdb);
    const tmdb = Number(d.moviedb_id);
    if (!Number.isFinite(tmdb) || tmdb <= 0) throw new Error(`${NAME} has no TMDB id for this title in its catalog, so no player can be opened for it`);
    let season = 0;
    let episode = 0;
    if (type === 'series') {
      const ep = /^s(\d+)e(\d+)$/.exec(String(chapterId || ''));
      if (!ep) throw new Error(`${NAME}: unknown episode id ${chapterId}`);
      season = Number(ep[1]);
      episode = Number(ep[2]);
    }
    const subtitles = await imdbSubtitles(this.requests, type === 'movie' ? 'movie' : 'series', imdb, season, episode);
    return SERVERS.map((server) =>
      withSubtitles(
        {
          url: type === 'movie' ? server.movie(tmdb) : server.tv(tmdb, season, episode),
          type: 'embed',
          quality: server.name,
          server: server.name,
        },
        subtitles
      )
    );
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  meta(type, imdb) {
    const key = `${type}:${imdb}`;
    if (!this.metas.has(key)) {
      const pending = this.json(`${META}/meta/${type}/${imdb}.json`).then((data) => {
        if (!data || !data.meta || !data.meta.name) throw new Error(`${NAME}: title not found`);
        return data.meta;
      });
      pending.catch(() => this.metas.delete(key));
      this.metas.set(key, pending);
    }
    return this.metas.get(key);
  }

  async send(request) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await this.requests.schedule(App.createRequest(request));
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        last = e;
      }
    }
    throw last;
  }

  async json(url) {
    const response = await this.send({ url, method: 'GET', headers: { Accept: 'application/json' } });
    if (response.status === 404) throw new Error(`${NAME}: not found (HTTP 404)`);
    if (response.status < 200 || response.status >= 300) throw new Error(`${NAME}: HTTP ${response.status}`);
    try {
      return JSON.parse(String(response.data || ''));
    } catch (e) {
      throw new Error(`${NAME}: the catalog answered something that is not JSON`);
    }
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /^https?:\/\/images\.metahub\.space\/(poster|background|logo)\/(small|medium|large)\//.test(u),
      high: (u) => u.replace(/\/(poster|background)\/(small|medium|large)\//, '/$1/large/'),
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
