const SITE = 'https://mangadna.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const PAGE_SIZE = 24;

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', orderby: 'latest' },
  { id: 'trending', name: 'Trending', orderby: 'trending' },
  { id: 'top', name: 'Top Rated', orderby: 'rating' },
  { id: 'az', name: 'A to Z', orderby: 'alphabet' },
];

const GENRES = ['action', 'adaptation', 'adult', 'adventure', 'based-on-a-novel', 'bl', 'comedy', 'comic', 'cooking', 'crime', 'crossdressin', 'demons', 'doujinshi', 'drama', 'ecchi', 'fantasy', 'fetish', 'game', 'gender-bender', 'ghosts', 'gl', 'harem', 'hentai', 'historical', 'horror', 'isekai', 'josei', 'long-strip', 'magic', 'magical', 'manhua', 'manhwa', 'martial-arts', 'mature', 'mecha', 'medical', 'military', 'moder', 'monster-girls', 'monsters', 'music', 'mystery', 'office-workers', 'one-shot', 'philosophical', 'police', 'psychological', 'raw', 'reincarnation', 'revenge', 'reverse', 'reverse-harem', 'romance', 'royal-family', 'rpg', 'school', 'school-life', 'sci-fi', 'seinen', 'shoujo', 'shoujo-ai', 'shounen', 'shounen-ai', 'slice-of-life', 'smut', 'sport', 'sports', 'super-power', 'superhero', 'supernatural', 'survival', 'thriller', 'time-travel', 'tragedy', 'uncensored', 'vampire', 'villainess', 'web-comic', 'webtoon', 'webtoons', 'wuxia', 'yaoi', 'youkai', 'yuri', 'zombie', 'zombies'];

const EXPLICIT = ['adult', 'hentai', 'smut', 'uncensored', 'erotica', 'pornographic', 'explicit', 'nsfw'];
const SUGGESTIVE = ['mature', 'ecchi', 'suggestive'];

const STATUS = { ongoing: 'ONGOING', completed: 'COMPLETED', hiatus: 'HIATUS', cancelled: 'CANCELLED', canceled: 'CANCELLED', dropped: 'CANCELLED' };
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function ageOf(genres) {
  const names = (Array.isArray(genres) ? genres : []).map((g) => oneLine(g).toLowerCase().replace(/ /g, '-'));
  if (names.some((g) => EXPLICIT.indexOf(g) >= 0)) return 18;
  if (names.some((g) => SUGGESTIVE.indexOf(g) >= 0)) return 16;
  return 0;
}

function piece(value) {
  const s = String(value === undefined || value === null ? '' : value).trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9'%._-]*$/.test(s) || s.indexOf('..') >= 0) throw new Error('MangaDNA: unknown address piece ' + s);
  return s;
}

function absolute(url) {
  const s = oneLine(url);
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.charAt(0) === '/') return SITE + s;
  return '';
}

function genreLabel(slug) {
  return slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

function parseTitle($, slug) {
  const name = oneLine($('.post-title h1').first().text());
  const genres = $('.genres-content a').map((_, a) => oneLine($(a).text())).get().filter(Boolean);
  const info = {};
  $('.post-content_item').each((_, el) => {
    const key = oneLine($(el).find('.summary-heading').text());
    const value = oneLine($(el).find('.summary-content').text());
    if (key) info[key] = value;
  });
  const summary = $('.dsct').first().text().replace(/\r/g, '').trim();
  const cover = absolute($('.summary_image img').first().attr('data-src') || $('.summary_image img').first().attr('src') || '');
  return { slug, name, genres, info, summary, cover };
}

function chaptersOf($, slug) {
  const seen = new Map();
  $('a.chapter-name').each((_, a) => {
    const href = $(a).attr('href') || '';
    const prefix = '/manga/' + slug + '/';
    if (href.indexOf(prefix) !== 0) return;
    const id = href.slice(prefix.length);
    if (!/^chapter-[A-Za-z0-9-]+$/.test(id) || seen.has(id)) return;
    const nm = /^chapter-(\d+)(?:-(\d+))?$/.exec(id);
    if (!nm) return;
    const number = Number(nm[1]) + (nm[2] ? Number('0.' + nm[2]) : 0);
    const text = oneLine($(a).text());
    const row = { id, chapterId: id, name: /^chapter/i.test(text) ? text : 'Chapter ' + number, number };
    const when = /^(\d{1,2}) ([A-Za-z]{3}) (\d{2})$/.exec(oneLine($(a).parent().find('.chapter-time').text()));
    if (when && MONTHS[when[2].toLowerCase()] !== undefined) row.time = Date.UTC(2000 + Number(when[3]), MONTHS[when[2].toLowerCase()], Number(when[1]));
    seen.set(id, row);
  });
  return [...seen.values()].sort((a, b) => b.number - a.number);
}

function cardsOf($) {
  const cards = [];
  let raw = 0;
  $('h3.htitle a').each((_, a) => {
    const m = /^\/manga\/([^/?#]+)$/.exec($(a).attr('href') || '');
    if (!m) return;
    raw++;
    const title = oneLine($(a).text()) || oneLine($(a).attr('title'));
    const card = $(a).closest('.home-item');
    const image = absolute(card.find('img').first().attr('data-src') || card.find('img').first().attr('src') || '');
    if (title) cards.push({ slug: m[1], title, image });
  });
  return { cards, raw };
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pending = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map((slug) => ({ id: slug, label: genreLabel(slug) }));
  }

  async html(path) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest({ url: SITE + path, method: 'GET', headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' } }));
        if (response.status !== 429 && (response.status < 502 || response.status > 504)) {
          if (response.status === 404) throw new Error('MangaDNA: not found (HTTP 404)');
          if (response.status < 200 || response.status >= 300) throw new Error('MangaDNA: HTTP ' + response.status);
          return typeof response.data === 'string' ? response.data : String(response.data || '');
        }
        last = response;
      } catch (e) {
        if (attempt === 1 || /MangaDNA/.test(String(e.message))) throw e;
      }
      await pause(700);
    }
    throw new Error('MangaDNA: HTTP ' + (last ? last.status : 0));
  }

  once(key, make) {
    const hit = this.pending.get(key);
    if (hit && Date.now() - hit.at < 300000) return hit.promise;
    const promise = make();
    this.pending.set(key, { at: Date.now(), promise });
    promise.catch(() => {
      if (this.pending.get(key) && this.pending.get(key).promise === promise) this.pending.delete(key);
    });
    return promise;
  }

  titlePage(slug) {
    return this.once('t:' + slug, async () => {
      const body = await this.html('/manga/' + slug);
      return cheerio.load(body);
    });
  }

  async rated(card) {
    try {
      const $ = await this.titlePage(card.slug);
      const t = parseTitle($, card.slug);
      return Object.assign({}, card, { genres: t.genres, ageRating: ageOf(t.genres) });
    } catch (e) {
      console.error('MangaDNA title read failed for ' + card.slug + ': ' + (e && e.message));
      return Object.assign({}, card, { genres: [], ageRating: 0 });
    }
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const chosen = (Array.isArray(request && request.includedTags) ? request.includedTags : [])
      .map((t) => oneLine(t && typeof t === 'object' ? t.id || t.label : t))
      .filter((g) => GENRES.indexOf(g) >= 0);
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const page = (metadata && Number(metadata.page)) || 1;
    const previous = metadata && typeof metadata.first === 'string' ? metadata.first : '';
    let path;
    if (query) {
      if (page > 1) return { results: [], metadata: undefined };
      path = '/search?q=' + encodeURIComponent(query);
    } else if (chosen.length) {
      path = '/manga-genre/' + piece(chosen[0]) + (page > 1 ? '/' + page : '');
    } else {
      path = '/manga?orderby=' + feed.orderby + (page > 1 ? '&page=' + page : '');
    }
    const $ = cheerio.load(await this.html(path));
    const { cards, raw } = cardsOf($);
    if (page > 1 && cards.length && cards[0].slug === previous) return { results: [], metadata: undefined };
    let rated = await Promise.all(cards.map((card) => this.rated(card)));
    if (chosen.length && (query || chosen.length > 1)) rated = rated.filter((card) => chosen.every((g) => card.genres.indexOf(g) >= 0 || card.genres.map((x) => x.toLowerCase().replace(/\s+/g, '-')).indexOf(g) >= 0));
    const results = rated.map((card) => ({ mangaId: card.slug, title: card.title, image: card.image, medium: 'comics', ageRating: card.ageRating }));
    let next;
    if (!query && raw === PAGE_SIZE) next = { page: page + 1, first: cards[0] ? cards[0].slug : '' };
    return { results, metadata: next };
  }

  async getMangaDetails(mangaId) {
    const slug = piece(mangaId);
    const $ = await this.titlePage(slug);
    const t = parseTitle($, slug);
    if (!t.name) throw new Error('MangaDNA: title not found');
    const authors = oneLine(t.info['Author(s)']);
    const artists = oneLine(t.info['Artist(s)']);
    const info = {
      title: t.name,
      image: t.cover,
      tags: t.genres,
      status: STATUS[oneLine(t.info['Status']).toLowerCase()] || 'UNKNOWN',
      webURL: SITE + '/manga/' + slug,
      medium: 'comics',
      ageRating: ageOf(t.genres),
    };
    if (t.summary) info.desc = t.summary;
    if (authors) info.author = authors + (artists && artists !== authors ? ', ' + artists : '');
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const slug = piece(mangaId);
    const $ = await this.titlePage(slug);
    const chapters = chaptersOf($, slug);
    if (!chapters.length) throw new Error('MangaDNA has no chapters for this title yet');
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const slug = piece(mangaId);
    const id = String(chapterId);
    if (!/^chapter-[A-Za-z0-9-]+$/.test(id)) throw new Error('MangaDNA: unknown chapter id ' + id);
    const $ = cheerio.load(await this.html('/manga/' + slug + '/' + id));
    const found = [];
    $('img').each((_, img) => {
      const alt = oneLine($(img).attr('alt'));
      const m = /Page (\d+)$/.exec(alt);
      const url = absolute($(img).attr('data-src') || '');
      if (m && url) found.push({ n: Number(m[1]), url });
    });
    const pages = found.sort((a, b) => a.n - b.n).map((x) => x.url).filter((u, i, all) => all.indexOf(u) === i);
    if (!pages.length) throw new Error('MangaDNA has no pages for this chapter yet');
    return { id, mangaId: slug, pages };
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
