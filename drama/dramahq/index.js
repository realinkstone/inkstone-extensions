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
