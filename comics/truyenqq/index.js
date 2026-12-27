const SITE_BASE = 'https://truyenqqko.com';
const IMAGE_REFERER = `${SITE_BASE}/`;
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEED_PATHS = {
  latest: '/truyen-moi-cap-nhat',
  new: '/truyen-tranh-moi',
  completed: '/truyen-hoan-thanh',
  topDay: '/top-ngay',
  topWeek: '/top-tuan',
  topMonth: '/top-thang',
  favorites: '/truyen-yeu-thich',
  random: '/truyen-ngau-nhien',
};

const FEED_PAGE_QUERY = {
  completed: '?status=2',
};

const GENRE_LABEL_TRANSLATIONS = {
  'Chuyển Sinh': 'Reincarnation',
  'Cổ Đại': 'Ancient',
  'Huyền Huyễn': 'Xianxia',
  'Ngôn Tình': 'Romance Novel',
  'Trọng Sinh': 'Rebirth',
  'Truyện Màu': 'Full Color',
  'Xuyên Không': 'Time Travel',
  'Đam Mỹ': "Boys' Love",
};

function translateGenreLabel(label) {
  return GENRE_LABEL_TRANSLATIONS[label] || label;
}

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('hoàn thành') || s.includes('full')) return 'COMPLETED';
  if (s.includes('đang')) return 'ONGOING';
  if (s.includes('tạm ngưng') || s.includes('hiatus')) return 'HIATUS';
  if (s.includes('ngừng') || s.includes('drop') || s.includes('hủy')) return 'CANCELLED';
  return 'UNKNOWN';
}

function parseAgeRating(text) {
  const m = (text || '').match(/^(\d+)/);
  return m ? parseInt(m[1], 10) : undefined;
}

function parseVNDate(text) {
  const m = (text || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return undefined;
  return Date.UTC(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10));
}

function extractMangaId(href) {
  const m = (href || '').match(/\/truyen-tranh\/([^/?#]+)/);
  return m ? m[1] : '';
}

function extractGenreId(href) {
  const m = (href || '').match(/\/the-loai\/([^/?#]+)/);
  return m ? m[1] : '';
}

function extractChapterId(href, mangaId) {
  const prefix = `/truyen-tranh/${mangaId}-chap-`;
  const idx = (href || '').indexOf(prefix);
  if (idx === -1) return '';
  return 'chap-' + href.slice(idx + prefix.length).split(/[/?#]/)[0];
}

function parseChapterNumber(chapterId) {
  const m = (chapterId || '').match(/^chap-(\d+)(?:-(\d+))?$/);
  if (!m) return 0;
  return m[2] !== undefined ? parseFloat(`${m[1]}.${m[2]}`) : parseFloat(m[1]);
}

function extractJsonLd($, type) {
  let result = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    if (result) return;
    const text = $(el).html() || $(el).text() || '';
    try {
      const data = JSON.parse(text);
      if (data && data['@type'] === type) result = data;
    } catch (e) {
    }
  });
  return result;
}

function parseMangaList($) {
  const results = [];
  $('ul.list_grid.grid > li').each((_, el) => {
    const card = $(el);
    const link = card.find('.book_avatar a').first();
    const mangaId = extractMangaId(link.attr('href'));
    if (!mangaId) return;

    const title = cleanText(card.find('.book_name a').first().text()) || mangaId;
    const image = (card.find('.book_avatar img').first().attr('src') || '').trim();
    if (!image) return;

    const manga = {
      mangaId,
      title,
      image,
      referer: IMAGE_REFERER,
      webURL: `${SITE_BASE}/truyen-tranh/${mangaId}`,
      medium: 'comics',
    };

    const tags = [];
    card.find('.list-tags p').each((_, p) => {
      const t = cleanText($(p).text());
      if (t) tags.push(translateGenreLabel(t));
    });
    if (tags.length > 0) manga.tags = tags;

    let statusText = '';
    card.find('.more-info p.info').each((_, p) => {
      const t = cleanText($(p).text());
      const m = t.match(/^Tình trạng:\s*(.*)$/);
      if (m) statusText = m[1];
    });
    if (mapStatus(statusText) === 'COMPLETED') manga.completed = true;

    results.push(manga);
  });
  return results;
}

function hasNextPage($, currentPage) {
  const target = new RegExp(`/trang-${currentPage + 1}(?:[/?]|$)`);
  let found = false;
  $('.page_redirect a').each((_, a) => {
    if (found) return;
    if (target.test($(a).attr('href') || '')) found = true;
  });
  return found;
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest' },
      { id: 'new', name: 'New' },
      { id: 'completed', name: 'Completed' },
      { id: 'topDay', name: 'Top Day' },
      { id: 'topWeek', name: 'Top Week' },
      { id: 'topMonth', name: 'Top Month' },
      { id: 'favorites', name: 'Most Favorited' },
      { id: 'random', name: 'Random' },
    ];
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(`${SITE_BASE}/`);
      const $ = cheerio.load(html);
      const seen = new Set();
      const tags = [];
      $('.book_tags_content a[title]').each((_, el) => {
        const id = extractGenreId($(el).attr('href'));
        if (!id || seen.has(id)) return;
        seen.add(id);
        const label = cleanText($(el).attr('title'));
        if (label) tags.push({ id, label: translateGenreLabel(label) });
      });
      return tags;
    } catch (e) {
      console.error('TruyenQQ getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }

    const page = (metadata && metadata.page) || 1;
    const query = (request && request.title) || '';
    const feed = (request && request.feed) || 'latest';
    const includedTags = (request && request.includedTags) || [];

    let basePath;
    let extraQuery = '';
    if (query) {
      basePath = '/tim-kiem';
      extraQuery = `q=${encodeURIComponent(query)}`;
    } else if (includedTags.length > 0 && includedTags[0] && includedTags[0].id) {
      basePath = `/the-loai/${encodeURIComponent(includedTags[0].id)}`;
    } else {
      basePath = FEED_PATHS[feed] || FEED_PATHS.latest;
      if (FEED_PAGE_QUERY[feed]) extraQuery = FEED_PAGE_QUERY[feed].replace(/^\?/, '');
    }

    const path = page > 1 ? `${basePath}/trang-${page}` : basePath;
    const url = extraQuery ? `${SITE_BASE}${path}?${extraQuery}` : `${SITE_BASE}${path}`;

    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const results = parseMangaList($);
    const hasNext = basePath !== FEED_PATHS.random && results.length > 0 && hasNextPage($, page);

    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/truyen-tranh/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const ld = extractJsonLd($, 'ComicSeries');

    const title = cleanText((ld && ld.name) || $('h1[itemprop="name"]').first().text()) || mangaId;

    const image = (
      (ld && ld.image) ||
      $('.book_avatar[itemtype="https://schema.org/ImageObject"] img').first().attr('src') ||
      $('meta[property="og:image"]').attr('content') ||
      ''
    ).trim();

    const author = ld && ld.author && ld.author.name ? cleanText(ld.author.name) : undefined;

    let tags = [];
    if (ld && Array.isArray(ld.genre)) {
      tags = ld.genre.map((g) => translateGenreLabel(cleanText(g))).filter(Boolean);
    } else {
      $('ul.list01 a').each((_, a) => {
        const t = cleanText($(a).text());
        if (t) tags.push(translateGenreLabel(t));
      });
    }

    const status = mapStatus((ld && ld.creativeWorkStatus) || $('li.status .col-xs-9').first().text());
    const ageRatingText = (ld && ld.typicalAgeRange) || $('.fa-child').closest('li').find('.col-xs-9').first().text();
    const ageRating = parseAgeRating(ageRatingText);

    const descBlock = $('.story-detail-info.detail-content').first();
    const descClone = descBlock.clone();
    descClone.find('br').replaceWith(' ');
    const desc = cleanText(descClone.text());

    const mangaInfo = {
      title,
      image,
      referer: IMAGE_REFERER,
      author,
      desc,
      status,
      tags,
      webURL: url,
      medium: 'comics',
    };
    if (ageRating !== undefined) mangaInfo.ageRating = ageRating;

    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const url = `${SITE_BASE}/truyen-tranh/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const raw = [];
    const seenIds = new Set();
    $('.works-chapter-item').each((_, el) => {
      const item = $(el);
      const link = item.find('.name-chap a').first();
      const href = link.attr('href') || '';
      const chapterId = extractChapterId(href, mangaId);
      if (!chapterId || seenIds.has(chapterId)) return;
      seenIds.add(chapterId);

      const name = cleanText(link.text());
      const dateText = cleanText(item.find('.time-chap').first().text());
      const time = parseVNDate(dateText);

      raw.push({ chapterId, name, time, number: parseChapterNumber(chapterId) });
    });

    raw.reverse();

    return raw.map((r) => {
      const chapter = { id: r.chapterId, chapterId: r.chapterId, name: r.name, number: r.number };
      if (r.time !== undefined) chapter.time = r.time;
      return chapter;
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/truyen-tranh/${encodeURIComponent(mangaId)}-${encodeURIComponent(chapterId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const pages = [];
    $('.page-chapter img').each((_, el) => {
      const $el = $(el);
      const src = ($el.attr('data-original') || $el.attr('src') || '').trim();
      if (src) pages.push(src);
    });

    return { id: chapterId, mangaId, pages, referer: IMAGE_REFERER };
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
