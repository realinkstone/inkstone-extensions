const CINEMETA = 'https://v3-cinemeta.strem.io';
const PLAYER = 'https://cinesrc.st';
const SERVER = 'CineSrc';
const IMDB_MOVIES = true;
const IMDB_SHOWS = false;
const POSTER = 'https://images.metahub.space/poster/';
const BACKGROUND = 'https://images.metahub.space/background/small/';

const FEEDS = [
  { id: 'movies', name: 'Popular Movies', type: 'movie', catalog: 'top' },
  { id: 'series', name: 'Popular Series', type: 'series', catalog: 'top' },
  { id: 'featuredmovies', name: 'Featured Movies', type: 'movie', catalog: 'imdbRating' },
  { id: 'featuredseries', name: 'Featured Series', type: 'series', catalog: 'imdbRating' },
  { id: 'newmovies', name: 'New Movies', type: 'movie', catalog: 'year' },
  { id: 'newseries', name: 'New Series', type: 'series', catalog: 'year' },
];

const GENRES = [
  'Action', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Mystery', 'Romance',
  'Sci-Fi', 'Sport', 'Thriller', 'War', 'Western', 'Reality-TV', 'Talk-Show', 'Game-Show',
];

const PAGE = 50;

const EXPLICIT = /\b(porn\w*|hentai|erotic\w*|softcore|orgy|orgies|nympho\w*|fetish\w*|bdsm|incest\w*|nudity|sex(?:ual)? (?:scenes?|tape|slave|videos?)|sexually explicit|adult film)\b/i;
const EXPLICIT_TITLE = /\b(emmanuelle|playboy|penthouse|milf|hotwife|cuckold|gangbang|threesome)\b/i;
const SUGGESTIVE = /\b(sex|sexual\w*|sexy|seduc\w*|stripper\w*|strip club|prostitut\w*|lust\w*|mistress\w*|affair|rape\w*|kinky|nude)\b/i;

function cleanText(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function ageOf(item) {
  if (!item) return 0;
  const name = cleanText(item.name);
  const text = `${name} ${cleanText(item.description)}`;
  if (EXPLICIT.test(text) || EXPLICIT_TITLE.test(name)) return 18;
  if (SUGGESTIVE.test(text)) return 16;
  if (Array.isArray(item.genres) && item.genres.indexOf('Horror') !== -1) return 16;
  return 0;
}

function parseId(mangaId) {
  const m = /^(movie|series):(tt\d+)$/.exec(String(mangaId || ''));
  if (!m) throw new Error('ShuttleTV: unknown title id ' + mangaId);
  return { type: m[1], imdb: m[2] };
}

function posterOf(imdb, size) {
  return `${POSTER}${size}/${imdb}/img`;
}

function releaseTime(text) {
  const t = Date.parse(String(text || ''));
  return Number.isFinite(t) ? t : undefined;
}

function chapterTime(when) {
  return when !== undefined && when > 1e11 ? when : undefined;
}

function yearOf(item) {
  const m = /(\d{4})/.exec(String(item.year || item.releaseInfo || item.released || ''));
  return m ? m[1] : '';
}

function card(item, type) {
  if (!item || !/^tt\d+$/.test(String(item.id || ''))) return null;
  const title = cleanText(item.name);
  if (!title) return null;
  const when = releaseTime(item.released);
  if (when !== undefined && when > Date.now()) return null;
  const out = {
    mangaId: `${type}:${item.id}`,
    title,
    image: posterOf(item.id, 'small'),
    webURL: `https://www.imdb.com/title/${item.id}/`,
    medium: 'anime',
    ageRating: ageOf(item),
  };
  const year = yearOf(item);
  if (year) out.releaseDate = year;
  return out;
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
    return GENRES.map((g) => ({ id: g, label: g }));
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
    if (response.status < 200 || response.status >= 300) throw new Error('ShuttleTV: Cinemeta answered HTTP ' + response.status);
    let data;
    try {
      data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    } catch (e) {
      throw new Error('ShuttleTV: Cinemeta did not answer JSON');
    }
    return data || {};
  }

  meta(type, imdb) {
    const key = `${type}:${imdb}`;
    const kept = this.metas.get(key);
    if (kept && Date.now() - kept.at < 600000) return kept.pending;
    const pending = this.json(`${CINEMETA}/meta/${type}/${imdb}.json`).then((data) => {
      if (!data.meta || !data.meta.id) throw new Error('ShuttleTV: Cinemeta has no page for ' + imdb);
      return data.meta;
    });
    this.metas.set(key, { at: Date.now(), pending });
    pending.catch(() => {
      const now = this.metas.get(key);
      if (now && now.pending === pending) this.metas.delete(key);
    });
    return pending;
  }

  async list(path, type) {
    const data = await this.json(`${CINEMETA}/catalog/${type}/${path}.json`);
    return Array.isArray(data.metas) ? data.metas : [];
  }

  async getSearchResults(request, metadata) {
    const query = cleanText(request && request.title);
    const skip = metadata && Number.isFinite(metadata.skip) && metadata.skip > 0 ? metadata.skip : 0;
    if (query) {
      if (skip > 0) return { results: [] };
      return { results: await this.search(query) };
    }
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const tag = included.length ? cleanText(included[0] && (included[0].id || included[0])) : '';
    const extras = [];
    let catalog = feed.catalog;
    if (tag) {
      if (GENRES.indexOf(tag) === -1) return { results: [] };
      if (catalog === 'year') catalog = 'top';
      extras.push('genre=' + encodeURIComponent(tag));
    } else if (catalog === 'year') {
      extras.push('genre=' + new Date().getFullYear());
    }
    if (skip > 0) extras.push('skip=' + skip);
    let metas = await this.list(`${catalog}${extras.length ? '/' + extras.join('&') : ''}`, feed.type);
    if (!metas.length && !tag && feed.catalog === 'year' && skip === 0) {
      metas = await this.list(`year/genre=${new Date().getFullYear() - 1}`, feed.type);
    }
    const results = [];
    const seen = new Set();
    metas.forEach((item) => {
      const c = card(item, feed.type);
      if (c && !seen.has(c.mangaId)) {
        seen.add(c.mangaId);
        results.push(c);
      }
    });
    return metas.length >= 40 ? { results, metadata: { skip: skip + PAGE } } : { results };
  }

  async search(query) {
    const text = encodeURIComponent(query);
    const answers = await Promise.all(
      ['movie', 'series'].map((type) =>
        this.list(`top/search=${text}`, type).then(
          (metas) => metas.map((m) => ({ item: m, type })),
          (e) => {
            if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
            return null;
          }
        )
      )
    );
    if (answers.every((a) => a === null)) throw new Error('ShuttleTV: the search failed');
    const merged = [];
    const lists = answers.map((a) => a || []);
    for (let i = 0; i < Math.max(lists[0].length, lists[1].length); i++) {
      lists.forEach((l) => {
        if (i < l.length) merged.push(l[i]);
      });
    }
    const rated = [];
    let next = 0;
    const worker = async () => {
      while (next < merged.length) {
        const row = merged[next++];
        let item = row.item;
        try {
          item = await this.meta(row.type, row.item.id);
        } catch (e) {
          if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        }
        rated.push({ row, item });
      }
    };
    await Promise.all(Array.from({ length: Math.min(5, merged.length) }, worker));
    const order = new Map(merged.map((row, i) => [row, i]));
    rated.sort((a, b) => order.get(a.row) - order.get(b.row));
    const results = [];
    const seen = new Set();
    rated.forEach(({ row, item }) => {
      const c = card(Object.assign({}, row.item, item, { id: row.item.id }), row.type);
      if (c && !seen.has(c.mangaId)) {
        seen.add(c.mangaId);
        results.push(c);
      }
    });
    return results;
  }

  async getMangaDetails(mangaId) {
    const { type, imdb } = parseId(mangaId);
    const m = await this.meta(type, imdb);
    const title = cleanText(m.name);
    if (!title) throw new Error('ShuttleTV: title not found');
    const notes = [];
    if (cleanText(m.imdbRating)) notes.push(`IMDb ${cleanText(m.imdbRating)}`);
    if (cleanText(m.runtime)) notes.push(cleanText(m.runtime));
    if (cleanText(m.country)) notes.push(cleanText(m.country));
    const desc = [cleanText(m.description), notes.join(', ')].filter(Boolean).join('\n\n');
    const status = type === 'movie' ? 'COMPLETED' : /ended|cancel/i.test(cleanText(m.status)) ? 'COMPLETED' : 'ONGOING';
    const info = {
      title,
      image: posterOf(imdb, 'medium'),
      banner: `${BACKGROUND}${imdb}/img`,
      desc,
      status,
      completed: status === 'COMPLETED',
      tags: (Array.isArray(m.genres) ? m.genres : Array.isArray(m.genre) ? m.genre : []).map(cleanText).filter(Boolean),
      webURL: `https://www.imdb.com/title/${imdb}/`,
      medium: 'anime',
      ageRating: ageOf(m),
    };
    const year = yearOf(m);
    if (year) info.releaseDate = year;
    const people = (Array.isArray(m.director) && m.director.length ? m.director : Array.isArray(m.writer) ? m.writer : []).map(cleanText).filter(Boolean);
    if (people.length) info.author = people.slice(0, 3).join(', ');
    const cast = (Array.isArray(m.cast) ? m.cast : []).map(cleanText).filter(Boolean).slice(0, 20).map((name) => ({ name }));
    if (cast.length) info.cast = cast;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const { type, imdb } = parseId(mangaId);
    const m = await this.meta(type, imdb);
    if (type === 'movie') {
      const row = { id: 'movie', chapterId: 'movie', name: 'Full movie', number: 1 };
      const minutes = parseInt(cleanText(m.runtime), 10);
      if (minutes > 0) row.duration = minutes * 60;
      const when = chapterTime(releaseTime(m.released));
      if (when !== undefined && when > 1e11) row.time = when;
      return [row];
    }
    const now = Date.now();
    const rows = [];
    const seen = new Set();
    (Array.isArray(m.videos) ? m.videos : []).forEach((v) => {
      const season = Number(v && v.season);
      const number = Number(v && (v.episode !== undefined && v.episode !== null ? v.episode : v.number));
      if (!Number.isFinite(season) || !Number.isFinite(number) || season < 1 || number < 1) return;
      const when = releaseTime(v.released || v.firstAired);
      if (when !== undefined && when > now) return;
      const id = `s${season}e${number}`;
      if (seen.has(id)) return;
      seen.add(id);
      rows.push({ id, season, number, when, name: cleanText(v.name || v.title), still: cleanText(v.thumbnail), summary: cleanText(v.overview || v.description) });
    });
    if (!rows.length) throw new Error('ShuttleTV has no aired episodes for this show yet');
    rows.sort((a, b) => b.season - a.season || b.number - a.number);
    const many = new Set(rows.map((r) => r.season)).size > 1;
    return rows.map((r) => {
      const out = { id: r.id, chapterId: r.id, name: r.name ? `Episode ${r.number}: ${r.name}` : `Episode ${r.number}`, number: r.number };
      const when = chapterTime(r.when);
      if (when !== undefined && when > 1e11) out.time = when;
      if (r.name) out.title = r.name;
      if (/^https:\/\//.test(r.still)) out.thumbnail = r.still;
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
    const m = await this.meta(type, imdb);
    const tmdb = Number(m.moviedb_id) > 0 ? String(Number(m.moviedb_id)) : '';
    if (type === 'movie') {
      const when = releaseTime(m.released);
      if (when !== undefined && when > Date.now()) throw new Error(`${cleanText(m.name)} comes out on ${new Date(when).toISOString().slice(0, 10)}, so it has no stream yet`);
      const id = tmdb || (IMDB_MOVIES ? imdb : '');
      if (!id) throw new Error(`Cinemeta has no TMDB id for this title, and ${SERVER} opens a title by its TMDB id only`);
      return [withSubtitles({ type: 'embed', url: `${PLAYER}/embed/movie/${id}`, quality: 'Auto', server: SERVER }, await imdbSubtitles(this.requests, 'movie', imdb))];
    }
    const ep = /^s(\d+)e(\d+)$/.exec(String(chapterId || ''));
    if (!ep) throw new Error('ShuttleTV: unknown episode id ' + chapterId);
    const show = tmdb || (IMDB_SHOWS ? imdb : '');
    if (!show) throw new Error(`Cinemeta has no TMDB id for this show, and ${SERVER} opens a show by its TMDB id only`);
    return [withSubtitles({ type: 'embed', url: `${PLAYER}/embed/tv/${show}?s=${Number(ep[1])}&e=${Number(ep[2])}`, quality: 'Auto', server: SERVER }, await imdbSubtitles(this.requests, 'series', imdb, ep[1], ep[2]))];
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /^https?:\/\/images\.metahub\.space\/(poster|background|logo)\/(small|medium|large)\//.test(u),
      low: (u) => u.replace(/\/(poster|background)\/(small|medium|large)\//, '/$1/small/'),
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
