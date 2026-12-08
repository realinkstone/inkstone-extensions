const SITE_BASE = 'https://www.royalroad.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'latest-updates', name: 'Latest Updates' },
  { id: 'new', name: 'Newest Fictions' },
  { id: 'trending', name: 'Trending' },
  { id: 'best-rated', name: 'Best Rated' },
  { id: 'active-popular', name: 'Ongoing Fictions' },
  { id: 'complete', name: 'Complete' },
  { id: 'weekly-popular', name: 'Popular This Week' },
  { id: 'rising-stars', name: 'Rising Stars' },
];
const FEED_IDS = FEEDS.map((f) => f.id);

const SORTS = [
  { id: 'relevance', label: 'Relevance' },
  { id: 'popularity', label: 'Popularity' },
  { id: 'rating', label: 'Average Rating' },
  { id: 'last_update', label: 'Last Update' },
  { id: 'release_date', label: 'Release Date' },
  { id: 'followers', label: 'Followers' },
  { id: 'length', label: 'Number of Pages' },
  { id: 'views', label: 'Views' },
  { id: 'title', label: 'Title' },
  { id: 'author', label: 'Author' },
];

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function toInt(text) {
  if (!text) return undefined;
  const n = parseInt(String(text).replace(/[^\d]/g, ''), 10);
  return isFinite(n) ? n : undefined;
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('ongoing')) return 'ONGOING';
  if (s.includes('completed')) return 'COMPLETED';
  if (s.includes('hiatus') || s.includes('inactive')) return 'HIATUS';
  if (s.includes('dropped') || s.includes('stub')) return 'CANCELLED';
  return 'UNKNOWN';
}

function fictionPath(href) {
  const m = (href || '').match(/\/fiction\/(\d+\/[^/?#]+)/);
  return m ? m[1] : '';
}

function chapterPath(href) {
  const m = (href || '').match(/\/chapter\/(\d+\/[^/?#]+)/);
  return m ? m[1] : '';
}

function statByIcon($card, iconClass) {
  const span = $card.find('i.' + iconClass).closest('div').find('span').first();
  return toInt(span.text());
}

function ratingFromAriaLabel(el) {
  const label = (el.attr('aria-label') || '').match(/([\d.]+)/);
  return label ? parseFloat(label[1]) : undefined;
}

function blockText($, $el) {
  if (!$el || !$el.length) return '';
  const clone = $el.clone();
  clone.find('script, style').remove();
  clone.find('br').replaceWith('\n');

  let text = '';
  clone.contents().each((_, node) => {
    if (node.type === 'text') {
      text += node.data;
    } else {
      const inner = $(node).text();
      text += inner.trim() ? inner + '\n\n' : '\n';
    }
  });

  return text
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseFictionList($) {
  const results = [];
  $('.fiction-list-item').each((_, el) => {
    const $card = $(el);
    const href = $card.find('a[href^="/fiction/"]').first().attr('href') || '';
    const mangaId = fictionPath(href);
    if (!mangaId) return;

    const title = cleanText($card.find('h2.fiction-title a').first().text());
    if (!title) return;

    const image = ($card.find('img[data-type="cover"]').first().attr('src') || '').trim();
    if (!image) return;

    const tags = [];
    $card.find('.tags a.fiction-tag').each((_, a) => {
      const t = cleanText($(a).text());
      if (t) tags.push(t);
    });

    let completed = false;
    $card.find('.margin-bottom-10 > span.label').each((_, span) => {
      if (mapStatus(cleanText($(span).text())) === 'COMPLETED') completed = true;
    });

    const ratingEl = $card.find('[aria-label^="Rating:"]').first();
    const releaseDate = $card.find('.fa-calendar').closest('div').find('time').attr('datetime');

    const manga = {
      mangaId,
      title,
      image,
      tags,
      rating: ratingFromAriaLabel(ratingEl),
      views: statByIcon($card, 'fa-eye'),
      chapters: statByIcon($card, 'fa-list'),
      webURL: SITE_BASE + '/fiction/' + mangaId,
      medium: 'novel',
    };
    if (releaseDate) manga.releaseDate = releaseDate;
    if (completed) manga.completed = true;
    results.push(manga);
  });
  return results;
}

function hasNextPage($, currentPage) {
  let has = false;
  $('.pagination a[data-page]').each((_, a) => {
    const dp = parseInt($(a).attr('data-page'), 10);
    if (!isNaN(dp) && dp > currentPage) has = true;
  });
  return has;
}

class Source {
  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  getSortOptions() {
    return SORTS;
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(SITE_BASE + '/fictions/search');
      const $ = cheerio.load(html);

      let genresRow = null;
      $('label').each((_, el) => {
        if (!genresRow && cleanText($(el).text()) === 'Genres') genresRow = $(el).next('.row');
      });
      const genres = [];
      if (genresRow) {
        genresRow.find('button[data-tag]').each((_, btn) => {
          const id = $(btn).attr('data-tag');
          const label = cleanText($(btn).attr('data-label') || '');
          if (id && label) genres.push({ id, label });
        });
      }

      const additional = [];
      $('select[name="tagsAdd"] option').each((_, opt) => {
        const id = ($(opt).attr('value') || '').trim();
        const label = cleanText($(opt).text());
        if (id && label) additional.push({ id, label });
      });

      const groups = [];
      if (genres.length) groups.push({ id: 'genres', title: 'Genres', tags: genres });
      if (additional.length) groups.push({ id: 'additional', title: 'Additional Tags', tags: additional });
      return groups;
    } catch (e) {
      console.error('RoyalRoad getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') {
      return { results: [] };
    }

    const query = (request && request.title) || '';
    const includedTags = ((request && request.includedTags) || []).map((t) => t && t.id).filter(Boolean);
    const excludedTags = ((request && request.excludedTags) || []).map((t) => t && t.id).filter(Boolean);
    const sortId = (request && request.sortId) || '';
    const feed = (request && request.feed) || 'latest-updates';
    const page = (metadata && metadata.page) || 1;

    let url;
    if (query || includedTags.length > 0 || excludedTags.length > 0 || sortId) {
      const params = [];
      if (query) params.push('title=' + encodeURIComponent(query));
      includedTags.forEach((id) => params.push('tagsAdd=' + encodeURIComponent(id)));
      excludedTags.forEach((id) => params.push('tagsRemove=' + encodeURIComponent(id)));
      if (sortId) params.push('orderBy=' + encodeURIComponent(sortId));
      params.push('page=' + page);
      url = SITE_BASE + '/fictions/search?' + params.join('&');
    } else {
      const feedSlug = FEED_IDS.indexOf(feed) !== -1 ? feed : 'latest-updates';
      url = SITE_BASE + '/fictions/' + feedSlug + '?page=' + page;
    }

    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const results = parseFictionList($);
    const hasNext = results.length > 0 && hasNextPage($, page);

    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = SITE_BASE + '/fiction/' + mangaId;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const title = cleanText($('.fic-title h1').first().text()) || mangaId;
    const image = ($('.cover-art-container img').first().attr('src') || '').trim();
    const author = cleanText($('.fic-title h4 a').first().text());

    let status = 'UNKNOWN';
    $('.fiction-info .margin-bottom-10 > span.label').each((_, span) => {
      const mapped = mapStatus(cleanText($(span).text()));
      if (mapped !== 'UNKNOWN') status = mapped;
    });

    const tags = [];
    $('.fiction-info .tags a.fiction-tag').each((_, a) => {
      const t = cleanText($(a).text());
      if (t) tags.push(t);
    });

    const desc = blockText($, $('.description .hidden-content').first());

    const rating = ratingFromAriaLabel($('.stats-content [aria-label$="stars"]').first());

    const stats = {};
    $('.stats-content li').each((_, li) => {
      const text = cleanText($(li).text());
      if (text.charAt(text.length - 1) === ':') {
        const key = text.slice(0, -1).trim().toLowerCase();
        stats[key] = cleanText($(li).next('li').text());
      }
    });

    return {
      mangaInfo: {
        title,
        image,
        author: author || undefined,
        desc,
        status,
        tags,
        rating,
        views: toInt(stats['total views']),
        chapters: $('tr.chapter-row').length || undefined,
        webURL: url,
        medium: 'novel',
        completed: status === 'COMPLETED',
      },
    };
  }

  async getChapters(mangaId) {
    const url = SITE_BASE + '/fiction/' + mangaId;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const chapters = [];
    $('tr.chapter-row').each((_, tr) => {
      const $tr = $(tr);
      const href = $tr.find('a').first().attr('href') || '';
      const chapterId = chapterPath(href);
      if (!chapterId) return;

      const name = cleanText($tr.find('td').first().text());
      const unixtime = $tr.find('time[unixtime]').first().attr('unixtime');
      const time = unixtime ? parseInt(unixtime, 10) * 1000 : undefined;

      const chapter = {
        id: chapterId,
        chapterId,
        name: name || 'Chapter ' + (chapters.length + 1),
        number: chapters.length + 1,
      };
      if (time !== undefined && !isNaN(time)) chapter.time = time;
      chapters.push(chapter);
    });

    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = SITE_BASE + '/fiction/' + mangaId + '/chapter/' + chapterId;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const text = blockText($, $('.chapter-inner.chapter-content').first());

    return { id: chapterId, mangaId, pages: [], text };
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
      throw new Error('HTTP ' + response.status);
    }
    return response.data;
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /royalroadcdn\.com\/public\/covers-large\//.test(u),
      low: (u) => u.replace('/public/covers-large/', '/public/covers-full/'),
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
