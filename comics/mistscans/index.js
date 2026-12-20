const SITE = 'https://mistscans.to';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const PAGE = 20;

const FEEDS = [
  { id: 'updated', name: 'Latest Updates' },
  { id: 'new', name: 'New Series', sort: '' },
  { id: 'trending', name: 'Trending', sort: 'trending' },
  { id: 'popular', name: 'Popular', sort: 'popular' },
  { id: 'rating', name: 'Top Rated', sort: 'rating' },
  { id: 'az', name: 'A-Z', sort: 'az' },
];

const TAGS = [
  '19+', 'action', 'adult', 'adventure', 'comedy', 'crime', 'cultivation', 'dark', 'death game', 'distopian', 'drama', 'dystopian', 'ecchi', 'fantasy', 'game', 'gender bender', 'gourmet',
  'harem', 'historic', 'historical', 'horror', 'isekai', 'josei', 'litrpg', 'magical girl', 'martial arts', 'mature', 'military', 'modern', 'mystery', 'necromancy', 'office', 'office romance',
  'physiological', 'psychological', 'psychology', 'regression', 'reincarnation', 'revenge', 'romance', 'school', 'school life', 'sci-fi', 'seinen', 'shonen', 'short stories', 'shoujo', 'shoujo ai',
  'shounen', 'slice of life', 'smut', 'sports', 'strategy', 'streaming', 'supernatural', 'superpowers', 'suspense', 'system', 'thriler', 'thriller', 'time travel', 'tragedy', 'transmigration',
  'urban fantasy', 'villain', 'wuxia', 'yuri',
];

const ADULT_TAGS = ['19+', 'adult', 'smut'];
const MATURE_TAGS = ['mature', 'ecchi'];
const EXPLICIT_NAME = /\b(?:r-?18|nsfw|18\+|uncensored|hentai|erotica?|smut)\b/i;

const STATUS = { ongoing: 'ONGOING', completed: 'COMPLETED', dropped: 'CANCELLED', cancelled: 'CANCELLED', hiatus: 'HIATUS', paused: 'HIATUS', upcoming: 'UNKNOWN' };

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function absolute(url) {
  const s = oneLine(url).replace(/&amp;/g, '&');
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return s.charAt(0) === '/' ? SITE + s : `${SITE}/${s}`;
}

function piece(value) {
  const s = String(value === undefined || value === null ? '' : value).trim();
  try {
    return encodeURIComponent(decodeURIComponent(s));
  } catch (e) {
    return encodeURIComponent(s);
  }
}

function slugOf(href) {
  const m = /^\/([^/?#]+)/.exec(String(href || ''));
  if (!m) return '';
  try {
    return decodeURIComponent(m[1]);
  } catch (e) {
    return m[1];
  }
}

function coverOf(url, width) {
  const s = absolute(url);
  if (!/^https:\/\/wsrv\.nl\/\?url=/.test(s)) return s;
  return `${s.split('&')[0]}&w=${width}&output=webp`;
}

function ageOf(tags, name) {
  const lower = tags.map((t) => oneLine(t).toLowerCase());
  const has = (list) => lower.some((t) => list.indexOf(t) >= 0);
  if (has(ADULT_TAGS)) return 18;
  if (!lower.length || EXPLICIT_NAME.test(String(name || ''))) return 18;
  if (has(MATURE_TAGS)) return 16;
  return 0;
}

function titleCase(tag) {
  return tag.replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pending = new Map();
    this.index = null;
    this.indexBuild = null;
    this.untagged = null;
    this.untaggedBuild = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return TAGS.map((t) => ({ id: t, label: t === '19+' ? '19+' : titleCase(t) }));
  }

  async get(path) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest({ url: SITE + path, method: 'GET', headers: { 'User-Agent': UA, Accept: 'text/html,application/json' } }));
        if (response.status < 502 || response.status > 504) {
          if (response.status < 200 || response.status >= 300) throw new Error(`Mist Scans: HTTP ${response.status} for ${path}`);
          return String(response.data || '');
        }
        last = response;
      } catch (e) {
        if (attempt === 1 || /Mist Scans/.test(String(e.message))) throw e;
      }
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    throw new Error(`Mist Scans: HTTP ${last ? last.status : 0} for ${path}`);
  }

  async json(path) {
    const text = await this.get(path);
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new Error(`Mist Scans: ${path} did not answer JSON`);
    }
  }

  once(key, make) {
    const hit = this.pending.get(key);
    if (hit && Date.now() - hit.at < 120000) return hit.promise;
    const promise = make();
    this.pending.set(key, { at: Date.now(), promise });
    promise.catch(() => {
      if (this.pending.get(key) && this.pending.get(key).promise === promise) this.pending.delete(key);
    });
    return promise;
  }

  searchCards(data) {
    const $ = cheerio.load(String((data && data.html) || ''));
    const raw = $('a[data-type]').length;
    const out = [];
    $('a[data-type]').each((_, el) => {
      const a = $(el);
      if (oneLine(a.attr('data-type')).toLowerCase() === 'novel') return;
      const mangaId = slugOf(a.attr('href'));
      const title = oneLine(a.find('h2').first().text());
      if (!mangaId || !title) return;
      const tags = a.find('span.rounded-full').map((_i, s) => oneLine($(s).text())).get().filter(Boolean);
      const item = { mangaId, title, image: coverOf(a.find('img').first().attr('data-src'), 300), medium: 'comics', ageRating: 0, untagged: tags.length === 0 };
      if (tags.length) item.tags = tags;
      out.push(item);
    });
    return { cards: out, raw };
  }

  searchPath(params, offset) {
    const list = params.slice();
    if (offset > 0) list.push(`offset=${offset}`);
    return '/?_ajax=search' + (list.length ? `&${list.join('&')}` : '');
  }

  async ratingIndex() {
    if (this.index && Date.now() - this.index.at < 1800000) return this.index;
    if (!this.indexBuild) {
      this.indexBuild = (async () => {
        const eighteen = new Set();
        const sixteen = new Set();
        const jobs = [];
        ADULT_TAGS.forEach((t) => jobs.push([t, eighteen]));
        MATURE_TAGS.forEach((t) => jobs.push([t, sixteen]));
        for (const [tag, target] of jobs) {
          let offset = 0;
          for (let i = 0; i < 20; i++) {
            const data = await this.json(this.searchPath([`tag%5B%5D=${encodeURIComponent(tag)}`], offset));
            const got = this.searchCards(data);
            got.cards.forEach((c) => target.add(c.mangaId));
            if (!data.has_more || !got.raw) break;
            offset += got.raw;
          }
        }
        this.index = { at: Date.now(), eighteen, sixteen };
        return this.index;
      })().finally(() => {
        this.indexBuild = null;
      });
    }
    return this.indexBuild;
  }

  async untaggedSlugs() {
    if (this.untagged && Date.now() - this.untagged.at < 1800000) return this.untagged.slugs;
    if (!this.untaggedBuild) {
      this.untaggedBuild = (async () => {
        const slugs = new Set();
        let offset = 0;
        for (let i = 0; i < 40; i++) {
          const data = await this.json(this.searchPath([], offset));
          const got = this.searchCards(data);
          got.cards.forEach((c) => {
            if (c.untagged) slugs.add(c.mangaId);
          });
          if (!data.has_more || !got.raw) break;
          offset += got.raw;
        }
        this.untagged = { at: Date.now(), slugs };
        return slugs;
      })().finally(() => {
        this.untaggedBuild = null;
      });
    }
    return this.untaggedBuild;
  }

  rate(item, index, untagged) {
    if (index.eighteen.has(item.mangaId) || untagged || EXPLICIT_NAME.test(item.title)) return 18;
    if (index.sixteen.has(item.mangaId)) return 16;
    return 0;
  }

  async recentPage(page) {
    const html = await this.get(`/?_ajax=recent-chapters&type=comic&page=${page}`);
    const $ = cheerio.load(html);
    const prev = $('button[aria-label^="Previous page"]').first();
    const prevPage = Number((/page=(\d+)/.exec(String(prev.attr('hx-get') || '')) || [])[1] || 1);
    const shown = prev.attr('disabled') !== undefined ? 1 : prevPage + 1;
    const last = $('button[aria-label^="Next page"]').first().attr('disabled') !== undefined;
    if (page > shown) return { cards: [], last: true };
    const out = [];
    const seen = new Set();
    $('.rc-card').each((_, el) => {
      const card = $(el);
      const link = card.find('a.rc-title-link').first();
      const mangaId = slugOf(link.attr('href'));
      const title = oneLine(link.text());
      if (!mangaId || !title || seen.has(mangaId)) return;
      seen.add(mangaId);
      out.push({ mangaId, title, image: coverOf(card.find('img').first().attr('data-src'), 300), medium: 'comics', ageRating: 0 });
    });
    return { cards: out, last };
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const tags = included.map((t) => oneLine(t && typeof t === 'object' ? t.id || t.label : t).toLowerCase()).filter(Boolean);
    const searching = Boolean(query) || tags.length > 0;
    if (feed.id === 'updated' && !searching) {
      const page = (metadata && Number(metadata.page)) || 1;
      const got = await this.recentPage(page);
      if (!got.cards.length) return { results: [], metadata: undefined };
      const [index, untagged] = await Promise.all([this.ratingIndex(), this.untaggedSlugs()]);
      for (const r of got.cards) r.ageRating = this.rate(r, index, untagged.has(r.mangaId));
      return { results: got.cards, metadata: got.last ? undefined : { page: page + 1 } };
    }
    const offset = (metadata && Number(metadata.offset)) || 0;
    const params = [];
    if (query) params.push(`q=${encodeURIComponent(query)}`);
    tags.forEach((t) => params.push(`tag%5B%5D=${encodeURIComponent(t)}`));
    if (feed.sort) params.push(`sort=${feed.sort}`);
    const data = await this.json(this.searchPath(params, offset));
    const got = this.searchCards(data);
    if (!got.raw) return { results: [], metadata: undefined };
    const index = await this.ratingIndex();
    const results = got.cards.map((c) => {
      const { untagged, ...rest } = c;
      return Object.assign(rest, { ageRating: this.rate(c, index, untagged) });
    });
    return { results, metadata: data.has_more ? { offset: offset + got.raw } : undefined };
  }

  async getMangaDetails(mangaId) {
    const slug = slugOf(`/${mangaId}`);
    if (!slug) throw new Error('Mist Scans: unknown title id');
    const h = await this.once(`t:${slug}`, () => this.get(`/${piece(slug)}`));
    const $ = cheerio.load(h);
    const title = oneLine($('h1').first().text());
    if (!title) throw new Error('Mist Scans: title not found');
    const tags = $('a[href*="tag%5B%5D="]')
      .map((_, a) => oneLine($(a).text()))
      .get()
      .filter(Boolean)
      .filter((t, i, all) => all.indexOf(t) === i);
    const labelled = (name) => {
      let found = '';
      $('span.text-xs, div.text-xs').each((_, el) => {
        if (found || oneLine($(el).text()).toLowerCase() !== name) return;
        const next = $(el).parent().next('span').length ? $(el).parent().next('span') : $(el).next();
        found = oneLine(next.text());
      });
      return found;
    };
    const author = labelled('author');
    const artist = labelled('artist');
    const statusWord = labelled('status').toLowerCase();
    const alt = oneLine($('h1').first().parent().find('p[title]').first().attr('title'));
    const desc = $('#series-desc').text().replace(/\r/g, '').trim();
    const cover = $('meta[property="og:image"]').attr('content') || '';
    const info = {
      title,
      image: coverOf(cover, 480) || undefined,
      desc: desc || undefined,
      status: STATUS[statusWord] || 'UNKNOWN',
      tags,
      webURL: `${SITE}/${slug}`,
      medium: 'comics',
      ageRating: ageOf(tags, title),
    };
    const people = [];
    [author, artist].forEach((p) => {
      if (p && people.indexOf(p) < 0) people.push(p);
    });
    if (people.length) info.author = people.join(', ');
    if (alt) info.altTitles = alt.split(' · ').map(oneLine).filter(Boolean);
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const slug = slugOf(`/${mangaId}`);
    if (!slug) throw new Error('Mist Scans: unknown title id');
    const data = await this.once(`c:${slug}`, () => this.json(`/?_chapters_html=1&series_uid=${encodeURIComponent(slug)}&series_slug=${encodeURIComponent(slug)}`));
    if (!data || data.success === false) throw new Error('Mist Scans: the chapter list was refused');
    const $ = cheerio.load(String(data.rows_html || ''));
    const rows = [];
    $('a.chapter-row').each((_, el) => {
      const a = $(el);
      const url = oneLine(a.attr('data-ch-url') || a.attr('href'));
      const id = slugOf(url);
      const label = oneLine(a.attr('data-ch-label') || a.find('.ch-title').first().text());
      if (!id || !label) return;
      rows.push({ id, label, locked: a.attr('data-ch-locked') === '1', coins: Number(a.attr('data-ch-coins')) || 0, date: Number(a.attr('data-ch-date')) || 0 });
    });
    const total = rows.length;
    const seen = new Set();
    const chapters = [];
    rows.forEach((row, index) => {
      if (seen.has(row.id)) return;
      seen.add(row.id);
      const fromUrl = /-chapter-(\d+(?:\.\d+)?)$/.exec(row.id);
      const number = fromUrl ? Number(fromUrl[1]) : /^prologue/i.test(row.label) ? 0 : total - index;
      const name = row.locked ? `${row.label} (Locked, ${row.coins ? `${row.coins} coins` : 'Coins'})` : row.label;
      const chapter = { id: row.id, name, number };
      if (row.date > 0) chapter.time = row.date * 1000;
      chapters.push(chapter);
    });
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const slug = slugOf(`/${mangaId}`);
    const id = slugOf(`/${chapterId}`);
    if (!slug || !id) throw new Error('Mist Scans: unknown chapter');
    const h = await this.get(`/${piece(id)}`);
    const $ = cheerio.load(h);
    const pages = $('img.reader-page[data-page]')
      .map((_, el) => absolute($(el).attr('src')))
      .get()
      .filter(Boolean);
    if (!pages.length) {
      const text = oneLine($('main').text());
      const cost = /This Chapter is locked[\s\S]{0,200}?(\d+)\s*coins/i.exec(text);
      if (cost) throw new Error(`Mist Scans: this chapter is locked and costs ${cost[1]} coins on the site.`);
      if (/This Chapter is locked/i.test(text)) throw new Error('Mist Scans: this chapter is locked on the site.');
      throw new Error('Mist Scans has no pages for this chapter');
    }
    return { id: String(chapterId), mangaId: slug, pages };
  }
}

(function dropBadCovers() {
  const proto = Source.prototype;
  const inner = proto.getSearchResults;
  if (typeof inner !== 'function') return;
  proto.getSearchResults = async function () {
    const out = await inner.apply(this, arguments);
    const list = Array.isArray(out) ? out : out && out.results;
    if (Array.isArray(list)) list.forEach((m) => { if (m && !/^https?:\/\//.test(String(m.image || ''))) delete m.image; });
    return out;
  };
})();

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
