const SITE = 'https://bingr.one';
const API = 'https://api.bingr.one';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const SEAL_KEY = 'vY7#qL2!mZ9@wK4$';

const FEEDS = [
  { id: 'trending', name: 'Trending', path: '/api/trending/all' },
  { id: 'movies', name: 'Movies', path: '/api/discover/movie', kind: 'movie' },
  { id: 'series', name: 'Series', path: '/api/discover/tv', kind: 'tv' },
];

const GENRES = {
  action: { label: 'Action', movie: 28, tv: 10759, names: ['action', 'action & adventure'] },
  adventure: { label: 'Adventure', movie: 12, tv: 10759, names: ['adventure', 'action & adventure'] },
  animation: { label: 'Animation', movie: 16, tv: 16, names: ['animation'] },
  comedy: { label: 'Comedy', movie: 35, tv: 35, names: ['comedy'] },
  crime: { label: 'Crime', movie: 80, tv: 80, names: ['crime'] },
  documentary: { label: 'Documentary', movie: 99, tv: 99, names: ['documentary'] },
  drama: { label: 'Drama', movie: 18, tv: 18, names: ['drama'] },
  family: { label: 'Family', movie: 10751, tv: 10751, names: ['family'] },
  fantasy: { label: 'Fantasy', movie: 14, tv: 10765, names: ['fantasy', 'sci-fi & fantasy'] },
  history: { label: 'History', movie: 36, names: ['history'] },
  horror: { label: 'Horror', movie: 27, names: ['horror'] },
  kids: { label: 'Kids', tv: 10762, names: ['kids'] },
  music: { label: 'Music', movie: 10402, names: ['music'] },
  mystery: { label: 'Mystery', movie: 9648, tv: 9648, names: ['mystery'] },
  news: { label: 'News', tv: 10763, names: ['news'] },
  reality: { label: 'Reality', tv: 10764, names: ['reality'] },
  romance: { label: 'Romance', movie: 10749, names: ['romance'] },
  'sci-fi': { label: 'Sci-Fi', movie: 878, tv: 10765, names: ['science fiction', 'sci-fi & fantasy'] },
  soap: { label: 'Soap', tv: 10766, names: ['soap'] },
  talk: { label: 'Talk', tv: 10767, names: ['talk'] },
  thriller: { label: 'Thriller', movie: 53, names: ['thriller'] },
  'tv-movie': { label: 'TV Movie', movie: 10770, names: ['tv movie'] },
  war: { label: 'War', movie: 10752, tv: 10768, names: ['war', 'war & politics'] },
  western: { label: 'Western', movie: 37, tv: 37, names: ['western'] },
};

const AUDIO_NAMES = { Ptbr: 'Portuguese (Brazil)', Esla: 'Spanish (Latin America)', Ukr: 'Ukrainian' };
const SUBTITLE_CODES = {
  English: 'en', 'Français': 'fr', 'Português': 'pt', 'Русский': 'ru', 'हिन्दी': 'hi',
  Indonesian: 'id', Malay: 'ms', Filipino: 'fil', Kiswahili: 'sw', '中文': 'zh', 'Українська': 'uk',
  'বাংলা': 'bn', 'ਪੰਜਾਬੀ': 'pa', Spanish: 'es', 'Español': 'es', Deutsch: 'de', Italiano: 'it',
  'اَلْعَرَبِيَّةُ': 'ar', 'العربية': 'ar', Arabic: 'ar', 'اُردُو': 'ur', 'فارسی': 'fa', 'ภาษาไทย': 'th', 'Türkçe': 'tr', 'tiếng Việt': 'vi', 'Tiếng Việt': 'vi',
  '日本語': 'ja', '한국어': 'ko', 'עברית': 'he', Polski: 'pl', Nederlands: 'nl', 'Ελληνικά': 'el', 'Română': 'ro', 'தமிழ்': 'ta', 'తెలుగు': 'te', 'മലയാളം': 'ml',
  'ಕನ್ನಡ': 'kn', 'मराठी': 'mr', 'ગુજરાતી': 'gu', 'Čeština': 'cs', Magyar: 'hu', Svenska: 'sv', Dansk: 'da', Suomi: 'fi', Norsk: 'no', 'Български': 'bg',
  Hindi: 'hi', French: 'fr', Portuguese: 'pt', Russian: 'ru', German: 'de', Italian: 'it', Turkish: 'tr', Thai: 'th', Vietnamese: 'vi', Chinese: 'zh', Japanese: 'ja', Korean: 'ko',
};

function cleanText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function parseId(mangaId) {
  const m = /^(movie|tv)~(\d+)$/.exec(String(mangaId || ''));
  if (!m) throw new Error('Bingr: unknown title id ' + mangaId);
  return { kind: m[1], tmdb: parseInt(m[2], 10) };
}

function ageRatingOfCertificate(raw, mature) {
  const c = String(raw || '').toUpperCase().replace(/\s+/g, '');
  if (!c || c === 'NR' || c === 'UNRATED' || c === 'NOTRATED' || c === 'N/A') return mature === true ? 16 : undefined;
  if (/^(NC-?17|X|XXX|AO|R-?18|18\+?|18A|ADULT)$/.test(c)) return 18;
  if (/^(R|TV-?MA|MA|MA15\+?|15\+?|16\+?|17\+?|14A|M)$/.test(c)) return 16;
  if (/^(G|PG|PG-?13|TV-?Y7?(-FV)?|TV-?G|TV-?PG|TV-?14|U|UA|12A?|13\+?|7|10)$/.test(c)) return 0;
  return 16;
}

function today() {
  const d = new Date();
  const p = (n) => (n < 10 ? '0' + n : String(n));
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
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
  if (String(sealed).indexOf('v1.') !== 0) throw new Error('Bingr: the stream list is not in the format this source knows');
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
  const inline = /"sealed":"(v1\.[A-Za-z0-9_-]+)"/.exec(all);
  if (inline) return inline[1];
  const ref = /"sealed":"\$([0-9a-f]+)"/.exec(all);
  if (!ref) return null;
  const chunk = new RegExp('(?:^|\\n)' + ref[1] + ':T([0-9a-f]+),').exec(all);
  if (!chunk) return null;
  const start = chunk.index + chunk[0].length;
  return all.substr(start, parseInt(chunk[1], 16));
}

function tokenOf(all) {
  const m = /"token":"([^"]+)"/.exec(all);
  return m ? m[1] : '';
}

const ALTERNATES = {
  prism: { label: 'Bingr', quiet: true },
  singularity: { label: 'Edge', headers: true },
  evion: { label: 'Edge', headers: true },
  citadel: { label: 'Citadel' },
  flux: { label: 'Flux' },
  nimbus: { label: 'Nimbus' },
};
const ALTERNATE_LIMIT_MS = 12000;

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

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function subtitleFormat(url) {
  const m = /\.(srt|vtt)(?:[?#]|$)/i.exec(String(url || ''));
  return m ? m[1].toLowerCase() : undefined;
}

const SUBTITLE_SERVICE = 'https://cno.to';
const SUBTITLE_BUDGET_MS = 2500;
const SUBTITLE_CHECK_MS = 4000;
const SUBTITLE_ORDER = ['es', 'pt-BR', 'pt', 'fr', 'de', 'it', 'ar', 'ru', 'tr', 'id', 'ja', 'ko', 'zh-CN', 'hi', 'nl', 'pl'];
const subtitleLists = new Map();

function releaseTag(release) {
  const m = /(WEB-?DL|WEB-?Rip|Blu-?Ray|BDRip|BRRip|HDRip|HDTV|DVDRip|AMZN|NF|DSNP|ATVP|HMAX)/i.exec(String(release || ''));
  if (!m) return '';
  return m[1].replace(/^web-?dl$/i, 'WEB-DL').replace(/^web-?rip$/i, 'WEBRip');
}

function pickSubtitles(files, key) {
  const byLanguage = new Map();
  for (const f of Array.isArray(files) ? files : []) {
    if (!f || !f.id || !f.lang) continue;
    if (!byLanguage.has(f.lang)) byLanguage.set(f.lang, []);
    byLanguage.get(f.lang).push(f);
  }
  byLanguage.forEach((list) => list.sort((a, b) => (b.synced === true) - (a.synced === true) || (Number(b.rank) || 0) - (Number(a.rank) || 0)));
  const out = [];
  const used = new Set();
  const add = (f, name) => {
    let label = name;
    for (let n = 2; used.has(label.toLowerCase()); n++) label = `${name} ${n}`;
    used.add(label.toLowerCase());
    out.push({ url: `${SUBTITLE_SERVICE}/api/subs/file/${key}/${f.id}.vtt`, label, language: f.lang, format: 'vtt' });
  };
  (byLanguage.get('en') || []).slice(0, 3).forEach((f) => {
    const tag = releaseTag(f.release);
    add(f, tag ? `English (${tag})` : 'English');
  });
  const others = [...byLanguage.keys()].filter((l) => l !== 'en');
  const place = (l) => (SUBTITLE_ORDER.indexOf(l) < 0 ? 99 : SUBTITLE_ORDER.indexOf(l));
  others.sort((a, b) => place(a) - place(b) || (a < b ? -1 : a > b ? 1 : 0));
  others.slice(0, 7).forEach((l) => add(byLanguage.get(l)[0], String(byLanguage.get(l)[0].label || l)));
  return out;
}

function realSubtitle(text) {
  const body = String(text || '').replace(/^\uFEFF/, '');
  if (body.indexOf('WEBVTT') !== 0) return false;
  const times = body.match(/\d{1,2}:\d\d:\d\d\.\d{3}\s*-->\s*\d{1,2}:\d\d:\d\d\.\d{3}/g) || [];
  if (times.length < 20) return false;
  const secs = (t) => t.split(':').reduce((n, v) => n * 60 + parseFloat(v), 0);
  for (let i = 0; i < times.length; i++) {
    const [a, b] = times[i].split('-->');
    if (secs(b.trim()) - secs(a.trim()) >= 600) return false;
  }
  const count = {};
  let top = 0;
  body.split(/\r?\n\r?\n/).forEach((block) => {
    const line = block.split(/\r?\n/).filter((l) => l && l.indexOf('-->') < 0 && !/^\d+$/.test(l) && l.indexOf('WEBVTT') !== 0).join(' ').replace(/<[^>]+>/g, '').trim();
    if (line) top = Math.max(top, (count[line] = (count[line] || 0) + 1));
  });
  return top <= times.length / 3;
}

async function verifiedSubtitles(requests, tracks) {
  const checks = tracks.map((t) =>
    requests
      .schedule(App.createRequest({ url: t.url, method: 'GET', headers: { Accept: 'text/vtt,*/*' } }))
      .then((r) => r.status === 200 && realSubtitle(r.data), () => false)
  );
  const settled = await Promise.race([Promise.all(checks), new Promise((resolve) => setTimeout(() => resolve(null), SUBTITLE_CHECK_MS))]);
  if (!settled) return [];
  let english = 0;
  let others = 0;
  return tracks.filter((t, i) => {
    if (!settled[i]) return false;
    if (t.language === 'en') return ++english <= 2;
    return ++others <= 5;
  });
}

async function tmdbSubtitles(requests, kind, tmdb, season, episode) {
  const id = Number(tmdb);
  if (!(id > 0)) return [];
  const key = kind === 'movie' ? `movie/${id}` : `tv/${id}/${Number(season)}/${Number(episode)}`;
  const kept = subtitleLists.get(key);
  if (kept && Date.now() - kept.at < 2 * 60 * 1000) return kept.tracks;
  let list = null;
  try {
    const answer = await Promise.race([
      requests.schedule(App.createRequest({ url: `${SUBTITLE_SERVICE}/api/subs/list/${key}`, method: 'GET', headers: { Accept: 'application/json' } })),
      new Promise((resolve) => setTimeout(() => resolve(null), SUBTITLE_BUDGET_MS)),
    ]);
    if (answer && answer.status === 200) list = JSON.parse(String(answer.data || 'null'));
  } catch (e) {
    if (e && (e.kind === 'blocked' || /allowed hosts/i.test(String(e.message)))) throw e;
    list = null;
  }
  let tracks = list && Array.isArray(list.files) ? pickSubtitles(list.files, key) : [];
  const offered = tracks.length;
  if (tracks.length) {
    try {
      tracks = await verifiedSubtitles(requests, tracks);
    } catch (e) {
      if (e && (e.kind === 'blocked' || /allowed hosts/i.test(String(e.message)))) throw e;
      tracks = [];
    }
  }
  if (list && !list.pending && (tracks.length || !offered)) {
    subtitleLists.set(key, { at: Date.now(), tracks });
    if (subtitleLists.size > 40) subtitleLists.delete(subtitleLists.keys().next().value);
  }
  return tracks;
}

function withSubtitles(entries, tracks, skip) {
  if (!tracks || !tracks.length) return entries;
  entries.forEach((e) => {
    const foreign = e && e.headers && (e.headers.Referer || e.headers.Origin || e.headers.referer || e.headers.origin);
    if (e && e.type !== 'embed' && !foreign && !(e.subtitles && e.subtitles.length) && !(skip && skip(e))) {
      e.subtitles = tracks.map((t) => Object.assign({}, t));
      if (!/softsub/i.test(String(e.quality || ''))) e.quality = [e.quality, tracks.some((t) => t.language === 'en') ? (tracks.length > 1 ? `Softsub: English and ${tracks.length - 1} more` : 'Softsub: English') : `Softsub: ${tracks.length} languages`].filter(Boolean).join(', ');
    }
  });
  return entries;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.ages = new Map();
    this.genreNames = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return Object.keys(GENRES).map((id) => ({ id, label: GENRES[id].label }));
  }

  mapItem(item) {
    if (!item || (item.type !== 'movie' && item.type !== 'tv') || !item.id) return null;
    const title = cleanText(item.title);
    if (!title) return null;
    return {
      mangaId: `${item.type}~${item.id}`,
      title,
      image: cleanText(item.poster),
      ageRating: item.adult === true ? 18 : this.ages.get(`${item.type}~${item.id}`),
      webURL: `${SITE}/${item.type}/${item.id}`,
      medium: 'anime',
    };
  }

  async ageOf(mangaId) {
    if (this.ages.has(mangaId)) return this.ages.get(mangaId);
    try {
      const { kind, tmdb } = parseId(mangaId);
      const d = await this.json(`${API}/api/details/${kind}/${tmdb}?v=1`);
      const age = d.adult === true ? 18 : ageRatingOfCertificate(d.certification, d.mature);
      this.ages.set(mangaId, age);
      this.genreNames.set(mangaId, (Array.isArray(d.genres) ? d.genres : []).map((g) => cleanText(g && g.name ? g.name : g).toLowerCase()).filter(Boolean));
      return age;
    } catch (e) {
      console.error('Bingr certificate lookup failed for ' + mangaId + ': ' + (e && e.message));
      return undefined;
    }
  }

  async rate(results) {
    for (let i = 0; i < results.length; i += 5) {
      const batch = results.slice(i, i + 5);
      const ages = await Promise.all(batch.map((r) => (r.ageRating === 18 ? 18 : this.ageOf(r.mangaId))));
      batch.forEach((r, at) => {
        if (ages[at] !== undefined) r.ageRating = ages[at];
      });
    }
    return results;
  }

  async getSearchResults(request, metadata) {
    const query = cleanText(request && request.title);
    const page = (metadata && metadata.page) || 1;
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const tags = included.map((t) => String((t && t.id) || t || '')).filter(Boolean);
    const chosen = tags.map((t) => GENRES[t]).filter(Boolean);
    if (tags.length > 0 && chosen.length === 0) return { results: [] };
    if (query) {
      const data = await this.json(`${API}/api/search?q=${encodeURIComponent(query)}&type=multi&page=${page}`);
      const list = data && Array.isArray(data.results) ? data.results : [];
      let results = list.map((x) => this.mapItem(x)).filter(Boolean);
      results = await this.rate(results);
      if (chosen.length > 0) {
        results = results.filter((r) => {
          const names = this.genreNames.get(r.mangaId) || [];
          return chosen.every((g) => g.names.some((n) => names.indexOf(n) !== -1));
        });
      }
      const total = Math.min(Number((data && data.total_pages) || 1), 500);
      return list.length > 0 && page < total ? { results, metadata: { page: page + 1 } } : { results };
    }
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    if (chosen.length === 0) {
      const data = await this.json(`${API}${feed.path}?page=${page}`);
      const list = data && Array.isArray(data.results) ? data.results : [];
      const results = list.map((x) => this.mapItem(x)).filter(Boolean);
      const total = Math.min(Number((data && data.total_pages) || 1), 500);
      return results.length > 0 && page < total ? { results, metadata: { page: page + 1 } } : { results };
    }
    const kinds = feed.kind ? [feed.kind] : ['movie', 'tv'];
    const lists = [];
    let more = false;
    for (const kind of kinds) {
      const ids = chosen.map((g) => g[kind]);
      if (ids.some((id) => !id)) continue;
      const data = await this.json(`${API}/api/discover/${kind}?page=${page}&with_genres=${ids.filter((id, i) => ids.indexOf(id) === i).join(',')}`);
      const list = data && Array.isArray(data.results) ? data.results : [];
      lists.push(list.map((x) => this.mapItem(x)).filter(Boolean));
      if (list.length > 0 && page < Math.min(Number((data && data.total_pages) || 1), 500)) more = true;
    }
    const results = [];
    for (let i = 0; lists.some((l) => i < l.length); i++) {
      lists.forEach((l) => {
        if (i < l.length) results.push(l[i]);
      });
    }
    return results.length > 0 && more ? { results, metadata: { page: page + 1 } } : { results };
  }

  async getMangaDetails(mangaId) {
    const { kind, tmdb } = parseId(mangaId);
    const d = await this.json(`${API}/api/details/${kind}/${tmdb}?v=1`);
    const title = cleanText(d.title);
    if (!title) throw new Error('Bingr: title not found');
    const status = kind === 'movie' ? 'COMPLETED' : /returning|production|planned|pilot/i.test(String(d.status || '')) ? 'ONGOING' : /ended|cancel/i.test(String(d.status || '')) ? 'COMPLETED' : 'UNKNOWN';
    const info = {
      title,
      image: cleanText(d.poster),
      desc: cleanText(d.overview),
      status,
      completed: status === 'COMPLETED',
      tags: (Array.isArray(d.genres) ? d.genres : []).map((g) => cleanText(g && g.name ? g.name : g)).filter(Boolean),
      webURL: `${SITE}/${kind}/${tmdb}`,
      medium: 'anime',
    };
    const people = (Array.isArray(d.directors) ? d.directors : []).map((p) => cleanText(p && p.name ? p.name : p)).filter(Boolean);
    if (people.length) info.author = people.join(', ');
    const year = /\d{4}/.exec(String(d.year || ''));
    if (year) info.releaseDate = year[0];
    const age = d.adult === true ? 18 : ageRatingOfCertificate(d.certification, d.mature);
    if (age !== undefined) {
      info.ageRating = age;
      this.ages.set(mangaId, age);
    }
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const { kind, tmdb } = parseId(mangaId);
    if (kind === 'movie') return [{ id: 'movie', chapterId: 'movie', name: 'Full movie', number: 1 }];
    const first = await this.json(`${SITE}/api/episodes?kind=tv&tmdb=${tmdb}&s=1`);
    const seasons = (Array.isArray(first.seasons) ? first.seasons : []).map((s) => s.id).filter((n) => Number.isFinite(n) && n >= 1);
    if (!seasons.length) throw new Error('Bingr has no episodes for this series yet');
    const loaded = { 1: first };
    const rest = seasons.filter((n) => n !== 1);
    for (let i = 0; i < rest.length; i += 3) {
      const batch = rest.slice(i, i + 3);
      const answers = await Promise.all(
        batch.map((n) =>
          this.season(tmdb, n)
        )
      );
      batch.forEach((n, at) => {
        loaded[n] = answers[at];
      });
    }
    const rows = [];
    const now = today();
    seasons.forEach((season) => {
      const answer = loaded[season];
      ((answer && answer.episodes) || []).forEach((ep) => {
        const air = String(ep.airDate || '');
        if (air && air > now) return;
        const number = Number(ep.n);
        if (!Number.isFinite(number)) return;
        const name = cleanText(ep.title);
        const row = { id: `s${season}e${number}`, name: name ? `Episode ${number}: ${name}` : `Episode ${number}`, number, season };
        if (name) row.title = name;
        if (/^https?:\/\//.test(String(ep.still || ''))) row.thumbnail = String(ep.still);
        if (cleanText(ep.overview)) row.summary = cleanText(ep.overview);
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(air);
        if (m && Date.UTC(+m[1], +m[2] - 1, +m[3]) > 1e11) row.time = Date.UTC(+m[1], +m[2] - 1, +m[3]);
        rows.push(row);
      });
    });
    if (!rows.length) throw new Error('Bingr has no aired episodes for this series yet');
    rows.sort((x, y) => y.season - x.season || y.number - x.number);
    const many = new Set(rows.map((r) => r.season)).size > 1;
    return rows.map((r) => {
      const out = { id: r.id, chapterId: r.id, name: r.name, number: r.number };
      if (r.time !== undefined) out.time = r.time;
      ['title', 'thumbnail', 'summary'].forEach((k) => {
        if (r[k] !== undefined) out[k] = r[k];
      });
      if (many) {
        out.season = String(r.season);
        out.seasonName = `Season ${r.season}`;
      }
      return out;
    });
  }

  async season(tmdb, n) {
    let last = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.json(`${SITE}/api/episodes?kind=tv&tmdb=${tmdb}&s=${n}`);
      } catch (e) {
        if (e && e.kind === 'challenge') throw e;
        last = e;
      }
    }
    throw new Error(`Bingr: season ${n} did not load (${last && last.message}), try again`);
  }

  async getVideos(mangaId, chapterId) {
    const { kind, tmdb } = parseId(mangaId);
    let path;
    if (kind === 'movie') path = `/watch/movie/${tmdb}`;
    else {
      const ep = /^s(\d+)e(\d+)$/.exec(String(chapterId || ''));
      if (!ep) throw new Error('Bingr: unknown episode id ' + chapterId);
      path = `/watch/tv/${tmdb}/${ep[1]}/${ep[2]}`;
    }
    const epNumbers = kind === 'tv' ? /^s(\d+)e(\d+)$/.exec(String(chapterId || '')) : null;
    const subtitleTracks = tmdbSubtitles(this.requests, kind, tmdb, epNumbers ? epNumbers[1] : 0, epNumbers ? epNumbers[2] : 0).catch(() => []);
    let payload = null;
    let token = '';
    const fresh = Date.now().toString(36);
    for (let attempt = 0; attempt < 3; attempt++) {
      const page = await this.text(`${SITE}${path}${attempt ? `?r=${fresh}${attempt}` : ''}`);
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
    if (!payload) throw new Error('Bingr: the title page held no stream list');
    const usable = (list) => (Array.isArray(list) ? list.filter((s) => s && /^https?:\/\//.test(String(s.url || ''))) : []);

    const main = usable(payload.streams);
    const rank = (s) => (/^english$/i.test(s.language) ? 0 : /^original$/i.test(s.language) ? 1 : 2);
    const height = (s) => parseInt(String(s.quality || '').replace(/\D/g, ''), 10) || 0;
    main.sort((x, y) => rank(x) - rank(y) || String(x.language).localeCompare(String(y.language)) || height(y) - height(x));
    const defaultId = payload.provider && payload.provider.id;
    const videos = main.map((s) => this.videoOf(s, ALTERNATES[defaultId]));

    const listed = (Array.isArray(payload.servers) ? payload.servers : []).map((x) => x && x.id);
    const ids = Object.keys(ALTERNATES).filter((id) => listed.indexOf(id) !== -1 && id !== defaultId && !(ALTERNATES[id] === ALTERNATES[defaultId]));
    const answers = token
      ? await Promise.all(
          ids.map((id) =>
            within(ALTERNATE_LIMIT_MS, this.alternate(kind, tmdb, id, token, chapterId)).then(
              (list) => ({ id, list }),
              (error) => ({ id, error })
            )
          )
        )
      : [];
    answers.forEach((a) => {
      (a.list || []).forEach((s) => videos.push(this.videoOf(s, ALTERNATES[a.id])));
    });
    if (!videos.length) {
      const challenged = answers.find((a) => a.error && a.error.kind === 'challenge');
      if (challenged) throw challenged.error;
      if (kind === 'tv') throw new Error('Bingr has no stream for this episode yet. A new episode usually appears a few hours after it airs, so try again later.');
      throw new Error(`Bingr: ${cleanText(payload.error) || 'no stream for this title yet'}`);
    }
    return withSubtitles(videos, await subtitleTracks, (v) => v.server === 'Flux');
  }

  async alternate(kind, tmdb, provider, token, chapterId) {
    let url = `${SITE}/api/sources?kind=${kind}&t=${encodeURIComponent(token)}&provider=${provider}&tmdb=${tmdb}`;
    if (kind === 'tv') {
      const ep = /^s(\d+)e(\d+)$/.exec(String(chapterId || ''));
      if (!ep) return [];
      url += `&s=${ep[1]}&e=${ep[2]}`;
    }
    const text = (await this.text(url, { Accept: 'text/plain,*/*' })).trim();
    const body = unseal(text);
    return Array.isArray(body.streams) ? body.streams.filter((s) => s && /^https?:\/\//.test(String(s.url || ''))) : [];
  }

  videoOf(stream, server) {
    const lang = cleanText(stream.language);
    const parts = [];
    if (server && !server.quiet) parts.push(server.label);
    if (lang) {
      const hard = /^(.*?)\s+sub$/i.exec(lang);
      const name = AUDIO_NAMES[lang] || lang;
      if (hard) parts.push(`Original audio, Hardsub ${AUDIO_NAMES[hard[1]] || hard[1]}`);
      else if (/^original$/i.test(lang)) parts.push('Original audio');
      else if (/^english$/i.test(lang)) parts.push('English audio');
      else parts.push(`${name} audio Dub`);
    }
    const quality = cleanText(stream.quality);
    if (quality) parts.push(quality);
    const subtitles = [];
    (Array.isArray(stream.subtitles) ? stream.subtitles : []).forEach((t) => {
      if (!t || !/^https?:\/\//.test(String(t.url || ''))) return;
      const label = cleanText(t.label || t.lang) || 'Subtitles';
      const given = cleanText(t.lang);
      const entry = { url: t.url, label, language: SUBTITLE_CODES[label] || SUBTITLE_CODES[given] || (/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(given) ? given : label) };
      const format = subtitleFormat(t.url);
      if (format) entry.format = format;
      subtitles.push(entry);
    });
    if (subtitles.length) {
      const english = subtitles.some((t) => t.language === 'en');
      parts.push(subtitles.length <= 3 ? 'Softsub: ' + subtitles.map((t) => t.label).join(', ') : english ? `Softsub: English and ${subtitles.length - 1} more` : `Softsub: ${subtitles.length} languages`);
    }
    const mp4 = /^mp4$/i.test(String(stream.type || '')) || /\.mp4(\?|$)/i.test(String(stream.url || '').split('#')[0]);
    const video = { url: stream.url, quality: parts.join(', ') || 'Auto', type: mp4 ? 'mp4' : 'hls', server: server && server.label ? server.label : 'Bingr' };
    if (subtitles.length) video.subtitles = subtitles;
    if (server && server.headers) video.headers = { Referer: `${SITE}/`, Origin: SITE };
    return video;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async json(url) {
    const text = await this.text(url, { Accept: 'application/json' });
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new Error('Bingr returned a page that is not data');
    }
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
    let response = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const target = attempt ? `${url}${url.indexOf('?') >= 0 ? '&' : '?'}r=${attempt}` : url;
      response = await this.send({ url: target, method: 'GET', headers: Object.assign({ 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' }, extraHeaders || {}) });
      if (response.status !== 429 && (response.status < 502 || response.status > 504)) break;
      if (attempt < 2) await pause(700 * (attempt + 1));
    }
    if (response.status === 404) throw new Error('Bingr: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`Bingr: HTTP ${response.status}`);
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
