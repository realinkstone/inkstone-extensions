const SITE = 'https://webtoonclub.com';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', sort: '' },
  { id: 'popular', name: 'Popular', sort: 'popular' },
  { id: 'rating', name: 'Top Rated', sort: 'rating' },
  { id: 'completed', name: 'Completed', sort: '', status: 'completed' },
];

const GENRES = [
  ['drama', 'Drama'], ['romance', 'Romance'], ['webtoons', 'Webtoons'], ['fantasy', 'Fantasy'], ['action', 'Action'], ['comedy', 'Comedy'], ['yaoi', 'Yaoi'], ['adult', 'Adult'],
  ['adventure', 'Adventure'], ['manhwa', 'Manhwa'], ['smut', 'Smut'], ['mature', 'Mature'], ['historical', 'Historical'], ['shoujo', 'Shoujo'], ['manhua', 'Manhua'],
  ['slice-of-life', 'Slice of Life'], ['josei', 'Josei'], ['supernatural', 'Supernatural'], ['shounen', 'Shounen'], ['martial-arts', 'Martial Arts'], ['mystery', 'Mystery'],
  ['school-life', 'School Life'], ['shounen-ai', 'Shounen Ai'], ['psychological', 'Psychological'], ['harem', 'Harem'], ['isekai', 'Isekai'], ['tragedy', 'Tragedy'],
  ['full-color', 'Full Color'], ['sci-fi', 'Sci-Fi'], ['horror', 'Horror'], ['hentai', 'Hentai'], ['ecchi', 'Ecchi'], ['yuri', 'Yuri'], ['seinen', 'Seinen'], ['wuxia', 'Wuxia'],
  ['thriller', 'Thriller'], ['magic', 'Magic'], ['reincarnation', 'Reincarnation'], ['adaptation', 'Adaptation'], ['manga', 'Manga'], ['shoujo-ai', 'Shoujo Ai'], ['crime', 'Crime'],
  ['sports', 'Sports'], ['gender-bender', 'Gender Bender'], ['monster', 'Monster'], ['time-travel', 'Time Travel'], ['comic', 'Comic'], ['demons', 'Demons'], ['revenge', 'Revenge'],
  ['medical', 'Medical'], ['cooking', 'Cooking'], ['system', 'System'], ['superhero', 'Superhero'], ['office-workers', 'Office Workers'], ['survival', 'Survival'],
  ['one-shot', 'One Shot'], ['post-apocalyptic', 'Post Apocalyptic'], ['mecha', 'Mecha'], ['official-colored', 'Official Colored'], ['super-power', 'Super Power'], ['game', 'Game'],
  ['villainess', 'Villainess'], ['fight', 'Fight'], ['military', 'Military'], ['video-games', 'Video Games'], ['philosophical', 'Philosophical'], ['doujinshi', 'Doujinshi'],
  ['reverse-harem', 'Reverse Harem'], ['zombies', 'Zombies'], ['erotica', 'Erotica'], ['gore', 'Gore'],
];

const RATE_18 = ['adult', 'smut', 'hentai', 'erotica', 'sexual-violence', 'fetish', 'lolicon'];
const RATE_16 = ['mature', 'ecchi', 'suggestive', 'gore', 'monster-girl', 'doujinshi', 'yaoi'];
const HIDDEN_TAGS = ['mangatoon'];

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function slugOf(name) {
  return oneLine(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function seg(piece) {
  let raw = String(piece);
  try {
    raw = decodeURIComponent(raw);
  } catch (e) {}
  return encodeURIComponent(raw);
}

function absolute(src) {
  const s = String(src || '').trim();
  if (!s) return '';
  if (/^https?:\/\//.test(s)) return s;
  return s.charAt(0) === '/' ? SITE + s : `${SITE}/${s}`;
}

const SEXUAL_WORDS = /\b(erotic\w*|hentai|porn\w*|nsfw|r-?18|18\+|sexually explicit|sex scenes?|sexual (?:intercourse|content|encounters?|acts?))/i;

function sexualWording(desc) {
  const text = String(desc || '');
  if (SEXUAL_WORDS.test(text)) return true;
  return /\bsex\b/i.test(text.replace(/\b(same|opposite|other|either|both)[- ]sex\b/gi, ''));
}

function ageOf(genres, flagged, desc) {
  const slugs = genres.map(slugOf);
  if (flagged || slugs.some((g) => RATE_18.indexOf(g) >= 0)) return 18;
  if (slugs.some((g) => RATE_16.indexOf(g) >= 0) || sexualWording(desc)) return 16;
  return 0;
}

function readingIn(html) {
  const at = html.indexOf('"@type":"Book"');
  if (at < 0) return null;
  const block = html.slice(at, at + 20000);
  const genres = [];
  const g = /"genre":\s*\[([^\]]*)\]/.exec(block);
  if (g) {
    const re = /"((?:[^"\\]|\\.)*)"/g;
    let x;
    while ((x = re.exec(g[1]))) genres.push(oneLine(x[1].replace(/\\u0026/g, '&').replace(/\\"/g, '"')));
  }
  let desc = '';
  const d = /"description":"((?:[^"\\]|\\.)*)"/.exec(block);
  if (d) {
    try {
      desc = JSON.parse(`"${d[1]}"`);
    } catch (e) {
      desc = d[1];
    }
  }
  return { genres, desc };
}

function listCards($) {
  const seen = new Set();
  const out = [];
  const slugsIn = (box) => {
    const set = new Set();
    box.find('a[href^="/webtoon/"]').each((i, a) => {
      const m = /^\/webtoon\/([^/?#]+)$/.exec($(a).attr('href') || '');
      if (m) set.add(m[1]);
    });
    return set.size;
  };
  $('a[href^="/webtoon/"]').each((i, a) => {
    const m = /^\/webtoon\/([^/?#]+)$/.exec($(a).attr('href') || '');
    if (!m || seen.has(m[1])) return;
    let box = $(a);
    for (let up = 0; up < 4; up++) {
      const parent = box.parent();
      if (!parent.length || slugsIn(parent) !== 1) break;
      box = parent;
    }
    const img = box.find('img[data-cover]').first();
    const title = oneLine(box.find('h3').first().text()) || oneLine($(a).attr('aria-label')) || oneLine(img.attr('alt'));
    if (!title) return;
    seen.add(m[1]);
    out.push({ slug: m[1], title, image: img.length ? absolute(img.attr('src')) : '', flagged: img.length > 0 && img.attr('data-nsfw') !== undefined });
  });
  return out;
}

function searchCards($) {
  const seen = new Set();
  const out = [];
  $('article').each((i, el) => {
    const link = $(el).find('a[href^="/webtoon/"]').first();
    const m = /^\/webtoon\/([^/?#]+)$/.exec(link.attr('href') || '');
    const img = $(el).find('img[data-cover]').first();
    if (!m || seen.has(m[1])) return;
    const title = oneLine($(el).find('a.line-clamp-2').first().text()) || oneLine(img.attr('alt'));
    if (!title) return;
    seen.add(m[1]);
    out.push({ slug: m[1], title, image: img.length ? absolute(img.attr('src')) : '', flagged: img.length > 0 && img.attr('data-nsfw') !== undefined });
  });
  return out;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.genreCache = new Map();
    this.pageCache = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map(([slug, label]) => ({ id: slug, label }));
  }

  async get(path, accept, tries) {
    const attempts = tries || 2;
    let last = null;
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest({ url: `${SITE}${path}`, method: 'GET', headers: { 'User-Agent': UA, Accept: accept || 'text/html' } }));
        if (response.status === 404) return { status: 404, data: '' };
        if (response.status >= 200 && response.status < 300) return { status: response.status, data: String(response.data || '') };
        last = new Error(`WebtoonClub: HTTP ${response.status}`);
        if (response.status < 500 && response.status !== 429) throw last;
      } catch (e) {
        last = e;
        if (attempt === attempts - 1 || /HTTP 4\d\d/.test(String(e && e.message))) throw e;
      }
      await pause(600);
    }
    throw last || new Error('WebtoonClub: request failed');
  }

  async readingOf(slug) {
    if (this.genreCache.has(slug)) return this.genreCache.get(slug);
    try {
      const page = await this.get(`/webtoon/${seg(slug)}`, 'text/html', 1);
      const reading = page.status === 200 ? readingIn(page.data) : null;
      if (reading) this.genreCache.set(slug, reading);
      return reading;
    } catch (e) {
      return null;
    }
  }

  async rate(cards, knownAge) {
    const queue = cards.slice();
    const work = async () => {
      while (queue.length) {
        const c = queue.shift();
        if (knownAge !== undefined) {
          c.ageRating = knownAge;
          continue;
        }
        if (c.flagged) {
          c.ageRating = 18;
          continue;
        }
        const reading = await this.readingOf(c.slug);
        if (reading) c.ageRating = ageOf(reading.genres, false, reading.desc);
      }
    };
    const budget = new Promise((resolve) => setTimeout(resolve, 14000));
    await Promise.race([Promise.all([work(), work(), work(), work(), work(), work(), work(), work()]), budget]);
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const page = (metadata && Number(metadata.page)) || 1;
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const wanted = included.length ? String((included[0] && (included[0].id || included[0].label)) || included[0] || '') : '';
    const tag = wanted ? GENRES.find((g) => g[0] === slugOf(wanted) || slugOf(g[1]) === slugOf(wanted)) : null;
    let path;
    let known;
    let cards;
    let hasNext;
    if (query) {
      path = `/search?q=${encodeURIComponent(query)}${page > 1 ? `&page=${page}` : ''}`;
    } else if (tag) {
      path = `/genre/${tag[0]}?sort=${request && request.feed === 'rating' ? 'rating' : request && request.feed === 'popular' ? 'popular' : 'latest'}${page > 1 ? `&page=${page}` : ''}`;
      if (RATE_18.indexOf(tag[0]) >= 0) known = 18;
    } else {
      const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
      const params = [];
      if (feed.sort) params.push(`sort=${feed.sort}`);
      if (feed.status) params.push(`status=${feed.status}`);
      if (page > 1) params.push(`page=${page}`);
      path = `/webtoons${params.length ? `?${params.join('&')}` : ''}`;
    }
    const response = await this.get(path);
    if (response.status === 404) return { results: [] };
    const $ = cheerio.load(response.data);
    cards = query ? searchCards($) : listCards($);
    const nextPage = new RegExp(`[?&]page=${page + 1}(?:&|$)`);
    hasNext = $('a[href]').filter((i, a) => nextPage.test($(a).attr('href') || '')).length > 0;
    await this.rate(cards, known);
    const results = cards.map((c) => {
      const card = { mangaId: c.slug, title: c.title, medium: 'comics' };
      if (c.image) card.image = c.image;
      if (c.ageRating !== undefined) card.ageRating = c.ageRating;
      return card;
    });
    return { results, metadata: results.length && hasNext ? { page: page + 1 } : undefined };
  }

  async titlePage(mangaId) {
    const key = String(mangaId);
    const hit = this.pageCache.get(key);
    if (hit && Date.now() - hit.at < 180000) return hit.promise;
    const promise = (async () => {
      const response = await this.get(`/webtoon/${seg(key)}`);
      if (response.status === 404) throw new Error('WebtoonClub: title not found (HTTP 404)');
      return response.data;
    })();
    this.pageCache.set(key, { at: Date.now(), promise });
    promise.catch(() => {
      if (this.pageCache.get(key) && this.pageCache.get(key).promise === promise) this.pageCache.delete(key);
    });
    return promise;
  }

  async getMangaDetails(mangaId) {
    const html = await this.titlePage(mangaId);
    const $ = cheerio.load(html);
    const title = oneLine($('h1').first().text());
    if (!title) throw new Error('WebtoonClub: title page has no name');
    let ld = {};
    try {
      const graph = JSON.parse($('script[type="application/ld+json"]').first().text())['@graph'] || [];
      ld = graph.find((x) => x && x.name) || {};
    } catch (e) {}
    const fields = {};
    $('dt').each((i, el) => {
      fields[oneLine($(el).text()).toLowerCase()] = oneLine($(el).next('dd').text());
    });
    const genres = (Array.isArray(ld.genre) ? ld.genre : []).map(oneLine).filter(Boolean);
    const cover = $('img[data-cover]').filter((i, el) => oneLine($(el).attr('alt')) === title).first();
    const flagged = cover.length > 0 && cover.attr('data-nsfw') !== undefined;
    const status = String(fields.status || ld.creativeWorkStatus || '').toLowerCase();
    const info = {
      title,
      image: absolute(cover.attr('src') || ld.image) || undefined,
      desc: oneLine(ld.description) ? String(ld.description).replace(/&0?39;/g, "'").trim() : undefined,
      status: /^completed?$/.test(status) ? 'COMPLETED' : /ongoing|incomplete/.test(status) ? 'ONGOING' : /hiatus/.test(status) ? 'HIATUS' : /cancel|drop/.test(status) ? 'CANCELLED' : 'UNKNOWN',
      tags: genres.filter((g) => HIDDEN_TAGS.indexOf(slugOf(g)) < 0),
      webURL: `${SITE}/webtoon/${seg(mangaId)}`,
      medium: 'comics',
      ageRating: ageOf(genres, flagged, ld.description),
    };
    const author = oneLine(fields.author) || oneLine(Array.isArray(ld.author) && ld.author[0] && ld.author[0].name);
    if (author && author !== '-') info.author = author;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const html = await this.titlePage(mangaId);
    const idMatch = /data-comic-id="(\d+)"/.exec(html) || /data-comic-id\\":(\d+)/.exec(html);
    if (!idMatch) throw new Error('WebtoonClub: could not find the title id on its page');
    const $ = cheerio.load(html);
    const declared = parseInt(oneLine($('dt').filter((i, el) => oneLine($(el).text()).toLowerCase() === 'chapters').first().next('dd').text()).replace(/[^0-9]/g, ''), 10);
    const readList = async (suffix) => {
      const response = await this.get(`/api/comics/${idMatch[1]}/chapters${suffix}`, 'application/json');
      try {
        const body = JSON.parse(response.data);
        return body && Array.isArray(body.chapters) ? body.chapters : null;
      } catch (e) {
        return null;
      }
    };
    let list = await readList('');
    if (!list || (Number.isFinite(declared) && list.length < declared)) {
      await pause(500);
      list = (await readList('?v=2')) || list;
    }
    if (!list) throw new Error('WebtoonClub: the chapter list could not be read');
    if (Number.isFinite(declared) && list.length < declared) throw new Error(`WebtoonClub: got ${list.length} of ${declared} chapters`);
    const rows = [];
    const seen = new Set();
    for (const c of list) {
      const slug = oneLine(c && c.slug);
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      const label = slug.replace(/^chapter-/, '');
      const number = parseFloat(label);
      const extra = oneLine(c.title);
      const repeats = /^(ch(apter)?|ep(isode)?)\.?\s*[0-9.]+$/i.test(extra);
      const row = { id: slug, chapterId: slug, name: extra && !repeats ? `Chapter ${label} - ${extra}` : `Chapter ${label}` };
      if (Number.isFinite(number)) row.number = number;
      const time = Date.parse(String(c.date || ''));
      if (Number.isFinite(time)) row.time = time;
      rows.push(row);
    }
    rows.sort((a, b) => (b.number || 0) - (a.number || 0));
    return rows;
  }

  async getChapterDetails(mangaId, chapterId) {
    const piece = String(chapterId).replace(/^chapter-/, '');
    const response = await this.get(`/webtoon/${seg(mangaId)}/chapter/${seg(piece)}`);
    if (response.status === 404) throw new Error('WebtoonClub: chapter not found (HTTP 404)');
    const re = /\\?"filename\\?":\\?"(chapters\/[^"\\]+)\\?",\\?"width\\?":(\d+),\\?"height\\?":(\d+),\\?"sortOrder\\?":(\d+)/g;
    const found = [];
    const names = new Set();
    let m;
    while ((m = re.exec(response.data))) {
      if (names.has(m[1])) continue;
      names.add(m[1]);
      found.push({ file: m[1], order: parseInt(m[4], 10) });
    }
    if (!found.length) throw new Error('WebtoonClub has no pages for this chapter yet');
    found.sort((a, b) => a.order - b.order);
    return { id: chapterId, mangaId, pages: found.map((p) => `${SITE}/uploads/${p.file.split('/').map(encodeURIComponent).join('/')}`) };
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
