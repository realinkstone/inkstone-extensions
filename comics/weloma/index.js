const SITE = 'https://weloma.art';
const LIST = `${SITE}/l/0OYCn`;
const SEARCH_PAGE = `${SITE}/search`;
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'recent', name: 'Latest Updates', sort: 'last_update' },
  { id: 'popular', name: 'Most Viewed', sort: 'views' },
];

const BLOCKED_SLUGS = ['lolicon', 'shotacon'];
const BLOCKED_NAME = /(^|[^a-z])(loli|lolicon|shota|shotacon|toddlercon)([^a-z]|$)/i;
const EXPLICIT_18 = ['adult', 'smut', 'erotic', 'hardcore', 'ero-manga-meta-fiction'];
const SUGGESTIVE_16 = ['ecchi', 'mature', 'gore', 'gore-mild', 'yaoi', 'ecchi-light'];

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function slugOf(label) {
  return clean(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function decode64(text) {
  const raw = clean(text);
  if (!raw) return '';
  try {
    return App.base64Decode(raw);
  } catch (e) {
    return '';
  }
}

function absolute(url) {
  const raw = String(url || '').trim();
  if (!raw || raw.startsWith('data:')) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) return 'https:' + raw;
  return SITE + (raw.startsWith('/') ? '' : '/') + raw;
}

function relativeTime(text) {
  const m = /(\d+|an?)\s*(second|minute|hour|day|week|month|year)s?\s+ago/i.exec(String(text || ''));
  if (!m) return undefined;
  const n = /^an?$/i.test(m[1]) ? 1 : parseInt(m[1], 10);
  const unit = { second: 1000, minute: 60000, hour: 3600000, day: 86400000, week: 604800000, month: 2592000000, year: 31536000000 }[m[2].toLowerCase()];
  if (!Number.isFinite(n) || !unit) return undefined;
  return Date.now() - n * unit;
}

function statusOf(text) {
  const t = clean(text).toLowerCase();
  if (/going|ongoing/.test(t)) return 'ONGOING';
  if (/complete/.test(t)) return 'COMPLETED';
  if (/drop|cancel/.test(t)) return 'CANCELLED';
  return 'UNKNOWN';
}

function ageOfSlugs(slugs) {
  let age = 0;
  for (const s of slugs) {
    if (EXPLICIT_18.indexOf(s) >= 0) return 18;
    if (SUGGESTIVE_16.indexOf(s) >= 0) age = 16;
  }
  return age;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.tags = null;
    this.explicit = null;
    this.explicitPromise = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    if (this.tags) return this.tags;
    const $ = cheerio.load(await this.get(SEARCH_PAGE));
    const tags = [];
    const seen = new Set();
    $('#chontheloai li.item[data-genres]').each((_, li) => {
      const id = clean($(li).attr('data-genres')).toLowerCase();
      const label = clean($(li).text());
      if (!id || !label || seen.has(id) || BLOCKED_SLUGS.indexOf(id) >= 0 || BLOCKED_NAME.test(label)) return;
      seen.add(id);
      tags.push({ id, label });
    });
    if (!tags.length) throw new Error('Weloma: the genre list is empty');
    this.tags = tags;
    return tags;
  }

  parseList($) {
    const results = [];
    const seen = new Set();
    $('.thumb-item-flow').each((_, el) => {
      const card = $(el);
      const href = card.find('a[href^="/m/"]').first().attr('href') || '';
      const mangaId = (/^\/m\/([^/?#]+)/.exec(href) || [])[1];
      if (!mangaId || seen.has(mangaId)) return;
      const lastLink = card.find('.chapter-title a').first().attr('href');
      if (lastLink !== undefined && !/^\/c\/[^/?#]+/.test(lastLink)) return;
      const title = clean(card.find('.series-title a').first().attr('title')) || clean(card.find('.series-title a').first().text());
      const style = card.find('.img-in-ratio').first().attr('style') || '';
      const cover = (/url\(\s*['"]?([^'")]+)/.exec(style) || [])[1] || '';
      if (!title) return;
      seen.add(mangaId);
      results.push({
        mangaId,
        title,
        image: absolute(cover.replace(/\?imgmax=\d+$/, '')),
        webURL: `${SITE}/m/${mangaId}`,
        medium: 'comics',
      });
    });
    const m = /Page\s+(\d+)\s+of\s+(\d+)/i.exec($('.btn-group button[disabled]').text());
    const pager = m ? { page: parseInt(m[1], 10), pages: parseInt(m[2], 10) } : null;
    return { results, pager };
  }

  async explicitIds() {
    if (this.explicit) return this.explicit;
    if (this.explicitPromise) return this.explicitPromise;
    const url = (slug, page) => `${LIST}?genre=${slug}&ungenre=${BLOCKED_SLUGS.join(',')}${page > 1 ? `&page=${page}` : ''}`;
    this.explicitPromise = (async () => {
      const ids = new Set();
      const firsts = await Promise.all(['adult', 'smut', 'erotic', 'hardcore'].map(async (slug) => ({ slug, parsed: this.parseList(cheerio.load(await this.get(url(slug, 1)))) })));
      const rest = [];
      for (const { slug, parsed } of firsts) {
        parsed.results.forEach((r) => ids.add(r.mangaId));
        const pages = parsed.pager ? Math.min(parsed.pager.pages, 30) : 1;
        for (let page = 2; page <= pages; page++) rest.push({ slug, page });
      }
      const loaded = await Promise.all(rest.map(async ({ slug, page }) => this.parseList(cheerio.load(await this.get(url(slug, page))))));
      loaded.forEach((parsed) => parsed.results.forEach((r) => ids.add(r.mangaId)));
      this.explicit = ids;
      return ids;
    })();
    this.explicitPromise.catch(() => {
      this.explicitPromise = null;
    });
    return this.explicitPromise;
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') return { results: [] };
    const query = clean(request && request.title);
    const page = (metadata && metadata.page) || 1;
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const tags = [];
    for (const t of (request && request.includedTags) || []) {
      const id = String(t && typeof t === 'object' ? (t.id !== undefined && t.id !== '' ? t.id : t.label) : t === undefined || t === null ? '' : t).trim().toLowerCase();
      if (id && /^[a-z0-9][a-z0-9/_-]*$/.test(id) && tags.indexOf(id) < 0) tags.push(id);
    }
    if (tags.some((t) => BLOCKED_SLUGS.indexOf(t) >= 0 || BLOCKED_NAME.test(t))) return { results: [] };

    const params = [];
    if (query) params.push(`name=${encodeURIComponent(query)}`);
    if (tags.length) params.push(`genre=${tags.map(encodeURIComponent).join(',')}`);
    params.push(`ungenre=${BLOCKED_SLUGS.join(',')}`);
    params.push(`sort=${feed.sort}`);
    if (page > 1) params.push(`page=${page}`);
    const parsed = this.parseList(cheerio.load(await this.get(`${LIST}?${params.join('&')}`)));
    let results = parsed.results;

    const asked = tags.slice();
    let age = ageOfSlugs(asked);
    if (age === 0 && results.length) {
      try {
        const explicit = await this.explicitIds();
        results = results.map((r) => (explicit.has(r.mangaId) ? { ...r, ageRating: 18 } : r));
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
      }
    } else if (age > 0) {
      results = results.map((r) => ({ ...r, ageRating: age }));
    }
    if (parsed.pager && parsed.pager.page !== page) return { results: [] };
    const more = parsed.pager ? page < parsed.pager.pages : results.length >= 20;
    return { results, metadata: more && results.length ? { page: page + 1 } : undefined };
  }

  async titlePage(mangaId) {
    const id = String(mangaId || '');
    if (!/^[A-Za-z0-9]+$/.test(id)) throw new Error('Weloma: unknown title id ' + id);
    return cheerio.load(await this.get(`${SITE}/m/${id}`));
  }

  async getMangaDetails(mangaId) {
    const $ = await this.titlePage(mangaId);
    const info = $('ul.manga-info').first();
    const rawTitle = clean(decode64(info.find('h3[data-enc]').first().attr('data-enc'))) || clean($('.breadcrumb-item.active').first().text());
    if (!rawTitle) throw new Error('Weloma: this title was not found');
    const title = rawTitle === rawTitle.toUpperCase() ? rawTitle.toLowerCase().replace(/(^|[\s(\-:\/])([a-z])/g, (m, a, b) => a + b.toUpperCase()) : rawTitle;
    const genres = [];
    const slugs = [];
    info.find('li').each((_, li) => {
      if (!/Genre\(s\)/i.test($(li).find('b').first().text())) return;
      $(li)
        .find('a')
        .each((__, a) => {
          const label = clean($(a).text());
          if (!label) return;
          genres.push(label);
          slugs.push(slugOf(label));
        });
    });
    if (genres.some((g) => BLOCKED_NAME.test(g)) || slugs.some((s) => BLOCKED_SLUGS.indexOf(s) >= 0)) {
      throw new Error('This title is not available in this source.');
    }
    const field = (label) => {
      let value = '';
      info.find('li').each((_, li) => {
        if (new RegExp(label, 'i').test($(li).find('b').first().text())) {
          const copy = $(li).clone();
          copy.find('b').remove();
          value = clean(copy.text()).replace(/^:\s*/, '');
        }
      });
      return value;
    };
    const author = [];
    info.find('li').each((_, li) => {
      if (/Author\(s\)/i.test($(li).find('b').first().text())) $(li).find('a').each((__, a) => author.push(clean($(a).text())));
    });
    const other = field('Other names');
    let desc = clean($('.summary-content p').first().text());
    if (!desc || /^updating\.?$/i.test(desc)) desc = other ? `Other names: ${other}` : title;
    const image = absolute($('.info-cover img.thumbnail').first().attr('src') || $('meta[property="og:image"]').attr('content'));
    return {
      mangaInfo: {
        title,
        image,
        author: author.filter(Boolean).join(', ') || undefined,
        desc,
        status: statusOf(field('Status')),
        tags: genres,
        ageRating: ageOfSlugs(slugs),
        webURL: `${SITE}/m/${mangaId}`,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    const $ = await this.titlePage(mangaId);
    const chapters = [];
    const seen = new Set();
    $('ul.list-chapters a[href^="/c/"]').each((_, a) => {
      const link = $(a);
      const id = (/^\/c\/([^/?#]+)/.exec(link.attr('href') || '') || [])[1];
      if (!id || seen.has(id)) return;
      seen.add(id);
      const name = clean(link.attr('title')) || clean(link.find('.chapter-name').text()) || 'Chapter';
      const number = parseFloat((/(\d+(?:\.\d+)?)/.exec(name) || [])[1]);
      const row = { id, chapterId: id, name };
      if (Number.isFinite(number)) row.number = number;
      const time = relativeTime(link.find('.chapter-time').text());
      if (time !== undefined) row.time = time;
      chapters.push(row);
    });
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const id = String(chapterId || '');
    if (!/^[A-Za-z0-9]+$/.test(id)) throw new Error('Weloma: unknown chapter id ' + id);
    const $ = cheerio.load(await this.get(`${SITE}/c/${id}`));
    const pages = [];
    $('img.chapter-img').each((_, img) => {
      const url = decode64($(img).attr('data-img'));
      if (/^https?:\/\//i.test(url) && pages.indexOf(url) < 0) pages.push(url);
    });
    if (!pages.length) throw new Error('Weloma returned no pages for this chapter');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' } }));
    if (response.status === 404) throw new Error('Weloma: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`Weloma: HTTP ${response.status}`);
    const body = String(response.data || '');
    if (/<title>\s*Just a moment/i.test(body)) throw { message: "Weloma: Cloudflare's check page came back instead of the site", kind: 'challenge', origin: SITE };
    return body;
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
