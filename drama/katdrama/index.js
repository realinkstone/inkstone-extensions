const SITE = 'https://dramahq.tv';
const CATALOG = `${SITE}/api/v1/catalog`;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const PLAYER = 'https://vidly.pro';
const SEAL_KEY = 'vY7#qL2!mZ9@wK4$';
const ORIGINAL_AUDIO = ['original', 'korean', 'chinese', 'mandarin', 'cantonese', 'japanese', 'thai'];
const FOREIGN_ORIGINAL = ['korean', 'chinese', 'mandarin', 'cantonese', 'japanese', 'thai'];
const SERVER_LIMIT_MS = 12000;

const FEEDS = [
  { id: 'kdrama', name: 'K-Dramas', types: 'tv', countries: 'KR', sort: 'popularity', drama: true },
  { id: 'kdrama-new', name: 'New K-Dramas', types: 'tv', countries: 'KR', sort: 'newest', drama: true },
  { id: 'cdrama', name: 'C-Dramas', types: 'tv', countries: 'CN', sort: 'popularity', drama: true, leave: '16' },
  { id: 'jdrama', name: 'J-Dramas', types: 'tv', countries: 'JP', sort: 'popularity', drama: true, leave: '16' },
  { id: 'thai', name: 'Thai Dramas', types: 'tv', countries: 'TH', sort: 'popularity', drama: true },
  { id: 'movies', name: 'Movies', types: 'movie', countries: 'KR,CN,JP,TH,TW,HK', sort: 'popularity' },
];

const GENRES = [
  ['10749', 'Romance'], ['35', 'Comedy'], ['10759', 'Action & Adventure'], ['9648', 'Mystery'], ['18', 'Drama'], ['14', 'Fantasy'], ['80', 'Crime'],
];

const ASIAN = ['ko', 'zh', 'cn', 'ja', 'th', 'tl', 'vi', 'id'];

const LANGUAGES = {
  english: 'en', arabic: 'ar', chinese: 'zh', danish: 'da', dutch: 'nl', finnish: 'fi', 'français': 'fr', french: 'fr', german: 'de', hindi: 'hi', indonesia: 'id', indonesian: 'id',
  italian: 'it', japanese: 'ja', khmer: 'km', korean: 'ko', malay: 'ms', polish: 'pl', 'português': 'pt', portuguese: 'pt', russian: 'ru', 'español': 'es', spanish: 'es', thai: 'th',
  turkish: 'tr', vietnamese: 'vi', 'ไทย': 'th', 'tiếng việt': 'vi',
  'اَلْعَرَبِيَّةُ': 'ar', 'বাংলা': 'bn', filipino: 'fil', tagalog: 'fil', 'هَرْشٜن هَوْس': 'ha', 'ਪੰਜਾਬੀ': 'pa', 'русский': 'ru', kiswahili: 'sw', swahili: 'sw', 'اُردُو': 'ur', '中文': 'zh',
  'हिन्दी': 'hi', 'українська': 'uk', deutsch: 'de', italiano: 'it', 'ภาษาไทย': 'th', hebrew: 'he', czech: 'cs', greek: 'el', hungarian: 'hu', norwegian: 'no', romanian: 'ro', swedish: 'sv',
};

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function parseId(mangaId) {
  const m = /^(tv|movie)~(\d+)$/.exec(String(mangaId || ''));
  if (!m) throw new Error('Kat Drama: unknown title id ' + mangaId);
  return { kind: m[1], tmdb: m[2] };
}

function thumb(url) {
  return String(url || '').replace('/t/p/w500/', '/t/p/w342/');
}

function languageCode(name) {
  return LANGUAGES[clean(name).toLowerCase()] || clean(name);
}

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function within(ms, promise) {
  return new Promise((resolve, reject) => {
    let done = false;
    setTimeout(() => {
      if (!done) {
        done = true;
        reject(new Error('timed out'));
      }
    }, ms);
    promise.then(
      (value) => {
        if (!done) {
          done = true;
          resolve(value);
        }
      },
      (error) => {
        if (!done) {
          done = true;
          reject(error);
        }
      }
    );
  });
}

function base64urlBytes(text) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const bytes = [];
  let bits = 0;
  let acc = 0;
  for (let i = 0; i < text.length; i++) {
    let v = alphabet.indexOf(text.charAt(i));
    if (v < 0) {
      const c = text.charAt(i);
      if (c === '+') v = 62;
      else if (c === '/') v = 63;
      else continue;
    }
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((acc >> bits) & 255);
      acc &= (1 << bits) - 1;
    }
  }
  return bytes;
}

function utf8Text(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i++];
    let cp;
    if (b < 128) cp = b;
    else if (b < 224) cp = ((b & 31) << 6) | (bytes[i++] & 63);
    else if (b < 240) {
      cp = ((b & 15) << 12) | ((bytes[i] & 63) << 6) | (bytes[i + 1] & 63);
      i += 2;
    } else {
      cp = ((b & 7) << 18) | ((bytes[i] & 63) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63);
      i += 3;
    }
    if (cp > 0xffff) {
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023));
    } else out += String.fromCharCode(cp);
  }
  return out;
}

function unseal(sealed) {
  if (String(sealed).indexOf('v1.') !== 0) throw new Error('Kat Drama: the stream list is not in the format this source knows');
  const all = base64urlBytes(String(sealed).slice(3));
  const nonce = all.slice(0, 12);
  const body = all.slice(12);
  const seeds = [];
  for (let n = 0; n < 4; n++) {
    let h = (0x811c9dc5 ^ Math.imul(0x9e3779b9, n)) >>> 0;
    for (let i = 0; i < SEAL_KEY.length; i++) h = Math.imul(h ^ SEAL_KEY.charCodeAt(i), 0x1000193) >>> 0;
    for (let i = 0; i < nonce.length; i++) h = Math.imul(h ^ nonce[i], 0x1000193) >>> 0;
    seeds.push(h);
  }
  let a = seeds[0];
  let b = seeds[1];
  let c = seeds[2];
  let d = seeds[3];
  let word = 0;
  for (let t = 0; t < body.length; t++) {
    if ((t & 3) === 0) {
      c >>>= 0;
      d >>>= 0;
      a >>>= 0;
      b >>>= 0;
      let x = (a + b) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (((c << 21) | (c >>> 11)) + (x = (x + (d = (d + 1) | 0)) | 0)) | 0;
      word = x >>> 0;
    }
    body[t] ^= (word >>> ((t & 3) * 8)) & 255;
  }
  return JSON.parse(utf8Text(body));
}

function flightOf(html) {
  const pieces = [];
  const re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    try {
      pieces.push(JSON.parse('"' + m[1] + '"'));
    } catch (e) {
    }
  }
  return pieces.join('');
}

function sealedOf(all) {
  const inline = /"sealed":"(v1\.[A-Za-z0-9_+\/=-]+)"/.exec(all);
  if (inline) return inline[1];
  const ref = /"sealed":"\$([0-9a-f]+)"/.exec(all);
  if (!ref) return null;
  const chunk = new RegExp('(?:^|\\n)' + ref[1] + ':T([0-9a-f]+),').exec(all);
  if (!chunk) return null;
  return all.substr(chunk.index + chunk[0].length, parseInt(chunk[1], 16));
}

function tokenOf(all) {
  const m = /"token":"([^"]+)"/.exec(all);
  return m ? m[1] : '';
}

function playable(list) {
  return Array.isArray(list) ? list.filter((s) => s && /^https?:\/\//.test(String(s.url || ''))) : [];
}

function audioRank(st) {
  const l = clean(st.language).toLowerCase();
  if (!l || ORIGINAL_AUDIO.indexOf(l) >= 0) return 0;
  if (l === 'english') return 1;
  return / sub$/.test(l) ? 3 : 2;
}

function heightOf(st) {
  return parseInt(String(st.quality || '').replace(/\D/g, ''), 10) || 0;
}

function subtitleFormat(url) {
  const m = /\.(srt|vtt)(?:[?#]|$)/i.exec(String(url || ''));
  return m ? m[1].toLowerCase() : undefined;
}

function videoOf(st, server) {
  const lang = clean(st.language);
  const parts = [];
  if (lang) {
    const hard = /^(.*?)\s+sub$/i.exec(lang);
    if (hard) parts.push(`Original audio, Hardsub ${hard[1]}`);
    else if (/^original$/i.test(lang)) parts.push('Original audio');
    else if (ORIGINAL_AUDIO.indexOf(lang.toLowerCase()) >= 0) parts.push(`${lang} audio`);
    else if (/^english$/i.test(lang)) parts.push('English audio');
    else parts.push(`${lang} audio Dub`);
  }
  const quality = clean(st.quality);
  if (quality) parts.push(quality);
  const subs = [];
  const used = new Set();
  (Array.isArray(st.subtitles) ? st.subtitles : []).forEach((t) => {
    if (!t || !/^https?:\/\//.test(String(t.url || ''))) return;
    const base = clean(t.label || t.lang) || 'Subtitles';
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}`;
    used.add(name.toLowerCase());
    const code = clean(t.lang);
    const entry = { url: t.url, label: name, language: /^[a-z]{2,3}$/.test(code) ? (code === 'iw' ? 'he' : code) : languageCode(base) };
    const format = subtitleFormat(t.url);
    if (format) entry.format = format;
    subs.push(entry);
  });
  const ordered = subs.filter((t) => t.language === 'en').concat(subs.filter((t) => t.language !== 'en'));
  if (ordered.length) {
    const english = ordered.some((t) => t.language === 'en');
    parts.push(ordered.length <= 3 ? 'Softsub: ' + ordered.map((t) => t.label).join(', ') : english ? `Softsub: English and ${ordered.length - 1} more` : `Softsub: ${ordered.length} languages`);
  }
  const isFile = /\.mp4(?:[?#]|$)/i.test(String(st.url || ''));
  const video = { url: st.url, quality: parts.join(', ') || 'Auto', type: isFile ? 'mp4' : 'hls', server, headers: { Referer: `${PLAYER}/`, Origin: PLAYER } };
  if (ordered.length) video.subtitles = ordered;
  return video;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.cache = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: g[0], label: g[1] }));
  }

  async catalog(path, keep) {
    const hit = this.cache.get(path);
    if (hit && Date.now() - hit.at < keep) return hit.value;
    let response = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await this.requests.schedule(App.createRequest({ url: `${CATALOG}${path}`, method: 'GET', headers: { 'User-Agent': UA, Accept: 'application/json', Referer: `${SITE}/` } }));
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        if (attempt) throw new Error('Kat Drama did not get an answer in time, try again');
        continue;
      }
      if (response.status < 500 && response.status !== 429) break;
    }
    if (response.status === 429) throw new Error('Kat Drama: the catalog asks to slow down (HTTP 429), try again in a minute');
    if (response.status === 404) throw new Error('Kat Drama: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`Kat Drama: HTTP ${response.status}`);
    let value;
    try {
      value = JSON.parse(String(response.data || ''));
    } catch (e) {
      throw new Error('Kat Drama: the catalog answered a page that is not data');
    }
    if (keep) {
      this.cache.set(path, { at: Date.now(), value });
      if (this.cache.size > 40) this.cache.delete(this.cache.keys().next().value);
    }
    return value;
  }

  async getSearchResults(request, metadata) {
    const query = clean(request && request.title);
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const genre = included.length && included[0] && /^\d+$/.test(String(included[0].id)) ? String(included[0].id) : '';

    let path;
    if (query) {
      path = `/search?q=${encodeURIComponent(query)}&page=${page}`;
    } else {
      const parts = [`scope=global`, `types=${feed.types}`, `countries=${feed.countries}`, `sort=${feed.sort}`];
      const include = genre || (feed.drama ? '18' : '');
      if (include) parts.push(`includeGenres=${include}`);
      if (feed.leave && include !== feed.leave) parts.push(`excludeGenres=${feed.leave}`);
      path = `/discover?${parts.join('&')}&page=${page}`;
    }
    const data = await this.catalog(path, 300000);
    const found = Array.isArray(data && data.results) ? data.results : [];
    const asian = (r) => ASIAN.indexOf(String(r && r.originalLanguage)) >= 0;
    const listed = query ? found.filter(asian).concat(found.filter((r) => !asian(r))) : found;
    const today = new Date().toISOString().slice(0, 10);
    const results = [];
    const seen = new Set();
    for (const r of listed) {
      const kind = r && r.mediaType === 'movie' ? 'movie' : r && r.mediaType === 'tv' ? 'tv' : '';
      const title = clean(r && r.title);
      if (!kind || !r.id || !title) continue;
      if (!query && feed.sort === 'newest' && String(r.releaseDate || '') > today) continue;
      const mangaId = `${kind}~${r.id}`;
      if (seen.has(mangaId)) continue;
      seen.add(mangaId);
      const card = { mangaId, title, image: thumb(r.posterSm || r.poster), medium: 'anime' };
      if (r.year) card.summary = String(r.year);
      if (r.adult === true || r.softcore === true) card.ageRating = 18;
      results.push(card);
    }
    const pages = Number(data && data.totalPages) || 0;
    return { results, metadata: page < pages && found.length ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const { kind, tmdb } = parseId(mangaId);
    const d = await this.catalog(`/detail/${kind}/${tmdb}`, 120000);
    if (!d || !clean(d.title)) throw new Error('Kat Drama: title not found');
    const names = (list) => (Array.isArray(list) ? list : []).map((p) => clean(p && p.name)).filter(Boolean);
    const done = kind === 'movie' || /ended|canceled|cancelled/i.test(clean(d.status));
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
      webURL: /^\//.test(String(d.detailUrl || '')) ? `${SITE}${d.detailUrl}` : SITE,
      medium: 'anime',
    };
    if (d.year) info.year = String(d.year);
    if (d.backdrop) info.banner = String(d.backdrop);
    if (Number(d.rating) > 0) info.rating = Number(d.rating);
    const cast = (Array.isArray(d.cast) ? d.cast : []).slice(0, 20).filter((p) => p && p.name).map((p) => {
      const person = { name: clean(p.name) };
      if (p.profile) person.image = String(p.profile);
      if (p.character) person.role = clean(p.character);
      return person;
    });
    if (cast.length) info.cast = cast;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const { kind, tmdb } = parseId(mangaId);
    const d = await this.catalog(`/detail/${kind}/${tmdb}`, 120000);
    if (kind === 'movie') {
      const row = { id: '1:1', chapterId: '1:1', name: 'Full movie', number: 1 };
      if (Number(d && d.runtimeMin) > 0) row.duration = Number(d.runtimeMin) * 60;
      return [row];
    }
    const seasons = [];
    for (const x of Array.isArray(d && d.seasons) ? d.seasons : []) {
      const n = Number(x && x.seasonNumber);
      if (Number.isFinite(n) && n > 0 && seasons.indexOf(n) < 0) seasons.push(n);
    }
    if (!seasons.length) seasons.push(1);
    const loaded = [];
    for (let at = 0; at < seasons.length; at += 4) {
      loaded.push(...(await Promise.all(seasons.slice(at, at + 4).map((n) => this.catalog(`/tv/${tmdb}/season/${n}`, 120000)))));
    }
    const rows = [];
    loaded.forEach((data, index) => {
      const season = seasons[index];
      for (const e of Array.isArray(data && data.episodes) ? data.episodes : []) {
        const number = Number(e && e.episodeNumber);
        if (!Number.isFinite(number) || number <= 0 || e.isLocked || (e.releaseStatus && e.releaseStatus !== 'released')) continue;
        const named = clean(e.name);
        const title = named && !/^Episode\s+\d+$/i.test(named) ? named : '';
        const row = { id: `${season}:${number}`, chapterId: `${season}:${number}`, name: title ? `Episode ${number}: ${title}` : `Episode ${number}`, number, season };
        if (title) row.title = title;
        const time = Date.parse(e.airDate || '');
        if (Number.isFinite(time)) row.time = time;
        if (Number(e.runtime) > 0) row.duration = Number(e.runtime) * 60;
        if (e.still) row.thumbnail = String(e.still);
        if (clean(e.overview)) row.summary = clean(e.overview);
        rows.push(row);
      }
    });
    if (!rows.length) throw new Error('Kat Drama has no episodes for this title yet');
    rows.sort((a, b) => b.season - a.season || b.number - a.number);
    const many = new Set(rows.map((r) => r.season)).size > 1;
    return rows.map((r) => {
      const out = { id: r.id, chapterId: r.chapterId, name: r.name, number: r.number };
      if (r.title) out.title = r.title;
      if (r.time !== undefined) out.time = r.time;
      if (r.duration) out.duration = r.duration;
      if (r.thumbnail) out.thumbnail = r.thumbnail;
      if (r.summary) out.summary = r.summary;
      if (many) {
        out.season = String(r.season);
        out.seasonName = `Season ${r.season}`;
      }
      return out;
    });
  }

  async getVideos(mangaId, chapterId) {
    const { kind, tmdb } = parseId(mangaId);
    const m = /^(\d+):(\d+(?:\.\d+)?)$/.exec(String(chapterId));
    if (!m) throw new Error('Kat Drama: unknown episode id ' + chapterId);
    const path = kind === 'movie' ? `/movie/${tmdb}` : `/tv/${tmdb}/${m[1]}/${m[2]}`;

    let payload = null;
    let token = '';
    let failure = null;
    const fresh = Date.now().toString(36);
    for (let attempt = 0; attempt < 3; attempt++) {
      let page;
      try {
        page = await this.playerText(`${PLAYER}${path}${attempt ? `?r=${fresh}${attempt}` : ''}`);
      } catch (e) {
        if (e && e.kind === 'challenge') throw e;
        failure = e;
        if (/HTTP 404/.test(String(e && e.message))) break;
        continue;
      }
      const flight = flightOf(page);
      const sealed = sealedOf(flight);
      let found = null;
      if (sealed) {
        try {
          found = unseal(sealed);
        } catch (e) {
          found = null;
        }
      }
      if (found) {
        payload = found;
        token = tokenOf(flight);
        if (Array.isArray(found.streams) && found.streams.length) break;
      }
    }
    if (!payload) {
      if (failure && !/HTTP 404/.test(String(failure.message))) throw failure;
      throw new Error('Kat Drama has no stream for this episode yet. A new episode can take a few hours, try again later.');
    }

    const label = (id, name) => clean(name) || (id ? String(id).charAt(0).toUpperCase() + String(id).slice(1) : 'Kat Drama');
    const defaultId = payload.provider && payload.provider.id;
    const videos = playable(payload.streams).map((st, i) => ({ st, i, server: label(defaultId, payload.provider && payload.provider.label) }));
    const others = (Array.isArray(payload.servers) ? payload.servers : []).filter((x) => x && x.id && x.id !== defaultId);
    const answers = token
      ? await Promise.all(others.map((x) => within(SERVER_LIMIT_MS, this.otherServer(kind, tmdb, x.id, token, m[1], m[2])).then((list) => ({ x, list }), (error) => ({ x, error }))))
      : [];
    const groups = [{ list: videos }];
    answers.forEach((a) => {
      if (a.list && a.list.length) groups.push({ list: a.list.map((st, i) => ({ st, i, server: label(a.x.id, a.x.label) })) });
    });
    const ordered = [];
    groups.forEach((g) => {
      g.list.sort((x, y) => audioRank(x.st) - audioRank(y.st) || heightOf(y.st) - heightOf(x.st) || x.i - y.i);
      g.list.forEach((e) => ordered.push(e));
    });
    const foreign = (st) => FOREIGN_ORIGINAL.indexOf(clean(st.language).toLowerCase()) >= 0;
    const hasSubs = (st) => Array.isArray(st.subtitles) && st.subtitles.some((t) => t && /^https?:\/\//.test(String(t.url || '')));
    const tier = (st) => (foreign(st) ? (hasSubs(st) ? 0 : 2) : 1);
    const out = ordered
      .map((e, n) => ({ e, n }))
      .sort((x, y) => tier(x.e.st) - tier(y.e.st) || x.n - y.n)
      .map((x) => videoOf(x.e.st, x.e.server));
    if (!out.length) {
      const challenged = answers.find((a) => a.error && a.error.kind === 'challenge');
      if (challenged) throw challenged.error;
      throw new Error('Kat Drama has no stream for this episode yet. A new episode can take a few hours, try again later.');
    }
    return out;
  }

  async otherServer(kind, tmdb, provider, token, season, episode) {
    let url = `${PLAYER}/api/sources?kind=${kind}&provider=${encodeURIComponent(provider)}&t=${encodeURIComponent(token)}&tmdb=${tmdb}`;
    if (kind === 'tv') url += `&s=${season}&e=${episode}`;
    const body = unseal((await this.playerText(url, 'text/plain,*/*')).trim());
    return playable(body && body.streams);
  }

  async playerText(url, accept) {
    let response = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const target = attempt ? `${url}${url.indexOf('?') >= 0 ? '&' : '?'}r=${attempt}` : url;
      let last = null;
      for (let again = 0; again < 2; again++) {
        try {
          response = await this.requests.schedule(App.createRequest({ url: target, method: 'GET', headers: { 'User-Agent': UA, Accept: accept || 'text/html,application/xhtml+xml' } }));
          last = null;
          break;
        } catch (e) {
          if (e && e.kind === 'challenge') throw e;
          last = e;
        }
      }
      if (last) throw last;
      if (response.status !== 429 && (response.status < 502 || response.status > 504)) break;
      if (attempt < 2) await pause(700 * (attempt + 1));
    }
    if (response.status === 404) throw new Error('Kat Drama: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`Kat Drama: HTTP ${response.status}`);
    return String(response.data || '');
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
