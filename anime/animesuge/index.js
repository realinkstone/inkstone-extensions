const SITES = ['https://animesuge.cz', 'https://suge.to', 'https://animesuge.re', 'https://anisuge.tv', 'https://animesugez.tv'];
let SITE = SITES[0];
const PLAYER_ORIGIN = 'https://megaplay.buzz';

const SOURCE_ENC_KEY = 'i?LMTAx0Q6,:}50U';
const SOURCE_ENC_IV = "W0;27ToaUpl_P%'c";
const CACHE_TTL_MS = 5 * 60 * 1000;
const RATING_TTL_MS = 60 * 60 * 1000;
const ECCHI_WAIT_MS = 8000;

const FEEDS = [
  { id: 'latest-updated', name: 'Latest Updated', sort: 'latest-updated' },
  { id: 'most-viewed', name: 'Most Viewed', sort: 'most-viewed' },
  { id: 'score', name: 'Top Score', sort: 'score' },
  { id: 'release-date', name: 'Newly Added', sort: 'release-date' },
  { id: 'name-az', name: 'Name A-Z', sort: 'name-az' },
  { id: 'movies', name: 'Movies', path: '/type/movie' },
];

const LANG_CODES = {
  english: 'en',
  eng: 'en',
  arabic: 'ar',
  ara: 'ar',
  german: 'de',
  ger: 'de',
  deu: 'de',
  spanish: 'es',
  spa: 'es',
  french: 'fr',
  fre: 'fr',
  fra: 'fr',
  italian: 'it',
  ita: 'it',
  portuguese: 'pt',
  por: 'pt',
  russian: 'ru',
  rus: 'ru',
  japanese: 'ja',
  jpn: 'ja',
  chinese: 'zh',
  chi: 'zh',
  zho: 'zh',
  korean: 'ko',
  kor: 'ko',
  indonesian: 'id',
  ind: 'id',
  malay: 'ms',
  may: 'ms',
  msa: 'ms',
  thai: 'th',
  tha: 'th',
  vietnamese: 'vi',
  vie: 'vi',
  polish: 'pl',
  dutch: 'nl',
  turkish: 'tr',
  swedish: 'sv',
  finnish: 'fi',
  danish: 'da',
  norwegian: 'no',
  czech: 'cs',
  greek: 'el',
  hebrew: 'he',
  hungarian: 'hu',
  romanian: 'ro',
  ukrainian: 'uk',
  bulgarian: 'bg',
  croatian: 'hr',
  hindi: 'hi',
  tamil: 'ta',
  telugu: 'te',
  bengali: 'bn',
  persian: 'fa',
  catalan: 'ca',
  filipino: 'fil',
  fil: 'fil',
};

function absoluteUrl(url, base) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) return 'https:' + raw;
  const origin = base || SITE;
  return raw.startsWith('/') ? origin + raw : origin + '/' + raw;
}

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function isMirrorFault(status) {
  return status === 403 || status === 429 || status === 451 || status >= 500;
}

function looksLikeSite(response, kind) {
  const body = String(response.data === undefined || response.data === null ? '' : response.data);
  if (kind === 'json') return /^\s*[{[]/.test(body);
  return /suge/i.test(body) || (response.status === 404 && body.length < 600 && /<title>\s*404 Not Found\s*<\/title>/i.test(body));
}

async function siteRequest(manager, url, headers, kind) {
  const origin = SITES.find((s) => url === s || url.indexOf(s + '/') === 0 || url.indexOf(s + '?') === 0);
  if (!origin) return manager.schedule(App.createRequest({ url, method: 'GET', headers }));
  const path = url.slice(origin.length);
  const start = Math.max(0, SITES.indexOf(SITE));
  const failures = [];
  let challenge = null;
  for (let i = 0; i < SITES.length; i++) {
    const site = SITES[(start + i) % SITES.length];
    const sent = {};
    for (const key of Object.keys(headers || {})) {
      const value = headers[key];
      const named = typeof value === 'string' ? SITES.find((s) => value === s || value.indexOf(s + '/') === 0) : '';
      sent[key] = named ? site + value.slice(named.length) : value;
    }
    let response;
    try {
      response = await manager.schedule(App.createRequest({ url: site + path, method: 'GET', headers: sent }));
    } catch (e) {
      if (e && e.kind === 'challenge') challenge = e;
      else failures.push({ error: e });
      continue;
    }
    const status = response.status;
    if (isMirrorFault(status)) {
      failures.push({ response });
      continue;
    }
    if ((status < 300 || status === 404) && !looksLikeSite(response, kind)) {
      failures.push({ notSite: true });
      continue;
    }
    SITE = site;
    return response;
  }
  if (challenge) throw challenge;
  const first = failures.find((f) => !f.error || f.error.kind !== 'blocked') || failures[0];
  if (first.error) throw first.error;
  if (first.response) return first.response;
  throw new Error(`AnimeSuge: none of its ${SITES.length} addresses answered with the site (a blocked network or a parked domain)`);
}

function slugFromHref(href) {
  const match = /\/anime\/([^/?#]+)/.exec(String(href || ''));
  if (!match) return '';
  try {
    return decodeURIComponent(match[1]);
  } catch (e) {
    return match[1];
  }
}

function slugPath(slug) {
  let piece = String(slug);
  try {
    piece = decodeURIComponent(piece);
  } catch (e) {
  }
  return encodeURIComponent(piece);
}

function statusOf(text) {
  const s = String(text || '').toLowerCase();
  if (s.indexOf('currently') !== -1 || s.indexOf('ongoing') !== -1) return 'ONGOING';
  if (s.indexOf('finished') !== -1 || s.indexOf('completed') !== -1) return 'COMPLETED';
  return 'UNKNOWN';
}

function ageOf(genres, badge) {
  const names = (genres || []).map((g) => String(g).trim().toLowerCase());
  if (names.indexOf('hentai') >= 0 || names.indexOf('erotica') >= 0) return 18;
  let age = names.indexOf('ecchi') >= 0 ? 16 : 0;
  const b = clean(badge).toLowerCase().replace(/\s+/g, '');
  if (b && b !== '?' && b !== 'n/a') {
    if (/^(rx|r-?hentai|18\+?)/.test(b) || b.indexOf('hentai') >= 0) age = 18;
    else if (/^(r\+|r$|r-|r17|r-17)/.test(b)) age = Math.max(age, 16);
    else if (!/^(g|pg|pg-?13|pg13|all)$/.test(b)) age = Math.max(age, 16);
  }
  return age;
}

function b64UrlToB64(str) {
  let s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return s;
}

function decryptSourcesEnc(enc) {
  const key = CryptoJS.enc.Utf8.parse(SOURCE_ENC_KEY + '\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0');
  const iv = CryptoJS.enc.Utf8.parse(SOURCE_ENC_IV);
  const ciphertext = CryptoJS.enc.Base64.parse(b64UrlToB64(enc));
  const decrypted = CryptoJS.AES.decrypt({ ciphertext }, key, {
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });
  return JSON.parse(decrypted.toString(CryptoJS.enc.Utf8));
}

function bareHost(value) {
  return String(value || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/?#].*$/, '').replace(/\.$/, '');
}

function replaceHost(urlStr, health) {
  const url = String(urlStr || '');
  const host = bareHost(url);
  const fallback = bareHost(health && health.fallback);
  if (!host || !fallback || host === fallback || !health.failed.some((entry) => bareHost(entry) === host)) return url;
  return url.replace(/^(https?:\/\/)[^/?#]+/i, '$1' + fallback);
}

function languageCodeOf(label, fileUrl) {
  const words = String(label || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (const w of words) {
    if (LANG_CODES[w]) return LANG_CODES[w];
  }
  const fileMatch = /_([a-z]{3})\.vtt(?:[?#]|$)/i.exec(String(fileUrl || ''));
  if (fileMatch && LANG_CODES[fileMatch[1].toLowerCase()]) {
    return LANG_CODES[fileMatch[1].toLowerCase()];
  }
  const own = words.find((w) => w.length === 2 || w.length === 3);
  return own || 'und';
}

function skipRange(range, fallbackTuple) {
  let start = NaN;
  let end = NaN;
  if (range && typeof range === 'object') {
    start = Number(range.start);
    end = Number(range.end);
  } else if (Array.isArray(fallbackTuple) && fallbackTuple.length >= 2) {
    start = Number(fallbackTuple[0]);
    end = Number(fallbackTuple[1]);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
    return undefined;
  }
  return { start: Math.round(start * 1000), end: Math.round(end * 1000) };
}

function qualityLabelOf(type) {
  const t = String(type || '').toLowerCase();
  if (t.indexOf('dub') !== -1) return 'Auto Dub';
  if (t.indexOf('hsub') !== -1 || t.indexOf('hard') !== -1) return 'Auto Hardsub';
  if (t.indexOf('soft') !== -1) return 'Auto Softsub';
  return 'Auto Sub';
}

const SEASON_ORDINALS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const SEASON_NOISE = /\b(sub|subs|subtitulado|subtitulada|espanol|latino|castellano|dub|dublado|doblado|hd|tv|uncensored|sin censura)\b/g;
const SEASON_MAX_SIBLINGS = 14;
const SEASON_SEP = '@@';
function splitSeasonId(mangaId, chapterId) {
  const text = String(chapterId === undefined || chapterId === null ? '' : chapterId);
  const at = text.indexOf(SEASON_SEP);
  return at > 0 ? { mangaId: text.slice(0, at), chapterId: text.slice(at + SEASON_SEP.length) } : { mangaId, chapterId };
}

function parseFranchise(title) {
  const folded = String(title || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ');
  let lang = '';
  if (/\blatino\b/.test(folded)) lang = 'latino';
  else if (/\bcastellano\b/.test(folded)) lang = 'castellano';
  else if (/\b(sub|subs|subtitulado|subtitulada)\b/.test(folded)) lang = 'sub';
  else if (/\b(dub|dublado|doblado)\b/.test(folded)) lang = 'dub';
  let t = folded
    .replace(SEASON_NOISE, ' ')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let kind = 'main';
  if (/\b(ova|oad|ona|original video animation)\b/.test(t)) kind = 'ova';
  if (/\b(special|specials|recap|recaps|extra|extras|summary)\b/.test(t)) kind = 'special';
  if (/\b(movie|movies|pelicula|peliculas|film|gekijouban)\b/.test(t)) kind = 'movie';
  let season = null;
  let final = false;
  const take = (re, read) => {
    const m = re.exec(t);
    if (!m) return false;
    season = read(m);
    t = t.replace(re, ' ');
    return true;
  };
  if (/\bfinal season\b/.test(t)) {
    final = true;
    t = t.replace(/\bfinal season\b/, ' ');
  } else if (
    !take(/\b(\d{1,2})(?:st|nd|rd|th) season\b/, (m) => Number(m[1])) &&
    !take(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) season\b/, (m) => SEASON_ORDINALS[m[1]]) &&
    !take(/\b(?:season|temporada|staffel|saison)s? (\d{1,2})\b/, (m) => Number(m[1])) &&
    !take(/\bs(\d{1,2})\b/, (m) => Number(m[1])) &&
    !take(/\s([2-9])$/, (m) => Number(m[1]))
  ) {
    take(/\s(ii|iii|iv)$/, (m) => ({ ii: 2, iii: 3, iv: 4 })[m[1]]);
  }
  t = t.replace(/\b(?:part|cour|parte) \d{1,2}\b/g, ' ').replace(/\b(ova|oad|ona|special|specials|recap|movie|pelicula|film)\b/g, ' ');
  t = t.replace(/\s+/g, ' ').trim();
  return { base: t, kind, season, final, lang };
}

async function findFranchise(source, mangaId, ownTitle) {
  const own = parseFranchise(ownTitle);
  if (!own.base || own.base.length < 3) return [];
  const words = own.base.split(' ');
  const queries = [own.base];
  if (words.length > 4) queries.push(words.slice(0, 4).join(' '));
  const spelled = String(ownTitle || '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ');
  if (spelled && queries.indexOf(spelled) < 0) queries.push(spelled);
  const found = new Map();
  const readQuery = async (query) => {
    const hits = [];
    const local = new Set();
    let metadata;
    for (let pageNumber = 0; pageNumber < 2; pageNumber++) {
      let page;
      try {
        page = await source.getSearchResultsRaw({ title: query }, metadata);
      } catch (e) {
        break;
      }
      for (const r of (page && page.results) || []) {
        if (!r || !r.mangaId || local.has(r.mangaId)) continue;
        local.add(r.mangaId);
        const p = parseFranchise(r.title);
        const same = p.base === own.base || (p.kind !== 'main' && p.base.indexOf(own.base + ' ') === 0);
        if (same) hits.push({ mangaId: r.mangaId, title: r.title, image: r.image, kind: p.kind, season: p.season, final: p.final, base: p.base, lang: p.lang });
      }
      metadata = page && page.metadata;
      if (!metadata) break;
    }
    return hits;
  };
  const firstHits = await readQuery(queries[0]);
  for (const h of firstHits) if (!found.has(h.mangaId)) found.set(h.mangaId, h);
  if (found.size <= 1 && queries.length > 1) {
    const others = await Promise.all(queries.slice(1).map((q) => readQuery(q)));
    for (const hits of others) {
      for (const h of hits) if (!found.has(h.mangaId)) found.set(h.mangaId, h);
      if (found.size > 1) break;
    }
  }
  if (!found.has(mangaId)) found.set(mangaId, { mangaId, title: ownTitle, image: undefined, kind: own.kind, season: own.season, final: own.final, base: own.base, lang: own.lang });
  return found.size > 1 ? pickVariants(Array.from(found.values()), mangaId, own.lang) : [];
}

function pickVariants(members, mangaId, ownLang) {
  const keyOf = (m) => (m.kind === 'main' ? `main:${m.final ? 'final' : m.season || 1}` : `${m.kind}:${m.base}`);
  const score = (m) => (m.mangaId === mangaId ? 3 : m.lang && m.lang === ownLang ? 2 : !m.lang ? 1 : 0);
  const best = new Map();
  for (const m of members) {
    const key = keyOf(m);
    if (!best.has(key) || score(m) > score(best.get(key))) best.set(key, m);
  }
  const chosen = Array.from(best.values());
  const rank = (m) => (m.mangaId === mangaId ? 0 : m.kind === 'main' ? 1 : 2);
  return chosen
    .map((m, index) => ({ m, index }))
    .sort((a, b) => rank(a.m) - rank(b.m) || a.index - b.index)
    .slice(0, SEASON_MAX_SIBLINGS + 1)
    .sort((a, b) => a.index - b.index)
    .map((x) => x.m);
}

function numberSeasons(members) {
  const seasons = members.filter((m) => m.kind === 'main');
  let highest = 1;
  for (const m of seasons) if (m.season) highest = Math.max(highest, m.season);
  for (const m of seasons) {
    if (m.final) m.number = highest + 1;
    else m.number = m.season || 1;
  }
  return seasons;
}

const SEASON_GROUP_NAMES = { ova: 'OVAs', movie: 'Movies', special: 'Specials' };

async function connectSeasons(source, mangaId, ownTitle, composite) {
  const ownRead = source.getChaptersOfTitle(mangaId);
  ownRead.catch(() => {});
  let members = [];
  try {
    members = await findFranchise(source, mangaId, ownTitle);
  } catch (e) {
    members = [];
  }
  const own = parseFranchise(ownTitle);
  if (members.length < 2 || (own.kind !== 'main')) return ownRead;
  const seasons = numberSeasons(members);
  if (seasons.length < 2 && members.filter((m) => m.kind !== 'main').length === 0) return ownRead;
  const lists = new Array(members.length);
  const ownAt = members.findIndex((m) => m.mangaId === mangaId);
  if (ownAt >= 0) lists[ownAt] = await ownRead;
  const todo = members.map((m, i) => i).filter((i) => i !== ownAt);
  const readSibling = async (i) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const list = await source.getChaptersOfTitle(members[i].mangaId);
        if (list && list.length) return list;
      } catch (e) {
      }
    }
    return [];
  };
  let cursor = 0;
  await Promise.all(
    [0, 1, 2].map(async () => {
      while (cursor < todo.length) {
        const i = todo[cursor++];
        lists[i] = await readSibling(i);
      }
    })
  );
  const out = [];
  const seen = new Set();
  members.forEach((m, i) => {
    const group = m.kind === 'main' ? null : SEASON_GROUP_NAMES[m.kind];
    const name = m.final ? 'Final Season' : `Season ${m.number}`;
    for (const chapter of lists[i] || []) {
      if (!chapter) continue;
      const finalId = composite && m.mangaId !== mangaId ? m.mangaId + SEASON_SEP + chapter.id : chapter.id;
      if (seen.has(finalId)) continue;
      seen.add(finalId);
      const tagged = Object.assign({}, chapter);
      if (finalId !== chapter.id) {
        tagged.id = finalId;
        if (tagged.chapterId !== undefined) tagged.chapterId = finalId;
      }
      if (m.kind === 'main') {
        if (tagged.season === undefined || tagged.season === null) {
          tagged.season = String(m.number);
          tagged.seasonName = name;
        }
        if (m.image && !tagged.seasonCover) tagged.seasonCover = m.image;
      } else {
        delete tagged.season;
        tagged.seasonName = group;
      }
      out.push(tagged);
    }
  });
  const rank = (chapter) => {
    const s = chapter.season === undefined ? -1 : Number(chapter.season);
    return Number.isFinite(s) ? s : -1;
  };
  return out
    .map((chapter, index) => ({ chapter, index }))
    .sort((a, b) => rank(b.chapter) - rank(a.chapter) || a.index - b.index)
    .map((x) => x.chapter);
}

function collapseSeasons(page, request) {
  if (!page || !Array.isArray(page.results)) return page;
  const parsed = page.results.map((r) => parseFranchise(r.title));
  const groups = new Map();
  parsed.forEach((p, index) => {
    if (p.kind !== 'main' || !p.base) return;
    const rank = p.final ? 99 : p.season || 1;
    const list = groups.get(p.base) || [];
    list.push({ index, rank });
    groups.set(p.base, list);
  });
  const drop = new Set();
  const heads = new Map();
  for (const [base, list] of groups) {
    const lowest = list.reduce((a, b) => (b.rank < a.rank ? b : a));
    heads.set(base, lowest.index);
    if (list.length < 2 || lowest.rank !== 1) continue;
    for (const x of list) if (x.index !== lowest.index) drop.add(x.index);
  }
  const headOf = (p) => {
    let best = '';
    for (const base of heads.keys()) {
      const sameName = p.kind !== 'main' && p.base === base;
      if ((sameName || p.base.indexOf(base + ' ') === 0) && base.length > best.length) best = base;
    }
    return best ? heads.get(best) : -1;
  };
  const deferred = new Map();
  const rest = [];
  page.results.forEach((r, index) => {
    if (drop.has(index)) return;
    const head = headOf(parsed[index]);
    if (head > index) {
      const list = deferred.get(head) || [];
      list.push(r);
      deferred.set(head, list);
    } else rest.push({ r, index });
  });
  let results = page.results;
  if (drop.size || deferred.size) {
    results = [];
    for (const x of rest) {
      results.push(x.r);
      for (const d of deferred.get(x.index) || []) results.push(d);
    }
  }
  const typed = request && request.title ? parseFranchise(request.title) : null;
  if (typed && typed.base.length >= 3) {
    const exact = results.filter((r) => {
      const p = parseFranchise(r.title);
      return p.kind === 'main' && p.base === typed.base;
    });
    if (exact.length && results[0] !== exact[0]) results = exact.concat(results.filter((r) => exact.indexOf(r) < 0));
  }
  return results === page.results ? page : Object.assign({}, page, { results });
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pageCache = new Map();
    this.episodeCache = new Map();
    this.cdnHealthPromise = null;
    this.cdnHealthTime = 0;
    this.genrePromise = null;
    this.ratingState = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  genreList() {
    if (!this.genrePromise) {
      this.genrePromise = this.text(`${SITE}/filter`)
        .then((html) => {
          const $ = cheerio.load(html);
          const genres = [];
          const seen = new Set();
          $('input[name="genre[]"]').each((_, el) => {
            const id = String($(el).attr('value') || '').trim();
            const label = clean($(el).next('label').text());
            if (id && label && !seen.has(id)) {
              seen.add(id);
              genres.push({ id, label });
            }
          });
          if (!genres.length) throw new Error('AnimeSuge: the genre form has no genres');
          return genres;
        })
        .catch((err) => {
          this.genrePromise = null;
          throw err;
        });
    }
    return this.genrePromise;
  }

  async getSearchTags() {
    try {
      return await this.genreList();
    } catch (e) {
      console.error('AnimeSuge getSearchTags failed:', e);
      return [];
    }
  }

  async listPage(url) {
    const response = await siteRequest(this.requests, url, { Accept: 'text/html' }, 'html');
    if (response.status === 404) return { ids: [], last: 1 };
    if (response.status < 200 || response.status >= 300) throw new Error(`AnimeSuge: HTTP ${response.status}`);
    const $ = cheerio.load(String(response.data));
    const ids = [];
    $('.item a.poster').each((_, a) => {
      const id = String($(a).attr('data-tip') || '').trim();
      if (id) ids.push(id);
    });
    let last = 1;
    $('.pagination a').each((_, a) => {
      const m = /[?&]page=(\d+)/.exec(String($(a).attr('href') || ''));
      if (m) last = Math.max(last, Number(m[1]));
    });
    return { ids, last };
  }

  async genreTitleIds(genreId, sink) {
    const base = `${SITE}/filter?genre%5B%5D=${encodeURIComponent(genreId)}&page=`;
    const first = await this.listPage(base + 1);
    first.ids.forEach((id) => sink.add(id));
    const pages = [];
    for (let p = 2; p <= Math.min(first.last, 60); p++) pages.push(p);
    const failed = [];
    let cursor = 0;
    await Promise.all(
      [0, 1, 2, 3].map(async () => {
        while (cursor < pages.length) {
          const p = pages[cursor++];
          try {
            (await this.listPage(base + p)).ids.forEach((id) => sink.add(id));
          } catch (e) {
            failed.push(p);
          }
        }
      })
    );
    for (const p of failed) (await this.listPage(base + p)).ids.forEach((id) => sink.add(id));
  }

  ratingSets() {
    if (!this.ratingState || Date.now() - this.ratingState.time > RATING_TTL_MS) {
      const state = { time: Date.now(), explicit: new Set(), ecchi: new Set(), explicitReady: null, ecchiReady: null };
      const genres = this.genreList();
      const idOf = (list, name) => {
        const found = list.find((g) => g.label.toLowerCase() === name);
        return found ? found.id : '';
      };
      state.explicitReady = genres.then(async (list) => {
        const explicitIds = [idOf(list, 'hentai'), idOf(list, 'erotica')].filter(Boolean);
        if (!explicitIds.length) throw new Error('AnimeSuge: the genre form has no Hentai or Erotica entry, so a list cannot be rated');
        await Promise.all(explicitIds.map((id) => this.genreTitleIds(id, state.explicit)));
      });
      state.explicitReady.catch(() => {
        if (this.ratingState === state) this.ratingState = null;
      });
      state.ecchiDone = false;
      state.ecchiReady = genres
        .then(async (list) => {
          const ecchi = idOf(list, 'ecchi');
          if (ecchi) await this.genreTitleIds(ecchi, state.ecchi);
        })
        .catch(() => {})
        .then(() => {
          state.ecchiDone = true;
        });
      this.ratingState = state;
    }
    return this.ratingState;
  }

  async getSearchResultsRaw(request, metadata) {
    const query = clean(request && request.title);
    const page = (metadata && metadata.page) || 1;
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const excluded = Array.isArray(request && request.excludedTags) ? request.excludedTags : [];

    const state = this.ratingSets();
    await state.explicitReady;
    if (!state.ecchiDone) await Promise.race([state.ecchiReady, new Promise((resolve) => setTimeout(resolve, ECCHI_WAIT_MS))]);

    let dropExplicit = false;
    let dropEcchi = false;
    if (excluded.length) {
      const genres = await this.genreList().catch(() => []);
      for (const tag of excluded) {
        const label = String((genres.find((g) => String(g.id) === String(tag && tag.id)) || {}).label || '').toLowerCase();
        if (label === 'hentai' || label === 'erotica') dropExplicit = true;
        if (label === 'ecchi') dropEcchi = true;
      }
    }

    let current = page;
    for (let attempt = 0; attempt < 3; attempt++) {
      const parts = [];
      let path = '/filter';
      if (query) {
        parts.push(`keyword=${encodeURIComponent(query)}`);
      } else if (feed.path) {
        path = feed.path;
      } else {
        parts.push(`sort=${encodeURIComponent(feed.sort)}`);
      }
      for (const tag of included) {
        if (tag && tag.id) parts.push(`genre%5B%5D=${encodeURIComponent(String(tag.id))}`);
      }
      parts.push(`page=${encodeURIComponent(String(current))}`);

      const response = await siteRequest(this.requests, `${SITE}${path}?${parts.join('&')}`, { Accept: 'text/html' }, 'html');
      if (response.status === 404) return { results: [] };
      if (response.status < 200 || response.status >= 300) throw new Error(`AnimeSuge: HTTP ${response.status}`);

      const $ = cheerio.load(String(response.data));
      const results = [];
      const seen = new Set();
      $('.item').each((_, el) => {
        const poster = $(el).find('a.poster').first();
        const nameLink = $(el).find('.name a').first();
        const mangaId = slugFromHref(nameLink.attr('href') || poster.attr('href') || '');
        const img = $(el).find('img').first();
        const title = clean(nameLink.text()) || clean(img.attr('alt'));
        const image = absoluteUrl(img.attr('data-src') || img.attr('src'));
        if (!mangaId || !title || !image || seen.has(mangaId)) return;
        seen.add(mangaId);
        const tip = String(poster.attr('data-tip') || '').trim();
        const explicit = !!tip && state.explicit.has(tip);
        const ecchi = !!tip && state.ecchi.has(tip);
        if ((dropExplicit && explicit) || (dropEcchi && ecchi)) return;
        results.push({
          mangaId,
          title,
          image,
          webURL: `${SITE}/anime/${slugPath(mangaId)}`,
          medium: 'anime',
          ageRating: explicit ? 18 : ecchi ? 16 : 0,
        });
      });

      const hasNext = $('a[rel="next"]').length > 0;
      if (!results.length && hasNext && (dropExplicit || dropEcchi)) {
        current += 1;
        continue;
      }
      return { results, metadata: hasNext && results.length ? { page: current + 1 } : undefined };
    }
    return { results: [], metadata: { page: current + 1 } };
  }

  async getMangaDetails(mangaId) {
    const html = await this.fetchTitlePage(mangaId);
    const $ = cheerio.load(html);
    const info = $('#media-info');
    const title = clean(info.find('h1.title').first().text()) || String(mangaId);
    const image = absoluteUrl(info.find('.poster img').first().attr('src'));
    const bgMatch = /url\(['"]?(https?:\/\/[^'")\s]+)['"]?\)/i.exec($('.media-bg').first().attr('style') || '');
    const banner = bgMatch ? bgMatch[1].replace('/t/p/original/', '/t/p/w780/') : undefined;

    const desc = clean(info.find('.description .full > div').first().text()) || clean(info.find('.description .short > div').first().text());
    const statusText = clean(info.find('.meta a[href*="/status/"]').first().text());
    const tags = info
      .find('.meta a[href*="/genre/"]')
      .map((_, a) => clean($(a).text()))
      .get()
      .filter(Boolean);
    const studio = clean(info.find('.meta a[href*="/studio/"]').first().text());
    const scoreRaw = parseFloat($('.rating-box').first().attr('data-score') || '');
    const rating = Number.isFinite(scoreRaw) && scoreRaw > 0 ? scoreRaw : undefined;
    const badge = clean(info.find('.status .rating').first().text());

    return {
      mangaInfo: {
        title,
        image,
        banner,
        author: studio || undefined,
        desc,
        status: statusOf(statusText),
        tags,
        rating,
        ageRating: ageOf(tags, badge),
        webURL: `${SITE}/anime/${slugPath(mangaId)}`,
        medium: 'anime',
      },
    };
  }

  async getChapters(mangaId) {
    return connectSeasons(this, mangaId, await this.seasonTitleOf(mangaId), true);
  }

  async getSearchResults(request, metadata) {
    return collapseSeasons(await this.getSearchResultsRaw(request, metadata), request);
  }

  async seasonTitleOf(mangaId) {
    this.seasonTitles = this.seasonTitles || new Map();
    if (!this.seasonTitles.has(mangaId)) {
      let title = '';
      try {
        const details = await this.getMangaDetails(mangaId);
        title = String((details && details.mangaInfo && details.mangaInfo.title) || '');
      } catch (e) {
        title = '';
      }
      this.seasonTitles.set(mangaId, title || String(mangaId).split('/').pop().replace(/[-_]+/g, ' '));
    }
    return this.seasonTitles.get(mangaId);
  }

  async getChaptersOfTitle(mangaId) {
    const list = await this.loadEpisodes(mangaId);
    return list
      .map((ep) => {
        const chapter = { id: ep.id, chapterId: ep.id, name: ep.name, number: ep.number };
        if (ep.title) chapter.title = ep.title;
        return chapter;
      })
      .reverse();
  }

  async getVideos(mangaId, chapterId) {
    ({ mangaId, chapterId } = splitSeasonId(mangaId, chapterId));
    const list = await this.loadEpisodes(mangaId);
    const target = String(chapterId);
    const ep = list.find((item) => item.id === target || item.epId === target);
    if (!ep || !ep.dataIds) {
      throw new Error('AnimeSuge: episode was not found in the episode list');
    }

    const referer = `${SITE}/anime/${slugPath(mangaId)}/ep-${encodeURIComponent(ep.id)}`;
    const srvJson = await this.json(`${SITE}/ajax/server/list?servers=${encodeURIComponent(ep.dataIds)}`, {
      Referer: referer,
      'X-Requested-With': 'XMLHttpRequest',
    });
    if (!srvJson || typeof srvJson.result !== 'string') {
      throw new Error('AnimeSuge: this episode has no server list yet');
    }

    const $ = cheerio.load(srvJson.result);
    const rank = (name) => {
      const n = String(name).toLowerCase();
      return /vidstream-2/.test(n) ? 0 : /hd-1/.test(n) ? 1 : /hd-2/.test(n) ? 2 : 3;
    };
    const groups = [];
    $('.server-type').each((_, typeEl) => {
      const type = String($(typeEl).attr('data-type') || 'sub').trim();
      const servers = [];
      $(typeEl)
        .find('.server[data-link-id]')
        .each((__, el) => {
          const linkId = String($(el).attr('data-link-id') || '').trim();
          if (linkId) servers.push({ name: clean($(el).text()), linkId });
        });
      servers.sort((a, b) => rank(a.name) - rank(b.name));
      if (servers.length) groups.push({ type, servers });
    });
    if (!groups.length) {
      throw new Error('AnimeSuge: this episode lists no streaming servers yet');
    }

    const cdnHealth = await this.getCdnHealth();
    let challenge = null;
    const found = await Promise.all(
      groups.map(async (group) => {
        for (const server of group.servers) {
          try {
            const srv = await this.json(`${SITE}/ajax/server?get=${encodeURIComponent(server.linkId)}`, {
              Referer: referer,
              'X-Requested-With': 'XMLHttpRequest',
            });
            const rawEmbedUrl = srv && srv.result && srv.result.url ? String(srv.result.url) : '';
            if (!rawEmbedUrl || rawEmbedUrl.indexOf(PLAYER_ORIGIN + '/') !== 0) continue;
            const video = await this.megaplayStream(rawEmbedUrl, group.type, srv.result.skip_data || {}, cdnHealth);
            if (video) return video;
          } catch (e) {
            if (e && e.kind === 'challenge') challenge = e;
          }
        }
        return null;
      })
    );
    const videos = found.filter(Boolean);
    if (!videos.length) {
      if (challenge) throw challenge;
      throw new Error(`AnimeSuge: none of this episode's ${groups.length} server groups returned a playable stream`);
    }
    return videos;
  }

  async megaplayStream(rawEmbedUrl, type, skipData, cdnHealth) {
    const embedUrl = rawEmbedUrl.replace('/videojs/stream/', '/stream/').split('?')[0];
    const embedHtml = await this.text(embedUrl, { Referer: `${SITE}/` });
    const $p = cheerio.load(embedHtml);
    const playerId = $p('#megaplay-player').attr('data-id');
    if (!playerId) return null;

    const gs = await this.json(`${PLAYER_ORIGIN}/stream/getSources?id=${encodeURIComponent(playerId)}`, {
      Referer: embedUrl,
      'X-Requested-With': 'XMLHttpRequest',
    });
    const sourceObj = gs && gs.enc ? decryptSourcesEnc(gs.enc) : gs && gs.sources;
    const rawFile = typeof sourceObj === 'string' ? sourceObj : sourceObj && sourceObj.file;
    if (!rawFile) return null;

    const streamUrl = replaceHost(rawFile, cdnHealth);
    const rawTracks = Array.isArray(gs.tracks) ? gs.tracks : [];
    const subtitles = rawTracks
      .filter((t) => t && t.file && t.kind !== 'thumbnails')
      .map((t) => {
        const subUrl = replaceHost(String(t.file), cdnHealth);
        const label = String(t.label || 'Subtitles').trim();
        return { url: subUrl, label, language: languageCodeOf(label, subUrl) };
      })
      .filter((t) => /^https?:\/\//i.test(t.url));

    return {
      url: streamUrl,
      quality: qualityLabelOf(type),
      server: 'MegaPlay',
      headers: {
        Referer: `${PLAYER_ORIGIN}/`,
        Origin: PLAYER_ORIGIN,
      },
      subtitles,
      intro: skipRange(gs.intro, skipData.intro),
      outro: skipRange(gs.outro, skipData.outro),
    };
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async fetchTitlePage(mangaId) {
    const key = String(mangaId);
    const cached = this.pageCache.get(key);
    if (cached && Date.now() - cached.time < CACHE_TTL_MS) {
      return cached.promise;
    }
    const promise = this.text(`${SITE}/anime/${slugPath(key)}`).catch((err) => {
      this.pageCache.delete(key);
      throw err;
    });
    this.pageCache.set(key, { time: Date.now(), promise });
    return promise;
  }

  async loadEpisodes(mangaId) {
    const key = String(mangaId);
    const cached = this.episodeCache.get(key);
    if (cached && Date.now() - cached.time < CACHE_TTL_MS) {
      return cached.promise;
    }
    const promise = (async () => {
      const html = await this.fetchTitlePage(key);
      const $w = cheerio.load(html);
      const dataId = $w('.favourite[data-id]').first().attr('data-id') || $w('.rating-box[data-id]').first().attr('data-id');
      if (!dataId) {
        throw new Error('AnimeSuge: could not find the title id on the title page');
      }
      const json = await this.json(`${SITE}/ajax/episode/list/${encodeURIComponent(dataId)}`, {
        Referer: `${SITE}/anime/${slugPath(key)}`,
        'X-Requested-With': 'XMLHttpRequest',
      });
      if (!json || typeof json.result !== 'string') {
        throw new Error('AnimeSuge: invalid episode list response');
      }
      const $ = cheerio.load(json.result);
      const episodes = [];
      const seen = new Set();
      $('a[data-ids]').each((_, el) => {
        const slug = String($(el).attr('data-slug') || '').trim();
        const dataIds = $(el).attr('data-ids');
        if (!slug || !dataIds || seen.has(slug)) return;
        seen.add(slug);
        const numRaw = parseFloat(slug);
        const number = Number.isFinite(numRaw) ? numRaw : undefined;
        const rawTitle = clean($(el).attr('title'));
        const named = rawTitle && !/^episode\s+[\d.]+$/i.test(rawTitle);
        episodes.push({
          id: slug,
          epId: String($(el).attr('data-id') || ''),
          name: named ? `Episode ${slug}: ${rawTitle}` : `Episode ${slug}`,
          title: named ? rawTitle : '',
          number,
          dataIds,
        });
      });
      return episodes;
    })().catch((err) => {
      this.episodeCache.delete(key);
      throw err;
    });
    this.episodeCache.set(key, { time: Date.now(), promise });
    return promise;
  }

  async getCdnHealth() {
    if (this.cdnHealthPromise && Date.now() - this.cdnHealthTime < CACHE_TTL_MS) {
      return this.cdnHealthPromise;
    }
    this.cdnHealthTime = Date.now();
    this.cdnHealthPromise = this.json(`${PLAYER_ORIGIN}/lib/check_domain.json?cache_burst=${Date.now()}`, {
      Referer: `${PLAYER_ORIGIN}/`,
    })
      .then((d) => ({ fallback: d && typeof d.fallback === 'string' ? d.fallback : '', failed: d && Array.isArray(d.failed) ? d.failed : [] }))
      .catch(() => ({ fallback: '', failed: [] }));
    return this.cdnHealthPromise;
  }

  async text(url, extraHeaders) {
    const headers = Object.assign({ Accept: 'text/html,*/*' }, extraHeaders || {});
    const response = await siteRequest(this.requests, url, headers, 'html');
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`AnimeSuge: HTTP ${response.status}`);
    }
    return String(response.data);
  }

  async json(url, extraHeaders) {
    const headers = Object.assign({ Accept: 'application/json' }, extraHeaders || {});
    const response = await siteRequest(this.requests, url, headers, 'json');
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`AnimeSuge: HTTP ${response.status}`);
    }
    return JSON.parse(response.data);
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
