const SITE = 'https://animedub.app';
const PLAYER = 'https://ravok.buzz';

const FEEDS = [
  { id: 'popular', name: 'Popular', path: '/api/anime/most-popular/' },
  { id: 'recent', name: 'Recently Updated', path: '/api/anime/recently-added/' },
  { id: 'ongoing', name: 'Ongoing', path: '/api/anime/ongoing-anime/' },
  { id: 'tv', name: 'TV Series', path: '/api/anime/tv-anime/' },
  { id: 'movies', name: 'Movies', path: '/api/anime/anime-movies/' },
  { id: 'atoz', name: 'A to Z', path: '/api/anime/atoz/' },
];

const GENRES = [
  ['Action', 1], ['Comedy', 2], ['Adventure', 3], ['Drama', 4], ['Fantasy', 5], ['Supernatural', 6], ['Romance', 7], ['Thriller', 8], ['Psychological', 9], ['Mystery', 10],
  ['Sports', 11], ['Ecchi', 12], ['Hindi', 13], ['Tamil', 14], ['Telugu', 15], ['Malayalam', 16], ['Bengali', 17], ['Kannada', 18], ['Slice of Life', 19], ['Sci-Fi', 20],
  ['Animation', 21], ['Sci-Fi & Fantasy', 22], ['Action & Adventure', 23], ['Horror', 25],
];

const SUBTITLE_LANGUAGES = {
  english: 'en', hindi: 'hi', telugu: 'te', tamil: 'ta', kannada: 'kn', malayalam: 'ml', bengali: 'bn', marathi: 'mr', urdu: 'ur', japanese: 'ja', korean: 'ko',
  spanish: 'es', portuguese: 'pt', french: 'fr', german: 'de', italian: 'it', russian: 'ru', arabic: 'ar', indonesian: 'id', thai: 'th', vietnamese: 'vi', chinese: 'zh',
};

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function parseId(mangaId) {
  const id = String(mangaId || '');
  if (!/^\d{1,6}$/.test(id)) throw new Error('AnimeDUB: unknown title id ' + mangaId);
  return id;
}

function flightOf(html) {
  const re = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;
  let out = '';
  let m;
  while ((m = re.exec(html))) {
    try {
      out += JSON.parse(m[1]);
    } catch (e) {
    }
  }
  return out;
}

function valueAt(text, start) {
  const open = text.charAt(start);
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text.charAt(i);
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === open) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return '';
}

function jsonAfter(flight, key) {
  const at = flight.indexOf(key);
  if (at < 0) return null;
  const text = valueAt(flight, at + key.length);
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

function describe(text) {
  return String(text || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function statusOf(word) {
  const w = String(word || '').toUpperCase();
  if (w === 'RELEASING') return 'ONGOING';
  if (w === 'FINISHED') return 'COMPLETED';
  if (w === 'CANCELLED') return 'CANCELLED';
  if (w === 'HIATUS') return 'HIATUS';
  return 'UNKNOWN';
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pages = new Map();
    this.genres = null;
    this.index = null;
    this.indexAt = 0;
    this.indexPending = null;
    this.ratingIndex().catch(() => {});
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    const list = await this.genreList();
    return list.map((g) => ({ id: g.name, label: g.name }));
  }

  async send(url, options) {
    const o = options || {};
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const target = attempt === 0 || o.method === 'POST' ? url : url + (url.indexOf('?') >= 0 ? '&' : '?') + 'r=' + attempt;
        const response = await this.requests.schedule(
          App.createRequest({ url: target, method: o.method || 'GET', headers: Object.assign({ Accept: o.accept || '*/*' }, o.headers || {}), body: o.body })
        );
        if (response.status !== 429 && (response.status < 502 || response.status > 504)) return response;
        last = response;
      } catch (e) {
        if (e && (e.kind === 'blocked' || e.kind === 'challenge' || /allowed hosts/i.test(String(e.message)))) throw e;
        if (attempt === 1) throw e;
      }
      await pause(600);
    }
    return last;
  }

  async json(url) {
    const response = await this.send(url, { accept: 'application/json' });
    if (response.status < 200 || response.status >= 300) throw new Error(`AnimeDUB: HTTP ${response.status}`);
    let data;
    try {
      data = JSON.parse(response.data);
    } catch (e) {
      throw new Error('AnimeDUB: its api answered something that is not JSON (try again in a minute)');
    }
    return data;
  }

  async genreList() {
    if (this.genres) return this.genres;
    try {
      const data = await this.json(`${SITE}/api/genres/list/`);
      const list = (data && Array.isArray(data.data) ? data.data : []).filter((g) => g && g.id && clean(g.name)).map((g) => ({ id: Number(g.id), name: clean(g.name) }));
      if (list.length) {
        list.sort((a, b) => a.id - b.id);
        this.genres = list;
        return list;
      }
    } catch (e) {
    }
    return GENRES.map(([name, id]) => ({ id, name }));
  }

  async seriesPage(id, episode) {
    const key = `${id}/${episode}`;
    const hit = this.pages.get(key);
    if (hit && Date.now() - hit.at < 60000) return hit.promise;
    const promise = this.page(id, episode);
    this.pages.set(key, { at: Date.now(), promise });
    promise.catch(() => this.pages.delete(key));
    if (this.pages.size > 16) this.pages.delete(this.pages.keys().next().value);
    return promise;
  }

  async page(id, episode) {
    const response = await this.send(`${SITE}/series/${id}/x/${encodeURIComponent(String(episode))}`, { accept: 'text/html' });
    if (response.status === 500 || response.status === 404) throw new Error(`AnimeDUB: no such title or episode (HTTP ${response.status})`);
    if (response.status < 200 || response.status >= 300) throw new Error(`AnimeDUB: HTTP ${response.status}`);
    return flightOf(String(response.data || ''));
  }

  ratingIndex() {
    if (this.index && Date.now() - this.indexAt < 1800000) return Promise.resolve(this.index);
    if (!this.indexPending) {
      this.indexPending = this.readIndex().then(
        (set) => {
          this.index = set;
          this.indexAt = Date.now();
          this.indexPending = null;
          return set;
        },
        (error) => {
          this.indexPending = null;
          throw error;
        }
      );
    }
    return this.indexPending;
  }

  async readIndex() {
    const list = await this.genreList();
    const ecchi = list.find((g) => /^ecchi$/i.test(g.name));
    const set = new Set();
    if (!ecchi) return set;
    for (let page = 1; page <= 20; page++) {
      const data = await this.json(`${SITE}/api/anime/genre/?${qs({ id: ecchi.id, page })}`);
      if (!data || data.status !== 200 || !Array.isArray(data.data)) throw new Error('AnimeDUB: could not read which titles are rated 16, try again in a minute');
      for (const item of data.data) if (item && item.id !== undefined) set.add(String(item.id));
      if (!(Number(data.currentPage) < Number(data.totalPages))) return set;
    }
    throw new Error('AnimeDUB: the Ecchi list did not end, try again in a minute');
  }

  card(item, ecchi, allEcchi) {
    const id = String(item.id);
    const count = Number(item.totalEpisodes);
    const out = {
      mangaId: id,
      title: clean(item.title) || id,
      image: clean(item.imageUrl),
      medium: 'anime',
      ageRating: allEcchi || ecchi.has(id) ? 16 : 0,
    };
    const parts = [];
    const format = clean(item.format);
    if (format) parts.push(format === 'MOVIE' ? 'Movie' : format);
    if (count > 0) parts.push(`${count} ${count === 1 ? 'episode' : 'episodes'}`);
    if (parts.length) out.summary = parts.join(', ');
    return out;
  }

  async getSearchResults(request, metadata) {
    const query = clean(request && request.title);
    const tags = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const page = (metadata && metadata.page) || 1;
    const rated = this.ratingIndex();
    rated.catch(() => {});
    let data;
    let genre = null;
    if (query) {
      data = await this.json(`${SITE}/api/search/anime?${qs({ query, page })}`);
    } else if (tags.length) {
      const wanted = String(tags[0].id || tags[0]).toLowerCase();
      genre = (await this.genreList()).find((g) => g.name.toLowerCase() === wanted);
      if (!genre) return { results: [], metadata: undefined };
      data = await this.json(`${SITE}/api/anime/genre/?${qs({ id: genre.id, page })}`);
    } else {
      const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
      data = await this.json(`${SITE}${feed.path}?${qs({ page, limit: 30 })}`);
    }
    if (!data || (data.status !== undefined && data.status !== 200)) throw new Error('AnimeDUB: the list did not load, try again in a minute');
    const items = Array.isArray(data.data) ? data.data : data.data && Array.isArray(data.data.animes) ? data.data.animes : null;
    if (!items) throw new Error('AnimeDUB: the list did not load, try again in a minute');
    const paging = data.pagination || data;
    const ecchi = await rated;
    const seen = new Set();
    const results = [];
    for (const item of items) {
      if (!item || item.id === undefined || seen.has(item.id)) continue;
      seen.add(item.id);
      results.push(this.card(item, ecchi, genre && /^ecchi$/i.test(genre.name)));
    }
    const more = Number(paging.currentPage) < Number(paging.totalPages) && items.length > 0;
    return { results, metadata: more ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const id = parseId(mangaId);
    const flight = await this.seriesPage(id, 1);
    const anime = jsonAfter(flight, '"animeData":');
    if (!anime || !clean(anime.title)) throw new Error('AnimeDUB: title not found');
    const genres = (Array.isArray(anime.genres) ? anime.genres : []).map((g) => clean(g && g.name)).filter(Boolean);
    const studios = (Array.isArray(anime.studios) ? anime.studios : []).map((s) => clean(s && s.name)).filter(Boolean);
    const cover = clean(anime.imageUrl).replace('/cover/medium/', '/cover/large/');
    const info = {
      title: clean(anime.title),
      image: cover,
      desc: describe(anime.description) || undefined,
      status: statusOf(anime.status),
      tags: genres,
      webURL: `${SITE}/series/${id}/x/1`,
      medium: 'anime',
      ageRating: genres.some((g) => /^ecchi$/i.test(g)) ? 16 : 0,
    };
    if (studios.length) info.author = studios.join(', ');
    if (anime.year) info.releaseDate = String(anime.year);
    info.completed = info.status === 'COMPLETED';
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const id = parseId(mangaId);
    const flight = await this.seriesPage(id, 1);
    const rows = jsonAfter(flight, '"episodesDetails":');
    if (!Array.isArray(rows)) throw new Error('AnimeDUB: the episode list of this title could not be read');
    const seen = new Set();
    const out = [];
    for (const row of rows) {
      const n = Number(row && row.number);
      if (!Number.isFinite(n) || n <= 0) continue;
      const key = String(n);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id: key, chapterId: key, name: `Episode ${key}`, number: n });
    }
    if (!out.length) throw new Error('AnimeDUB has no episodes for this title yet');
    out.sort((a, b) => b.number - a.number);
    return out;
  }

  absolute(ref, base) {
    if (/^https?:\/\//i.test(ref)) return ref;
    const origin = (/^(https?:\/\/[^/]+)/i.exec(base) || [])[1] || '';
    if (ref.charAt(0) === '/') return origin + ref;
    return base.replace(/[?#].*$/, '').replace(/[^/]*$/, '') + ref;
  }

  async playable(master, text) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const lines = text.split('\n').map((l) => l.trim());
        const at = lines.findIndex((l) => l.indexOf('#EXT-X-STREAM-INF') === 0);
        if (at < 0 || !lines[at + 1]) return false;
        const variant = this.absolute(lines[at + 1], master);
        const plain = await this.send(variant, { accept: '*/*' });
        if (plain.status < 200 || plain.status >= 300) return false;
        const seg = String(plain.data || '').split('\n').map((l) => l.trim()).find((l) => l && l.charAt(0) !== '#');
        if (!seg) return false;
        const got = await this.send(this.absolute(seg, variant), { accept: '*/*', headers: { Range: 'bytes=0-1023' } });
        return got.status >= 200 && got.status < 400;
      } catch (e) {
        if (e && (e.kind === 'blocked' || e.kind === 'challenge' || /allowed hosts/i.test(String(e.message)))) throw e;
      }
      await pause(500);
    }
    return false;
  }

  async getVideos(mangaId, chapterId) {
    const id = parseId(mangaId);
    const episode = clean(chapterId);
    if (!/^\d+(\.\d+)?$/.test(episode)) throw new Error('AnimeDUB: unknown episode ' + chapterId);
    const flight = await this.seriesPage(id, episode);
    const data = jsonAfter(flight, '"episodeData":');
    const servers = data && Array.isArray(data.servers) ? data.servers : [];
    if (!servers.length) throw new Error('AnimeDUB lists no server for this episode yet');
    let player = null;
    for (const s of servers) {
      const m = /^https:\/\/ravok\.buzz\/video\/([0-9a-f]{32})/.exec(clean(s && s.url));
      if (m) {
        player = m[1];
        break;
      }
    }
    if (!player) throw new Error('AnimeDUB has this episode only on ' + servers.map((s) => clean(s && s.name)).filter(Boolean).join(' and ') + ', players this extension does not open');
    const pageRequest = this.playerPage(player, `${SITE}/series/${id}/x/${episode}`);
    pageRequest.catch(() => {});
    const response = await this.send(`${PLAYER}/player/index.php?data=${player}&do=getVideo`, {
      method: 'POST',
      accept: '*/*',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Referer: `${PLAYER}/video/${player}`, Origin: PLAYER },
      body: `hash=${player}&r=${encodeURIComponent(`${SITE}/series/${id}/x/${episode}`)}`,
    });
    let answer = null;
    try {
      answer = JSON.parse(String(response.data || ''));
    } catch (e) {
      throw new Error('AnimeDUB: its player no longer has this video (the player page says it was not found)');
    }
    const master = clean(answer && (answer.securedLink || (/\.m3u8/.test(String(answer.videoSource || '')) ? answer.videoSource : '')));
    if (!/^https?:\/\//.test(master)) throw new Error('AnimeDUB: its player gave no stream for this episode');
    const playlist = await this.send(master, { accept: '*/*' });
    const text = String(playlist.data || '');
    if (playlist.status !== 200 || text.indexOf('#EXTM3U') !== 0) throw new Error('AnimeDUB: its stream is not ready yet (try again in a minute)');
    if (!(await this.playable(master, text))) throw new Error('AnimeDUB: its stream host refused the first segment (HTTP 403 or no answer), so it cannot play right now');
    let top = 0;
    for (const h of text.match(/RESOLUTION=\d+x(\d+)/g) || []) top = Math.max(top, Number(h.split('x')[1]) || 0);
    const audio = [];
    for (const line of text.split('\n')) {
      if (line.indexOf('#EXT-X-MEDIA') !== 0 || !/TYPE=AUDIO/.test(line)) continue;
      const name = clean((/NAME="([^"]+)"/.exec(line) || [])[1]);
      if (name && audio.indexOf(name) < 0) audio.push(name);
    }
    const rank = (n) => (n === 'English' ? 0 : n === 'Japanese' ? 1 : 2);
    audio.sort((a, b) => rank(a) - rank(b));
    const shown = audio.slice(0, 3).join(', ') + (audio.length > 3 ? ` +${audio.length - 3}` : '');
    const subtitles = await this.subtitleTracks(await Promise.race([pageRequest, pause(8000).then(() => '')]));
    const names = [];
    for (const s of subtitles) if (names.indexOf(s.label.replace(/ \d+$/, '')) < 0) names.push(s.label.replace(/ \d+$/, ''));
    const subtitleNote = names.length ? `, Subtitles: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}` : '';
    const entry = {
      url: master,
      quality: `${top ? `Auto up to ${top}p` : 'Auto'} Dub${audio.length ? ` (${shown})` : ''}${subtitleNote}`,
      type: 'hls',
      server: 'Multi',
    };
    if (subtitles.length) entry.subtitles = subtitles;
    return [entry];
  }

  async playerPage(player, referer) {
    try {
      const response = await this.send(`${PLAYER}/video/${player}`, { accept: 'text/html', headers: { Referer: referer } });
      return response && response.status === 200 ? String(response.data || '') : '';
    } catch (e) {
      if (e && (e.kind === 'blocked' || e.kind === 'challenge')) throw e;
      return '';
    }
  }

  async subtitleTracks(html) {
    const found = /var playerjsSubtitle = "([^"]*)"/.exec(String(html || ''));
    if (!found) return [];
    const rows = [];
    const seen = new Set();
    for (const part of found[1].split(/,(?=\[)/)) {
      const m = /^\[([^\]]*)\](https?:\/\/\S+)$/.exec(part.trim());
      if (!m || seen.has(m[2])) continue;
      seen.add(m[2]);
      rows.push({ name: clean(m[1]) || 'Subtitles', url: m[2] });
    }
    const probed = await Promise.all(
      rows.slice(0, 12).map(async (row) => {
        try {
          const got = await Promise.race([this.send(row.url, { accept: '*/*', headers: { Range: 'bytes=0-2047' } }), pause(6000).then(() => null)]);
          if (!got || got.status < 200 || got.status >= 300) return null;
          const range = Object.keys(got.headers || {}).find((k) => k.toLowerCase() === 'content-range');
          const total = range ? Number((/\/(\d+)\s*$/.exec(String(got.headers[range])) || [])[1]) : String(got.data || '').length;
          return { total: Number.isFinite(total) && total > 0 ? total : String(got.data || '').length, head: String(got.data || '').replace(/^\uFEFF/, '') };
        } catch (e) {
          if (e && (e.kind === 'blocked' || e.kind === 'challenge')) throw e;
          return null;
        }
      })
    );
    const tracks = [];
    const languages = new Set();
    let english = 0;
    rows.slice(0, 12).forEach((row, i) => {
      const info = probed[i];
      const isEnglish = row.name.toLowerCase() === 'english';
      if (!info || info.total < (isEnglish ? 6000 : 12000)) return;
      if (isEnglish ? english >= 3 : languages.has(row.name.toLowerCase())) return;
      if (isEnglish) english++;
      else languages.add(row.name.toLowerCase());
      const format = /^WEBVTT/.test(info.head) ? 'vtt' : /^\[Script Info\]/i.test(info.head) ? 'ass' : 'srt';
      const track = { url: row.url, label: isEnglish && english > 1 ? `${row.name} ${english}` : row.name, format };
      const code = SUBTITLE_LANGUAGES[row.name.toLowerCase()];
      if (code) track.language = code;
      tracks.push(track);
    });
    return tracks;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /anilist\.co\/file\/anilistcdn\/media\/(anime|manga)\/cover\/(small|medium|large)\//.test(u),
      low: (u) => u.replace(/\/cover\/(small|medium|large)\//, '/cover/medium/'),
      high: (u) => u.replace(/\/cover\/(small|medium|large)\//, '/cover/large/'),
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
