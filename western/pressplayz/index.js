const SITE = 'https://pressplayz.top';
const SPARKS = ['https://vidspark.to', 'https://moviesapi.to'];
let sparkIndex = 0;
const SPARK_KEY = '3a67e8866ae1d2bb9e81fe7f73315a56eb3bdf5e3e755c7554c8be6910aa6b13';
const IMG = 'https://image.tmdb.org/t/p';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const CODE_ALPHABET = 'q8n3k7m2p9r4s6t1u5v0wbxdyfzhjaclegio';
const CODE_MODULUS = 36 * 36 * 36 * 36 * 36;
const SUBTITLE_CODES = {
  eng: 'en', spa: 'es', fre: 'fr', fra: 'fr', ger: 'de', deu: 'de', ita: 'it', por: 'pt', dan: 'da', fin: 'fi', nor: 'no', swe: 'sv',
  dut: 'nl', nld: 'nl', pol: 'pl', rus: 'ru', tur: 'tr', ara: 'ar', heb: 'he', hin: 'hi', ind: 'id', jpn: 'ja', kor: 'ko', chi: 'zh',
  zho: 'zh', tha: 'th', vie: 'vi', gre: 'el', ell: 'el', hun: 'hu', cze: 'cs', ces: 'cs', rum: 'ro', ron: 'ro', ukr: 'uk', bul: 'bg',
};

const FEEDS = [
  { id: 'movies-trending', name: 'Movies: Trending', kind: 'movie', action: 'catalogueTrending' },
  { id: 'series-trending', name: 'Series: Trending', kind: 'tv', action: 'catalogueTrending' },
  { id: 'movies-popular', name: 'Movies: Popular', kind: 'movie', action: 'discoverByGenre' },
  { id: 'series-popular', name: 'Series: Popular', kind: 'tv', action: 'discoverByGenre' },
  { id: 'movies-latest', name: 'Movies: Latest', kind: 'movie', action: 'catalogueLatest' },
  { id: 'series-latest', name: 'Series: Latest', kind: 'tv', action: 'catalogueLatest' },
];

const GENRES = {
  action: { label: 'Action', movie: 28, tv: 10759 },
  adventure: { label: 'Adventure', movie: 12, tv: 10759 },
  animation: { label: 'Animation', movie: 16, tv: 16 },
  comedy: { label: 'Comedy', movie: 35, tv: 35 },
  crime: { label: 'Crime', movie: 80, tv: 80 },
  documentary: { label: 'Documentary', movie: 99, tv: 99 },
  drama: { label: 'Drama', movie: 18, tv: 18 },
  family: { label: 'Family', movie: 10751, tv: 10751 },
  fantasy: { label: 'Fantasy', movie: 14, tv: 10765 },
  history: { label: 'History', movie: 36 },
  horror: { label: 'Horror', movie: 27 },
  music: { label: 'Music', movie: 10402 },
  mystery: { label: 'Mystery', movie: 9648, tv: 9648 },
  romance: { label: 'Romance', movie: 10749 },
  'sci-fi': { label: 'Sci-Fi', movie: 878, tv: 10765 },
  thriller: { label: 'Thriller', movie: 53 },
  war: { label: 'War', movie: 10752, tv: 10768 },
  western: { label: 'Western', movie: 37, tv: 37 },
};
const MOVIE_GENRE_NAMES = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy',
  36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Science Fiction', 10770: 'TV Movie', 53: 'Thriller',
  10752: 'War', 37: 'Western',
};

function cleanText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function devalueParse(text) {
  const values = JSON.parse(text);
  const done = {};
  function hydrate(i) {
    if (i === -1 || i === -2) return undefined;
    if (i < -2) return NaN;
    if (Object.prototype.hasOwnProperty.call(done, i)) return done[i];
    const v = values[i];
    if (v === null || typeof v !== 'object') {
      done[i] = v;
      return v;
    }
    if (Array.isArray(v)) {
      if (typeof v[0] === 'string') {
        done[i] = v[1];
        return v[1];
      }
      const list = [];
      done[i] = list;
      v.forEach((j) => list.push(hydrate(j)));
      return list;
    }
    const obj = {};
    done[i] = obj;
    Object.keys(v).forEach((k) => {
      obj[k] = hydrate(v[k]);
    });
    return obj;
  }
  return hydrate(0);
}

function astroValue(v) {
  if (!Array.isArray(v)) return v;
  const type = v[0];
  const x = v[1];
  if (type === 0) {
    if (x && typeof x === 'object' && !Array.isArray(x)) {
      const out = {};
      Object.keys(x).forEach((k) => {
        out[k] = astroValue(x[k]);
      });
      return out;
    }
    return x;
  }
  if (type === 1) return (x || []).map(astroValue);
  return x;
}

function astroProps(attr) {
  const text = String(attr || '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const raw = JSON.parse(text);
  const out = {};
  Object.keys(raw).forEach((k) => {
    out[k] = astroValue(raw[k]);
  });
  return out;
}

function watchCode(id) {
  let rest = (id * 1000033) % CODE_MODULUS;
  let code = '';
  for (let n = 0; n < 5; n++) {
    code = CODE_ALPHABET.charAt(rest % 36) + code;
    rest = Math.floor(rest / 36);
  }
  return code;
}

function slugOf(title) {
  const words = String(title || '').toLowerCase().match(/[a-z0-9]+/g);
  return words && words.length ? words.join('-') : 'x';
}

function parseId(mangaId) {
  const m = /^(movie|tv)~(\d+)$/.exec(String(mangaId || ''));
  if (!m) throw new Error('PressPlayZ: unknown title id ' + mangaId);
  return { kind: m[1], tmdb: parseInt(m[2], 10) };
}

function posterOf(path, size) {
  return path ? `${IMG}/${size}${path}` : '';
}

function ageRatingOf(item) {
  return item && (item.adult === true || item.softcore === true) ? 18 : undefined;
}

function yearOf(text) {
  const m = /\d{4}/.exec(String(text || ''));
  return m ? m[0] : undefined;
}

function statusOfShow(text) {
  const t = String(text || '').toLowerCase();
  if (/returning|in production|planned|pilot/.test(t)) return 'ONGOING';
  if (/ended|cancel/.test(t)) return 'COMPLETED';
  return 'UNKNOWN';
}

function today() {
  const d = new Date();
  const p = (n) => (n < 10 ? '0' + n : String(n));
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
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
    this.serversCache = null;
    this.showCache = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return Object.keys(GENRES).map((id) => ({ id, label: GENRES[id].label }));
  }

  mapItem(item, kind) {
    const type = item.media_type === 'movie' || item.media_type === 'tv' ? item.media_type : kind;
    const title = cleanText(item.title || item.name);
    if (!type || !item.id || !title) return null;
    return {
      mangaId: `${type}~${item.id}`,
      title,
      image: posterOf(item.poster_path, 'w342'),
      ageRating: ageRatingOf(item),
      webURL: `${SITE}/watch/${type}-${slugOf(title)}-${watchCode(item.id)}`,
      medium: 'anime',
    };
  }

  async getSearchResults(request, metadata) {
    const query = cleanText(request && request.title);
    const page = (metadata && metadata.page) || 1;
    if (query) {
      if (page > 1) return { results: [] };
      const found = await this.action('search', { query });
      const results = (Array.isArray(found) ? found : []).filter((x) => x && x.media_type !== 'person').map((x) => this.mapItem(x, null)).filter(Boolean);
      return { results };
    }
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const tag = included.length ? String(included[0].id || included[0]) : '';
    let name = feed.action;
    let body;
    if (tag) {
      const genre = GENRES[tag] && GENRES[tag][feed.kind];
      if (!genre) return { results: [] };
      name = 'discoverByGenre';
      body = { mediaType: feed.kind, genres: String(genre), sortBy: 'popularity.desc', page };
    } else if (name === 'catalogueTrending') body = { mediaType: feed.kind, period: 'day', page };
    else if (name === 'catalogueLatest') body = { mediaType: feed.kind, page };
    else body = { mediaType: feed.kind, genres: '', sortBy: 'popularity.desc', page };
    let data = await this.action(name, body);
    for (let again = 0; again < 2 && page === 1 && !(data && Array.isArray(data.results) && data.results.length); again++) {
      data = await this.action(name, body);
    }
    const list = data && Array.isArray(data.results) ? data.results : [];
    const results = list.map((x) => this.mapItem(x, feed.kind)).filter(Boolean);
    const total = Math.min(Number((data && (data.totalPages || data.total_pages)) || 1), 500);
    return results.length > 0 && page < total ? { results, metadata: { page: page + 1 } } : { results };
  }

  async getMangaDetails(mangaId) {
    const { kind, tmdb } = parseId(mangaId);
    const html = await this.watchPage(kind, tmdb);
    const $ = cheerio.load(html);
    if (kind === 'tv') {
      const show = this.showOf(tmdb, $);
      const info = {
        title: cleanText(show.name) || cleanText($('h1').first().text()),
        image: posterOf(show.poster_path, 'w500') || cleanText($('meta[property="og:image"]').attr('content')),
        desc: cleanText(show.overview),
        status: statusOfShow(show.status),
        tags: (show.genres || []).map((g) => cleanText(g.name)).filter(Boolean),
        webURL: `${SITE}/watch/tv-${slugOf(show.name)}-${watchCode(tmdb)}`,
        medium: 'anime',
      };
      info.completed = info.status === 'COMPLETED';
      const creators = (show.created_by || []).map((c) => cleanText(c.name)).filter(Boolean);
      if (creators.length) info.author = creators.join(', ');
      const year = yearOf(show.first_air_date);
      if (year) info.releaseDate = year;
      const age = ageRatingOf(show);
      if (age !== undefined) info.ageRating = age;
      return { mangaInfo: info };
    }
    const title = cleanText($('h1').first().text());
    if (!title) throw new Error('PressPlayZ: title page not found');
    const info = {
      title,
      image: cleanText($('meta[property="og:image"]').attr('content')),
      desc: cleanText(($('meta[name="description"]').attr('content') || '').replace(/^Watch .*? online free in HD on PressPlayZ\.\s*/i, '')),
      status: 'COMPLETED',
      completed: true,
      tags: [],
      webURL: `${SITE}/watch/movie-${slugOf(title)}-${watchCode(tmdb)}`,
      medium: 'anime',
    };
    const yearInTitle = /\((\d{4})\)/.exec(cleanText($('title').first().text()));
    if (yearInTitle) info.releaseDate = yearInTitle[1];
    try {
      const found = await this.action('search', { query: title });
      const hit = (Array.isArray(found) ? found : []).filter((x) => x && x.id === tmdb && x.media_type === 'movie')[0];
      if (hit) {
        if (cleanText(hit.overview)) info.desc = cleanText(hit.overview);
        info.tags = (hit.genre_ids || []).map((id) => MOVIE_GENRE_NAMES[id]).filter(Boolean);
        if (hit.poster_path) info.image = posterOf(hit.poster_path, 'w500');
        const y = yearOf(hit.release_date);
        if (y) info.releaseDate = y;
        const age = ageRatingOf(hit);
        if (age !== undefined) info.ageRating = age;
      }
    } catch (e) {
      console.error('PressPlayZ search lookup failed: ' + (e && e.message));
    }
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const { kind, tmdb } = parseId(mangaId);
    if (kind === 'movie') return [{ id: 'movie', chapterId: 'movie', name: 'Full movie', number: 1 }];
    let show = this.showCache.get(tmdb);
    if (!show) {
      const $ = cheerio.load(await this.watchPage('tv', tmdb));
      show = this.showOf(tmdb, $);
    }
    const seasons = (show.seasons || []).map((s) => s.season_number).filter((n) => Number.isFinite(n) && n >= 1);
    if (!seasons.length) throw new Error('PressPlayZ has no episodes for this series yet');
    const rows = [];
    const now = today();
    for (let i = 0; i < seasons.length; i += 5) {
      const batch = seasons.slice(i, i + 5);
      const loaded = await Promise.all(batch.map((n) => this.season(tmdb, n)));
      loaded.forEach((season, at) => {
        ((season && season.episodes) || []).forEach((ep) => {
          const air = String(ep.air_date || '');
          if (air && air > now) return;
          const number = Number(ep.episode_number);
          if (!Number.isFinite(number)) return;
          const name = cleanText(ep.name);
          const row = { id: `s${batch[at]}e${number}`, name: name ? `Episode ${number}: ${name}` : `Episode ${number}`, number, season: batch[at] };
          if (name) row.title = name;
          if (ep.still_path) row.thumbnail = posterOf(ep.still_path, 'w300');
          if (cleanText(ep.overview)) row.summary = cleanText(ep.overview);
          if (Number(ep.runtime) > 0) row.duration = Math.round(Number(ep.runtime) * 60);
          const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(air);
          if (m) row.time = Date.UTC(+m[1], +m[2] - 1, +m[3]);
          rows.push(row);
        });
      });
    }
    if (!rows.length) throw new Error('PressPlayZ has no aired episodes for this series yet');
    rows.sort((x, y) => y.season - x.season || y.number - x.number);
    const many = new Set(rows.map((r) => r.season)).size > 1;
    return rows.map((r) => {
      const out = { id: r.id, chapterId: r.id, name: r.name, number: r.number };
      if (r.time !== undefined && r.time > 1e11) out.time = r.time;
      ['title', 'thumbnail', 'summary', 'duration'].forEach((k) => {
        if (r[k] !== undefined) out[k] = r[k];
      });
      if (many) {
        out.season = String(r.season);
        out.seasonName = `Season ${r.season}`;
      }
      return out;
    });
  }

  async getVideos(mangaId, chapterId) {
    const { kind, tmdb } = parseId(mangaId);
    let path;
    let season = 0;
    let episode = 0;
    if (kind === 'movie') path = `movie/${tmdb}`;
    else {
      const ep = /^s(\d+)e(\d+)$/.exec(String(chapterId || ''));
      if (!ep) throw new Error('PressPlayZ: unknown episode id ' + chapterId);
      path = `tv/${tmdb}/${ep[1]}/${ep[2]}`;
      season = Number(ep[1]);
      episode = Number(ep[2]);
    }
    const lists = this.subtitlesOf(kind, tmdb, season, episode);
    const servers = await this.playerServers();
    const active = (pattern) => servers.some((s) => s && s.active !== false && pattern.test(`${s.id} ${s.movieUrl} ${s.tvUrl}`));
    const sparkListed = active(/moviesapi\.to|vidspark\.to/i);
    const fastListed = active(/vidfast\./i);
    if (!sparkListed && !fastListed) throw new Error('PressPlayZ lists no server this app can play for this title (it reads only the VidSpark and VidFast servers)');
    const out = [];
    let failure = null;
    if (sparkListed) {
      try {
        out.push(await this.vidSpark(path));
      } catch (e) {
        if (!fastListed || (e && (e.kind === 'challenge' || e.kind === 'blocked' || /allowed hosts/i.test(String(e.message))))) throw e;
        failure = e;
      }
    }
    if (fastListed) out.push(this.vidFast(kind, tmdb, chapterId));
    if (!out.length) throw failure || new Error('PressPlayZ has no stream for this title');
    const found = await lists;
    out.forEach((v) => {
      if (!(v.subtitles && v.subtitles.length)) withSubtitles(v, found);
    });
    return out;
  }

  async imdbOf(kind, tmdb) {
    const key = `${kind}~${tmdb}`;
    if (!this.imdbIds) this.imdbIds = new Map();
    if (this.imdbIds.has(key)) return this.imdbIds.get(key);
    let imdb = '';
    try {
      const answer = await Promise.race([
        this.requests.schedule(App.createRequest({ url: `https://cno.to/api/${kind === 'movie' ? 'movie' : 'tv'}/${tmdb}`, method: 'GET', headers: { Accept: 'application/json' } })),
        new Promise((resolve) => setTimeout(() => resolve(null), 2000)),
      ]);
      if (answer && answer.status === 200) imdb = String((JSON.parse(String(answer.data || '{}')) || {}).imdbId || '');
    } catch (e) {
      if (e && (e.kind === 'blocked' || /allowed hosts/i.test(String(e.message)))) throw e;
    }
    if (/^tt\d+$/.test(imdb)) this.imdbIds.set(key, imdb);
    return /^tt\d+$/.test(imdb) ? imdb : '';
  }

  async subtitlesOf(kind, tmdb, season, episode) {
    const imdb = await this.imdbOf(kind, tmdb);
    return imdbSubtitles(this.requests, kind === 'movie' ? 'movie' : 'series', imdb, season, episode);
  }

  vidFast(kind, tmdb, chapterId) {
    let url = `https://vidfast.vc/movie/${tmdb}`;
    if (kind === 'tv') {
      const ep = /^s(\d+)e(\d+)$/.exec(String(chapterId || ''));
      url = `https://vidfast.vc/tv/${tmdb}/${ep[1]}/${ep[2]}`;
    }
    return { url, type: 'embed', quality: 'VidFast, Auto', server: 'VidFast' };
  }

  async playerServers() {
    if (this.serversCache) return this.serversCache;
    const text = await this.text(`${SITE}/api/player-servers`, { Accept: 'application/json' });
    let list = [];
    try {
      list = JSON.parse(text);
    } catch (e) {
      list = [];
    }
    this.serversCache = Array.isArray(list) ? list : [];
    return this.serversCache;
  }

  async vidSpark(path) {
    let api = null;
    let data = null;
    let base = SPARKS[sparkIndex];
    let failure = null;
    let challenge = null;
    for (let i = 0; i < SPARKS.length; i++) {
      const index = (sparkIndex + i) % SPARKS.length;
      let answer;
      try {
        answer = await this.send({
          url: `${SPARKS[index]}/api/vidora/v1/${path}`,
          method: 'GET',
          headers: { 'User-Agent': UA, Accept: 'application/json', 'x-player-key': SPARK_KEY, Referer: `${SPARKS[index]}/${path}` },
        });
      } catch (e) {
        if (e && (e.kind === 'blocked' || /allowed hosts/i.test(String(e.message)))) throw e;
        if (e && e.kind === 'challenge') challenge = challenge || e;
        else failure = failure || e;
        continue;
      }
      let parsed = null;
      try {
        parsed = JSON.parse(answer.data);
      } catch (e) {
        parsed = null;
      }
      const down = answer.status === 403 || answer.status === 451 || answer.status >= 500 || (answer.status >= 200 && answer.status < 300 && !parsed);
      if (!api || !down) {
        api = answer;
        data = parsed;
        base = SPARKS[index];
      }
      if (!down) {
        sparkIndex = index;
        break;
      }
    }
    if (!api) throw challenge || failure;
    if (api.status === 404) throw new Error('VidSpark: ' + ((data && data.message) || 'no stream for this title yet'));
    if (api.status >= 500) throw new Error(`VidSpark is not answering for this title (HTTP ${api.status})`);
    if (api.status < 200 || api.status >= 300 || !data) throw new Error(`VidSpark: HTTP ${api.status}`);
    const source = data.sources && data.sources[0];
    if (!data.result || !source || !source.url) throw new Error('VidSpark gave no stream for this title');
    const subtitles = [];
    (source.tracks || []).forEach((track) => {
      if (!track || !track.file) return;
      const code = (/_([a-z]{3})(?:_[a-z]+)?\.vtt/i.exec(track.file) || [])[1];
      subtitles.push({ url: track.file, label: cleanText(track.label) || 'Subtitles', language: SUBTITLE_CODES[String(code || '').toLowerCase()] || String(code || '').toLowerCase() });
    });
    const english = subtitles.some((t) => t.language === 'en');
    const parts = ['VidSpark', 'Auto'];
    if (subtitles.length) parts.push(subtitles.length <= 3 ? 'Softsub: ' + subtitles.map((t) => t.label).join(', ') : english ? `Softsub: English and ${subtitles.length - 1} more` : `Softsub: ${subtitles.length} languages`);
    const video = { url: source.url, quality: parts.join(', '), type: 'hls', server: 'VidSpark', headers: { Referer: `${base}/` } };
    if (subtitles.length) video.subtitles = subtitles;
    return video;
  }

  showOf(tmdb, $) {
    const island = $('astro-island').filter((_, el) => /TVShowPlayer/.test($(el).attr('component-url') || '')).first();
    if (!island.length) throw new Error('PressPlayZ: series page has no show data');
    const props = astroProps(island.attr('props'));
    const show = props.result;
    if (!show || !show.name) throw new Error('PressPlayZ: series page has no show data');
    this.showCache.set(tmdb, show);
    return show;
  }

  async season(tmdb, number) {
    let last = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const text = await this.text(`${SITE}/api/tmdb/season/${tmdb}/${number}`, { Accept: 'application/json' });
        return JSON.parse(text);
      } catch (e) {
        if (e && e.kind === 'challenge') throw e;
        last = e;
      }
    }
    throw new Error(`PressPlayZ: season ${number} did not load (${last && last.message}), try again`);
  }

  async watchPage(kind, tmdb) {
    let last = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.text(`${SITE}/watch/${kind}-x-${watchCode(tmdb)}`);
      } catch (e) {
        if (e && e.kind === 'challenge') throw e;
        last = e;
      }
    }
    throw last || new Error('PressPlayZ: title page not found');
  }

  async action(name, body) {
    const response = await this.send({
        url: `${SITE}/_actions/${name}/`,
        method: 'POST',
        headers: { 'User-Agent': UA, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
    if (response.status < 200 || response.status >= 300) throw new Error(`PressPlayZ: ${name} answered HTTP ${response.status}`);
    return devalueParse(String(response.data || '[]'));
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async send(request) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await this.requests.schedule(App.createRequest(request));
      } catch (e) {
        if (e && e.kind === 'challenge') throw e;
        last = e;
      }
    }
    throw last;
  }

  async text(url, extraHeaders) {
    const response = await this.send({ url, method: 'GET', headers: Object.assign({ 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' }, extraHeaders || {}) });
    if (response.status === 404) throw new Error('PressPlayZ: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`PressPlayZ: HTTP ${response.status}`);
    return String(response.data || '');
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
