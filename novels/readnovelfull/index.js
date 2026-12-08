const SITE_BASE = 'https://readnovelfull.com';

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function absolute(path) {
  if (!path) return '';
  return /^https?:\/\//i.test(path) ? path : `${SITE_BASE}${path.charAt(0) === '/' ? '' : '/'}${path}`;
}

function withPage(url, page) {
  if (!page || page <= 1) return url;
  return `${url}${url.indexOf('?') === -1 ? '?' : '&'}page=${page}`;
}

function slugFromHref(href) {
  const path = (href || '').replace(/^https?:\/\/[^/]+/i, '').split('?')[0].split('#')[0];
  const parts = path.split('/').filter(Boolean);
  const last = parts[parts.length - 1] || '';
  return last.replace(/\.html$/i, '');
}

function chapterPathFromHref(href) {
  const path = (href || '').replace(/^https?:\/\/[^/]+/i, '').split('?')[0].split('#')[0];
  return path.replace(/^\//, '').replace(/\.html$/i, '');
}

function chapterNumberFromId(id) {
  const slug = String(id || '').split('/').pop();
  const m = slug.match(/^chapter-(\d+(?:\.\d+)?)/i);
  return m ? parseFloat(m[1]) : 0;
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('ongoing')) return 'ONGOING';
  if (s.includes('complet')) return 'COMPLETED';
  if (s.includes('hiatus')) return 'HIATUS';
  if (s.includes('cancel') || s.includes('dropped')) return 'CANCELLED';
  return 'UNKNOWN';
}

function parseMangaList($) {
  const results = [];
  $('.col-novel-main.archive .list-novel .row').each((_, el) => {
    const $el = $(el);
    const link = $el.find('h3.novel-title a').first();
    if (!link.length) return;
    const href = link.attr('href') || '';
    const mangaId = slugFromHref(href);
    if (!mangaId) return;

    const title = cleanText(link.attr('title') || link.text()) || mangaId;
    const image = bigCover(absolute(($el.find('img.cover').first().attr('src') || '').trim()));
    const author = cleanText($el.find('.author').first().text());
    const completed = $el.find('.label-title.label-full').length > 0;

    const infoText = cleanText($el.find('.col-xs-2').first().text());
    const chapMatch = infoText.match(/Chapter\s+([\d,]+)/i);
    const chapters = chapMatch ? parseInt(chapMatch[1].replace(/,/g, ''), 10) : undefined;

    const manga = {
      mangaId,
      title,
      image,
      referer: SITE_BASE,
      webURL: `${SITE_BASE}/${mangaId}.html`,
      medium: 'novel',
    };
    if (author) manga.author = author;
    if (completed) manga.completed = true;
    if (chapters && isFinite(chapters)) manga.chapters = chapters;
    results.push(manga);
  });
  return results;
}

function hasNextPage($) {
  const $next = $('.pagination-container .pagination li.next').first();
  return $next.length > 0 && !$next.hasClass('disabled');
}

function blockText($, $el) {
  if (!$el || !$el.length) return '';
  const clone = $el.clone();
  clone.find('script, style, iframe, ins, .ads, .ads-holder').remove();
  clone.find('br').replaceWith('\n');

  let text = '';
  clone.contents().each((_, node) => {
    if (node.type === 'text') {
      text += node.data;
    } else {
      const inner = $(node).text();
      text += inner.trim() ? `${inner}\n\n` : '\n';
    }
  });

  return text
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function bigCover(src) {
  return String(src || '').replace(/\/thumb\/t-\d+x\d+\//, '/thumb/t-200x285/');
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'latest-release-novel', name: 'Latest Release' },
      { id: 'hot-novel', name: 'Hot Novel' },
      { id: 'completed-novel', name: 'Completed Novel' },
      { id: 'most-popular-novel', name: 'Most Popular' },
    ];
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(SITE_BASE + '/');
      const $ = cheerio.load(html);
      const seen = {};
      const tags = [];
      $('a[href^="/genres/"]').each((_, el) => {
        const href = $(el).attr('href') || '';
        const m = href.match(/^\/genres\/([^/?#]+)/);
        if (!m || seen[m[1]]) return;
        seen[m[1]] = true;
        const label = cleanText($(el).attr('title') || $(el).text());
        if (label) tags.push({ id: m[1], label });
      });
      return tags;
    } catch (e) {
      console.error('ReadNovelFull getSearchTags failed:', e);
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') {
      return { results: [] };
    }

    const query = (request && request.title) || '';
    const page = (metadata && metadata.page) || 1;
    const tagId =
      request && request.includedTags && request.includedTags[0] && request.includedTags[0].id;
    const feed = (request && request.feed) || 'latest-release-novel';

    let url;
    if (query) {
      url = withPage(`${SITE_BASE}/novel-list/search?${qs({ keyword: query })}`, page);
    } else if (tagId) {
      url = withPage(`${SITE_BASE}/genres/${tagId}`, page);
    } else {
      url = withPage(`${SITE_BASE}/novel-list/${feed}`, page);
    }

    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const results = parseMangaList($);

    return {
      results,
      metadata: results.length > 0 && hasNextPage($) ? { page: page + 1 } : undefined,
    };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/${encodeURIComponent(mangaId)}.html`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const title = cleanText($('.info-holder h3.title').first().text()) || mangaId;
    const image = bigCover(absolute(($('.info-holder .book img').first().attr('src') || '').trim()));

    const authors = [];
    $('.info-meta a[href^="/authors/"]').each((_, el) => {
      const t = cleanText($(el).text());
      if (t) authors.push(t);
    });

    const tags = [];
    $('.info-meta a[href^="/genres/"]').each((_, el) => {
      const t = cleanText($(el).text());
      if (t) tags.push(t);
    });

    const status = mapStatus(cleanText($('.info-meta a[href^="/novel-list/"]').first().text()));

    const ratingAttr = $('#rateVal').attr('value');
    const rating = ratingAttr ? parseFloat(ratingAttr) : undefined;

    const desc = blockText($, $('.desc-text').first());

    const mangaInfo = {
      mangaId,
      title,
      image,
      referer: SITE_BASE,
      desc,
      status,
      tags,
      webURL: url,
      medium: 'novel',
    };
    if (authors.length) mangaInfo.author = authors.join(', ');
    if (rating && isFinite(rating)) mangaInfo.rating = rating;

    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const url = `${SITE_BASE}/${encodeURIComponent(mangaId)}.html`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const novelId = $('[data-novel-id]').first().attr('data-novel-id');

    let archiveHTML = null;
    if (novelId) {
      try {
        archiveHTML = await this.requestHTML(
          `${SITE_BASE}/ajax/chapter-archive?${qs({ novelId })}`
        );
      } catch (e) {
        console.error(`ReadNovelFull chapter-archive ajax failed for ${mangaId}:`, e);
      }
    }

    const $source = archiveHTML ? cheerio.load(archiveHTML) : $;

    const chapters = [];
    const seen = {};
    $source('.list-chapter a').each((_, el) => {
      const $a = $source(el);
      const href = $a.attr('href') || '';
      const chapterId = chapterPathFromHref(href);
      if (!chapterId || seen[chapterId]) return;
      seen[chapterId] = true;

      const name =
        cleanText($a.find('.nchr-text').text()) || cleanText($a.attr('title')) || chapterId;
      chapters.push({
        id: chapterId,
        chapterId,
        name,
        number: chapterNumberFromId(chapterId),
      });
    });

    return chapters.sort((a, b) => a.number - b.number);
  }

  async getChapterDetails(mangaId, chapterId) {
    try {
      const path = String(chapterId || '')
        .split('/')
        .filter(Boolean)
        .map(encodeURIComponent)
        .join('/');
      const url = `${SITE_BASE}/${path}.html`;
      const html = await this.requestHTML(url);
      const $ = cheerio.load(html);
      const text = blockText($, $('#chr-content').first());
      return { id: chapterId, mangaId, pages: [], text };
    } catch (e) {
      console.error('ReadNovelFull getChapterDetails failed:', e);
      throw e;
    }
  }

  async requestHTML(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`ReadNovelFull HTTP ${response.status}`);
    }
    return response.data;
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /img\.readnovelfull\.com\/thumb\/t-\d+x\d+\//.test(u),
      high: (u) => u.replace(/\/thumb\/t-\d+x\d+\//, '/thumb/t-300x439/'),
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
