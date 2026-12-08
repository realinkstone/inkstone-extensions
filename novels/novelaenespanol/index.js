const SITE = 'https://novelaenespanol.com';
const THEME = `${SITE}/wp-content/themes/ranobe-novels/template-parts`;
const TAG_AGE = { adult: 18, mature: 16, ecchi: 16 };

function slugOf(href) {
  const match = /\/novela-ligera\/([^/?#]+)\/?$/.exec(href || '');
  return match ? match[1] : null;
}

function statusOf(text) {
  const status = (text || '').toLowerCase();
  if (/terminad|complet/.test(status)) return 'COMPLETED';
  if (/proceso|curso|emisi/.test(status)) return 'ONGOING';
  return 'UNKNOWN';
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 0.25 } });
    this.tagList = null;
  }

  getSourceFeeds() {
    return [{ id: 'all', name: 'All novels' }];
  }

  async getSearchTags() {
    if (this.tagList) return this.tagList;
    const list = JSON.parse(await this.send(`${THEME}/queries/tags-select-query.php`, 'POST'));
    this.tagList = list
      .filter((item) => item && item.slug && item.name)
      .map((item) => ({ id: String(item.slug), label: String(item.name).trim() }));
    return this.tagList;
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') return { results: [] };
    const query = ((request && request.title) || '').trim().toLowerCase();
    const tagIds = ((request && request.includedTags) || []).map((tag) => tag && tag.id).filter(Boolean);
    if (tagIds.length) return this.searchByTags(tagIds, (metadata && metadata.page) || 1);
    if (query) {
      const all = JSON.parse(await this.send(`${THEME}/queries/categories-select-query.php`, 'POST'));
      const results = all
        .filter((item) => `${item.name} ${item.slug}`.toLowerCase().includes(query))
        .map((item) => ({ mangaId: item.slug, title: item.name.trim(), medium: 'novel' }));
      return { results };
    }
    const page = (metadata && metadata.page) || 1;
    return this.readListing(await this.send(`${SITE}/todas-las-novelas/page/${page}/`), page, 0);
  }

  async searchByTags(tagIds, page) {
    const slugs = tagIds.map((id) => (/^[A-Za-z0-9%_.-]+$/.test(String(id)) ? String(id) : encodeURIComponent(String(id))));
    const response = await this.call(`${SITE}/novelas-ligeras/${slugs.join('+')}/page/${page}/`, 'GET');
    if (response.status === 404) return { results: [] };
    if (response.status < 200 || response.status >= 300) throw new Error(`Novela en Español: HTTP ${response.status} from the genre list`);
    const age = Math.max(0, ...tagIds.map((id) => TAG_AGE[String(id).toLowerCase()] || 0));
    return this.readListing(String(response.data), page, age);
  }

  readListing(html, page, age) {
    const $ = cheerio.load(html);
    const results = $('article')
      .map((i, el) => {
        const link = $(el).find('.card-title a').first();
        const mangaId = slugOf(link.attr('href'));
        const title = link.text().trim();
        if (!mangaId || !title) return null;
        const card = { mangaId, title, image: $(el).find('img').first().attr('src'), medium: 'novel' };
        if (age) card.ageRating = age;
        return card;
      })
      .get()
      .filter(Boolean);
    const wanted = `/page/${page + 1}/`;
    const next = $('.pagination a').filter((i, el) => ($(el).attr('href') || '').endsWith(wanted)).length;
    return { results, metadata: results.length && next ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const $ = cheerio.load(await this.send(`${SITE}/novela-ligera/${mangaId}/`));
    return {
      mangaInfo: {
        title: $('.category-title').first().text().trim() || mangaId,
        image: $('img[itemprop="image"]').first().attr('src'),
        desc: $('.category-exerpt').first().text().trim(),
        author: $('.cat-author [itemprop="creator"]').first().text().trim() || undefined,
        status: statusOf($('.cat-status').first().text()),
        tags: $('.post_tags a').map((i, el) => $(el).text().trim()).get().filter(Boolean),
        webURL: `${SITE}/novela-ligera/${mangaId}/`,
        medium: 'novel',
      },
    };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.send(`${SITE}/novela-ligera/${mangaId}/`));
    const data = $('.js-cat-data').first();
    const category = data.attr('data-category');
    const slug = data.attr('data-slug') || mangaId;
    const count = Number(data.attr('data-count')) || 5000;
    if (!category) throw new Error('Novela en Español: this novel has no chapter list');
    const body = `cat_id=${encodeURIComponent(category)}&limit=${count + 50}&offset=0`;
    const posts = JSON.parse(await this.send(`${THEME}/category/chapters-query.php`, 'POST', body)) || [];
    return posts.map((post, i) => {
      const found = /cap[ií]tulo\s+(\d+(?:\.\d+)?)/i.exec(post.post_title);
      const chapterId = `${slug}/novela-ligera/${post.post_name}`;
      return { id: chapterId, chapterId, name: post.post_title.trim(), number: found ? +found[1] : posts.length - i };
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.send(`${SITE}/${chapterId}/`));
    const paragraphs = $('.js-full-content')
      .first()
      .find('p')
      .map((i, el) => $(el).text().replace(/\s+/g, ' ').trim())
      .get()
      .filter(Boolean);
    if (!paragraphs.length) throw new Error('Novela en Español: the chapter has no text');
    return { id: chapterId, mangaId, pages: [], text: paragraphs.join('\n\n') };
  }

  async call(url, method, body) {
    const headers = method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest' } : { Accept: 'text/html' };
    return this.requests.schedule(App.createRequest({ url, method: method || 'GET', headers, body }));
  }

  async send(url, method, body) {
    const response = await this.call(url, method, body);
    if (response.status < 200 || response.status >= 300) throw new Error(`Novela en Español: HTTP ${response.status} from ${url}`);
    return String(response.data);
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
