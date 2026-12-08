const SITE_BASE = 'https://www.mangatown.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const MONTHS = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
  Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
};

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function absolutize(url) {
  if (!url) return url;
  if (url.indexOf('//') === 0) return 'https:' + url;
  return url;
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('ongoing')) return 'ONGOING';
  if (s.includes('complet')) return 'COMPLETED';
  if (s.includes('hiatus')) return 'HIATUS';
  if (s.includes('cancel') || s.includes('dropped')) return 'CANCELLED';
  return 'UNKNOWN';
}

function parseReleaseDate(text) {
  if (!text) return undefined;
  const m = text.trim().match(/^([A-Za-z]{3})\w*\s+(\d{1,2}),\s*(\d{4})$/);
  if (!m) return undefined;
  const key = m[1][0].toUpperCase() + m[1].slice(1, 3).toLowerCase();
  const mon = MONTHS[key];
  if (mon === undefined) return undefined;
  const day = parseInt(m[2], 10);
  const year = parseInt(m[3], 10);
  return Date.UTC(year, mon, day);
}

function extractChapterPath(href) {
  const m = (href || '').match(/^\/manga\/[^/]+\/(.+?)\/?$/);
  return m ? m[1] : '';
}

function chapterPathToNumber(chapterPath) {
  const parts = chapterPath.split('/');
  const last = parts[parts.length - 1] || '';
  const m = last.match(/^c([\d.]+)$/i);
  return m ? parseFloat(m[1]) : 0;
}

function pagedUrl(basePath, page, query) {
  const q = query || '';
  if (page > 1) return `${SITE_BASE}${basePath}${page}.htm${q}`;
  return `${SITE_BASE}${basePath}${q}`;
}

function feedUrl(feedId, page) {
  switch (feedId) {
    case 'rating':
      return pagedUrl('/directory/', page, '?rating.za');
    case 'az':
      return pagedUrl('/directory/', page, '?name.az');
    case 'completed':
      return pagedUrl('/completed/', page, '');
    case 'views':
      return pagedUrl('/directory/', page, '');
    case 'latest':
    default:
      return pagedUrl('/latest/', page, '');
  }
}

function genreUrl(slug, page) {
  return pagedUrl(`/directory/0-${encodeURIComponent(slug)}-0-0-0-0/`, page, '');
}

function searchUrl(query, page) {
  const base = `${SITE_BASE}/search?name=${encodeURIComponent(query)}&name_method=cw`;
  return page > 1 ? `${base}&page=${page}` : base;
}

function viewField($, scope, label) {
  let value;
  scope.find('p.view').each((_, p) => {
    if (value !== undefined) return;
    const text = cleanText($(p).text());
    const m = text.match(new RegExp('^' + label + ':\\s*(.*)$', 'i'));
    if (m) value = m[1].trim();
  });
  return value;
}

function parseMangaList($) {
  const results = [];
  $('.manga_pic_list > li').each((_, li) => {
    const $li = $(li);
    const link = $li.find('a.manga_cover').first();
    const href = link.attr('href') || '';
    const idMatch = href.match(/\/manga\/([^/]+)\/?$/);
    if (!idMatch) return;
    const mangaId = idMatch[1];

    const title = cleanText(link.attr('title')) || cleanText($li.find('P.title a, p.title a').first().text());
    if (!title) return;

    const image = absolutize(($li.find('img').first().attr('src') || '').trim());
    if (!image) return;

    const manga = {
      mangaId,
      title,
      image,
      referer: SITE_BASE,
      webURL: `${SITE_BASE}/manga/${mangaId}/`,
      medium: 'comics',
    };

    const scoreText = cleanText($li.find('p.score b').first().text());
    const score = parseFloat(scoreText);
    if (!Number.isNaN(score)) manga.rating = score;

    const tags = [];
    $li.find('p.keyWord a').each((_, a) => {
      const t = cleanText($(a).text());
      if (t) tags.push(t);
    });
    if (tags.length > 0) manga.tags = tags;

    const author = viewField($, $li, 'Author');
    if (author) manga.author = author;

    const statusText = viewField($, $li, 'Status');
    if (statusText && statusText.toLowerCase() === 'completed') manga.completed = true;

    const viewsText = viewField($, $li, 'Views');
    if (viewsText) {
      const n = parseInt(viewsText.replace(/[^\d]/g, ''), 10);
      if (!Number.isNaN(n)) manga.views = n;
    }

    results.push(manga);
  });
  return results;
}

function hasNextPage($) {
  const href = $('.next-page a.next').first().attr('href') || '';
  return href.length > 0 && href.indexOf('javascript:') !== 0;
}

function findDetailLi($, label) {
  let found = null;
  $('.detail_info > ul > li').each((_, li) => {
    if (found) return;
    const $li = $(li);
    if (cleanText($li.find('b').first().text()) === label) found = $li;
  });
  return found;
}

function detailFieldText($, label) {
  const li = findDetailLi($, label);
  if (!li) return '';
  const clone = li.clone();
  clone.find('b').remove();
  return cleanText(clone.text());
}

function detailFieldAnchors($, label) {
  const li = findDetailLi($, label);
  if (!li) return [];
  const out = [];
  li.find('a').each((_, a) => {
    const t = cleanText($(a).text());
    if (t) out.push(t);
  });
  return out;
}

function extractDescription($) {
  const clone = ($('#show').first().length ? $('#show').first() : $('#hide').first()).clone();
  clone.find('a.more').remove();
  return cleanText(clone.text());
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest Releases' },
      { id: 'views', name: 'Most Viewed' },
      { id: 'rating', name: 'Top Rated' },
      { id: 'az', name: 'A-Z' },
      { id: 'completed', name: 'Completed' },
    ];
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(`${SITE_BASE}/directory/`);
      const $ = cheerio.load(html);
      const tags = [];
      const seen = new Set();
      $('.aside_content').each((_, section) => {
        const $section = $(section);
        if (cleanText($section.find('.two_title').first().text()) !== 'Genres') return;
        $section.find('.order_cate a').each((_, a) => {
          const href = $(a).attr('href') || '';
          const m = href.match(/^\/directory\/0-([a-z0-9_]+)-0-0-0-0\/?$/i);
          if (!m) return;
          const id = m[1];
          if (seen.has(id)) return;
          seen.add(id);
          const label = cleanText($(a).text());
          if (label) tags.push({ id, label });
        });
      });
      return tags;
    } catch (e) {
      console.error('MangaTown getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }

    const query = (request && request.title) || '';
    const includedTags = (request && request.includedTags) || [];
    const feed = (request && request.feed) || 'latest';
    const page = (metadata && metadata.page) || 1;

    let url;
    if (query) {
      url = searchUrl(query, page);
    } else if (includedTags.length > 0 && includedTags[0] && includedTags[0].id) {
      url = genreUrl(includedTags[0].id, page);
    } else {
      url = feedUrl(feed, page);
    }

    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const results = parseMangaList($);
    const hasNext = results.length > 0 && hasNextPage($);

    return {
      results,
      metadata: hasNext ? { page: page + 1 } : undefined,
    };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}/`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const title = cleanText($('.title-top').first().text()) || mangaId;

    const ogImage = $('meta[property="og:image"]').attr('content');
    const infoImage = $('.detail_info img').first().attr('src');
    const image = absolutize((ogImage || infoImage || '').trim());

    const writer = detailFieldAnchors($, 'Author(s):').join(', ');
    const artist = detailFieldAnchors($, 'Artist(s):').join(', ');
    const author = [writer, artist].filter(Boolean).join(', ');

    const status = mapStatus(detailFieldText($, 'Status(s):'));
    const tags = detailFieldAnchors($, 'Genre(s):');
    const desc = extractDescription($);

    return {
      mangaInfo: {
        title,
        image,
        referer: SITE_BASE,
        author,
        desc,
        status,
        tags,
        webURL: url,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    const url = `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}/`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const raw = [];
    $('.chapter_list li').each((_, li) => {
      const $li = $(li);
      const link = $li.find('a').first();
      const href = link.attr('href') || '';
      const chapterPath = extractChapterPath(href);
      if (!chapterPath) return;

      const name = cleanText(link.text());
      const dateText = cleanText($li.find('span.time').first().text());
      const time = dateText ? parseReleaseDate(dateText) : undefined;

      raw.push({ chapterPath, name, time });
    });

    raw.reverse();

    let lastNumber = -Infinity;
    return raw.map((r) => {
      let number = chapterPathToNumber(r.chapterPath);
      if (number <= lastNumber) {
        number = Math.round((lastNumber + 0.0001) * 10000) / 10000;
      }
      lastNumber = number;

      const chapter = { id: r.chapterPath, chapterId: r.chapterPath, name: r.name, number };
      if (r.time !== undefined) chapter.time = r.time;
      return chapter;
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const baseUrl = `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}/${chapterId}/`;

    const firstHtml = await this.requestHTML(baseUrl);
    const $first = cheerio.load(firstHtml);

    const longStripPages = [];
    $first('#viewer img.image').each((_, img) => {
      const src = absolutize(($first(img).attr('src') || '').trim());
      if (src) longStripPages.push(src);
    });
    if (longStripPages.length > 0) {
      return { id: chapterId, mangaId, pages: longStripPages, referer: SITE_BASE };
    }

    const firstImage = absolutize(($first('#image').attr('src') || '').trim());
    if (!firstImage) {
      throw new Error('MangaTown getChapterDetails: no #viewer img.image or #image found on ' + baseUrl);
    }

    let totalPages = 1;
    $first('.page_select select option').each((_, o) => {
      const label = cleanText($first(o).text());
      if (/^\d+$/.test(label)) {
        const n = parseInt(label, 10);
        if (n > totalPages) totalPages = n;
      }
    });

    const pages = new Array(Math.max(totalPages, 1));
    pages[0] = firstImage;
    let next = 2;
    let failure = null;
    const lane = async () => {
      while (next <= totalPages && !failure) {
        const page = next;
        next += 1;
        const pageUrl = `${baseUrl}${page}.html`;
        let html;
        try {
          html = await this.requestHTML(pageUrl);
        } catch (e) {
          failure = failure || e;
          return;
        }
        const src = absolutize((cheerio.load(html)('#image').attr('src') || '').trim());
        if (!src) {
          const message = `MangaTown getChapterDetails: no #image found on ${pageUrl} (page ${page} of ${totalPages})`;
          console.error(message);
          failure = failure || new Error(message);
          return;
        }
        pages[page - 1] = src;
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, Math.max(totalPages - 1, 1)) }, lane));
    if (failure) throw failure;

    return { id: chapterId, mangaId, pages, referer: SITE_BASE };
  }

  async requestHTML(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.data;
  }
}

module.exports = { Source };

;(function () {
  var Source = module.exports && module.exports.Source;
  if (typeof Source !== 'function') return;

  var FLAGS = {"check":true,"explicit":false};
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
