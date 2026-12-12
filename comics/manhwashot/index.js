const SITE_BASE = 'https://manhwashot.lat';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const SITE_PAGES_PER_CALL = 3;
const CACHE_MS = 5 * 60 * 1000;
const COVER_WIDTH = 480;
const RATE_WORKERS = 6;

const FEEDS = [
  { id: 'latest', name: 'Latest Updates' },
  { id: 'explore', name: 'Explore' },
  { id: 'ranking', name: 'Popular This Week' },
  { id: 'ranking-month', name: 'Popular This Month' },
  { id: 'ranking-all', name: 'Popular All Time' },
];
const RANKING_PERIOD = { ranking: 'week', 'ranking-month': 'month', 'ranking-all': 'all' };

const TYPE_LABEL = { adult: '+18', bl: 'BL', shoujo: 'Shoujo', manga: 'Manga', novela: 'Novela' };

const REFUSED_GENRE_SLUGS = ['lolicon', 'shotacon'];
const CHILD_GENRE = /^(bebes?|adolescentes?|ninos?|ninas?|menores?|infantil)$/;

const ALWAYS = /lolicon|lolikon|rorikon|shotacon|shotakon|toddlercon|toddlerkon|jailbait|child porn|pornografia infantil|boku no pico|kodomo no jikan|ロリコン|ショタコン|лоликон|шотакон|сётакон|萝莉控|蘿莉控|正太控|롤리콘|쇼타콘|لوليكون|شوتاكون/;
const SPLIT = /\b(?:loli|shota|toddler) con\b/;
const CHARACTER = /\blolis?\b|\bshotas?\b|ロリ|ショタ|萝莉|蘿莉|正太|로리|쇼타|лоли|шота|لولي|شوتا/;
const NAMED = /\b(?:lolis?|lolita|shotas?)\b/;
const PUPIL = /school ?girls?\b|school ?boys?\b|elementary school|middle school|junior high|high ?school (?:girl|boy|student)|primary school|colegial[a-z]*|escuela (?:primaria|secundaria)|de primaria|estudiantes? de (?:secundaria|preparatoria)|\bni[ñn][ao]s?\b|\bni[ñn]it[ao]s?\b|shou?gakusei|chuu?gakusei|\bj[kcs]\b|女子[小中高]|[小中]学生|초등학생|중학생|여고생/;
const SHOWS = /\bben ?10\b|loud house|casa ruidosa|casa loud|gravity falls|phineas (?:and|y) ferb|powerpuff|chicas superpoderosas|dexter'?s lab|laboratorio de dexter|odd ?parents|padrinos magicos|steven universe|adventure time|hora de aventuras?|teen titans|jovenes titanes|kim possible|danny phantom|jimmy neutron|american dragon|amazing world of gumball|mundo de gumball|\brugrats\b|dora the explorer|dora la exploradora|lilo (?:and|y|&) stitch|the incredibles|los increibles|turning red|total drama|isla del drama|owl house|\bamphibia\b|star vs\.? (?:the )?(?:forces|las fuerzas)|miraculous|my hero academia|boku no hero|\bnaruto\b|pokemon|\bdigimon\b|doraemon|crayon shin|yotsuba|made in abyss|spy ?x ?family|ro ?kyu ?bu/;
const BARE = new Set(['loli', 'lolis', 'lolita', 'shota', 'shotas', 'ロリ', 'ショタ', '萝莉', '蘿莉', '正太', '로리', '쇼타', 'лоли', 'шота', 'لولي', 'شوتا', 'underage', 'preteen', 'pre teen', 'pedophilia', 'paedophilia', 'pedofilia', 'child abuse', 'cub']);
const EXPLICIT = new Set(['adult', 'adults', 'adulto', 'adultos', 'adulte', 'adultes', 'hentai', 'smut', 'erotic', 'erotica', 'erotico', 'erotique', 'erotik', 'pornographic', 'pornografico', 'pornografia', 'porn', 'porno', 'nsfw', '18+', '+18', '19+', '+19', 'r18', 'r 18', 'explicit', 'explicit sex', 'sexual content', 'sexual violence', 'uncensored', 'sin censura', 'dewasa', 'yetiskin', 'ผู้ใหญ่', '成人', 'エロ', '色情', '성인', 'بالغين', 'للبالغين']);

function fold(value) {
  let text = String(value === undefined || value === null ? '' : value).toLowerCase();
  if (text.normalize) text = text.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');
  return text.replace(/[_\-‐-―]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function bannedWord(word) {
  return ALWAYS.test(word) || SPLIT.test(word) || CHARACTER.test(word) || BARE.has(word) || PUPIL.test(word);
}

function isRefused(info) {
  const names = [info.title].concat(info.alts || []).map(fold);
  const tags = (info.keys || [])
    .map((k) => TYPE_LABEL[k] || k)
    .concat(info.genres || [])
    .map(fold);
  const explicit = Number(info.age) >= 18 || tags.some((t) => EXPLICIT.has(t));
  if (names.some((n) => ALWAYS.test(n) || (explicit && NAMED.test(n)))) return true;
  if (Number(info.age) >= 18 && names.concat(tags).some((w) => SHOWS.test(w) || PUPIL.test(w))) return true;
  return tags.some((t) => {
    if (ALWAYS.test(t) || SPLIT.test(t)) return true;
    if (BARE.has(t)) return explicit;
    return CHARACTER.test(t);
  });
}

const ADULT_LABELS = new Set([
  'adult', 'adults', 'adulto', 'adultos', 'hentai', 'smut', 'erotic', 'erotica', 'erotico', 'nsfw', 'porn', 'porno',
  'pornografia', 'sexo', 'contenido sexual', 'incest', 'incesto', 'rape', 'violacion', 'creampie', 'anal', 'felacion',
  'mamada', 'garganta profunda', 'chupar tetas',
]);
const SUGGESTIVE_LABELS = new Set([
  'mature', 'maduro', 'madura', 'maduras', 'ecchi', 'bl', 'boys love', 'boyslove', 'yaoi', 'desnudez', 'lenceria',
]);

function genreAge(names) {
  let age = 0;
  for (const raw of names) {
    const label = fold(raw);
    if (!label) continue;
    if (ADULT_LABELS.has(label) || /\+ ?1[89]|1[89] ?\+|sin censura/.test(label)) return 18;
    if (SUGGESTIVE_LABELS.has(label)) age = 16;
  }
  return age;
}

function typeAge(keys) {
  if (keys.indexOf('adult') >= 0) return 18;
  if (keys.indexOf('bl') >= 0) return 16;
  return 0;
}

function typeKeys(tags) {
  return (Array.isArray(tags) ? tags : []).map((t) => fold(t)).filter(Boolean);
}

function typeLabels(keys) {
  return keys.filter((k) => TYPE_LABEL[k]).map((k) => TYPE_LABEL[k]);
}

function cleanText(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function cleanDescription(text) {
  return String(text === undefined || text === null ? '' : text)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf('//') === 0) return 'https:' + u;
  return SITE_BASE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function sizedCover(url) {
  const u = absolute(url);
  if (!u || /[?&]w=/.test(u) || /\/img\/wp-manga\/data\//i.test(u)) return u;
  if (!/^https?:\/\/[^/]+\/img\/[^?#]+\.(jpe?g|png|webp|gif)(\?[^#]*)?$/i.test(u)) return u;
  return u + (u.indexOf('?') >= 0 ? '&' : '?') + 'w=' + COVER_WIDTH + '&f=webp';
}

function slugPiece(value) {
  const raw = String(value || '');
  try {
    return encodeURIComponent(decodeURIComponent(raw));
  } catch (e) {
    return encodeURIComponent(raw);
  }
}

function mapStatus(code) {
  const s = String(code || '').toLowerCase();
  if (s === 'end' || s.indexOf('complet') >= 0 || s.indexOf('finaliz') >= 0) return 'COMPLETED';
  if (s === 'on-going' || s === 'ongoing') return 'ONGOING';
  if (s === 'on-hold' || s.indexOf('pausa') >= 0 || s.indexOf('hiatus') >= 0) return 'HIATUS';
  if (s === 'canceled' || s === 'cancelled') return 'CANCELLED';
  return 'UNKNOWN';
}

function initialData(html) {
  const text = String(html || '');
  const marker = text.indexOf('id="initial-data"');
  if (marker < 0) return null;
  const start = text.indexOf('>', marker) + 1;
  const end = text.indexOf('</script>', start);
  if (start <= 0 || end < 0) return null;
  try {
    return JSON.parse(text.slice(start, end));
  } catch (e) {
    return null;
  }
}

function chapterNumberText(num) {
  return String(num);
}

function chapterUrl(slug, numText) {
  return `${SITE_BASE}/manga/${slugPiece(slug)}/capitulo-${numText}${numText.indexOf('.') >= 0 ? '' : '/'}`;
}

function chapterNumberFromId(chapterId) {
  const m = /(\d+(?:[._-]\d+)?)\s*$/.exec(String(chapterId || ''));
  if (!m) return null;
  const n = Number(m[1].replace(/[_-]/g, '.'));
  return Number.isFinite(n) && n >= 0 ? chapterNumberText(n) : null;
}

function lockLabel(level) {
  const l = String(level || '').toLowerCase();
  if (l === 'login') return 'Login';
  if (l === 'vip') return 'VIP';
  return l ? l.charAt(0).toUpperCase() + l.slice(1) : 'Locked';
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.seriesCache = new Map();
    this.seriesPending = new Map();
    this.rankingCache = null;
    this.blocked = null;
    this.known = new Map();
    this.refusedNow = new Set();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    try {
      const data = initialData(await this.fetchText(`${SITE_BASE}/explorar/`));
      const list = (data && data.genreList) || [];
      const tags = [];
      const seen = new Set();
      for (const g of list) {
        const slug = String((g && g.slug) || '').trim();
        const label = cleanText(g && g.name);
        if (!slug || !label || /%/.test(slug) || seen.has(slug)) continue;
        if (bannedWord(fold(label)) || bannedWord(fold(slug)) || CHILD_GENRE.test(fold(label))) continue;
        seen.add(slug);
        tags.push({ id: slug, label });
      }
      return tags;
    } catch (e) {
      if (e && e.kind) throw e;
      console.error('ManhwaShot getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') return { results: [] };
    const query = cleanText(request && request.title);
    const tags = ((request && request.includedTags) || []).filter((t) => t && t.id);
    const page = Math.max(1, Number(metadata && metadata.page) || 1);
    if (ALWAYS.test(fold(query)) || tags.some((t) => bannedWord(fold(t.id)) || bannedWord(fold(t.label)))) return { results: [] };
    const refused = this.loadRefused();

    if (!query && tags.length === 0) {
      const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
      if (RANKING_PERIOD[feed.id]) return this.rankingResults(RANKING_PERIOD[feed.id], await refused);
      if (feed.id === 'latest') return this.latestResults(page, await refused);
      return this.exploreResults('', '', true, page, await refused);
    }
    return this.exploreResults(query, tags.length ? String(tags[0].id) : '', false, page, await refused);
  }

  async latestResults(page, refused) {
    const url = `${SITE_BASE}/ultimas-actualizaciones/${page > 1 ? `page/${page}/` : ''}`;
    const data = initialData(await this.fetchText(url, page > 1));
    if (!data || !Array.isArray(data.items)) {
      if (page > 1) return { results: [], metadata: undefined };
      throw new Error('ManhwaShot: the latest list has no data (the site changed again?)');
    }
    const results = await this.finish(data.items, refused, true);
    const more = Number(data.n || page) < Number(data.pages || 0);
    return { results, metadata: more ? { page: page + 1 } : undefined };
  }

  async exploreResults(query, genre, everything, page, refused) {
    const first = (page - 1) * SITE_PAGES_PER_CALL + 1;
    const parts = [];
    if (query) parts.push(`q=${encodeURIComponent(query)}`);
    if (genre) parts.push(`genero=${slugPiece(genre)}`);
    if (everything) parts.push('ver=todos');
    const qs = parts.length ? `?${parts.join('&')}` : '';
    const wanted = [];
    for (let i = 0; i < SITE_PAGES_PER_CALL; i++) wanted.push(first + i);
    const datas = await Promise.all(
      wanted.map(async (p) => {
        const html = await this.fetchText(`${SITE_BASE}/explorar/${p > 1 ? `page/${p}/` : ''}${qs}`, p > 1);
        return html === null ? null : initialData(html);
      }),
    );
    if (!datas[0] || !Array.isArray(datas[0].items)) {
      if (page > 1) return { results: [], metadata: undefined };
      throw new Error('ManhwaShot: the explore list has no data (the site changed again?)');
    }
    let items = [];
    datas.forEach((d) => {
      if (d && Array.isArray(d.items)) items = items.concat(d.items);
    });
    const pages = Number(datas[0].pages || 0);
    const last = first + SITE_PAGES_PER_CALL - 1;
    return { results: await this.finish(items, refused, true), metadata: last < pages ? { page: page + 1 } : undefined };
  }

  async rankingResults(period, refused) {
    const kept = this.rankingCache;
    let data = kept && Date.now() - kept.at < CACHE_MS ? kept.data : null;
    if (!data) {
      data = initialData(await this.fetchText(`${SITE_BASE}/ranking/`));
      if (!data || !Array.isArray(data[period])) throw new Error('ManhwaShot: the ranking has no data (the site changed again?)');
      this.rankingCache = { at: Date.now(), data };
    }
    return { results: await this.finish(data[period] || [], refused, false), metadata: undefined };
  }

  async finish(items, refused, rate) {
    const cards = [];
    const seen = new Set();
    for (const item of items) {
      const slug = String((item && item.slug) || '').trim();
      const title = cleanText(item && item.title);
      if (!slug || !title || seen.has(slug)) continue;
      seen.add(slug);
      const keys = typeKeys(item.tags);
      if (keys.indexOf('novela') >= 0) continue;
      if ((refused && refused.has(slug)) || this.refusedNow.has(slug)) continue;
      const genres = Array.isArray(item.genres) ? item.genres.map(cleanText).filter(Boolean) : [];
      cards.push({ slug, title, keys, genres, item });
    }
    if (rate) await this.rateCards(cards);
    const out = [];
    for (const card of cards) {
      const { slug, title, keys, item } = card;
      if (this.refusedNow.has(slug)) continue;
      const memory = this.known.get(slug);
      const genres = card.genres.length ? card.genres : memory ? memory.genres : [];
      const age = Math.max(typeAge(keys), genreAge(card.genres), memory ? memory.age : 0);
      if (isRefused({ title, alts: memory ? memory.alts : [], keys, genres, age })) {
        this.refusedNow.add(slug);
        continue;
      }
      const image = sizedCover(item.cover);
      if (!image) continue;
      if (!memory) this.remember(slug, age, card.genres, null, card.genres.length > 0);
      const labels = typeLabels(keys);
      const tags = labels.concat(genres.filter((g) => labels.indexOf(g) < 0)).slice(0, 8);
      const result = {
        mangaId: slug,
        title,
        image,
        referer: SITE_BASE + '/',
        webURL: `${SITE_BASE}/manga/${slugPiece(slug)}/`,
        medium: 'comics',
      };
      if (tags.length) result.tags = tags;
      if (age) result.ageRating = age;
      const count = Number(item.chapters);
      if (Number.isFinite(count) && count > 0) result.chapters = count;
      out.push(result);
    }
    return out;
  }

  async rateCards(cards) {
    const todo = cards
      .filter((c) => c.genres.length === 0 && !(this.known.get(c.slug) && this.known.get(c.slug).full))
      .map((c) => c.slug);
    if (todo.length === 0) return;
    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        const slug = todo[next++];
        try {
          await this.series(slug);
        } catch (e) {
        }
      }
    };
    const pool = Promise.all(Array.from({ length: Math.min(RATE_WORKERS, todo.length) }, worker));
    const late = new Promise((resolve) => {
      setTimeout(resolve, 2500);
    });
    await Promise.race([pool, late]);
  }

  remember(slug, age, genres, alts, full) {
    const old = this.known.get(slug);
    if (this.known.size > 4000) this.known.clear();
    this.known.set(slug, {
      age: Math.max(age || 0, old ? old.age : 0),
      genres: genres && genres.length ? genres : old ? old.genres : [],
      alts: alts && alts.length ? alts : old ? old.alts : [],
      full: !!full || !!(old && old.full),
    });
  }

  loadRefused() {
    if (!this.blocked) {
      this.blocked = (async () => {
        const slugs = new Set();
        const read = async (genre, p) => {
          const html = await this.fetchText(`${SITE_BASE}/explorar/${p > 1 ? `page/${p}/` : ''}?genero=${genre}&ver=todos`, true);
          const data = html === null ? null : initialData(html);
          if (data && Array.isArray(data.items)) data.items.forEach((i) => i && i.slug && slugs.add(String(i.slug)));
          return data;
        };
        await Promise.all(
          REFUSED_GENRE_SLUGS.map(async (genre) => {
            const first = await read(genre, 1);
            const pages = Math.min(Number((first && first.pages) || 1), 6);
            const rest = [];
            for (let p = 2; p <= pages; p++) rest.push(read(genre, p));
            await Promise.all(rest);
          }),
        );
        return slugs;
      })().catch(() => {
        this.blocked = null;
        return new Set();
      });
    }
    return this.blocked;
  }

  async series(mangaId) {
    const slug = String(mangaId || '').trim();
    if (this.refusedNow.has(slug)) throw new Error('ManhwaShot: this title is blocked by the content filter');
    const kept = this.seriesCache.get(slug);
    if (kept && Date.now() - kept.at < CACHE_MS) return kept.data;
    let pending = this.seriesPending.get(slug);
    if (!pending) {
      pending = this.readSeries(slug);
      this.seriesPending.set(slug, pending);
      const done = () => this.seriesPending.delete(slug);
      pending.then(done, done);
    }
    return pending;
  }

  async readSeries(slug) {
    const html = await this.fetchText(`${SITE_BASE}/manga/${slugPiece(slug)}/`, true);
    const data = html === null ? null : initialData(html);
    if (!data || data.page !== 'series' || !data.m) throw new Error(`ManhwaShot: title not found (${slug})`);
    const m = data.m;
    const keys = typeKeys(m.tags);
    const genres = (Array.isArray(m.genres) ? m.genres : []).map((g) => cleanText(g && g.name)).filter(Boolean);
    const alts = String(m.altTitles || '')
      .split(',')
      .map(cleanText)
      .filter(Boolean);
    const age = Math.max(typeAge(keys), genreAge(genres));
    if (keys.indexOf('novela') >= 0) throw new Error('ManhwaShot: novels are not read by this source');
    if (isRefused({ title: cleanText(m.title), alts, keys, genres, age })) {
      this.refusedNow.add(slug);
      throw new Error('ManhwaShot: this title is blocked by the content filter');
    }
    this.remember(slug, age, genres, alts, true);
    const slim = { page: data.page, m, chapters: data.chapters, chDates: data.chDates, chLevels: data.chLevels };
    const parsed = { data: slim, keys, genres, alts, age };
    if (this.seriesCache.size > 150) this.seriesCache.clear();
    this.seriesCache.set(slug, { at: Date.now(), data: parsed });
    return parsed;
  }

  async getMangaDetails(mangaId) {
    const { data, keys, genres, alts, age } = await this.series(mangaId);
    const m = data.m;
    const slug = String(mangaId);
    const tags = typeLabels(keys).concat(genres).filter((t, i, all) => all.indexOf(t) === i);
    const status = mapStatus(m.status);
    const info = {
      title: cleanText(m.title) || slug,
      image: sizedCover(m.cover),
      referer: SITE_BASE + '/',
      desc: cleanDescription(m.description),
      status,
      completed: status === 'COMPLETED',
      tags,
      altTitles: alts.slice(0, 12),
      webURL: `${SITE_BASE}/manga/${slugPiece(slug)}/`,
      medium: 'comics',
    };
    const count = Number(m.chaptersCount);
    if (Number.isFinite(count) && count > 0) info.chapters = count;
    if (age) info.ageRating = age;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const { data } = await this.series(mangaId);
    const dates = data.chDates || {};
    const levels = data.chLevels || {};
    const rows = [];
    const seen = new Set();
    (Array.isArray(data.chapters) ? data.chapters : []).forEach((raw) => {
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 0) return;
      const text = chapterNumberText(num);
      if (seen.has(text)) return;
      seen.add(text);
      const level = levels[text];
      const row = {
        id: `capitulo-${text}`,
        chapterId: `capitulo-${text}`,
        name: `Capítulo ${text}${level ? ` (Locked, ${lockLabel(level)})` : ''}`,
        number: num,
      };
      const when = Number(dates[text]);
      if (Number.isFinite(when) && when > 0) row.time = when < 1e11 ? when * 1000 : when;
      rows.push(row);
    });
    rows.sort((a, b) => a.number - b.number);
    return rows;
  }

  async getChapterDetails(mangaId, chapterId) {
    const numText = chapterNumberFromId(chapterId);
    if (numText === null) throw new Error(`ManhwaShot: not a chapter id (${chapterId})`);
    const [, html] = await Promise.all([this.series(mangaId), this.fetchText(chapterUrl(mangaId, numText), true)]);
    if (html === null) throw new Error(`ManhwaShot: chapter ${numText} was not found on the site`);
    const data = initialData(html);
    if (!data || data.page !== 'chapter') throw new Error('ManhwaShot: the chapter page has no data (the site changed again?)');
    const pages = (Array.isArray(data.images) ? data.images : [])
      .map((u) => absolute(u))
      .filter((u) => /^https?:\/\//i.test(u));
    if (pages.length === 0) {
      const level = data.lockNotice && data.lockNotice.level;
      if (data.allowed === false || level) {
        if (String(level).toLowerCase() === 'login') {
          throw new Error('ManhwaShot: this chapter is for signed-in readers on the site (a free account), so it cannot be read here');
        }
        throw new Error(`ManhwaShot: this chapter is locked on the site (${lockLabel(level)}), so it cannot be read here`);
      }
      if (Number(data.pgCount) > 0 || (Array.isArray(data.pgUrls) && data.pgUrls.length)) {
        throw new Error("ManhwaShot: this chapter is served in the site's encrypted page mode, which this source does not read");
      }
      throw new Error('ManhwaShot: no pages for this chapter (not published yet?)');
    }
    return { id: chapterId, mangaId, pages, referer: SITE_BASE + '/' };
  }

  async fetchText(url, tolerate404) {
    const response = await this.requests.schedule(
      App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' } }),
    );
    const status = response.status;
    if (status >= 200 && status < 300) return response.data;
    if (status === 404 && tolerate404) return null;
    if (status === 403 && /just a moment|challenge-platform|cf-chl/i.test(String(response.data || '').slice(0, 6000))) {
      throw new Error("ManhwaShot: Cloudflare's check answered this request");
    }
    throw new Error(`ManhwaShot HTTP ${status}`);
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      hosts: ['img.manhwashot.lat'],
      match: (u) => /[?&](w|width)=\d{3,4}(&|$)/.test(u) && !/\/_next\/image/.test(u) && !/i[0-3]\.wp\.com/.test(u),
      low: (u) => (Number(/[?&](?:w|width)=(\d+)/.exec(u)[1]) <= 240 ? u : u.replace(/([?&](?:w|width)=)\d+/, (m, k) => k + '240').replace(/&(?:h|height)=\d+/, '')),
      high: (u) => (Number(/[?&](?:w|width)=(\d+)/.exec(u)[1]) >= 720 ? u : u.replace(/([?&](?:w|width)=)\d+/, (m, k) => k + '720').replace(/&(?:h|height)=\d+/, '')),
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
