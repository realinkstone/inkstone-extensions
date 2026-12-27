const SITE = 'https://mangavyvy.com';

const FEEDS = [
  { id: 'updated', name: 'Latest Update', sort: 'updated_at' },
  { id: 'viewed', name: 'Most Viewed', sort: 'viewed' },
  { id: 'new', name: 'Newest', sort: 'created_at' },
  { id: 'scored', name: 'Top Rated', sort: 'scored' },
];

const GENRES = [
  ['action', 'Action'], ['adventure', 'Adventure'], ['comedy', 'Comedy'], ['drama', 'Drama'], ['fantasy', 'Fantasy'], ['romance', 'Romance'], ['yaoi', 'Yaoi'], ['yuri', 'Yuri'],
  ['isekai', 'Isekai'], ['webtoons', 'Webtoons'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['manga', 'Manga'], ['shounen', 'Shounen'], ['shoujo', 'Shoujo'], ['seinen', 'Seinen'],
  ['josei', 'Josei'], ['school-life', 'School Life'], ['slice-of-life', 'Slice of Life'], ['supernatural', 'Supernatural'], ['mystery', 'Mystery'], ['horror', 'Horror'],
  ['psychological', 'Psychological'], ['historical', 'Historical'], ['martial-arts', 'Martial Arts'], ['sports', 'Sports'], ['scifi', 'Sci-fi'], ['harem', 'Harem'],
  ['reverse-harem', 'Reverse Harem'], ['reincarnation', 'Reincarnation'], ['villainess', 'Villainess'], ['omegaverse', 'Omegaverse'], ['boys-love', 'Boys Love'],
  ['girls-love', 'Girls Love'], ['shounen-ai', 'Shounen Ai'], ['shoujo-ai', 'Shoujo Ai'], ['tragedy', 'Tragedy'], ['thriller', 'Thriller'], ['crime', 'Crime'], ['mecha', 'Mecha'],
  ['cooking', 'Cooking'], ['music', 'Music'], ['medical', 'Medical'], ['magic', 'Magic'], ['monsters', 'Monsters'], ['murim', 'Murim'], ['cultivation', 'Cultivation'],
  ['dungeons', 'Dungeons'], ['game', 'Game'], ['gender-bender', 'Gender Bender'], ['office', 'Office'], ['full-color', 'Full Color'], ['long-strip', 'Long Strip'],
  ['one-shot', 'One Shot'], ['4-koma', '4-koma'], ['official-colored', 'Official Colored'], ['time-travel', 'Time Travel'], ['survival', 'Survival'], ['vampires', 'Vampires'],
  ['zombies', 'Zombies'], ['wuxia', 'Wuxia'], ['xianxia', 'Xianxia'], ['mature', 'Mature'], ['ecchi', 'Ecchi'], ['smut', 'Smut'], ['adult', 'Adult'], ['erotica', 'Erotica'],
  ['doujinshi', 'Doujinshi'],
];

const RATE_18 = ['adult', 'smut', 'erotica', 'pornographic', 'sexual-violence', 'r18', 'incest', 'uncensored', 'netorarentr', 'hentai'];
const RATE_16 = ['mature', 'ecchi', 'suggestive', 'fetish', 'smbdsmsubdom', 'domsub-verse', 'loli', 'shotacon', 'doujinshi'];

const PAGE_WIDTH = 1200;

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clean(text) {
  return String(text || '')
    .replace(/&#0*39;|&#x27;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function seg(piece) {
  let raw = String(piece || '');
  try {
    raw = decodeURIComponent(raw);
  } catch (e) {
  }
  return encodeURIComponent(raw).replace(/%2B/g, '+');
}

function ageOf(slugs) {
  if (slugs.some((s) => RATE_18.indexOf(s) >= 0)) return 18;
  if (slugs.some((s) => RATE_16.indexOf(s) >= 0)) return 16;
  return 0;
}

function parseDate(text) {
  const m = /([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/.exec(String(text || ''));
  if (!m || MONTHS[m[1].toLowerCase()] === undefined) return undefined;
  return Date.UTC(Number(m[3]), MONTHS[m[1].toLowerCase()], Number(m[2]));
}

function chapterNumber(rowId, name) {
  const a = /^chapter-(\d+(?:\.\d+)?)$/.exec(rowId);
  if (a) return Number(a[1]);
  const b = /(?:chapter|ch\.?|episode|ep\.?)\s*(\d+(?:\.\d+)?)/i.exec(name);
  return b ? Number(b[1]) : undefined;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.ages = new Map();
    this.quotaLeft = null;
    this.quotaUntil = 0;
    this.pageCache = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map(([id, label]) => ({ id, label }));
  }

  async get(url, headers) {
    let last = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: headers || {} }));
        last = response.status;
        if (response.status === 404) return { status: 404, body: '' };
        if (response.status >= 200 && response.status < 300) return { status: response.status, body: typeof response.data === 'string' ? response.data : String(response.data || '') };
        if (response.status !== 429 && (response.status < 500 || response.status > 504)) throw new Error(`VyManga: HTTP ${response.status}`);
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        if (attempt === 2 || /VyManga/.test(String(e && e.message))) throw e;
      }
      await pause(600 * (attempt + 1));
    }
    throw new Error(`VyManga: HTTP ${last}`);
  }

  async ageOfId(id) {
    if (this.ages.has(id)) return this.ages.get(id);
    if (this.quotaLeft !== null && this.quotaLeft <= 12 && Date.now() < this.quotaUntil) return null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest({ url: `${SITE}/api/manga/${encodeURIComponent(id)}`, method: 'GET', headers: { 'X-Requested-With': 'XMLHttpRequest' } }));
        const headers = response.headers || {};
        const key = Object.keys(headers).find((k) => k.toLowerCase() === 'x-ratelimit-remaining');
        const left = key !== undefined ? Number(headers[key]) : NaN;
        if (Number.isFinite(left)) {
          this.quotaLeft = left;
          if (left <= 12) this.quotaUntil = Date.now() + 60000;
        }
        if (response.status === 429) {
          this.quotaLeft = 0;
          this.quotaUntil = Date.now() + 60000;
          return null;
        }
        if (response.status === 200) {
          const body = typeof response.data === 'string' ? response.data : '';
          const $ = cheerio.load(body);
          const age = ageOf(
            $('a[href*="/genre/"]')
              .map((i, el) => String($(el).attr('href') || '').split('/genre/')[1])
              .get()
          );
          this.ages.set(id, age);
          return age;
        }
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
      }
      await pause(500);
    }
    return null;
  }

  async parseGrid(html) {
    const $ = cheerio.load(html);
    const cards = [];
    $('article.comic-card, div.comic-item').each((i, el) => {
      const a = $(el).find('a[href*="/manga/"]').first();
      const href = String(a.attr('href') || '');
      const slug = href.split('/manga/')[1];
      const img = $(el).find('img.v2-cover, img.image').first();
      const title = clean($(el).find('h3, .comic-title').first().text()) || clean(img.attr('title'));
      if (!slug || !title) return;
      let cover = String(img.attr('data-src') || '');
      if (!cover || /blank\.gif/.test(cover)) cover = String(img.attr('src') || '');
      if (/blank\.gif/.test(cover)) cover = '';
      if (cover.indexOf('//') === 0) cover = 'https:' + cover;
      const idMatch = /previewManga\(event,\s*'(\d+)'\)/.exec($.html(el)) || /\/cover\/(\d+)\//.exec(cover);
      cards.push({ slug: decodeSlug(slug), title, cover: /^https?:\/\//.test(cover) ? cover : '', id: idMatch ? idMatch[1] : '' });
    });
    return cards;
  }

  async getSearchResults(request, metadata) {
    const query = clean(request && request.title);
    const page = (metadata && metadata.page) || 1;
    const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const tagId = included.length ? String((included[0] && included[0].id) || included[0]) : '';
    const tag = GENRES.find((g) => g[0] === tagId);

    let url;
    if (query) url = `${SITE}/search?q=${encodeURIComponent(query)}&page=${page}`;
    else if (tag) url = `${SITE}/genre/${tag[0]}?page=${page}`;
    else url = `${SITE}/search?sort=${feed.sort}&sort_type=desc&page=${page}`;

    const r = await this.get(url);
    const cards = r.status === 200 ? await this.parseGrid(r.body) : [];
    if (!cards.length) return { results: [] };

    const floor = !query && tag ? ageOf([tag[0]]) : 0;
    const ages = new Array(cards.length).fill(null);
    if (floor < 18) {
      for (let i = 0; i < cards.length; i += 12) {
        await Promise.all(
          cards.slice(i, i + 12).map(async (c, k) => {
            ages[i + k] = c.id ? await this.ageOfId(c.id) : null;
          })
        );
      }
    }
    const results = [];
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      const age = Math.max(floor, ages[i] === null ? 16 : ages[i]);
      results.push({ mangaId: c.slug, title: c.title, image: c.cover, medium: 'comics', ageRating: floor >= 18 ? 18 : age });
    }
    return { results, metadata: { page: page + 1 } };
  }

  async titlePage(slug) {
    const cached = this.pageCache.get(slug);
    if (cached && Date.now() - cached.at < 180000) return cached.html;
    const r = await this.get(`${SITE}/manga/${seg(slug)}`);
    if (r.status === 404) throw new Error('VyManga: title not found (HTTP 404)');
    this.pageCache.set(slug, { at: Date.now(), html: r.body });
    if (this.pageCache.size > 8) this.pageCache.delete(this.pageCache.keys().next().value);
    return r.body;
  }

  async getMangaDetails(mangaId) {
    const html = await this.titlePage(mangaId);
    const $ = cheerio.load(html);
    const title = clean($('h1.title').first().text());
    if (!title) throw new Error('VyManga: title not found');
    const dd = (label) => $('dt').filter((i, el) => clean($(el).text()) === label).first().next('dd');
    const genres = dd('Genres').find('a[href*="/genre/"]').length ? dd('Genres').find('a[href*="/genre/"]') : $('a.label-badge[href*="/genre/"]');
    const slugs = genres.map((i, el) => String($(el).attr('href') || '').split('/genre/')[1]).get();
    const statusText = clean($('span[class*="bg-sky-100"]').first().text() || $('.pre-title:contains("Status")').parent().text()).toLowerCase();
    let cover = String($('img.manga-cover-main').first().attr('src') || $('.img-manga img').first().attr('src') || $('meta[property="og:image"]').attr('content') || '');
    if (cover.indexOf('//') === 0) cover = 'https:' + cover;
    const authors = (dd('Authors').find('a').length ? dd('Authors') : $('.pre-title:contains("Authors")').parent())
      .find('a')
      .map((i, el) => clean($(el).text()))
      .get()
      .filter(Boolean);
    const summary = clean($('.summary .content').first().text()).replace(/\s*\+$/, '');
    const info = {
      title,
      image: /^https?:\/\//.test(cover) ? cover : '',
      desc: summary || undefined,
      status: /complete/.test(statusText) ? 'COMPLETED' : /ongoing/.test(statusText) ? 'ONGOING' : 'UNKNOWN',
      tags: genres.map((i, el) => clean($(el).text())).get().filter(Boolean),
      webURL: `${SITE}/manga/${seg(mangaId)}`,
      medium: 'comics',
      ageRating: ageOf(slugs),
    };
    if (authors.length) info.author = authors.join(', ');
    return { mangaInfo: info };
  }

  rowsOf(html) {
    const $ = cheerio.load(html);
    const seen = {};
    const rows = [];
    $('a.list-chapter').each((i, el) => {
      const base = String($(el).attr('id') || '').trim();
      if (!base) return;
      seen[base] = (seen[base] || 0) + 1;
      const id = seen[base] > 1 ? `${base}~${seen[base]}` : base;
      const name = clean($(el).find('span').first().text());
      rows.push({ id, base, name, href: String($(el).attr('href') || ''), time: parseDate($(el).find('p').first().text()) });
    });
    return rows;
  }

  async getChapters(mangaId) {
    const rows = this.rowsOf(await this.titlePage(mangaId));
    if (!rows.length) throw new Error('VyManga has no chapters for this title yet');
    return rows.map((r) => {
      const row = { id: r.id, chapterId: r.id, name: r.name || r.base.replace(/^chapter-/, 'Chapter ') };
      const number = chapterNumber(r.base, r.name);
      if (number !== undefined && Number.isFinite(number)) row.number = number;
      if (r.time !== undefined) row.time = r.time;
      return row;
    });
  }

  async readerPages(href) {
    let r = await this.get(href);
    for (let hop = 0; hop < 3; hop++) {
      const m = /http-equiv="refresh"\s+content="0;\s*url='?([^'"]+)'?"/i.exec(r.body);
      if (!m || r.body.length > 6000 || /class="[^"]*lozad/.test(r.body)) break;
      r = await this.get(m[1].replace(/&amp;/g, '&'));
    }
    if (r.status === 404) return [];
    const $ = cheerio.load(r.body);
    const pages = [];
    let imgs = $('#carousel .carousel-item img[data-src], .vview img[data-src]');
    if (!imgs.length) imgs = $('img.lozad');
    imgs.each((i, el) => {
      let src = String($(el).attr('data-src') || '').trim();
      if (src.indexOf('//') === 0) src = 'https:' + src;
      if (!/^https?:\/\//.test(src) || /\/(web\/cover|web\/img|storage\/collections)\//.test(src)) return;
      pages.push(src.replace(/=w\d+$/, `=w${PAGE_WIDTH}`));
    });
    return pages;
  }

  async getChapterDetails(mangaId, chapterId) {
    let failure = null;
    for (let fresh = 0; fresh < 3; fresh++) {
      if (fresh) this.pageCache.delete(mangaId);
      const row = this.rowsOf(await this.titlePage(mangaId)).find((r) => r.id === String(chapterId));
      if (!row || !/^https?:\/\//.test(row.href)) {
        if (fresh) throw new Error('VyManga: this chapter is no longer listed on the title page');
        continue;
      }
      try {
        const pages = await this.readerPages(row.href);
        if (pages.length) return { id: chapterId, mangaId, pages };
        failure = null;
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        failure = e;
      }
    }
    if (failure) throw failure;
    throw new Error('VyManga has no pages for this chapter yet');
  }
}

function decodeSlug(slug) {
  try {
    return decodeURIComponent(slug);
  } catch (e) {
    return slug;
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
