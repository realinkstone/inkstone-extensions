const SITE = 'https://manhuatop.org';
const CHAPTERS_PER_PAGE = 50;

const FEEDS = [
  { id: 'latest', name: 'Latest Update', sort: 'latest_update' },
  { id: 'newest', name: 'Newest', sort: 'newest' },
  { id: 'views', name: 'Most Viewed', sort: 'views' },
  { id: 'rating', name: 'Highest Rated', sort: 'rating' },
  { id: 'trending', name: 'Trending This Week', sort: 'trending-week' },
  { id: 'title', name: 'Title, Z to A', sort: 'title' },
];

const ADULT_LABELS = ['adult', 'smut', 'hentai', 'erotica', '18+', '19+'];
const MATURE_LABELS = ['mature', 'ecchi', 'yaoi', 'yaoi (bl)', 'bl', 'boys love', 'shounen ai', 'yuri', 'yuri (gl)', 'girls love', 'gore'];

const STATUS = {
  ongoing: 'ONGOING',
  updating: 'ONGOING',
  completed: 'COMPLETED',
  end: 'COMPLETED',
  'on hold': 'HIATUS',
  'on-hold': 'HIATUS',
  hiatus: 'HIATUS',
  canceled: 'CANCELLED',
  cancelled: 'CANCELLED',
};

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function ageOf(labels) {
  const low = labels.map((l) => String(l).toLowerCase());
  if (low.some((l) => ADULT_LABELS.indexOf(l) >= 0)) return 18;
  if (low.some((l) => MATURE_LABELS.indexOf(l) >= 0)) return 16;
  return 0;
}

function sized(url, width) {
  const u = oneLine(url);
  if (u.indexOf('https://cache.manhuatop.org/images/') !== 0) return u;
  return u.replace('cache.manhuatop.org/images/', `cache.manhuatop.org/${width}/images/`);
}

function absolute(href) {
  const h = oneLine(href);
  if (!h) return '';
  if (/^https?:\/\//i.test(h)) return h;
  return h.charAt(0) === '/' ? SITE + h : `${SITE}/${h}`;
}

function slugFromHref(href) {
  const m = /\/manhua\/([^/?#]+)\/?$/.exec(String(href || ''));
  return m ? m[1] : '';
}

function chapterSlugFromHref(href) {
  const m = /\/manhua\/[^/?#]+\/([^/?#]+)\/?$/.exec(String(href || ''));
  return m ? m[1] : '';
}

function parseCards($) {
  const out = [];
  $('li.manga-card[data-card-variant="main"]').each((_, el) => {
    const card = $(el);
    const slug = slugFromHref(card.find('a.cover-link').first().attr('href'));
    if (!slug) return;
    const title = oneLine(card.find('h3').first().text() || card.find('a.cover-link').first().attr('aria-label'));
    if (!title) return;
    out.push({
      slug,
      title,
      cover: oneLine(card.find('img').first().attr('src')),
      type: oneLine(card.attr('data-manga-type')),
    });
  });
  return out;
}

function hasNextPage($) {
  return $('.load-more a').length > 0;
}

function parseTitle($, slug) {
  const title = oneLine($('h1#manga-title').first().text());
  const genres = [];
  const tagLabels = [];
  let author = [];
  let artist = [];
  $('.metadata-list > div').each((_, row) => {
    const label = oneLine($(row).find('dt').first().text()).toLowerCase();
    const names = $(row)
      .find('dd a')
      .map((__, a) => oneLine($(a).text()))
      .get()
      .filter(Boolean);
    if (label === 'genre') genres.push(...names);
    else if (label === 'tags') tagLabels.push(...names);
    else if (label === 'author') author = names;
    else if (label === 'artist') artist = names;
  });
  const cover = $('img')
    .filter((_, img) => /cover$/.test(String($(img).attr('alt') || '')))
    .first()
    .attr('src');
  const paras = $('.rich-content.synopsis p')
    .map((_, p) => oneLine($(p).text()))
    .get()
    .filter(Boolean);
  const desc = paras.length ? paras.join('\n\n') : oneLine($('.rich-content.synopsis').first().text());
  const statusText = oneLine($('.status-badge').first().text()).toLowerCase();
  const chapterMatch = /Chapters \((\d+)\)/.exec($('#detail-tab-chapters').first().text() || '');
  const labels = genres.concat(tagLabels.filter((t) => ADULT_LABELS.indexOf(t.toLowerCase()) >= 0));
  return {
    slug,
    title,
    cover: oneLine(cover),
    desc,
    genres,
    age: ageOf(labels),
    status: STATUS[statusText] || 'UNKNOWN',
    author: author.concat(artist.filter((a) => author.indexOf(a) < 0)).join(', '),
    chapterCount: chapterMatch ? Number(chapterMatch[1]) : null,
  };
}

function parseChapters($) {
  const rows = [];
  $('article.chapter-item').each((_, el) => {
    const card = $(el);
    const href = card.find('a').first().attr('href');
    const id = chapterSlugFromHref(href);
    if (!id) return;
    const name = oneLine(card.find('strong').first().text());
    const when = Date.parse(String(card.find('time').first().attr('datetime') || card.find('time').first().attr('dateTime') || ''));
    let number = NaN;
    const m = /Chapter\s+(\d+(?:\.\d+)?)/i.exec(name);
    if (m) number = Number(m[1]);
    else {
      const s = /^chapter-(\d+)(?:-(\d+))?$/.exec(id);
      if (s) number = Number(s[2] ? `${s[1]}.${s[2]}` : s[1]);
    }
    if (!Number.isFinite(number)) return;
    const uid = Number(card.attr('data-chapter-id'));
    const row = { id, chapterId: id, name: name || `Chapter ${number}`, number, uid: Number.isFinite(uid) ? uid : 0 };
    if (Number.isFinite(when)) row.time = when;
    rows.push(row);
  });
  return rows;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = [];
  for (let w = 0; w < Math.min(limit, items.length); w++) {
    workers.push(
      (async () => {
        while (next < items.length) {
          const i = next++;
          out[i] = await fn(items[i], i);
        }
      })(),
    );
  }
  await Promise.all(workers);
  return out;
}

function genreIdOf(request) {
  const list = Array.isArray(request && request.includedTags) ? request.includedTags : [];
  for (const t of list) {
    const id = oneLine(t && typeof t === 'object' ? t.id || t.label : t);
    if (/^\d+$/.test(id)) return id;
  }
  return '';
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.titles = new Map();
    this.genreList = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async get(url, accept) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: accept || 'text/html' } }));
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`TopManhua: HTTP ${response.status} for ${url.replace(SITE, '')}`);
    }
    return typeof response.data === 'string' ? response.data : String(response.data || '');
  }

  async getSearchTags() {
    if (!this.genreList) {
      const names = [];
      try {
        for (let page = 1; page <= 12; page++) {
          const data = JSON.parse(await this.get(`${SITE}/api/genres?page=${page}`, 'application/json'));
          const terms = Array.isArray(data && data.terms) ? data.terms : [];
          for (const t of terms) {
            if (t && /^\d+$/.test(String(t.id)) && Number(t.count) >= 20) names.push({ id: String(t.id), label: oneLine(t.name) });
          }
          if (!(data && data.hasMore)) break;
        }
      } catch (e) {
        console.error('TopManhua genre list failed: ' + (e && e.message));
      }
      this.genreList = names.sort((a, b) => a.label.localeCompare(b.label));
    }
    return this.genreList;
  }

  async titleInfo(slug) {
    if (this.titles.has(slug)) return this.titles.get(slug);
    const html = await this.get(`${SITE}/manhua/${slug}/`);
    const info = parseTitle(cheerio.load(html), slug);
    this.titles.set(slug, info);
    return info;
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const page = (metadata && Number(metadata.page)) || 1;
    let url;
    if (query) {
      url = `${SITE}/search/${encodeURIComponent(query)}/` + (page > 1 ? `?page=${page}` : '');
    } else {
      const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
      const params = [`sort=${feed.sort}`];
      const genre = genreIdOf(request);
      if (genre) params.push(`genre=${genre}`);
      url = (page > 1 ? `${SITE}/series/page/${page}/` : `${SITE}/series/`) + '?' + params.join('&');
    }
    const $ = cheerio.load(await this.get(url));
    const cards = parseCards($).filter((c) => c.type.toLowerCase() !== 'novel');
    const results = await mapLimit(cards, 4, async (c) => {
      let info = null;
      try {
        info = await this.titleInfo(c.slug);
      } catch (e) {
        info = null;
      }
      const result = {
        mangaId: c.slug,
        title: c.title,
        image: sized(absolute(c.cover), 320),
        medium: 'comics',
        ageRating: info ? info.age : 16,
      };
      if (info && info.genres.length) result.tags = info.genres;
      return result;
    });
    const next = cards.length && hasNextPage($) ? { page: page + 1 } : undefined;
    return { results, metadata: next };
  }

  async getMangaDetails(mangaId) {
    const slug = String(mangaId);
    const info = await this.titleInfo(slug);
    if (!info.title) throw new Error('TopManhua: title not found');
    const mangaInfo = {
      title: info.title,
      medium: 'comics',
      webURL: `${SITE}/manhua/${slug}/`,
      status: info.status,
      tags: info.genres,
      ageRating: info.age,
    };
    if (info.cover) mangaInfo.image = sized(absolute(info.cover), 640);
    if (info.desc) mangaInfo.desc = info.desc;
    if (info.author) mangaInfo.author = info.author;
    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const slug = String(mangaId);
    const first = await this.get(`${SITE}/manhua/${slug}/?tab=chapters&chapter_page=1`);
    const $first = cheerio.load(first);
    const total = /Chapters \((\d+)\)/.exec(first);
    const pages = total ? Math.ceil(Number(total[1]) / CHAPTERS_PER_PAGE) : 20;
    const all = parseChapters($first);
    for (let page = 2; page <= pages; page++) {
      const rows = parseChapters(cheerio.load(await this.get(`${SITE}/manhua/${slug}/?tab=chapters&chapter_page=${page}`)));
      if (!rows.length) break;
      all.push(...rows);
    }
    const byNumber = new Map();
    for (const row of all) {
      const kept = byNumber.get(row.number);
      if (!kept || (row.uid && row.uid < kept.uid)) byNumber.set(row.number, row);
    }
    const chapters = Array.from(byNumber.values()).map((row) => {
      const out = { id: row.id, chapterId: row.id, name: row.name, number: row.number };
      if (row.time !== undefined) out.time = row.time;
      return out;
    });
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const slug = String(mangaId);
    const chapter = String(chapterId);
    const $ = cheerio.load(await this.get(`${SITE}/manhua/${slug}/${chapter}/`));
    const pages = [];
    $('figure.reader-image img').each((_, img) => {
      const src = oneLine($(img).attr('src'));
      if (/^https:\/\//.test(src) && pages.indexOf(src) < 0) pages.push(src);
    });
    if (!pages.length) throw new Error('TopManhua has no pages for this chapter');
    return { id: chapter, mangaId: slug, pages, referer: SITE };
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
