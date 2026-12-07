const SITE = 'https://anime.uniquestream.net';
const API = `${SITE}/api/v1`;
const PAGE_SIZE = 20;
const PROXIED = `${API}/hls/`;
const MOVIE = 'movie:';
const PLAYER_AGENT = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const PAGES_AT_ONCE = 12;

const FEEDS = [
  { id: 'new', name: 'New', path: 'videos/new' },
  { id: 'popular', name: 'Popular', path: 'videos/popular' },
];

const FACET_TAGS = [
  { id: 'status:ongoing', label: 'Ongoing' },
  { id: 'status:completed', label: 'Completed' },
  { id: 'audio:sub', label: 'Sub' },
  { id: 'audio:dub', label: 'Dub' },
  { id: 'type:movies', label: 'Movies' },
];

function bigPoster(url) {
  return url ? String(url).replace(/\/posters\/\d+x\d+\//, '/posters/480x720/') : undefined;
}

function imageOf(images, type) {
  const list = Array.isArray(images) ? images : [];
  const found = list.find((i) => i && i.type === type) || list[0];
  return found ? found.url : undefined;
}

function statusOf(status) {
  const s = String(status || '').toLowerCase();
  if (s.indexOf('airing') !== -1 || s.indexOf('ongoing') !== -1 || s.indexOf('releasing') !== -1) return 'ONGOING';
  if (s.indexOf('finished') !== -1 || s.indexOf('complete') !== -1 || s.indexOf('ended') !== -1) return 'COMPLETED';
  return 'UNKNOWN';
}

function toTitle(item) {
  return {
    mangaId: item.content_id,
    title: item.title || item.content_id,
    image: bigPoster(item.image),
    status: statusOf(item.status),
    tags: [item.subbed ? 'Sub' : null, item.dubbed ? 'Dub' : null].filter(Boolean),
    medium: 'anime',
  };
}

function languageName(code) {
  const names = { en: 'English', es: 'Spanish', pt: 'Portuguese', fr: 'French', de: 'German', it: 'Italian', ar: 'Arabic', ru: 'Russian', ja: 'Japanese', zh: 'Chinese', ko: 'Korean', id: 'Indonesian', ms: 'Malay', th: 'Thai', vi: 'Vietnamese', hi: 'Hindi', ta: 'Tamil', te: 'Telugu', pl: 'Polish', tr: 'Turkish', tl: 'Filipino', nl: 'Dutch', sv: 'Swedish', da: 'Danish', nb: 'Norwegian', fi: 'Finnish', he: 'Hebrew', el: 'Greek', cs: 'Czech', hu: 'Hungarian', ro: 'Romanian', uk: 'Ukrainian' };
  const base = String(code || '').split('-')[0].toLowerCase();
  const name = names[base] || code;
  return code && code.indexOf('-') !== -1 ? `${name} (${code.split('-')[1]})` : name;
}

function resolveUrl(base, rel) {
  if (/^https?:\/\//i.test(rel)) return rel;
  const origin = /^(https?:\/\/[^/]+)/i.exec(base)[1];
  if (rel.charAt(0) === '/') return origin + rel;
  const dir = base.split('?')[0].replace(/\/[^/]*$/, '/').slice(origin.length);
  const parts = (dir + rel).split('?');
  const out = [];
  for (const piece of parts[0].split('/')) {
    if (piece === '..') out.pop();
    else if (piece !== '.' && piece !== '') out.push(piece);
  }
  return `${origin}/${out.join('/')}${parts.length > 1 ? `?${parts.slice(1).join('?')}` : ''}`;
}

function unwrapKey(wrapped, mediaId) {
  const first16 = (hash) => CryptoJS.lib.WordArray.create(hash.words.slice(0, 4), 16);
  const clear = CryptoJS.AES.decrypt({ ciphertext: CryptoJS.enc.Base64.parse(String(wrapped).trim()) }, first16(CryptoJS.SHA256(`key${mediaId}`)), {
    iv: first16(CryptoJS.SHA256(`iv${mediaId}`)),
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });
  const hex = CryptoJS.enc.Hex.stringify(clear);
  return /^[0-9a-f]{32}$/.test(hex) ? hex : '';
}

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.keys = new Map();
    this.listed = new Map();
  }

  entry(item) {
    const before = this.listed.get(item.content_id);
    const status = statusOf(item.status);
    this.listed.set(item.content_id, { status: status === 'UNKNOWN' && before ? before.status : status, movie: item.type === 'movie' });
    return toTitle(item);
  }

  async text(url, headers) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers }));
    if (response.status < 200 || response.status >= 300) throw new Error(`UniqueStream: HTTP ${response.status}`);
    return String(response.data);
  }

  async hlsKey(playlist, mediaId) {
    if (this.keys.has(mediaId)) return this.keys.get(mediaId);
    let hex = '';
    for (let attempt = 0; attempt < 2 && !hex; attempt++) {
      try {
        const headers = { Referer: `${SITE}/` };
        let url = playlist;
        let body = await this.text(url, headers);
        let line = /#EXT-X-KEY:[^\n]*URI="([^"]+)"/.exec(body);
        if (!line) {
          const next = body.split(/\r?\n/).find((l) => l && l.charAt(0) !== '#');
          if (next) {
            url = resolveUrl(playlist, next.trim());
            body = await this.text(url, headers);
            line = /#EXT-X-KEY:[^\n]*URI="([^"]+)"/.exec(body);
          }
        }
        if (!line) break;
        hex = unwrapKey(await this.text(resolveUrl(url, line[1]), { Referer: `${SITE}/`, 'x-am-media-id': mediaId }), mediaId);
      } catch (e) {
        if (e && (e.kind === 'blocked' || e.kind === 'challenge' || /allowed hosts/.test(String(e.message)))) throw e;
        hex = '';
      }
    }
    if (hex) this.keys.set(mediaId, hex);
    return hex;
  }

  getSourceFeeds() {
    return FEEDS.map((feed) => ({ id: feed.id, name: feed.name }));
  }

  loadGenres() {
    if (!this.genresRead) {
      this.genresRead = this.json(`${API}/genres`)
        .then((json) => {
          const list = Array.isArray(json && json.data) ? json.data : [];
          const genres = list
            .filter((g) => g && g.name && (g.series_count === undefined || Number(g.series_count) > 0))
            .map((g) => ({ id: String(g.name).trim().toLowerCase().replace(/\s+/g, '-'), label: String(g.title || g.name) }));
          if (!genres.length) throw new Error('UniqueStream: the genre list is empty');
          return genres;
        })
        .catch((e) => {
          this.genresRead = null;
          throw e;
        });
    }
    return this.genresRead;
  }

  async getSearchTags() {
    let tags = [];
    try {
      tags = (await this.loadGenres()).slice();
    } catch (e) {
      console.error('UniqueStream getSearchTags failed:', e);
    }
    return tags.concat(FACET_TAGS);
  }

  async getFilteredResults(query, picked, page) {
    const none = { results: [], metadata: undefined };
    const facets = {};
    let movies = false;
    for (const raw of picked) {
      const id = String(raw).trim().toLowerCase();
      const colon = id.indexOf(':');
      if (colon < 0) {
        if (!facets.genre) facets.genre = id.replace(/\s+/g, '-');
      } else {
        const kind = id.slice(0, colon);
        const value = id.slice(colon + 1);
        if (kind === 'type' && value === 'movies') movies = true;
        else if (kind === 'status' && (value === 'ongoing' || value === 'completed')) facets.status = facets.status || value;
        else if (kind === 'audio' && (value === 'sub' || value === 'dub')) facets.audio = facets.audio || value;
        else return none;
      }
    }
    if (movies && !query && !Object.keys(facets).length) {
      const json = await this.json(`${API}/videos/movies?limit=${PAGE_SIZE}&page=${page}`);
      const items = Array.isArray(json) ? json : [];
      return { results: items.map((item) => this.entry(item)), metadata: items.length >= PAGE_SIZE ? { page: page + 1 } : undefined };
    }
    let url = `${API}/search?page=${page}&limit=${PAGE_SIZE}&t=${movies ? 'movies' : 'all'}`;
    if (query) url += `&query=${encodeURIComponent(query)}`;
    for (const key of Object.keys(facets)) url += `&${key}=${encodeURIComponent(facets[key])}`;
    const json = await this.json(url);
    const series = Array.isArray(json.series) ? json.series : [];
    const films = Array.isArray(json.movies) ? json.movies : [];
    const totals = (json && json.totals) || {};
    const total = Math.max(Number(totals.series) || 0, Number(totals.movies) || 0);
    const more = total ? page * PAGE_SIZE < total : series.length + films.length >= PAGE_SIZE;
    return { results: series.concat(films).map((item) => this.entry(item)), metadata: more ? { page: page + 1 } : undefined };
  }

  async getSearchResults(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const page = (metadata && metadata.page) || 1;
    const picked = ((request && request.includedTags) || []).map((t) => String((t && t.id) || '')).filter(Boolean);
    if (picked.length) return this.getFilteredResults(query, picked, page);
    if (query) {
      const json = await this.json(`${API}/search?page=${page}&limit=${PAGE_SIZE}&query=${encodeURIComponent(query)}&t=all`);
      const items = [].concat(Array.isArray(json.series) ? json.series : [], Array.isArray(json.movies) ? json.movies : []);
      return { results: items.map((item) => this.entry(item)), metadata: items.length >= PAGE_SIZE ? { page: page + 1 } : undefined };
    }
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const json = await this.json(`${API}/${feed.path}?limit=${PAGE_SIZE}&page=${page}`);
    const items = Array.isArray(json) ? json : [];
    return { results: items.map((item) => this.entry(item)), metadata: items.length >= PAGE_SIZE ? { page: page + 1 } : undefined };
  }

  async lookup(mangaId) {
    const id = encodeURIComponent(mangaId);
    const known = this.listed.get(mangaId);
    if (!known || !known.movie) {
      try {
        return { movie: false, data: await this.json(`${API}/series/${id}`) };
      } catch (e) {
        if (e.status !== 404) throw e;
      }
    }
    return { movie: true, data: await this.json(`${API}/movie/${id}`) };
  }

  async getMangaDetails(mangaId) {
    const { movie, data } = await this.lookup(mangaId);
    const genres = Array.isArray(data.genre) ? data.genre.map((g) => (typeof g === 'string' ? g : g && (g.name || g.title))).filter(Boolean) : [];
    const known = this.listed.get(mangaId);
    return {
      mangaInfo: {
        title: data.title || mangaId,
        image: imageOf(data.images, 'poster_tall'),
        banner: imageOf(data.images, 'poster_wide'),
        desc: String(data.description || '').trim(),
        status: movie ? 'COMPLETED' : (known && known.status) || 'UNKNOWN',
        tags: genres,
        rating: typeof data.rating_avg === 'number' && data.rating_avg > 0 ? data.rating_avg : undefined,
        webURL: `${SITE}/${movie ? 'movies' : 'series'}/${mangaId}`,
        medium: 'anime',
      },
    };
  }

  async episodePage(seasonId, page) {
    const url = `${API}/season/${encodeURIComponent(seasonId)}/episodes?page=${page}&limit=${PAGE_SIZE}&order_by=asc`;
    for (let attempt = 1; ; attempt++) {
      try {
        const list = await this.json(url);
        if (!Array.isArray(list)) throw new Error('UniqueStream: the episode list did not load');
        return list;
      } catch (e) {
        if (attempt >= 3 || e.status === 404 || e.status === 429) throw e;
        await pause(700 * attempt);
      }
    }
  }

  async getChapters(mangaId) {
    const { movie, data } = await this.lookup(mangaId);
    if (movie) {
      const id = `${MOVIE}${mangaId}`;
      return [{ id, chapterId: id, name: 'Movie', number: 1 }];
    }
    const seasons = Array.isArray(data.seasons) ? data.seasons : [];
    const many = seasons.length > 1;
    const numbers = seasons.map((season) => Number(season.season_seq_number));
    const usable = new Set(numbers).size === numbers.length && numbers.every((n) => Number.isInteger(n) && n > 0);
    const jobs = [];
    seasons.forEach((season, index) => {
      const pages = Math.max(1, Math.ceil((Number(season.episode_count) || PAGE_SIZE) / PAGE_SIZE));
      for (let page = 1; page <= pages; page++) jobs.push({ season, order: usable ? numbers[index] : index + 1, page });
    });
    const lists = new Array(jobs.length);
    let next = 0;
    const worker = async () => {
      while (next < jobs.length) {
        const i = next++;
        const { season, order, page } = jobs[i];
        lists[i] = (await this.episodePage(season.content_id, page)).map((ep) => ({ ep, season, order }));
      }
    };
    await Promise.all(Array.from({ length: Math.min(PAGES_AT_ONCE, jobs.length) }, worker));
    const found = [].concat(...lists);
    const covers = new Map();
    for (const { ep, season } of found) {
      const still = ep && ep.image && ep.image.indexOf('/missing.') === -1 ? ep.image : null;
      const number = Number(ep && ep.episode_number);
      if (!still || ep.is_clip) continue;
      const rank = number >= 1 ? number : Number.MAX_SAFE_INTEGER;
      const best = covers.get(season.content_id);
      if (!best || rank < best.rank) covers.set(season.content_id, { rank, still });
    }
    const seen = new Set();
    const episodes = [];
    for (const { ep, season, order } of found) {
      if (!ep || !ep.content_id || seen.has(ep.content_id) || ep.is_clip) continue;
      seen.add(ep.content_id);
      const number = Number(ep.episode_number);
      const label = ep.episode || (Number.isFinite(number) ? number : '');
      const title = String(ep.title || '').trim();
      const named = title && !/^episode\s+[\d.]+$/i.test(title);
      const chapter = {
        id: ep.content_id,
        chapterId: ep.content_id,
        name: named ? (number >= 1 ? `Episode ${label}: ${title}` : title) : `Episode ${label}`,
        number: Number.isFinite(number) ? number : undefined,
      };
      if (many) {
        chapter.season = order;
        chapter.seasonName = season.title || undefined;
        const cover = covers.get(season.content_id);
        if (cover) chapter.seasonCover = cover.still;
      }
      episodes.push(chapter);
    }
    return episodes.reverse();
  }

  async getVideos(mangaId, chapterId) {
    const wanted = App.getSourceSetting('audio') || 'ja-JP';
    const film = String(chapterId).indexOf(MOVIE) === 0;
    const what = film ? `movie/${encodeURIComponent(String(chapterId).slice(MOVIE.length))}` : `episode/${encodeURIComponent(chapterId)}`;
    const media = await this.media(`${API}/${what}/media/dash/${encodeURIComponent(wanted)}`);
    const versions = [media && media.hls].concat((media && media.versions && media.versions.hls) || []).filter((v) => v && v.playlist);
    if (!versions.length) {
      if (media && media.autodl_queued) throw new Error('UniqueStream is still preparing this episode. Try again in a few minutes.');
      if (media && media.coming_soon) throw new Error('This episode is not on UniqueStream yet.');
      throw new Error('UniqueStream: this episode has no stream yet');
    }
    const rank = (v) => (v.locale === wanted ? 0 : v.locale === 'ja-JP' ? 1 : 2);
    const seen = new Set();
    const chosen = versions.filter((v) => !seen.has(v.locale) && seen.add(v.locale)).sort((a, b) => rank(a) - rank(b));
    const ids = chosen.map((v) =>
      v.playlist.indexOf(PROXIED) === 0
        ? ''
        : v.media_id || (/\/([0-9a-f]{32})_[^/]+\/master\.m3u8/.exec(v.playlist) || [])[1] || media.media_id || '');
    let keys = ids.map(() => '');
    const lead = ids.findIndex(Boolean);
    if (lead >= 0) {
      const trusted = this.keyTrustedAt && Date.now() - this.keyTrustedAt < 2 * 60 * 60 * 1000;
      const proven = trusted ? ids[lead] : await this.hlsKey(chosen[lead].playlist, ids[lead]);
      if (proven && proven === ids[lead]) {
        if (!trusted) this.keyTrustedAt = Date.now();
        keys = ids.map((id) => (/^[0-9a-f]{32}$/.test(id) ? id : ''));
      } else {
        this.keyTrustedAt = 0;
        keys = await Promise.all(chosen.map((v, i) => (i === lead ? proven : ids[i] ? this.hlsKey(v.playlist, ids[i]) : '')));
      }
    }
    return chosen.map((v, i) => {
      const video = {
        url: v.playlist,
        type: 'hls',
        server: 'UniqueStream',
        quality: v.locale ? `Auto, ${languageName(v.locale)} audio` : 'Auto',
        headers: { Referer: `${SITE}/` },
        subtitles: (Array.isArray(v.subtitles) ? v.subtitles : [])
          .filter((s) => s && s.url)
          .map((s) => ({ url: s.url, label: languageName(s.language), language: s.language })),
      };
      if (keys[i]) video.hlsKey = keys[i];
      return video;
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async media(url) {
    const headers = { 'User-Agent': PLAYER_AGENT };
    try {
      return await this.json(url, headers);
    } catch (e) {
      if (e.status !== 503) throw e;
      await pause(1200);
      return this.json(url, headers);
    }
  }

  async json(url, headers) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: Object.assign({ Accept: 'application/json' }, headers) }));
    if (response.status < 200 || response.status >= 300) {
      const error = new Error(
        response.status === 429
          ? 'UniqueStream is limiting requests from this connection. Wait a few minutes and try again.'
          : `UniqueStream: HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return JSON.parse(response.data);
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /media\.uniquestream\.net\/.*\/\d+x\d+\//.test(u),
      low: (u) => u.replace(/\/\d+x\d+\//, '/240x360/'),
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
