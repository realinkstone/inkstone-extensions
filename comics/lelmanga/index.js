const SITE_BASE = 'https://www.lelmanga.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const MONTHS = {
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
  july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
};

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function parseChapterDate(text) {
  if (!text) return undefined;
  const m = (text || '').trim().match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
  if (!m) return undefined;
  const mon = MONTHS[m[1].toLowerCase()];
  if (mon === undefined) return undefined;
  return Date.UTC(parseInt(m[3], 10), mon, parseInt(m[2], 10));
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('en cours')) return 'ONGOING';
  if (s.includes('terminé') || s.includes('termine') || s.includes('complet')) return 'COMPLETED';
  if (s.includes('pause') || s.includes('hiatus')) return 'HIATUS';
  if (s.includes('annulé') || s.includes('annule') || s.includes('abandon')) return 'CANCELLED';
  return 'UNKNOWN';
}

function extractMangaId(href) {
  const m = (href || '').match(/\/(manga|manhwa|manhua)\/([^/?#]+)/);
  return m ? `${m[1]}/${m[2]}` : '';
}

function lastPathSegment(href) {
  const parts = (href || '').split('/').filter(Boolean);
  return parts[parts.length - 1] || '';
}

function mangaUrlFor(mangaId) {
  return `${SITE_BASE}/${mangaId}`;
}

function chapterUrlFor(chapterId) {
  return `${SITE_BASE}/${encodeURIComponent(chapterId)}`;
}

function parseMangaCards($, scope) {
  const results = [];
  scope.find('.bsx').each((_, el) => {
    const card = $(el);
    const a = card.find('a').first();
    const mangaId = extractMangaId(a.attr('href'));
    if (!mangaId) return;

    const title = cleanText(a.attr('title') || card.find('.tt').first().text());
    if (!title) return;

    const image = (card.find('.limit img').first().attr('src') || '').trim();
    if (!image) return;

    results.push({
      mangaId,
      title,
      image,
      webURL: mangaUrlFor(mangaId),
      medium: 'comics',
    });
  });
  return results;
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'update', name: 'Dernières Mises à Jour' },
      { id: 'latest', name: 'Récemment Ajoutés' },
      { id: 'popular', name: 'Populaire' },
      { id: 'title', name: 'A-Z' },
      { id: 'titlereverse', name: 'Z-A' },
    ];
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(`${SITE_BASE}/manga`);
      const $ = cheerio.load(html);
      const tags = [];
      const seen = new Set();
      $('.genrez li').each((_, li) => {
        const $li = $(li);
        const id = $li.find('input.genre-item').attr('value');
        const label = cleanText($li.find('label').first().text());
        if (!id || !label || seen.has(id)) return;
        seen.add(id);
        tags.push({ id, label });
      });
      return tags;
    } catch (e) {
      console.error('LelManga getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium === 'novel') {
      return { results: [] };
    }

    const query = ((request && request.title) || '').trim();
    const page = (metadata && metadata.page) || 1;

    if (query) {
      const url = page > 1
        ? `${SITE_BASE}/page/${page}?${qs({ s: query })}`
        : `${SITE_BASE}/?${qs({ s: query })}`;
      const html = await this.requestHTML(url);
      const $ = cheerio.load(html);
      const results = parseMangaCards($, $.root());
      const hasNext = $('.pagination a.next.page-numbers').length > 0;
      return { results, metadata: results.length > 0 && hasNext ? { page: page + 1 } : undefined };
    }

    const feed = (request && request.feed) || 'update';
    const includedTags = (request && request.includedTags) || [];

    const params = [qs({ order: feed, page })];
    for (const tag of includedTags) {
      if (tag && tag.id) params.push(`genre%5B%5D=${encodeURIComponent(tag.id)}`);
    }
    const url = `${SITE_BASE}/manga?${params.join('&')}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const results = parseMangaCards($, $.root());
    const hasNext = $('.pagination a.next.page-numbers').length > 0;
    return { results, metadata: results.length > 0 && hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = mangaUrlFor(mangaId);
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const title = cleanText($('h1.entry-title').first().text()) || mangaId;
    const image = ($('.info-left .thumb img').first().attr('src') || '').trim();

    const fields = {};
    $('.tsinfo .imptdt').each((_, el) => {
      const $el = $(el);
      const label = cleanText($el.clone().find('i, a, span').remove().end().text());
      const value = cleanText(
        $el.find('i').first().text() || $el.find('a').first().text() || $el.find('span').first().text(),
      );
      if (label) fields[label] = value;
    });

    const status = mapStatus(fields['Statut'] || '');

    const tags = [];
    $('.mgen a').each((_, a) => {
      const t = cleanText($(a).text());
      if (t) tags.push(t);
    });

    const descParts = [];
    $('.info-desc .entry-content.entry-content-single p').each((_, p) => {
      const t = cleanText($(p).text());
      if (t) descParts.push(t);
    });
    const desc = descParts.length > 0
      ? descParts.join(' ')
      : cleanText($('.info-desc .entry-content.entry-content-single').text());

    return {
      mangaInfo: {
        title,
        image,
        desc,
        status,
        tags,
        webURL: url,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    const html = await this.requestHTML(mangaUrlFor(mangaId));
    const $ = cheerio.load(html);

    const raw = [];
    const seen = new Set();
    $('#chapterlist li[data-num]').each((_, li) => {
      const $li = $(li);
      const a = $li.find('.eph-num a').first();
      const chapterId = lastPathSegment(a.attr('href'));
      if (!chapterId || seen.has(chapterId)) return;
      seen.add(chapterId);

      const name = cleanText($li.find('.chapternum').first().text());
      const dateText = cleanText($li.find('.chapterdate').first().text());
      const time = dateText ? parseChapterDate(dateText) : undefined;
      const number = parseFloat($li.attr('data-num'));

      raw.push({ chapterId, name, time, number: Number.isFinite(number) ? number : 0 });
    });

    raw.reverse();

    return raw.map((r) => {
      const chapter = { id: r.chapterId, chapterId: r.chapterId, name: r.name, number: r.number };
      if (r.time !== undefined) chapter.time = r.time;
      return chapter;
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = chapterUrlFor(chapterId);
    const html = await this.requestHTML(url);

    let pages = [];
    const m = html.match(/ts_reader\.run\((\{[\s\S]*?\})\);?\s*<\/script>/);
    if (m) {
      try {
        const data = JSON.parse(m[1]);
        const sources = Array.isArray(data.sources) ? data.sources : [];
        const images = (sources[0] && Array.isArray(sources[0].images)) ? sources[0].images : [];
        pages = images.map((src) => (src || '').trim()).filter((src) => /^https?:\/\//.test(src));
      } catch (e) {
        console.error(`LelManga getChapterDetails ts_reader parse failed for ${chapterId}: ` + (e && e.message));
      }
    }

    if (pages.length === 0) {
      const $ = cheerio.load(html);
      $('#readerarea img').each((_, img) => {
        const src = ($(img).attr('src') || '').trim();
        if (/^https?:\/\//.test(src)) pages.push(src);
      });
    }

    return { id: chapterId, mangaId, pages };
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

(() => {
  const withQuery = (u, drop, add) => {
    const [base, q = ''] = u.split('?');
    const parts = q.split('&').filter((p) => p && !drop.test(p.split('=')[0]));
    if (add) parts.push(add);
    return parts.length ? `${base}?${parts.join('&')}` : base;
  };
  const RULES = [
    {
      match: (u) => /^https?:\/\/i[0-3]\.wp\.com\//.test(u),
      low: (u) => {
        const have = /[?&](?:w=|resize=|fit=)(\d+)/.exec(u);
        return have && Number(have[1]) <= 220 ? u : withQuery(u, /^(w|h|resize|fit|crop|quality)$/, 'w=200');
      },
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
